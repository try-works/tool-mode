/**
 * The deterministic decision maths (H5), model-free and mirroring the vendored
 * runtime's formulas so the tests can pin the mapping WITHOUT weights.
 *
 * The vendored laya-ts `common.js` is the authority for these formulas
 * (softmax, confidenceFromProbs, answerConfidence); this module re-states the
 * same arithmetic so the extension's boundary — logit → label → confidence —
 * is testable in isolation, and so a reviewer can see that the reported
 * confidence is EXACTLY the runtime's uncalibrated probability mass (DEC-08).
 */

import type { DecisionScope } from './scope.js'

/** The option-count bounds the vendored runtime enforces (structured.js). */
export const MAX_OPTIONS = 32
export const MAX_SCORE_LEVELS = 10

/** Softmax, mirroring the vendored common.js exactly. */
export function softmax(z: readonly number[]): number[] {
  const m = Math.max(...z)
  const e = z.map(v => Math.exp(v - m))
  const s = e.reduce((a, b) => a + b, 0)
  return e.map(v => v / s)
}

/** Probability mass on the reported answer — the vendored answerConfidence. */
export function answerConfidence(p: readonly number[]): number {
  if (p.length < 1) return 1
  return Math.min(1, Math.max(0, Math.max(...p)))
}

/** R18/DEC-06: the only probability kind the LOCAL decision payloads advertise. */
export const LOCAL_DECISION_PROBABILITY_KIND = 'model_probability' as const
/** R18 default scope; R20's detector replaces it with a computed boundary. */
export const LOCAL_DECISION_SCOPE = 'in-scope' as const

/** R22: per-item reliability derived from the margin against a REVIEWED trust margin. */
export type DecisionReliability = 'confident' | 'tentative'

/**
 * Reliability for one margin (R22): a margin at or above the reviewed trustMargin is
 * 'confident'; strictly below is 'tentative'. No default threshold is invented.
 * @param margin - the top-two probability gap.
 * @param trustMargin - the REVIEWED trustMargin in [0,1].
 * @returns the per-item reliability.
 */
export function reliabilityOf(margin: number, trustMargin: number): DecisionReliability {
  if (!Number.isFinite(trustMargin) || trustMargin < 0 || trustMargin > 1) {
    throw new Error('trustMargin must be a finite number in [0,1]; no default is invented')
  }
  return margin >= trustMargin ? 'confident' : 'tentative'
}

/** Which local decision contract a payload belongs to. */
export type LocalDecisionKind = 'test' | 'choose' | 'score'

/**
 * The v2 local decision envelope: the answer, the raw model probabilities and the
 * evidence a caller can audit. It deliberately has NO `confidence` (DEC-04): Laya's
 * mass is near-uniform even when wrong, so a single confidence field would mislabel it.
 */
export interface LocalDecisionPayload {
  readonly decision?: string | null
  readonly chosen?: string | null
  readonly score?: string | null
  readonly probabilities: Readonly<Record<string, number>>
  readonly probabilityKind: typeof LOCAL_DECISION_PROBABILITY_KIND
  readonly margin: number
  readonly scope: DecisionScope
  readonly abstained: boolean
  /** R19: the reviewed abstainMargin echoed for audit, or null while the gate is BLOCKED. */
  readonly abstainMargin: number | null
  /** R22: the reviewed trustMargin echoed for audit, or null while no reviewed config exists. */
  readonly marginThreshold: number | null
  /** R22: per-item reliability, or null when no reviewed trustMargin exists (never guessed). */
  readonly reliability: DecisionReliability | null
  /** R27: additive shadow marker; ABSENT means a normal answer. Only ever true when set. */
  readonly shadow?: boolean
}

/** Inputs for {@link buildLocalDecisionPayload}. */
export interface LocalDecisionPayloadInput {
  readonly kind: LocalDecisionKind
  /** The already-mapped answer label (or null when the runtime abstained). */
  readonly answer: string | null
  readonly probabilities: Readonly<Record<string, number>>
  readonly abstained: boolean
  readonly scope?: DecisionScope
  /** R19: the REVIEWED abstain margin; absent while the gate is BLOCKED (no default). */
  readonly abstainMargin?: number | undefined
  /** R22: the REVIEWED trust margin; absent while the gate is BLOCKED (no reliability claim). */
  readonly trustMargin?: number | undefined
  /** R27: caller-supplied shadow marker; the builder emits it only when true. */
  readonly shadow?: boolean | undefined
}

/**
 * The top-two probability gap (margin). The two highest finite probabilities are
 * compared; fewer than two values has no gap and reports 0.
 * @param probabilities - label/index → probability.
 * @returns the non-negative gap between the best and second-best probability.
 */
export function topTwoMargin(probabilities: Readonly<Record<string, number>>): number {
  const values = Object.values(probabilities)
    .filter(value => Number.isFinite(value))
    .sort((left, right) => right - left)
  if (values.length < 2) return 0
  return Math.max(0, (values[0] ?? 0) - (values[1] ?? 0))
}

/**
 * Build the v2 local decision payload (R18).
 *
 * Fields are the contract: the mapped answer, raw probabilities, the pinned
 * `model_probability` kind, the top-two margin, the scope and `abstained`. NO
 * confidence/calibrated/answer_confidence field is emitted.
 * @param input - kind, answer label, probabilities, abstention and optional scope.
 * @returns the schema-shaped payload (before the optional act-gate field).
 */
export function buildLocalDecisionPayload(input: LocalDecisionPayloadInput): LocalDecisionPayload {
  const scope = input.scope ?? LOCAL_DECISION_SCOPE
  // R20: an out-of-scope judgment is REFUSED, not answered. Withholding the label and
  // marking abstention is the honest output (DEC-04: no field beats a mislabelled one).
  const outOfScope = scope === 'out-of-scope'
  // R22: a null answer IS an abstention. Treat it exactly like a withheld answer so the
  // payload can never say abstained:false with no answer, or claim reliability for it.
  const withheld = outOfScope || input.answer === null || input.abstained
  const answer = withheld ? null : input.answer
  const margin = topTwoMargin(input.probabilities)
  const trustMargin = input.trustMargin
  const hasTrustMargin = trustMargin !== undefined
  const base = {
    probabilities: input.probabilities,
    probabilityKind: LOCAL_DECISION_PROBABILITY_KIND,
    margin,
    scope,
    abstained: withheld,
    // R19: the reviewed abstain margin is echoed when a reviewed gate exists; null while
    // the committed config is still PROPOSED (BLOCKED). Never a default.
    abstainMargin: input.abstainMargin ?? null,
    // R22: reliability is claimed ONLY from a reviewed trustMargin and never on an abstention.
    marginThreshold: hasTrustMargin ? trustMargin : null,
    reliability: withheld || !hasTrustMargin ? null : reliabilityOf(margin, trustMargin),
  }
  const payload: LocalDecisionPayload = input.kind === 'test'
    ? { ...base, decision: answer }
    : input.kind === 'choose' ? { ...base, chosen: answer } : { ...base, score: answer }
  // R27: the builder NEVER sets shadow itself; it only carries an explicit shadow:true.
  return input.shadow === true ? { ...payload, shadow: true } : payload
}

/** One margin-gate decision, with the threshold echoed for audit (R19). */
export interface MarginGateDecision {
  /** True when the top-two gap is BELOW the threshold. */
  readonly abstain: boolean
  /** The top-two probability gap actually observed. */
  readonly margin: number
  /** The reviewed threshold the decision used (echoed, never hidden). */
  readonly threshold: number
}

/**
 * Apply the reviewed abstain margin to a probability map (R19).
 * A margin STRICTLY below the threshold abstains; equal or above answers.
 * @param probabilities - label/index → probability.
 * @param threshold - the REVIEWED abstainMargin in [0,1]; never a default.
 * @returns the decision plus the observed margin and the threshold used.
 */
export function marginGate(
  probabilities: Readonly<Record<string, number>>,
  threshold: number,
): MarginGateDecision {
  if (!Number.isFinite(threshold) || threshold < 0 || threshold > 1) {
    throw new Error('abstainMargin must be a finite number in [0,1]; no default is invented')
  }
  const margin = topTwoMargin(probabilities)
  return { abstain: margin < threshold, margin, threshold }
}

/**
 * Withhold a local decision payload whose margin is below the reviewed threshold (R19).
 * The probabilities, margin, scope and probabilityKind are preserved; the answer becomes
 * null and abstained becomes true. A clearing margin returns the payload unchanged.
 * @param payload - the v2 local payload.
 * @param threshold - the reviewed abstainMargin.
 * @returns the gated payload.
 */
export function applyMarginGate(payload: LocalDecisionPayload, threshold: number): LocalDecisionPayload {
  const gate = marginGate(payload.probabilities, threshold)
  if (!gate.abstain) return { ...payload, abstainMargin: threshold }
  const withheld = { ...payload, abstained: true, reliability: null, abstainMargin: threshold }
  if (payload.decision !== undefined) return { ...withheld, decision: null }
  if (payload.chosen !== undefined) return { ...withheld, chosen: null }
  if (payload.score !== undefined) return { ...withheld, score: null }
  return withheld
}

/** One labelled row for the R19 coverage-budget replay. */
export interface CoverageRow {
  readonly correct: boolean
  readonly probabilities: Readonly<Record<string, number>>
}

/** Coverage stayed within the reviewed budget. */
export interface CoverageWithinBudget {
  readonly ok: true
  readonly lostCorrect: number
  /** The reviewed coverageBudget that was checked (echoed for audit). */
  readonly budget: number
}

/** Coverage lost more correct rows than the reviewed budget allows. */
export interface CoverageBudgetExceeded {
  readonly ok: false
  readonly code: 'COVERAGE_BUDGET_EXCEEDED'
  readonly lostCorrect: number
  readonly budget: number
  readonly message: string
}

/** The coverage-budget outcome. */
export type CoverageBudgetOutcome = CoverageWithinBudget | CoverageBudgetExceeded

/**
 * Replay the gate over CORRECT labelled rows and fail when it loses more than the reviewed
 * coverage budget (R19). This is a replay check, not a new measurement.
 * @param rows - correct-labelled rows with their probabilities.
 * @param threshold - the reviewed abstainMargin.
 * @param budget - the reviewed coverageBudget (non-negative integer).
 * @returns ok with the lost count, or a named coverage failure.
 */
export function coverageBudgetFailure(
  rows: readonly CoverageRow[],
  threshold: number,
  budget: number,
): CoverageBudgetOutcome {
  if (!Number.isInteger(budget) || budget < 0) {
    throw new Error('coverageBudget must be a non-negative integer; no default is invented')
  }
  const lostCorrect = rows.filter(row => row.correct && marginGate(row.probabilities, threshold).abstain).length
  if (lostCorrect > budget) {
    return {
      ok: false,
      code: 'COVERAGE_BUDGET_EXCEEDED',
      lostCorrect,
      budget,
      message: 'abstaining at ' + String(threshold) + ' would lose ' + String(lostCorrect)
        + ' correct rows, over the reviewed coverageBudget of ' + String(budget),
    }
  }
  return { ok: true, lostCorrect, budget }
}

/** One row of an R22 labelled decision fixture. */
export interface R22ReplayRow {
  readonly kind?: string
  /** The human-verified label. */
  readonly label?: string
  /** Captured model probabilities per option/level (required to replay a margin). */
  readonly probabilities?: Readonly<Record<string, number>>
  /** Human-verified expected answer for this trust row. */
  readonly expectedAnswer?: string
  /** The model's actual answer for this trust row. */
  readonly actualAnswer?: string
  /** Explicit correctness, when the fixture records it directly instead of an answer pair. */
  readonly correct?: boolean
}

/** One R22 fixture document (dev or held-out half). */
export interface R22ReplayDocument {
  readonly set?: string
  readonly reviewStatus?: string
  readonly reviewedAt?: string
  /** Plan R22: the labeler wrote the labels BEFORE opening model outputs. */
  readonly blind?: boolean
  /** Plan R22: the reviewer who signed the blind protocol. */
  readonly reviewer?: string
  readonly rows?: readonly R22ReplayRow[]
}

/** The replay is BLOCKED: a named reason, never a pass claim. */
export interface R22ReplayBlocked {
  readonly status: 'BLOCKED'
  readonly code: 'R22_FIXTURES_NOT_REVIEWED' | 'R22_NO_CAPTURED_VECTORS' | 'R22_PARTIAL_ACCURACY'
  readonly reason: string
}

/** The replay ran against operator-reviewed fixtures with captured vectors. */
export interface R22ReplayCompleted {
  readonly status: 'REPLAYED'
  readonly tentativeContainsMustRecheck: boolean
  readonly toleranceExceeded: boolean
  readonly mustRecheckRows: number
  readonly trustRows: number
  readonly tentativeTrustRows: number
  readonly allowedTrustInTentative: number
  readonly confidentRows: number
  /** True when every trust row carried accuracy data and the cost was computed. */
  readonly accuracyChecked: boolean
  /** Correct confident rows, or null when accuracy was not checked. */
  readonly confidentCorrect: number | null
  /** Confident rows considered, or null when accuracy was not checked. */
  readonly confidentTotal: number | null
  /** All confident rows correct (R22: trusting confident rows costs no accuracy), or null. */
  readonly confidentAccuracyCostOk: boolean | null
}

/** The R22 replay outcome. */
export type R22ReplayOutcome = R22ReplayBlocked | R22ReplayCompleted

/** Whether a fixture document carries the operator's review provenance. */
function reviewedForReplay(document: R22ReplayDocument): boolean {
  const reviewedAt = document.reviewedAt
  return document.reviewStatus === 'reviewed'
    && reviewedAt !== undefined
    && Number.isFinite(Date.parse(reviewedAt))
    && document.blind === true
    && typeof document.reviewer === 'string'
    && document.reviewer.trim().length > 0
}

/**
 * Replay the R22 held-out containment/tolerance rule (R22), or return BLOCKED with a named
 * reason. The committed fixtures are draft-unreviewed, so this returns BLOCKED today and
 * claims no pass. A dev-fitted reviewed trustMargin is supplied by the caller, never refit
 * here.
 * @param dev - the development fixture document (must be reviewed, used for provenance only).
 * @param heldout - the held-out fixture document (acceptance only).
 * @param trustMargin - the REVIEWED trust margin fitted on dev.
 * @param tolerance - the pre-registered maximum fraction of trust rows allowed in tentative.
 * @returns REPLAYED results or a named BLOCKED reason.
 */
export function evaluateR22Replay(
  dev: R22ReplayDocument,
  heldout: R22ReplayDocument,
  trustMargin: number,
  tolerance: number,
): R22ReplayOutcome {
  reliabilityOf(0, trustMargin) // validates trustMargin; no default is invented
  if (!Number.isFinite(tolerance) || tolerance < 0 || tolerance > 1) {
    throw new Error('tolerance must be a finite fraction in [0,1]')
  }
  if (!reviewedForReplay(dev) || !reviewedForReplay(heldout)) {
    return {
      status: 'BLOCKED',
      code: 'R22_FIXTURES_NOT_REVIEWED',
      reason: 'the R22 fixtures are not operator-reviewed (dev: ' + String(dev.reviewStatus)
        + ', held-out: ' + String(heldout.reviewStatus)
        + '); a non-empty reviewedAt is required and draft-unreviewed never replays',
    }
  }
  const rows = heldout.rows ?? []
  if (rows.length === 0 || rows.some(row => row.probabilities === undefined || row.label === undefined)) {
    return {
      status: 'BLOCKED',
      code: 'R22_NO_CAPTURED_VECTORS',
      reason: 'the reviewed R22 held-out rows have no captured probabilities/labels; '
        + 'a replay cannot invent margins or labels',
    }
  }
  const evaluated = rows.map(row => ({
    label: row.label,
    reliability: reliabilityOf(topTwoMargin(row.probabilities ?? {}), trustMargin),
  }))
  const mustRecheck = evaluated.filter(row => row.label === 'must-recheck')
  const trust = evaluated.filter(row => row.label === 'trust')
  const tentativeContainsMustRecheck = mustRecheck.every(row => row.reliability === 'tentative')
  const tentativeTrustRows = trust.filter(row => row.reliability === 'tentative').length
  const allowedTrustInTentative = Math.ceil(trust.length * tolerance)

  // R22: trusting the confident rows must cost no accuracy. The accuracy seam is all-or-none
  // over the TRUST rows: every one carries expected/actual (or correct), or none does. A
  // partial annotation is refused rather than silently scored on a subset.
  const trustRowsRaw = rows.filter(row => row.label === 'trust')
  const carriesAccuracy = (row: R22ReplayRow): boolean => row.correct !== undefined
    || (row.expectedAnswer !== undefined && row.actualAnswer !== undefined)
  const annotated = trustRowsRaw.map(carriesAccuracy)
  if (annotated.some(Boolean) && !annotated.every(Boolean)) {
    return {
      status: 'BLOCKED',
      code: 'R22_PARTIAL_ACCURACY',
      reason: 'only some R22 trust rows carry accuracy (expectedAnswer/actualAnswer or correct); '
        + 'every trust row must carry it, or none may, so a partial replay cannot be scored',
    }
  }
  const accuracyChecked = trustRowsRaw.length > 0 && annotated.every(Boolean)
  let confidentCorrect: number | null = null
  let confidentTotal: number | null = null
  let confidentAccuracyCostOk: boolean | null = null
  if (accuracyChecked) {
    const confidentRaw = trustRowsRaw.filter(row => reliabilityOf(topTwoMargin(row.probabilities ?? {}), trustMargin) === 'confident')
    const correct = (row: R22ReplayRow): boolean => row.correct !== undefined
      ? row.correct
      : row.expectedAnswer === row.actualAnswer
    confidentTotal = confidentRaw.length
    confidentCorrect = confidentRaw.filter(correct).length
    confidentAccuracyCostOk = confidentCorrect === confidentTotal
  }

  return {
    status: 'REPLAYED',
    tentativeContainsMustRecheck,
    toleranceExceeded: !tentativeContainsMustRecheck || tentativeTrustRows > allowedTrustInTentative,
    mustRecheckRows: mustRecheck.length,
    trustRows: trust.length,
    tentativeTrustRows,
    allowedTrustInTentative,
    confidentRows: trust.length - tentativeTrustRows,
    accuracyChecked,
    confidentCorrect,
    confidentTotal,
    confidentAccuracyCostOk,
  }
}

/** One boundary decision: logits → label + confidence. */
export interface BoundaryDecision {
  readonly index: number
  readonly label: string
  readonly confidence: number
  readonly probabilities: readonly number[]
}

/**
 * Map logits to a boundary decision: softmax, argmax, and ties broken by the
 * INPUT order of the labels (deterministic; the vendored runtime's stable
 * argmax does the same).
 */
export function decideFromLogits(labels: readonly string[], logits: readonly number[]): BoundaryDecision {
  if (labels.length === 0) throw new Error('at least one label is required')
  if (labels.length !== logits.length) throw new Error('one logit per label')
  const probabilities = softmax(logits)
  let index = 0
  for (let i = 1; i < probabilities.length; i += 1) {
    if (probabilities[i]! > probabilities[index]!) index = i
  }
  return {
    index,
    label: labels[index]!,
    confidence: answerConfidence(probabilities),
    probabilities,
  }
}

/**
 * Validate the caller's options: the bounds, the uniqueness and the shape the
 * schema enforces, re-asserted here so the runtime refusal is precise.
 */
export function validateOptions(options: readonly string[], max: number): string[] {
  if (!Array.isArray(options)) throw new Error('"options" must be an array of strings')
  if (options.length < 2) throw new Error(`at least 2 options are required, got ${options.length}`)
  if (options.length > max) throw new Error(`${options.length} options exceed the ${max}-option bound`)
  const seen = new Set<string>()
  for (const option of options) {
    if (typeof option !== 'string' || option.length === 0) throw new Error('every option must be a non-empty string')
    if (seen.has(option)) throw new Error(`duplicate option label ${JSON.stringify(option)} is refused`)
    seen.add(option)
  }
  return [...options]
}

/** The native input rejection codes DEC-05 requires. */
export type DecisionInputErrorCode = 'INPUT_TRUNCATED' | 'INDISTINGUISHABLE_OPTIONS'

/** A refused decision input, carrying the code the caller/UI must surface (DEC-05). */
export class DecisionInputError extends Error {
  override readonly name = 'DecisionInputError'
  /** The stable rejection code. */
  readonly code: DecisionInputErrorCode

  constructor(code: DecisionInputErrorCode, message: string) {
    super(message)
    this.code = code
  }
}

/** The runtime's per-answer usage report, as far as DEC-05 needs it. */
export interface DecisionUsageReport {
  readonly truncated?: boolean
  readonly state_tokens_dropped?: number
  readonly truncated_questions?: readonly string[]
  readonly options?: Readonly<Record<string, number>>
}

/**
 * Reject a decision whose input the model did not fully receive (DEC-05).
 *
 * The native runtime reports both dropped state tokens (`truncated`, a token-budget
 * fact) and options that collapsed to the same head representation (`options`).
 * Returning a confident answer over either would hide the loss.
 * @param usage - the runtime's usage report.
 * @throws DecisionInputError with `INPUT_TRUNCATED` or `INDISTINGUISHABLE_OPTIONS`.
 */
export function assertDecisionInputSafe(usage: DecisionUsageReport | undefined): void {
  if (usage === undefined) return
  const dropped = Number(usage.state_tokens_dropped ?? 0)
  if (usage.truncated === true || (Number.isFinite(dropped) && dropped > 0)) {
    const questions = usage.truncated_questions?.length ? ` (questions: ${usage.truncated_questions.join(', ')})` : ''
    throw new DecisionInputError(
      'INPUT_TRUNCATED',
      `the decision input exceeded the prepared checkpoint's token budget and dropped ${dropped} state token(s)${questions}; `
      + 'rejecting rather than returning a confident decision over input the model did not receive (DEC-05)',
    )
  }
  if (usage.options !== undefined && Object.keys(usage.options).length > 0) {
    throw new DecisionInputError(
      'INDISTINGUISHABLE_OPTIONS',
      'distinct options collapsed to the same model representation; rejecting the request rather than returning a decision '
      + 'that cannot distinguish them (DEC-05)',
    )
  }
}

/**
 * Validate a probability distribution the runtime reported (DEC-04).
 *
 * The native API returns probabilities as an object; a malformed vector is not a
 * weaker answer, it is an answer the extension must not report as probabilities.
 * Length must match the declared options/levels, every value must be finite and in
 * [0,1], and the total must be 1 within a small floating-point tolerance.
 * @param probabilities - the runtime's index/label → probability map.
 * @param expectedEntries - how many options/levels the answer covers.
 * @returns the same map, when valid.
 * @throws Error naming the violated property.
 */
export function validateProbabilityDistribution(
  probabilities: Readonly<Record<string, number>>,
  expectedEntries: number,
): Readonly<Record<string, number>> {
  const entries = Object.entries(probabilities)
  if (entries.length !== expectedEntries) {
    throw new Error(`probability vector must have ${expectedEntries} entries, got ${entries.length}`)
  }
  let sum = 0
  for (const [key, value] of entries) {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      throw new Error(`probability for ${JSON.stringify(key)} must be finite`)
    }
    if (value < 0 || value > 1) {
      throw new Error(`probability for ${JSON.stringify(key)} must be between 0 and 1`)
    }
    sum += value
  }
  if (Math.abs(sum - 1) > 1e-3) {
    throw new Error(`probabilities must sum to 1 within 1e-3, got ${sum}`)
  }
  return probabilities
}

/** Object keys that cannot safely be used as native choice criteria keys (DEC-03). */
const UNSAFE_PROVIDER_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/** A stable, reversible mapping between caller option IDs and native criteria keys. */
export interface ProviderKeyMapping {
  /** The native choice criteria: provider key → null description, input order. */
  readonly criteria: Record<string, null>
  /** Provider keys in caller order. */
  readonly originalToProvider: readonly string[]
  /** Map a provider key back to the caller's original ID. */
  toOriginal(providerKey: string): string
  /** Map a native probability object back to the caller's original IDs. */
  toOriginalProbabilities(probabilities: Readonly<Record<string, number>>): Record<string, number>
}

/**
 * Build a stable reversible provider-key mapping for choice options (DEC-03).
 *
 * The native API uses each criterion key as both the option text and the answer
 * key. Ordinary labels are therefore passed through unchanged. The reserved object
 * keys (`__proto__`, `constructor`, `prototype`) are unsafe as object keys and get a
 * deterministic `__option_<index>` surrogate instead; every answer is mapped back to
 * the caller's original ID before it is returned. Surrogates never collide with a
 * caller label in the same question.
 * @param options - the caller's validated option labels, in input order.
 * @returns the native criteria plus the reverse mapping.
 */
export function mapProviderOptionKeys(options: readonly string[]): ProviderKeyMapping {
  const reserved = new Set(options)
  const providerKeys = options.map((label, index) => {
    if (!UNSAFE_PROVIDER_KEYS.has(label)) return label
    let candidate = `__option_${index}`
    while (reserved.has(candidate)) candidate = `_${candidate}`
    reserved.add(candidate)
    return candidate
  })
  const reverse = new Map(providerKeys.map((key, index) => [key, options[index]!]))
  const criteria = Object.fromEntries(providerKeys.map(key => [key, null])) as Record<string, null>
  return {
    criteria,
    originalToProvider: providerKeys,
    toOriginal: providerKey => reverse.get(providerKey) ?? providerKey,
    toOriginalProbabilities: probabilities => Object.fromEntries(
      Object.entries(probabilities).map(([key, value]) => [reverse.get(key) ?? key, value]),
    ),
  }
}

/**
 * Map a SCORE answer onto the caller's level label.
 *
 * The runtime answers a score question with BOTH an expected value
 * (`score: Σ i·p_i`, a float) and per-index probabilities plus a legend. The
 * declared output schema requires a LABEL (`score: string|null`), so the label is
 * the argmax of those probabilities — exactly what the vendored runtime's own
 * `best()` returns — mapped through the levels the caller supplied. The expected
 * value is deliberately NOT reported as the score: it is a mean, not a level.
 * @param probabilities - the answer's index→probability map.
 * @param levels - the caller's levels, lowest first.
 * @returns the level label, or null when no index maps to a level.
 */
/** The standard `decision.choose` payload. */
export interface StandardDecisionChoice {
  readonly chosen: number
  readonly confidence: 'confident' | 'likely' | 'tentative'
  readonly reason: string
}

/**
 * Map a native choice onto the STANDARD `decision.choose` contract.
 *
 * The runtime's own chosen label is revalidated against the caller's FULL option
 * set before it is used; an unknown label refuses instead of being rendered. When
 * the runtime abstained (null choice), the argmax over the caller's options is
 * used so the standard payload always names an option.
 * @param options - the caller's complete options, in order.
 * @param chosenLabel - the runtime's choice, or null when it abstained.
 * @param probabilities - per-option probabilities, keyed by option label.
 * @param confidence - the runtime's uncalibrated confidence mass.
 * @returns the standard contract payload, never with a label outside `options`.
 */
export function standardChooseFromNative(
  options: readonly string[],
  chosenLabel: string | null,
  probabilities: Readonly<Record<string, number>>,
  confidence: number,
): StandardDecisionChoice {
  validateOptions(options, 16)
  let chosenLabelOrNull = chosenLabel
  if (chosenLabelOrNull !== null && !options.includes(chosenLabelOrNull)) {
    throw new Error(`the runtime chose ${JSON.stringify(chosenLabelOrNull)}, which is not one of the supplied options`)
  }
  if (chosenLabelOrNull === null) {
    let best = Number.NEGATIVE_INFINITY
    for (const option of options) {
      const value = probabilities[option]
      if (typeof value === 'number' && Number.isFinite(value) && value > best) {
        best = value
        chosenLabelOrNull = option
      }
    }
    if (chosenLabelOrNull === null) throw new Error('the runtime abstained and no option carries a probability')
  }
  const chosen = options.indexOf(chosenLabelOrNull)
  if (chosen < 0) throw new Error('the chosen option is not in the supplied option set')
  const mass = Number.isFinite(confidence) ? Math.max(0, Math.min(1, confidence)) : 0
  const confidenceLabel = mass >= 0.6 ? 'confident' : mass >= 0.35 ? 'likely' : 'tentative'
  return {
    chosen,
    confidence: confidenceLabel,
    reason: `Chose ${JSON.stringify(chosenLabelOrNull)} (uncalibrated probability ${mass.toFixed(4)}).`,
  }
}

/**
 * Map a SCORE answer onto the caller's level label.
 *
 * The runtime answers a score question with BOTH an expected value
 * (`score: Σ i·p_i`, a float) and per-index probabilities plus a legend. The
 * declared output schema requires a LABEL (`score: string|null`), so the label is
 * the argmax of those probabilities — exactly what the vendored runtime's own
 * `best()` returns — mapped through the levels the caller supplied. The expected
 * value is deliberately NOT reported as the score: it is a mean, not a level.
 * @param probabilities - the answer's index→probability map.
 * @param levels - the caller's levels, lowest first.
 * @returns the level label, or null when no index maps to a level.
 */
export function scoreLevelFromProbabilities(
  probabilities: Readonly<Record<string, number>>,
  levels: readonly string[],
): string | null {
  let bestIndex = -1
  let bestValue = Number.NEGATIVE_INFINITY
  for (const [key, value] of Object.entries(probabilities)) {
    const index = Number(key)
    if (!Number.isInteger(index) || index < 0 || index >= levels.length) continue
    if (typeof value !== 'number' || !Number.isFinite(value)) continue
    if (value > bestValue) {
      bestValue = value
      bestIndex = index
    }
  }
  return bestIndex === -1 ? null : (levels[bestIndex] ?? null)
}

/** One captured R19 replay row: a model probability map and whether the answer is correct. */
export interface R19ReplayRow {
  readonly id?: string
  /** Captured model probabilities per label/index. */
  readonly probabilities?: Readonly<Record<string, number>>
  /** Human-verified correctness of the answered route. */
  readonly correct?: boolean
}

/** One R19 fixture document (task-shape dev or held-out half). */
export interface R19ReplayDocument {
  readonly set?: string
  readonly reviewStatus?: string
  readonly reviewedAt?: string
  readonly blind?: boolean
  readonly reviewer?: string
  readonly rows?: readonly R19ReplayRow[]
}

/** The R19 replay is BLOCKED: named reason, never a pass claim. */
export interface R19ReplayBlocked {
  readonly status: 'BLOCKED'
  readonly code: 'R19_FIXTURES_NOT_REVIEWED' | 'R19_NO_CAPTURED_VECTORS'
  readonly reason: string
}

/** The R19 replay ran against reviewed, blind fixtures with captured vectors. */
export interface R19ReplayCompleted {
  readonly status: 'REPLAYED'
  /** Rows whose top-two margin is below the reviewed abstainMargin. */
  readonly abstentions: number
  /** Correct rows the gate would abstain on (the coverage loss). */
  readonly lostCorrect: number
  /** Incorrect rows the gate would ANSWER, i.e. wrong routes it fails to abstain on. */
  readonly wrongRoutes: number
  /** The reviewed coverageBudget verdict. */
  readonly coverage: CoverageBudgetOutcome
}

/** The R19 replay outcome. */
export type R19ReplayOutcome = R19ReplayBlocked | R19ReplayCompleted

/** The provenance problems that block an R19 replay, if any. */
function r19ProvenanceIssues(document: R19ReplayDocument, label: string): readonly string[] {
  const issues: string[] = []
  if (document.reviewStatus !== 'reviewed') {
    issues.push(label + ' is ' + String(document.reviewStatus ?? 'missing') + ' (not reviewed)')
  }
  if (document.reviewedAt === undefined || document.reviewedAt.trim().length === 0) {
    issues.push(label + ' has no reviewedAt')
  } else if (!Number.isFinite(Date.parse(document.reviewedAt))) {
    issues.push(label + ' reviewedAt is not a parseable date')
  }
  if (document.blind !== true) issues.push(label + ' does not record blind:true')
  if (document.reviewer === undefined || document.reviewer.trim().length === 0) {
    issues.push(label + ' has no non-empty reviewer')
  }
  return issues
}

/**
 * Replay the reviewed margin gate over the held-out task-shape fixtures (R19), wiring the
 * reviewed coverageBudget into the verdict.
 *
 * The replay is BLOCKED with a named reason unless BOTH halves carry operator provenance
 * (reviewStatus 'reviewed', a parseable reviewedAt, blind:true, a non-empty reviewer) AND
 * every held-out row carries a captured probability map and a correctness label. A
 * dev-fitted abstainMargin is supplied by the caller, never refit on held-out data.
 * @param dev - the development fixture document (provenance only).
 * @param heldout - the held-out fixture document (acceptance only).
 * @param abstainMargin - the REVIEWED abstain margin.
 * @param coverageBudget - the REVIEWED maximum correct rows the gate may lose.
 * @returns REPLAYED results with the coverage verdict, or a named BLOCKED reason.
 */
export function evaluateR19Replay(
  dev: R19ReplayDocument,
  heldout: R19ReplayDocument,
  abstainMargin: number,
  coverageBudget: number,
): R19ReplayOutcome {
  marginGate({ yes: 1, no: 0 }, abstainMargin) // validates abstainMargin; no default is invented
  const provenance = [...r19ProvenanceIssues(dev, 'the dev fixture'), ...r19ProvenanceIssues(heldout, 'the held-out fixture')]
  if (provenance.length > 0) {
    return {
      status: 'BLOCKED',
      code: 'R19_FIXTURES_NOT_REVIEWED',
      reason: 'the R19 fixtures lack reviewed+blind provenance: ' + provenance.join('; '),
    }
  }
  const rows = heldout.rows ?? []
  if (rows.length === 0 || rows.some(row => row.probabilities === undefined || row.correct === undefined)) {
    return {
      status: 'BLOCKED',
      code: 'R19_NO_CAPTURED_VECTORS',
      reason: 'the reviewed R19 held-out rows have no captured probabilities/correctness; '
        + 'a replay cannot invent vectors or labels',
    }
  }
  // SAFETY: every held-out row was checked above for a captured probabilities map and a
  // correctness boolean; the assertions restate that validated invariant for the mapper.
  const evaluated = rows.map(row => ({
    correct: row.correct as boolean,
    probabilities: row.probabilities as Readonly<Record<string, number>>,
  }))
  const abstentions = evaluated.filter(row => marginGate(row.probabilities, abstainMargin).abstain).length
  const lostCorrect = evaluated.filter(row => row.correct && marginGate(row.probabilities, abstainMargin).abstain).length
  const wrongRoutes = evaluated.filter(row => !row.correct && !marginGate(row.probabilities, abstainMargin).abstain).length
  return {
    status: 'REPLAYED',
    abstentions,
    lostCorrect,
    wrongRoutes,
    coverage: coverageBudgetFailure(evaluated, abstainMargin, coverageBudget),
  }
}
