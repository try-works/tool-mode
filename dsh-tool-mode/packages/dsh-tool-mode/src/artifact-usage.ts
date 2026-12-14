/**
 * Durable artifact usage (adoption plan Phase 0).
 *
 * Promotion evidence cannot depend on a bounded receipt ring: a busy host evicts
 * the receipts that prove an artifact was used. This store keeps one compacted
 * row per (name, digest) and is updated when an authored run completes.
 *
 * It records COUNTS, session identities and bounded FAILURE CLASSES only. A failure
 * class must be a code-shaped value supplied from a failed receipt or an authoring error
 * code; free prose is rejected, because the digest renders a caveat only from evidence.
 *
 * @module artifact-usage
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-known-value-widening, anti-slop/no-runtime-typeof, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type, anti-slop/no-conditional-empty-object-spread -- SAFETY: this is the persisted JSON boundary and the CAUGHT-VALUE boundary; the reader validates every field before accepting a row, and `failureClassOf` inspects an arbitrary caught value field by field before accepting any of it. Optional v2 fields are spread only when the persisted row carries them. */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'

import type { PromotionEvidence } from './artifact-promotion.ts'

/** Default distinct session ids retained per artifact. */
export const DEFAULT_MAX_SESSIONS = 100
/** Default receipt ids retained for deduplication. */
export const DEFAULT_MAX_RECEIPTS = 500
/** Default artifact rows retained. */
export const DEFAULT_MAX_ROWS = 500
/** Distinct failure classes retained per artifact. */
export const DEFAULT_MAX_FAILURE_CLASSES = 3
/** Longest accepted failure class, in characters. */
export const MAX_FAILURE_CLASS_LENGTH = 64

/** The evidence-backed quality fields the directive digest may render. */
export interface ArtifactQualityEvidence {
  /** De-duplicated, bounded failure classes; empty when no failed run named one. */
  readonly failureClasses: readonly string[]
  /** The first failure class, only when there is failed-run evidence. */
  readonly knownFailure?: string
}

/** One artifact's compacted usage. */
export interface ArtifactUsageRow {
  readonly name: string
  readonly digest: string
  readonly uses: number
  readonly failures: number
  /** Distinct root session ids, bounded. */
  readonly sessions: readonly string[]
  /** Total distinct sessions observed, including ones no longer retained. */
  readonly sessionTotal: number
  readonly lastAt: string
  /** Evidence-backed failure classes (code-shaped), bounded and de-duplicated. */
  readonly failureClasses: readonly string[]
  /** Receipt ids already counted, bounded. */
  readonly receiptIds: readonly string[]
  /** The verification scope key this row belongs to (v2; v1 rows upgrade as 'legacy'). */
  readonly scopeKey: string
  /** R24: caller-reported correct verifications (never machine truth). */
  readonly verifiedCorrect: number
  /** R24: caller-reported overrides. */
  readonly overridden: number
  /** R24: most recent verification timestamp, when any. */
  readonly lastVerifiedAt?: string | undefined
  /** R24: the caller identity that recorded the most recent verification. */
  readonly verifiedBy?: string | undefined
  /** R24: the scope key the verification was recorded in. */
  readonly verificationScope?: string | undefined
}

/** What one completed artifact run contributes. */
export interface ArtifactUsageInput {
  readonly receiptId: string
  readonly name: string
  readonly digest: string
  readonly sessionId?: string | undefined
  /** The use-counter scope key; absent keeps the legacy 'default' bucket. */
  readonly scopeKey?: string | undefined
  readonly outcome: 'ok' | 'failed'
  /** A bounded, code-shaped failure class; ignored unless the outcome is failed. */
  readonly failureClass?: string | undefined
  readonly at?: string | undefined
}

/** R24: one caller-reported verification outcome. */
export interface ArtifactVerificationInput {
  readonly name: string
  readonly digest: string
  readonly outcome: 'correct' | 'overridden'
  /** The caller identity; recording without one is refused. */
  readonly verifiedBy: string
  /** The caller's scope key; a mark is per (name, digest, scopeKey). */
  readonly scopeKey: string
  readonly at?: string | undefined
}

/** R24: the recorded verification evidence for one (name, digest, scopeKey). */
export interface ArtifactVerificationEvidence {
  readonly verifiedCorrect: number
  readonly overridden: number
  readonly lastVerifiedAt?: string | undefined
  readonly verifiedBy?: string | undefined
  readonly verificationScope?: string | undefined
}

/** Options for retention bounds. */
export interface ArtifactUsageOptions {
  readonly maxSessions?: number
  readonly maxReceipts?: number
  readonly maxRows?: number
}

/** The durable store. */
export interface ArtifactUsageStore {
  readonly file: string
  readonly issue: string | undefined
  record(input: ArtifactUsageInput): void
  /** R24: record a caller-reported verification; refused without identity/scope/valid outcome. */
  recordVerification(input: ArtifactVerificationInput): void
  /** R24: the caller-reported verification evidence for ONE scope (never across scopes). */
  verification(name: string, digest: string | undefined, scopeKey: string): ArtifactVerificationEvidence
  evidence(name: string, digest?: string): PromotionEvidence
  /** The evidence-backed failure evidence (never model prose). */
  quality(name: string, digest?: string): ArtifactQualityEvidence
  rows(): readonly ArtifactUsageRow[]
}

interface UsageDocument {
  readonly version: 2
  readonly rows: readonly ArtifactUsageRow[]
}

function empty(): UsageDocument { return { version: 2, rows: [] } }

/** Accept only a bounded, code-shaped identifier: no spaces, no prose. */
function normalizeFailureClass(value: string | undefined): string | undefined {
  if (value === undefined) return undefined
  const trimmed = value.trim()
  if (trimmed.length === 0 || trimmed.length > MAX_FAILURE_CLASS_LENGTH) return undefined
  return FAILURE_CLASS_PATTERN.test(trimmed) ? trimmed : undefined
}

/** A failure class: a code-shaped identifier, never prose (same shape rows persist). */
export const FAILURE_CLASS_PATTERN = /^[A-Za-z][A-Za-z0-9_.:-]{0,63}$/u

/** Builtin error names carry no failure meaning, so they are not accepted as a class. */
const GENERIC_ERROR_NAMES = new Set([
  'Error', 'TypeError', 'RangeError', 'SyntaxError', 'ReferenceError', 'EvalError', 'URIError', 'AggregateError',
])

/**
 * Derive a bounded failure class from a caught error (F3).
 *
 * The directive digest may render this as `Known failure: ...`, so it must be a code-shaped
 * identifier from the error itself — never prose, never a fabricated diagnosis. An `error.code`
 * wins over `error.name`; a generic builtin name is rejected; a wrapper's `cause` is followed.
 * @param error - the caught value.
 * @returns the bounded class; `run.failed` when the error carries no code-shaped identity.
 */
export function failureClassOf(error: unknown): string {
  if (typeof error === 'object' && error !== null) {
    const record = error as { readonly code?: unknown; readonly name?: unknown; readonly cause?: unknown }
    if (typeof record.code === 'string' && FAILURE_CLASS_PATTERN.test(record.code)) return record.code
    if (typeof record.name === 'string'
      && FAILURE_CLASS_PATTERN.test(record.name)
      && !GENERIC_ERROR_NAMES.has(record.name)) {
      return record.name
    }
    if (record.cause !== undefined && record.cause !== error) return failureClassOf(record.cause)
  }
  return 'run.failed'
}

function read(file: string): { document: UsageDocument; issue: string | undefined } {
  if (!existsSync(file)) return { document: empty(), issue: undefined }
  try {
    const parsed = JSON.parse(readFileSync(file, 'utf8')) as unknown
    if (typeof parsed !== 'object' || parsed === null || !Array.isArray((parsed as { rows?: unknown }).rows)) {
      return { document: empty(), issue: 'artifact-usage has no rows array' }
    }
    const rows: ArtifactUsageRow[] = []
    for (const raw of (parsed as { rows: unknown[] }).rows) {
      if (typeof raw !== 'object' || raw === null) continue
      const row = raw as Record<string, unknown>
      if (typeof row['name'] !== 'string' || typeof row['digest'] !== 'string') continue
      rows.push({
        name: row['name'],
        digest: row['digest'],
        uses: typeof row['uses'] === 'number' ? row['uses'] : 0,
        failures: typeof row['failures'] === 'number' ? row['failures'] : 0,
        sessions: Array.isArray(row['sessions']) ? row['sessions'].filter((id): id is string => typeof id === 'string') : [],
        sessionTotal: typeof row['sessionTotal'] === 'number' ? row['sessionTotal'] : 0,
        lastAt: typeof row['lastAt'] === 'string' ? row['lastAt'] : new Date(0).toISOString(),
        failureClasses: Array.isArray(row['failureClasses'])
          ? row['failureClasses']
            .filter((value): value is string => typeof value === 'string')
            .map(value => normalizeFailureClass(value))
            .filter((value): value is string => value !== undefined)
            .slice(0, DEFAULT_MAX_FAILURE_CLASSES)
          : [],
        receiptIds: Array.isArray(row['receiptIds']) ? row['receiptIds'].filter((id): id is string => typeof id === 'string') : [],
        // v1 rows upgrade with zeros; the row keeps its legacy scope bucket.
        scopeKey: typeof row['scopeKey'] === 'string' && row['scopeKey'].length > 0 ? row['scopeKey'] : 'legacy',
        verifiedCorrect: typeof row['verifiedCorrect'] === 'number' && Number.isInteger(row['verifiedCorrect']) && row['verifiedCorrect'] >= 0 ? row['verifiedCorrect'] : 0,
        overridden: typeof row['overridden'] === 'number' && Number.isInteger(row['overridden']) && row['overridden'] >= 0 ? row['overridden'] : 0,
        ...(typeof row['lastVerifiedAt'] === 'string' ? { lastVerifiedAt: row['lastVerifiedAt'] } : {}),
        ...(typeof row['verifiedBy'] === 'string' ? { verifiedBy: row['verifiedBy'] } : {}),
        ...(typeof row['verificationScope'] === 'string' ? { verificationScope: row['verificationScope'] } : {}),
      })
    }
    return { document: { version: 2, rows }, issue: undefined }
  } catch (error) {
    return {
      document: empty(),
      issue: 'artifact-usage could not be read: ' + (error instanceof Error ? error.message : String(error)),
    }
  }
}

function write(file: string, document: UsageDocument): void {
  mkdirSync(dirname(file), { recursive: true })
  const temporary = file + '.tmp-' + process.pid.toString(36) + '-' + Date.now().toString(36)
  try {
    writeFileSync(temporary, JSON.stringify(document, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 })
    renameSync(temporary, file)
  } catch (error) {
    // A failed usage write must not fail the tool run; the evidence is degraded,
    // not the invocation.
    try { writeFileSync(file, JSON.stringify(document, null, 2) + '\n', { encoding: 'utf8', mode: 0o600 }) } catch { /* logged by the caller */ }
    if (error instanceof Error) throw error
  }
}

/**
 * Create the durable usage store.
 * @param file - JSON path beside the authoring store.
 * @param options - retention bounds.
 * @returns the store.
 */
export function createArtifactUsageStore(file: string, options: ArtifactUsageOptions = {}): ArtifactUsageStore {
  const maxSessions = Math.max(1, options.maxSessions ?? DEFAULT_MAX_SESSIONS)
  const maxReceipts = Math.max(1, options.maxReceipts ?? DEFAULT_MAX_RECEIPTS)
  const maxRows = Math.max(1, options.maxRows ?? DEFAULT_MAX_ROWS)
  const loaded = read(file)
  let document = loaded.document

  const persist = (rows: readonly ArtifactUsageRow[]): void => {
    const bounded = rows.slice(-maxRows)
    write(file, { version: 2, rows: bounded })
    document = { version: 2, rows: bounded }
  }

  return {
    file,
    issue: loaded.issue,
    record(input) {
      const rowScope = input.scopeKey ?? 'default'
      const index = document.rows.findIndex(row => row.name === input.name && row.digest === input.digest && row.scopeKey === rowScope)
      const existing = index < 0 ? undefined : document.rows[index]
      if (existing?.receiptIds.includes(input.receiptId) === true) return
      const sessions = existing?.sessions ?? []
      const seenSession = input.sessionId !== undefined && sessions.includes(input.sessionId)
      const nextSessions = input.sessionId === undefined || seenSession
        ? sessions
        : [...sessions, input.sessionId].slice(-maxSessions)
      const sessionTotal = existing === undefined
        ? (input.sessionId === undefined ? 0 : 1)
        : (input.sessionId !== undefined && !seenSession ? existing.sessionTotal + 1 : existing.sessionTotal)
      const failureClass = input.outcome === 'failed' ? normalizeFailureClass(input.failureClass) : undefined
      const existingClasses = existing?.failureClasses ?? []
      const nextClasses = failureClass !== undefined && !existingClasses.includes(failureClass)
        ? [...existingClasses, failureClass].slice(-DEFAULT_MAX_FAILURE_CLASSES)
        : existingClasses
      const next: ArtifactUsageRow = {
        name: input.name,
        digest: input.digest,
        uses: (existing?.uses ?? 0) + 1,
        failures: (existing?.failures ?? 0) + (input.outcome === 'failed' ? 1 : 0),
        sessions: nextSessions,
        sessionTotal,
        lastAt: input.at ?? new Date().toISOString(),
        failureClasses: nextClasses,
        receiptIds: [...(existing?.receiptIds ?? []), input.receiptId].slice(-maxReceipts),
        scopeKey: rowScope,
        verifiedCorrect: existing?.verifiedCorrect ?? 0,
        overridden: existing?.overridden ?? 0,
        ...(existing?.lastVerifiedAt === undefined ? {} : { lastVerifiedAt: existing.lastVerifiedAt }),
        ...(existing?.verifiedBy === undefined ? {} : { verifiedBy: existing.verifiedBy }),
        ...(existing?.verificationScope === undefined ? {} : { verificationScope: existing.verificationScope }),
      }
      const rows = [...document.rows]
      if (index < 0) rows.push(next)
      else rows[index] = next
      try {
        persist(rows)
      } catch {
        // Usage evidence is observability: a failed write degrades the record,
        // never the artifact run. Keep the in-memory view authoritative for this
        // process so the current session still counts.
        document = { version: 2, rows: rows.slice(-maxRows) }
      }
    },
    evidence(name, digest) {
      let uses = 0
      let sessions = 0
      let failures = 0
      for (const row of document.rows) {
        if (row.name !== name) continue
        if (digest !== undefined && row.digest !== digest) continue
        uses += row.uses
        sessions += row.sessionTotal
        failures += row.failures
      }
      return { uses, sessions, failures }
    },
    quality(name, digest) {
      const classes: string[] = []
      let failures = 0
      for (const row of document.rows) {
        if (row.name !== name) continue
        if (digest !== undefined && row.digest !== digest) continue
        failures += row.failures
        for (const failureClass of row.failureClasses) {
          if (!classes.includes(failureClass)) classes.push(failureClass)
        }
      }
      const bounded = classes.slice(0, DEFAULT_MAX_FAILURE_CLASSES)
      return failures > 0 && bounded[0] !== undefined
        ? { failureClasses: bounded, knownFailure: bounded[0] }
        : { failureClasses: bounded }
    },
    recordVerification(input) {
      const name = typeof input.name === 'string' ? input.name.trim() : ''
      const digest = typeof input.digest === 'string' ? input.digest.trim() : ''
      const verifiedBy = typeof input.verifiedBy === 'string' ? input.verifiedBy.trim() : ''
      const scopeKey = typeof input.scopeKey === 'string' ? input.scopeKey.trim() : ''
      if (name.length === 0) throw new Error('recordVerification requires a non-empty artifact name')
      if (digest.length === 0) throw new Error('recordVerification requires a non-empty digest')
      if (input.outcome !== 'correct' && input.outcome !== 'overridden') {
        throw new Error('recordVerification outcome must be "correct" or "overridden"; got ' + String(input.outcome))
      }
      if (verifiedBy.length === 0) {
        throw new Error('recordVerification requires a non-empty verifiedBy (caller identity); a mark without an identified caller is refused')
      }
      if (scopeKey.length === 0) {
        throw new Error('recordVerification requires a non-empty scopeKey; a mark without a caller scope is refused')
      }
      const at = input.at ?? new Date().toISOString()
      const index = document.rows.findIndex(row => row.name === name && row.digest === digest && row.scopeKey === scopeKey)
      const existing = index < 0 ? undefined : document.rows[index]
      const next: ArtifactUsageRow = {
        name,
        digest,
        uses: existing?.uses ?? 0,
        failures: existing?.failures ?? 0,
        sessions: existing?.sessions ?? [],
        sessionTotal: existing?.sessionTotal ?? 0,
        lastAt: existing?.lastAt ?? at,
        failureClasses: existing?.failureClasses ?? [],
        receiptIds: existing?.receiptIds ?? [],
        scopeKey,
        verifiedCorrect: (existing?.verifiedCorrect ?? 0) + (input.outcome === 'correct' ? 1 : 0),
        overridden: (existing?.overridden ?? 0) + (input.outcome === 'overridden' ? 1 : 0),
        lastVerifiedAt: at,
        verifiedBy,
        verificationScope: scopeKey,
      }
      const rows = [...document.rows]
      if (index < 0) rows.push(next)
      else rows[index] = next
      try {
        persist(rows)
      } catch {
        document = { version: 2, rows: rows.slice(-maxRows) }
      }
    },
    verification(name, digest, scopeKey) {
      let verifiedCorrect = 0
      let overridden = 0
      let lastVerifiedAt: string | undefined
      let verifiedBy: string | undefined
      let verificationScope: string | undefined
      for (const row of document.rows) {
        if (row.name !== name) continue
        if (digest !== undefined && row.digest !== digest) continue
        if (row.scopeKey !== scopeKey) continue
        verifiedCorrect += row.verifiedCorrect
        overridden += row.overridden
        if (row.lastVerifiedAt !== undefined && (lastVerifiedAt === undefined || row.lastVerifiedAt > lastVerifiedAt)) {
          lastVerifiedAt = row.lastVerifiedAt
          verifiedBy = row.verifiedBy
          verificationScope = row.verificationScope
        }
      }
      return {
        verifiedCorrect,
        overridden,
        ...(lastVerifiedAt === undefined ? {} : { lastVerifiedAt }),
        ...(verifiedBy === undefined ? {} : { verifiedBy }),
        ...(verificationScope === undefined ? {} : { verificationScope }),
      }
    },
    rows() {
      return [...document.rows]
    },
  }
}
