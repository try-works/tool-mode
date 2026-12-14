/**
 * M5c — R24 verification recording (task-131).
 *
 * Artifact-usage document v2 keyed per (name, digest, scopeKey), v1 upgrades with zeros,
 * recording requires a caller identity and scope, and a mark in scope A never changes
 * scope B's rate.
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type, anti-slop/no-runtime-typeof -- SAFETY: this suite writes and reads the persisted usage JSON at its boundary; the store validates every row. */

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createArtifactUsageStore } from '../src/artifact-usage.ts'

function tempFile(): string {
  return join(mkdtempSync(join(tmpdir(), 'artifact-usage-v2-')), 'artifact-usage.json')
}

describe('R24 verification recording', () => {
  it('upgrades a version-1 document with zero verification fields and persists version 2', () => {
    const file = tempFile()
    writeFileSync(file, JSON.stringify({
      version: 1,
      rows: [{
        name: 'lang_counts', digest: 'sha-1', uses: 7, failures: 0, sessions: ['s1'],
        sessionTotal: 1, lastAt: '2026-11-22T00:00:00.000Z', failureClasses: [], receiptIds: ['r1'],
      }],
    }))
    const store = createArtifactUsageStore(file)
    const row = store.rows()[0]
    assert.equal(row?.verifiedCorrect, 0)
    assert.equal(row?.overridden, 0)
    store.recordVerification({
      name: 'lang_counts', digest: 'sha-1', outcome: 'correct',
      verifiedBy: 'solver-session-1', scopeKey: 'workspace:w1',
    })
    const document = JSON.parse(readFileSync(file, 'utf8')) as { version: number }
    assert.equal(document.version, 2)
    const evidence = store.verification('lang_counts', 'sha-1', 'workspace:w1')
    assert.equal(evidence.verifiedCorrect, 1)
    assert.equal(evidence.overridden, 0)
    assert.equal(evidence.verifiedBy, 'solver-session-1')
    assert.equal(evidence.verificationScope, 'workspace:w1')
  })

  it('is per-(name,digest,scopeKey): a mark in scope A does not change scope B', () => {
    const file = tempFile()
    const store = createArtifactUsageStore(file)
    store.recordVerification({ name: 'flow', digest: 'd', outcome: 'correct', verifiedBy: 'a', scopeKey: 'scope-a' })
    store.recordVerification({ name: 'flow', digest: 'd', outcome: 'overridden', verifiedBy: 'b', scopeKey: 'scope-a' })
    store.recordVerification({ name: 'flow', digest: 'd', outcome: 'correct', verifiedBy: 'c', scopeKey: 'scope-b' })
    const a = store.verification('flow', 'd', 'scope-a')
    assert.equal(a.verifiedCorrect, 1)
    assert.equal(a.overridden, 1)
    const b = store.verification('flow', 'd', 'scope-b')
    assert.equal(b.verifiedCorrect, 1)
    assert.equal(b.overridden, 0)
    const reloaded = createArtifactUsageStore(file)
    assert.equal(reloaded.verification('flow', 'd', 'scope-a').overridden, 1)
    assert.equal(reloaded.verification('flow', 'd', 'scope-b').verifiedCorrect, 1)
  })

  it('refuses a missing caller identity, missing scope, or unknown outcome', () => {
    const store = createArtifactUsageStore(tempFile())
    assert.throws(() => store.recordVerification({ name: 'x', digest: 'd', outcome: 'correct', verifiedBy: '', scopeKey: 's' }), /verifiedBy/)
    assert.throws(() => store.recordVerification({ name: 'x', digest: 'd', outcome: 'correct', verifiedBy: 'a', scopeKey: '' }), /scopeKey/)
    assert.throws(() => store.recordVerification({ name: 'x', digest: 'd', outcome: 'maybe' as never, verifiedBy: 'a', scopeKey: 's' }), /outcome/)
  })
})
