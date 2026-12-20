/**
 * M4a — R23 tier-1 deterministic task-shape patterns and classifier (task-127).
 *
 * The committed config/task-shape-patterns.json is a PROPOSAL: the loader must refuse it.
 * Tests use temp reviewed copies; the classifier is deterministic and abstains when no
 * rule matches or when two matching rules are equally specific.
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-conditional-empty-object-spread, anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type, anti-slop/no-shape-in-symbol-names, anti-slop/no-runtime-typeof -- SAFETY: this suite reads and rewrites the committed JSON config at the persisted-file boundary; every value is validated by the loader before use. */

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
import { classifyTaskShape } from '../src/task-router.ts'

interface RawPatterns {
  version: number
  reviewedAt: string | null
  status: string
  rules: Array<{ id: string; family: string; cues: string[]; negatives: string[] }>
}

function committedRaw(): RawPatterns {
  return JSON.parse(readFileSync(DEFAULT_TASK_SHAPE_PATTERNS_PATH, 'utf8')) as RawPatterns
}

function tempReviewedPatterns(mutate?: (raw: RawPatterns) => void): string {
  const dir = mkdtempSync(join(tmpdir(), 'task-shape-patterns-'))
  const raw = committedRaw()
  raw.status = 'reviewed'
  raw.reviewedAt = '2026-11-22T00:00:00.000Z'
  raw.version = 1
  mutate?.(raw)
  const path = join(dir, 'task-shape-patterns.json')
  writeFileSync(path, JSON.stringify(raw, null, 2))
  return path
}

function reviewed(): TaskShapePatterns {
  const loaded = loadTaskShapePatterns(tempReviewedPatterns())
  assert.equal(loaded.status, 'loaded', JSON.stringify(loaded))
  assert.equal(loaded.status, 'loaded')
  return loaded.status === 'loaded' ? loaded.patterns : (undefined as never)
}

describe('R23 tier 1 — reviewed pattern loader', () => {
  it('loads the committed REVIEWED file and a reviewed copy', () => {
    const committed = loadTaskShapePatterns(DEFAULT_TASK_SHAPE_PATTERNS_PATH)
    assert.equal(committed.status, 'loaded')
    if (committed.status === 'loaded') {
      assert.equal(committed.patterns.status, 'reviewed')
      assert.equal(committed.patterns.reviewedAt, '2026-12-20T22:58:02.683Z')
    }
    const loaded = loadTaskShapePatterns(tempReviewedPatterns())
    assert.equal(loaded.status, 'loaded')
    if (loaded.status === 'loaded') {
      assert.equal(loaded.patterns.status, 'reviewed')
      assert.equal(loaded.patterns.reviewedAt, '2026-11-22T00:00:00.000Z')
      assert.ok(loaded.patterns.rules.length >= 8)
    }
  })

  it('refuses a reviewedStatus file with a null reviewedAt and an invalid regex', () => {
    const nullProvenance = loadTaskShapePatterns(tempReviewedPatterns(raw => { raw.reviewedAt = null }))
    assert.equal(nullProvenance.status, 'blocked')
    if (nullProvenance.status === 'blocked') assert.equal(nullProvenance.code, 'PATTERNS_NOT_REVIEWED')
    const badRegex = loadTaskShapePatterns(tempReviewedPatterns(raw => { raw.rules[0].cues = ['(unclosed'] }))
    assert.equal(badRegex.status, 'blocked')
    if (badRegex.status === 'blocked') assert.equal(badRegex.code, 'PATTERNS_INVALID')
  })
})

describe('R23 tier 1 — deterministic classifier', () => {
  const patterns = reviewed()

  it('routes the dev task-shape prompts to their family', () => {
    const cases: Array<[string, string]> = [
      ['Count the words per language in these snippets.', 'language'],
      ['Extract the fields into JSON using the schema.', 'extraction'],
      ['Rank these paragraphs by relevance to the query.', 'rerank'],
      ['Embed these sentences and compute cosine similarity.', 'embedding'],
      ['Transcribe this audio into text.', 'transcription'],
      ['Describe the image in the screenshot.', 'vision'],
      ['Decide whether this claim is supported.', 'judgment'],
      ['Plan the tool calls for this task.', 'planning'],
    ]
    for (const [prompt, family] of cases) {
      const decision = classifyTaskShape(prompt, patterns)
      assert.equal(decision.family, family, prompt + ' -> ' + JSON.stringify(decision))
    }
  })

  it('abstains on an unrelated prompt and on a prompt whose rule is negated', () => {
    assert.equal(classifyTaskShape('Write a haiku about the sea.', patterns).family, null)
    assert.equal(classifyTaskShape('Is this a greeting? Answer yes or no.', patterns).family, null)
    assert.equal(classifyTaskShape('Describe the image, then transcribe the audio.', patterns).family, null)
  })

  it('abstains when two matching rules are equally specific, and first-match wins otherwise', () => {
    const equal: TaskShapePatterns = {
      version: 1,
      reviewedAt: '2026-11-22T00:00:00.000Z',
      status: 'reviewed',
      rules: [
        { id: 'a', family: 'language', cues: ['\\balpha\\b'], negatives: [] },
        { id: 'b', family: 'embedding', cues: ['\\balpha\\b'], negatives: [] },
      ],
    }
    assert.equal(classifyTaskShape('alpha', equal).family, null)
    const ordered: TaskShapePatterns = {
      version: 1,
      reviewedAt: '2026-11-22T00:00:00.000Z',
      status: 'reviewed',
      rules: [
        { id: 'a', family: 'language', cues: ['\\balpha\\b'], negatives: [] },
        { id: 'b', family: 'embedding', cues: ['\\balpha\\b', '\\bbeta\\b'], negatives: [] },
      ],
    }
    assert.equal(classifyTaskShape('alpha beta', ordered).family, 'language')
  })
})

describe('tier-1 against the committed draft task-shape fixtures', () => {
  it('routes every draft prompt to its expected family with zero wrong routes (proposal measurement, not acceptance)', () => {
    const raw = committedRaw()
    const patterns = { ...raw, reviewedAt: raw.reviewedAt ?? 'draft' } as TaskShapePatterns
    for (const split of ['task-shape.dev', 'task-shape.heldout']) {
      const doc = JSON.parse(readFileSync(join(process.cwd(), 'verification', 'fixtures', 'decision-model', split + '.json'), 'utf8')) as {
        reviewStatus: string;
        rows: Array<{ id: string; prompt: string; expectedFamily: string | null }>;
      }
      assert.equal(doc.reviewStatus, 'reviewed', 'the fixtures were operator-reviewed')
      for (const row of doc.rows) {
        const decision = classifyTaskShape(row.prompt, patterns)
        assert.equal(decision.family, row.expectedFamily, split + ' ' + row.id + ' -> ' + JSON.stringify(decision))
      }
    }
  })
})
