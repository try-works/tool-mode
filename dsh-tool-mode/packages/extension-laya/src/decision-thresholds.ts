/**
 * R19: the REVIEWED decision thresholds loader.
 *
 * The committed `config/decision-thresholds.json` is a PROPOSAL: status "proposed", every
 * ReviewedAt null. This loader NEVER substitutes a default (no borrowed JEV 0.10, plan O7).
 * It returns a BLOCKED outcome naming what is missing until an operator reviews a file, and
 * only then exposes the reviewed values.
 *
 * @module decision-thresholds
 */

/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-runtime-typeof, anti-slop/no-unsafe-dictionary-type, anti-slop/require-safety-comment-for-type-assertion -- SAFETY: this module is the persisted JSON boundary; loadDecisionThresholds parses an untrusted thresholds file, validates every field with the predicates below, and only then narrows into ReviewedDecisionThresholds. */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** The committed (currently PROPOSED) thresholds file in this package. */
export const DEFAULT_DECISION_THRESHOLDS_PATH = fileURLToPath(new URL('../config/decision-thresholds.json', import.meta.url))

/** The reviewed values a caller may use. */
export interface ReviewedDecisionThresholds {
  /** Top-two gap below which choose/test abstains. */
  readonly abstainMargin: number
  /** Provenance: when the abstain margin was reviewed. */
  readonly abstainMarginReviewedAt: string
  /** Top-two gap at or above which the answer is trusted. */
  readonly trustMargin: number
  /** Provenance: when the trust margin was reviewed. */
  readonly trustMarginReviewedAt: string
  /** Maximum number of correct rows the gate may lose on the reviewed set. */
  readonly coverageBudget: number
}

/** The named reasons the gate is blocked. */
export type DecisionThresholdsBlockedCode =
  | 'THRESHOLDS_UNREADABLE'
  | 'THRESHOLDS_INVALID'
  | 'THRESHOLDS_NOT_REVIEWED'
  | 'THRESHOLDS_PROVENANCE_REQUIRED'

/** A blocked gate: a named reason, never invented thresholds. */
export interface DecisionThresholdsBlocked {
  readonly status: 'blocked'
  readonly code: DecisionThresholdsBlockedCode
  readonly message: string
  readonly missing: readonly string[]
}

/** The loader outcome. Only a reviewed file yields thresholds. */
export type DecisionThresholdsOutcome =
  | { readonly status: 'reviewed'; readonly thresholds: ReviewedDecisionThresholds }
  | DecisionThresholdsBlocked

function blocked(
  code: DecisionThresholdsBlockedCode,
  message: string,
  missing: readonly string[] = [],
): DecisionThresholdsBlocked {
  return { status: 'blocked', code, message, missing }
}

/** Whether a value is a finite probability in [0,1]. */
function isUnit(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
}

/** Whether a value is a non-empty, parseable provenance timestamp. */
function isProvenance(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && Number.isFinite(Date.parse(value))
}

/** Whether a value is a non-negative integer budget. */
function isBudget(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0
}

/**
 * Load and validate the reviewed thresholds.
 *
 * Order: unreadable/unparseable → blocked; status !== 'reviewed' → blocked; a null
 * ReviewedAt under a reviewed status → provenance blocked; wrong/missing values → invalid
 * blocked. A blocked outcome carries NO thresholds.
 * @param configPath - the JSON file; defaults to this package's committed config.
 * @returns the reviewed thresholds or a named blocked reason.
 */
export function loadDecisionThresholds(configPath: string = DEFAULT_DECISION_THRESHOLDS_PATH): DecisionThresholdsOutcome {
  let raw: string
  try {
    raw = readFileSync(configPath, 'utf8')
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    return blocked('THRESHOLDS_UNREADABLE', 'the decision thresholds file cannot be read: ' + message)
  }
  let document: unknown
  try {
    document = JSON.parse(raw)
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause)
    return blocked('THRESHOLDS_UNREADABLE', 'the decision thresholds file is not valid JSON: ' + message)
  }
  if (typeof document !== 'object' || document === null || Array.isArray(document)) {
    return blocked('THRESHOLDS_INVALID', 'the decision thresholds file must be a JSON object')
  }
  const record = document as Record<string, unknown>
  if (record['status'] !== 'reviewed') {
    return blocked(
      'THRESHOLDS_NOT_REVIEWED',
      'the decision thresholds are not reviewed (status: ' + String(record['status']) + '); '
        + 'R19 is BLOCKED until an operator reviews a file, and no default margin is invented',
      ['status', 'abstainMarginReviewedAt', 'trustMarginReviewedAt', 'coverageBudget'],
    )
  }

  const provenanceMissing: string[] = []
  if (!isProvenance(record['abstainMarginReviewedAt'])) provenanceMissing.push('abstainMarginReviewedAt')
  if (!isProvenance(record['trustMarginReviewedAt'])) provenanceMissing.push('trustMarginReviewedAt')
  if (provenanceMissing.length > 0) {
    return blocked(
      'THRESHOLDS_PROVENANCE_REQUIRED',
      'a reviewed decision thresholds file requires non-empty provenance: ' + provenanceMissing.join(', '),
      provenanceMissing,
    )
  }

  const invalid: string[] = []
  if (!isUnit(record['abstainMargin'])) invalid.push('abstainMargin')
  if (!isUnit(record['trustMargin'])) invalid.push('trustMargin')
  if (!isBudget(record['coverageBudget'])) invalid.push('coverageBudget')
  if (invalid.length > 0) {
    return blocked(
      'THRESHOLDS_INVALID',
      'the reviewed decision thresholds have invalid values: ' + invalid.join(', '),
      invalid,
    )
  }

  return {
    status: 'reviewed',
    thresholds: {
      abstainMargin: record['abstainMargin'] as number,
      abstainMarginReviewedAt: record['abstainMarginReviewedAt'] as string,
      trustMargin: record['trustMargin'] as number,
      trustMarginReviewedAt: record['trustMarginReviewedAt'] as string,
      coverageBudget: record['coverageBudget'] as number,
    },
  }
}
