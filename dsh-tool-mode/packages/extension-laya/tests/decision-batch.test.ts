/**
 * R21: decision_batch — ONE tool call returns N ordered rows, atomically.
 *
 * Contract 1.1.0 (extension-local, additive): {kind:'test'|'choose'|'score',
 * items:[{id?, prompt, options?, levels?}]} -> {rows:[{id, decision?/chosen?/score?,
 * scope, abstained, margin, reliability}], probabilityKind, threshold}. The caller cannot
 * supply a threshold; abstention/reliability use only the reviewed config. Any failing item
 * fails the whole call (no partial rows), and >100 items is refused before any model call.
 *
 * @module tests/decision-batch
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type, anti-slop/no-runtime-typeof -- SAFETY: the suite reads shipped JSON schemas/manifest and dynamic-imports the batch mapper; untrusted JSON is parsed then narrowed to the asserted fields. */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

import { Ajv2020 } from 'ajv/dist/2020.js'

const PACKAGE_DIR = join(process.cwd(), 'packages', 'extension-laya')
const SCHEMA_DIR = join(PACKAGE_DIR, 'schema')

interface BatchItem {
  readonly id?: string
  readonly prompt: string
  readonly options?: readonly string[]
  readonly levels?: readonly string[]
}

interface BatchRow {
  readonly id: string | null
  readonly decision?: string | null
  readonly chosen?: string | null
  readonly score?: string | null
  readonly scope: string
  readonly abstained: boolean
  readonly margin: number
  readonly reliability: string | null
  readonly probabilityKind: string
  readonly marginThreshold?: number | null
}

interface BatchOutput {
  readonly rows: readonly BatchRow[]
  readonly probabilityKind: string
  readonly threshold: number | null
}

interface BatchError extends Error {
  readonly code: string
  readonly itemId?: string
}

interface BatchHelpers {
  readonly runDecisionBatch: (
    input: unknown,
    decide: (item: BatchItem, kind: string) => Promise<{ answer: string | null; probabilities: Record<string, number> }>,
    options?: { abstainMargin?: number; trustMargin?: number },
  ) => Promise<BatchOutput>
  readonly BatchError: new (code: string, message: string, itemId?: string) => BatchError
}

async function helpers(): Promise<BatchHelpers> {
  const module = await import('../src/index.ts')
  const candidate = module as unknown as {
    runDecisionBatch?: BatchHelpers['runDecisionBatch']
    DecisionBatchError?: BatchHelpers['BatchError']
  }
  assert.equal(typeof candidate.runDecisionBatch, 'function', 'index.ts must export runDecisionBatch')
  assert.equal(typeof candidate.DecisionBatchError, 'function', 'index.ts must export DecisionBatchError')
  if (candidate.runDecisionBatch === undefined || candidate.DecisionBatchError === undefined) {
    throw new Error('unreachable')
  }
  return { runDecisionBatch: candidate.runDecisionBatch, BatchError: candidate.DecisionBatchError }
}

function schemaFor(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(SCHEMA_DIR, file), 'utf8')) as Record<string, unknown>
}

function ajvFor(file: string) {
  const ajv = new Ajv2020({ strict: false })
  return ajv.compile(schemaFor(file))
}

const probabilities = (chosen: string, other: string, chosenMass = 0.8) => ({
  [chosen]: chosenMass,
  [other]: 1 - chosenMass,
})

test('the batch schemas and manifest rows exist with contract 1.1.0', () => {
  const input = schemaFor('decision-batch.input.json')
  assert.equal(input['additionalProperties'], false)
  assert.ok(Array.isArray(input['required']) && (input['required'] as readonly string[]).includes('items'))
  const items = (input['properties'] as Record<string, Record<string, unknown>>)['items']
  assert.equal(items?.['maxItems'], 100, 'the input schema must cap items at 100')

  const output = schemaFor('decision-batch.output.json')
  const outputProperties = output['properties'] as Record<string, unknown>
  assert.ok('rows' in outputProperties && 'probabilityKind' in outputProperties && 'threshold' in outputProperties)
  const row = (outputProperties['rows'] as { items?: Record<string, unknown> }).items ?? {}
  const rowProperties = row['properties'] as Record<string, unknown>
  for (const field of ['id', 'scope', 'abstained', 'margin', 'reliability', 'probabilityKind']) {
    assert.ok(field in rowProperties, 'row must declare ' + field)
  }

  const manifest = JSON.parse(readFileSync(join(PACKAGE_DIR, 'tool-mode.extension.json'), 'utf8')) as {
    tools?: readonly { name?: string; contractId?: string; contractVersion?: string }[]
    implementations?: readonly { id?: string; contractId?: string; contractVersion?: string }[]
  }
  const tool = (manifest.tools ?? []).find(row => row.name === 'decision_batch')
  assert.ok(tool !== undefined, 'manifest must declare decision_batch')
  assert.equal(tool.contractId, '@try-works/extension-laya/decision_batch')
  assert.equal(tool.contractVersion, '1.1.0')
  const implementation = (manifest.implementations ?? []).find(row => row.id === 'laya-onnx-decision-batch')
  assert.ok(implementation !== undefined, 'manifest must declare the batch implementation')
  assert.equal(implementation.contractId, tool.contractId)
  assert.equal(implementation.contractVersion, '1.1.0')
})

test('60 test items produce 60 ordered rows in ONE result, ids echoed and margins present', async () => {
  const { runDecisionBatch } = await helpers()
  const items = Array.from({ length: 60 }, (_, index) => ({
    id: 'q' + String(index), prompt: 'Is this message polite number ' + String(index) + '?',
  }))
  let calls = 0
  const result = await runDecisionBatch({ kind: 'test', items }, async (item) => {
    calls += 1
    return { answer: 'yes', probabilities: probabilities('yes', 'no', 0.7 + (calls % 10) / 100) }
  })
  assert.equal(calls, 60, 'one model decision per item')
  assert.equal(result.rows.length, 60)
  assert.deepEqual(result.rows.map(row => row.id), items.map(item => item.id))
  for (const [index, row] of result.rows.entries()) {
    assert.equal(row.decision, 'yes')
    assert.equal(row.scope, 'in-scope')
    assert.equal(row.abstained, false)
    assert.equal(row.probabilityKind, 'model_probability')
    assert.equal(typeof row.margin, 'number')
    assert.ok(row.margin > 0)
    assert.equal(row.reliability, null, 'without a reviewed trustMargin reliability is null')
    assert.equal(row.id, 'q' + String(index))
  }
  assert.equal(result.probabilityKind, 'model_probability')
  assert.equal(result.threshold, null, 'no caller threshold: null without a reviewed config')
})

test('one low-margin/out-of-scope row abstains without changing its neighbours', async () => {
  const { runDecisionBatch } = await helpers()
  const items = [
    { id: 'a', prompt: 'Is this message polite?' },
    { id: 'b', prompt: 'Is this word a greeting?' },
    { id: 'c', prompt: 'Is the customer satisfied?' },
  ]
  const result = await runDecisionBatch({ kind: 'test', items }, async (item) => {
    if (item.id === 'b') return { answer: 'yes', probabilities: probabilities('yes', 'no', 0.9) }
    return { answer: 'yes', probabilities: probabilities('yes', 'no', 0.8) }
  })
  assert.deepEqual(result.rows.map(row => row.id), ['a', 'b', 'c'])
  assert.equal(result.rows[1]?.scope, 'out-of-scope')
  assert.equal(result.rows[1]?.abstained, true)
  assert.equal(result.rows[1]?.decision, null)
  for (const row of [result.rows[0]!, result.rows[2]!]) {
    assert.equal(row.scope, 'in-scope')
    assert.equal(row.abstained, false)
    assert.equal(row.decision, 'yes')
  }

  // With REVIEWED thresholds (internal options, never caller input), a low margin abstains.
  const gated = await runDecisionBatch({ kind: 'test', items: [{ id: 'low', prompt: 'Is this message polite?' }] }, async () => ({
    answer: 'yes', probabilities: probabilities('yes', 'no', 0.52),
  }), { abstainMargin: 0.10, trustMargin: 0.10 })
  assert.equal(gated.rows[0]?.abstained, true)
  assert.equal(gated.rows[0]?.decision, null)
  assert.equal(gated.rows[0]?.reliability, null)
  assert.equal(gated.threshold, 0.10, 'the reviewed gate threshold is echoed at the top level')
})

test('any bad item fails the whole call with a named error and no partial rows', async () => {
  const { runDecisionBatch, BatchError } = await helpers()
  let calls = 0
  try {
    await runDecisionBatch({ kind: 'test', items: [
      { id: 'ok-1', prompt: 'Is this polite?' },
      { id: 'bad', prompt: 'Is this polite too?' },
      { id: 'ok-2', prompt: 'Is this polite as well?' },
    ] }, async (item) => {
      calls += 1
      if (item.id === 'bad') throw new Error('engine refused the item')
      return { answer: 'yes', probabilities: probabilities('yes', 'no') }
    })
    assert.fail('the batch must reject atomically')
  } catch (error) {
    assert.ok(error instanceof BatchError, 'a named DecisionBatchError is required')
    assert.equal((error as BatchError).code, 'DECISION_BATCH_FAILED')
    assert.match((error as BatchError).message, /bad|engine refused/)
    assert.equal((error as BatchError).itemId, 'bad')
  }
  assert.equal(calls, 2, 'the batch stops at the failing item; neighbours are not reported')
})

test('the input schema refuses >100 items and the mapper refuses before any model call', async () => {
  const validate = ajvFor('decision-batch.input.json')
  const tooMany = { kind: 'test', items: Array.from({ length: 101 }, (_, index) => ({ prompt: 'Is this polite ' + String(index) + '?' })) }
  assert.equal(validate(tooMany), false, 'the schema must refuse 101 items')
  assert.equal(validate({ kind: 'test', items: tooMany.items.slice(0, 100) }), true)

  const { runDecisionBatch, BatchError } = await helpers()
  let calls = 0
  try {
    await runDecisionBatch(tooMany, async () => {
      calls += 1
      return { answer: 'yes', probabilities: probabilities('yes', 'no') }
    })
    assert.fail('the mapper must refuse >100 items')
  } catch (error) {
    assert.ok(error instanceof BatchError)
    assert.equal((error as BatchError).code, 'DECISION_BATCH_TOO_LARGE')
  }
  assert.equal(calls, 0, 'no model call is made for a refused batch')
})

test('the caller cannot supply a threshold, and rows carry the R21/R22 fields', async () => {
  const { runDecisionBatch, BatchError } = await helpers()
  let calls = 0
  try {
    await runDecisionBatch({ kind: 'test', items: [{ prompt: 'Is this polite?' }], threshold: 0.5 }, async () => {
      calls += 1
      return { answer: 'yes', probabilities: probabilities('yes', 'no') }
    })
    assert.fail('a caller threshold must be refused')
  } catch (error) {
    assert.ok(error instanceof BatchError)
    assert.equal((error as BatchError).code, 'DECISION_BATCH_INVALID')
  }
  assert.equal(calls, 0)

  const clean = await runDecisionBatch({ kind: 'choose', items: [
    { id: 'p', prompt: 'Which fruit is crisp?', options: ['apple', 'steak'] },
  ] }, async () => ({ answer: 'apple', probabilities: { apple: 0.9, steak: 0.1 } }))
  const row = clean.rows[0]!
  for (const field of ['id', 'chosen', 'scope', 'abstained', 'margin', 'reliability', 'probabilityKind']) {
    assert.ok(field in row, 'row must carry ' + field)
  }
  assert.equal(row.chosen, 'apple')
  assert.equal(row.margin, 0.8)
  assert.equal(clean.threshold, null)
  // The output validates against the declared schema.
  const validateOutput = ajvFor('decision-batch.output.json')
  assert.equal(validateOutput(clean), true, JSON.stringify(validateOutput.errors ?? []))
})
