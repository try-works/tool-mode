/**
 * M1a — tool_mode_describe contract attribution (plan M0 finding, task-112).
 *
 * The live decision_* tools are EXTENSION-LOCAL contracts, but discovery
 * publishes the built-in standard contract because a name-keyed host fact map
 * is consulted before the extension's declared facts. This suite registers an
 * extension tool whose manifest declares a local contract and asserts describe
 * reports THAT contract, while a host-registered tool keeps its built-in facts.
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-conditional-empty-object-spread, anti-slop/no-unknown-parameters, anti-slop/no-unknown-returns, anti-slop/no-unsafe-dictionary-type, anti-slop/no-runtime-typeof -- SAFETY: this suite reads tool results and manifests at the registry boundary; values are cast to the declared row shape under test, and the manifest/package JSON is rewritten field-by-field from the copied fixture. */

import { after, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { Context } from '@deepseek-ai/cordis'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import { ExtensionStore, stagedInstallFromDirectory } from '@try-works/tool-mode-extension-sdk'

import * as plugin from '../src/index.ts'
import { callTool, cleanup, tempDir } from './helpers.ts'

const FIXTURE_ID = '@try-works/fixture-local-contract-attribution'
const LOCAL_CONTRACT = `${FIXTURE_ID}/decision_test`
const TONGUE_FIXTURE_DIR = fileURLToPath(new URL('./fixtures/tongue-extension', import.meta.url))

const contexts: Context[] = []

after(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  await cleanup()
})

interface DescribeRow {
  readonly name: string
  readonly contract: string | null
  readonly contractVersion: string | null
}

/**
 * Install a copy of the deterministic Tongue fixture whose declared contract is
 * an EXTENSION-LOCAL one (never a standard contract id) and whose tool name
 * collides with the built-in `decision_test` name-keyed host fact.
 */
async function installLocalContractExtension(): Promise<string> {
  const storeDir = tempDir()
  const sourceDir = join(tempDir(), 'source')
  cpSync(TONGUE_FIXTURE_DIR, sourceDir, { recursive: true })

  const packagePath = join(sourceDir, 'package.json')
  const packageJson = JSON.parse(readFileSync(packagePath, 'utf8')) as Record<string, unknown>
  packageJson['name'] = FIXTURE_ID
  packageJson['version'] = '1.0.0'
  writeFileSync(packagePath, JSON.stringify(packageJson, null, 2))

  const manifestPath = join(sourceDir, 'tool-mode.extension.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>
  manifest['id'] = FIXTURE_ID
  manifest['version'] = '1.0.0'
  manifest['displayName'] = 'local-contract attribution fixture'
  manifest['tools'] = [{
    id: 'fixture-local-decision-test',
    name: 'decision_test',
    contractId: LOCAL_CONTRACT,
    contractVersion: '2.0.0',
    description: 'a manifest tool whose contract is extension-local, not decision.test',
    inputSchema: './schemas/lang-detect.input.json',
    outputSchema: './schemas/lang-detect.output.json',
  }]
  manifest['implementations'] = [{
    id: 'fixture-local-decision-test-impl',
    contractId: LOCAL_CONTRACT,
    contractVersion: '2.0.0',
    modelId: 'tongue',
    recipeVersion: '1.0.0',
  }]
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2))

  await stagedInstallFromDirectory({ sourceDir, storeDir, allowSourceDirectories: true })
  const store = new ExtensionStore(storeDir)
  store.writeProfileState('default', [{
    extensionId: FIXTURE_ID,
    installation: 'installed',
    desiredActivation: 'active',
    observedActivation: 'active',
    ownerPid: 2147483647,
    export: 'not-exported',
    tools: ['decision_test'],
    readiness: {},
  }])
  return storeDir
}

async function mountWithExtension(): Promise<Context> {
  const extensionStore = await installLocalContractExtension()
  const ctx = new Context()
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(SkillRegistry)
  await ctx.plugin(plugin, {
    stateFile: join(extensionStore, 'state.json'),
    credentialsFile: join(extensionStore, 'credentials.json'),
    extensionStore,
  })
  contexts.push(ctx)
  const deadline = Date.now() + 15_000
  while (Date.now() < deadline && !ctx.tools.schemas().some(schema => schema.name === 'decision_test')) {
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  assert.ok(ctx.tools.schemas().some(schema => schema.name === 'decision_test'), 'the extension tool must register')
  return ctx
}

function rowFor(result: { isError?: boolean; value: unknown }, name: string): DescribeRow {
  assert.equal(result.isError, false, JSON.stringify(result))
  const rows = (result.value as { tools?: readonly DescribeRow[] }).tools ?? []
  const row = rows.find(candidate => candidate.name === name)
  assert.ok(row !== undefined, `describe must return a row for ${name}`)
  return row
}

describe('M1a — tool_mode_describe attributes the declared contract', () => {
  it('reports the extension-local contract for an extension tool, not the built-in standard one', async () => {
    const ctx = await mountWithExtension()
    const row = rowFor(await callTool(ctx, 'tool_mode_describe', { tools: ['decision_test'] }), 'decision_test')
    assert.equal(row.contract, LOCAL_CONTRACT, 'the extension-declared contract id must win over the name-keyed host fact')
    assert.notEqual(row.contract, 'decision.test', 'the built-in standard contract must not be attributed to the extension tool')
    // The manifest declares the version; describe must report it, or a caller cannot
    // distinguish the breaking 2.0.0 payload from the old 1.0.0 one.
    assert.equal(row.contractVersion, '2.0.0')
  })

  it('keeps the built-in contract facts for a host-registered tool', async () => {
    const ctx = await mountWithExtension()
    const row = rowFor(await callTool(ctx, 'tool_mode_describe', { tools: ['decision_combine'] }), 'decision_combine')
    assert.equal(row.contract, 'decision.combine')
    assert.equal(row.contractVersion, '1.1.0')
  })
})
