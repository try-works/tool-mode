/**
 * M3b — R25 blind expected-vs-observed comparison (task-137).
 *
 * The R25 acceptance compares a recorded baseline (speech/vision tool outputs) against
 * OPERATOR-WRITTEN BLIND ground truth (`*.expected.json` with reviewedAt/reviewer/blind).
 * This suite pins the comparison contract:
 *
 *   - PASS only when a fixture's observed text clears the CALLER-SUPPLIED threshold
 *   - FAIL when it is below, or when OCR lines do not match
 *   - BLOCKED when the baseline, an expected file, its blind provenance, or the
 *     threshold is missing — a missing artifact is never a pass
 *
 * No threshold is invented here: every case passes an explicit --min-overlap value, and
 * the missing-threshold case proves the comparison refuses rather than defaulting.
 *
 * The fixtures are SYNTHETIC temp files. This suite never reads or writes the real
 * `verification/fixtures/decision-model/*.expected.json` ground truth: judging real
 * outputs is the operator's job, and a test that embedded the answers would defeat the
 * blindness that makes R25 meaningful.
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type, anti-slop/no-runtime-typeof -- SAFETY: this suite fabricates untyped JSON fixtures at the comparison boundary; each fixture is authored below and written to a temp dir. */

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { compareRuns, tokenOverlap } from '../../../scripts/lib/speech-vision-compare.mjs'

/** The fixture id used by every case unless a case needs two. */
const AUDIO = 'audio-english-16k'
const IMAGE = 'image-describe-probe'

/**
 * A fresh temp root with a baseline file and an expected directory.
 * @returns {{root: string, baselinePath: string, expectedDir: string, done: () => void}}
 */
function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'r25-compare-'))
  const expectedDir = join(root, 'expected')
  mkdirSync(expectedDir)
  return { root, baselinePath: join(root, 'baseline.json'), expectedDir, done: () => rmSync(root, { recursive: true, force: true }) }
}

/**
 * A baseline shaped like scripts/probe-speech-vision.mjs writes it: observed.calls[] with
 * {id, fixture, toolName, ok, result}.
 * @param {Array<{fixture: string, toolName: string, result?: unknown}>} calls
 */
function baseline(calls) {
  return {
    status: 'PASS',
    observed: {
      calls: calls.map((call, index) => ({
        id: call.fixture + ':' + call.toolName,
        fixture: call.fixture,
        extension: 'synthetic',
        toolName: call.toolName,
        ok: true,
        result: call.result,
      })),
    },
    recordedAt: new Date().toISOString(),
  }
}

/** A blind expected file with the required provenance. */
function expected(fixture, body, overrides = {}) {
  return {
    fixture,
    ...body,
    reviewedAt: '2026-11-22T00:00:00.000Z',
    reviewer: 'operator (synthetic test fixture)',
    blind: true,
    ...overrides,
  }
}

/** Write one expected file into the temp dir. */
function writeExpected(space, document) {
  writeFileSync(join(space.expectedDir, document.fixture + '.expected.json'), JSON.stringify(document, null, 2) + '\n')
}

describe('R25 blind expected-vs-observed comparison', () => {
  it('passes a transcript fixture whose observed text clears the threshold', () => {
    const space = workspace()
    try {
      writeFileSync(space.baselinePath, JSON.stringify(baseline([
        { fixture: AUDIO, toolName: 'stt_transcribe', result: { text: 'the quick brown fox jumps over the lazy dog' } },
      ])))
      writeExpected(space, expected(AUDIO, { kind: 'audio', expected: { text: 'the quick brown fox jumps over the lazy dog' } }))
      const outcome = compareRuns({ baselinePath: space.baselinePath, expectedDir: space.expectedDir, minOverlap: 0.8 })
      assert.equal(outcome.status, 'PASS')
      assert.equal(outcome.fixtures.length, 1)
      assert.equal(outcome.fixtures[0].status, 'PASS')
      assert.ok(outcome.fixtures[0].overlap >= 0.8)
      assert.equal(outcome.threshold, 0.8)
    } finally {
      space.done()
    }
  })

  it('fails a fixture whose observed text is below the threshold', () => {
    const space = workspace()
    try {
      writeFileSync(space.baselinePath, JSON.stringify(baseline([
        { fixture: AUDIO, toolName: 'stt_transcribe', result: { text: 'completely different words entirely' } },
      ])))
      writeExpected(space, expected(AUDIO, { kind: 'audio', expected: { text: 'the quick brown fox jumps over the lazy dog' } }))
      const outcome = compareRuns({ baselinePath: space.baselinePath, expectedDir: space.expectedDir, minOverlap: 0.8 })
      assert.equal(outcome.status, 'FAIL')
      assert.equal(outcome.fixtures[0].status, 'FAIL')
      assert.ok(outcome.fixtures[0].overlap < 0.8)
    } finally {
      space.done()
    }
  })

  it('blocks when a fixture has no expected file (never a pass)', () => {
    const space = workspace()
    try {
      writeFileSync(space.baselinePath, JSON.stringify(baseline([
        { fixture: AUDIO, toolName: 'stt_transcribe', result: { text: 'anything' } },
      ])))
      const outcome = compareRuns({ baselinePath: space.baselinePath, expectedDir: space.expectedDir, minOverlap: 0.5 })
      assert.equal(outcome.status, 'BLOCKED')
      assert.match(outcome.blockedReasons.join(' '), /expected/i)
    } finally {
      space.done()
    }
  })

  it('blocks when blind is not true', () => {
    const space = workspace()
    try {
      writeFileSync(space.baselinePath, JSON.stringify(baseline([
        { fixture: AUDIO, toolName: 'stt_transcribe', result: { text: 'the quick brown fox' } },
      ])))
      writeExpected(space, expected(AUDIO, { kind: 'audio', expected: { text: 'the quick brown fox' } }, { blind: false }))
      const outcome = compareRuns({ baselinePath: space.baselinePath, expectedDir: space.expectedDir, minOverlap: 0.5 })
      assert.equal(outcome.status, 'BLOCKED')
      assert.match(outcome.blockedReasons.join(' '), /blind/i)
    } finally {
      space.done()
    }
  })

  it('blocks when the baseline is missing', () => {
    const space = workspace()
    try {
      writeExpected(space, expected(AUDIO, { kind: 'audio', expected: { text: 'x' } }))
      const outcome = compareRuns({ baselinePath: join(space.root, 'no-such-baseline.json'), expectedDir: space.expectedDir, minOverlap: 0.5 })
      assert.equal(outcome.status, 'BLOCKED')
      assert.match(outcome.blockedReasons.join(' '), /baseline/i)
    } finally {
      space.done()
    }
  })

  it('blocks when the baseline records a non-PASS run instead of judging its empty calls', () => {
    const space = workspace()
    try {
      writeFileSync(space.baselinePath, JSON.stringify({
        status: 'BLOCKED',
        observed: { calls: [] },
        blocked: ['the model was unavailable'],
        recordedAt: new Date().toISOString(),
      }))
      writeExpected(space, expected(AUDIO, { kind: 'audio', expected: { text: 'the quick brown fox' } }))
      const outcome = compareRuns({ baselinePath: space.baselinePath, expectedDir: space.expectedDir, minOverlap: 0.5 })
      assert.equal(outcome.status, 'BLOCKED')
      assert.match(outcome.blockedReasons.join(' '), /blocked/i)
    } finally {
      space.done()
    }
  })

  it('blocks when the threshold is missing or invalid (no invented default)', () => {
    const space = workspace()
    try {
      writeFileSync(space.baselinePath, JSON.stringify(baseline([
        { fixture: AUDIO, toolName: 'stt_transcribe', result: { text: 'the quick brown fox' } },
      ])))
      writeExpected(space, expected(AUDIO, { kind: 'audio', expected: { text: 'the quick brown fox' } }))
      for (const minOverlap of [undefined, null, Number.NaN, 1.5, -0.1]) {
        const outcome = compareRuns({ baselinePath: space.baselinePath, expectedDir: space.expectedDir, minOverlap })
        assert.equal(outcome.status, 'BLOCKED', 'threshold ' + String(minOverlap) + ' must block')
        assert.match(outcome.blockedReasons.join(' '), /min-overlap|threshold/i)
      }
    } finally {
      space.done()
    }
  })

  it('fails an OCR line mismatch', () => {
    const space = workspace()
    try {
      writeFileSync(space.baselinePath, JSON.stringify(baseline([
        { fixture: IMAGE, toolName: 'mirage_ocr', result: { text: [{ string: 'INVOICE', bbox: [1, 2, 3, 4], score: 0.9 }] } },
      ])))
      writeExpected(space, expected(IMAGE, { kind: 'image', expected: { lines: ['TOTAL DUE', 'THANK YOU'] } }))
      const outcome = compareRuns({ baselinePath: space.baselinePath, expectedDir: space.expectedDir, minOverlap: 0.5 })
      assert.equal(outcome.status, 'FAIL')
      assert.equal(outcome.fixtures[0].status, 'FAIL')
      assert.match(String(outcome.fixtures[0].detail), /line/i)
    } finally {
      space.done()
    }
  })

  it('counts token overlap symmetrically (identical = 1, disjoint = 0)', () => {
    assert.equal(tokenOverlap('the quick brown fox', 'The quick brown fox!'), 1)
    assert.equal(tokenOverlap('alpha bravo', 'charlie delta'), 0)
    assert.ok(tokenOverlap('alpha bravo charlie', 'alpha bravo delta') > 0.5)
  })
})
