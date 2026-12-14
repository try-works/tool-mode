/**
 * M5f — R27 host shadow decision wrapper (task-136).
 *
 * On an enabled, ungraduated band a decision payload is withheld from the served answer:
 * shadow:true, answer null, abstained:true, reliability:null, probabilities preserved.
 * Disabled/graduated/unknown payloads are byte-identical. No ledger row is written here:
 * no verified outcome exists at call time.
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type, anti-slop/no-runtime-typeof -- SAFETY: this suite builds fabricated decision payloads at the wrapper boundary and asserts the returned record. */

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  bandFromDecision,
  declaresShadow,
  shadowDecisionResult,
  shadowGraduationFor,
} from '../src/shadow-routing.ts'
import { appendShadowRow, type ShadowRow } from '../src/shadow-ledger.ts'

function testPayload() {
  return {
    decision: 'yes',
    probabilities: { yes: 0.8, no: 0.2 },
    probabilityKind: 'model_probability',
    margin: 0.6,
    scope: 'in-scope',
    abstained: false,
    reliability: 'confident',
    abstainMargin: 0.2,
    marginThreshold: 0.15,
    action: { act_probability: 0.9 },
  }
}

function reviewedConfig(): string {
  const dir = mkdtempSync(join(tmpdir(), 'shadow-routing-config-'))
  const path = join(dir, 'shadow-graduation.json')
  writeFileSync(path, JSON.stringify({
    status: 'reviewed',
    graduationThreshold: 0.9,
    graduationThresholdReviewedAt: '2026-11-22T00:00:00.000Z',
  }))
  return path
}

function rows(total: number, correct: number): ShadowRow[] {
  let document = { version: 1 as const, rows: [] as ShadowRow[] }
  for (let index = 0; index < total; index += 1) {
    document = appendShadowRow(document, {
      band: 'judgment:in-scope', prediction: 'yes',
      at: '2026-11-22T00:00:00.000Z',
      verifiedOutcome: index < correct, outcomeKind: 'rule-verified',
    })
  }
  return document.rows
}

describe('R27 shadow schema guard (never add an undeclared field)', () => {
  it('detects a declared optional shadow property', () => {
    assert.equal(declaresShadow({ properties: { shadow: { type: 'boolean' } } }), true)
    assert.equal(declaresShadow({ properties: {} }), false)
    assert.equal(declaresShadow(undefined), false)
    assert.equal(declaresShadow(null), false)
    assert.equal(declaresShadow({}), false)
  })
})

describe('R27 host shadow decision wrapper', () => {
  it('disabled shadow returns the payload unchanged', () => {
    const payload = testPayload()
    const result = shadowDecisionResult(payload, { enabled: false, graduated: false })
    assert.equal(result.value, payload)
    assert.equal(result.evidence, undefined)
  })

  it('graduated shadow returns the payload unchanged', () => {
    const payload = testPayload()
    const result = shadowDecisionResult(payload, { enabled: true, graduated: true })
    assert.equal(result.value, payload)
    assert.equal(result.evidence, undefined)
  })

  it('enabled+ungraduated withholds the answer, keeps probabilities/margin/scope, and marks shadow', () => {
    const result = shadowDecisionResult(testPayload(), { enabled: true, graduated: false })
    const value = result.value as Record<string, unknown>
    assert.equal(value['decision'], null)
    assert.equal(value['abstained'], true)
    assert.equal(value['reliability'], null)
    assert.equal(value['shadow'], true)
    assert.deepEqual(value['probabilities'], { yes: 0.8, no: 0.2 })
    assert.equal(value['margin'], 0.6)
    assert.equal(value['scope'], 'in-scope')
    assert.equal(value['abstainMargin'], 0.2)
    assert.equal(value['marginThreshold'], 0.15)
    assert.deepEqual(result.evidence, { band: 'judgment:in-scope', withheld: true, shadow: true })
  })

  it('withholds choose/score answer fields too, and keeps an out-of-scope band', () => {
    const chosen = shadowDecisionResult({ chosen: 'a', probabilities: { a: 0.7, b: 0.3 }, scope: 'in-scope', abstained: false, reliability: 'confident' }, { enabled: true, graduated: false })
    assert.equal((chosen.value as Record<string, unknown>)['chosen'], null)
    const out = shadowDecisionResult({ decision: null, probabilities: {}, scope: 'out-of-scope', abstained: true, reliability: null }, { enabled: true, graduated: false })
    assert.equal((out.value as Record<string, unknown>)['shadow'], true)
    assert.equal(out.evidence?.band, 'judgment:out-of-scope')
  })

  it('unknown/non-decision payloads are unchanged', () => {
    const stranger = { temperature: 0.2 }
    const result = shadowDecisionResult(stranger, { enabled: true, graduated: false })
    assert.equal(result.value, stranger)
    assert.equal(bandFromDecision({ scope: 'unknown' }), null)
    assert.equal(bandFromDecision({ decision: 'yes', probabilities: {}, scope: 'made-up' }), null)
  })

  it('conservative graduation: unset/unreviewed -> shadow; reviewed but no rows -> shadow; graduated rows -> served', () => {
    const unreviewed = join(mkdtempSync(join(tmpdir(), 'shadow-unreviewed-')), 'missing.json')
    assert.equal(shadowGraduationFor(unreviewed, [], 'judgment:in-scope'), false)
    assert.equal(shadowGraduationFor(reviewedConfig(), [], 'judgment:in-scope'), false, 'no ledger rows cannot graduate')
    assert.equal(shadowGraduationFor(reviewedConfig(), rows(100, 95), 'judgment:in-scope'), true)
    assert.equal(shadowGraduationFor(reviewedConfig(), rows(100, 95), 'judgment:out-of-scope'), false, 'only the sampled band graduates')
    assert.equal(shadowGraduationFor(undefined, [], 'judgment:in-scope'), false)
  })
})
