/**
 * M4a — R23 tier-2 injected R19-gated judge (task-127).
 *
 * Tier 2 only runs when the R19 gate is REVIEWED and a judge is injected; a low margin,
 * an abstention, or a thrown failure falls through to tier 3 (the solver) — it never
 * breaks routing and never invents a family.
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type, anti-slop/no-shape-in-symbol-names, anti-slop/no-runtime-typeof -- SAFETY: this suite drives the injected judge seam with fabricated values; every family is a literal from the router taxonomy. */

import { describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import {
  DEFAULT_TASK_SHAPE_PATTERNS_PATH,
  loadTaskShapePatterns,
  type TaskShapePatterns,
} from '../src/task-shape-patterns.ts'
import { routeTaskShape } from '../src/task-router.ts'

interface RawPatterns {
  version: number
  reviewedAt: string | null
  status: string
  rules: Array<{ id: string; family: string; cues: string[]; negatives: string[] }>
}

function reviewedPatterns(): TaskShapePatterns {
  const raw = JSON.parse(readFileSync(DEFAULT_TASK_SHAPE_PATTERNS_PATH, 'utf8')) as RawPatterns
  raw.status = 'reviewed'
  raw.reviewedAt = '2026-11-22T00:00:00.000Z'
  raw.version = 1
  const dir = mkdtempSync(join(tmpdir(), 'task-shape-tier2-'))
  const path = join(dir, 'patterns.json')
  writeFileSync(path, JSON.stringify(raw))
  const loaded = loadTaskShapePatterns(path)
  assert.equal(loaded.status, 'loaded')
  return loaded.status === 'loaded' ? loaded.patterns : (undefined as never)
}

describe('R23 tier 2 — injected R19-gated judge', () => {
  const prompt = 'Assess whether this claim holds.'
  const patterns = reviewedPatterns()

  it('cannot run while the R19 gate is unreviewed; tier 3 is the fallback', () => {
    let called = 0
    const result = routeTaskShape(prompt, {
      patterns,
      judge: () => { called += 1; return { family: 'judgment' as const, margin: 0.9 } },
      gate: { reviewed: false, abstainMargin: 0.2 },
    })
    assert.equal(called, 0)
    assert.equal(result.tier, 3)
    assert.equal(result.family, null)
  })

  it('routes through tier 2 above the reviewed margin and falls to tier 3 below it', () => {
    const above = routeTaskShape(prompt, {
      patterns,
      judge: () => ({ family: 'judgment' as const, margin: 0.3 }),
      gate: { reviewed: true, abstainMargin: 0.2 },
    })
    assert.equal(above.tier, 2)
    assert.equal(above.family, 'judgment')
    assert.equal(above.margin, 0.3)
    const below = routeTaskShape(prompt, {
      patterns,
      judge: () => ({ family: 'judgment' as const, margin: 0.1 }),
      gate: { reviewed: true, abstainMargin: 0.2 },
    })
    assert.equal(below.tier, 3)
    assert.equal(below.family, null)
  })

  it('falls through when the judge abstains or throws, and tier 1 never consults it', () => {
    const abstain = routeTaskShape(prompt, {
      patterns,
      judge: () => ({ abstain: true as const }),
      gate: { reviewed: true, abstainMargin: 0.2 },
    })
    assert.equal(abstain.tier, 3)
    const failure = routeTaskShape(prompt, {
      patterns,
      judge: () => { throw new Error('judge unavailable') },
      gate: { reviewed: true, abstainMargin: 0.2 },
    })
    assert.equal(failure.tier, 3)
    let called = 0
    const tierOne = routeTaskShape('Count the words per language.', {
      patterns,
      judge: () => { called += 1; return { family: 'judgment' as const, margin: 0.9 } },
      gate: { reviewed: true, abstainMargin: 0.2 },
    })
    assert.equal(tierOne.tier, 1)
    assert.equal(tierOne.family, 'language')
    assert.equal(called, 0)
  })
})

/**
 * M5d — R27 shadow router hooks (task-133).
 *
 * Shadow is a router-level hook: ungraduated bands predict but NEVER serve; a row is written
 * only when a verified outcome exists; graduated bands may serve; disabled/corrupt/unknown
 * keeps the served route unchanged; a judge throw abstains with no row.
 */
import {
  appendShadowRow,
  type ShadowLedgerDocument,
} from '../src/shadow-ledger.ts'
import {
  graduationForBand,
  loadShadowGraduationThresholds,
} from '../src/shadow-graduation.ts'

function reviewedThresholdFile(): string {
  const dir = mkdtempSync(join(tmpdir(), 'shadow-graduation-'))
  const path = join(dir, 'shadow-graduation.json')
  writeFileSync(path, JSON.stringify({
    status: 'reviewed',
    graduationThreshold: 0.9,
    graduationThresholdReviewedAt: '2026-11-22T00:00:00.000Z',
  }))
  return path
}

function bandRows(band: string, total: number, correct: number): ShadowLedgerDocument {
  let document: ShadowLedgerDocument = { version: 1, rows: [] }
  for (let index = 0; index < total; index += 1) {
    document = appendShadowRow(document, {
      band,
      prediction: 'judgment',
      verifiedOutcome: index < correct,
      outcomeKind: 'rule-verified',
      at: '2026-11-22T00:00:00.000Z',
    })
  }
  return document
}

describe('R27 shadow router hooks', () => {
  const prompt = 'Assess whether this claim holds.'
  const patterns = reviewedPatterns()
  const band = 'judgment:in-scope'

  it('is kill-switched: disabled shadow never calls the judge and serves tier 3', () => {
    let called = 0
    const result = routeTaskShape(prompt, {
      patterns,
      judge: () => { called += 1; return { family: 'judgment' as const, margin: 0.9 } },
      gate: { reviewed: true, abstainMargin: 0.2 },
      shadow: { enabled: false, band, ledger: { version: 1, rows: [] } },
    })
    assert.equal(called, 0)
    assert.equal(result.tier, 3)
    assert.equal(result.shadow?.recorded, false)
  })

  it('ungraduated: the judge runs but the prediction is never served; a verified outcome writes one shadow row', () => {
    const ledger: ShadowLedgerDocument = { version: 1, rows: [] }
    const notRun = graduationForBand(ledger.rows, band, loadShadowGraduationThresholds(reviewedThresholdFile()))
    assert.notEqual(notRun.status, 'GRADUATED')
    const result = routeTaskShape(prompt, {
      patterns,
      judge: () => ({ family: 'judgment' as const, margin: 0.9 }),
      gate: { reviewed: true, abstainMargin: 0.2 },
      shadow: {
        enabled: true, band, graduation: notRun, ledger,
        verify: () => ({ verifiedOutcome: true, outcomeKind: 'rule-verified' as const }),
      },
    })
    assert.equal(result.tier, 3)
    assert.equal(result.family, null, 'a shadow prediction never enters the served route')
    assert.equal(result.shadow?.recorded, true)
    assert.equal(result.shadow?.ledger?.rows.length, 1)
    assert.equal(result.shadow?.ledger?.rows[0]?.shadow, true)
    assert.equal(result.shadow?.ledger?.rows[0]?.outcomeKind, 'rule-verified')
  })

  it('writes NO row without a verified outcome', () => {
    const result = routeTaskShape(prompt, {
      patterns,
      judge: () => ({ family: 'judgment' as const, margin: 0.9 }),
      gate: { reviewed: true, abstainMargin: 0.2 },
      shadow: { enabled: true, band, graduation: { status: 'NOT_RUN' } as never, ledger: { version: 1, rows: [] } },
    })
    assert.equal(result.tier, 3)
    assert.equal(result.shadow?.recorded, false)
    assert.equal(result.shadow?.ledger, undefined)
  })

  it('labels a caller-reported outcome and never uses it as the graduation denominator', () => {
    const result = routeTaskShape(prompt, {
      patterns,
      judge: () => ({ family: 'judgment' as const, margin: 0.9 }),
      gate: { reviewed: true, abstainMargin: 0.2 },
      shadow: {
        enabled: true, band, graduation: { status: 'NOT_RUN' } as never, ledger: { version: 1, rows: [] },
        verify: () => ({ verifiedOutcome: false, outcomeKind: 'caller-reported' as const }),
      },
    })
    assert.equal(result.shadow?.ledger?.rows[0]?.outcomeKind, 'caller-reported')
    assert.equal(result.tier, 3)
  })

  it('a graduated band may serve tier 2', () => {
    const document = bandRows(band, 100, 95)
    const graduated = graduationForBand(document.rows, band, loadShadowGraduationThresholds(reviewedThresholdFile()))
    assert.equal(graduated.status, 'GRADUATED')
    const result = routeTaskShape(prompt, {
      patterns,
      judge: () => ({ family: 'judgment' as const, margin: 0.3 }),
      gate: { reviewed: true, abstainMargin: 0.2 },
      shadow: { enabled: true, band, graduation: graduated, ledger: document },
    })
    assert.equal(result.tier, 2)
    assert.equal(result.family, 'judgment')
  })

  it('an unreviewed graduation stays in shadow (BLOCKED, never served)', () => {
    const document = bandRows(band, 100, 100)
    const blocked = graduationForBand(document.rows, band, loadShadowGraduationThresholds(join(mkdtempSync(join(tmpdir(), 'shadow-proposed-')), 'missing.json')))
    assert.equal(blocked.status, 'BLOCKED')
    const result = routeTaskShape(prompt, {
      patterns,
      judge: () => ({ family: 'judgment' as const, margin: 0.9 }),
      gate: { reviewed: true, abstainMargin: 0.2 },
      shadow: { enabled: true, band, graduation: blocked, ledger: document, verify: () => ({ verifiedOutcome: true, outcomeKind: 'rule-verified' as const }) },
    })
    assert.equal(result.tier, 3)
    assert.equal(result.family, null)
  })

  it('a judge throw abstains with no row and never fails the task', () => {
    const result = routeTaskShape(prompt, {
      patterns,
      judge: () => { throw new Error('shadow judge crashed') },
      gate: { reviewed: true, abstainMargin: 0.2 },
      shadow: { enabled: true, band, graduation: { status: 'NOT_RUN' } as never, ledger: { version: 1, rows: [] } },
    })
    assert.equal(result.tier, 3)
    assert.equal(result.shadow?.recorded, false)
  })

  it('unknown band or corrupt ledger turns shadow off without calling the judge', () => {
    let called = 0
    const unknown = routeTaskShape(prompt, {
      patterns,
      judge: () => { called += 1; return { family: 'judgment' as const, margin: 0.9 } },
      gate: { reviewed: true, abstainMargin: 0.2 },
      shadow: { enabled: true, band: 'nope:in-scope', ledger: { version: 1, rows: [] } },
    })
    assert.equal(unknown.tier, 3)
    const corrupt = routeTaskShape(prompt, {
      patterns,
      judge: () => { called += 1; return { family: 'judgment' as const, margin: 0.9 } },
      gate: { reviewed: true, abstainMargin: 0.2 },
      shadow: { enabled: true, band, ledger: { version: 2, rows: [] } as never },
    })
    assert.equal(corrupt.tier, 3)
    assert.equal(called, 0)
  })
})
