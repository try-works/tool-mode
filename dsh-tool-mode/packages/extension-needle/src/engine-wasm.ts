/**
 * Cactus WASM engine path for extension-needle.
 *
 * On hosts without the Windows `needle.exe` the same Cactus model (needle3.cact) can be
 * driven through the Cactus WASM engine (cactus.js + cactus.wasm) that the mirage
 * extension already pins: `_cactus_load` the weights, `_cactus_init(system, toolsJson, 0)`,
 * then `_cactus_complete(prompt, 0, 0, maxNewTokens, out, capacity)` and parse the same
 * call envelope the CLI prints. Verified on darwin/arm64 by a provider-level probe.
 *
 * @module engine-wasm
 */

/* oxlint-disable anti-slop/no-unknown-parameters, anti-slop/no-unsafe-dictionary-type, anti-slop/require-safety-comment-for-type-assertion -- SAFETY: the Emscripten module is a dynamic C boundary; every pointer/string crosses UTF8ToString and the parsed JSON is narrowed by readEngineEnvelope. */

import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'

import { buildToolsDocument, EngineCallError, readEngineEnvelope, type EngineRequest, type EngineResult } from './engine.ts'

/** Paths of the Cactus WASM engine loader and binary. */
export interface CactusWasmAssets {
  readonly loaderPath: string
  readonly wasmPath: string
}

/** Allocate a NUL-terminated UTF-8 string in the module heap. */
function stringPointer(mod: Record<string, any>, text: string): number {
  const bytes = Buffer.from(text, 'utf8')
  const pointer = mod._malloc(bytes.byteLength + 1)
  mod.HEAPU8.set(bytes, pointer)
  mod.HEAPU8[pointer + bytes.byteLength] = 0
  return pointer
}

/**
 * Run one completion through the Cactus WASM engine.
 * @param request - the same typed request the CLI engine receives.
 * @param wasm - verified loader and wasm paths.
 * @param signal - cancellation; checked before and after the synchronous call.
 * @returns the parsed envelope in the EngineResult shape.
 */
export async function invokeEngineWasm(request: EngineRequest, wasm: CactusWasmAssets, signal?: AbortSignal): Promise<EngineResult> {
  const aborted = (): boolean => signal?.aborted === true
  if (aborted()) throw new EngineCallError('the invocation was cancelled before the engine started', undefined as never)
  const require = createRequire(import.meta.url)
  const create = require(wasm.loaderPath) as (options: { readonly wasmBinary: Uint8Array }) => Promise<Record<string, any>>
  const mod = await create({ wasmBinary: Uint8Array.from(readFileSync(wasm.wasmPath)) })
  const argv = ['cactus-wasm', wasm.wasmPath, request.weightsPath, '--max', String(request.maxNewTokens)]
  if (typeof request.threads === 'number' && request.threads > 0) mod['_cactus_set_threads'](request.threads)
  const weights = readFileSync(request.weightsPath)
  const weightsPointer = mod['_malloc'](weights.byteLength)
  mod['HEAPU8'].set(weights, weightsPointer)
  const loaded = mod['_cactus_load'](weightsPointer, BigInt(weights.byteLength))
  mod['_free'](weightsPointer)
  if (loaded < 0) throw new EngineCallError('the Cactus WASM engine could not load the model: ' + mod['UTF8ToString'](mod['_cactus_last_error']()), undefined as never)
  if ((mod['_cactus_models']() & 1) === 0) throw new EngineCallError('the Cactus archive is not a language model', undefined as never)
  const systemPointer = stringPointer(mod, request.system ?? '')
  const toolsJson = request.tools.length > 0 ? buildToolsDocument(request.tools) : undefined
  const toolsPointer = toolsJson === undefined ? 0 : stringPointer(mod, toolsJson)
  const initCode = mod['_cactus_init'](systemPointer, toolsPointer, 0)
  mod['_free'](systemPointer)
  if (toolsPointer !== 0) mod['_free'](toolsPointer)
  if (initCode < 0) throw new EngineCallError('the Cactus WASM engine init failed: ' + mod['UTF8ToString'](mod['_cactus_last_error']()), undefined as never)
  const promptPointer = stringPointer(mod, request.prompt)
  const outPointer = mod['_malloc'](request.maxOutputBytes)
  mod['HEAPU8'][outPointer] = 0
  let code = 0
  try {
    code = mod['_cactus_complete'](promptPointer, 0, 0, request.maxNewTokens, outPointer, request.maxOutputBytes)
    if (aborted()) throw new EngineCallError('the invocation was cancelled during the engine call', undefined as never)
    if (code < 0) {
      const text = mod['UTF8ToString'](outPointer)
      throw new EngineCallError('the Cactus WASM engine failed: ' + (text !== '' ? text.slice(0, 400) : mod['UTF8ToString'](mod['_cactus_last_error']())), undefined as never)
    }
    const text = mod['UTF8ToString'](outPointer)
    const envelope = readEngineEnvelope(text)
    return {
      envelope,
      outcome: { kind: 'exited', exitCode: 0, stdout: text, stderr: '' } as never,
      argv,
    }
  } finally {
    mod['_free'](promptPointer)
    mod['_free'](outPointer)
  }
}