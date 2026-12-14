/**
 * M4a — R23 digest replace mode (task-127).
 *
 * replace mode emits exactly ONE "Task shape:" directive and NO "Use ..." line; off or an
 * abstained router keeps the existing R14 directive.
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type, anti-slop/no-shape-in-symbol-names -- SAFETY: this suite builds fabricated digest rows and asserts the rendered text only. */

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import { buildDirectiveDigest, type VerifiabilityCandidate } from '../src/library-digest.ts'

const rows: VerifiabilityCandidate[] = [{
  name: 'lang_counts',
  callableName: 'workflow_lang_counts',
  description: 'Count words per language',
  uses: 10,
  sessions: 2,
}]

describe('R23 digest replace mode', () => {
  it('replace mode emits exactly one Task shape directive and no Use line', () => {
    const text = buildDirectiveDigest(rows, {
      taskShape: { family: 'language', tool: 'lang_detect' },
    })
    assert.equal(text, 'Task shape: language — try lang_detect first.')
    assert.equal(text.split('\n').length, 1, 'exactly one directive line')
    assert.equal(text.includes('Use '), false)
    assert.equal((text.match(/Task shape:/g) ?? []).length, 1)
  })

  it('off/abstained (no task shape) keeps the existing Use directive', () => {
    const text = buildDirectiveDigest(rows)
    assert.ok(text.startsWith('Use workflow_lang_counts'))
    assert.equal(text.includes('Task shape:'), false)
  })

  it('a disabled digest stays empty even with a task shape', () => {
    assert.equal(buildDirectiveDigest(rows, { enabled: false, taskShape: { family: 'vision', tool: 'describe_image' } }), '')
  })
})
