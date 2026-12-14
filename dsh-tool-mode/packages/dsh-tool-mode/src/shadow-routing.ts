/**
 * R27: host shadow decision wrapper (served-answer withholding).
 *
 * When adoption.shadow is enabled and the band has NOT graduated, a local decision payload
 * is still produced by the extension but the SERVED answer is withheld: the answer field is
 * null, abstained is true, reliability is null, and shadow is true. Probabilities, margin,
 * scope and the audit thresholds are preserved so the prediction can be scored later. No
 * ledger row is written here: at call time there is no verified outcome.
 *
 * @module shadow-routing
 */

/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-runtime-typeof, anti-slop/no-unsafe-dictionary-type -- SAFETY: this module inspects an untrusted decision payload and narrows it field by field before copying it. */

import {
  graduationForBand,
  loadShadowGraduationThresholds,
} from './shadow-graduation.ts'
import { isShadowBand, type ShadowRow } from './shadow-ledger.ts'

/** Wrapper options; the caller computes graduation conservatively. */
export interface ShadowDecisionOptions {
  readonly enabled: boolean
  readonly graduated: boolean
}

/** What the wrapper did to a withheld prediction. */
export interface ShadowDecisionEvidence {
  readonly band: string
  readonly withheld: true
  readonly shadow: true
}

/** The wrapper outcome: the served value and, when withheld, its evidence. */
export interface ShadowDecisionOutcome {
  readonly value: unknown
  readonly evidence?: ShadowDecisionEvidence
}

const ANSWER_FIELDS = ['decision', 'chosen', 'score'] as const

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Whether the value is a local decision payload the wrapper recognizes. */
function isDecisionPayload(value: unknown): value is Record<string, unknown> {
  if (!isRecord(value)) return false
  if (!isRecord(value['probabilities'])) return false
  return ANSWER_FIELDS.some(field => field in value)
}

/**
 * Whether a DECLARED output schema admits the additive R27 `shadow` marker.
 *
 * The host must not add a field an older installed extension's schema never declared: that
 * would serve a payload its own contract rejects. Only a schema carrying the optional
 * `shadow` property is eligible, so the wrapper degrades safely on pre-2.1.0 extensions.
 * @param schema - the declared output schema (untrusted JSON).
 * @returns true when `properties.shadow` is present.
 */
export function declaresShadow(schema: unknown): boolean {
  if (!isRecord(schema)) return false
  const properties = schema['properties']
  return isRecord(properties) && 'shadow' in properties
}

/**
 * The R27 band for a decision payload: `judgment:<scope>`, or null when the scope is
 * unknown (never an invented band).
 * @param payload - the untrusted payload.
 * @returns the fixed band key, or null.
 */
export function bandFromDecision(payload: unknown): string | null {
  if (!isRecord(payload)) return null
  const scope = payload['scope']
  if (scope !== 'in-scope' && scope !== 'out-of-scope') return null
  return 'judgment:' + scope
}

/**
 * Apply the shadow wrapper to a served decision value.
 *
 * enabled=false, graduated=true, an unknown payload, or an unknown scope returns the value
 * UNCHANGED (identity, not a copy). Otherwise the answer field becomes null, abstained and
 * shadow are true, reliability is null, and probabilities/margin/scope/audit fields survive.
 * @param value - the dispatched decision result.
 * @param options - the kill switch and the conservative graduation verdict.
 * @returns the served value plus evidence when withheld.
 */
export function shadowDecisionResult(value: unknown, options: ShadowDecisionOptions): ShadowDecisionOutcome {
  if (!options.enabled || options.graduated) return { value }
  if (!isDecisionPayload(value)) return { value }
  const band = bandFromDecision(value)
  if (band === null) return { value }
  const answerField = ANSWER_FIELDS.find(field => field in value)
  if (answerField === undefined) return { value }
  return {
    value: {
      ...value,
      [answerField]: null,
      abstained: true,
      reliability: null,
      shadow: true,
    },
    evidence: { band, withheld: true, shadow: true },
  }
}

/**
 * Conservative host graduation: a band is served only when the reviewed threshold exists AND
 * the supplied ledger rows graduate THAT band. Unset/unreviewed config, no rows, or a
 * different band all return false (shadow stays on).
 * @param configPath - adoption.shadowGraduationFile (empty/unset means shadow).
 * @param rows - the caller's shadow rows (empty at the host call path today).
 * @param band - the payload's band (null/unknown means no graduation).
 * @returns true only for a reviewed, graduated band.
 */
export function shadowGraduationFor(
  configPath: string | undefined,
  rows: readonly ShadowRow[],
  band: string | null,
): boolean {
  if (configPath === undefined || configPath.length === 0) return false
  if (band === null || !isShadowBand(band)) return false
  const thresholds = loadShadowGraduationThresholds(configPath)
  if (thresholds.status !== 'reviewed') return false
  return graduationForBand(rows, band, thresholds).status === 'GRADUATED'
}
