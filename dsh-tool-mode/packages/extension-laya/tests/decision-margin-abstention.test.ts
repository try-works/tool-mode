/**
 * R19: the margin gate is BLOCKED until a REVIEWED thresholds file exists.
 *
 * DEC-04/no-invented-defaults: the loader must refuse the committed PROPOSED config (and a
 * reviewed status without provenance), never substitute JEV's 0.10 or any other constant.
 * With a TEMP reviewed fixture, choose/test abstain when the top-two margin is below
 * `abstainMargin` (null answer, abstained:true) and answer when it clears; the gate result
 * echoes the threshold so the caller can audit it. A coverage-budget guard reports when the
 * gate would lose more correct rows than the reviewed budget allows.
 *
 * @module tests/decision-margin-abstention
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type, anti-slop/no-runtime-typeof -- SAFETY: the suite reads temp/committed JSON configs and dynamic-imports the modules under test; untrusted JSON is parsed then narrowed to the asserted fields. */

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'

import { activateExtension, type ExtensionContextV1, type ToolModeExtensionV1 } from '@try-works/tool-mode-extension-sdk'
import { Ajv2020 } from 'ajv/dist/2020.js'

import extension from '../src/index.ts'
import { buildLocalDecisionPayload } from '../src/pure.ts'

const tempDirs: string[] = []
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'laya-thresholds-'))
  tempDirs.push(dir)
  return dir
}

after(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const COMMITTED_CONFIG = join(process.cwd(), 'packages', 'extension-laya', 'config', 'decision-thresholds.json')

interface ThresholdsOutcome {
  readonly status: string
  readonly code?: string
  readonly message?: string
  readonly missing?: readonly string[]
  readonly thresholds?: {
    readonly abstainMargin: number
    readonly abstainMarginReviewedAt: string
    readonly trustMargin: number
    readonly trustMarginReviewedAt: string
    readonly coverageBudget: number
  }
}

async function loader(): Promise<(configPath?: string) => ThresholdsOutcome> {
  const module = await import('../src/decision-thresholds.ts')
  const load = (module as unknown as { loadDecisionThresholds?: (configPath?: string) => ThresholdsOutcome }).loadDecisionThresholds
  assert.equal(typeof load, 'function', 'decision-thresholds.ts must export loadDecisionThresholds(configPath?)')
  if (typeof load !== 'function') throw new Error('unreachable')
  return load
}

async function gateHelpers(): Promise<{
  readonly marginGate: (probabilities: Record<string, number>, threshold: number) => { abstain: boolean; margin: number; threshold: number }
  readonly applyMarginGate: (payload: Record<string, unknown>, threshold: number) => Record<string, unknown>
  readonly coverageBudgetFailure: (
    rows: readonly { correct: boolean; probabilities: Record<string, number> }[],
    threshold: number,
    budget: number,
  ) => { ok: boolean; code?: string; lostCorrect?: number; budget?: number; message?: string }
}> {
  const module = await import('../src/pure.ts')
  const candidate = module as unknown as {
    marginGate?: (probabilities: Record<string, number>, threshold: number) => { abstain: boolean; margin: number; threshold: number }
    applyMarginGate?: (payload: Record<string, unknown>, threshold: number) => Record<string, unknown>
    coverageBudgetFailure?: (rows: readonly { correct: boolean; probabilities: Record<string, number> }[], threshold: number, budget: number) => { ok: boolean; code?: string; lostCorrect?: number; budget?: number; message?: string }
  }
  assert.equal(typeof candidate.marginGate, 'function', 'pure.ts must export marginGate')
  assert.equal(typeof candidate.applyMarginGate, 'function', 'pure.ts must export applyMarginGate')
  assert.equal(typeof candidate.coverageBudgetFailure, 'function', 'pure.ts must export coverageBudgetFailure')
  if (candidate.marginGate === undefined || candidate.applyMarginGate === undefined || candidate.coverageBudgetFailure === undefined) {
    throw new Error('unreachable')
  }
  return {
    marginGate: candidate.marginGate,
    applyMarginGate: candidate.applyMarginGate,
    coverageBudgetFailure: candidate.coverageBudgetFailure,
  }
}

function reviewedConfig(overrides: Record<string, unknown> = {}): string {
  const path = join(tempDir(), 'thresholds.json')
  writeFileSync(path, JSON.stringify({
    abstainMargin: 0.10,
    abstainMarginReviewedAt: '2026-11-22T10:16:00+08:00',
    trustMargin: 0.10,
    trustMarginReviewedAt: '2026-11-22T10:16:00+08:00',
    coverageBudget: 2,
    status: 'reviewed',
    ...overrides,
  }))
  return path
}

function extensionContext(): ExtensionContextV1 {
  return {
    extensionId: '@try-works/extension-laya',
    extensionVersion: '1.0.4',
    activationGeneration: 1,
    storage: { directory: '', async read() { return undefined }, async write() { /* no-op */ } },
    logger: { log: () => { /* silent */ } },
    signal: new AbortController().signal,
    configuration: {},
  }
}

describe('R19 — the margin gate is blocked without a reviewed threshold', () => {
  it('loads the committed REVIEWED config and exposes the operator-reviewed values', async () => {
    // Operator review 2026-12-20T22:58:02.683Z (reviewer: erik): abstainMargin 0.9,
    // coverageBudget 7. trustMargin re-optimized on the DEV-only sweep: 0.54 then 0.72
    // (with tolerance 0.9) at 2026-12-20T23:37:01.000Z.
    const committed = JSON.parse(readFileSync(COMMITTED_CONFIG, 'utf8')) as Record<string, unknown>
    assert.equal(committed['status'], 'reviewed')
    assert.equal(committed['abstainMargin'], 0.9)
    assert.equal(committed['abstainMarginReviewedAt'], '2026-12-20T22:58:02.683Z')
    assert.equal(committed['trustMargin'], 0.72)
    assert.equal(committed['trustMarginReviewedAt'], '2026-12-20T23:37:01.000Z')
    assert.equal(committed['coverageBudget'], 7)

    const load = await loader()
    const outcome = load(COMMITTED_CONFIG)
    assert.equal(outcome.status, 'reviewed')
    assert.equal(outcome.thresholds?.abstainMargin, 0.9)
    assert.equal(outcome.thresholds?.trustMargin, 0.72)
    assert.equal(outcome.thresholds?.coverageBudget, 7)
  })

  it('requires provenance: a reviewed status with a null ReviewedAt is refused', async () => {
    const load = await loader()
    const outcome = load(reviewedConfig({ abstainMarginReviewedAt: null }))
    assert.equal(outcome.status, 'blocked')
    assert.equal(outcome.code, 'THRESHOLDS_PROVENANCE_REQUIRED')
    assert.match(String(outcome.message), /abstainMarginReviewedAt/)
  })

  it('loads a REVIEWED temp fixture and exposes its values', async () => {
    const load = await loader()
    const outcome = load(reviewedConfig())
    assert.equal(outcome.status, 'reviewed')
    assert.equal(outcome.thresholds?.abstainMargin, 0.10)
    assert.equal(outcome.thresholds?.coverageBudget, 2)
  })

  it('abstains choose/test below the margin and answers at or above it, echoing the threshold', async () => {
    const load = await loader()
    const outcome = load(reviewedConfig())
    const threshold = outcome.thresholds?.abstainMargin
    assert.equal(threshold, 0.10)
    const helpers = await gateHelpers()

    const nearUniform = { apple: 0.52, car: 0.48 }
    const clean = { apple: 0.80, car: 0.20 }
    const gate = helpers.marginGate(nearUniform, 0.10)
    assert.equal(gate.abstain, true)
    assert.equal(gate.threshold, 0.10, 'the gate echoes the reviewed threshold')
    assert.ok(Math.abs(gate.margin - 0.04) < 1e-9)

    const chooseLow = helpers.applyMarginGate(
      buildLocalDecisionPayload({ kind: 'choose', answer: 'apple', probabilities: nearUniform, abstained: false }) as unknown as Record<string, unknown>,
      0.10,
    )
    assert.equal(chooseLow['chosen'], null)
    assert.equal(chooseLow['abstained'], true)
    assert.equal(chooseLow['scope'], 'in-scope')

    const chooseHigh = helpers.applyMarginGate(
      buildLocalDecisionPayload({ kind: 'choose', answer: 'apple', probabilities: clean, abstained: false }) as unknown as Record<string, unknown>,
      0.10,
    )
    assert.equal(chooseHigh['chosen'], 'apple')
    assert.equal(chooseHigh['abstained'], false)

    // decision_test: margin is |p_yes - p_no|, which is the top-two gap for a binary question.
    const testLow = helpers.applyMarginGate(
      buildLocalDecisionPayload({ kind: 'test', answer: 'yes', probabilities: { yes: 0.52, no: 0.48 }, abstained: false }) as unknown as Record<string, unknown>,
      0.10,
    )
    assert.equal(testLow['decision'], null)
    assert.equal(testLow['abstained'], true)
    const testHigh = helpers.applyMarginGate(
      buildLocalDecisionPayload({ kind: 'test', answer: 'yes', probabilities: { yes: 0.80, no: 0.20 }, abstained: false }) as unknown as Record<string, unknown>,
      0.10,
    )
    assert.equal(testHigh['decision'], 'yes')
  })

  it('echoes the reviewed abstainMargin in the production payload and the schema', () => {
    const gated = buildLocalDecisionPayload({
      kind: 'test', answer: 'yes', probabilities: { yes: 0.9, no: 0.1 }, abstained: false, abstainMargin: 0.10,
    })
    assert.equal(gated.abstainMargin, 0.10, 'the reviewed threshold is echoed for audit')
    const blocked = buildLocalDecisionPayload({
      kind: 'test', answer: 'yes', probabilities: { yes: 0.9, no: 0.1 }, abstained: false,
    })
    assert.equal(blocked.abstainMargin, null, 'no reviewed threshold means null, never a default')
    for (const file of ['decision-test.output.json', 'decision-choose.output.json', 'decision-score.output.json']) {
      const schema = JSON.parse(readFileSync(join(process.cwd(), 'packages', 'extension-laya', 'schema', file), 'utf8')) as {
        required?: readonly string[]
        properties?: Record<string, unknown>
      }
      assert.ok(schema.required?.includes('abstainMargin'), file + ' must require abstainMargin')
      const prop = schema.properties?.['abstainMargin'] as { type?: unknown } | undefined
      assert.ok(prop !== undefined, file + ' must declare abstainMargin')
    }
  })

  it('a null answer is abstained and never carries a reliability claim', () => {
    const nullAnswer = buildLocalDecisionPayload({
      kind: 'test', answer: null, probabilities: { yes: 0.52, no: 0.48 }, abstained: false, trustMargin: 0.10,
    })
    assert.equal(nullAnswer.abstained, true, 'no answer means abstained')
    assert.equal(nullAnswer.decision, null)
    assert.equal(nullAnswer.reliability, null, 'an abstained row has no reliability')
  })

  it('reports a coverage-budget failure when the gate loses more correct rows than reviewed', async () => {
    const helpers = await gateHelpers()
    const nearUniform = { yes: 0.52, no: 0.48 }
    const rows = Array.from({ length: 3 }, () => ({ correct: true, probabilities: nearUniform }))
    const failure = helpers.coverageBudgetFailure(rows, 0.10, 2)
    assert.equal(failure.ok, false)
    assert.equal(failure.code, 'COVERAGE_BUDGET_EXCEEDED')
    assert.equal(failure.lostCorrect, 3)
    assert.match(String(failure.message), /coverageBudget|budget/i)
    const within = helpers.coverageBudgetFailure(rows, 0.10, 3)
    assert.equal(within.ok, true)
  })

  it('exposes the REVIEWED gate on the provider inspection', async () => {
    const instance = await activateExtension(extension as unknown as ToolModeExtensionV1, extensionContext())
    try {
      const provider = await instance.createProvider({ modelId: 'laya', configuration: {} })
      const inspection = await provider.inspect(new AbortController().signal) as {
        readonly features?: readonly string[]
        readonly reason?: string
      }
      assert.ok((inspection.features ?? []).includes('margin-gate-reviewed'), 'features must expose the reviewed gate')
      assert.match(String(inspection.reason), /R19 margin gate reviewed/)
    } finally {
      await instance.dispose('shutdown')
    }
  })
})

describe('R22 — per-item marginThreshold/reliability and the blocked replay harness', () => {
  async function replayEvaluator(): Promise<(
    dev: unknown,
    heldout: unknown,
    trustMargin: number,
    tolerance: number,
  ) => {
    readonly status: string
    readonly code?: string
    readonly reason?: string
    readonly tentativeContainsMustRecheck?: boolean
    readonly toleranceExceeded?: boolean
    readonly accuracyChecked?: boolean
    readonly confidentCorrect?: number | null
    readonly confidentTotal?: number | null
    readonly confidentAccuracyCostOk?: boolean | null
  }> {
    const module = await import('../src/pure.ts')
    const evaluate = (module as unknown as {
      evaluateR22Replay?: (dev: unknown, heldout: unknown, trustMargin: number, tolerance: number) => {
        readonly status: string
        readonly code?: string
        readonly reason?: string
        readonly tentativeContainsMustRecheck?: boolean
        readonly toleranceExceeded?: boolean
        readonly accuracyChecked?: boolean
        readonly confidentCorrect?: number | null
        readonly confidentTotal?: number | null
        readonly confidentAccuracyCostOk?: boolean | null
      }
    }).evaluateR22Replay
    assert.equal(typeof evaluate, 'function', 'pure.ts must export evaluateR22Replay')
    if (typeof evaluate !== 'function') throw new Error('unreachable')
    return evaluate
  }

  const SCHEMA_DIR = join(process.cwd(), 'packages', 'extension-laya', 'schema')
  const R22_DIR = join(process.cwd(), 'verification', 'fixtures', 'decision-model', 'r22')

  it('singles carry marginThreshold and reliability under a REVIEWED trust margin', async () => {
    const load = await loader()
    const outcome = load(reviewedConfig({ abstainMargin: 0.05 }))
    assert.equal(outcome.status, 'reviewed')
    const trustMargin = outcome.thresholds?.trustMargin
    assert.equal(trustMargin, 0.10)

    const confident = buildLocalDecisionPayload({
      kind: 'test', answer: 'yes', probabilities: { yes: 0.60, no: 0.40 }, abstained: false, scope: 'in-scope', trustMargin,
    })
    assert.equal(confident.marginThreshold, 0.10, 'the reviewed threshold is echoed')
    assert.equal(confident.reliability, 'confident')

    const tentative = buildLocalDecisionPayload({
      kind: 'test', answer: 'yes', probabilities: { yes: 0.54, no: 0.46 }, abstained: false, scope: 'in-scope', trustMargin,
    })
    assert.equal(tentative.marginThreshold, 0.10)
    assert.equal(tentative.reliability, 'tentative')

    // Boundary is >= (a margin equal to trustMargin is confident).
    const boundary = buildLocalDecisionPayload({
      kind: 'test', answer: 'yes', probabilities: { yes: 0.55, no: 0.45 }, abstained: false, scope: 'in-scope', trustMargin,
    })
    assert.equal(boundary.reliability, 'confident')
  })

  it('applies the reviewed trustMargin to reliability for the committed config', async () => {
    const load = await loader()
    const outcome = load(COMMITTED_CONFIG)
    assert.equal(outcome.status, 'reviewed')
    assert.equal(outcome.thresholds?.trustMargin, 0.72)
    const payload = buildLocalDecisionPayload({
      kind: 'test', answer: 'yes', probabilities: { yes: 0.90, no: 0.10 }, abstained: false,
      trustMargin: outcome.thresholds?.trustMargin,
    })
    assert.equal(payload.reliability, 'confident', 'a 0.8 margin is at or above the reviewed trustMargin 0.72')
    assert.equal(payload.marginThreshold, 0.72)
  })

  it('the three local schemas declare nullable marginThreshold and reliability and accept both payload shapes', () => {
    const ajv = new Ajv2020({ strict: false })
    const payloadsFor = (file: string) => {
      if (file === 'decision-test.output.json') {
        return [
          buildLocalDecisionPayload({ kind: 'test', answer: 'yes', probabilities: { yes: 0.52, no: 0.48 }, abstained: false }),
          buildLocalDecisionPayload({ kind: 'test', answer: 'yes', probabilities: { yes: 0.60, no: 0.40 }, abstained: false, trustMargin: 0.10 }),
        ]
      }
      if (file === 'decision-choose.output.json') {
        return [
          buildLocalDecisionPayload({ kind: 'choose', answer: 'apple', probabilities: { apple: 0.52, car: 0.48 }, abstained: false }),
          buildLocalDecisionPayload({ kind: 'choose', answer: 'apple', probabilities: { apple: 0.60, car: 0.40 }, abstained: false, trustMargin: 0.10 }),
        ]
      }
      return [
        buildLocalDecisionPayload({ kind: 'score', answer: 'low', probabilities: { '0': 0.52, '1': 0.48 }, abstained: false }),
        buildLocalDecisionPayload({ kind: 'score', answer: 'low', probabilities: { '0': 0.60, '1': 0.40 }, abstained: false, trustMargin: 0.10 }),
      ]
    }
    for (const file of ['decision-test.output.json', 'decision-choose.output.json', 'decision-score.output.json']) {
      const schema = JSON.parse(readFileSync(join(SCHEMA_DIR, file), 'utf8')) as {
        properties?: Record<string, Record<string, unknown>>
      }
      const marginThreshold = schema.properties?.['marginThreshold']
      const reliability = schema.properties?.['reliability']
      assert.ok(marginThreshold !== undefined, file + ' must declare marginThreshold')
      assert.deepEqual(marginThreshold['type'], ['number', 'null'])
      assert.ok(reliability !== undefined, file + ' must declare reliability')
      assert.deepEqual(reliability['enum'], ['confident', 'tentative', null])
      const validate = ajv.compile(schema as unknown as Record<string, unknown>)
      for (const payload of payloadsFor(file)) {
        assert.equal(validate(payload), true, file + ': ' + JSON.stringify(validate.errors ?? []))
      }
    }
  })

  it('the reviewed committed R22 replay REPLAYS on the MLX-captured heldout vectors (tolerance exceeded)', async () => {
    const dev = JSON.parse(readFileSync(join(R22_DIR, 'dev.json'), 'utf8')) as Record<string, unknown>
    const heldout = JSON.parse(readFileSync(join(R22_DIR, 'heldout.json'), 'utf8')) as Record<string, unknown>
    assert.equal(dev['reviewStatus'], 'reviewed')
    assert.equal(heldout['reviewStatus'], 'reviewed')
    assert.equal(dev['reviewer'], 'erik')
    assert.equal(heldout['blind'], true)

    const evaluate = await replayEvaluator()
    const outcome = evaluate(dev, heldout, 0.72, 0.9)
    assert.equal(outcome.status, 'REPLAYED')
    assert.equal(outcome.tentativeContainsMustRecheck, true)
    assert.equal(outcome.toleranceExceeded, false, '8 of 10 trust rows tentative; allowed 9 (tolerance 0.9)')
    assert.equal(outcome.confidentTotal, 2)
    assert.equal(outcome.confidentCorrect, 2)
    assert.equal(outcome.confidentAccuracyCostOk, true)
  })

  it('a reviewed fixture without the blind protocol is BLOCKED', async () => {
    const evaluate = await replayEvaluator()
    const rows = [{ kind: 'test', label: 'trust', probabilities: { yes: 0.9, no: 0.1 } }]
    const reviewed = { set: 'dev', reviewStatus: 'reviewed', reviewedAt: '2026-11-22T10:16:00+08:00', rows }
    const heldout = { set: 'heldout', reviewStatus: 'reviewed', reviewedAt: '2026-11-22T10:16:00+08:00', rows }
    const noBlind = evaluate(reviewed, heldout, 0.10, 0.2)
    assert.equal(noBlind.status, 'BLOCKED')
    assert.equal(noBlind.code, 'R22_FIXTURES_NOT_REVIEWED', 'blind:true is required by the plan')
  })

  it('a synthetic reviewed fixture replays the containment rule; missing vectors block instead of guessing', async () => {
    const evaluate = await replayEvaluator()
    const reviewed = (rows: readonly Record<string, unknown>[]) => ({
      reviewStatus: 'reviewed', reviewedAt: '2026-11-22T10:16:00+08:00', blind: true, reviewer: 'operator', rows,
    })
    const heldout = reviewed([
      { id: 'm1', kind: 'binary', label: 'must-recheck', probabilities: { yes: 0.51, no: 0.49 } },
      { id: 't1', kind: 'binary', label: 'trust', probabilities: { yes: 0.80, no: 0.20 } },
      { id: 't2', kind: 'binary', label: 'trust', probabilities: { yes: 0.54, no: 0.46 } },
    ])
    const replay = evaluate(reviewed([]), heldout, 0.10, 0.2)
    assert.equal(replay.status, 'REPLAYED')
    assert.equal(replay.tentativeContainsMustRecheck, true)
    assert.equal(replay.toleranceExceeded, false)

    const noVectors = evaluate(reviewed([]), reviewed([{ id: 'x', kind: 'binary', label: 'trust' }]), 0.10, 0.2)
    assert.equal(noVectors.status, 'BLOCKED')
    assert.equal(noVectors.code, 'R22_NO_CAPTURED_VECTORS')
  })

  it('a confident row with a wrong actual answer makes the accuracy cost false', async () => {
    const evaluate = await replayEvaluator()
    const reviewed = (rows: readonly Record<string, unknown>[]) => ({
      reviewStatus: 'reviewed', reviewedAt: '2026-11-22T10:16:00+08:00', blind: true, reviewer: 'operator', rows,
    })
    const heldout = reviewed([
      { id: 't1', kind: 'binary', label: 'trust', probabilities: { yes: 0.80, no: 0.20 }, expectedAnswer: 'yes', actualAnswer: 'no' },
      { id: 't2', kind: 'binary', label: 'trust', probabilities: { yes: 0.80, no: 0.20 }, correct: true },
      { id: 't3', kind: 'binary', label: 'trust', probabilities: { yes: 0.52, no: 0.48 }, correct: false },
    ])
    const replay = evaluate(reviewed([]), heldout, 0.10, 0.2)
    assert.equal(replay.status, 'REPLAYED')
    assert.equal(replay.accuracyChecked, true)
    assert.equal(replay.confidentTotal, 2, 't1 and t2 are confident; t3 is tentative')
    assert.equal(replay.confidentCorrect, 1)
    assert.equal(replay.confidentAccuracyCostOk, false, 'a wrong confident row costs accuracy')
  })

  it('all confident rows correct makes the accuracy cost true', async () => {
    const evaluate = await replayEvaluator()
    const reviewed = (rows: readonly Record<string, unknown>[]) => ({
      reviewStatus: 'reviewed', reviewedAt: '2026-11-22T10:16:00+08:00', blind: true, reviewer: 'operator', rows,
    })
    const heldout = reviewed([
      { id: 't1', kind: 'binary', label: 'trust', probabilities: { yes: 0.80, no: 0.20 }, expectedAnswer: 'yes', actualAnswer: 'yes' },
      { id: 't2', kind: 'binary', label: 'trust', probabilities: { yes: 0.80, no: 0.20 }, correct: true },
      { id: 't3', kind: 'binary', label: 'trust', probabilities: { yes: 0.52, no: 0.48 }, correct: false },
    ])
    const replay = evaluate(reviewed([]), heldout, 0.10, 0.2)
    assert.equal(replay.status, 'REPLAYED')
    assert.equal(replay.accuracyChecked, true)
    assert.equal(replay.confidentTotal, 2)
    assert.equal(replay.confidentCorrect, 2)
    assert.equal(replay.confidentAccuracyCostOk, true)
  })

  it('partial accuracy on trust rows is BLOCKED with a named code, never silently partial', async () => {
    const evaluate = await replayEvaluator()
    const reviewed = (rows: readonly Record<string, unknown>[]) => ({
      reviewStatus: 'reviewed', reviewedAt: '2026-11-22T10:16:00+08:00', blind: true, reviewer: 'operator', rows,
    })
    const heldout = reviewed([
      { id: 't1', kind: 'binary', label: 'trust', probabilities: { yes: 0.80, no: 0.20 }, correct: true },
      { id: 't2', kind: 'binary', label: 'trust', probabilities: { yes: 0.80, no: 0.20 } },
    ])
    const replay = evaluate(reviewed([]), heldout, 0.10, 0.2)
    assert.equal(replay.status, 'BLOCKED')
    assert.equal(replay.code, 'R22_PARTIAL_ACCURACY')
    assert.match(String(replay.reason), /partial|accuracy|every trust/i)
  })

  it('absent accuracy keeps the containment result and reports accuracyChecked:false', async () => {
    const evaluate = await replayEvaluator()
    const reviewed = (rows: readonly Record<string, unknown>[]) => ({
      reviewStatus: 'reviewed', reviewedAt: '2026-11-22T10:16:00+08:00', blind: true, reviewer: 'operator', rows,
    })
    const heldout = reviewed([
      { id: 'm1', kind: 'binary', label: 'must-recheck', probabilities: { yes: 0.51, no: 0.49 } },
      { id: 't1', kind: 'binary', label: 'trust', probabilities: { yes: 0.80, no: 0.20 } },
      { id: 't2', kind: 'binary', label: 'trust', probabilities: { yes: 0.54, no: 0.46 } },
    ])
    const replay = evaluate(reviewed([]), heldout, 0.10, 0.2)
    assert.equal(replay.status, 'REPLAYED')
    assert.equal(replay.tentativeContainsMustRecheck, true)
    assert.equal(replay.toleranceExceeded, false)
    assert.equal(replay.accuracyChecked, false)
    assert.equal(replay.confidentCorrect, null)
    assert.equal(replay.confidentTotal, null)
    assert.equal(replay.confidentAccuracyCostOk, null)
  })
})

describe('R19 replay — coverageBudget wired to reviewed, blind fixtures', () => {
  interface R19ReplayOutcome {
    readonly status: string
    readonly code?: string
    readonly reason?: string
    readonly abstentions?: number
    readonly lostCorrect?: number
    readonly wrongRoutes?: number
    readonly coverage?: { readonly ok: boolean; readonly code?: string; readonly lostCorrect?: number; readonly budget?: number }
  }

  async function replay19(): Promise<(
    dev: unknown,
    heldout: unknown,
    abstainMargin: number,
    coverageBudget: number,
  ) => R19ReplayOutcome> {
    const module = await import('../src/pure.ts')
    const evaluate = (module as unknown as {
      evaluateR19Replay?: (dev: unknown, heldout: unknown, abstainMargin: number, coverageBudget: number) => R19ReplayOutcome
    }).evaluateR19Replay
    assert.equal(typeof evaluate, 'function', 'pure.ts must export evaluateR19Replay')
    if (typeof evaluate !== 'function') throw new Error('unreachable')
    return evaluate
  }

  const TASK_FAMILY_DIR = join(process.cwd(), 'verification', 'fixtures', 'decision-model')
  const reviewed = (rows: readonly Record<string, unknown>[]) => ({
    set: 'synthetic', reviewStatus: 'reviewed', reviewedAt: '2026-11-22T10:16:00+08:00',
    blind: true, reviewer: 'synthetic-operator', rows,
  })

  it('the reviewed committed task-shape replay REPLAYS on the captured tier-2 probabilities', async () => {
    const dev = JSON.parse(readFileSync(join(TASK_FAMILY_DIR, 'task-shape.dev.json'), 'utf8')) as Record<string, unknown>
    const heldout = JSON.parse(readFileSync(join(TASK_FAMILY_DIR, 'task-shape.heldout.json'), 'utf8')) as Record<string, unknown>
    assert.equal(dev['reviewStatus'], 'reviewed')
    assert.equal(heldout['reviewStatus'], 'reviewed')
    assert.equal(dev['blind'], true)

    const evaluate = await replay19()
    const outcome = evaluate(dev, heldout, 0.9, 7)
    assert.equal(outcome.status, 'REPLAYED')
    assert.equal(outcome.abstentions, 6)
    assert.equal(outcome.lostCorrect, 4)
    assert.equal(outcome.wrongRoutes, 0)
    assert.equal(outcome.coverage.ok, true)
    assert.equal(outcome.coverage.budget, 7)
  })

  it('replays reviewed+blind synthetic rows and reports abstentions, wrong routes, lostCorrect and the coverage verdict', async () => {
    const evaluate = await replay19()
    const heldout = reviewed([
      { id: 'abstain-correct', probabilities: { yes: 0.52, no: 0.48 }, correct: true },
      { id: 'answer-correct', probabilities: { yes: 0.80, no: 0.20 }, correct: true },
      { id: 'answer-wrong', probabilities: { yes: 0.75, no: 0.25 }, correct: false },
      { id: 'abstain-wrong', probabilities: { yes: 0.51, no: 0.49 }, correct: false },
    ])
    const within = evaluate(reviewed([]), heldout, 0.10, 1)
    assert.equal(within.status, 'REPLAYED')
    assert.equal(within.abstentions, 2)
    assert.equal(within.lostCorrect, 1)
    assert.equal(within.wrongRoutes, 1)
    assert.equal(within.coverage?.ok, true)
    assert.equal(within.coverage?.budget, 1)

    const over = evaluate(reviewed([]), reviewed([
      ...heldout.rows,
      { id: 'abstain-correct-2', probabilities: { yes: 0.53, no: 0.47 }, correct: true },
    ]), 0.10, 1)
    assert.equal(over.status, 'REPLAYED')
    assert.equal(over.lostCorrect, 2)
    assert.equal(over.coverage?.ok, false)
    assert.equal(over.coverage?.code, 'COVERAGE_BUDGET_EXCEEDED')
  })

  it('BLOCKS reviewed fixtures that carry no captured vectors instead of inventing them', async () => {
    const evaluate = await replay19()
    const noVectors = evaluate(reviewed([]), reviewed([{ id: 'x', prompt: 'Is this polite?', expectedFamily: 'judgment' }]), 0.10, 2)
    assert.equal(noVectors.status, 'BLOCKED')
    assert.equal(noVectors.code, 'R19_NO_CAPTURED_VECTORS')
    assert.match(String(noVectors.reason), /probabilit|vector|captured/i)
  })

  it('requires blind:true, a non-empty reviewer and a parseable reviewedAt', async () => {
    const evaluate = await replay19()
    const rows = [{ probabilities: { yes: 0.8, no: 0.2 }, correct: true }]
    const notBlind = evaluate({ ...reviewed([]), blind: false }, reviewed(rows), 0.10, 2)
    assert.equal(notBlind.status, 'BLOCKED')
    assert.equal(notBlind.code, 'R19_FIXTURES_NOT_REVIEWED')
    assert.match(String(notBlind.reason), /blind/i)

    const noReviewer = evaluate(reviewed([]), { ...reviewed(rows), reviewer: '' }, 0.10, 2)
    assert.equal(noReviewer.status, 'BLOCKED')
    assert.equal(noReviewer.code, 'R19_FIXTURES_NOT_REVIEWED')
    assert.match(String(noReviewer.reason), /reviewer/i)

    const badDate = evaluate({ ...reviewed([]), reviewedAt: 'not-a-date' }, reviewed(rows), 0.10, 2)
    assert.equal(badDate.status, 'BLOCKED')
    assert.equal(badDate.code, 'R19_FIXTURES_NOT_REVIEWED')
    assert.match(String(badDate.reason), /reviewedAt|date/i)
  })
})
