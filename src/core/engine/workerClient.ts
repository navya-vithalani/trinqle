import { generateInsights, type GenerateInsightsInput } from './generator'
import { generateV3InsightsFromFacts, type GenerateV3InsightsInput } from './v3FactsEngine'
import type { EngineRunOutput } from './types'

function postToWorker(
  payload: GenerateInsightsInput | { mode: 'v3-facts'; input: GenerateV3InsightsInput },
  fallback: () => EngineRunOutput
): Promise<EngineRunOutput> {
  if (typeof Worker === 'undefined') {
    return Promise.resolve(fallback())
  }

  return new Promise<EngineRunOutput>((resolve) => {
    let worker: Worker | null = null
    try {
      worker = new Worker(new URL('./insights.worker.ts', import.meta.url), {
        type: 'module',
      })
      worker.onmessage = (
        event: MessageEvent<{ ok: boolean; result?: EngineRunOutput; error?: string }>
      ) => {
        worker?.terminate()
        if (event.data?.ok && event.data.result) {
          resolve(event.data.result)
        } else {
          resolve(fallback())
        }
      }
      worker.onerror = () => {
        worker?.terminate()
        resolve(fallback())
      }
      worker.postMessage(payload)
    } catch {
      worker?.terminate()
      resolve(fallback())
    }
  })
}

/**
 * Runs generateInsights inside a Web Worker when available, keeping the UI responsive.
 * Falls back cleanly to direct execution in Node tests or workerless environments.
 */
export async function runInsightsAsync(
  input: GenerateInsightsInput
): Promise<EngineRunOutput> {
  return postToWorker(input, () => generateInsights(input))
}

/**
 * Runs the v3 Facts-backed Insights engine inside the Web Worker cleanly.
 */
export async function runV3InsightsAsync(
  input: GenerateV3InsightsInput
): Promise<EngineRunOutput> {
  return postToWorker({ mode: 'v3-facts', input }, () => generateV3InsightsFromFacts(input))
}
