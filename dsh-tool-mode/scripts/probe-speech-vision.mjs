#!/usr/bin/env node
/**
 * R25 M0 baseline probe: speech and vision on real fixtures.
 *
 * WHAT THIS DOES
 *   Invokes four REGISTERED host tools through the real host chain
 *   (plugin apply -> tool runtime -> extension dispatch), the same way a caller
 *   would, and records exactly what came back:
 *     stt_transcribe   on two audio fixtures
 *     describe_image   on two image fixtures
 *     mirage_describe  on the same two image fixtures
 *     mirage_ocr       on the same two image fixtures
 *
 * WHAT IT NEVER DOES
 *   - It never reads, writes, or invents an EXPECTED value. There is no
 *     expected-answer constant in this file and no code path that opens a
 *     `*.expected.json` fixture. Correctness is judged later, by the operator,
 *     against blind ground truth written BEFORE these outputs were opened
 *     (see verification/fixtures/decision-model/README-speech-vision.md).
 *   - It never asserts a transcript, a label, an object name or an OCR string.
 *   - It never reports PASS for a run that produced no result: an empty result is
 *     a FAIL, a missing fixture/tool/store is BLOCKED, and neither is a pass.
 *
 * STATUS VOCABULARY (recorded in the artifact, never inferred later)
 *   PASS     every planned call returned a non-empty result
 *   FAIL     a call was registered but errored, or returned an empty result
 *   BLOCKED  a fixture, the extension store, the host module, or a registered
 *            tool was missing; OR the host harness could not be mounted
 *
 * EXIT CODES  (same convention as scripts/qualify-voz.mjs)
 *   0 PASS / 1 FAIL / 2 BLOCKED
 *
 * USAGE
 *   node scripts/probe-speech-vision.mjs [--profile web] [--store <dir>]
 *
 *   Sealed output path (not configurable, so two runs cannot diverge):
 *     verification/results/decision-model/speech-vision-baseline.json
 *
 * PRECONDITIONS (reported, never papered over)
 *   - The extension store must exist: --store, or $TOOL_MODE_EXTENSION_STORE, or
 *     %USERPROFILE%\.dsh\profiles\<profile>\extensions (default profile: web).
 *   - The three contributing extensions must be installed AND carry prepared
 *     readiness in that profile's state; this script ACTIVATES them in a
 *     throw-away snapshot and does not prepare assets (see scripts/lib/ext-matrix-host.mjs).
 *   - `scripts/lib/ext-matrix-host.mjs` and its host dependencies must be
 *     importable in this process; if not, the run is BLOCKED, not FAIL.
 */

import { existsSync } from 'node:fs'
import { mkdir, stat, writeFile } from 'node:fs/promises'
import { createHash } from 'node:crypto'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url))
const REPO_ROOT = resolve(SCRIPT_DIR, '..')
const HOST_MODULE = join(REPO_ROOT, 'scripts', 'lib', 'ext-matrix-host.mjs')
const HOST_MODULE_URL = pathToFileURL(HOST_MODULE).href

/** Sealed artifact path. Do not make this a flag: one run, one record. */
const OUT_FILE = join(REPO_ROOT, 'verification', 'results', 'decision-model', 'speech-vision-baseline.json')

/**
 * The fixtures named by the plan (R25 step 1). Absolute paths on purpose: a
 * relative path here would silently depend on the caller's cwd.
 */
const FIXTURES = [
  { id: 'audio-english-16k', kind: 'audio', path: 'D:\\DEV\\dsh-temp\\english-16k.wav' },
  { id: 'audio-imf-spoken-word', kind: 'audio', path: 'D:\\DEV\\dsh-model-as-tool\\.tmp-real-corpus\\imf-spoken-word.wav' },
  { id: 'image-describe-probe', kind: 'image', path: 'D:\\DEV\\describe-probe.jpg' },
  { id: 'image-context-command', kind: 'image', path: 'D:\\DEV\\dsh-context-analysis\\docs\\context-command.png' },
]

/**
 * The calls to make, with the extension that contributes each tool and the
 * argument object taken from that extension's DECLARED input schema (so the
 * host's own input validation is what accepts or refuses them):
 *   stt_transcribe  packages/extension-desert-ant-voz/schemas/stt-transcribe.input.json
 *                   required: audio { path }
 *   describe_image  packages/harness-vision/schemas/describe-image.input.json
 *                   required: image_path
 *   mirage_describe packages/extension-mirage/schema/describe.input.json  required: image
 *   mirage_ocr      packages/extension-mirage/schema/ocr.input.json       required: image
 */
const PLANNED = [
  { toolName: 'stt_transcribe', extension: '@try-works/extension-desert-ant-voz', fixtureKind: 'audio',
    argsFor: fixture => ({ audio: { path: fixture.path } }) },
  { toolName: 'describe_image', extension: '@try-works/harness-vision', fixtureKind: 'image',
    argsFor: fixture => ({ image_path: fixture.path }) },
  { toolName: 'mirage_describe', extension: '@try-works/extension-mirage', fixtureKind: 'image',
    argsFor: fixture => ({ image: fixture.path, sections: ['scene', 'objects', 'text'] }) },
  { toolName: 'mirage_ocr', extension: '@try-works/extension-mirage', fixtureKind: 'image',
    argsFor: fixture => ({ image: fixture.path }) },
]

const argv = process.argv.slice(2)
const flagValue = name => {
  const index = argv.indexOf(name)
  return index === -1 || argv[index + 1] === undefined ? undefined : argv[index + 1]
}
const profile = flagValue('--profile') ?? process.env.TOOL_MODE_PROFILE ?? 'web'
const store = flagValue('--store') ?? process.env.TOOL_MODE_EXTENSION_STORE
  ?? join(process.env.USERPROFILE ?? homedir(), '.dsh', 'profiles', profile, 'extensions')

/** The exact invocation, recorded so the artifact can be reproduced or disputed. */
const command = {
  argv: ['node', 'scripts/probe-speech-vision.mjs', ...argv],
  script: 'scripts/probe-speech-vision.mjs',
  hostModule: 'scripts/lib/ext-matrix-host.mjs',
  extensionStore: store,
  profile,
  node: process.version,
  platform: process.platform,
  outputFile: 'verification/results/decision-model/speech-vision-baseline.json',
}

/** sha256 + byte size of a fixture, or undefined when unreadable. */
async function fixtureFacts(path) {
  try {
    const info = await stat(path)
    if (!info.isFile()) return { exists: true, readable: false, reason: 'not a regular file' }
    const { readFile } = await import('node:fs/promises')
    const bytes = await readFile(path)
    return { exists: true, readable: true, bytes: info.size, sha256: createHash('sha256').update(bytes).digest('hex') }
  } catch (error) {
    return { exists: false, readable: false, reason: error instanceof Error ? error.message : String(error) }
  }
}

/** A result that carries no content is not a pass. Deliberately shape-tolerant. */
function blankResult(value) {
  if (value === undefined || value === null) return true
  if (typeof value === 'string') return value.trim().length === 0
  if (typeof value === 'object') {
    const record = value
    if (Array.isArray(record.content)) {
      const text = record.content
        .map(part => (part && typeof part === 'object' && typeof part.text === 'string' ? part.text : ''))
        .join('')
      if (text.trim().length === 0 && record.content.length === 0) return true
      return false
    }
    return Object.keys(record).length === 0
  }
  return false
}

async function main() {
  const recordedAt = new Date().toISOString()
  const blockedReasons = []
  const fixtures = []
  const observed = { calls: [], tools: {}, activation: [], services: {} }

  // 1. Fixtures first: a missing fixture must block the run, not fail a model.
  for (const fixture of FIXTURES) {
    const facts = await fixtureFacts(fixture.path)
    fixtures.push({ id: fixture.id, kind: fixture.kind, path: fixture.path, ...facts })
    if (facts.readable !== true) {
      blockedReasons.push('fixture ' + fixture.id + ' is not readable at ' + fixture.path + ' (' + (facts.reason ?? 'unknown') + ')')
    }
  }

  // 2. Store + host module preconditions.
  if (!existsSync(store)) {
    blockedReasons.push('extension store does not exist at ' + store + '; install the extensions in profile ' + profile + ' or pass --store')
  }
  if (!existsSync(HOST_MODULE)) {
    blockedReasons.push('the in-process host harness is missing at ' + HOST_MODULE)
  }

  // 3. Only mount the host when the cheap preconditions hold. Mounting loads the
  //    plugin and the installed extension bytes; a failure there is BLOCKED.
  if (blockedReasons.length === 0) {
    let runToolBatch
    try {
      ;({ runToolBatch } = await import(HOST_MODULE_URL))
    } catch (error) {
      blockedReasons.push('the host harness could not be imported: ' + (error instanceof Error ? error.message : String(error)))
    }
    if (runToolBatch !== undefined) {
      const calls = []
      for (const fixture of fixtures) {
        for (const planned of PLANNED) {
          if (planned.fixtureKind !== fixture.kind) continue
          calls.push({
            id: fixture.id + ':' + planned.toolName,
            fixture: fixture.id,
            extension: planned.extension,
            toolName: planned.toolName,
            args: planned.argsFor({ ...fixture }),
          })
        }
      }
      const approvedRoots = [...new Set(FIXTURES.map(fixture => dirname(fixture.path)))]
      const extensions = [...new Set(PLANNED.map(planned => planned.extension))]
      let batch
      try {
        batch = await runToolBatch({ storeDir: store, profile, approvedRoots, extensions, calls })
      } catch (error) {
        blockedReasons.push('the host harness threw while mounting or invoking: ' + (error instanceof Error ? error.message : String(error)))
      }
      if (batch !== undefined) {
        observed.activation = batch.activation ?? []
        observed.services = batch.services ?? {}
        observed.tools = {
          missing: (batch.missingTools ?? []).map(entry => ({ id: entry.id, toolName: entry.toolName, extension: entry.extension })),
        }
        for (const entry of batch.activation ?? []) {
          if (entry.ok !== true) blockedReasons.push('extension ' + entry.extension + ' did not activate: ' + String(entry.detail))
        }
        for (const missing of batch.missingTools ?? []) {
          blockedReasons.push('the host registered no tool named ' + JSON.stringify(missing.toolName) + ' (extension ' + missing.extension + ')')
        }
        for (const call of batch.calls ?? []) {
          const row = {
            id: call.id,
            fixture: call.fixture,
            extension: call.extension,
            toolName: call.toolName,
            ok: call.ok === true,
          }
          if (call.ok === true) {
            row.blank = blankResult(call.result)
            row.result = call.result
          } else {
            row.error = String(call.error)
          }
          observed.calls.push(row)
        }
      }
    }
  }

  // 4. Verdict. BLOCKED outranks FAIL: a missing precondition must never be
  //    reported as a model defect, and an empty result is never a pass.
  const attempted = observed.calls.length
  let status
  if (blockedReasons.length > 0) status = 'BLOCKED'
  else if (attempted === 0) status = 'BLOCKED'
  else if (observed.calls.some(call => call.ok !== true || call.blank === true)) status = 'FAIL'
  else status = 'PASS'

  if (attempted === 0 && blockedReasons.length === 0) {
    blockedReasons.push('no calls were planned; the fixture/plan mapping is empty')
    status = 'BLOCKED'
  }

  const artifact = {
    status,
    command,
    fixtures,
    observed: {
      ...observed,
      attemptedCalls: attempted,
      blockedReasons,
      correctnessJudged: false,
      correctnessNote:
        'No expected value is recorded by this script and none may be inferred from it. Ground truth is the '
        + 'operator-authored blind files described in verification/fixtures/decision-model/README-speech-vision.md; '
        + 'a PASS here means every planned call returned a non-empty result, not that any result is correct.',
    },
    recordedAt,
  }

  await mkdir(dirname(OUT_FILE), { recursive: true })
  await writeFile(OUT_FILE, JSON.stringify(artifact, null, 2) + '\n')

  // 5. Console summary: statuses and reasons only. Raw outputs live in the artifact.
  console.log('probe-speech-vision: ' + status + ' (' + attempted + ' call(s) attempted)')
  for (const reason of blockedReasons) console.log('  blocked: ' + reason)
  for (const call of observed.calls) {
    const verdict = call.ok !== true ? 'ERROR' : call.blank === true ? 'EMPTY' : 'result'
    console.log('  ' + verdict.padEnd(7) + ' ' + call.id + (call.error === undefined ? '' : ' :: ' + call.error))
  }
  console.log('wrote ' + artifact.command.outputFile)

  process.exitCode = status === 'PASS' ? 0 : status === 'FAIL' ? 1 : 2
}

await main()
