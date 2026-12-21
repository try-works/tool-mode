/** The host tool-registry listing shim: 0.2.x schemas() → 0.3.x getAll(). */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import { listToolSchemas, toolSchemas } from '../src/tools-registry-compat.ts'

const listing = [{ name: 'a', description: 'A', parameters: {} }]

describe('tools-registry-compat', () => {
  it('uses ctx.tools.schemas() when the 0.2.x host exposes it', () => {
    assert.deepEqual(listToolSchemas({ schemas: () => listing }), listing)
  })

  it('falls back to getAll() on the 0.3.x host', () => {
    assert.deepEqual(listToolSchemas({ getAll: () => listing }), listing)
  })

  it('returns an empty listing when neither method exists', () => {
    assert.deepEqual(listToolSchemas(undefined), [])
    assert.deepEqual(listToolSchemas({}), [])
  })

  it('reads the registry from a context object', () => {
    assert.deepEqual(toolSchemas({ tools: { schemas: () => listing } }), listing)
    assert.deepEqual(toolSchemas({ tools: { getAll: () => listing } }), listing)
  })
})