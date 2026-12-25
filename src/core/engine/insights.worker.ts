import { generateV3InsightsFromFacts, type GenerateV3InsightsInput } from './v3FactsEngine'

export type InsightsWorkerRequest = { mode: 'v3-facts'; input: GenerateV3InsightsInput }

self.onmessage = (event: MessageEvent<InsightsWorkerRequest>) => {
  try {
    const payload = event.data
    const result = generateV3InsightsFromFacts(payload.input)
    self.postMessage({ ok: true, result })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Worker analysis failed'
    self.postMessage({ ok: false, error: message })
  }
}
