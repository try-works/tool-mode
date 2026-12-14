/**
 * R18: the three EXTENSION-LOCAL decision contracts are v2 — no confidence field.
 *
 * DEC-04: "Disabling a confidence field is better than mislabeling it." Laya's mass is
 * near-uniform even when correct (0.5277 correct vs 0.52 wrong in the runlog), so the local
 * contracts drop `confidence`/`calibrated`/`answer_confidence` and instead require
 * `probabilities`, `probabilityKind:'model_probability'`, `margin` (top-two gap), `scope`
 * ('in-scope' until R20's detector) and `abstained`.
 *
 * This suite is the JSON/registry boundary: it reads the shipped schema files and validates
 * payloads with Ajv, so the assertions are about what the contract actually accepts.
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type, anti-slop/no-runtime-typeof -- SAFETY: the suite reads shipped JSON Schema files and dynamic-imports the pure module under test; untrusted JSON is parsed then narrowed to the fields asserted. */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

import { Ajv2020 } from 'ajv/dist/2020.js'

const PACKAGE_DIR = join(process.cwd(), 'packages', 'extension-laya')
const SCHEMA_DIR = join(PACKAGE_DIR, 'schema')

type Kind = 'test' | 'choose' | 'score'

interface ContractCase {
  readonly kind: Kind
  readonly file: string
  readonly answerField: 'decision' | 'chosen' | 'score'
  readonly literal: Record<string, unknown>
}

const CASES: readonly ContractCase[] = [
  {
    kind: 'test',
    file: 'decision-test.output.json',
    answerField: 'decision',
    literal: {
      decision: 'yes',
      probabilities: { yes: 0.7, no: 0.3 },
      probabilityKind: 'model_probability',
      margin: 0.4,
      marginThreshold: null,
      reliability: null,
      abstainMargin: null,
      scope: 'in-scope',
      abstained: false,
    },
  },
  {
    kind: 'choose',
    file: 'decision-choose.output.json',
    answerField: 'chosen',
    literal: {
      chosen: 'green',
      probabilities: { red: 0.1, green: 0.8, blue: 0.1 },
      probabilityKind: 'model_probability',
      margin: 0.7,
      marginThreshold: null,
      reliability: null,
      abstainMargin: null,
      scope: 'in-scope',
      abstained: false,
    },
  },
  {
    kind: 'score',
    file: 'decision-score.output.json',
    answerField: 'score',
    literal: {
      score: 'medium',
      probabilities: { '0': 0.2, '1': 0.5, '2': 0.3 },
      probabilityKind: 'model_probability',
      margin: 0.2,
      marginThreshold: null,
      reliability: null,
      abstainMargin: null,
      scope: 'in-scope',
      abstained: false,
    },
  },
]

const FORBIDDEN_FIELDS = ['confidence', 'calibrated', 'answer_confidence'] as const

function schemaFor(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(SCHEMA_DIR, file), 'utf8')) as Record<string, unknown>
}

function validator(schema: Record<string, unknown>) {
  const ajv = new Ajv2020({ strict: false })
  return ajv.compile(schema)
}

test('the three local 2.1.0 schemas require margin/scope/probabilityKind and no confidence', () => {
  for (const contractCase of CASES) {
    const schema = schemaFor(contractCase.file)
    const required = schema['required']
    const properties = schema['properties'] as Record<string, unknown> | undefined
    assert.ok(Array.isArray(required), contractCase.file + ' must declare required fields')
    assert.ok(properties !== undefined, contractCase.file + ' must declare properties')
    for (const field of [contractCase.answerField, 'probabilities', 'probabilityKind', 'margin', 'scope', 'abstained']) {
      assert.ok((required as readonly string[]).includes(field), contractCase.file + ' must require ' + field)
      assert.ok(Object.hasOwn(properties, field), contractCase.file + ' must declare ' + field)
    }
    for (const forbidden of FORBIDDEN_FIELDS) {
      assert.equal(Object.hasOwn(properties, forbidden), false, contractCase.file + ' must not declare ' + forbidden)
      assert.equal((required as readonly string[]).includes(forbidden), false, contractCase.file + ' must not require ' + forbidden)
    }
    const probabilityKind = properties['probabilityKind'] as Record<string, unknown>
    assert.equal(probabilityKind['const'], 'model_probability', contractCase.file + ' must pin probabilityKind')
    const scope = properties['scope'] as Record<string, unknown>
    const scopeValue = scope['const'] ?? (Array.isArray(scope['enum']) ? (scope['enum'] as readonly unknown[])[0] : undefined)
    assert.equal(scopeValue, 'in-scope', contractCase.file + ' must scope to in-scope for now')

    const validate = validator(schema)
    assert.equal(validate(contractCase.literal), true, contractCase.file + ': ' + String(ajvErrors(validate)))
    // The old shape is REJECTED by the new schema (additionalProperties:false + no confidence field).
    assert.equal(validate({ ...contractCase.literal, confidence: 0.8 }), false, contractCase.file + ' must reject confidence')
  }
})

/** Ajv's error text without importing an untyped helper. */
function ajvErrors(validate: { errors?: unknown }): string {
  return JSON.stringify(validate.errors ?? [])
}

test('the local payload builders emit the v2 envelope (no confidence, margin/probabilityKind/scope)', async () => {
  const module = await import('../src/pure.ts')
  const builder = (module as unknown as {
    buildLocalDecisionPayload?: (input: {
      readonly kind: Kind
      readonly answer: string | null
      readonly probabilities: Record<string, number>
      readonly abstained: boolean
    }) => Record<string, unknown>
  }).buildLocalDecisionPayload
  assert.equal(typeof builder, 'function', 'pure.ts must export buildLocalDecisionPayload')
  if (typeof builder !== 'function') return

  const cases: ReadonlyArray<{
    readonly contractCase: ContractCase
    readonly answer: string | null
    readonly probabilities: Record<string, number>
    readonly margin: number
  }> = [
    {
      contractCase: CASES[0]!,
      answer: 'yes',
      probabilities: { yes: 0.5277, no: 0.4723 },
      margin: 0.0554,
    },
    {
      contractCase: CASES[1]!,
      answer: 'green',
      probabilities: { red: 0.1, green: 0.8, blue: 0.1 },
      margin: 0.7,
    },
    {
      contractCase: CASES[2]!,
      answer: 'medium',
      probabilities: { '0': 0.2, '1': 0.5, '2': 0.3 },
      margin: 0.2,
    },
  ]

  for (const item of cases) {
    const payload = builder({
      kind: item.contractCase.kind,
      answer: item.answer,
      probabilities: item.probabilities,
      abstained: false,
    })
    for (const forbidden of FORBIDDEN_FIELDS) {
      assert.equal(Object.hasOwn(payload, forbidden), false, item.contractCase.kind + ' payload must not carry ' + forbidden)
    }
    assert.equal(payload['probabilityKind'], 'model_probability')
    assert.equal(payload['scope'], 'in-scope')
    assert.equal(payload['abstained'], false)
    assert.equal(typeof payload['margin'], 'number')
    assert.ok(Math.abs(Number(payload['margin']) - item.margin) < 1e-9, item.contractCase.kind + ' margin must be the top-two gap')
    assert.deepEqual(payload['probabilities'], item.probabilities)
    assert.deepEqual(payload[item.contractCase.answerField], item.answer)

    const validate = validator(schemaFor(item.contractCase.file))
    assert.equal(validate(payload), true, item.contractCase.kind + ': ' + ajvErrors(validate))

    // An abstained payload keeps every required field and a null answer.
    const abstained = builder({
      kind: item.contractCase.kind,
      answer: null,
      probabilities: item.probabilities,
      abstained: true,
    })
    assert.equal(abstained['abstained'], true)
    assert.equal(abstained[item.contractCase.answerField], null)
    assert.equal(validate(abstained), true, item.contractCase.kind + ' abstained: ' + ajvErrors(validate))
  }
})
