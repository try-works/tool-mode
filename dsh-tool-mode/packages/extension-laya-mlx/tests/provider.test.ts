/** Basic contract tests for the MLX Laya extension (no model call needed). */
import { describe, it } from 'node:test'
import assert from 'node:assert/strict'

import extension from '../src/index.ts'

function context() {
  return {
    extensionId: '@try-works/extension-laya-mlx',
    extensionVersion: '0.1.0',
    activationGeneration: 1,
    storage: { directory: '', async read() { return undefined }, async write() { /* no-op */ } },
    logger: { log: () => { /* silent */ } },
    signal: new AbortController().signal,
    configuration: {},
  }
}

describe('extension-laya-mlx provider surface', () => {
  it('inspect reports the mlx decision backend as prepared-cold', async () => {
    const instance = await (extension as any).create(context())
    const provider = await instance.createProvider({ modelId: 'laya-mlx' })
    const inspection = await provider.inspect(new AbortController().signal)
    assert.equal(inspection.readiness, 'prepared-cold')
    assert.ok(inspection.features.includes('mlx'))
  })

  it('refuses an unknown modelId', async () => {
    const instance = await (extension as any).create(context())
    await assert.rejects(() => instance.createProvider({ modelId: 'nope' }), /laya-mlx/)
  })

  it('refuses an unknown implementation without calling the model', async () => {
    const instance = await (extension as any).create(context())
    const provider = await instance.createProvider({ modelId: 'laya-mlx' })
    const ac = new AbortController()
    await assert.rejects(
      () => provider.invoke({ implementationId: 'nope', input: {}, context: { signal: ac.signal } }),
      /does not implement|implements/,
    )
  })
})