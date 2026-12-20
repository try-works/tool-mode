/**
 * R27: the shadow ledger and per-band graduation core (no wiring).
 *
 * Bands are a FIXED taxonomy: R23 task family x R20 scope class. Rows carry shadow:true and
 * are recorded only with a verified outcome. The ledger is bounded (2000 rows, oldest
 * evicted), per workspace+root-session scope, and a corrupt/missing file disables shadow
 * instead of throwing. Graduation needs >=100 RULE-VERIFIED samples AND a REVIEWED threshold;
 * caller-reported outcomes are labelled but never the accuracy denominator. The committed
 * shadow-graduation.json is PROPOSED, so graduation is BLOCKED by design with a named code.
 *
 * @module tests/shadow-ledger
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type -- SAFETY: the suite writes/reads temp ledger/config JSON and deliberately constructs invalid shapes to assert refusals. */

import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'

import {
  appendShadowRow,
  loadShadowLedger,
  MAX_SHADOW_ROWS,
  saveShadowLedger,
  shadowBand,
  shadowLedgerPath,
  SHADOW_LEDGER_VERSION,
  type ShadowLedgerDocument,
  type ShadowRow,
} from '../src/shadow-ledger.ts'
import {
  graduationForBand,
  loadShadowGraduationThresholds,
  MIN_RULE_VERIFIED_SAMPLES,
  type ShadowGraduationThresholdOutcome,
} from '../src/shadow-graduation.ts'

const tempDirs: string[] = []
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'shadow-ledger-'))
  tempDirs.push(dir)
  return dir
}
after(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const COMMITTED_GRADUATION = join(process.cwd(), 'packages', 'extension-laya', 'config', 'shadow-graduation.json')

function emptyLedger(): ShadowLedgerDocument {
  return { version: SHADOW_LEDGER_VERSION, rows: [] }
}

function row(
  band: string,
  verifiedOutcome: boolean,
  outcomeKind: 'rule-verified' | 'caller-reported' = 'rule-verified',
  at = '2026-11-22T00:00:00.000Z',
): Omit<ShadowRow, 'shadow'> {
  return { band, prediction: 'shadow-prediction', at, verifiedOutcome, outcomeKind }
}

function withRows(band: string, count: number, correct: number, outcomeKind: 'rule-verified' | 'caller-reported' = 'rule-verified'): ShadowRow[] {
  return Array.from({ length: count }, (_, index) => ({
    ...row(band, index < correct, outcomeKind),
    shadow: true,
  }))
}

function reviewedThresholdFile(overrides: Record<string, unknown> = {}): string {
  const path = join(tempDir(), 'shadow-graduation.json')
  writeFileSync(path, JSON.stringify({
    graduationThreshold: 0.8,
    graduationThresholdReviewedAt: '2026-11-22T10:16:00+08:00',
    minRuleVerifiedSamples: 100,
    status: 'reviewed',
    ...overrides,
  }))
  return path
}

function reviewedThresholds(): ShadowGraduationThresholdOutcome {
  const outcome = loadShadowGraduationThresholds(reviewedThresholdFile())
  assert.equal(outcome.status, 'reviewed')
  return outcome
}

describe('shadow ledger', () => {
  it('bands are the fixed R23 family x R20 scope taxonomy; unknown members yield no band', () => {
    assert.equal(shadowBand('language', 'in-scope'), 'language:in-scope')
    assert.equal(shadowBand('judgment', 'out-of-scope'), 'judgment:out-of-scope')
    for (const family of ['language', 'extraction', 'rerank', 'embedding', 'transcription', 'vision', 'judgment', 'planning']) {
      assert.equal(shadowBand(family, 'in-scope'), family + ':in-scope')
    }
    assert.equal(shadowBand('bogus', 'in-scope'), null)
    assert.equal(shadowBand('language', 'sideways'), null)
    assert.equal(shadowBand('', ''), null)
  })

  it('appends rows only with a verified outcome and a known band, always shadow:true', () => {
    const appended = appendShadowRow(emptyLedger(), row('language:in-scope', true))
    assert.equal(appended.version, SHADOW_LEDGER_VERSION)
    assert.equal(appended.rows.length, 1)
    assert.deepEqual(appended.rows[0], {
      band: 'language:in-scope', prediction: 'shadow-prediction', shadow: true,
      at: '2026-11-22T00:00:00.000Z', verifiedOutcome: true, outcomeKind: 'rule-verified',
    })
    assert.throws(() => appendShadowRow(emptyLedger(), { ...row('language:in-scope', true), verifiedOutcome: undefined } as never), /verifiedOutcome|outcome/)
    assert.throws(() => appendShadowRow(emptyLedger(), { ...row('bogus:in-scope', true) }), /band/i)
    assert.throws(() => appendShadowRow(emptyLedger(), { ...row('language:sideways', true) }), /band/i)
    assert.equal(appended.rows[0]?.shadow, true)
  })

  it('a missing or corrupt ledger disables shadow and never throws', () => {
    const dir = tempDir()
    const missing = loadShadowLedger(join(dir, 'missing.json'))
    assert.equal(missing.status, 'disabled')

    const corrupt = join(dir, 'corrupt.json')
    writeFileSync(corrupt, '{not json')
    assert.equal(loadShadowLedger(corrupt).status, 'disabled')

    const wrongVersion = join(dir, 'version.json')
    writeFileSync(wrongVersion, JSON.stringify({ version: 99, rows: [] }))
    assert.equal(loadShadowLedger(wrongVersion).status, 'disabled')

    const malformedRows = join(dir, 'rows.json')
    writeFileSync(malformedRows, JSON.stringify({ version: 1, rows: [{ band: 'nope:in-scope' }] }))
    assert.equal(loadShadowLedger(malformedRows).status, 'disabled')
  })

  it('is bounded at 2000 rows and evicts the oldest', () => {
    let ledger = emptyLedger()
    for (let index = 0; index < MAX_SHADOW_ROWS + 1; index += 1) {
      ledger = appendShadowRow(ledger, row('language:in-scope', true, 'rule-verified', new Date(Date.UTC(2026, 0, 1, 0, 0, index)).toISOString()))
    }
    assert.equal(ledger.rows.length, MAX_SHADOW_ROWS)
    assert.equal(ledger.rows[0]?.at, new Date(Date.UTC(2026, 0, 1, 0, 0, 1)).toISOString(), 'the oldest row is evicted')
    assert.equal(ledger.rows.at(-1)?.at, new Date(Date.UTC(2026, 0, 1, 0, 0, MAX_SHADOW_ROWS)).toISOString())

    const path = join(tempDir(), 'ledger.json')
    saveShadowLedger(path, ledger)
    const loaded = loadShadowLedger(path)
    assert.equal(loaded.status, 'enabled')
    if (loaded.status === 'enabled') assert.equal(loaded.document.rows.length, MAX_SHADOW_ROWS)
  })

  it('the file key is deterministic per workspace+root session and scope-isolated', () => {
    const dir = tempDir()
    const first = shadowLedgerPath(dir, 'workspace-a', 'session-1')
    const second = shadowLedgerPath(dir, 'workspace-a', 'session-1')
    const otherScope = shadowLedgerPath(dir, 'workspace-b', 'session-1')
    const otherSession = shadowLedgerPath(dir, 'workspace-a', 'session-2')
    assert.equal(first, second)
    assert.notEqual(first, otherScope)
    assert.notEqual(first, otherSession)
    assert.ok(first.startsWith(dir))
    assert.match(first.split(/[\\/]/).at(-1) ?? '', /^[a-f0-9]+\.json$/)
  })
})

describe('per-band graduation', () => {
  it('needs BOTH >=100 rule-verified samples and a reviewed threshold (99 vs 100)', () => {
    const reviewed = reviewedThresholds()
    const notEnough = graduationForBand(withRows('language:in-scope', 99, 99), 'language:in-scope', reviewed)
    assert.equal(notEnough.status, 'NOT_RUN')
    assert.equal(notEnough.ruleVerifiedSamples, 99)
    assert.equal(notEnough.code, 'SHADOW_SAMPLE_FLOOR')

    const enough = graduationForBand(withRows('language:in-scope', 100, 80), 'language:in-scope', reviewed)
    assert.equal(MIN_RULE_VERIFIED_SAMPLES, 100)
    assert.equal(enough.status, 'GRADUATED')
    assert.ok(Math.abs((enough.accuracy ?? 0) - 0.8) < 1e-9)

    const belowThreshold = graduationForBand(withRows('language:in-scope', 100, 79), 'language:in-scope', reviewed)
    assert.equal(belowThreshold.status, 'SHADOW')
    assert.equal(belowThreshold.code, 'SHADOW_BELOW_THRESHOLD')
  })

  it('caller-reported outcomes are labelled but never the accuracy denominator and cannot graduate', () => {
    const reviewed = reviewedThresholds()
    const callerOnly = graduationForBand(withRows('judgment:in-scope', 500, 500, 'caller-reported'), 'judgment:in-scope', reviewed)
    assert.equal(callerOnly.status, 'NOT_RUN')
    assert.equal(callerOnly.ruleVerifiedSamples, 0)
    assert.equal(callerOnly.callerReportedSamples, 500)

    const mixed = [
      ...withRows('judgment:in-scope', 100, 79, 'rule-verified'),
      ...withRows('judgment:in-scope', 500, 500, 'caller-reported'),
    ]
    const outcome = graduationForBand(mixed, 'judgment:in-scope', reviewed)
    assert.equal(outcome.status, 'SHADOW', 'caller-reported successes cannot lift the rule-verified rate')
    assert.ok(Math.abs((outcome.accuracy ?? 0) - 0.79) < 1e-9, 'the denominator is rule-verified samples only')
    assert.equal(outcome.callerReportedSamples, 500)
  })

  it('graduates per band independently and deterministically', () => {
    const reviewed = reviewedThresholds()
    const rows = [
      ...withRows('language:in-scope', 100, 90),
      ...withRows('vision:out-of-scope', 99, 99),
      ...withRows('vision:out-of-scope', 400, 400, 'caller-reported'),
    ]
    const language = graduationForBand(rows, 'language:in-scope', reviewed)
    const vision = graduationForBand(rows, 'vision:out-of-scope', reviewed)
    assert.equal(language.status, 'GRADUATED')
    assert.equal(vision.status, 'NOT_RUN')
    assert.equal(vision.ruleVerifiedSamples, 99)
    assert.deepEqual(graduationForBand(rows, 'language:in-scope', reviewed), language)
    assert.deepEqual(graduationForBand(rows, 'vision:out-of-scope', reviewed), vision)
    assert.throws(() => graduationForBand(rows, 'bogus:in-scope', reviewed), /band/i)
  })

  it('loads the committed REVIEWED threshold config (0.9) and graduates only at that accuracy', () => {
    const committed = loadShadowGraduationThresholds(COMMITTED_GRADUATION)
    assert.equal(committed.status, 'reviewed')
    if (committed.status === 'reviewed') assert.equal(committed.thresholds.graduationThreshold, 0.9)

    const eligibleRows = withRows('language:in-scope', 200, 200)
    const graduated = graduationForBand(eligibleRows, 'language:in-scope', committed)
    assert.equal(graduated.status, 'GRADUATED')

    const below = withRows('language:in-scope', 200, 170)
    const shadow = graduationForBand(below, 'language:in-scope', committed)
    assert.equal(shadow.status, 'SHADOW')
    assert.equal(shadow.code, 'SHADOW_BELOW_THRESHOLD')
  })

  it('an unreadable, unreviewed or invalid threshold config is BLOCKED, never a default', () => {
    const dir = tempDir()
    const missing = loadShadowGraduationThresholds(join(dir, 'missing.json'))
    assert.equal(missing.status, 'blocked')
    assert.equal(missing.code, 'SHADOW_GRADUATION_UNREADABLE')

    const corruptPath = join(dir, 'corrupt.json')
    writeFileSync(corruptPath, '{not json')
    const corrupt = loadShadowGraduationThresholds(corruptPath)
    assert.equal(corrupt.status, 'blocked')
    assert.equal(corrupt.code, 'SHADOW_GRADUATION_UNREADABLE')

    const noProvenance = reviewedThresholdFile({ graduationThresholdReviewedAt: null, status: 'reviewed' })
    const provenance = loadShadowGraduationThresholds(noProvenance)
    assert.equal(provenance.status, 'blocked')
    assert.equal(provenance.code, 'SHADOW_GRADUATION_INVALID')

    const outOfRange = reviewedThresholdFile({ graduationThreshold: 1.5 })
    const invalid = loadShadowGraduationThresholds(outOfRange)
    assert.equal(invalid.status, 'blocked')
    assert.equal(invalid.code, 'SHADOW_GRADUATION_INVALID')
  })
})

/**
 * M5h — caller-reported shadow outcomes (task-139). Only 'caller-reported' is accepted;
 * a corrupt ledger is REFUSED and never overwritten. Rule-verified rows still have no
 * machine-check channel in this build.
 */
import {
  recordCallerReportedOutcome,
  ShadowLedgerWriteError,
  shadowLedgerPath,
} from '../src/shadow-ledger.ts'

describe('R27 caller-reported shadow outcome recording', () => {
  it('creates the version-1 ledger on the first row and labels it caller-reported', () => {
    const path = join(tempDir(), 'shadow', 'scope.json')
    const result = recordCallerReportedOutcome({
      path, band: 'judgment:in-scope', prediction: 'yes', verifiedOutcome: true, verifiedBy: 'solver-a',
    })
    assert.equal(result.recorded, true)
    assert.equal(result.rows, 1)
    const document = JSON.parse(readFileSync(path, 'utf8')) as { version: number; rows: Array<Record<string, unknown>> }
    assert.equal(document.version, 1)
    assert.equal(document.rows[0]?.['outcomeKind'], 'caller-reported')
    assert.equal(document.rows[0]?.['shadow'], true)
    assert.equal(document.rows[0]?.['verifiedOutcome'], true)
  })

  it('appends multiple rows and keeps the caller-reported label', () => {
    const path = shadowLedgerPath(tempDir(), 'workspace-key', 'root-session')
    recordCallerReportedOutcome({ path, band: 'judgment:in-scope', prediction: 'yes', verifiedOutcome: true })
    const second = recordCallerReportedOutcome({ path, band: 'judgment:in-scope', prediction: 'no', verifiedOutcome: false })
    assert.equal(second.rows, 2)
    const rows = (JSON.parse(readFileSync(path, 'utf8')) as { rows: Array<Record<string, unknown>> }).rows
    assert.deepEqual(rows.map(row => row['outcomeKind']), ['caller-reported', 'caller-reported'])
  })

  it('refuses an unknown band, an empty prediction, and a rule-verified claim', () => {
    const path = join(tempDir(), 'shadow.json')
    assert.throws(() => recordCallerReportedOutcome({ path, band: 'bogus:in-scope', prediction: 'yes', verifiedOutcome: true }), /band/i)
    assert.throws(() => recordCallerReportedOutcome({ path, band: 'judgment:in-scope', prediction: '', verifiedOutcome: true }), /prediction/i)
    assert.throws(() => recordCallerReportedOutcome({
      path, band: 'judgment:in-scope', prediction: 'yes', verifiedOutcome: true,
      outcomeKind: 'rule-verified',
    } as never), /rule-verified/i)
  })

  it('refuses a corrupt ledger and leaves its bytes untouched', () => {
    const path = join(tempDir(), 'corrupt.json')
    writeFileSync(path, '{not-json')
    const before = readFileSync(path, 'utf8')
    assert.throws(
      () => recordCallerReportedOutcome({ path, band: 'judgment:in-scope', prediction: 'yes', verifiedOutcome: true }),
      (error: unknown) => error instanceof ShadowLedgerWriteError && /corrupt|ledger/i.test(error.message),
    )
    assert.equal(readFileSync(path, 'utf8'), before, 'a corrupt ledger is never overwritten')
  })
})
