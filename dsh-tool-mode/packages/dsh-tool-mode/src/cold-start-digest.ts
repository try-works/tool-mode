/**
 * R26: the cold-start structural digest.
 *
 * With no authored artifacts and no usage, the digest still carries day-one value: the
 * catalog-by-capability line (R16), the deterministic R23 routing hint, and at most one
 * synthesized `Rule:` clause from the closed invariant registry. It never renders an empty
 * "Use X" line, usage counters, or a starter artifact set.
 *
 * @module cold-start-digest
 */

/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-runtime-typeof, anti-slop/no-shape-in-symbol-names, anti-slop/require-safety-comment-for-type-assertion -- SAFETY: this module renders only already-validated digest inputs; "shape" is the plan's R26 domain term. */

import {
  resolveInvariant,
  type ArtifactShapeDeclaration,
  type JsonSchemaNode,
} from './artifact-invariant.ts'

/** The directive digest's overall ceiling. */
export const COLD_START_MAX_CHARS = 1000
/** The directive digest's line ceiling. */
export const COLD_START_MAX_LINES = 6
/** The Rule clause budget (R13/R26: the rule survives the clause budget). */
export const RULE_CLAUSE_MAX_CHARS = 240

/** What the structural layer knows on day one. */
export interface ColdStartDigestInput {
  /** The R16 catalog-by-capability line; empty contributes nothing. */
  readonly catalogLine: string
  /** The deterministic R23 tier-1 hint, when it routed. */
  readonly route?: { readonly family: string; readonly tool: string } | undefined
  /**
   * The artifact shape whose invariant may be synthesized. `knownFailure` is rendered ONLY
   * when no invariant resolves (E48 prefers the invariant over the failure list).
   */
  readonly artifact?: {
    readonly inputSchema?: ArtifactShapeDeclaration['inputSchema']
    readonly outputSchema?: ArtifactShapeDeclaration['outputSchema']
    readonly perItem?: boolean
    readonly knownFailure?: string | undefined
  } | undefined
}

function oneLine(text: string): string {
  return text.replace(/\s+/g, ' ').trim()
}

function truncate(text: string, max: number): string {
  const normalized = oneLine(text)
  if (normalized.length <= max) return normalized
  return normalized.slice(0, Math.max(0, max - 1)).replace(/\s+$/, '') + '…'
}

/**
 * Render the structural day-one digest.
 *
 * Lines: catalog capability, one routing hint, at most one Rule (or the known failure when
 * no invariant resolves), and the "no usage yet" evidence wording. Empty when the structural
 * layer has nothing to say (never an empty directive).
 * @param input - catalog line, optional route, optional artifact shape.
 * @returns the bounded digest text, or an empty string.
 */
export function buildColdStartDigest(input: ColdStartDigestInput): string {
  const lines: string[] = []
  const catalog = oneLine(input.catalogLine)
  if (catalog.length > 0) lines.push(truncate(catalog, COLD_START_MAX_CHARS))
  if (input.route !== undefined) {
    lines.push('Task shape: ' + truncate(input.route.family, 40) + ' — try ' + truncate(input.route.tool, 60) + ' first.')
  }
  let declaration: {
    inputSchema?: JsonSchemaNode
    outputSchema?: JsonSchemaNode
    perItem?: boolean
  } | undefined
  if (input.artifact !== undefined) {
    declaration = {}
    if (input.artifact.inputSchema !== undefined) declaration.inputSchema = input.artifact.inputSchema
    if (input.artifact.outputSchema !== undefined) declaration.outputSchema = input.artifact.outputSchema
    if (input.artifact.perItem !== undefined) declaration.perItem = input.artifact.perItem
  }
  const invariant = declaration === undefined ? undefined : resolveInvariant(declaration)
  if (invariant !== undefined) {
    lines.push('Rule: ' + truncate(invariant.describe(), RULE_CLAUSE_MAX_CHARS))
  } else if (input.artifact?.knownFailure !== undefined && oneLine(input.artifact.knownFailure).length > 0) {
    lines.push('Known failure: ' + truncate(input.artifact.knownFailure, RULE_CLAUSE_MAX_CHARS))
  }
  if (lines.length === 0) return ''
  lines.push('Evidence: no usage yet.')
  const bounded = lines.slice(0, COLD_START_MAX_LINES)
  let text = bounded.join('\n')
  while (text.length > COLD_START_MAX_CHARS && bounded.length > 1) {
    bounded.pop()
    text = bounded.join('\n')
  }
  return text.length > COLD_START_MAX_CHARS ? truncate(text, COLD_START_MAX_CHARS) : text
}
