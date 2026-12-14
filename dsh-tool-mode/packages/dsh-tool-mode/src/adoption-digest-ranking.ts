/**
 * Phase 3: pure ranking for the directive digest.
 *
 * The digest may name only ONE artifact imperatively, so preference must be explainable and
 * stable. R14: EVIDENCE comes first — uses, then fewer failures; an author verification
 * clause and "kept over draft" break ties before scope or recency. Recency is a tie-break,
 * never a reason to recommend a 0-use draft over a 100-use artifact. A low-quality artifact
 * (`uses > 0 && failures >= uses / 2`) is removed entirely.
 *
 * This module performs no I/O and keeps no state, so the host can recompute the order on
 * every prompt assembly.
 *
 * @module adoption-digest-ranking
 */

import type { ArtifactScope } from './artifact-promotion.ts'
import { compareVerifiedOutcomes } from './preference-ranking.ts'

/** The scopes a digest candidate can come from (caller scope = the session scope). */
export type AdoptionScope = ArtifactScope

/** One caller-visible artifact, with the evidence the digest may mention. */
export interface AdoptionDigestCandidate {
  /** The stored name (for example `lang_counts`). */
  readonly name: string
  /** The callable name (for example `workflow_lang_counts`). */
  readonly callableName: string
  /** What the artifact is for; rendered as the directive purpose. */
  readonly description: string
  readonly scope: AdoptionScope
  readonly uses: number
  readonly failures: number
  /** Distinct sessions, when the caller has that evidence. */
  readonly sessions?: number
  /** ISO timestamp of the most recent use, when known. */
  readonly lastUsedAt?: string
  /**
   * Evidence-backed failure class (a failed receipt/authoring error code), never model prose.
   * The digest may render it as `Known failure: ...`.
   */
  readonly knownFailure?: string
  /** The caller session, required to make a session-scope row visible. */
  readonly sessionId?: string
  /** True for an auto-kept row that has not been verified by a human. */
  readonly unverified?: boolean
  /** Author-supplied verification or known-failure note. */
  readonly verification?: string
  /** A compact call signature, for example `{ texts: string[] }`. */
  readonly callSignature?: string
  /** True when the input schema takes a list, so the digest can ask for one batched call. */
  readonly batch?: boolean
  /** R11: the artifact declares a one-call perItem mode. */
  readonly perItem?: boolean
  /** R8: the author's declared output granularity. */
  readonly verifiability?: 'per-item' | 'aggregate'
  /** R24: caller-reported correct verifications for THIS caller's scope. */
  readonly verifiedCorrect?: number
  /** R24: caller-reported overrides for THIS caller's scope. */
  readonly overridden?: number
  /** R24: most recent verification instant, used to break equal verified rates. */
  readonly lastVerifiedAt?: string
}

/** Higher wins. Session is the caller's own scope. */
export const ADOPTION_SCOPE_PRIORITY: Readonly<Record<AdoptionScope, number>> = Object.freeze({
  session: 3,
  workspace: 2,
  global: 1,
})

/**
 * Whether an artifact has enough contrary evidence to be excluded.
 * An unused artifact (uses 0) is not low-quality; it simply has no evidence yet.
 * @param candidate - the artifact evidence.
 * @returns true when failures have reached half of the uses.
 */
export function isLowQuality(candidate: AdoptionDigestCandidate): boolean {
  return candidate.uses > 0 && candidate.failures >= candidate.uses / 2
}

/** Parse a last-used timestamp to milliseconds; missing/invalid is oldest. */
function lastUsedMs(candidate: AdoptionDigestCandidate): number {
  if (candidate.lastUsedAt === undefined) return Number.NEGATIVE_INFINITY
  const parsed = Date.parse(candidate.lastUsedAt)
  return Number.isFinite(parsed) ? parsed : Number.NEGATIVE_INFINITY
}

/** One deterministic comparison, evidence first. */
function compareCandidates(left: AdoptionDigestCandidate, right: AdoptionDigestCandidate): number {
  /**
   * R24 verified preference: a row with recorded verifications outranks every row without
   * one; among verified rows the higher verified-correct rate wins, and recency breaks an
   * equal rate. Raw uses only order AFTER the rate (R14 evidence is the secondary key).
   */
  const leftSamples = (left.verifiedCorrect ?? 0) + (left.overridden ?? 0)
  const rightSamples = (right.verifiedCorrect ?? 0) + (right.overridden ?? 0)
  if ((leftSamples > 0) !== (rightSamples > 0)) return leftSamples > 0 ? -1 : 1
  if (leftSamples > 0 && rightSamples > 0) {
    const byRate = compareVerifiedOutcomes(
      { samples: leftSamples, correct: left.verifiedCorrect ?? 0 },
      { samples: rightSamples, correct: right.verifiedCorrect ?? 0 },
    )
    if (byRate !== 0) return byRate
    const leftVerifiedAt = left.lastVerifiedAt === undefined ? Number.NEGATIVE_INFINITY : Date.parse(left.lastVerifiedAt)
    const rightVerifiedAt = right.lastVerifiedAt === undefined ? Number.NEGATIVE_INFINITY : Date.parse(right.lastVerifiedAt)
    const byRecency = (Number.isFinite(rightVerifiedAt) ? rightVerifiedAt : Number.NEGATIVE_INFINITY)
      - (Number.isFinite(leftVerifiedAt) ? leftVerifiedAt : Number.NEGATIVE_INFINITY)
    if (byRecency !== 0) return byRecency
  }

  /**
   * R26 zero-usage fallback: with NO use evidence on either side, capability preference
   * decides (perItem > plain > aggregate) instead of the name/recency ties that would make
   * the order look arbitrary. Any use still outranks an unused artifact below.
   */
  if (left.uses === 0 && right.uses === 0) {
    const capability = (candidate: AdoptionDigestCandidate): number =>
      candidate.perItem === true ? 2 : candidate.verifiability === 'aggregate' ? 0 : 1
    const byCapability = capability(right) - capability(left)
    if (byCapability !== 0) return byCapability
  }

  // R14: evidence outranks everything. A fresh draft must never displace a used artifact.
  const byUses = right.uses - left.uses
  if (byUses !== 0) return byUses
  const byFailures = left.failures - right.failures
  if (byFailures !== 0) return byFailures
  // A kept artifact outranks an auto-kept draft at equal evidence.
  const byDraft = Number(left.unverified === true) - Number(right.unverified === true)
  if (byDraft !== 0) return byDraft
  // An author's verification clause weighs in favour of being surfaced.
  const byClause = Number(right.verification !== undefined) - Number(left.verification !== undefined)
  if (byClause !== 0) return byClause
  const bySessions = (right.sessions ?? 0) - (left.sessions ?? 0)
  if (bySessions !== 0) return bySessions
  const byScope = ADOPTION_SCOPE_PRIORITY[right.scope] - ADOPTION_SCOPE_PRIORITY[left.scope]
  if (byScope !== 0) return byScope
  const byRecent = lastUsedMs(right) - lastUsedMs(left)
  if (byRecent !== 0) return byRecent
  const byName = left.callableName.localeCompare(right.callableName)
  if (byName !== 0) return byName
  return left.name.localeCompare(right.name)
}

/**
 * Rank digest candidates and drop the ones the digest must never recommend.
 *
 * Rows with no callable name and low-quality rows are removed. One row per callable name is
 * kept (the best-ranked spelling, normally the narrowest scope). The result is deterministic
 * for the same evidence and the input array is never mutated.
 * @param candidates - caller-visible artifacts.
 * @returns the ordered candidates; empty when nothing is eligible.
 */
export function rankAdoptionCandidates(candidates: readonly AdoptionDigestCandidate[]): readonly AdoptionDigestCandidate[] {
  const eligible = candidates.filter(candidate => candidate.callableName.length > 0 && !isLowQuality(candidate))
  const sorted = [...eligible].sort(compareCandidates)
  const seen = new Set<string>()
  const ranked: AdoptionDigestCandidate[] = []
  for (const candidate of sorted) {
    if (seen.has(candidate.callableName)) continue
    seen.add(candidate.callableName)
    ranked.push(candidate)
  }
  return ranked
}
