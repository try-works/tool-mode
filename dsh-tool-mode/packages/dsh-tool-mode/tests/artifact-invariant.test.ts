/**
 * M4b — R26 closed synthesized-rule registry (task-128).
 *
 * One truth-table row per named shape. JSON Schema is never used to infer an arithmetic
 * invariant: the registry is code, the shape selects the rule, and an unrecognized shape
 * gets only the generic schema_valid rule (or no rule when no output schema is declared).
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type, anti-slop/no-shape-in-symbol-names, anti-slop/no-runtime-typeof -- SAFETY: this suite fabricates JSON Schema shapes and outputs at the registry boundary; each value is narrowed by the registry predicate under test. "shape" is the plan's R26 domain term. */

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  INVARIANT_REGISTRY_VERSION,
  INVARIANT_SHAPES,
  resolveInvariant,
} from '../src/artifact-invariant.ts'

interface Schema {
  readonly type?: string
  readonly required?: readonly string[]
  readonly properties?: Readonly<Record<string, Schema>>
  readonly items?: Schema
  readonly additionalProperties?: Schema | boolean
  readonly enum?: readonly unknown[]
  readonly minimum?: number
  readonly maximum?: number
  readonly uniqueItems?: boolean
  readonly uniqueLabels?: boolean
}

const validateNever = (): boolean => false

describe('R26 synthesized-rule registry', () => {
  it('is a closed, versioned registry of exactly five named shapes', () => {
    assert.equal(INVARIANT_REGISTRY_VERSION, 1)
    assert.deepEqual([...INVARIANT_SHAPES], ['counts_total', 'rows_per_input', 'schema_valid', 'labels_in_enum', 'probability_sum_one'])
  })

  it('counts_total: exact sum equality, and a bare counts object gets NO rule', () => {
    const schema: Schema = {
      type: 'object', required: ['counts', 'total'],
      properties: { counts: { type: 'object', additionalProperties: { type: 'integer' } }, total: { type: 'integer' } },
    }
    const rule = resolveInvariant({ outputSchema: schema })
    assert.equal(rule?.id, 'counts_total')
    assert.equal(rule?.check({ input: {}, output: { counts: { pl: 1, fi: 1 }, total: 2 }, validate: validateNever }), true)
    assert.equal(rule?.check({ input: {}, output: { counts: { pl: 1, fi: 1 }, total: 3 }, validate: validateNever }), false)
    const bare = resolveInvariant({ outputSchema: { type: 'object', required: ['counts'], properties: { counts: { type: 'object', additionalProperties: { type: 'integer' } } } } })
    assert.equal(bare, undefined, 'a bare counts object without a paired total gets NO rule')
  })

  it('rows_per_input: one row per first array input, every row a non-null object', () => {
    const schema: Schema = { type: 'object', required: ['rows'], properties: { rows: { type: 'array', items: { type: 'object' } } } }
    const inputSchema: Schema = { type: 'object', properties: { texts: { type: 'array' }, limit: { type: 'integer' } } }
    const rule = resolveInvariant({ outputSchema: schema, inputSchema, perItem: true })
    assert.equal(rule?.id, 'rows_per_input')
    assert.equal(rule?.check({ input: { texts: ['a', 'b'] }, output: { rows: [{ x: 1 }, { y: 2 }] }, validate: validateNever }), true)
    assert.equal(rule?.check({ input: { texts: ['a', 'b'] }, output: { rows: [{ x: 1 }] }, validate: validateNever }), false)
    assert.equal(rule?.check({ input: { texts: ['a'] }, output: { rows: [null] }, validate: validateNever }), false)
  })

  it('schema_valid: uses the injected host validator and only matches a declared output schema', () => {
    assert.equal(resolveInvariant({ outputSchema: undefined }), undefined)
    const rule = resolveInvariant({ outputSchema: { type: 'object' } })
    assert.equal(rule?.id, 'schema_valid')
    const validate = (_schema: unknown, value: unknown): boolean => value === 'ok'
    assert.equal(rule?.check({ input: {}, output: 'ok', validate }), true)
    assert.equal(rule?.check({ input: {}, output: 'bad', validate }), false)
  })

  it('labels_in_enum: enum membership and distinctness when declared', () => {
    const schema: Schema = {
      type: 'object', required: ['label'], properties: { label: { type: 'string', enum: ['yes', 'no'] } },
    }
    const rule = resolveInvariant({ outputSchema: schema })
    assert.equal(rule?.id, 'labels_in_enum')
    assert.equal(rule?.check({ input: {}, output: { label: 'yes' }, validate: validateNever }), true)
    assert.equal(rule?.check({ input: {}, output: { label: 'maybe' }, validate: validateNever }), false)
    const rowsSchema: Schema = {
      type: 'object', required: ['rows'],
      properties: { rows: { type: 'array', uniqueItems: true, items: { type: 'object', properties: { label: { type: 'string', enum: ['a', 'b'] } } } } },
    }
    const rowsRule = resolveInvariant({ outputSchema: rowsSchema })
    assert.equal(rowsRule?.id, 'labels_in_enum')
    assert.equal(rowsRule?.check({ input: {}, output: { rows: [{ label: 'a' }, { label: 'a' }] }, validate: validateNever }), false)
  })

  it('probability_sum_one: 0..1 bounds and a sum of 1 within 1e-6', () => {
    const schema: Schema = {
      type: 'object', required: ['probabilities'],
      properties: { probabilities: { type: 'array', items: { type: 'number', minimum: 0, maximum: 1 } } },
    }
    const rule = resolveInvariant({ outputSchema: schema })
    assert.equal(rule?.id, 'probability_sum_one')
    assert.equal(rule?.check({ input: {}, output: { probabilities: [0.2, 0.8] }, validate: validateNever }), true)
    assert.equal(rule?.check({ input: {}, output: { probabilities: [0.2, 0.7] }, validate: validateNever }), false)
    assert.equal(rule?.check({ input: {}, output: { probabilities: [1.2, -0.2] }, validate: validateNever }), false)
  })

  it('omits the rule when no schema is declared and never invents an arithmetic rule', () => {
    assert.equal(resolveInvariant({}), undefined)
    const unknown = resolveInvariant({ outputSchema: { type: 'object', properties: { foo: { type: 'string' } } } })
    assert.equal(unknown?.id, 'schema_valid')
  })
})
