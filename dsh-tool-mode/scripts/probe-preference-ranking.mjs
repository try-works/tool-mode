#!/usr/bin/env node
/**
 * R24 seeded acceptance probe: record N uses plus caller-reported verifications in
 * the real ArtifactUsageStore, then rank the real candidates with
 * rankAdoptionCandidates. PASS means the highest verified-correct rate wins over
 * raw use count, every eligible row stays listed, and the cheapest verification
 * route is non-empty regardless of rank.
 *
 * This is a SEEDED IN-PROCESS probe, not a live-host probe: the plan's wording
 * "seeded live probe" is recorded as seeded-only here. No model is called.
 *
 * Usage: node --import tsx scripts/probe-preference-ranking.mjs
 * Output: verification/results/decision-model/preference-ranking-probe.json
 */

import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { createArtifactUsageStore } from '../packages/dsh-tool-mode/src/artifact-usage.ts'
import { rankAdoptionCandidates } from '../packages/dsh-tool-mode/src/adoption-digest-ranking.ts'
import { cheapestVerificationRoute } from '../packages/dsh-tool-mode/src/library-digest.ts'

const OUT = 'verification/results/decision-model/preference-ranking-probe.json'
const dir = mkdtempSync(join(tmpdir(), 'r24-probe-'))
const store = createArtifactUsageStore(join(dir, 'artifact-usage.json'))

/** Record n uses for one artifact (distinct receipts, one session). */
function seedUses(name, digest, n, at) {
  for (let index = 0; index < n; index += 1) {
    store.record({
      receiptId: name + '-' + String(index),
      name,
      digest,
      sessionId: 'probe-session',
      scopeKey: 'probe',
      outcome: 'ok',
      at,
    })
  }
}

try {
  seedUses('preferred_ten', 'digest-preferred', 10, '2026-11-01T00:00:00.000Z')
  seedUses('raw_hundred', 'digest-raw', 100, '2026-11-01T00:00:00.000Z')
  for (let index = 0; index < 9; index += 1) {
    store.recordVerification({
      name: 'preferred_ten', digest: 'digest-preferred', outcome: 'correct',
      verifiedBy: 'probe', scopeKey: 'probe', at: '2026-11-02T00:00:0' + String(index) + '.000Z',
    })
  }
  store.recordVerification({
    name: 'preferred_ten', digest: 'digest-preferred', outcome: 'overridden',
    verifiedBy: 'probe', scopeKey: 'probe', at: '2026-11-02T00:00:10.000Z',
  })

  const rows = store.rows().filter(row => row.name === 'preferred_ten' || row.name === 'raw_hundred')
  const candidates = rows.map(row => ({
    name: row.name,
    callableName: 'workflow_' + row.name,
    description: 'probe artifact',
    scope: 'global',
    uses: row.uses,
    failures: row.failures,
    sessions: row.sessionTotal,
    lastUsedAt: row.lastAt,
    verifiedCorrect: row.verifiedCorrect,
    overridden: row.overridden,
    lastVerifiedAt: row.lastVerifiedAt,
    verifiability: 'aggregate',
    nestedTools: ['read'],
  }))
  const ranked = rankAdoptionCandidates(candidates)
  const route = cheapestVerificationRoute(candidates.find(candidate => candidate.name === 'preferred_ten'))

  const failures = []
  if (ranked[0]?.name !== 'preferred_ten') failures.push('highest verified rate did not rank first')
  if (!ranked.some(candidate => candidate.name === 'raw_hundred')) failures.push('a 100-use/0-verified row was dropped')
  if (typeof route !== 'string' || route.trim().length === 0) failures.push('cheapest verification route was empty')

  const artifact = {
    requirementId: 'R24',
    status: failures.length === 0 ? 'PASS' : 'FAIL',
    kind: 'seeded in-process acceptance (no model call, no live host)',
    recordedAt: new Date().toISOString(),
    seed: rows.map(row => ({
      name: row.name, uses: row.uses, failures: row.failures,
      verifiedCorrect: row.verifiedCorrect, overridden: row.overridden,
      rate: row.verifiedCorrect + row.overridden === 0
        ? null
        : row.verifiedCorrect / (row.verifiedCorrect + row.overridden),
    })),
    ranked: ranked.map(candidate => candidate.name),
    primary: ranked[0]?.name ?? null,
    cheapestVerificationRoute: route,
    failures,
  }
  writeFileSync(OUT, JSON.stringify(artifact, null, 2) + '\n')
  console.log('probe-preference-ranking: ' + artifact.status + ' primary=' + String(artifact.primary)
    + ' route=' + JSON.stringify(route) + ' rows=' + String(ranked.length))
  if (failures.length > 0) process.exitCode = 1
} finally {
  rmSync(dir, { recursive: true, force: true })
}
