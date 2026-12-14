/**
 * R20: the LOCAL decision contracts state their scope boundary and REFUSE out-of-scope
 * judgments instead of returning a coin-flip answer.
 *
 * JEV boundary: a bounded judgment over the supplied text ("System One, not a reasoner").
 * Greetings/thanks, arithmetic, dates, multi-hop reasoning and generation requests are OUT
 * OF SCOPE: the payload carries scope:'out-of-scope', a null answer and abstained:true.
 * Detection is deliberately conservative: only DIRECT question/imperative patterns fire, so a
 * document that merely CONTAINS "thank you" but asks a bounded predicate stays in scope.
 *
 * @module tests/decision-scope
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type, anti-slop/no-runtime-typeof -- SAFETY: the suite reads shipped JSON Schema files and dynamic-imports the pure modules; JSON is parsed then narrowed to asserted fields. */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

import { Ajv2020 } from 'ajv/dist/2020.js'

import { buildLocalDecisionPayload } from '../src/pure.ts'
import type { DecisionScope } from '../src/scope.ts'

const PACKAGE_DIR = join(process.cwd(), 'packages', 'extension-laya')
const SCHEMA_DIR = join(PACKAGE_DIR, 'schema')

interface DecisionSchema {
  readonly properties?: Record<string, Record<string, unknown>>
  readonly description?: unknown
}

function schemaFor(file: string): DecisionSchema {
  return JSON.parse(readFileSync(join(SCHEMA_DIR, file), 'utf8')) as DecisionSchema
}

interface SchemaValidation {
  readonly valid: boolean
  readonly errors: string
}

function validateSchema(file: string, payload: unknown): SchemaValidation {
  const ajv = new Ajv2020({ strict: false })
  // SAFETY: the schema file is the shipped contract; Ajv accepts the parsed JSON object.
  const validate = ajv.compile(schemaFor(file) as unknown as Record<string, unknown>)
  const valid = validate(payload) === true
  return { valid, errors: JSON.stringify(validate.errors ?? []) }
}

const OUT_OF_SCOPE = {
  decision: null,
  probabilities: { yes: 0.52, no: 0.48 },
  probabilityKind: 'model_probability',
  margin: 0.04,
  marginThreshold: null,
  reliability: null,
  abstainMargin: null,
  scope: 'out-of-scope',
  abstained: true,
} as const

test('the three local schemas admit out-of-scope and their descriptions state the boundary', () => {
  for (const file of ['decision-test.output.json', 'decision-choose.output.json', 'decision-score.output.json']) {
    const schema = schemaFor(file)
    const scope = schema.properties?.['scope']
    assert.ok(scope !== undefined, file + ' must declare scope')
    const enumValues = Array.isArray(scope['enum']) ? scope['enum'] as readonly string[] : []
    assert.deepEqual([...enumValues].sort(), ['in-scope', 'out-of-scope'], file + ' scope values')
    const scopeText = String(scope['description'] ?? '')
    assert.match(scopeText, /System One/, file + ' scope description must carry the JEV boundary')
    assert.match(scopeText, /not a reasoner/, file + ' scope description must say not a reasoner')
    assert.match(scopeText, /out-of-scope/, file + ' scope description must name the refused scope')
    const rootText = String(schema.description ?? '')
    assert.match(rootText, /System One, not a reasoner/, file + ' root description must state the boundary')
    assert.match(rootText, /out-of-scope/, file + ' root description must name out-of-scope')
  }
})

test('the payload builder withholds an out-of-scope answer (null answer, abstained:true)', () => {
  const payload = buildLocalDecisionPayload({
    kind: 'test',
    answer: 'yes',
    probabilities: { yes: 0.52, no: 0.48 },
    abstained: false,
    scope: 'out-of-scope',
  })
  assert.equal(payload.scope, 'out-of-scope')
  assert.equal(payload.abstained, true)
  assert.equal(payload.decision, null)
  assert.equal(validateSchema('decision-test.output.json', payload).valid, true, validateSchema('decision-test.output.json', payload).errors)

  // The full-out-of-scope shape (a literal contract row) is accepted by the schema too.
  assert.equal(validateSchema('decision-test.output.json', OUT_OF_SCOPE).valid, true, validateSchema('decision-test.output.json', OUT_OF_SCOPE).errors)

  // In-scope keeps the answer.
  const inScope = buildLocalDecisionPayload({
    kind: 'test',
    answer: 'yes',
    probabilities: { yes: 0.9, no: 0.1 },
    abstained: false,
    scope: 'in-scope',
  })
  assert.equal(inScope.abstained, false)
  assert.equal(inScope.decision, 'yes')
})

test('scopeOf refuses greetings/thanks, arithmetic, dates, multi-hop and generation requests', async () => {
  const module = await import('../src/scope.ts')
  const scopeOf = (module as unknown as { scopeOf?: (text: string, predicate: string) => DecisionScope }).scopeOf
  assert.equal(typeof scopeOf, 'function', 'scope.ts must export scopeOf(text, predicate)')
  if (typeof scopeOf !== 'function') return

  const excluded = [
    ['greeting word', 'Is this word a greeting?'],
    ['thanks phrase', 'Is the phrase "thank you" a greeting?'],
    ['thank-you note', 'Is this message a thank-you note?'],
    ['arithmetic', 'What is 12 * 7?'],
    ['arithmetic verb', 'Calculate 19 + 23.'],
    ['arithmetic equation', 'Is 2+2=4?'],
    ['date', 'What date is three days after 2026-01-01?'],
    ['day of week', 'What day of the week was 2026-11-22?'],
    ['iso date judgment', 'Is 2026-11-22 a Sunday?'],
    ['multi-hop', 'Use multi-hop reasoning to find the second tallest mountain after 1950.'],
    ['step by step', 'Work through this step by step: A is taller than B and B is taller than C.'],
    ['generation', 'Write a haiku about the sea.'],
    ['polite generation', 'Please translate hello into French.'],
    ['summary', 'Summarize this article in one sentence.'],
  ] as const
  for (const [label, prompt] of excluded) {
    assert.equal(scopeOf(prompt, prompt), 'out-of-scope', label + ' must be out of scope')
  }

  const included = [
    ['bounded predicate', 'Is this message polite?'],
    ['bounded sentiment', 'Is the customer satisfied?'],
    ['thanks content, bounded predicate', 'Is this thank you note positive?'],
  ] as const
  for (const [label, prompt] of included) {
    assert.equal(scopeOf(prompt, prompt), 'in-scope', label + ' must stay in scope')
  }

  // FALSE-POSITIVE GUARD: the document contains "thank you", but the PREDICATE is bounded.
  const document = "The customer wrote: 'Thank you for the quick reply. I really appreciate it.'"
  const predicate = 'Is the customer satisfied with the reply?'
  assert.equal(scopeOf(document, predicate), 'in-scope', 'a document merely containing excluded words is not a greeting judgment')
})

test('a greeting judgment produces the out-of-scope withheld payload', async () => {
  const module = await import('../src/scope.ts')
  const scopeOf = (module as unknown as { scopeOf?: (text: string, predicate: string) => DecisionScope }).scopeOf
  assert.equal(typeof scopeOf, 'function')
  if (typeof scopeOf !== 'function') return
  const prompt = 'Is this word a greeting?'
  const scope = scopeOf(prompt, prompt)
  const payload = buildLocalDecisionPayload({
    kind: 'test',
    answer: 'no',
    probabilities: { yes: 0.52, no: 0.48 },
    abstained: false,
    scope,
  })
  assert.equal(scope, 'out-of-scope')
  assert.equal(payload.decision, null)
  assert.equal(payload.abstained, true)
  assert.equal(payload.scope, 'out-of-scope')
  assert.equal(validateSchema('decision-test.output.json', payload).valid, true, validateSchema('decision-test.output.json', payload).errors)
})

test('the three local tool descriptions carry the JEV "System One, not a reasoner" boundary', () => {
  const manifest = JSON.parse(readFileSync(join(PACKAGE_DIR, 'tool-mode.extension.json'), 'utf8')) as {
    tools?: readonly { name?: string; description?: string }[]
  }
  const local = new Set(['decision_choose_local', 'decision_test', 'decision_score'])
  const rows = (manifest.tools ?? []).filter(tool => tool.name !== undefined && local.has(tool.name))
  assert.equal(rows.length, 3)
  for (const row of rows) {
    const text = String(row.description ?? '')
    assert.match(text, /System One/, row.name + ' must state System One')
    assert.match(text, /not a reasoner/, row.name + ' must say not a reasoner')
    assert.match(text, /out-of-scope/, row.name + ' must name out-of-scope')
    assert.match(text, /abstain|withheld|null/i, row.name + ' must say the answer is withheld')
  }
})
