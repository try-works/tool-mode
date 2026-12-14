/**
 * R27/M5e: the additive optional `shadow` marker on the local decision contracts.
 *
 * shadow is OPTIONAL (absent means a normal answer), the pure builder emits it only when the
 * caller explicitly requests true, and the margin gate/withholding path preserves it. The
 * local contracts are 2.1.0 (batch 1.1.0) and the extension release identity is 2.1.0.
 *
 * @module tests/decision-shadow-contract
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-unsafe-dictionary-type, anti-slop/no-chained-type-assertions -- SAFETY: the suite reads the shipped JSON schemas/manifest and narrows parsed JSON to the asserted contract fields. */

import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import test from 'node:test'

import { Ajv2020 } from 'ajv/dist/2020.js'

import { applyMarginGate, buildLocalDecisionPayload, type LocalDecisionPayloadInput } from '../src/pure.ts'

const ROOT = join(import.meta.dirname, '..')
const SCHEMA_DIR = join(ROOT, 'schema')

interface ContractTool {
  readonly name?: string
  readonly contractId?: string
  readonly contractVersion?: string
}

function schemaFor(file: string): Record<string, unknown> {
  return JSON.parse(readFileSync(join(SCHEMA_DIR, file), 'utf8')) as Record<string, unknown>
}

test('the local schemas admit an OPTIONAL shadow:true/absent marker and still reject unknown fields', () => {
  const ajv = new Ajv2020({ strict: false })
  const cases: { readonly file: string; readonly payload: LocalDecisionPayloadInput }[] = [
    {
      file: 'decision-test.output.json',
      payload: { kind: 'test' as const, answer: 'yes' as const, probabilities: { yes: 0.8, no: 0.2 }, abstained: false },
    },
    {
      file: 'decision-choose.output.json',
      payload: { kind: 'choose' as const, answer: 'apple' as const, probabilities: { apple: 0.8, steak: 0.2 }, abstained: false },
    },
    {
      file: 'decision-score.output.json',
      payload: { kind: 'score' as const, answer: 'low' as const, probabilities: { '0': 0.8, '1': 0.2 }, abstained: false },
    },
  ]
  for (const { file, payload } of cases) {
    const schema = schemaFor(file)
    const shadow = (schema['properties'] as Record<string, Record<string, unknown>> | undefined)?.['shadow']
    assert.ok(shadow !== undefined, file + ' must declare the optional shadow field')
    assert.equal(shadow['type'], 'boolean')
    assert.ok(!(schema['required'] as readonly string[]).includes('shadow'), 'shadow must not be required')
    const validate = ajv.compile(schema)
    const plain = buildLocalDecisionPayload(payload)
    assert.equal(validate(plain), true, file + ': absent shadow is normal')
    assert.equal(validate({ ...plain, shadow: true }), true, file + ': shadow:true is accepted')
    assert.equal(validate({ ...plain, shadow: 'yes' }), false, file + ': shadow must be a boolean')
    assert.equal(validate({ ...plain, madeUp: true }), false, file + ': unknown fields remain rejected')
  }
})

test('the builder emits shadow only when explicitly requested true and the gate preserves it', () => {
  const plain = buildLocalDecisionPayload({ kind: 'test', answer: 'yes', probabilities: { yes: 0.8, no: 0.2 }, abstained: false })
  assert.ok(!('shadow' in plain), 'shadow is absent by default')

  const shadowed = buildLocalDecisionPayload({ kind: 'test', answer: 'yes', probabilities: { yes: 0.8, no: 0.2 }, abstained: false, shadow: true })
  assert.equal(shadowed.shadow, true)

  const falseShadow = buildLocalDecisionPayload({ kind: 'test', answer: 'yes', probabilities: { yes: 0.8, no: 0.2 }, abstained: false, shadow: false })
  assert.ok(!('shadow' in falseShadow), 'shadow is emitted only when true')

  const gated = applyMarginGate(
    buildLocalDecisionPayload({ kind: 'test', answer: 'yes', probabilities: { yes: 0.52, no: 0.48 }, abstained: false, shadow: true }),
    0.10,
  )
  assert.equal(gated.abstained, true)
  assert.equal(gated.decision, null)
  assert.equal(gated.shadow, true, 'withholding the answer preserves the shadow marker')

  const withheld = buildLocalDecisionPayload({ kind: 'test', answer: 'yes', probabilities: { yes: 0.8, no: 0.2 }, abstained: false, scope: 'out-of-scope', shadow: true })
  assert.equal(withheld.abstained, true)
  assert.equal(withheld.shadow, true)
})

test('the local contracts are 2.1.0 (batch 1.1.0) and the release identity is 2.2.0', () => {
  const pkg = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as { version?: string }
  const manifest = JSON.parse(readFileSync(join(ROOT, 'tool-mode.extension.json'), 'utf8')) as {
    version?: string
    tools?: readonly ContractTool[]
    implementations?: readonly ContractTool[]
  }
  assert.equal(pkg.version, '2.2.0')
  assert.equal(manifest.version, '2.2.0')

  const byName = new Map((manifest.tools ?? []).map(tool => [tool.name, tool]))
  for (const name of ['decision_choose_local', 'decision_test', 'decision_score']) {
    const tool = byName.get(name)
    assert.ok(tool !== undefined, name + ' must be declared')
    assert.equal(tool.contractVersion, '2.1.0', name + ' is a local 2.1.0 contract')
    const implementation = (manifest.implementations ?? []).find(row => row.contractId === tool.contractId)
    assert.ok(implementation !== undefined, name + ' must have an implementation')
    assert.equal(implementation.contractVersion, '2.1.0', name + ' implementation must match')
  }
  const batch = byName.get('decision_batch')
  assert.ok(batch !== undefined)
  assert.equal(batch.contractVersion, '1.1.0', 'the shadow-additive batch contract is 1.1.0')
  const batchImplementation = (manifest.implementations ?? []).find(row => row.contractId === batch.contractId)
  assert.ok(batchImplementation !== undefined)
  assert.equal(batchImplementation.contractVersion, '1.1.0')

  for (const unchanged of ['decision_choose', 'decision_test_typed', 'decision_score_typed']) {
    assert.equal(byName.get(unchanged)?.contractVersion, '1.0.0', unchanged + ' stays 1.0.0')
  }

  // The batch row schema also admits the additive marker (optional).
  const batchSchema = schemaFor('decision-batch.output.json')
  const rowProperties = ((batchSchema['properties'] as Record<string, Record<string, unknown>>)['rows'] as { items?: { properties?: Record<string, unknown> } }).items?.properties ?? {}
  assert.equal((rowProperties['shadow'] as Record<string, unknown> | undefined)?.['type'], 'boolean')
})
