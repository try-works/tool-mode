/**
 * M5c — R24 digest wiring (task-131): caller-verified label + cheapest route.
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type -- SAFETY: this suite builds fabricated digest candidates and asserts rendered text only. */

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import {
  buildDirectiveDigest,
  cheapestVerificationRoute,
  type VerifiabilityCandidate,
} from '../src/library-digest.ts'

const base = (overrides: Partial<VerifiabilityCandidate> & { readonly name: string }): VerifiabilityCandidate => ({
  callableName: 'workflow_' + overrides.name,
  description: 'Does ' + overrides.name + '.',
  scope: 'workspace',
  uses: 5,
  failures: 0,
  ...overrides,
})

describe('R24 digest wiring', () => {
  it('labels the recorded evidence caller-verified, never machine truth', () => {
    const text = buildDirectiveDigest([base({ name: 'checked', verifiedCorrect: 9, overridden: 1 })])
    assert.match(text, /caller-verified/i)
    assert.match(text, /9 of 10/i)
    assert.doesNotMatch(text, /independently verified/i)
  })

  it('surfaces the cheapest route for the top artifact regardless of which artifact ranks first', () => {
    const perItem = base({ name: 'per', perItem: true, nestedTools: ['lang_detect'] })
    assert.match(cheapestVerificationRoute(perItem), /perItem: true/)
    const aggregate = base({ name: 'agg', verifiability: 'aggregate', nestedTools: ['lang_detect'] })
    assert.match(cheapestVerificationRoute(aggregate), /lang_detect/)
    for (const rows of [[perItem], [aggregate], [base({ name: 'plain' }), perItem]]) {
      const text = buildDirectiveDigest(rows)
      assert.match(text, /^Cheapest verification: /m)
    }
  })
})
