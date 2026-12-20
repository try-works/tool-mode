/**
 * R27: the RULE-VERIFIED shadow outcome channel.
 *
 * A rule-verified row is produced ONLY by running the R26 synthesized-rule registry
 * (artifact-invariant.ts) over the artifact's declared shape and the machine-checkable
 * (input, output) pair. The caller cannot supply a boolean outcome: the host computes it.
 * With no resolvable invariant there is no rule-verified channel for that artifact - the
 * caller-reported channel remains, labelled and unable to graduate a band. A machine check
 * supersedes a conflicting caller-reported mark for the same band + prediction.
 *
 * @module tests/shadow-rule-verified
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type -- SAFETY: the suite writes/reads temp ledger JSON and constructs shapes to assert refusals. */

import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, describe, it } from 'node:test'

import {
  loadShadowLedger,
  recordCallerReportedOutcome,
  recordRuleVerifiedOutcome,
  ShadowLedgerWriteError,
} from '../src/shadow-ledger.ts'
import { graduationForBand, type ShadowGraduationThresholdOutcome } from '../src/shadow-graduation.ts'
import type { ArtifactShapeDeclaration, InvariantSchemaValidator } from '../src/artifact-invariant.ts'

const tempDirs: string[] = []
function tempDir(): string {
  const dir = mkdtempSync(join(tmpdir(), 'shadow-rule-verified-'))
  tempDirs.push(dir)
  return dir
}
after(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

const countsShape: ArtifactShapeDeclaration = {
  outputSchema: {
    type: 'object',
    required: ['counts', 'total'],
    properties: { counts: { type: 'object' }, total: { type: 'integer' } },
  },
}
const validate: InvariantSchemaValidator = () => true

function reviewedThreshold(value: number): ShadowGraduationThresholdOutcome {
  return { status: 'reviewed', thresholds: { graduationThreshold: value, graduationThresholdReviewedAt: '2026-12-20T00:00:00.000Z' } }
}

describe('R27 rule-verified shadow outcome channel', () => {
  it('a passing synthesized rule records a rule-verified true outcome computed by the host', () => {
    const path = join(tempDir(), 'shadow-ledger.json')
    const result = recordRuleVerifiedOutcome({
      path, band: 'extraction:in-scope', prediction: 'counts-a',
      shape: countsShape, input: {}, output: { counts: { a: 2, b: 1 }, total: 3 }, validate,
    })
    assert.equal(result.verifiedOutcome, true)
    assert.equal(result.rule, 'counts_total')
    const loaded = loadShadowLedger(path)
    assert.equal(loaded.status, 'enabled')
    if (loaded.status !== 'enabled') return
    assert.equal(loaded.document.rows.length, 1)
    const row = loaded.document.rows[0]!
    assert.equal(row.outcomeKind, 'rule-verified')
    assert.equal(row.verifiedOutcome, true)
    assert.equal(row.shadow, true)
    assert.equal((row as { invariant?: string }).invariant, 'counts_total')
  })

  it('a failing machine check is still a rule-verified outcome (verifiedOutcome false), not a caller claim', () => {
    const path = join(tempDir(), 'shadow-ledger.json')
    const result = recordRuleVerifiedOutcome({
      path, band: 'extraction:in-scope', prediction: 'counts-bad',
      shape: countsShape, input: {}, output: { counts: { a: 2, b: 1 }, total: 4 }, validate,
    })
    assert.equal(result.verifiedOutcome, false)
    assert.equal(result.rule, 'counts_total')
    const loaded = loadShadowLedger(path)
    if (loaded.status !== 'enabled') assert.fail('ledger must be enabled')
    assert.equal(loaded.document.rows[0]!.verifiedOutcome, false)
    assert.equal(loaded.document.rows[0]!.outcomeKind, 'rule-verified')
  })

  it('refuses with SHADOW_RULE_UNVERIFIED when no synthesized-rule invariant resolves', () => {
    const path = join(tempDir(), 'shadow-ledger.json')
    const bareCounts: ArtifactShapeDeclaration = {
      outputSchema: { type: 'object', required: ['counts'], properties: { counts: { type: 'object' } } },
    }
    assert.throws(
      () => recordRuleVerifiedOutcome({ path, band: 'extraction:in-scope', prediction: 'bare', shape: bareCounts, input: {}, output: { counts: { a: 1 } }, validate }),
      (error: unknown) => error instanceof ShadowLedgerWriteError && error.code === 'SHADOW_RULE_UNVERIFIED',
    )
    assert.equal(existsSync(path), false, 'a refused rule-verified write must not create a ledger')
  })

  it('uses the declared output schema shape (schema_valid) and the injected validator', () => {
    const path = join(tempDir(), 'shadow-ledger.json')
    const shape: ArtifactShapeDeclaration = { outputSchema: { type: 'object', required: ['summary'], properties: { summary: { type: 'string' } } } }
    const result = recordRuleVerifiedOutcome({
      path, band: 'extraction:in-scope', prediction: 'summary', shape, input: {}, output: { summary: 3 }, validate: () => false,
    })
    assert.equal(result.rule, 'schema_valid')
    assert.equal(result.verifiedOutcome, false)
  })

  it('refuses a corrupt ledger without overwriting its bytes', () => {
    const path = join(tempDir(), 'shadow-ledger.json')
    writeFileSync(path, '{not json')
    assert.throws(
      () => recordRuleVerifiedOutcome({ path, band: 'extraction:in-scope', prediction: 'p', shape: countsShape, input: {}, output: { counts: { a: 1 }, total: 1 }, validate }),
      (error: unknown) => error instanceof ShadowLedgerWriteError && error.code === 'SHADOW_LEDGER_CORRUPT',
    )
    assert.equal(readFileSync(path, 'utf8'), '{not json')
  })

  it('a rule-verified outcome supersedes an earlier caller-reported mark for the same band + prediction', () => {
    const path = join(tempDir(), 'shadow-ledger.json')
    recordCallerReportedOutcome({ path, band: 'extraction:in-scope', prediction: 'counts-a', verifiedOutcome: true })
    // The machine check disagrees with the caller's report: the report must not survive as evidence.
    const result = recordRuleVerifiedOutcome({
      path, band: 'extraction:in-scope', prediction: 'counts-a',
      shape: countsShape, input: {}, output: { counts: { a: 2, b: 1 }, total: 9 }, validate,
    })
    assert.equal(result.verifiedOutcome, false)
    const loaded = loadShadowLedger(path)
    if (loaded.status !== 'enabled') assert.fail('ledger must be enabled')
    assert.equal(loaded.document.rows.length, 1)
    assert.equal(loaded.document.rows[0]!.outcomeKind, 'rule-verified')
    assert.equal(loaded.document.rows[0]!.verifiedOutcome, false)
  })

  it('rule-verified rows alone meet the graduation floor; caller-reported rows never count', () => {
    const band = 'extraction:in-scope'
    const dir = tempDir()
    const path = join(dir, 'shadow-ledger.json')
    for (let i = 0; i < 5; i += 1) {
      recordCallerReportedOutcome({ path, band, prediction: 'c' + i, verifiedOutcome: true })
    }
    assert.equal(graduationForBand((loadShadowLedger(path) as { document: { rows: [] } }).document.rows, band, reviewedThreshold(0.5)).status, 'NOT_RUN')
    for (let i = 0; i < 100; i += 1) {
      recordRuleVerifiedOutcome({ path, band, prediction: 'r' + i, shape: countsShape, input: {}, output: { counts: { a: 1 }, total: 1 }, validate })
    }
    const loaded = loadShadowLedger(path)
    if (loaded.status !== 'enabled') assert.fail('ledger must be enabled')
    const verdict = graduationForBand(loaded.document.rows, band, reviewedThreshold(0.5))
    assert.equal(verdict.status, 'GRADUATED')
    assert.equal(verdict.ruleVerifiedSamples, 100)
    assert.equal(verdict.callerReportedSamples, 5)
  })
})