#!/usr/bin/env node
/**
 * R25 acceptance CLI: compare a recorded speech/vision baseline against BLIND ground truth.
 *
 * USAGE
 *   node scripts/compare-speech-vision.mjs --baseline <file> --min-overlap <0..1> [--expected-dir <dir>] [--out <file>]
 *
 * REQUIRED
 *   --baseline      the artifact scripts/probe-speech-vision.mjs wrote
 *                   (default verification/results/decision-model/speech-vision-baseline.json)
 *   --min-overlap   the acceptance bar, in [0,1]. There is NO default: a taken threshold would
 *                   be an invented acceptance criterion. Missing/invalid -> BLOCKED.
 *
 * DEFAULTS
 *   --expected-dir  verification/fixtures/decision-model
 *   --out           verification/results/decision-model/speech-vision-comparison.json
 *
 * BLIND GROUND TRUTH. Each `*.expected.json` must be authored by the operator BEFORE looking
 * at the recorded outputs, and must carry:
 *   { "fixture": "<baseline fixture id>", "kind": "audio"|"image",
 *     "reviewedAt": "<parseable ISO date>", "reviewer": "<non-empty>", "blind": true,
 *     "expected": { "text": "..." }            // transcript / description
 *               | { "lines": ["...", "..."] }  // OCR: line containment
 *               | { "phrases": [...] } | { "labels": [...] } }
 * A file that fails any provenance field BLOCKS the run; this CLI never treats a non-blind
 * or unreviewed file as authority, and it never writes or edits an expected file.
 *
 * STATUS / EXIT   0 PASS / 1 FAIL / 2 BLOCKED
 *
 * @module scripts/compare-speech-vision
 */

import { mkdir, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { compareRuns } from './lib/speech-vision-compare.mjs'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '..')

const argv = process.argv.slice(2)
const flagValue = name => {
  const index = argv.indexOf(name)
  return index === -1 || argv[index + 1] === undefined ? undefined : argv[index + 1]
}

const baselinePath = flagValue('--baseline') ?? join(REPO_ROOT, 'verification', 'results', 'decision-model', 'speech-vision-baseline.json')
const expectedDir = flagValue('--expected-dir') ?? join(REPO_ROOT, 'verification', 'fixtures', 'decision-model')
const outPath = flagValue('--out') ?? join(REPO_ROOT, 'verification', 'results', 'decision-model', 'speech-vision-comparison.json')
/** The threshold is parsed but NOT defaulted: an absent flag stays undefined so the library blocks. */
const rawThreshold = flagValue('--min-overlap')
const minOverlap = rawThreshold === undefined ? undefined : Number(rawThreshold)

const outcome = compareRuns({ baselinePath, expectedDir, minOverlap })

const artifact = {
  status: outcome.status,
  threshold: outcome.threshold,
  command: {
    argv: ['node', 'scripts/compare-speech-vision.mjs', ...argv],
    script: 'scripts/compare-speech-vision.mjs',
    baseline: baselinePath,
    expectedDir,
    outputFile: outPath,
    node: process.version,
    platform: process.platform,
  },
  fixtures: outcome.fixtures,
  blockedReasons: outcome.blockedReasons,
  failures: outcome.failures,
  note: 'compares recorded outputs against operator-authored BLIND ground truth; it never writes an expected file and never supplies a default threshold',
  recordedAt: new Date().toISOString(),
}

await mkdir(dirname(outPath), { recursive: true })
await writeFile(outPath, JSON.stringify(artifact, null, 2) + '\n')

console.log('compare-speech-vision: ' + artifact.status + ' (threshold=' + String(artifact.threshold) + ')')
for (const reason of artifact.blockedReasons) console.log('  blocked: ' + reason)
for (const failure of artifact.failures) console.log('  failed:  ' + failure)
for (const row of artifact.fixtures) console.log('  ' + String(row.status).padEnd(8) + row.fixture + ' :: ' + String(row.detail))
console.log('wrote ' + outPath)

process.exitCode = artifact.status === 'PASS' ? 0 : artifact.status === 'FAIL' ? 1 : 2
