/**
 * R23 tier-1 task-shape pattern registry.
 *
 * The mapping lives in the committed `config/task-shape-patterns.json` and is reviewed like
 * the decision thresholds: the loader REFUSES an unreviewed file (status, reviewedAt, or
 * version 0) and returns a named blocked outcome; it never substitutes a default mapping.
 * Tests use temp reviewed copies; the committed file stays PROPOSED.
 *
 * @module task-shape-patterns
 */

/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-runtime-typeof, anti-slop/no-unsafe-dictionary-type, anti-slop/no-shape-in-symbol-names, anti-slop/require-safety-comment-for-type-assertion -- SAFETY: this module is the persisted JSON boundary; each field is validated before it is narrowed into TaskShapePatterns. "task shape" is the plan's R23 domain term, not a structural descriptor. */

import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

/** The fixed R23 task-family taxonomy (the plan's eight families). */
export const TASK_SHAPE_FAMILIES = [
  'language',
  'extraction',
  'rerank',
  'embedding',
  'transcription',
  'vision',
  'judgment',
  'planning',
] as const

/** One task family from the fixed taxonomy. */
export type TaskShapeFamily = typeof TASK_SHAPE_FAMILIES[number]

/** One ordered tier-1 rule: a family plus positive and negative regex cues. */
export interface TaskShapeRule {
  readonly id: string
  readonly family: TaskShapeFamily
  readonly cues: readonly string[]
  readonly negatives: readonly string[]
}

/** A reviewed, versioned tier-1 mapping. */
export interface TaskShapePatterns {
  readonly version: number
  readonly reviewedAt: string
  readonly status: 'reviewed'
  readonly rules: readonly TaskShapeRule[]
}

/** The named reasons the mapping is refused. */
export type TaskShapePatternsBlockedCode =
  | 'PATTERNS_UNREADABLE'
  | 'PATTERNS_INVALID'
  | 'PATTERNS_NOT_REVIEWED'

/** A refused mapping: a named reason with no rules. */
export interface TaskShapePatternsBlocked {
  readonly status: 'blocked'
  readonly code: TaskShapePatternsBlockedCode
  readonly message: string
}

/** The loader outcome: reviewed rules, or a named refusal. */
export type TaskShapePatternsOutcome =
  | { readonly status: 'loaded'; readonly patterns: TaskShapePatterns }
  | TaskShapePatternsBlocked

/** The committed mapping (PROPOSED until an operator reviews it). */
export const DEFAULT_TASK_SHAPE_PATTERNS_PATH = fileURLToPath(
  new URL('../config/task-shape-patterns.json', import.meta.url),
)

/** Whether a string names a family in the fixed taxonomy. */
export function isTaskShapeFamily(value: string): value is TaskShapeFamily {
  return (TASK_SHAPE_FAMILIES as readonly string[]).includes(value)
}

function blocked(
  code: TaskShapePatternsBlockedCode,
  message: string,
): TaskShapePatternsBlocked {
  return { status: 'blocked', code, message }
}

/** Compile one regex, reporting the invalid pattern by value (never throwing). */
function compile(pattern: string): RegExp | undefined {
  try {
    return new RegExp(pattern, 'i')
  } catch {
    return undefined
  }
}

/**
 * Parse a rules array, refusing anything malformed.
 * @param value - the untrusted `rules` field.
 * @returns the narrowed rules, or a message naming the first defect.
 */
function parseRules(value: unknown): { readonly rules: TaskShapeRule[] } | { readonly issue: string } {
  if (!Array.isArray(value) || value.length === 0) return { issue: 'rules must be a non-empty array' }
  const rules: TaskShapeRule[] = []
  for (const [index, entry] of value.entries()) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) {
      return { issue: 'rule #' + String(index + 1) + ' must be an object' }
    }
    const record = entry as Record<string, unknown>
    const id = record['id']
    const family = record['family']
    const cues = record['cues']
    const negatives = record['negatives']
    if (typeof id !== 'string' || id.trim().length === 0) {
      return { issue: 'rule #' + String(index + 1) + ' must have a non-empty id' }
    }
    if (typeof family !== 'string' || !isTaskShapeFamily(family)) {
      return { issue: 'rule ' + id + ' has an unknown family' }
    }
    if (!Array.isArray(cues) || cues.length === 0 || !cues.every(cue => typeof cue === 'string' && cue.length > 0)) {
      return { issue: 'rule ' + id + ' must have at least one non-empty cue' }
    }
    if (!Array.isArray(negatives) || !negatives.every(negative => typeof negative === 'string' && negative.length > 0)) {
      return { issue: 'rule ' + id + ' negatives must be strings' }
    }
    for (const pattern of [...cues, ...negatives]) {
      if (compile(pattern) === undefined) return { issue: 'rule ' + id + ' has an invalid regex: ' + pattern }
    }
    rules.push({ id, family, cues: cues as string[], negatives: negatives as string[] })
  }
  return { rules }
}

/**
 * Load a task-shape mapping, refusing an unreviewed or malformed file.
 * @param filePath - the JSON file; defaults to this package's committed proposal.
 * @returns the reviewed patterns, or a named blocked outcome.
 */
export function loadTaskShapePatterns(
  filePath: string = DEFAULT_TASK_SHAPE_PATTERNS_PATH,
): TaskShapePatternsOutcome {
  let raw: string
  try {
    raw = readFileSync(filePath, 'utf8')
  } catch (cause) {
    return blocked('PATTERNS_UNREADABLE', 'the task-shape patterns file cannot be read: '
      + (cause instanceof Error ? cause.message : String(cause)))
  }
  let document: unknown
  try {
    document = JSON.parse(raw)
  } catch (cause) {
    return blocked('PATTERNS_UNREADABLE', 'the task-shape patterns file is not valid JSON: '
      + (cause instanceof Error ? cause.message : String(cause)))
  }
  if (typeof document !== 'object' || document === null || Array.isArray(document)) {
    return blocked('PATTERNS_INVALID', 'the task-shape patterns file must be a JSON object')
  }
  const record = document as Record<string, unknown>
  const reviewedAt = record['reviewedAt']
  const version = record['version']
  if (record['status'] !== 'reviewed'
    || typeof reviewedAt !== 'string' || reviewedAt.trim().length === 0
    || typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return blocked(
      'PATTERNS_NOT_REVIEWED',
      'the task-shape patterns are not reviewed (status ' + String(record['status'])
        + ', version ' + String(version) + ', reviewedAt ' + String(reviewedAt)
        + '); R23 tier 1 abstains rather than routing on a proposal',
    )
  }
  const parsed = parseRules(record['rules'])
  if ('issue' in parsed) return blocked('PATTERNS_INVALID', parsed.issue)
  return {
    status: 'loaded',
    patterns: { version, reviewedAt, status: 'reviewed', rules: parsed.rules },
  }
}
