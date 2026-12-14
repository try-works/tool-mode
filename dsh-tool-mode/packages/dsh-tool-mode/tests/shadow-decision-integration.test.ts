/**
 * M5g — mounted-host integration for R27 shadow withholding (task-138).
 *
 * WHAT IS REAL: the plugin is mounted through the real host harness, the extension is
 * installed into an isolated ExtensionStore, activated through the real lifecycle, and the
 * decision tool runs through the real dispatch + output-validation + served-path wrapper.
 *
 * WHAT IS SIMULATED: the extension fixture's provider returns a CANNED local decision
 * payload. No Laya weights are loaded and NO live inference is claimed (or possible here).
 * The fixture's declared output schema is the 2.1.0 local decision shape (with the optional
 * shadow marker), and the test also validates the withheld result against the real
 * extension-laya 2.1.0 decision-test schema.
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type, anti-slop/no-runtime-typeof -- SAFETY: this suite writes a throwaway fixture and reads tool results at the registry boundary; values are cast to the declared record under test. */

import { after, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

import { Context } from '@deepseek-ai/cordis'
import SystemPrompt from '@deepseek-ai/dsh-system-prompt'
import ToolRuntime from '@deepseek-ai/dsh-tools'
import SkillRegistry from '@deepseek-ai/dsh-skill'
import { ExtensionStore, stagedInstallFromDirectory } from '@try-works/tool-mode-extension-sdk'
import { assertAgainstSchema, compileSchema } from '@try-works/tool-mode-contracts'

import * as plugin from '../src/index.ts'
import { callTool, cleanup, tempDir } from './helpers.ts'

const FIXTURE_ID = '@try-works/fixture-shadow-decision'
const LOCAL_CONTRACT = FIXTURE_ID + '/decision_test'
const ECHO_CONTRACT = FIXTURE_ID + '/echo'
const TONGUE_FIXTURE_DIR = fileURLToPath(new URL('./fixtures/tongue-extension', import.meta.url))
const LAYA_SCHEMA = fileURLToPath(new URL('../../extension-laya/schema/decision-test.output.json', import.meta.url))

const contexts: Context[] = []

after(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  await cleanup()
})

interface DecisionRow {
  decision: string | null
  probabilities: Record<string, number>
  scope: string
  abstained: boolean
  reliability: string | null
  shadow?: boolean
}

function writeJson(path: string, value: unknown): void {
  writeFileSync(path, JSON.stringify(value, null, 2))
}

async function installFixture(): Promise<string> {
  const storeDir = tempDir()
  const sourceDir = join(tempDir(), 'source')
  cpSync(TONGUE_FIXTURE_DIR, sourceDir, { recursive: true })

  const packagePath = join(sourceDir, 'package.json')
  const packageJson = JSON.parse(readFileSync(packagePath, 'utf8')) as Record<string, unknown>
  packageJson['name'] = FIXTURE_ID
  packageJson['version'] = '1.0.0'
  writeJson(packagePath, packageJson)

  const schemasDir = join(sourceDir, 'schemas')
  mkdirSync(schemasDir, { recursive: true })
  writeJson(join(schemasDir, 'decision-test.input.json'), {
    type: 'object', additionalProperties: false, required: ['prompt'],
    properties: { prompt: { type: 'string' } },
  })
  writeJson(join(schemasDir, 'decision-test.output.json'), {
    type: 'object', additionalProperties: true,
    required: ['decision', 'probabilities', 'probabilityKind', 'margin', 'scope', 'abstained', 'reliability', 'abstainMargin', 'marginThreshold'],
    properties: {
      decision: { type: ['string', 'null'] },
      probabilities: { type: 'object', additionalProperties: true },
      probabilityKind: { const: 'model_probability' }, margin: { type: 'number' },
      scope: { enum: ['in-scope', 'out-of-scope'] }, abstained: { type: 'boolean' },
      reliability: { type: ['string', 'null'] },
      abstainMargin: { type: ['number', 'null'] }, marginThreshold: { type: ['number', 'null'] },
      shadow: { type: 'boolean' },
    },
  })
  writeJson(join(schemasDir, 'echo.input.json'), {
    type: 'object', additionalProperties: false, required: ['value'],
    properties: { value: { type: 'string' } },
  })
  writeJson(join(schemasDir, 'echo.output.json'), {
    type: 'object', additionalProperties: false, required: ['echo'],
    properties: { echo: { type: 'string' } },
  })

  const manifestPath = join(sourceDir, 'tool-mode.extension.json')
  const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Record<string, unknown>
  manifest['id'] = FIXTURE_ID
  manifest['version'] = '1.0.0'
  manifest['displayName'] = 'shadow decision integration fixture (CANNED, no inference)'
  manifest['tools'] = [
    {
      id: 'fixture-shadow-decision-test', name: 'decision_test',
      contractId: LOCAL_CONTRACT, contractVersion: '2.1.0',
      description: 'canned local decision payload for the R27 served-path wrapper test',
      inputSchema: './schemas/decision-test.input.json', outputSchema: './schemas/decision-test.output.json',
    },
    {
      id: 'fixture-shadow-echo', name: 'fixture_echo',
      contractId: ECHO_CONTRACT, contractVersion: '1.0.0',
      description: 'a non-decision tool that must pass through unchanged',
      inputSchema: './schemas/echo.input.json', outputSchema: './schemas/echo.output.json',
    },
  ]
  manifest['implementations'] = [
    {
      id: 'fixture-shadow-decision-impl', contractId: LOCAL_CONTRACT, contractVersion: '2.1.0',
      modelId: 'tongue', recipeVersion: '1.0.0',
    },
    {
      id: 'fixture-shadow-echo-impl', contractId: ECHO_CONTRACT, contractVersion: '1.0.0',
      modelId: 'tongue', recipeVersion: '1.0.0',
    },
  ]
  writeJson(manifestPath, manifest)

  writeFileSync(join(sourceDir, 'lib', 'index.js'), `const ROWS = (prompt) => {
  const outOfScope = /out-of-scope/i.test(prompt)
  return {
    decision: outOfScope ? null : 'yes',
    probabilities: { yes: outOfScope ? 0.5 : 0.8, no: outOfScope ? 0.5 : 0.2 },
    probabilityKind: 'model_probability',
    margin: outOfScope ? 0 : 0.6,
    scope: outOfScope ? 'out-of-scope' : 'in-scope',
    abstained: outOfScope,
    reliability: outOfScope ? null : 'confident',
    abstainMargin: 0.2,
    marginThreshold: 0.15,
  }
}
export default {
  apiVersion: 1,
  async create() {
    return {
      async createProvider() {
        return {
          async inspect() { return { readiness: 'prepared-cold', features: ['canned-decision'], missing: [] } },
          async load() {},
          async invoke({ implementationId, input }) {
            if (implementationId.includes('echo')) return { echo: String(input.value) }
            return ROWS(String(input.prompt))
          },
          async unload() {},
          async dispose() {},
        }
      },
      async dispose() {},
    }
  },
}
`)

  await stagedInstallFromDirectory({ sourceDir, storeDir, allowSourceDirectories: true })
  const store = new ExtensionStore(storeDir)
  store.writeProfileState('default', [{
    extensionId: FIXTURE_ID,
    installation: 'installed',
    desiredActivation: 'active',
    observedActivation: 'active',
    ownerPid: 2147483647,
    export: 'not-exported',
    tools: [
      { toolName: 'decision_test', enabled: true },
      { toolName: 'fixture_echo', enabled: true },
    ],
    readiness: { tongue: 'prepared-cold' },
  }])
  return storeDir
}

async function mount(adoption: Record<string, unknown>): Promise<Context> {
  const storeDir = await installFixture()
  const ctx = new Context()
  await ctx.plugin(SystemPrompt)
  await ctx.plugin(ToolRuntime)
  await ctx.plugin(SkillRegistry)
  await ctx.plugin(plugin, {
    stateFile: join(storeDir, 'state.json'),
    credentialsFile: join(storeDir, 'credentials.json'),
    extensionStore: storeDir,
    adoption,
  })
  contexts.push(ctx)
  const deadline = Date.now() + 10_000
  while (Date.now() < deadline && !ctx.tools.schemas().some(schema => schema.name === 'decision_test')) {
    await new Promise(resolve => setTimeout(resolve, 25))
  }
  assert.ok(
    ctx.tools.schemas().some(schema => schema.name === 'decision_test'),
    'the fixture decision tool must register; registered=' + JSON.stringify(ctx.tools.schemas().map(schema => schema.name))
      + ' store=' + JSON.stringify(new ExtensionStore(storeDir).readProfileState('default').value),
  )
  return ctx
}

function decisionValue(result: { isError?: unknown; value: unknown }): DecisionRow {
  assert.equal(result.isError, false, JSON.stringify(result))
  const raw = result.value as DecisionRow | string
  return typeof raw === 'string' ? JSON.parse(raw) as DecisionRow : raw
}

describe('R27 mounted hosted shadow withholding (CANNED payload, no live inference)', () => {
  it('adoption.shadow=true with an ungraduated band withholds the served answer', async () => {
    const ctx = await mount({ shadow: true })
    const row = decisionValue(await callTool(ctx, 'decision_test', { prompt: 'is this in scope?' }))
    assert.equal(row.shadow, true)
    assert.equal(row.decision, null)
    assert.equal(row.abstained, true)
    assert.equal(row.reliability, null)
    assert.deepEqual(row.probabilities, { yes: 0.8, no: 0.2 })
    const schema = JSON.parse(readFileSync(LAYA_SCHEMA, 'utf8')) as Record<string, unknown>
    assert.doesNotThrow(() => assertAgainstSchema('R27 withheld result', compileSchema(schema), row))
  })

  it('adoption.shadow=false leaves the normal decision shape unchanged', async () => {
    const ctx = await mount({ shadow: false })
    const row = decisionValue(await callTool(ctx, 'decision_test', { prompt: 'is this in scope?' }))
    assert.equal(row.decision, 'yes')
    assert.equal(row.abstained, false)
    assert.equal(row.shadow, undefined)
  })

  it('out-of-scope prompt: shadow marker plus out-of-scope scope and a null answer', async () => {
    const ctx = await mount({ shadow: true })
    const row = decisionValue(await callTool(ctx, 'decision_test', { prompt: 'out-of-scope: write me an essay' }))
    assert.equal(row.shadow, true)
    assert.equal(row.scope, 'out-of-scope')
    assert.equal(row.decision, null)
  })

  it('a non-decision tool is unchanged by the wrapper', async () => {
    const ctx = await mount({ shadow: true })
    const echo = await callTool(ctx, 'fixture_echo', { value: 'plain' })
    assert.equal(echo.isError, false, JSON.stringify(echo))
    const echoed = echo.value as Record<string, unknown>
    assert.equal(echoed['echo'], 'plain')
    assert.equal(echoed['shadow'], undefined)
    const list = await callTool(ctx, 'tool_mode_list', {})
    assert.equal(list.isError, false, JSON.stringify(list))
    assert.doesNotMatch(JSON.stringify(list.value), /"shadow":true/)
  })
})
