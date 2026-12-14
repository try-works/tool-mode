/**
 * R24: the pure verified-preference ranking core.
 *
 * Verified accuracy is correct/samples over VERIFIED outcomes only, with a caller-supplied
 * minimum sample floor (never an invented default). Caller-reported outcomes are labelled
 * evidence and never enter the rate or the denominator. Rows below the floor or with zero
 * verified samples fall back to structural order (perItem > aggregate > name) and carry no
 * score. Output is deterministic and bounded.
 *
 * @module tests/preference-ranking
 */

import assert from 'node:assert/strict'
import test from 'node:test'

import {
  compareVerifiedOutcomes,
  rankToolsByPreference,
  type PreferenceCandidate,
  type PreferenceRankingOptions,
} from '../src/preference-ranking.ts'

const candidate = (overrides: Partial<PreferenceCandidate> = {}): PreferenceCandidate => ({
  name: 'tool',
  capability: 'judgment',
  perItem: false,
  aggregate: false,
  ...overrides,
})

const options = (overrides: Partial<PreferenceRankingOptions> = {}): PreferenceRankingOptions => ({
  minimumSamples: 5,
  ...overrides,
})

test('ranks by verified accuracy, never by raw use count', () => {
  const ranked = rankToolsByPreference([
    candidate({ name: 'ten-use', verified: { samples: 10, correct: 9 } }),
    candidate({ name: 'hundred-use', verified: { samples: 0, correct: 0 } }),
    candidate({ name: 'twenty-use', verified: { samples: 20, correct: 16 } }),
  ], options())
  assert.deepEqual(ranked.map(row => row.name), ['ten-use', 'twenty-use', 'hundred-use'])
  assert.equal(ranked[0]?.basis, 'verified')
  assert.ok(Math.abs((ranked[0]?.verifiedRate ?? 0) - 0.9) < 1e-9)
  assert.equal(ranked[2]?.basis, 'structural', 'a zero-verified row is not scored, it falls back')
  assert.equal(ranked[2]?.verifiedRate, null)
})

test('caller-reported outcomes are labelled and never change the verified ordering or denominator', () => {
  const ranked = rankToolsByPreference([
    candidate({ name: 'a', verified: { samples: 10, correct: 9 }, callerReported: { samples: 100, correct: 0 } }),
    candidate({ name: 'b', verified: { samples: 10, correct: 8 }, callerReported: { samples: 100, correct: 100 } }),
    candidate({ name: 'c', verified: { samples: 0, correct: 0 }, callerReported: { samples: 1000, correct: 1000 } }),
  ], options())
  assert.deepEqual(ranked.map(row => row.name), ['a', 'b', 'c'])
  assert.ok(Math.abs((ranked[0]?.verifiedRate ?? 0) - 0.9) < 1e-9, 'caller-reported mass must not enter the denominator')
  assert.equal(ranked[0]?.verifiedSamples, 10)
  assert.equal(ranked[0]?.callerReported.labelled, true)
  assert.equal(ranked[2]?.basis, 'structural')
  assert.equal(ranked[2]?.verifiedRate, null, 'caller-reported successes alone never graduate a row')
})

test('verified rows below the minimum sample floor fall back to structural order with no score', () => {
  const below = rankToolsByPreference([
    candidate({ name: 'x', perItem: true, verified: { samples: 4, correct: 4 } }),
    candidate({ name: 'y', perItem: true, verified: { samples: 0, correct: 0 } }),
    candidate({ name: 'z', aggregate: true, verified: { samples: 3, correct: 3 } }),
  ], options({ minimumSamples: 5 }))
  assert.deepEqual(below.map(row => row.name), ['x', 'y', 'z'], 'structural: perItem > aggregate, then name')
  for (const row of below) {
    assert.equal(row.basis, 'structural')
    assert.equal(row.verifiedRate, null)
  }

  const atFloor = rankToolsByPreference([
    candidate({ name: 'x', perItem: true, verified: { samples: 4, correct: 4 } }),
    candidate({ name: 'y', verified: { samples: 0, correct: 0 } }),
    candidate({ name: 'z', aggregate: true, verified: { samples: 3, correct: 3 } }),
  ], options({ minimumSamples: 3 }))
  assert.deepEqual(atFloor.map(row => row.name), ['x', 'z', 'y'])
  assert.equal(atFloor[0]?.basis, 'verified')
  assert.equal(atFloor[2]?.basis, 'structural')
})

test('deterministic tie-break: perItem > aggregate, then name', () => {
  const candidates = [
    candidate({ name: 'c' }),
    candidate({ name: 'b', perItem: true }),
    candidate({ name: 'a', aggregate: true }),
  ]
  const first = rankToolsByPreference(candidates, options())
  const second = rankToolsByPreference(candidates, options())
  assert.deepEqual(first.map(row => row.name), ['b', 'a', 'c'])
  assert.deepEqual(second.map(row => row.name), first.map(row => row.name), 'the result is deterministic')
  assert.deepEqual(candidates.map(row => row.name), ['c', 'b', 'a'], 'the input array is not reordered')
})

test('zero verified samples use the structural fallback and never invent a score', () => {
  const ranked = rankToolsByPreference([
    candidate({ name: 'plain', aggregate: true }),
    candidate({ name: 'per-item', perItem: true }),
    candidate({ name: 'zero', verified: { samples: 0, correct: 0 }, capability: 'planning' }),
  ], options())
  assert.deepEqual(ranked.map(row => row.name), ['per-item', 'plain', 'zero'])
  for (const row of ranked) {
    assert.equal(row.basis, 'structural')
    assert.equal(row.verifiedRate, null)
    assert.ok(!('score' in row), 'structural rows carry no score field')
  }
})

test('the output is bounded deterministically', () => {
  const many = Array.from({ length: 150 }, (_, index) => candidate({ name: 'tool-' + String(index).padStart(3, '0') }))
  const limited = rankToolsByPreference(many, options({ limit: 7 }))
  assert.equal(limited.length, 7)
  assert.deepEqual(limited.map(row => row.name), many.slice(0, 7).map(row => row.name))
  const capped = rankToolsByPreference(many, options())
  assert.equal(capped.length, 100, 'the default output is capped at 100 rows')
})

test('invalid options throw; the sample floor has no invented default', () => {
  const candidates = [candidate({ name: 'a' })]
  // SAFETY: deliberately constructing the missing-floor case to assert the API throws.
  const missing = {} as PreferenceRankingOptions
  assert.throws(() => rankToolsByPreference(candidates, missing), /minimumSamples|sample floor/)
  for (const bad of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY]) {
    assert.throws(() => rankToolsByPreference(candidates, { minimumSamples: bad }), /minimumSamples/)
  }
  for (const bad of [0, -2, 1.5, 101, Number.NaN]) {
    assert.throws(() => rankToolsByPreference(candidates, options({ limit: bad })), /limit/)
  }
})

test('invalid candidate evidence throws instead of being scored', () => {
  for (const bad of [
    candidate({ name: 'a', verified: { samples: 5, correct: 6 } }),
    candidate({ name: 'b', verified: { samples: -1, correct: 0 } }),
    candidate({ name: 'c', callerReported: { samples: 2, correct: 3 } }),
    candidate({ name: 'd', verified: { samples: 1.5, correct: 1 } }),
  ]) {
    assert.throws(() => rankToolsByPreference([bad], options()), /verified|callerReported|samples|correct/i)
  }
})

test('R24: compareVerifiedOutcomes orders by rate and treats zero samples as last', () => {
  assert.ok(compareVerifiedOutcomes({ samples: 10, correct: 9 }, { samples: 10, correct: 5 }) < 0)
  assert.equal(compareVerifiedOutcomes({ samples: 10, correct: 5 }, { samples: 10, correct: 5 }), 0)
  assert.ok(compareVerifiedOutcomes({ samples: 0, correct: 0 }, { samples: 2, correct: 1 }) > 0)
  assert.equal(compareVerifiedOutcomes({ samples: 0, correct: 0 }, { samples: 0, correct: 0 }), 0)
})

/**
 * R24 wiring: the digest's ranking uses the recorded per-scope verification counts. These
 * tests use the digest candidate type, not the pure core's PreferenceCandidate.
 */
import { rankAdoptionCandidates, type AdoptionDigestCandidate } from '../src/adoption-digest-ranking.ts'

const digestCandidate = (overrides: Partial<AdoptionDigestCandidate> & { readonly name: string }): AdoptionDigestCandidate => ({
  callableName: 'workflow_' + overrides.name,
  description: 'Does ' + overrides.name + '.',
  scope: 'workspace',
  uses: 0,
  failures: 0,
  ...overrides,
})

test('R24: verified rate first, then R14 evidence — every eligible artifact stays listed', () => {
  const ranked = rankAdoptionCandidates([
    digestCandidate({ name: 'popular', uses: 100, failures: 0 }),
    digestCandidate({ name: 'checked', uses: 10, verifiedCorrect: 9, overridden: 1 }),
  ])
  assert.deepEqual(ranked.map(row => row.name), ['checked', 'popular'])
  assert.equal(ranked.length, 2, 'ordering only: every eligible artifact stays listed')
})

test('R24: recency breaks equal verified rates and a worse rate cannot win on raw uses', () => {
  const recency = rankAdoptionCandidates([
    digestCandidate({ name: 'older', uses: 50, verifiedCorrect: 9, overridden: 1, lastVerifiedAt: '2026-11-01T00:00:00.000Z' }),
    digestCandidate({ name: 'newer', uses: 5, verifiedCorrect: 9, overridden: 1, lastVerifiedAt: '2026-11-22T00:00:00.000Z' }),
  ])
  assert.deepEqual(recency.map(row => row.name), ['newer', 'older'])
  const rate = rankAdoptionCandidates([
    digestCandidate({ name: 'worse-rate', uses: 100, verifiedCorrect: 5, overridden: 5 }),
    digestCandidate({ name: 'better-rate', uses: 2, verifiedCorrect: 2, overridden: 0 }),
  ])
  assert.deepEqual(rate.map(row => row.name), ['better-rate', 'worse-rate'])
})

test('R24: zero-verification rows keep R14 order', () => {
  const ranked = rankAdoptionCandidates([
    digestCandidate({ name: 'unused' }),
    digestCandidate({ name: 'used', uses: 3 }),
    digestCandidate({ name: 'verified', uses: 1, verifiedCorrect: 2, overridden: 0 }),
  ])
  assert.deepEqual(ranked.map(row => row.name), ['verified', 'used', 'unused'])
})
