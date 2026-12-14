/**
 * R26: the CLOSED, versioned synthesized-rule registry.
 *
 * JSON Schema alone does not imply arithmetic/uniqueness invariants: a schema can declare a
 * counts object without declaring that its values sum to a sibling total. This module does
 * NOT infer from schema; it matches a small table of NAMED SHAPES, each with an explicit
 * machine-checkable truth condition on (input, output). An unrecognized shape gets only the
 * generic schema_valid rule (or no rule when no output schema is declared).
 *
 * @module artifact-invariant
 */

/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-runtime-typeof, anti-slop/no-unsafe-dictionary-type, anti-slop/no-shape-in-symbol-names, anti-slop/require-safety-comment-for-type-assertion -- SAFETY: this module is the declared-shape/JSON-value boundary; every node and output is narrowed by the predicates below. "shape" is the plan's R26 domain term. */

/** Registry version; adding a shape is a reviewed code change with its own truth-table row. */
export const INVARIANT_REGISTRY_VERSION = 1

/** The five named shapes, in resolution order (specific first, schema_valid last). */
export const INVARIANT_SHAPES = [
  'counts_total',
  'rows_per_input',
  'schema_valid',
  'labels_in_enum',
  'probability_sum_one',
] as const

/** One registry shape name. */
export type InvariantShapeName = typeof INVARIANT_SHAPES[number]

/** The JSON Schema subset the registry inspects (never a general inference engine). */
export interface JsonSchemaNode {
  readonly type?: string
  readonly required?: readonly string[]
  readonly properties?: Readonly<Record<string, JsonSchemaNode>>
  readonly items?: JsonSchemaNode
  readonly additionalProperties?: JsonSchemaNode | boolean
  readonly enum?: readonly unknown[]
  readonly minimum?: number
  readonly maximum?: number
  readonly uniqueItems?: boolean
  readonly uniqueLabels?: boolean
}

/** The declared facts the registry resolves against. */
export interface ArtifactShapeDeclaration {
  readonly outputSchema?: JsonSchemaNode
  readonly inputSchema?: JsonSchemaNode
  readonly perItem?: boolean
}

/** The host validator injected for schema_valid (never a second schema engine here). */
export type InvariantSchemaValidator = (schema: JsonSchemaNode, value: unknown) => boolean

/** The truth-condition context. */
export interface InvariantCheckContext {
  readonly input: unknown
  readonly output: unknown
  readonly validate: InvariantSchemaValidator
}

/** One resolved invariant. */
export interface ArtifactInvariant {
  readonly id: InvariantShapeName
  /** The digest text for `Rule: ...`. */
  describe(): string
  /** The machine-checked truth condition. */
  check(context: InvariantCheckContext): boolean
}

function propertiesOf(schema: JsonSchemaNode | undefined): Readonly<Record<string, JsonSchemaNode>> {
  return schema?.properties ?? {}
}

function requiredOf(schema: JsonSchemaNode | undefined): readonly string[] {
  return schema?.required ?? []
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isInteger(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value)
}

function isIntegerSchema(node: JsonSchemaNode | undefined): boolean {
  return node?.type === 'integer'
}

/** A first array-typed input property (declaration order). */
function firstArrayInput(inputSchema: JsonSchemaNode | undefined): string | undefined {
  for (const [name, node] of Object.entries(propertiesOf(inputSchema))) {
    if (node.type === 'array') return name
  }
  return undefined
}

/** The rows/items property the output declares. */
function rowsProperty(schema: JsonSchemaNode | undefined): { readonly name: string; readonly node: JsonSchemaNode } | undefined {
  const properties = propertiesOf(schema)
  for (const name of ['rows', 'items']) {
    const node = properties[name]
    if (node?.type === 'array') return { name, node }
  }
  return undefined
}

/** The label property and its declared enum, top-level first then row items. */
function labelEnum(schema: JsonSchemaNode | undefined): { readonly top: boolean; readonly labels: readonly unknown[] } | undefined {
  const top = propertiesOf(schema)['label']
  if (top?.enum !== undefined) return { top: true, labels: top.enum }
  const rows = rowsProperty(schema)
  const label = rows === undefined ? undefined : propertiesOf(rows.node.items)['label']
  if (label?.enum !== undefined) return { top: false, labels: label.enum }
  return undefined
}

/** The probabilities node when it declares 0..1 bounds on its values. */
function probabilityNode(schema: JsonSchemaNode | undefined): JsonSchemaNode | undefined {
  const node = propertiesOf(schema)['probabilities']
  if (node === undefined) return undefined
  if (node.type === 'array') {
    const items = node.items
    if (items?.type === 'number' && items.minimum === 0 && items.maximum === 1) return node
    return undefined
  }
  if (node.type === 'object') {
    const values = node.additionalProperties
    if (typeof values === 'object' && values !== null
      && values.type === 'number' && values.minimum === 0 && values.maximum === 1) return node
  }
  return undefined
}

/** Numeric values of an array/object probabilities payload. */
function probabilityValues(value: unknown): number[] | undefined {
  if (Array.isArray(value)) {
    return value.every(isIntegerOrNumber) ? value as number[] : undefined
  }
  if (isObject(value)) {
    const numbers = Object.values(value)
    return numbers.every(isIntegerOrNumber) ? numbers as number[] : undefined
  }
  return undefined
}

function isIntegerOrNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function sumIsOne(values: readonly number[]): boolean {
  return Math.abs(values.reduce((sum, value) => sum + value, 0) - 1) <= 1e-6
}

/**
 * Resolve the invariant for a declared shape.
 *
 * Resolution is the closed registry, never schema inference: specific shapes win in table
 * order, and schema_valid is the last row (any declared output schema). A bare counts object
 * without a paired total matches nothing specific; no declared output schema yields no rule.
 * @param shape - the declared output/input schemas and flags.
 * @returns the invariant, or undefined when the registry has no shape for it.
 */
export function resolveInvariant(shape: ArtifactShapeDeclaration): ArtifactInvariant | undefined {
  const outputSchema = shape.outputSchema
  if (outputSchema === undefined) return undefined
  const properties = propertiesOf(outputSchema)
  const required = requiredOf(outputSchema)

  const counts = properties['counts']
  const total = properties['total']
  if (required.includes('counts') && required.includes('total')
    && counts?.type === 'object' && isIntegerSchema(total)) {
    return {
      id: 'counts_total',
      describe: () => 'the counts must sum exactly to total',
      check: ({ output }) => {
        if (!isObject(output)) return false
        const countsValue = output['counts']
        const totalValue = output['total']
        if (!isObject(countsValue) || !isInteger(totalValue)) return false
        const values = Object.values(countsValue)
        return values.length > 0 && values.every(isInteger)
          && values.reduce((sum, value) => sum + value, 0) === totalValue
      },
    }
  }

  const rows = rowsProperty(outputSchema)
  const inputField = firstArrayInput(shape.inputSchema)
  if (rows !== undefined && inputField !== undefined
    && (shape.perItem === true || required.includes(rows.name))) {
    return {
      id: 'rows_per_input',
      describe: () => 'one output row per input item, each row a non-null object',
      check: ({ input, output }) => {
        if (!isObject(input) || !isObject(output)) return false
        const inputValue = input[inputField]
        const rowsValue = output[rows.name]
        if (!Array.isArray(inputValue) || !Array.isArray(rowsValue)) return false
        return rowsValue.length === inputValue.length
          && rowsValue.every(row => isObject(row))
      },
    }
  }

  const labels = labelEnum(outputSchema)
  if (labels !== undefined) {
    const rowsNode = rowsProperty(outputSchema)?.node
    const distinctRequired = rowsNode?.uniqueItems === true || outputSchema.uniqueLabels === true
    return {
      id: 'labels_in_enum',
      describe: () => distinctRequired
        ? 'every label must be one of the declared labels, and labels must be distinct'
        : 'every label must be one of the declared labels',
      check: ({ output }) => {
        if (!isObject(output)) return false
        const values: unknown[] = []
        if (labels.top) {
          values.push(output['label'])
        } else {
          const rowsValue = output[rowsProperty(outputSchema)?.name ?? 'rows']
          if (!Array.isArray(rowsValue)) return false
          for (const row of rowsValue) {
            if (!isObject(row)) return false
            values.push(row['label'])
          }
        }
        if (!values.every(value => labels.labels.includes(value))) return false
        return !distinctRequired || new Set(values).size === values.length
      },
    }
  }

  if (probabilityNode(outputSchema) !== undefined) {
    return {
      id: 'probability_sum_one',
      describe: () => 'the declared probabilities must sum to 1 (within 1e-6)',
      check: ({ output }) => {
        if (!isObject(output)) return false
        const values = probabilityValues(output['probabilities'])
        if (values === undefined) return false
        return values.every(value => value >= 0 && value <= 1) && sumIsOne(values)
      },
    }
  }

  /**
   * R26 rule: a counts-shaped declaration WITHOUT the paired total gets NO rule. Falling
   * through to schema_valid would render an invariant for a shape whose arithmetic claim is
   * exactly what is missing; the plan says omit rather than guess.
   */
  if (properties['counts'] !== undefined) return undefined

  return {
    id: 'schema_valid',
    describe: () => 'the output must satisfy the declared schema',
    check: ({ output, validate }) => validate(outputSchema, output),
  }
}
