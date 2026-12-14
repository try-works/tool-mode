/**
 * R25 blind expected-vs-observed comparison (pure helpers, no writes).
 *
 * WHY THIS EXISTS
 *   The R25 probe records what the speech/vision tools RETURNED. Whether those outputs are
 *   CORRECT is a separate judgement, made against operator-authored BLIND ground truth
 *   (`*.expected.json` with reviewedAt/reviewer/blind). This module is that judgement:
 *   it compares observed text to expected text with a caller-supplied threshold and never
 *   invents one.
 *
 * WHAT IT REFUSES TO DO
 *   - No default threshold. `minOverlap` is required; absent, non-finite, or outside [0,1]
 *     blocks the whole run. A borrowed constant would be an invented acceptance bar.
 *   - No pass without provenance: an expected file must carry a parseable `reviewedAt`, a
 *     non-empty `reviewer`, and `blind: true`. A non-blind file means the labeller saw the
 *     output, which is the failure mode blinding exists to prevent.
 *   - No pass without an observed call. A fixture whose tool produced nothing is a FAIL of
 *     that fixture, never a silent skip.
 *   - No reading of the real expected files by tests: this module takes paths, and the suite
 *     hands it synthetic temp files.
 *
 * STATUS VOCABULARY (recorded, never inferred later)
 *   PASS     every expected fixture's observed text cleared the caller's threshold
 *   FAIL     a fixture was measurable but below the threshold (or its call was missing/empty)
 *   BLOCKED  the baseline, an expected file, its blind provenance, or the threshold is
 *            missing or invalid; BLOCKED outranks FAIL because a missing precondition must
 *            never be reported as a product defect
 *
 * @module scripts/lib/speech-vision-compare
 */

/* oxlint-disable anti-slop/no-runtime-typeof, anti-slop/no-unsafe-dictionary-type, anti-slop/no-unknown-parameters -- SAFETY: this module is the comparison boundary for untyped JSON (a recorded baseline and operator-authored expected files); every field is validated before it is used, and an unvalidated field is never narrowed. */

import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'

/** The file suffix the operator's blind ground truth uses. */
export const EXPECTED_FILE_SUFFIX = '.expected.json'

/**
 * Which comparison a tool's output takes.
 *
 * `transcript`/`description` compare normalized token F1 against the expected text;
 * `ocr` compares expected LINE containment, because an OCR string's value is the set of
 * lines it read, not a fluent sentence.
 */
export const TOOL_COMPARISON = {
  stt_transcribe: 'transcript',
  describe_image: 'description',
  mirage_describe: 'description',
  mirage_ocr: 'ocr',
}

/** Lowercase word tokens; punctuation is a separator, not evidence. */
export function normalizeTokens(text) {
  return String(text ?? '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(token => token.length > 0)
}

/** Lowercase, whitespace-collapsed text for containment checks. */
export function normalizeText(text) {
  return String(text ?? '').toLowerCase().replace(/\s+/g, ' ').trim()
}

/**
 * Multiset token F1 between the expected and the observed text.
 *
 * F1 (not plain intersection) so a verbose observation cannot win by padding, and a short one
 * cannot win by omission. Identical multisets give exactly 1; disjoint multisets give 0.
 * @param {string} expectedText
 * @param {string} observedText
 * @returns {number} F1 in [0,1].
 */
export function tokenOverlap(expectedText, observedText) {
  const expected = normalizeTokens(expectedText)
  const observed = normalizeTokens(observedText)
  if (expected.length === 0 && observed.length === 0) return 0
  if (expected.length === 0 || observed.length === 0) return 0
  const expectedCounts = new Map()
  for (const token of expected) expectedCounts.set(token, (expectedCounts.get(token) ?? 0) + 1)
  let matched = 0
  for (const token of observed) {
    const remaining = expectedCounts.get(token) ?? 0
    if (remaining > 0) {
      matched += 1
      expectedCounts.set(token, remaining - 1)
    }
  }
  return (2 * matched) / (expected.length + observed.length)
}

/** Every string leaf of a JSON value, depth-bounded, for structured tool outputs. */
function stringLeaves(value, depth = 0) {
  if (depth > 6 || value === null || value === undefined) return []
  if (typeof value === 'string') return [value]
  if (typeof value === 'number' || typeof value === 'boolean') return []
  if (Array.isArray(value)) return value.flatMap(entry => stringLeaves(entry, depth + 1))
  if (typeof value === 'object') return Object.values(value).flatMap(entry => stringLeaves(entry, depth + 1))
  return []
}

/**
 * The observed text for one tool result.
 *
 * Each tool has a documented extraction; an unknown tool falls back to its string leaves so a
 * new tool is still compared on SOMETHING rather than silently scoring 0.
 * @param {string} toolName
 * @param {unknown} result
 * @returns {string}
 */
export function observedTextFor(toolName, result) {
  if (result === null || result === undefined) return ''
  if (typeof result === 'string') return result
  if (typeof result !== 'object') return ''
  if (toolName === 'stt_transcribe' && typeof result.text === 'string') return result.text
  if (toolName === 'describe_image' && typeof result.description === 'string') return result.description
  if (toolName === 'mirage_ocr') {
    if (typeof result.text === 'string') return result.text
    if (Array.isArray(result.text)) {
      return result.text
        .map(entry => (entry !== null && typeof entry === 'object' && typeof entry.string === 'string' ? entry.string : ''))
        .filter(line => line.length > 0)
        .join('\n')
    }
    return ''
  }
  return stringLeaves(result).join(' ')
}

/** The expected text of a blind fixture document. */
export function expectedTextFor(document) {
  const body = document !== null && typeof document === 'object' ? document.expected : undefined
  if (typeof body === 'string') return body
  if (body === null || typeof body !== 'object') return ''
  if (typeof body.text === 'string') return body.text
  for (const key of ['phrases', 'labels', 'lines']) {
    if (Array.isArray(body[key])) {
      const values = body[key].filter(entry => typeof entry === 'string')
      if (values.length > 0) return values.join(' ')
    }
  }
  return ''
}

/** The expected lines of an OCR fixture document (empty when it declares none). */
export function expectedLinesFor(document) {
  const body = document !== null && typeof document === 'object' ? document.expected : undefined
  if (body === null || typeof body !== 'object') return []
  if (Array.isArray(body.lines)) return body.lines.filter(entry => typeof entry === 'string')
  return []
}

/**
 * The fraction of expected lines present in the observed text.
 * @param {readonly string[]} lines
 * @param {string} observedText
 * @returns {number} in [0,1]; 0 when no line is expected.
 */
export function lineContainment(lines, observedText) {
  if (lines.length === 0) return 0
  const haystack = normalizeText(observedText)
  const found = lines.filter(line => {
    const needle = normalizeText(line)
    return needle.length > 0 && haystack.includes(needle)
  })
  return found.length / lines.length
}

/** Provenance defects in one expected document; empty when it is usable. */
export function provenanceIssues(document, fileName) {
  const issues = []
  if (document === null || typeof document !== 'object' || Array.isArray(document)) {
    return [fileName + ' is not a JSON object']
  }
  if (typeof document.fixture !== 'string' || document.fixture.trim().length === 0) {
    issues.push(fileName + ' has no non-empty "fixture"')
  }
  if (typeof document.reviewedAt !== 'string' || Number.isNaN(Date.parse(document.reviewedAt))) {
    issues.push(fileName + ' has no parseable "reviewedAt"')
  }
  if (typeof document.reviewer !== 'string' || document.reviewer.trim().length === 0) {
    issues.push(fileName + ' has no non-empty "reviewer"')
  }
  if (document.blind !== true) {
    issues.push(fileName + ' is not blind (blind must be true): the labeller may have seen the output')
  }
  return issues
}

/** The threshold verdict: valid in [0,1], or a named reason it is not. */
function thresholdIssue(minOverlap) {
  if (typeof minOverlap !== 'number' || !Number.isFinite(minOverlap)) {
    return '--min-overlap is required and must be a finite number in [0,1]; this comparison has no default'
  }
  if (minOverlap < 0 || minOverlap > 1) {
    return '--min-overlap must be in [0,1]; observed ' + String(minOverlap)
  }
  return undefined
}

/** Read and parse a JSON file, reporting rather than throwing. */
function readJson(path) {
  try {
    return { ok: true, value: JSON.parse(readFileSync(path, 'utf8')) }
  } catch (error) {
    return { ok: false, reason: error instanceof Error ? error.message : String(error) }
  }
}

/** The baseline calls keyed by fixture id. */
function callsByFixture(baseline) {
  const calls = baseline !== null && typeof baseline === 'object'
    && baseline.observed !== null && typeof baseline.observed === 'object'
    && Array.isArray(baseline.observed.calls) ? baseline.observed.calls : []
  const byFixture = new Map()
  for (const call of calls) {
    if (call === null || typeof call !== 'object' || typeof call.fixture !== 'string') continue
    const existing = byFixture.get(call.fixture) ?? []
    existing.push(call)
    byFixture.set(call.fixture, existing)
  }
  return byFixture
}

/** Pick the observed call to compare for one expected document. */
function pickCall(calls, document) {
  if (calls === undefined) return undefined
  const lines = expectedLinesFor(document)
  const order = lines.length > 0
    ? ['mirage_ocr']
    : document.kind === 'audio' ? ['stt_transcribe'] : ['describe_image', 'mirage_describe']
  for (const toolName of order) {
    const found = calls.find(call => call.toolName === toolName)
    if (found !== undefined) return found
  }
  return calls[0]
}

/**
 * Compare a recorded baseline against blind expected files.
 *
 * @param {object} options
 * @param {string} options.baselinePath - the probe artifact to judge.
 * @param {string} options.expectedDir - directory of operator `*.expected.json` files.
 * @param {number} options.minOverlap - REQUIRED threshold in [0,1]; no default exists.
 * @returns {{status: string, threshold: number|undefined, fixtures: object[], blockedReasons: string[], failures: string[]}}
 */
export function compareRuns(options) {
  const blockedReasons = []
  const failures = []
  const fixtures = []
  const threshold = options === null || typeof options !== 'object' ? undefined : options.minOverlap

  // 1. The threshold FIRST: without it nothing is measurable, and defaulting would be invented.
  const badThreshold = thresholdIssue(threshold)
  if (badThreshold !== undefined) {
    return { status: 'BLOCKED', threshold: undefined, fixtures, blockedReasons: [badThreshold], failures }
  }

  const baselinePath = options.baselinePath
  const expectedDir = options.expectedDir

  // 2. The baseline.
  let baseline
  if (typeof baselinePath !== 'string' || !existsSync(baselinePath)) {
    blockedReasons.push('the baseline is missing at ' + String(baselinePath) + '; run scripts/probe-speech-vision.mjs first')
  } else {
    const parsed = readJson(baselinePath)
    if (parsed.ok !== true) blockedReasons.push('the baseline is not readable JSON: ' + String(parsed.reason))
    else {
      baseline = parsed.value
      // A non-PASS probe means its calls are absent or failed; judging an empty set would
      // turn a BLOCKED baseline into a fabricated FAIL/PASS. Block instead.
      if (baseline === null || typeof baseline !== 'object' || baseline.status !== 'PASS') {
        const recorded = baseline === null || typeof baseline !== 'object' ? 'unknown' : String(baseline.status)
        blockedReasons.push('the baseline status is ' + recorded + ' (not PASS); run scripts/probe-speech-vision.mjs successfully before comparing')
      }
    }
  }

  // 3. The expected directory and its files.
  const documents = []
  if (typeof expectedDir !== 'string' || !existsSync(expectedDir)) {
    blockedReasons.push('the expected directory is missing at ' + String(expectedDir) + '; no expected file means BLOCKED, never a pass')
  } else {
    let entries = []
    try {
      entries = readdirSync(expectedDir).filter(name => name.endsWith(EXPECTED_FILE_SUFFIX)).sort()
    } catch (error) {
      blockedReasons.push('the expected directory could not be read: ' + (error instanceof Error ? error.message : String(error)))
    }
    if (entries.length === 0) {
      blockedReasons.push('no ' + EXPECTED_FILE_SUFFIX + ' files exist in ' + expectedDir + '; an expected file must be reviewed before any acceptance')
    }
    const seenFixtures = new Set()
    for (const name of entries) {
      const path = join(expectedDir, name)
      const parsed = readJson(path)
      if (parsed.ok !== true) {
        blockedReasons.push(name + ' is not readable JSON: ' + String(parsed.reason))
        continue
      }
      const issues = provenanceIssues(parsed.value, name)
      if (issues.length > 0) {
        blockedReasons.push(...issues)
        continue
      }
      if (seenFixtures.has(parsed.value.fixture)) {
        blockedReasons.push('two expected files name the same fixture ' + JSON.stringify(parsed.value.fixture))
        continue
      }
      seenFixtures.add(parsed.value.fixture)
      documents.push({ name, path, document: parsed.value })
    }
  }

  // 4. Per-fixture comparison (only when the run is not already blocked).
  if (blockedReasons.length === 0) {
    const byFixture = callsByFixture(baseline)
    for (const entry of documents) {
      const document = entry.document
      const lines = expectedLinesFor(document)
      const call = pickCall(byFixture.get(document.fixture), document)
      const row = { fixture: document.fixture, expectedFile: entry.name, kind: document.kind ?? null, tool: null, overlap: 0, status: 'FAIL', detail: '' }
      if (call === undefined) {
        row.detail = 'the baseline records no call for this fixture'
        failures.push(row.fixture + ': ' + row.detail)
        fixtures.push(row)
        continue
      }
      row.tool = String(call.toolName)
      if (call.ok !== true) {
        row.detail = 'the recorded call failed: ' + String(call.error)
        failures.push(row.fixture + ': ' + row.detail)
        fixtures.push(row)
        continue
      }
      const observedText = observedTextFor(call.toolName, call.result)
      if (observedText.trim().length === 0) {
        row.detail = 'the recorded call returned no text'
        failures.push(row.fixture + ': ' + row.detail)
        fixtures.push(row)
        continue
      }
      const comparison = lines.length > 0 ? 'ocr' : (TOOL_COMPARISON[call.toolName] ?? 'transcript')
      row.comparison = comparison
      row.overlap = comparison === 'ocr'
        ? lineContainment(lines, observedText)
        : tokenOverlap(expectedTextFor(document), observedText)
      row.overlap = Math.round(row.overlap * 10000) / 10000
      const cleared = row.overlap >= threshold
      row.status = cleared ? 'PASS' : 'FAIL'
      row.detail = comparison === 'ocr'
        ? 'OCR line containment ' + String(row.overlap) + ' vs threshold ' + String(threshold)
        : 'token F1 ' + String(row.overlap) + ' vs threshold ' + String(threshold)
      if (!cleared) failures.push(row.fixture + ': ' + row.detail)
      fixtures.push(row)
    }
  }

  const status = blockedReasons.length > 0 ? 'BLOCKED' : failures.length > 0 ? 'FAIL' : 'PASS'
  return { status, threshold, baselinePath, expectedDir, fixtures, blockedReasons, failures }
}
