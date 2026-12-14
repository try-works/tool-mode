/**
 * R27: per-band shadow graduation (core only; no router wiring).
 *
 * A band graduates ONLY when it has at least 100 RULE-VERIFIED samples AND the rule-verified
 * accuracy is at least a REVIEWED threshold loaded from shadow-graduation.json. A missing,
 * corrupt, proposed or partial config returns BLOCKED with a named code and no default.
 * Caller-reported outcomes are counted and labelled but are never the accuracy denominator,
 * so they can never graduate a band alone. Unknown bands are rejected.
 *
 * @module shadow-graduation
 */

/* oxlint-disable anti-slop/no-runtime-typeof, anti-slop/no-unsafe-dictionary-type, anti-slop/no-known-value-widening -- SAFETY: loadShadowGraduationThresholds is the persisted-JSON boundary; it validates untrusted config and returns blocked instead of throwing. */

import { readFileSync } from 'node:fs'

import { isShadowBand, type ShadowRow } from './shadow-ledger.js'

/** The fixed sample floor: >=100 rule-verified outcomes are required to graduate. */
export const MIN_RULE_VERIFIED_SAMPLES = 100

/** The reviewed graduation values that may move a band out of shadow. */
export interface ReviewedShadowThresholds {
  readonly graduationThreshold: number
  readonly graduationThresholdReviewedAt: string
}

/** Named blocked codes for the graduation threshold loader. */
export type ShadowGraduationBlockedCode =
  | 'SHADOW_GRADUATION_UNREADABLE'
  | 'SHADOW_GRADUATION_NOT_REVIEWED'
  | 'SHADOW_GRADUATION_INVALID'

/** The reviewed threshold, or a named blocked reason with no invented value. */
export type ShadowGraduationThresholdOutcome =
  | { readonly status: 'reviewed'; readonly thresholds: ReviewedShadowThresholds }
  | { readonly status: 'blocked'; readonly code: ShadowGraduationBlockedCode; readonly reason: string; readonly missing: readonly string[] }

/** One band's graduation evidence and verdict. All results echo the evidence counts. */
export interface ShadowGraduationEvidence {
  readonly band: string
  readonly ruleVerifiedSamples: number
  readonly ruleVerifiedCorrect: number
  readonly callerReportedSamples: number
  readonly callerReportedCorrect: number
  /** Caller-reported outcomes are always labelled, never the denominator. */
  readonly callerReportedLabelled: true
  /** Rule-verified correct/samples, or null when no rule-verified samples exist. */
  readonly accuracy: number | null
  /** The reviewed threshold, or null when the config is blocked. */
  readonly threshold: number | null
}

/** The per-band graduation outcome. */
export type ShadowGraduation =
  | (ShadowGraduationEvidence & { readonly status: 'GRADUATED' })
  | (ShadowGraduationEvidence & { readonly status: 'SHADOW'; readonly code: 'SHADOW_BELOW_THRESHOLD'; readonly reason: string })
  | (ShadowGraduationEvidence & { readonly status: 'NOT_RUN'; readonly code: 'SHADOW_SAMPLE_FLOOR'; readonly reason: string })
  | (ShadowGraduationEvidence & { readonly status: 'BLOCKED'; readonly code: ShadowGraduationBlockedCode; readonly reason: string })

function blocked(code: ShadowGraduationBlockedCode, reason: string, missing: readonly string[] = []): ShadowGraduationThresholdOutcome {
  return { status: 'blocked', code, reason, missing }
}

/**
 * Load and validate the reviewed shadow graduation threshold.
 * The committed config is PROPOSED (threshold null, status "proposed"), so this returns
 * BLOCKED with SHADOW_GRADUATION_NOT_REVIEWED and NO value.
 * @param path - the config path (committed or a temp reviewed fixture).
 * @returns the reviewed threshold or a named blocked reason.
 */
export function loadShadowGraduationThresholds(path: string): ShadowGraduationThresholdOutcome {
  let raw: string
  try {
    raw = readFileSync(path, 'utf8')
  } catch (cause) {
    return blocked('SHADOW_GRADUATION_UNREADABLE', 'the shadow graduation config cannot be read: ' + (cause instanceof Error ? cause.message : String(cause)))
  }
  let document: unknown
  try {
    document = JSON.parse(raw)
  } catch (cause) {
    return blocked('SHADOW_GRADUATION_UNREADABLE', 'the shadow graduation config is not valid JSON: ' + (cause instanceof Error ? cause.message : String(cause)))
  }
  if (typeof document !== 'object' || document === null || Array.isArray(document)) {
    return blocked('SHADOW_GRADUATION_INVALID', 'the shadow graduation config must be an object', ['document'])
  }
  // SAFETY: document is checked to be a non-array object immediately above; this is the
  // persisted config boundary.
  const record = document as Record<string, unknown>
  if (record['status'] !== 'reviewed') {
    return blocked(
      'SHADOW_GRADUATION_NOT_REVIEWED',
      'the shadow graduation threshold is not reviewed (status: ' + String(record['status']) + '); graduation is BLOCKED and no default is invented',
      ['status', 'graduationThreshold', 'graduationThresholdReviewedAt'],
    )
  }
  const missing: string[] = []
  const reviewedAt = record['graduationThresholdReviewedAt']
  if (typeof reviewedAt !== 'string' || reviewedAt.trim().length === 0 || !Number.isFinite(Date.parse(reviewedAt))) {
    missing.push('graduationThresholdReviewedAt')
  }
  const threshold = record['graduationThreshold']
  if (typeof threshold !== 'number' || !Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    missing.push('graduationThreshold')
  }
  if (missing.length > 0) {
    return blocked('SHADOW_GRADUATION_INVALID', 'the reviewed shadow graduation config has invalid or missing fields: ' + missing.join(', '), missing)
  }
  // SAFETY: the checks above established a finite threshold in [0,1] and a non-empty
  // parseable reviewedAt; the assertions only restate that validated invariant.
  return {
    status: 'reviewed',
    thresholds: {
      graduationThreshold: threshold as number,
      graduationThresholdReviewedAt: reviewedAt as string,
    },
  }
}

function evidence(band: string, rows: readonly ShadowRow[], threshold: number | null): ShadowGraduationEvidence {
  const bandRows = rows.filter(row => row.band === band)
  const rule = bandRows.filter(row => row.outcomeKind === 'rule-verified')
  const caller = bandRows.filter(row => row.outcomeKind === 'caller-reported')
  const ruleVerifiedCorrect = rule.filter(row => row.verifiedOutcome).length
  return {
    band,
    ruleVerifiedSamples: rule.length,
    ruleVerifiedCorrect,
    callerReportedSamples: caller.length,
    callerReportedCorrect: caller.filter(row => row.verifiedOutcome).length,
    callerReportedLabelled: true,
    accuracy: rule.length === 0 ? null : ruleVerifiedCorrect / rule.length,
    threshold,
  }
}

/**
 * Compute one band's graduation verdict (R27).
 *
 * Both conditions are required: >=100 rule-verified samples AND rule-verified accuracy >= the
 * reviewed threshold. A blocked threshold config returns BLOCKED; fewer than 100 samples is
 * NOT_RUN (the band keeps shadowing); a lower accuracy is SHADOW. Caller-reported outcomes
 * are counted/labelled only and never graduate. An unknown band is rejected.
 * @param rows - all shadow rows (any bands).
 * @param band - the fixed family:scope band to decide.
 * @param thresholds - the loader outcome (reviewed or blocked).
 * @returns the per-band verdict with its evidence.
 */
export function graduationForBand(
  rows: readonly ShadowRow[],
  band: string,
  thresholds: ShadowGraduationThresholdOutcome,
): ShadowGraduation {
  if (!isShadowBand(band)) throw new Error('shadow-graduation: unknown band ' + JSON.stringify(band))
  if (!Array.isArray(rows)) throw new Error('shadow-graduation: rows must be an array')
  if (thresholds.status === 'blocked') {
    return { status: 'BLOCKED', code: thresholds.code, reason: thresholds.reason, ...evidence(band, rows, null) }
  }
  const threshold = thresholds.thresholds.graduationThreshold
  const measured = evidence(band, rows, threshold)
  if (measured.ruleVerifiedSamples < MIN_RULE_VERIFIED_SAMPLES) {
    return {
      status: 'NOT_RUN',
      code: 'SHADOW_SAMPLE_FLOOR',
      reason: 'only ' + String(measured.ruleVerifiedSamples) + ' rule-verified samples; at least '
        + String(MIN_RULE_VERIFIED_SAMPLES) + ' are required, so the band keeps shadowing',
      ...measured,
    }
  }
  const accuracy = measured.accuracy ?? 0
  if (accuracy < threshold) {
    return {
      status: 'SHADOW',
      code: 'SHADOW_BELOW_THRESHOLD',
      reason: 'rule-verified accuracy ' + String(accuracy) + ' is below the reviewed threshold ' + String(threshold),
      ...measured,
    }
  }
  return { status: 'GRADUATED', ...measured }
}
