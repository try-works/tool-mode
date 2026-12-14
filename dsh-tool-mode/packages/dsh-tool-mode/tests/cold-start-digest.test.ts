/**
 * M4b — R26 cold-start structural digest (task-128).
 *
 * Empty authoring store: catalog-by-capability + deterministic routing hint + at most one
 * synthesized Rule. Never an empty "Use X" line, never usage counters, never a starter
 * artifact. The invariant is preferred over the failure list (E48).
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type, anti-slop/no-shape-in-symbol-names, anti-slop/no-runtime-typeof -- SAFETY: this suite fabricates declared schemas and digest inputs at the renderer boundary. "shape" is the plan's R26 domain term. */

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  COLD_START_MAX_CHARS,
  RULE_CLAUSE_MAX_CHARS,
  buildColdStartDigest,
} from '../src/cold-start-digest.ts'

interface Schema {
  readonly type?: string
  readonly required?: readonly string[]
  readonly properties?: Readonly<Record<string, Schema>>
  readonly items?: Schema
  readonly additionalProperties?: Schema | boolean
}

const countsSchema: Schema = {
  type: 'object', required: ['counts', 'total'],
  properties: { counts: { type: 'object', additionalProperties: { type: 'integer' } }, total: { type: 'integer' } },
}

describe('R26 cold-start structural digest', () => {
  it('empty store: catalog line + routing hint + one Rule, no Use line, no counters', () => {
    const text = buildColdStartDigest({
      catalogLine: 'On-device capability: language (lang_detect); vision (describe_image).',
      route: { family: 'language', tool: 'lang_detect' },
      artifact: { outputSchema: countsSchema, knownFailure: 'expected a sum' },
    })
    assert.match(text, /On-device capability:/)
    assert.equal((text.match(/Task shape:/g) ?? []).length, 1)
    assert.match(text, /Task shape: language — try lang_detect first\./)
    assert.match(text, /^Rule: /m)
    assert.doesNotMatch(text, /Known failure:/, 'the invariant is preferred over the failure list')
    assert.match(text, /no usage yet/i)
    assert.doesNotMatch(text, /Use /)
    assert.doesNotMatch(text, /0 uses|0 failures/)
    assert.ok(text.length <= COLD_START_MAX_CHARS)
  })

  it('omits the Rule when no artifact shape matches, and names the known failure instead', () => {
    const text = buildColdStartDigest({
      catalogLine: 'On-device capability: judgment (decision_test).',
      artifact: { outputSchema: undefined, knownFailure: 'timeout on a long document' },
    })
    assert.doesNotMatch(text, /^Rule: /m)
    assert.match(text, /Known failure:/)
    assert.match(text, /no usage yet/i)
  })

  it('bare counts has NO rule (no total), and at most one Rule is rendered', () => {
    const text = buildColdStartDigest({
      catalogLine: 'On-device capability: language (lang_detect).',
      artifact: { outputSchema: { type: 'object', required: ['counts'], properties: { counts: { type: 'object', additionalProperties: { type: 'integer' } } } } },
    })
    assert.doesNotMatch(text, /^Rule: /m)
    const rendered = buildColdStartDigest({
      catalogLine: 'On-device capability: language (lang_detect).',
      route: { family: 'language', tool: 'lang_detect' },
      artifact: { outputSchema: countsSchema },
    })
    assert.equal((rendered.match(/^Rule: /gm) ?? []).length, 1)
    const line = rendered.split('\n').find(candidate => candidate.startsWith('Rule: ')) ?? ''
    assert.ok(line.length <= RULE_CLAUSE_MAX_CHARS + 'Rule: '.length)
  })

  it('no starter artifacts and no directive when the structural layer has nothing to say', () => {
    const text = buildColdStartDigest({ catalogLine: '', artifact: undefined })
    assert.equal(text, '')
  })
})
