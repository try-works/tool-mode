/**
 * M5h — the model-visible caller-reported shadow-outcome action (task-139).
 *
 * The only accepted outcome kind is 'caller-reported'; identity + session scope are
 * required; the per-scope ledger lives under <stateFile dir>/shadow; a caller cannot force
 * 'rule-verified' and an unknown band is refused.
 */

/* oxlint-disable anti-slop/require-safety-comment-for-type-assertion, anti-slop/no-chained-type-assertions, anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type, anti-slop/no-runtime-typeof -- SAFETY: this suite calls the real mounted tool and inspects the persisted ledger at its boundary. */

import { after, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

import type { Context } from '@deepseek-ai/cordis'

import { callTool, cleanup, mountPlugin, tempDir } from './helpers.ts'

const contexts: Context[] = []

after(async () => {
  for (const ctx of contexts.splice(0)) await ctx.fiber.dispose()
  await cleanup()
})

async function mount(): Promise<{ ctx: Context; stateFile: string }> {
  const stateFile = join(tempDir(), 'state.json')
  const ctx = await mountPlugin({ stateFile })
  contexts.push(ctx)
  return { ctx, stateFile }
}

function execute(ctx: Context, args: Record<string, unknown>, agent?: unknown) {
  return ctx.tools.execute({
    signal: new AbortController().signal,
    callId: 'shadow-outcome-' + String(Math.random()).slice(2),
    name: 'tool_mode_tools',
    arguments: args,
    ...(agent === undefined ? {} : { agent }),
  } as never)
}

function ledgerFiles(stateFile: string): string[] {
  const dir = join(stateFile, '..', 'shadow')
  return readdirSync(dir).filter(name => name.endsWith('.json'))
}

function rowsOf(stateFile: string): Array<Record<string, unknown>> {
  const files = ledgerFiles(stateFile)
  assert.equal(files.length, 1, 'one per-scope ledger file')
  const document = JSON.parse(readFileSync(join(stateFile, '..', 'shadow', files[0] as string), 'utf8')) as { rows: Array<Record<string, unknown>> }
  return document.rows
}

describe('R27 caller-reported shadow outcome action', () => {
  it('records a caller-reported row in the per-scope ledger under <stateFile>/shadow', async () => {
    const { ctx, stateFile } = await mount()
    const result = await execute(ctx, {
      action: 'record-shadow-outcome', band: 'judgment:in-scope', prediction: 'yes', verifiedOutcome: true,
    }, { id: 'session-shadow-1' })
    assert.equal(result.isError, false, JSON.stringify(result))
    const value = result.value as Record<string, unknown>
    assert.equal(value['recorded'], true)
    assert.equal(value['callerReported'], true)
    const rows = rowsOf(stateFile)
    assert.equal(rows[0]?.['outcomeKind'], 'caller-reported')
    assert.equal(rows[0]?.['shadow'], true)
  })

  it('refuses without a caller identity/session scope', async () => {
    const { ctx } = await mount()
    const result = await execute(ctx, {
      action: 'record-shadow-outcome', band: 'judgment:in-scope', prediction: 'yes', verifiedOutcome: true,
    })
    assert.equal(result.isError, true)
    assert.match(JSON.stringify(result), /identity|session|scope/i)
  })

  it('refuses a rule-verified claim and an unknown band', async () => {
    const { ctx } = await mount()
    const forced = await execute(ctx, {
      action: 'record-shadow-outcome', band: 'judgment:in-scope', prediction: 'yes',
      verifiedOutcome: true, outcomeKind: 'rule-verified',
    }, { id: 'session-shadow-2' })
    assert.equal(forced.isError, true)
    assert.match(JSON.stringify(forced), /rule-verified|caller-reported/i)
    const unknown = await execute(ctx, {
      action: 'record-shadow-outcome', band: 'bogus:in-scope', prediction: 'yes', verifiedOutcome: true,
    }, { id: 'session-shadow-2' })
    assert.equal(unknown.isError, true)
    assert.match(JSON.stringify(unknown), /band/i)
  })

  it('uses a deterministic per-scope path: same scope appends, a different scope gets its own file', async () => {
    const { ctx, stateFile } = await mount()
    for (const prediction of ['yes', 'no']) {
      const result = await execute(ctx, {
        action: 'record-shadow-outcome', band: 'judgment:in-scope', prediction, verifiedOutcome: true,
      }, { id: 'session-same' })
      assert.equal(result.isError, false, JSON.stringify(result))
    }
    assert.equal(rowsOf(stateFile).length, 2)
    const other = await execute(ctx, {
      action: 'record-shadow-outcome', band: 'judgment:out-of-scope', prediction: 'yes', verifiedOutcome: false,
    }, { id: 'session-other' })
    assert.equal(other.isError, false, JSON.stringify(other))
    assert.equal(ledgerFiles(stateFile).length, 2, 'a different root session has its own ledger file')
  })
})

describe('R27 rule-verified shadow outcome action (machine-check channel)', () => {
  it('records a rule-verified row through the real tool: the R26 invariant computes the outcome', async () => {
    const { ctx, stateFile } = await mount()
    const result = await execute(ctx, {
      action: 'record-rule-verified-outcome',
      band: 'extraction:in-scope',
      prediction: 'counts-a',
      artifactOutput: { counts: { a: 2, b: 1 }, total: 3 },
      outputSchema: {
        type: 'object', required: ['counts', 'total'],
        properties: { counts: { type: 'object' }, total: { type: 'integer' } },
      },
      input: {},
    }, { id: 'session-shadow-rule-1' })
    assert.equal(result.isError, false, JSON.stringify(result))
    const value = result.value as Record<string, unknown>
    assert.equal(value['recorded'], true)
    assert.equal(value['ruleVerified'], true)
    assert.equal(value['rule'], 'counts_total')
    assert.equal(value['verifiedOutcome'], true)
    const rows = rowsOf(stateFile)
    assert.equal(rows[0]?.['outcomeKind'], 'rule-verified')
    assert.equal(rows[0]?.['verifiedOutcome'], true)
    assert.equal(rows[0]?.['invariant'], 'counts_total')
  })

  it('refuses when no R26 invariant resolves for the declared shape (no caller boolean is accepted)', async () => {
    const { ctx } = await mount()
    const result = await execute(ctx, {
      action: 'record-rule-verified-outcome',
      band: 'extraction:in-scope',
      prediction: 'bare-counts',
      artifactOutput: { counts: { a: 2, b: 1 } },
      outputSchema: { type: 'object', required: ['counts'], properties: { counts: { type: 'object' } } },
      input: {},
      verifiedOutcome: true,
    }, { id: 'session-shadow-rule-2' })
    assert.equal(result.isError, true)
    assert.match(JSON.stringify(result), /SHADOW_RULE_UNVERIFIED|no R26 synthesized-rule invariant|rule-verified/i)
  })
})
