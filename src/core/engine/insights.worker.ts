import { generateInsights, type GenerateInsightsInput } from './generator'
import { generateV3InsightsFromFacts, type GenerateV3InsightsInput } from './v3FactsEngine'

export type InsightsWorkerRequest =
  | GenerateInsightsInput
  | { mode: 'v3-facts'; input: GenerateV3InsightsInput }

self.onmessage = (event: MessageEvent<InsightsWorkerRequest>) => {
  try {
    const payload = event.data
    const result =
      payload && typeof payload === 'object' && 'mode' in payload && payload.mode === 'v3-facts'
        ? generateV3InsightsFromFacts(payload.input)
        : generateInsights(payload as GenerateInsightsInput)
    self.postMessage({ ok: true, result })
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Worker analysis failed'
    self.postMessage({ ok: false, error: message })
  }
}
