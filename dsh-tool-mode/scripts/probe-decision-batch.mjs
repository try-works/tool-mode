#!/usr/bin/env node
/**
 * R21 live probe: ONE decision_batch call carrying 60 yes/no items.
 *
 * WHAT THIS MEASURES (and records verbatim)
 *   - That the shipping host REGISTERS decision_batch after activating
 *     @try-works/extension-laya in a throw-away store snapshot (real chain:
 *     plugin apply -> tool runtime -> extension dispatch).
 *   - ONE call with 60 items: rows returned, input ORDER preserved, ids echoed,
 *     every row carrying a numeric margin in [0,1], the top-level threshold and
 *     probabilityKind, elapsed wall milliseconds measured around THAT call.
 *   - The failure arm: ONE call with an invalid item (empty prompt, which violates
 *     the declared schema's minLength 1) must be refused with a named error and
 *     ZERO rows. An atomic batch that returns partial rows is a defect, not a pass.
 *
 * WHAT IT NEVER DOES
 *   - It never records an expected decision. These are judgment prompts, not a
 *     labelled accuracy set: no answer is asserted and no accuracy is computed.
 *     R21's acceptance is one call / N rows / the deadline / the failure arm,
 *     not correctness.
 *   - It never installs, publishes, prepares assets, or restarts anything. It
 *     snapshots the profile's extension store and removes the snapshot.
 *   - It never reports PASS without 60 ordered rows and a refusing failure arm.
 *
 * RECEIPTS — the honest limit, recorded in the artifact
 *   The plan's acceptance asks for "exactly ONE top-level composition receipt".
 *   This harness cannot observe one: it invokes ctx.tools.execute directly, so it
 *   does not traverse the host path that writes the receipt ledger (the model-call
 *   path read by model_tools {action:'receipts'}), and it does not run Code Mode.
 *   The artifact therefore records receipts.observed = false with the API shape it
 *   would have read, rather than a zero or a guessed count. Use --code-mode to
 *   attempt the wrapper path (tool_mode_run binding decision_batch); if that path
 *   is gated, it is recorded as BLOCKED for the wrapper timing only.
 *
 * STATUS VOCABULARY (recorded, never inferred later)
 *   PASS     one call returned exactly 60 ordered rows with margins, within
 *            120000 ms, AND the failure arm refused with zero rows
 *   FAIL     the call ran but broke a requirement (row count/order/margin, budget,
 *            or the failure arm returned rows)
 *   BLOCKED  a prerequisite is missing: the extension store, the in-process host
 *            harness, the extension activation, the REGISTERED decision_batch tool,
 *            or the reviewed threshold config the tool fails closed on
 *   (NOT_RUN is used only for the optional --code-mode wrapper, never for the
 *    direct measurement)
 *
 * EXIT CODES  0 PASS / 1 FAIL / 2 BLOCKED
 *
 * USAGE
 *   node scripts/probe-decision-batch.mjs [--profile web] [--store <dir>] [--code-mode]
 *   node scripts/probe-decision-batch.mjs --check     # preconditions only; writes nothing
 *
 *   Sealed output path (not configurable, so two runs cannot diverge):
 *     verification/results/decision-model/decision-batch-probe.json
 *
 * PRECONDITIONS (reported, never papered over)
 *   - The extension store must exist: --store, or $TOOL_MODE_EXTENSION_STORE, or
 *     %USERPROFILE%\.dsh\profiles\<profile>\extensions (default profile: web).
 *   - extension-laya must be INSTALLED with prepared readiness in that profile's
 *     state. The harness activates it in a snapshot; it does not prepare assets.
 *   - scripts/lib/ext-matrix-host.mjs and its host dependencies must be importable.
 *   - The reviewed abstain threshold must exist (R19 config); the tool fails closed
 *     without it, so a refusal naming that config is BLOCKED, not FAIL.
 */

import { existsSync, rmSync } from 'node:fs'
import { mkdir, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { performance } from 'node:perf_hooks'
import { fileURLToPath, pathToFileURL } from 'node:url'

/*
 * This script IS the JSON boundary for tool results: every value it inspects came
 * back from untrusted extension code as an untyped host result, and each check either
 * validates one field or records that the shape was not what the declared output
 * schema requires. Following scripts/json-schema-subset.mjs and
 * scripts/ext-matrix-outputs.mjs, the representation check is the parse here.
 */
/* oxlint-disable anti-slop/no-runtime-typeof */

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '..')
const HOST_MODULE = join(REPO_ROOT, 'scripts', 'lib', 'ext-matrix-host.mjs')
const HOST_MODULE_URL = pathToFileURL(HOST_MODULE).href
const LAYA = '@try-works/extension-laya'
const TOOL = 'decision_batch'

/** Sealed artifact path. Not a flag: one run, one record. */
const OUT_FILE = join(REPO_ROOT, 'verification', 'results', 'decision-model', 'decision-batch-probe.json')

/** The R21 deadline the plan's acceptance names, measured on the wrapper path. */
const BUDGET_MS = 120_000

/** The batch size the requirement states (60 judgments, one call). */
const BATCH_SIZE = 60

/**
 * The 60 items, generated deterministically from a fixed vocabulary.
 *
 * Deliberately IN-SCOPE for R20 (bounded textual judgment over supplied text —
 * no arithmetic, no dates, no multi-hop, no generation, no linguistic nuance), so
 * the probe measures batch mechanics rather than the scope gate. The list is fixed
 * in code; no randomness, so two runs carry the same 60 prompts.
 */
const TOKENS = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot',
  'golf', 'hotel', 'india', 'juliet', 'kilo', 'lima']
const PREDICATES = [
  token => ({ prompt: 'Does the word "' + token + '" contain the letter "a"?' }),
  token => ({ prompt: 'Is "' + token + '" written entirely in lowercase?' }),
  token => ({ prompt: 'Does the word "' + token + '" have more than three letters?' }),
  token => ({ prompt: 'Does "' + token + '" appear in the phrase "say ' + token + ' now"?' }),
  token => ({ prompt: 'Is the first letter of "' + token + '" a consonant?' }),
]

/** The 60 items, in a fixed order, each with an explicit caller id. */
const ITEMS = (() => {
  const items = []
  for (const token of TOKENS) {
    for (const predicate of PREDICATES) {
      const spec = predicate(token)
      items.push({ id: 'q' + String(items.length + 1).padStart(2, '0'), prompt: spec.prompt })
    }
  }
  return items
})()

/**
 * The failure-arm item. An empty prompt violates the declared schema
 * (decision-batch.input.json: prompt minLength 1), so the host's own validation
 * must refuse the whole call. It is NOT a model-quality failure.
 */
const BAD_ITEM = { id: 'invalid-empty-prompt', prompt: '' }

const argv = process.argv.slice(2)
const hasFlag = name => argv.includes(name)
const flagValue = name => {
  const index = argv.indexOf(name)
  return index === -1 || argv[index + 1] === undefined ? undefined : argv[index + 1]
}
const profile = flagValue('--profile') ?? process.env.TOOL_MODE_PROFILE ?? 'web'
const store = flagValue('--store') ?? process.env.TOOL_MODE_EXTENSION_STORE
  ?? join(process.env.USERPROFILE ?? homedir(), '.dsh', 'profiles', profile, 'extensions')
const checkOnly = hasFlag('--check')
const codeMode = hasFlag('--code-mode')

/** The exact invocation, recorded so the artifact can be reproduced or disputed. */
const command = {
  argv: ['node', 'scripts/probe-decision-batch.mjs', ...argv],
  script: 'scripts/probe-decision-batch.mjs',
  hostModule: 'scripts/lib/ext-matrix-host.mjs',
  extensionStore: store,
  profile,
  batchSize: BATCH_SIZE,
  budgetMs: BUDGET_MS,
  node: process.version,
  platform: process.platform,
  outputFile: 'verification/results/decision-model/decision-batch-probe.json',
  checkOnly,
  codeModeRequested: codeMode,
}

/** The receipt API shape this harness would have read — recorded, not guessed. */
const RECEIPT_READING = {
  observed: false,
  why: 'this harness invokes ctx.tools.execute directly, so it does not traverse the model-call path that writes the receipt ledger read by model_tools {action:"receipts"}; it also does not run Code Mode',
  whereItWouldBeRead: 'model_tools {action:"receipts"} on a live host, after a tool_mode_run program that binds decision_batch',
  fieldsThatWouldProveOneTopLevelCall: [
    'one composition receipt with kind/implementationId = hosted-composition for the run',
    'its runId equals the runId of the nested per-item rows',
    'nested rows carry parentReceiptId = the composition receipt id, and a callId per item',
  ],
  oneCallIsOneReceiptRow: false,
  note: 'the plan states "one call, N rows" means one TOP-LEVEL call, not one receipt row: nested per-row receipts are expected (R12 semantics)',
}

/** Numeric margin in [0,1]; null/absent is a schema violation for a row. */
function marginOk(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1
}

/** True when a refusal names the reviewed-threshold config (a missing prerequisite). */
function isThresholdRefusal(message) {
  return /reviewed|ReviewedAt|abstainMargin|threshold/i.test(message)
}

/** The rows a result carries, or undefined when the shape is not a batch result. */
function rowsOf(result) {
  if (result === null || typeof result !== 'object') return undefined
  // A tool result may be the payload itself or wrap it in content blocks.
  if (Array.isArray(result.rows)) return result.rows
  if (Array.isArray(result.content)) {
    for (const part of result.content) {
      if (part && typeof part === 'object' && part.text !== undefined) {
        try {
          const parsed = JSON.parse(String(part.text))
          if (parsed !== null && typeof parsed === 'object' && Array.isArray(parsed.rows)) return parsed.rows
        } catch {
          // Not JSON: fall through to undefined rather than guessing.
        }
      }
    }
  }
  return undefined
}

/** The envelope fields (threshold/probabilityKind) wherever the result carries them. */
function envelopeOf(result) {
  if (result === null || typeof result !== 'object') return {}
  const direct = { threshold: result.threshold, probabilityKind: result.probabilityKind }
  if (Array.isArray(result.content)) {
    for (const part of result.content) {
      if (part && typeof part === 'object' && part.text !== undefined) {
        try {
          const parsed = JSON.parse(String(part.text))
          if (parsed !== null && typeof parsed === 'object') {
            return { threshold: parsed.threshold, probabilityKind: parsed.probabilityKind }
          }
        } catch {
          // Ignore.
        }
      }
    }
  }
  return direct
}

/** One-line description of an error value for the artifact. */
function errorText(error) {
  return error instanceof Error ? error.message : String(error)
}

/**
 * The refusal text a tool RESULT carries, or undefined when it is a payload.
 *
 * The host returns schema refusals and failed activations as an error result
 * (`isError: true`), not as a thrown value; reading only thrown errors mislabels
 * a refused call as a shape defect. This reads the structured message first and
 * falls back to the first content text.
 */
function resultErrorText(result) {
  if (result === null || typeof result !== 'object') return undefined
  const error = result.error
  if (error !== null && typeof error === 'object' && typeof error.message === 'string') return error.message
  if (result.isError === true && Array.isArray(result.content)) {
    for (const part of result.content) {
      if (part !== null && typeof part === 'object' && typeof part.text === 'string' && part.text.length > 0) {
        return part.text
      }
    }
  }
  return undefined
}

async function main() {
  const recordedAt = new Date().toISOString()
  const blockedReasons = []
  const failures = []
  const observed = {
    activation: [],
    tools: {},
    measurement: {},
    failureArm: {},
    receipts: RECEIPT_READING,
    codeMode: { requested: codeMode, attempted: false, status: 'NOT_RUN' },
    attemptedCalls: 0,
  }

  // 1. Cheap preconditions first: a missing store or harness is BLOCKED, never FAIL.
  if (ITEMS.length !== BATCH_SIZE) {
    failures.push('internal plan error: generated ' + ITEMS.length + ' items, expected ' + BATCH_SIZE)
  }
  if (!existsSync(store)) {
    blockedReasons.push('extension store does not exist at ' + store + '; install ' + LAYA + ' in profile ' + profile + ' or pass --store')
  }
  if (!existsSync(HOST_MODULE)) {
    blockedReasons.push('the in-process host harness is missing at ' + HOST_MODULE)
  }
  const schemaFile = join(REPO_ROOT, 'packages', 'extension-laya', 'schema', 'decision-batch.input.json')
  if (!existsSync(schemaFile)) {
    blockedReasons.push('the declared input schema is missing at ' + schemaFile + ' (the failure arm depends on prompt minLength 1)')
  }

  if (checkOnly) {
    console.log('probe-decision-batch --check: no host mounted, nothing written')
    console.log('  store       ' + store + ' ' + (existsSync(store) ? '(exists)' : '(MISSING -> would be BLOCKED)'))
    console.log('  host module ' + HOST_MODULE + ' ' + (existsSync(HOST_MODULE) ? '(exists)' : '(MISSING -> would be BLOCKED)'))
    console.log('  input schema ' + schemaFile + ' ' + (existsSync(schemaFile) ? '(exists)' : '(MISSING -> would be BLOCKED)'))
    console.log('  plan        ' + ITEMS.length + ' items in ONE decision_batch call, budget ' + BUDGET_MS + ' ms, plus a failure arm')
    for (const reason of blockedReasons) console.log('  blocked: ' + reason)
    process.exitCode = blockedReasons.length > 0 ? 2 : 0
    return
  }

  // 2. Mount only when the cheap preconditions hold.
  if (blockedReasons.length === 0) {
    let snapshotStore
    let mountHost
    try {
      ;({ snapshotStore, mountHost } = await import(HOST_MODULE_URL))
    } catch (error) {
      blockedReasons.push('the host harness could not be imported: ' + errorText(error))
    }
    if (mountHost !== undefined && snapshotStore !== undefined) {
      let snapshot
      let host
      try {
        snapshot = snapshotStore(store, profile)
        host = await mountHost({ storeDir: snapshot, approvedRoots: [] })
        const enabled = await host.service.enable(LAYA)
        const active = enabled?.active === true
        observed.activation.push({ extension: LAYA, ok: active, detail: active ? 'active' : 'enable returned inactive' })
        if (!active) blockedReasons.push('extension ' + LAYA + ' did not activate in the snapshot store')

        observed.tools.registered = host.hasTool(TOOL)
        if (host.hasTool(TOOL) !== true) {
          blockedReasons.push('the host registered no tool named ' + JSON.stringify(TOOL) + ' (extension ' + LAYA + ')')
        }

        if (blockedReasons.length === 0) {
          // 3. The measurement: ONE call, 60 items.
          const measuredArgs = { kind: 'test', items: ITEMS }
          const startedAt = performance.now()
          let result
          let thrown
          try {
            result = await host.invoke(TOOL, measuredArgs)
          } catch (error) {
            thrown = error
          }
          const elapsedMs = Math.round(performance.now() - startedAt)
          observed.attemptedCalls += 1
          observed.measurement = { elapsedMs, budgetMs: BUDGET_MS, requestedItems: BATCH_SIZE }

          if (thrown !== undefined) {
            const text = errorText(thrown)
            observed.measurement.error = text
            if (isThresholdRefusal(text)) {
              // The tool fails closed on an unreviewed threshold: a missing
              // prerequisite, not a batch defect.
              blockedReasons.push('decision_batch refused because the reviewed R19 threshold is absent or unreviewed: ' + text)
            } else {
              failures.push('the measurement call errored: ' + text)
            }
          } else {
            const resultError = resultErrorText(result)
            const rows = resultError === undefined ? rowsOf(result) : undefined
            const envelope = envelopeOf(result)
            observed.measurement.threshold = envelope.threshold
            observed.measurement.probabilityKind = envelope.probabilityKind
            observed.measurement.thresholdMissing = envelope.threshold === null || envelope.threshold === undefined
            if (resultError !== undefined) {
              observed.measurement.error = resultError
              if (/asset group was not prepared|prepared-assets cache|ASSET_SOURCE_UNAVAILABLE/i.test(resultError)) {
                // The snapshot host did not inherit the live prepared-asset
                // cache. That is a harness prerequisite, not a batch defect.
                blockedReasons.push('the snapshot host cannot run the decision family because its prepared assets are unavailable: ' + resultError)
              } else {
                failures.push('the measurement call returned an error: ' + resultError)
              }
            } else if (rows === undefined) {
              failures.push('the result carried no rows array; the batch shape is not what the declared output schema requires')
            } else {
              observed.measurement.rowCount = rows.length
              const ids = rows.map(row => (row === null || typeof row !== 'object' ? null : row.id ?? null))
              const expectedIds = ITEMS.map(item => item.id)
              observed.measurement.idsOrdered = ids.every((id, index) => id === expectedIds[index])
              observed.measurement.idsEchoed = ids.filter(id => id !== null).length
              observed.measurement.marginsPresent = rows.every(row => row !== null && typeof row === 'object' && marginOk(row.margin))
              observed.measurement.abstainedRows = rows.filter(row => row !== null && typeof row === 'object' && row.abstained === true).length
              observed.measurement.reliabilityCounts = rows.reduce((counts, row) => {
                const key = row !== null && typeof row === 'object' && typeof row.reliability === 'string' ? row.reliability : 'null'
                counts[key] = (counts[key] ?? 0) + 1
                return counts
              }, {})
              if (rows.length !== BATCH_SIZE) failures.push('expected ' + BATCH_SIZE + ' rows, observed ' + rows.length)
              if (observed.measurement.idsOrdered !== true) failures.push('row ids were not echoed in input order')
              if (observed.measurement.marginsPresent !== true) failures.push('at least one row carries no numeric margin in [0,1]')
              if (elapsedMs > BUDGET_MS) failures.push('elapsed ' + elapsedMs + ' ms exceeds the ' + BUDGET_MS + ' ms budget')

              // 4. The failure arm: the schema must refuse the whole call.
              let armError
              let armResult
              try {
                armResult = await host.invoke(TOOL, { kind: 'test', items: [BAD_ITEM] })
              } catch (error) {
                armError = error
              }
              observed.attemptedCalls += 1
              const armResultError = armError === undefined ? resultErrorText(armResult) : undefined
              observed.failureArm = {
                item: BAD_ITEM,
                refused: armError !== undefined || armResultError !== undefined,
                error: armError === undefined ? armResultError : errorText(armError),
                rowsReturned: armError === undefined && armResultError === undefined ? (rowsOf(armResult) ?? []).length : 0,
              }
              if (observed.failureArm.refused !== true) {
                failures.push('the failure arm was NOT refused: an invalid item returned a result (partial rows are an atomicity defect)')
              } else if (observed.failureArm.rowsReturned !== 0) {
                failures.push('the failure arm returned ' + observed.failureArm.rowsReturned + ' row(s) with its error')
              }
            }
          }

          // 5. Optional wrapper path (the plan measures the 120 s deadline on it).
          if (codeMode === true && host.hasTool('tool_mode_run') === true) {
            const program = 'return await decision_batch({ kind: "test", items: input.items })'
            const startedWrapper = performance.now()
            try {
              const wrapperResult = await host.invoke('tool_mode_run', {
                description: 'R21 decision_batch 60-item wrapper probe',
                code: program,
                tools: [TOOL],
                input: { items: ITEMS },
              })
              observed.codeMode = {
                requested: true,
                attempted: true,
                status: 'RAN',
                elapsedMs: Math.round(performance.now() - startedWrapper),
                rows: (rowsOf(wrapperResult) ?? []).length,
              }
            } catch (error) {
              observed.codeMode = {
                requested: true,
                attempted: true,
                status: 'BLOCKED',
                error: errorText(error),
                note: 'the wrapper path is gated (hosted code) or unavailable; the direct measurement above is unaffected',
              }
            }
          } else if (codeMode === true) {
            observed.codeMode = { requested: true, attempted: false, status: 'BLOCKED', note: 'the host registered no tool_mode_run' }
          }
        }
      } catch (error) {
        blockedReasons.push('the host harness threw while mounting or invoking: ' + errorText(error))
      } finally {
        if (host !== undefined) {
          try {
            await host.dispose()
          } catch {
            // A dispose failure must not mask the measurement.
          }
        }
        if (snapshot !== undefined) {
          try {
            rmSync(snapshot, { recursive: true, force: true })
          } catch {
            // Best effort; the snapshot lives under the OS temp dir.
          }
        }
      }
    }
  }

  // 6. Verdict: BLOCKED outranks FAIL; PASS requires the whole measurement.
  let status
  if (blockedReasons.length > 0) status = 'BLOCKED'
  else if (observed.attemptedCalls === 0) {
    blockedReasons.push('no call was attempted')
    status = 'BLOCKED'
  } else if (failures.length > 0) status = 'FAIL'
  else status = 'PASS'

  const artifact = {
    status,
    command,
    fixtures: {
      kind: 'test',
      batchSize: BATCH_SIZE,
      items: ITEMS,
      failureArmItem: BAD_ITEM,
      note: 'judgment prompts only: no expected answer is recorded, so no accuracy is claimed or computable from this file',
    },
    observed: {
      ...observed,
      blockedReasons,
      failures,
      budgetMs: BUDGET_MS,
      measuresWrapperPath: codeMode,
      codeModeNote: codeMode
        ? 'the plan measures the 120 s deadline on the Code Mode wrapper path; see observed.codeMode'
        : 'run with --code-mode to attempt the wrapper path the plan names; the direct measurement is what this run proves',
    },
    recordedAt,
  }

  await mkdir(dirname(OUT_FILE), { recursive: true })
  await writeFile(OUT_FILE, JSON.stringify(artifact, null, 2) + '\n')

  console.log('probe-decision-batch: ' + status + ' (' + observed.attemptedCalls + ' call(s) attempted)')
  for (const reason of blockedReasons) console.log('  blocked: ' + reason)
  for (const failure of failures) console.log('  failed:  ' + failure)
  if (status !== 'BLOCKED') {
    const m = observed.measurement
    console.log('  rows=' + String(m.rowCount) + ' ordered=' + String(m.idsOrdered) + ' margins=' + String(m.marginsPresent)
      + ' elapsed=' + String(m.elapsedMs) + 'ms threshold=' + String(m.threshold))
    console.log('  failure arm refused=' + String(observed.failureArm.refused) + ' rows=' + String(observed.failureArm.rowsReturned))
  }
  console.log('wrote ' + artifact.command.outputFile)

  process.exitCode = status === 'PASS' ? 0 : status === 'FAIL' ? 1 : 2
}

await main()
