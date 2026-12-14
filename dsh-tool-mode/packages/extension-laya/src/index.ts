/**
 * The Laya decision-family extension (H5): decision_choose, decision_test and
 * decision_score over the pinned multilingual Laya checkpoint, running through
 * the VENDORED laya-ts runtime (Apache-2.0, pinned upstream commit
 * c73908d96ff73c0062c340a11bf7c54ec7d8bc4d, tag v0.4.6 — see
 * vendor/laya-ts + README.md for the attribution).
 *
 * Honesty posture (DEC-08): every confidence returned is the runtime's
 * uncalibrated probability mass, marked `calibrated: false`. The upstream
 * model card ships uncalibrated logits with a clamping warning; this extension
 * never presents them as calibrated probabilities.
 */

import type {
  ExtensionContextV1,
  ExtensionInstanceV1,
  JsonObject,
  ModelProviderV1,
  PreparedAssetMapV1,
  ProviderInspectionV1,
} from '@try-works/tool-mode-extension-sdk'

import { Agent, createNodeProvider, decide } from '../vendor/laya-ts/index.js'
import { assertDecisionInputSafe, applyMarginGate, buildLocalDecisionPayload, decideFromLogits, mapProviderOptionKeys, MAX_OPTIONS, MAX_SCORE_LEVELS, scoreLevelFromProbabilities, standardChooseFromNative, validateOptions, validateProbabilityDistribution, type DecisionUsageReport, type LocalDecisionPayload } from './pure.js'
import { loadDecisionThresholds } from './decision-thresholds.js'
import { scopeOf } from './scope.js'
import {
  BINARY_QUESTION_CRITERIA,
  typedQuestionPlan,
  typedScoreFromNative,
  typedTestFromNative,
  type DecisionScoreInput,
  type DecisionTestInput,
  type TypedNativeAnswer,
} from './typed-decision.js'

const MODEL_ID = 'laya'
const ALL_GROUPS = ['text-backbone', 'decision-head', 'tokenizer-config'] as const

/** The six pinned digests, mirrored from models.lock.json for the load-time check. */
const EXPECTED_SHA256: Record<string, string> = {
  'encoder.onnx': '66FFE2D003A5CE3492921A167027EEB6CD3A110C30A9231AB6F31C7CC30AEB72',
  'encoder.onnx.data': 'E0ACE6D2009469FE524EAACEDCB1EA8B9AEEAD915BF58607DF57CA0DED5AE9AD',
  'head.onnx': 'BCF8EF70F0A871B1F0F3B4DFA56F0FD87A649447A2D5CD2837243ADB50E452BB',
  'head.onnx.data': '0AF7519B0CF27E8DD339C9014FE4887B185381CA80A6A251E912B072E50FA7F0',
  'tokenizer.json': '6C8AAA9A542084F2457EAB775D4EEB51F92A70C0FD9DE28D5EDB0DDEC3C08D30',
  'rl_agent_config.json': 'EBF0CD524D92342A6BE5E48E9FCA3D7C2BABFB5A56CCD79D2171EF5D8C7F7BE8',
}

interface LayaSession {
  readonly agent: Agent
  readonly dispose: () => Promise<void>
}

/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-runtime-typeof, anti-slop/no-unsafe-dictionary-type, anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-conditional-empty-object-spread, anti-slop/no-known-value-widening -- SAFETY: this block is the untrusted decision_batch JSON boundary plus its row projection; every field is validated/narrowed before use, and the conditional spreads only omit absent optional fields. */
/** R21: one bounded judgment inside a batch call. */
export type DecisionBatchKind = 'test' | 'choose' | 'score'
export interface DecisionBatchItem {
  readonly id?: string
  readonly prompt: string
  readonly options?: readonly string[]
  readonly levels?: readonly string[]
}
/** What one per-item model decision yields (the batch mapper applies scope/gate/reliability). */
export interface DecisionBatchItemDecision {
  readonly answer: string | null
  readonly probabilities: Readonly<Record<string, number>>
}
/** One output row, in input order. */
export interface DecisionBatchRow {
  readonly id: string | null
  readonly decision?: string | null
  readonly chosen?: string | null
  readonly score?: string | null
  readonly scope: string
  readonly abstained: boolean
  readonly margin: number
  readonly reliability: string | null
  readonly probabilityKind: string
  readonly marginThreshold: number | null
  readonly abstainMargin: number | null
  /** R27: optional shadow marker carried from the local payload; absent means normal. */
  readonly shadow?: boolean
}
/** The one-result batch output. */
export interface DecisionBatchOutput {
  readonly rows: readonly DecisionBatchRow[]
  readonly probabilityKind: 'model_probability'
  readonly threshold: number | null
}
export type DecisionBatchErrorCode =
  | 'DECISION_BATCH_INVALID'
  | 'DECISION_BATCH_TOO_LARGE'
  | 'DECISION_BATCH_ITEM_INVALID'
  | 'DECISION_BATCH_FAILED'
/** A named batch refusal; no partial rows are ever returned. */
export class DecisionBatchError extends Error {
  readonly code: DecisionBatchErrorCode
  readonly itemId: string | undefined
  constructor(code: DecisionBatchErrorCode, message: string, itemId?: string) {
    super(message)
    this.name = 'DecisionBatchError'
    this.code = code
    this.itemId = itemId
  }
}

const BATCH_INPUT_KEYS = new Set(['kind', 'items'])
const BATCH_ITEM_KEYS = new Set(['id', 'prompt', 'options', 'levels'])

/**
 * Map the opaque A/B native binary distribution back to the public yes/no keys.
 * A legacy true/false or yes/no answer is accepted so an older prepared cache
 * cannot break this compatibility surface.
 */
function binaryProbabilities(probabilities: Readonly<Record<string, number>>): Record<string, number> {
  const yes = probabilities['A'] ?? probabilities['yes'] ?? probabilities['true']
  const no = probabilities['B'] ?? probabilities['no'] ?? probabilities['false']
  if (typeof yes !== 'number' || typeof no !== 'number') {
    throw new Error('the native binary answer did not carry both A and B probabilities')
  }
  return { yes, no }
}

function normalizeBatchItem(raw: unknown, index: number, kind: DecisionBatchKind): DecisionBatchItem {
  const fail = (message: string): never => {
    throw new DecisionBatchError('DECISION_BATCH_ITEM_INVALID', 'decision_batch item #' + String(index + 1) + ': ' + message)
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) fail('must be an object')
  const record = raw as Record<string, unknown>
  for (const key of Object.keys(record)) {
    if (!BATCH_ITEM_KEYS.has(key)) fail('unknown field "' + key + '"')
  }
  const promptValue = record['prompt']
  const prompt = typeof promptValue === 'string' && promptValue.length > 0 && promptValue.length <= 4096
    ? promptValue
    : fail('"prompt" must be a non-empty string of at most 4096 characters')
  const idValue = record['id']
  const id = idValue === undefined
    ? undefined
    : typeof idValue === 'string' ? idValue : fail('"id" must be a string when present')
  const parseList = (field: 'options' | 'levels'): readonly string[] | undefined => {
    const value = record[field]
    if (value === undefined) return undefined
    if (!Array.isArray(value)) fail('"' + field + '" must be an array when present')
    const entries = value as unknown[]
    if (entries.length === 0) fail('"' + field + '" must be a non-empty array when present')
    const strings: string[] = []
    for (const entry of entries) {
      if (typeof entry === 'string' && entry.length > 0) strings.push(entry)
      else fail('"' + field + '" entries must be non-empty strings')
    }
    return strings
  }
  const options = parseList('options')
  const levels = parseList('levels')
  if (kind === 'choose' && (options === undefined || options.length < 2 || options.length > MAX_OPTIONS)) {
    fail('a choose batch item must carry 2..' + String(MAX_OPTIONS) + ' options')
  }
  if (kind === 'score' && (levels === undefined || levels.length < 2 || levels.length > MAX_SCORE_LEVELS)) {
    fail('a score batch item must carry 2..' + String(MAX_SCORE_LEVELS) + ' levels')
  }
  return {
    ...(id === undefined ? {} : { id }),
    prompt,
    ...(options === undefined ? {} : { options }),
    ...(levels === undefined ? {} : { levels }),
  }
}

function normalizeBatchInput(input: unknown): { readonly kind: DecisionBatchKind; readonly items: readonly DecisionBatchItem[] } {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    throw new DecisionBatchError('DECISION_BATCH_INVALID', 'decision_batch input must be an object')
  }
  const record = input as Record<string, unknown>
  for (const key of Object.keys(record)) {
    if (!BATCH_INPUT_KEYS.has(key)) {
      throw new DecisionBatchError('DECISION_BATCH_INVALID',
        'decision_batch accepts only "kind" and "items"; "' + key + '" is not accepted (no caller-supplied threshold)')
    }
  }
  const kind = record['kind']
  if (kind !== 'test' && kind !== 'choose' && kind !== 'score') {
    throw new DecisionBatchError('DECISION_BATCH_INVALID', '"kind" must be "test", "choose" or "score"')
  }
  const rawItems = record['items']
  if (!Array.isArray(rawItems)) throw new DecisionBatchError('DECISION_BATCH_INVALID', '"items" must be an array')
  if (rawItems.length === 0) throw new DecisionBatchError('DECISION_BATCH_INVALID', 'decision_batch needs at least one item')
  if (rawItems.length > 100) {
    throw new DecisionBatchError('DECISION_BATCH_TOO_LARGE',
      'decision_batch accepts at most 100 items per call; got ' + String(rawItems.length))
  }
  return { kind, items: rawItems.map((raw, index) => normalizeBatchItem(raw, index, kind)) }
}

/** Project one local payload into its batch row. */
function batchRow(id: string | null, payload: LocalDecisionPayload): DecisionBatchRow {
  return {
    id,
    ...(payload.decision === undefined ? {} : { decision: payload.decision }),
    ...(payload.chosen === undefined ? {} : { chosen: payload.chosen }),
    ...(payload.score === undefined ? {} : { score: payload.score }),
    scope: payload.scope,
    abstained: payload.abstained,
    margin: payload.margin,
    reliability: payload.reliability,
    probabilityKind: payload.probabilityKind,
    abstainMargin: payload.abstainMargin,
    marginThreshold: payload.marginThreshold,
    ...(payload.shadow === true ? { shadow: true } : {}),
  }
}

/**
 * Run ONE decision_batch call: validate the input, decide every item in order, and return
 * the ordered rows atomically. A failing item throws a named DecisionBatchError and no rows
 * are returned; the caller's input cannot carry a threshold.
 * @param input - the untrusted tool input.
 * @param decideItem - the per-item model decision (injected; production calls the checkpoint).
 * @param options - REVIEWED gate values only (never caller input).
 * @returns one result with N ordered rows.
 */
export async function runDecisionBatch(
  input: unknown,
  decideItem: (item: DecisionBatchItem, kind: DecisionBatchKind) => Promise<DecisionBatchItemDecision>,
  options: { readonly abstainMargin?: number; readonly trustMargin?: number } = {},
): Promise<DecisionBatchOutput> {
  const batch = normalizeBatchInput(input)
  const rows: DecisionBatchRow[] = []
  for (const [index, item] of batch.items.entries()) {
    try {
      const decision = await decideItem(item, batch.kind)
      const scope = scopeOf(item.prompt, item.prompt)
      const payload = buildLocalDecisionPayload({
        kind: batch.kind,
        answer: decision.answer,
        probabilities: decision.probabilities,
        abstained: false,
        scope,
        trustMargin: options.trustMargin,
        ...options.abstainMargin === undefined ? {} : { abstainMargin: options.abstainMargin },
      })
      const gated = options.abstainMargin === undefined ? payload : applyMarginGate(payload, options.abstainMargin)
      rows.push(batchRow(item.id === undefined ? null : item.id, gated))
    } catch (cause) {
      const message = 'decision_batch item ' + (item.id === undefined ? '#' + String(index + 1) : JSON.stringify(item.id))
        + ' failed; the batch is atomic and no rows are returned: '
        + (cause instanceof Error ? cause.message : String(cause))
      throw new DecisionBatchError('DECISION_BATCH_FAILED', message, item.id)
    }
  }
  return { rows, probabilityKind: 'model_probability', threshold: options.abstainMargin ?? null }
}
/* oxlint-enable anti-slop/no-unknown-parameters, anti-slop/no-runtime-typeof, anti-slop/no-unsafe-dictionary-type, anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-conditional-empty-object-spread, anti-slop/no-known-value-widening */

function createLayaProvider(context: ExtensionContextV1): ModelProviderV1 {
  let disposed = false
  let sessionPromise: Promise<LayaSession> | undefined
  // R19: the reviewed thresholds are read ONCE at provider creation. The committed file is
  // PROPOSED, so this normally yields a BLOCKED outcome; no default margin is substituted.
  const thresholdsOutcome = loadDecisionThresholds()
  // R22: a reviewed trustMargin is the ONLY source of the per-item reliability field;
  // while the gate is blocked this stays undefined and the payload carries null.
  const trustMargin = thresholdsOutcome.status === 'reviewed' ? thresholdsOutcome.thresholds.trustMargin : undefined

  return {
    async inspect(signal): Promise<ProviderInspectionV1> {
      if (signal.aborted) throw new Error('aborted')
      const readinessReason = sessionPromise === undefined
        ? 'the Laya decision checkpoint is prepared but cold; it loads on first use with the host-verified asset groups'
        : undefined
      const gateReason = thresholdsOutcome.status === 'reviewed'
        ? 'R19 margin gate reviewed (abstainMargin ' + String(thresholdsOutcome.thresholds.abstainMargin)
          + ', reviewed ' + thresholdsOutcome.thresholds.abstainMarginReviewedAt + ')'
        : 'R19 margin gate BLOCKED (' + thresholdsOutcome.code + '): ' + thresholdsOutcome.message
      return {
        readiness: sessionPromise === undefined ? 'prepared-cold' : 'ready',
        features: [
          'decision-family',
          thresholdsOutcome.status === 'reviewed' ? 'margin-gate-reviewed' : 'margin-gate-blocked',
        ],
        missing: [],
        reason: [readinessReason, gateReason].filter((part): part is string => part !== undefined).join('; '),
      }
    },

    async load(request: { assets: Readonly<PreparedAssetMapV1>; signal: AbortSignal }) {
      if (request.signal.aborted) throw new Error('aborted')
      const group = request.assets.get('text-backbone')
      if (group === undefined) {
        throw new Error(
          'the "text-backbone" asset group was not prepared, so the decision family cannot run (MOD-02). '
          + 'The host prepares the six pinned artifacts and verifies every SHA-256 before load',
        )
      }
      void ALL_GROUPS
      sessionPromise ??= (async () => {
        const provider = await createNodeProvider(group.path, {
          expectedSha256: EXPECTED_SHA256,
          device: 'cpu',
        })
        const agent = new Agent({ provider } as never)
        return {
          agent,
          dispose: async () => {
            // The vendored provider owns the sessions; the extension's dispose
            // releases the reference — the runtime's sessions are GC'd with it.
            void provider
          },
        }
      })()
      await sessionPromise
    },

    async invoke({ implementationId, input, context: invocation }): Promise<JsonObject> {
      if (invocation.signal.aborted) throw new Error('aborted')
      if (disposed) throw new Error('the provider has been disposed')
      const session = await sessionPromise
      if (session === undefined) throw new Error('the Laya checkpoint is not prepared: load() must be called (MOD-02)')

      /**
       * DEC-06: the canonical typed surfaces run the SAME prepared head through a
       * native boolean/ordinal question. Their payloads are mapped by the pure
       * adapters in typed-decision.ts; the compatibility tools below are untouched.
       */
      const typedPlan = typedQuestionPlan(implementationId, input)
      if (typedPlan !== undefined) {
        const typedResult = await decide(
          session.agent,
          typedPlan.prompt,
          null,
          {
            questions: { answer: { type: typedPlan.questionType, instructions: typedPlan.prompt, criteria: typedPlan.criteria } },
            // returnDetails keeps the runtime's usage report, which is what makes the
            // DEC-05 truncation/collapse rejection real for the typed surfaces.
            returnDetails: true,
          },
        )
        const typedValues = typedResult as unknown as Record<string, unknown>
        // The plan validated the input, so the shape below is the declared one.
        // SAFETY: typedQuestionPlan() is the validator for both typed ids.
        const typedAnswer = ((typedValues.answers as Record<string, unknown> | undefined)?.['answer']) as TypedNativeAnswer | undefined
        const typedUsage = typedValues.usage as DecisionUsageReport | undefined
        const payload = typedPlan.kind === 'test'
          // SAFETY: typedQuestionPlan() validated this exact input for the test surface.
          ? typedTestFromNative(input as unknown as DecisionTestInput, typedAnswer, typedUsage)
          // SAFETY: typedQuestionPlan() validated this exact input for the score surface.
          : typedScoreFromNative(input as unknown as DecisionScoreInput, typedAnswer, typedUsage)
        return payload as unknown as JsonObject
      }

      if (implementationId === 'laya-onnx-decision-batch') {
        // R21: ONE tool call, N internal decisions, one ordered result. Reviewed gate values
        // come from the loader below (never from the caller); a blocked gate leaves the rows
        // un-gated and the threshold null.
        const gateOptions: { trustMargin?: number; abstainMargin?: number } = {}
        if (thresholdsOutcome.status === 'reviewed') {
          gateOptions.trustMargin = thresholdsOutcome.thresholds.trustMargin
          gateOptions.abstainMargin = thresholdsOutcome.thresholds.abstainMargin
        }
        const decideItem = async (item: DecisionBatchItem, kind: DecisionBatchKind): Promise<DecisionBatchItemDecision> => {
          let questionType: 'choice' | 'score' = 'choice'
          let criteria: Record<string, string | null> | string[] = { ...BINARY_QUESTION_CRITERIA }
          let expectedProbabilities = 2
          let optionMapping: ReturnType<typeof mapProviderOptionKeys> | undefined
          let scoreLevels: readonly string[] | undefined
          if (kind === 'choose') {
            const options = validateOptions(item.options ?? [], MAX_OPTIONS)
            optionMapping = mapProviderOptionKeys(options)
            criteria = optionMapping.criteria
            expectedProbabilities = options.length
          } else if (kind === 'score') {
            const levels = validateOptions(item.levels ?? [], MAX_SCORE_LEVELS)
            scoreLevels = levels
            questionType = 'score'
            criteria = [...levels]
            expectedProbabilities = levels.length
          }
          const result = await decide(
            session.agent,
            item.prompt,
            null,
            { questions: { answer: { type: questionType, instructions: item.prompt, criteria } } },
          )
          const values = result as unknown as Record<string, unknown>
          assertDecisionInputSafe(values.usage as DecisionUsageReport | undefined)
          const answer = (values.answer ?? Object.values(values.answers ?? {})[0] ?? {}) as Record<string, unknown>
          if (Object.keys(answer).length === 0) throw new Error('the checkpoint produced no decision for this item')
          const probs = validateProbabilityDistribution(
            (answer.probabilities ?? {}) as Record<string, number>,
            expectedProbabilities,
          ) as Record<string, number>
          if (kind === 'test') {
            const mapped = binaryProbabilities(probs)
            const labels = ['yes', 'no']
            const logits = labels.map(label => Math.log(Math.max(mapped[label] ?? 0, 1e-12)))
            return { answer: decideFromLogits(labels, logits).label, probabilities: mapped }
          }
          if (kind === 'choose') {
            const rawChoice = answer.choice === null || answer.choice === undefined ? null : String(answer.choice)
            const chosen = rawChoice === null ? null : (optionMapping?.toOriginal(rawChoice) ?? rawChoice)
            const mappedProbabilities = optionMapping === undefined ? probs : optionMapping.toOriginalProbabilities(probs)
            return { answer: chosen, probabilities: mappedProbabilities }
          }
          return { answer: scoreLevelFromProbabilities(probs, scoreLevels ?? []), probabilities: probs }
        }
        return await runDecisionBatch(input, decideItem, gateOptions) as never
      }

      const standardChoose = implementationId === 'laya-onnx-decision-choose-standard'
      const prompt = standardChoose ? input.decision : input.prompt
      if (typeof prompt !== 'string' || prompt.length === 0 || prompt.length > 4096) {
        throw new Error('"prompt" must be a non-empty string of at most 4096 characters')
      }
      // R20: the predicate is the bounded judgment being asked. For these local tools the
      // prompt IS the predicate; a document containing excluded words with a bounded
      // predicate stays in scope (the false-positive guard in scopeOf).
      const scope = scopeOf(prompt, prompt)
      const allowAbstain = input.allow_abstain !== false
      void allowAbstain // The runtime's act gate is reported honestly; no threshold is invented.

      let questionType: 'choice' | 'score'
      let criteria: Record<string, string | null> | string[]
      let scoreLevels: readonly string[] | undefined
      let expectedProbabilities: number
      let optionMapping: ReturnType<typeof mapProviderOptionKeys> | undefined
      let standardOptions: readonly string[] | undefined
      if (implementationId === 'laya-onnx-decision-test') {
        questionType = 'choice'
        criteria = { ...BINARY_QUESTION_CRITERIA }
        expectedProbabilities = 2
      } else if (implementationId === 'laya-onnx-decision-choose') {
        const options = validateOptions((input.options ?? []) as string[], MAX_OPTIONS)
        questionType = 'choice'
        optionMapping = mapProviderOptionKeys(options)
        criteria = optionMapping.criteria
        expectedProbabilities = options.length
      } else if (standardChoose) {
        const options = validateOptions((input.options ?? []) as string[], 16)
        standardOptions = options
        questionType = 'choice'
        optionMapping = mapProviderOptionKeys(options)
        criteria = optionMapping.criteria
        expectedProbabilities = options.length
      } else if (implementationId === 'laya-onnx-decision-score') {
        const levels = validateOptions((input.levels ?? []) as string[], MAX_SCORE_LEVELS)
        scoreLevels = levels
        questionType = 'score'
        // The vendored runtime takes a score question's criteria as a LIST of
        // level descriptions, index 0 first.
        criteria = [...levels]
        expectedProbabilities = levels.length
      } else {
        throw new Error(`this extension implements the decision family, not ${JSON.stringify(implementationId)}`)
      }

      const result = await decide(
        session.agent,
        prompt,
        null,
        { questions: { answer: { type: questionType, instructions: prompt, criteria } } },
      )
      const values = result as unknown as Record<string, unknown>
      assertDecisionInputSafe(values.usage as DecisionUsageReport | undefined)
      // Without returnDetails, decide() returns the answers map itself: the
      // question's answer sits at result.answer (the question id).
      const answer = (values.answer ?? Object.values(values.answers ?? {})[0] ?? {}) as Record<string, unknown>
      if (answer === undefined || Object.keys(answer).length === 0) throw new Error('the checkpoint produced no decision')
      const probs = validateProbabilityDistribution(
        (answer.probabilities ?? {}) as Record<string, number>,
        expectedProbabilities,
      ) as Record<string, number>
      const act = answer.action as { act_probability?: number } | undefined
      if (standardChoose && optionMapping !== undefined && standardOptions !== undefined) {
        const originalProbabilities = optionMapping.toOriginalProbabilities(probs)
        const chosenLabel = answer.choice === null || answer.choice === undefined
          ? null
          : optionMapping.toOriginal(String(answer.choice))
        const payload = standardChooseFromNative(
          standardOptions,
          chosenLabel,
          originalProbabilities,
          Number(answer.confidence ?? answer.answer_confidence ?? 0),
        )
        return payload as unknown as JsonObject
      }
      if (implementationId === 'laya-onnx-decision-test') {
        const mapped = binaryProbabilities(probs)
        const labels = ['yes', 'no']
        const logits = labels.map(label => Math.log(Math.max(mapped[label] ?? 0, 1e-12)))
        const boundary = decideFromLogits(labels, logits)
        const payload = buildLocalDecisionPayload({
          kind: 'test',
          answer: boundary.label,
          probabilities: mapped,
          abstained: false,
          scope,
          trustMargin,
          ...thresholdsOutcome.status === 'reviewed' ? { abstainMargin: thresholdsOutcome.thresholds.abstainMargin } : {},
        })
        // R19: when an OPERATOR-reviewed thresholds file exists, withhold a below-margin answer.
        const gated = thresholdsOutcome.status === 'reviewed'
          ? applyMarginGate(payload, thresholdsOutcome.thresholds.abstainMargin)
          : payload
        // SAFETY: invoke returns the SDK's JsonObject; every payload field is a lossless
        // JSON value built above, and the host validates it against the 2.0.0 contract schema.
        return (act === undefined
          ? gated
          : { ...gated, action: { act_probability: Number(act.act_probability) } }) as never
      }
      /**
       * A SCORE question answers with the LEVEL INDEX, not the level label: the
       * runtime's criteria list is positional. The declared output schema requires
       * the label (`score: string|null`, additionalProperties:false), so the index
       * is mapped through exactly the levels the caller supplied — and the payload
       * carries only the schema's own fields (the earlier generic renderer added
       * `answer_confidence`, which the score contract does not declare).
       */
      if (implementationId === 'laya-onnx-decision-score') {
        const label = scoreLevelFromProbabilities(probs, scoreLevels ?? [])
        const payload = buildLocalDecisionPayload({
          kind: 'score',
          answer: label,
          probabilities: probs,
          abstained: label === null,
          scope,
          trustMargin,
          ...thresholdsOutcome.status === 'reviewed' ? { abstainMargin: thresholdsOutcome.thresholds.abstainMargin } : {},
        })
        const gated = thresholdsOutcome.status === 'reviewed'
          ? applyMarginGate(payload, thresholdsOutcome.thresholds.abstainMargin)
          : payload
        // SAFETY: invoke returns the SDK's JsonObject; the payload fields are lossless JSON
        // values, and the host validates the result against the 2.0.0 contract schema.
        return (act === undefined
          ? gated
          : { ...gated, action: { act_probability: Number(act.act_probability) } }) as never
      }
      const rawChoice = answer.choice === null || answer.choice === undefined
        ? null
        : String(answer.choice)
      const chosenLabel = rawChoice === null
        ? null
        : optionMapping === undefined ? rawChoice : optionMapping.toOriginal(rawChoice)
      const mappedProbabilities = optionMapping === undefined
        ? probs
        : optionMapping.toOriginalProbabilities(probs)
      const payload = buildLocalDecisionPayload({
        kind: 'choose',
        answer: chosenLabel,
        probabilities: mappedProbabilities,
        abstained: chosenLabel === null,
        scope,
        trustMargin,
        ...thresholdsOutcome.status === 'reviewed' ? { abstainMargin: thresholdsOutcome.thresholds.abstainMargin } : {},
      })
      const gated = thresholdsOutcome.status === 'reviewed'
        ? applyMarginGate(payload, thresholdsOutcome.thresholds.abstainMargin)
        : payload
      // SAFETY: invoke returns the SDK's JsonObject; the mapped labels/probabilities are
      // lossless JSON values, and the host validates the result against the 2.0.0 schema.
      return (act === undefined
        ? gated
        : { ...gated, action: { act_probability: Number(act.act_probability) } }) as never
    },

    async unload(signal: AbortSignal) {
      void signal
      const session = await sessionPromise?.catch(() => undefined)
      sessionPromise = undefined
      await session?.dispose()
    },

    async dispose() {
      disposed = true
      await this.unload(new AbortController().signal)
      context.logger.log('debug', 'laya decision provider disposed')
    },
  }
}

export default {
  apiVersion: 1,
  async create(context: ExtensionContextV1): Promise<ExtensionInstanceV1> {
    return {
      async createProvider({ modelId }) {
        if (modelId !== MODEL_ID) {
          throw new Error(`this extension implements the "${MODEL_ID}" model, not "${modelId}"`)
        }
        return createLayaProvider(context)
      },
      async dispose(reason) {
        context.logger.log('debug', `laya extension disposed: ${reason}`)
      },
    }
  },
}
