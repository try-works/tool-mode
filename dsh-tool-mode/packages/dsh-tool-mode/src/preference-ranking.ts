/**
 * R24: pure verified-preference ranking core.
 *
 * Verified accuracy is correct/samples over VERIFIED outcomes only, and it is used only when
 * the candidate has at least the CALLER-SUPPLIED minimum sample floor. Caller-reported
 * outcomes are labelled evidence: they are reported in the row but never enter the rate or
 * its denominator. A row below the floor (or with zero verified samples) falls back to the
 * structural order (perItem > aggregate > name) and carries NO score; this is the R26-compatible
 * zero-sample fallback. Ordering is deterministic and the result is bounded.
 *
 * @module preference-ranking
 */

/* oxlint-disable anti-slop/no-runtime-typeof -- SAFETY: rankToolsByPreference is the public boundary; it validates the untrusted candidates/options shapes before any scoring. */

/** A verified outcome count: samples observed and how many were correct. */
export interface PreferenceOutcome {
  readonly samples: number
  readonly correct: number
}

/** One tool candidate for the preference ranking. */
export interface PreferenceCandidate {
  readonly name: string
  readonly capability: string
  readonly perItem: boolean
  readonly aggregate: boolean
  /** Machine/caller-verified outcomes; the ONLY input to the verified rate. */
  readonly verified?: PreferenceOutcome
  /** Caller-reported outcomes; labelled, never the denominator. */
  readonly callerReported?: PreferenceOutcome
}

/**
 * Compare two verified outcomes by correct/samples (higher rate first).
 *
 * A zero-sample outcome is a non-vote and sorts LAST (never treated as 0% correct). This is
 * the shared comparator the digest ranking uses too, so the two orderings cannot drift.
 * @param left - one verified outcome.
 * @param right - the other verified outcome.
 * @returns negative when left ranks first, positive when right does, zero for equal.
 */
export function compareVerifiedOutcomes(left: PreferenceOutcome, right: PreferenceOutcome): number {
  const leftRate = left.samples > 0 ? left.correct / left.samples : null
  const rightRate = right.samples > 0 ? right.correct / right.samples : null
  if (leftRate === null) return rightRate === null ? 0 : 1
  if (rightRate === null) return -1
  return rightRate - leftRate
}

/** Ranking options. `minimumSamples` is REQUIRED: there is no invented default floor. */
export interface PreferenceRankingOptions {
  /** The minimum verified sample count for a row to be scored. Integer >= 1. */
  readonly minimumSamples: number
  /** Optional output bound, 1..100; absent means the 100-row hard bound. */
  readonly limit?: number
}

/** The labelled caller-reported evidence carried in a ranked row (never a denominator). */
export interface RankedCallerReported {
  readonly samples: number
  readonly correct: number
  readonly labelled: true
}

/** One ranked tool. */
export interface RankedPreference {
  readonly name: string
  readonly capability: string
  readonly perItem: boolean
  readonly aggregate: boolean
  /** 'verified' only when the row met the sample floor; otherwise 'structural'. */
  readonly basis: 'verified' | 'structural'
  /** correct/samples over verified outcomes, or null for a structural row. */
  readonly verifiedRate: number | null
  /** The verified sample count actually used (0 when none). */
  readonly verifiedSamples: number
  /** Caller-reported evidence, always labelled; never used for ordering. */
  readonly callerReported: RankedCallerReported
}

/** The hard output bound; no caller option can exceed it. */
export const MAX_RANKED_TOOLS = 100

function fail(message: string): never {
  throw new Error('preference-ranking: ' + message)
}

function validateOutcome(label: string, outcome: PreferenceOutcome): void {
  if (!Number.isInteger(outcome.samples) || outcome.samples < 0) {
    fail(label + '.samples must be a non-negative integer; got ' + String(outcome.samples))
  }
  if (!Number.isInteger(outcome.correct) || outcome.correct < 0 || outcome.correct > outcome.samples) {
    fail(label + '.correct must be an integer in [0, samples]; got ' + String(outcome.correct))
  }
}

interface RankingBounds {
  readonly minimumSamples: number
  readonly limit: number
}

function validateOptions(options: PreferenceRankingOptions | undefined): RankingBounds {
  if (options === undefined || options === null || typeof options !== 'object') {
    fail('minimumSamples (the sample floor) is required; no default is invented')
  }
  const { minimumSamples } = options
  if (!Number.isInteger(minimumSamples) || minimumSamples < 1) {
    fail('minimumSamples must be an integer >= 1; got ' + String(minimumSamples))
  }
  if (options.limit === undefined) return { minimumSamples, limit: MAX_RANKED_TOOLS }
  if (!Number.isInteger(options.limit) || options.limit < 1 || options.limit > MAX_RANKED_TOOLS) {
    fail('limit must be an integer in [1, ' + String(MAX_RANKED_TOOLS) + ']; got ' + String(options.limit))
  }
  return { minimumSamples, limit: options.limit }
}

function validateCandidates(candidates: readonly PreferenceCandidate[] | undefined): void {
  if (!Array.isArray(candidates)) fail('candidates must be an array')
  const names = new Set<string>()
  for (const [index, candidate] of candidates.entries()) {
    const label = 'candidate #' + String(index + 1)
    if (typeof candidate !== 'object' || candidate === null) fail(label + ' must be an object')
    if (typeof candidate.name !== 'string' || candidate.name.trim().length === 0) fail(label + '.name must be a non-empty string')
    if (names.has(candidate.name)) fail('duplicate candidate name ' + JSON.stringify(candidate.name))
    names.add(candidate.name)
    if (typeof candidate.capability !== 'string') fail(label + '.capability must be a string')
    if (typeof candidate.perItem !== 'boolean') fail(label + '.perItem must be a boolean')
    if (typeof candidate.aggregate !== 'boolean') fail(label + '.aggregate must be a boolean')
    if (candidate.verified !== undefined) validateOutcome(label + '.verified', candidate.verified)
    if (candidate.callerReported !== undefined) validateOutcome(label + '.callerReported', candidate.callerReported)
  }
}

/** Structural order: perItem first, then aggregate, then the deterministic name order. */
function structuralCompare(left: RankedPreference, right: RankedPreference): number {
  if (left.perItem !== right.perItem) return left.perItem ? -1 : 1
  if (left.aggregate !== right.aggregate) return left.aggregate ? -1 : 1
  if (left.name < right.name) return -1
  if (left.name > right.name) return 1
  return 0
}

function toRanked(candidate: PreferenceCandidate, minimumSamples: number): RankedPreference {
  const verified = candidate.verified
  const eligible = verified !== undefined && verified.samples >= minimumSamples
  const callerReported = candidate.callerReported
  return {
    name: candidate.name,
    capability: candidate.capability,
    perItem: candidate.perItem,
    aggregate: candidate.aggregate,
    basis: eligible ? 'verified' : 'structural',
    verifiedRate: eligible && verified !== undefined ? verified.correct / verified.samples : null,
    verifiedSamples: verified === undefined ? 0 : verified.samples,
    callerReported: {
      samples: callerReported === undefined ? 0 : callerReported.samples,
      correct: callerReported === undefined ? 0 : callerReported.correct,
      labelled: true,
    },
  }
}

/**
 * Rank tool candidates by verified preference (R24).
 *
 * Graduated rows (verified samples >= minimumSamples) are ordered by verified accuracy
 * (correct/samples), ties by perItem > aggregate > name. Rows below the floor or with no
 * verified samples are ordered structurally and carry verifiedRate null (never a score).
 * Caller-reported outcomes are labelled in every row but never affect the order or the rate
 * denominator. The result is deterministic and capped at MAX_RANKED_TOOLS (or options.limit).
 * @param candidates - the candidates; the input array is not mutated.
 * @param options - minimumSamples (required) and optional limit.
 * @returns the bounded deterministic ranking.
 */
export function rankToolsByPreference(
  candidates: readonly PreferenceCandidate[],
  options: PreferenceRankingOptions,
): readonly RankedPreference[] {
  const bounds = validateOptions(options)
  validateCandidates(candidates)
  const rows = candidates.map(candidate => toRanked(candidate, bounds.minimumSamples))
  const verified = rows.filter(row => row.basis === 'verified')
  const structural = rows.filter(row => row.basis === 'structural')
  verified.sort((left, right) => {
    const delta = (right.verifiedRate ?? 0) - (left.verifiedRate ?? 0)
    return delta !== 0 ? delta : structuralCompare(left, right)
  })
  structural.sort(structuralCompare)
  return [...verified, ...structural].slice(0, bounds.limit)
}
