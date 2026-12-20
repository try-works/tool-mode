/**
 * Apple-silicon (MLX) Laya extension — a separate MLX extension for macOS.
 *
 * Exposes STANDARD contracts: decision.test and decision.choose. The model is the
 * third-party MLX 8-bit conversion of the Laya typed-decisions checkpoint
 * (cavi-ai/laya-MLX-8bit); a Python helper answers through the model's own predict
 * API (state = the supplied text/decision, question = predicate/decision).
 *
 * This is NOT the pinned ONNX runtime and claims no equivalence to it.
 */

import { execFile } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

import {
  defineExtension,
  type ExtensionContextV1,
  type ExtensionInstanceV1,
  type JsonObject,
  type ModelProviderV1,
} from '@try-works/tool-mode-extension-sdk'

const MODEL_ID = 'laya-mlx'
const IMPL_TEST = 'laya-mlx-decision-test'
const IMPL_CHOOSE = 'laya-mlx-decision-choose'
const IMPL_SCORE = 'laya-mlx-decision-score'
const PYTHON = process.env['LAYA_MLX_PYTHON'] ?? '/Users/erik/DEV/python312/bin/python3'
const MLX_DIR = process.env['LAYA_MLX_DIR'] ?? '/Users/erik/DEV/laya-mlx'
const HELPER = join(dirname(fileURLToPath(import.meta.url)), '..', 'answer.py')

interface HelperAnswer {
  readonly probabilities?: Record<string, number>
  readonly answer?: string
}

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) throw signal.reason instanceof Error ? signal.reason : new Error('aborted')
}

interface HelperRequest {
  readonly task: 'test' | 'choose' | 'score'
  readonly state: string
  readonly question: string
  readonly options?: readonly string[]
  readonly levels?: readonly string[]
}

function runMlx(request: HelperRequest, signal: AbortSignal): Promise<HelperAnswer> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      PYTHON,
      [HELPER],
      { timeout: 180_000, env: { ...process.env, LAYA_MLX_DIR: MLX_DIR } },
      (error, stdout, stderr) => {
        if (error !== null) {
          reject(new Error('laya-mlx helper failed: ' + ((stderr || error.message) ?? '').slice(0, 400)))
          return
        }
        try {
          resolve(JSON.parse(stdout) as HelperAnswer)
        } catch {
          reject(new Error('laya-mlx helper returned non-JSON: ' + stdout.slice(0, 200)))
        }
      },
    )
    signal.addEventListener('abort', () => { child.kill() }, { once: true })
    child.stdin?.end(JSON.stringify(request))
  })
}

function confidenceFromMargin(margin: number): 'confident' | 'likely' | 'tentative' {
  return margin >= 0.72 ? 'confident' : margin >= 0.3 ? 'likely' : 'tentative'
}

function topTwoMargin(probabilities: Record<string, number>): number {
  const values = Object.values(probabilities).map(Number).sort((a, b) => b - a)
  return values.length >= 2 ? values[0]! - values[1]! : 0
}

function createLayaMlxProvider(): ModelProviderV1 {
  let disposed = false
  return {
    async inspect(signal) {
      throwIfAborted(signal)
      return {
        readiness: 'prepared-cold',
        features: ['decision-family', 'mlx'],
        missing: [],
        runtimeVersion: 'mlx 0.33.0 / mlx-embeddings 0.1.0',
        reason: 'laya-mlx: Python MLX backend (cavi-ai/laya-MLX-8bit typed-decisions)',
      }
    },
    async load(request) {
      throwIfAborted(request.signal)
    },
    async unload(signal) {
      throwIfAborted(signal)
    },
    async invoke({ implementationId, input, context: invocation }): Promise<JsonObject> {
      throwIfAborted(invocation.signal)
      if (disposed) throw new Error('laya-mlx provider disposed')
      if (implementationId !== IMPL_TEST && implementationId !== IMPL_CHOOSE && implementationId !== IMPL_SCORE) {
        throw new Error('this extension implements ' + IMPL_TEST + ', ' + IMPL_CHOOSE + ' and ' + IMPL_SCORE + ', not ' + JSON.stringify(implementationId))
      }
      if (implementationId === IMPL_TEST) {
        const text = input['text']
        const predicate = input['predicate']
        if (typeof text !== 'string' || text.length === 0) throw new Error('argument "text" must be a non-empty string')
        if (typeof predicate !== 'string' || predicate.length === 0) throw new Error('argument "predicate" must be a non-empty string')
        const answer = await runMlx({ task: 'test', state: text, question: predicate }, invocation.signal)
        const probabilities = answer.probabilities ?? {}
        const yes = Number(probabilities['yes'] ?? 0)
        const no = Number(probabilities['no'] ?? 0)
        const margin = Math.abs(yes - no)
        return {
          verdict: yes >= no,
          confidence: confidenceFromMargin(margin),
          evidence: 'Laya (MLX 8-bit) yes ' + yes.toFixed(4) + ' / no ' + no.toFixed(4) + '; margin ' + margin.toFixed(4),
        }
      }
      if (implementationId === IMPL_SCORE) {
        const criterion = input['criterion']
        const options = input['options']
        if (typeof criterion !== 'string' || criterion.length === 0) throw new Error('argument "criterion" must be a non-empty string')
        if (!Array.isArray(options) || options.length < 1 || options.some(o => typeof o !== 'string' || o.length === 0)) {
          throw new Error('argument "options" must be one or more non-empty strings')
        }
        const levels = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10']
        const scores: JsonObject[] = []
        for (let index = 0; index < options.length; index += 1) {
          const option = options[index] as string
          const answer = await runMlx({ task: 'score', state: option, question: criterion, levels }, invocation.signal)
          const probabilities = answer.probabilities ?? {}
          let expected = 0
          for (let i = 0; i < levels.length; i += 1) expected += i * Number(probabilities[String(i)] ?? 0)
          scores.push({ index, score: Math.round(Math.min(10, Math.max(0, expected)) * 100) / 100 })
        }
        return { scores }
      }
      const decision = input['decision']
      const options = input['options']
      if (typeof decision !== 'string' || decision.length === 0) throw new Error('argument "decision" must be a non-empty string')
      if (!Array.isArray(options) || options.length < 2 || options.some(o => typeof o !== 'string' || o.length === 0)) {
        throw new Error('argument "options" must be at least two non-empty strings')
      }
      const answer = await runMlx({ task: 'choose', state: decision, question: decision, options: options as string[] }, invocation.signal)
      const probabilities = answer.probabilities ?? {}
      let chosen = -1
      let best = -1
      for (let index = 0; index < options.length; index += 1) {
        const value = Number(probabilities[options[index] as string] ?? 0)
        if (value > best) { best = value; chosen = index }
      }
      if (chosen < 0) throw new Error('the MLX answer carried no probability for any offered option')
      const margin = topTwoMargin(probabilities)
      return {
        chosen,
        confidence: confidenceFromMargin(margin),
        reason: 'Laya (MLX 8-bit) chose ' + JSON.stringify(options[chosen]) + '; margin ' + margin.toFixed(4),
      }
    },
    async dispose() {
      disposed = true
    },
  }
}

export default defineExtension({
  apiVersion: 1,
  async create(context: ExtensionContextV1): Promise<ExtensionInstanceV1> {
    return {
      async createProvider({ modelId }) {
        if (modelId !== MODEL_ID) throw new Error('this extension implements the "' + MODEL_ID + '" model, not "' + modelId + '"')
        return createLayaMlxProvider()
      },
      async dispose(reason) {
        context.logger.log('debug', 'laya-mlx extension disposed: ' + reason)
      },
    }
  },
})