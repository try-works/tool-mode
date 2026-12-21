/**
 * Compatibility access to the host tool registry listing.
 *
 * The 0.2.x host exposes ctx.tools.schemas(); the 0.3.x host renamed it to
 * getAll() (a listing of tool definitions with name/description/parameters).
 * This shim reads whichever the mounted host has.
 */
export interface ToolSchemaListing {
  readonly name: string
  readonly description: string
  readonly parameters: Readonly<Record<string, unknown>>
}

export function listToolSchemas(tools: unknown): readonly ToolSchemaListing[] {
  const t = tools as { schemas?: () => readonly ToolSchemaListing[]; getAll?: () => readonly ToolSchemaListing[] } | undefined
  if (t !== undefined && typeof t.schemas === 'function') return t.schemas()
  if (t !== undefined && typeof t.getAll === 'function') return t.getAll()
  return []
}

export function toolSchemas(ctx: { readonly tools?: unknown }): readonly ToolSchemaListing[] {
  return listToolSchemas(ctx.tools)
}
