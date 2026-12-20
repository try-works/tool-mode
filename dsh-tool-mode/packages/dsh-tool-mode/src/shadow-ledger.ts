/**
 * R27: the bounded shadow ledger (core only; no router wiring).
 *
 * A band is the fixed R23 task family x R20 scope class (e.g. `language:in-scope`). Rows are
 * always shadow:true and are appended only with a verified outcome. The ledger document is
 * version 1 and bounded to 2000 rows, evicting the oldest. A missing/corrupt ledger DISABLES
 * shadow and returns a named reason instead of throwing into a served path. The file key is
 * deterministic per workspace + root session, so scopes cannot read each other's marks.
 *
 * @module shadow-ledger
 */

/* oxlint-disable anti-slop/no-runtime-typeof, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type, anti-slop/require-safety-comment-for-type-assertion -- SAFETY: loadShadowLedger is the persisted-JSON boundary; it validates untrusted ledger contents and returns disabled instead of throwing. */

import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'

import {
  INVARIANT_SHAPES,
  resolveInvariant,
  type ArtifactShapeDeclaration,
  type InvariantSchemaValidator,
  type InvariantShapeName,
} from './artifact-invariant.js'

/** The fixed R23 task families. */
export const SHADOW_FAMILIES = ['language', 'extraction', 'rerank', 'embedding', 'transcription', 'vision', 'judgment', 'planning'] as const
export type ShadowFamily = (typeof SHADOW_FAMILIES)[number]

/** The fixed R20 scope classes. */
export const SHADOW_SCOPES = ['in-scope', 'out-of-scope'] as const
export type ShadowScopeClass = (typeof SHADOW_SCOPES)[number]

/** Which signal produced an outcome: machine/rule truth or a caller's report. */
export type ShadowOutcomeKind = 'rule-verified' | 'caller-reported'

/** The ledger document version. */
export const SHADOW_LEDGER_VERSION = 1 as const

/** The hard row bound; the oldest rows are evicted first. */
export const MAX_SHADOW_ROWS = 2000

/** One shadow row. `shadow` is always true: a shadow row never changes a served answer. */
export interface ShadowRow {
  readonly band: string
  readonly prediction: string
  readonly shadow: true
  readonly at: string
  readonly verifiedOutcome: boolean
  readonly outcomeKind: ShadowOutcomeKind
  /** The R26 synthesized-rule invariant that produced a rule-verified outcome (audit). */
  readonly invariant?: InvariantShapeName | undefined
}

/** The persisted ledger document. */
export interface ShadowLedgerDocument {
  readonly version: typeof SHADOW_LEDGER_VERSION
  readonly rows: readonly ShadowRow[]
}

/** A row to append (shadow is forced true by the writer). */
export type ShadowRowInput = Omit<ShadowRow, 'shadow'>

/** Named refusals from the caller-reported writer (never a silent overwrite). */
export class ShadowLedgerWriteError extends Error {
  readonly code: 'SHADOW_LEDGER_CORRUPT' | 'SHADOW_RULE_VERIFIED_REFUSED' | 'SHADOW_OUTCOME_INVALID' | 'SHADOW_RULE_UNVERIFIED'
  constructor(code: ShadowLedgerWriteError['code'], message: string) {
    super(message)
    this.name = 'ShadowLedgerWriteError'
    this.code = code
  }
}

/** The ONLY outcome channel this build has: a caller-reported claim. */
export interface CallerReportedOutcomeInput {
  readonly path: string
  readonly band: string
  readonly prediction: string
  readonly verifiedOutcome: boolean
  readonly verifiedBy?: string | undefined
  readonly at?: string | undefined
  /** Only 'caller-reported' is accepted; 'rule-verified' is refused (no machine check here). */
  readonly outcomeKind?: 'caller-reported' | 'rule-verified' | undefined
}

/** What the writer did. */
export interface CallerReportedOutcomeResult {
  readonly recorded: true
  readonly band: string
  readonly rows: number
}

/** A ledger load either enables shadow or disables it with a named reason. */
export type ShadowLedgerLoad =
  | { readonly status: 'enabled'; readonly document: ShadowLedgerDocument }
  | { readonly status: 'disabled'; readonly reason: string }

const FAMILY_SET: ReadonlySet<string> = new Set(SHADOW_FAMILIES)
const SCOPE_SET: ReadonlySet<string> = new Set(SHADOW_SCOPES)

/** Whether a band is one of the fixed family:scope keys. */
export function isShadowBand(band: string): boolean {
  const parts = band.split(':')
  return parts.length === 2 && FAMILY_SET.has(parts[0] ?? '') && SCOPE_SET.has(parts[1] ?? '')
}

/**
 * Compose a band from an R23 family and an R20 scope class.
 * @returns the stable band key, or null for an unknown family/scope (NO band, NO row).
 */
export function shadowBand(family: string, scope: string): string | null {
  if (!FAMILY_SET.has(family) || !SCOPE_SET.has(scope)) return null
  return family + ':' + scope
}

/**
 * The per-scope ledger path: a deterministic hash of workspace + root session, so one scope
 * cannot read another's rows. The loader/saver accept the resulting path.
 */
export function shadowLedgerPath(directory: string, workspace: string, rootSession: string): string {
  const key = createHash('sha256').update(workspace + '\0' + rootSession).digest('hex').slice(0, 32)
  return join(directory, key + '.json')
}

function fail(message: string): never {
  throw new Error('shadow-ledger: ' + message)
}

function validRow(value: unknown): value is ShadowRow {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const row = value as Record<string, unknown>
  return typeof row['band'] === 'string' && isShadowBand(row['band'])
    && typeof row['prediction'] === 'string' && row['prediction'].length > 0
    && row['shadow'] === true
    && typeof row['at'] === 'string' && row['at'].length > 0
    && typeof row['verifiedOutcome'] === 'boolean'
    && (row['outcomeKind'] === 'rule-verified' || row['outcomeKind'] === 'caller-reported')
    && (row['invariant'] === undefined
      || (typeof row['invariant'] === 'string' && (INVARIANT_SHAPES as readonly string[]).includes(row['invariant'])))
}

/**
 * Append one shadow row, bounded to MAX_SHADOW_ROWS (oldest first evicted). The band must be
 * known and a verified outcome is REQUIRED: a row without one is refused and no row is added.
 * @param document - the current ledger document (not mutated).
 * @param input - band, prediction, optional at (ISO default now), verifiedOutcome and kind.
 * @returns a new bounded ledger document.
 */
export function appendShadowRow(document: ShadowLedgerDocument, input: ShadowRowInput): ShadowLedgerDocument {
  if (document === undefined || document === null || document.version !== SHADOW_LEDGER_VERSION || !Array.isArray(document.rows)) {
    fail('cannot append to an invalid ledger document')
  }
  if (typeof input.band !== 'string' || !isShadowBand(input.band)) fail('unknown band ' + JSON.stringify(input.band))
  if (typeof input.prediction !== 'string' || input.prediction.length === 0) fail('prediction must be a non-empty string')
  if (typeof input.verifiedOutcome !== 'boolean') fail('a shadow row requires a verifiedOutcome boolean')
  if (input.outcomeKind !== 'rule-verified' && input.outcomeKind !== 'caller-reported') {
    fail('outcomeKind must be rule-verified or caller-reported')
  }
  const at = input.at === undefined ? new Date().toISOString() : input.at
  if (typeof at !== 'string' || at.length === 0) fail('at must be a non-empty timestamp string')
  const row: ShadowRow = {
    band: input.band,
    prediction: input.prediction,
    shadow: true,
    at,
    verifiedOutcome: input.verifiedOutcome,
    outcomeKind: input.outcomeKind,
    ...(input.invariant === undefined ? {} : { invariant: input.invariant }),
  }
  return { version: SHADOW_LEDGER_VERSION, rows: [...document.rows, row].slice(-MAX_SHADOW_ROWS) }
}

/**
 * Load a ledger. A missing, unreadable, corrupt or malformed file DISABLES shadow with a named
 * reason; it never throws. The returned rows are bounded to MAX_SHADOW_ROWS.
 */
export function loadShadowLedger(path: string): ShadowLedgerLoad {
  let raw: string
  try {
    raw = readFileSync(path, 'utf8')
  } catch (cause) {
    return { status: 'disabled', reason: 'the shadow ledger cannot be read: ' + (cause instanceof Error ? cause.message : String(cause)) }
  }
  let document: unknown
  try {
    document = JSON.parse(raw)
  } catch (cause) {
    return { status: 'disabled', reason: 'the shadow ledger is not valid JSON: ' + (cause instanceof Error ? cause.message : String(cause)) }
  }
  if (typeof document !== 'object' || document === null || Array.isArray(document)) {
    return { status: 'disabled', reason: 'the shadow ledger must be an object' }
  }
  const record = document as Record<string, unknown>
  if (record['version'] !== SHADOW_LEDGER_VERSION) {
    return { status: 'disabled', reason: 'the shadow ledger version is not ' + String(SHADOW_LEDGER_VERSION) }
  }
  if (!Array.isArray(record['rows'])) {
    return { status: 'disabled', reason: 'the shadow ledger rows must be an array' }
  }
  const rows = record['rows'].slice(-MAX_SHADOW_ROWS)
  if (!rows.every(validRow)) return { status: 'disabled', reason: 'the shadow ledger contains an invalid row' }
  return { status: 'enabled', document: { version: SHADOW_LEDGER_VERSION, rows } }
}

/**
 * Persist a ledger, creating the directory when needed. Rows are bounded to MAX_SHADOW_ROWS.
 * This is the writer; callers must not use it on a served-answer path.
 */
export function saveShadowLedger(path: string, document: ShadowLedgerDocument): void {
  if (document.version !== SHADOW_LEDGER_VERSION || !document.rows.every(validRow)) {
    fail('cannot save an invalid ledger document')
  }
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, JSON.stringify({ version: SHADOW_LEDGER_VERSION, rows: document.rows.slice(-MAX_SHADOW_ROWS) }, null, 2))
}

/**
 * Record a CALLER-REPORTED shadow outcome. This is not machine truth and can never graduate
 * a band (graduation counts rule-verified rows only).
 *
 * Refusals: an unknown band, an empty prediction, a non-boolean outcome, any attempt to
 * claim 'rule-verified', or a corrupt/wrong-version ledger. A corrupt ledger is REFUSED
 * without writing: the existing bytes are never overwritten.
 * @param input - path, band, prediction and the caller's verified outcome.
 * @returns the recorded row count and its band.
 */
export function recordCallerReportedOutcome(input: CallerReportedOutcomeInput): CallerReportedOutcomeResult {
  if (typeof input.path !== 'string' || input.path.length === 0) {
    throw new ShadowLedgerWriteError('SHADOW_OUTCOME_INVALID', 'a caller-reported outcome requires a ledger path')
  }
  if (input.outcomeKind !== undefined && input.outcomeKind !== 'caller-reported') {
    throw new ShadowLedgerWriteError(
      'SHADOW_RULE_VERIFIED_REFUSED',
      'only caller-reported outcomes are accepted here; rule-verified rows have no machine check in this build',
    )
  }
  if (typeof input.band !== 'string' || !isShadowBand(input.band)) {
    throw new ShadowLedgerWriteError('SHADOW_OUTCOME_INVALID', 'unknown band ' + JSON.stringify(input.band))
  }
  if (typeof input.prediction !== 'string' || input.prediction.length === 0) {
    throw new ShadowLedgerWriteError('SHADOW_OUTCOME_INVALID', 'prediction must be a non-empty string')
  }
  if (typeof input.verifiedOutcome !== 'boolean') {
    throw new ShadowLedgerWriteError('SHADOW_OUTCOME_INVALID', 'a caller-reported outcome requires a verifiedOutcome boolean')
  }
  let document: ShadowLedgerDocument
  if (existsSync(input.path)) {
    const loaded = loadShadowLedger(input.path)
    if (loaded.status !== 'enabled') {
      throw new ShadowLedgerWriteError(
        'SHADOW_LEDGER_CORRUPT',
        'the shadow ledger is corrupt and is never overwritten: ' + loaded.reason,
      )
    }
    document = loaded.document
  } else {
    document = { version: SHADOW_LEDGER_VERSION, rows: [] }
  }
  const next = appendShadowRow(document, {
    band: input.band,
    prediction: input.prediction,
    verifiedOutcome: input.verifiedOutcome,
    outcomeKind: 'caller-reported',
    at: input.at ?? new Date().toISOString(),
  })
  saveShadowLedger(input.path, next)
  return { recorded: true, band: input.band, rows: next.rows.length }
}

/**
 * R27: a RULE-VERIFIED shadow outcome, produced by running the R26 synthesized-rule registry.
 *
 * The verified outcome is COMPUTED here from `resolveInvariant(shape).check({input,output,validate})`;
 * the caller cannot supply a boolean. With no resolvable invariant there is no machine check and
 * the write is refused with SHADOW_RULE_UNVERIFIED (the caller-reported channel remains labelled
 * and can never graduate a band). A machine check supersedes earlier caller-reported marks for the
 * same band + prediction. A corrupt ledger is refused without overwriting its bytes.
 */
export interface RuleVerifiedOutcomeInput {
  readonly path: string
  readonly band: string
  readonly prediction: string
  readonly shape: ArtifactShapeDeclaration
  readonly input: unknown
  readonly output: unknown
  readonly validate: InvariantSchemaValidator
  readonly at?: string | undefined
}

export interface RuleVerifiedOutcomeResult {
  readonly recorded: true
  readonly band: string
  readonly rows: number
  readonly rule: InvariantShapeName
  readonly verifiedOutcome: boolean
}

/**
 * Record a RULE-VERIFIED shadow outcome by running the machine check; never trust a caller boolean.
 * @param input - path, band, prediction, the artifact's declared shape, the (input, output) pair and the host validator.
 * @returns the recorded band, row count, the invariant that ran and the outcome the check computed.
 */
export function recordRuleVerifiedOutcome(input: RuleVerifiedOutcomeInput): RuleVerifiedOutcomeResult {
  if (typeof input.path !== 'string' || input.path.length === 0) {
    throw new ShadowLedgerWriteError('SHADOW_OUTCOME_INVALID', 'a rule-verified outcome requires a ledger path')
  }
  if (typeof input.band !== 'string' || !isShadowBand(input.band)) {
    throw new ShadowLedgerWriteError('SHADOW_OUTCOME_INVALID', 'unknown band ' + JSON.stringify(input.band))
  }
  if (typeof input.prediction !== 'string' || input.prediction.length === 0) {
    throw new ShadowLedgerWriteError('SHADOW_OUTCOME_INVALID', 'prediction must be a non-empty string')
  }
  const invariant = resolveInvariant(input.shape)
  if (invariant === undefined) {
    throw new ShadowLedgerWriteError(
      'SHADOW_RULE_UNVERIFIED',
      'no R26 synthesized-rule invariant resolves for this artifact shape, so there is no machine check; use the caller-reported channel instead',
    )
  }
  const verifiedOutcome = invariant.check({ input: input.input, output: input.output, validate: input.validate })
  let document: ShadowLedgerDocument
  if (existsSync(input.path)) {
    const loaded = loadShadowLedger(input.path)
    if (loaded.status !== 'enabled') {
      throw new ShadowLedgerWriteError(
        'SHADOW_LEDGER_CORRUPT',
        'the shadow ledger is corrupt and is never overwritten: ' + loaded.reason,
      )
    }
    document = loaded.document
  } else {
    document = { version: SHADOW_LEDGER_VERSION, rows: [] }
  }
  // Machine truth supersedes an earlier caller-reported mark for the same band + prediction.
  const priorRows = document.rows.filter(row => !(row.outcomeKind === 'caller-reported' && row.band === input.band && row.prediction === input.prediction))
  const next = appendShadowRow({ version: SHADOW_LEDGER_VERSION, rows: priorRows }, {
    band: input.band,
    prediction: input.prediction,
    verifiedOutcome,
    outcomeKind: 'rule-verified',
    invariant: invariant.id,
    at: input.at ?? new Date().toISOString(),
  })
  saveShadowLedger(input.path, next)
  return { recorded: true, band: input.band, rows: next.rows.length, rule: invariant.id, verifiedOutcome }
}
