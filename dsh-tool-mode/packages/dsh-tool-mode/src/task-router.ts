/**
 * R23 tiered task-shape router (pure, deterministic).
 *
 * Tier 1 is the reviewed pattern file; tier 2 is an INJECTED R19-gated judge that can only
 * run when the reviewed gate exists; tier 3 is no hint (the solver decides). The router
 * never calls the on-device model itself and never invents a family.
 *
 * @module task-router
 */

/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-runtime-typeof, anti-slop/no-shape-in-symbol-names -- SAFETY: this module validates the untrusted judge result and regex compilation before narrowing. "task shape" is the plan's R23 domain term, not a structural descriptor. */

import {
  isTaskShapeFamily,
  type TaskShapeFamily,
  type TaskShapePatterns,
} from './task-shape-patterns.ts'
import {
  appendShadowRow,
  isShadowBand,
  type ShadowLedgerDocument,
  type ShadowOutcomeKind,
} from './shadow-ledger.ts'
import type { ShadowGraduation } from './shadow-graduation.ts'

/** The tool each family hints (digest line: "try <tool> first"). */
export const TASK_FAMILY_TOOL_HINTS: Readonly<Record<TaskShapeFamily, string>> = Object.freeze({
  language: 'lang_detect',
  extraction: 'structured_extract',
  rerank: 'text_rerank',
  embedding: 'text_embed',
  transcription: 'stt_transcribe',
  vision: 'describe_image',
  judgment: 'decision_test',
  planning: 'tools_plan',
})

/** The tool hint for a family. */
export function toolForTaskFamily(family: TaskShapeFamily): string {
  return TASK_FAMILY_TOOL_HINTS[family]
}

/** A tier-1 match. */
export interface TaskShapeMatch {
  readonly family: TaskShapeFamily
  readonly ruleId: string
  readonly matchedCues: number
}

/** A tier-1 abstention: no rule matched, or equally specific rules tie. */
export interface TaskShapeAbstain {
  readonly family: null
  readonly reason: 'no-match' | 'ambiguous'
  readonly ruleId?: string
}

/** The classifier outcome. */
export type TaskShapeClassification = TaskShapeMatch | TaskShapeAbstain

interface RuleMatch {
  readonly ruleId: string
  readonly family: TaskShapeFamily
  readonly matchedCues: number
}

/** Test every cue/negative of one rule; invalid regexes never match. */
function matchRule(prompt: string, rule: { id: string; family: TaskShapeFamily; cues: readonly string[]; negatives: readonly string[] }): RuleMatch | undefined {
  let matchedCues = 0
  for (const cue of rule.cues) {
    try {
      if (new RegExp(cue, 'i').test(prompt)) matchedCues += 1
    } catch {
      return undefined
    }
  }
  if (matchedCues === 0) return undefined
  for (const negative of rule.negatives) {
    try {
      if (new RegExp(negative, 'i').test(prompt)) return undefined
    } catch {
      return undefined
    }
  }
  return { ruleId: rule.id, family: rule.family, matchedCues }
}

/**
 * Classify a prompt with the ordered tier-1 rules.
 *
 * The FIRST matching rule wins. A rule needs at least one cue and no negative. When two
 * matching rules have equal specificity (the same number of matched cues), the classifier
 * ABSTAINS rather than choosing by position.
 * @param prompt - the admitted task text.
 * @param patterns - reviewed rules.
 * @returns the match, or a named abstention.
 */
export function classifyTaskShape(prompt: string, patterns: TaskShapePatterns): TaskShapeClassification {
  const matches: RuleMatch[] = []
  for (const rule of patterns.rules) {
    const match = matchRule(prompt, rule)
    if (match !== undefined) matches.push(match)
  }
  const first = matches[0]
  if (first === undefined) return { family: null, reason: 'no-match' }
  const tied = matches.some((match, index) => index > 0 && match.matchedCues === first.matchedCues)
  if (tied) return { family: null, reason: 'ambiguous', ruleId: first.ruleId }
  return first
}

/** A tier-2 judge decision: a family with a top-two margin, or an explicit abstention. */
export type TaskShapeJudgeResult =
  | { readonly family: TaskShapeFamily; readonly margin: number }
  | { readonly abstain: true; readonly rationale?: string }

/** The injected R19-gated judge. A throw is treated as an abstention. */
export type TaskShapeJudge = (prompt: string) => TaskShapeJudgeResult

/** The reviewed R19 gate: tier 2 cannot run without it. */
export interface TaskShapeRouterGate {
  readonly reviewed: boolean
  readonly abstainMargin?: number
}

/** Options for routeTaskShape. */
/** A verified outcome for a shadow prediction: rule-verified truth, or a labelled caller report. */
export interface ShadowVerifiedOutcome {
  readonly verifiedOutcome: boolean
  readonly outcomeKind: ShadowOutcomeKind
}

/** R27: the router-level shadow context (production judge wiring is NOT claimed). */
export interface ShadowRouterContext {
  /** The adoption.shadow kill switch; false means the judge is never called. */
  readonly enabled: boolean
  /** The fixed R23 family:scope band, or null/unknown to turn shadow off. */
  readonly band: string | null
  /** The per-band graduation verdict (BLOCKED/NOT_RUN/SHADOW keep shadowing). */
  readonly graduation?: ShadowGraduation
  /** The per-scope ledger document; a missing/corrupt document turns shadow off. */
  readonly ledger?: ShadowLedgerDocument
  /** Verify callback: absent means no verified outcome, so NO row is written. */
  readonly verify?: (prediction: TaskShapeFamily) => ShadowVerifiedOutcome | undefined
}

/** The shadow evidence a route carries (never a served prediction on an ungraduated band). */
export interface ShadowRouteEvidence {
  readonly band: string
  /** Present only when a prediction was produced (a disabled/abstaining shadow has none). */
  readonly prediction?: TaskShapeFamily
  readonly served: boolean
  readonly recorded: boolean
  readonly ledger?: ShadowLedgerDocument
}

export interface TaskShapeRouterOptions {
  readonly patterns: TaskShapePatterns
  readonly judge?: TaskShapeJudge
  readonly gate?: TaskShapeRouterGate
  /** R27 shadow hook; absent keeps the pre-R27 behaviour byte-identical. */
  readonly shadow?: ShadowRouterContext
}

/** A routing outcome: a family and tier, or tier 3 (no hint). */
export interface TaskShapeRoute {
  readonly family: TaskShapeFamily | null
  readonly tier: 1 | 2 | 3
  readonly margin?: number
  readonly rationale: string
  /** R27: present only when the shadow hook was consulted. */
  readonly shadow?: ShadowRouteEvidence
}

/** Whether a value is a finite number in [0,1]. */
function isUnit(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
}

/**
 * Route a prompt through the three tiers.
 *
 * Tier 1 decides from the reviewed patterns; tier 2 runs ONLY with an injected judge and a
 * REVIEWED gate with a numeric margin, and only when the judge clears the margin; every
 * other path (unreviewed gate, abstention, low margin, throw) falls through to tier 3.
 * @param prompt - the admitted task text.
 * @param options - reviewed patterns, optional judge, optional gate.
 * @returns the route; tier 3 carries no family.
 */
export function routeTaskShape(prompt: string, options: TaskShapeRouterOptions): TaskShapeRoute {
  const classification = classifyTaskShape(prompt, options.patterns)
  if (classification.family !== null) {
    return {
      family: classification.family,
      tier: 1,
      rationale: 'tier 1 pattern ' + classification.ruleId + ' matched',
    }
  }
  const gate = options.gate
  const judge = options.judge
  /**
   * R27 SHADOW HOOK. Present only when the caller wired shadow: the route must then never
   * serve an ungraduated prediction. A disabled hook, an unknown band or a corrupt ledger
   * turns shadow OFF without calling the judge, so the served route is unchanged.
   */
  const shadow = options.shadow
  if (shadow !== undefined) {
    const band = typeof shadow.band === 'string' ? shadow.band : ''
    const shadowActive = shadow.enabled === true
      && band.length > 0
      && isShadowBand(band)
      && shadow.ledger !== undefined
      && shadow.ledger.version === 1
      && Array.isArray(shadow.ledger.rows)
    if (!shadowActive) {
      return {
        family: null,
        tier: 3,
        rationale: 'shadow is off (disabled, unknown band or corrupt ledger); solver decides',
        shadow: { band: typeof shadow.band === 'string' ? shadow.band : '', served: false, recorded: false },
      }
    }
    if (shadow.graduation?.status !== 'GRADUATED') {
      if (judge === undefined) {
        return {
          family: null, tier: 3, rationale: 'shadow has no judge; solver decides',
          shadow: { band, served: false, recorded: false },
        }
      }
      let prediction: TaskShapeJudgeResult
      try {
        prediction = judge(prompt)
      } catch {
        return {
          family: null, tier: 3, rationale: 'shadow judge failed; solver decides',
          shadow: { band, served: false, recorded: false },
        }
      }
      if ('abstain' in prediction || !isTaskShapeFamily(prediction.family)) {
        return {
          family: null, tier: 3, rationale: 'shadow judge abstained; solver decides',
          shadow: { band, served: false, recorded: false },
        }
      }
      const verified = shadow.verify?.(prediction.family)
      if (verified === undefined) {
        return {
          family: null,
          tier: 3,
          rationale: 'shadow prediction has no verified outcome; no row is written',
          shadow: { band, prediction: prediction.family, served: false, recorded: false },
        }
      }
      const nextLedger = appendShadowRow(shadow.ledger, {
        band,
        prediction: prediction.family,
        at: new Date().toISOString(),
        verifiedOutcome: verified.verifiedOutcome,
        outcomeKind: verified.outcomeKind,
      })
      return {
        family: null,
        tier: 3,
        rationale: 'shadow prediction recorded (never served); solver decides',
        shadow: { band, prediction: prediction.family, served: false, recorded: true, ledger: nextLedger },
      }
    }
    // GRADUATED: fall through to the reviewed tier-2 gate; it MAY serve.
  }
  const marginGate = gate?.abstainMargin
  if (gate?.reviewed !== true || judge === undefined || !isUnit(marginGate)) {
    return {
      family: null,
      tier: 3,
      rationale: classification.reason === 'ambiguous'
        ? 'tier 1 ambiguous and tier 2 gate unreviewed; solver decides'
        : 'tier 1 no match and tier 2 gate unreviewed; solver decides',
    }
  }
  let result: TaskShapeJudgeResult
  try {
    result = judge(prompt)
  } catch {
    return { family: null, tier: 3, rationale: 'tier 2 judge failed; solver decides' }
  }
  if ('abstain' in result) {
    return { family: null, tier: 3, rationale: 'tier 2 judge abstained; solver decides' }
  }
  if (!isTaskShapeFamily(result.family) || !isUnit(result.margin)) {
    return { family: null, tier: 3, rationale: 'tier 2 judge returned an invalid family or margin; solver decides' }
  }
  if (result.margin < marginGate) {
    return { family: null, tier: 3, rationale: 'tier 2 margin below the reviewed gate; solver decides' }
  }
  return {
    family: result.family,
    tier: 2,
    margin: result.margin,
    rationale: 'tier 2 judge cleared the reviewed margin',
  }
}
