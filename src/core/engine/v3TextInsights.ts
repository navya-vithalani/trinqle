import type { AnswerValue, Day, FactRow, Qubit, Trinket } from '../../data/types'
import { formatValue, type PhrasingFormatOptions } from './phrasing'
import { mannWhitneyU } from './stats'
import type { OutcomeSeries, RawCandidate } from './types'

export interface V3TextAnswerInput {
  date: string
  qubitId: string
  value: AnswerValue
}

interface WrittenPiece {
  date: string
  sourceKey: string
  sourceLabel: string
  text: string
  tokens: string[]
  tokenSet: Set<string>
}

function tokenizeWords(raw: string): string[] {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return []
  return cleaned.split(' ').filter((w) => w.length >= 2)
}

function extractNgrams(tokens: string[], minLen = 2, maxLen = 4): string[] {
  const out = new Set<string>()
  for (let i = 0; i < tokens.length; i++) {
    for (let len = minLen; len <= maxLen && i + len <= tokens.length; len++) {
      const slice = tokens.slice(i, i + len)
      if (new Set(slice).size === 1) continue
      out.add(slice.join(' '))
    }
  }
  return Array.from(out)
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let inter = 0
  for (const tok of a) {
    if (b.has(tok)) inter++
  }
  const union = a.size + b.size - inter
  return union > 0 ? inter / union : 0
}

/**
 * Language-agnostic writing insights: repeated phrases (filtering >70% boilerplate),
 * phrase-vs-outcome Mann-Whitney tests, and entries reading closely alike.
 */
export function collectV3TextCandidates(params: {
  facts: FactRow[]
  dates: string[]
  factByDate: Map<string, FactRow>
  dayByDate: Map<string, Day>
  textAnswers: V3TextAnswerInput[]
  qubitsById: Map<string, Qubit>
  trinketsById: Map<string, Trinket>
  outcomes: OutcomeSeries[]
  discardedSet: Set<string>
  phrasingOpts: PhrasingFormatOptions
  formatQubitLabel: (qubit: Qubit, trinketTitle: string | undefined) => string
  rawCandidates: RawCandidate[]
  maxTests: number
  testsEvaluated: number
}): number {
  const {
    facts,
    dates,
    factByDate,
    dayByDate,
    textAnswers,
    qubitsById,
    trinketsById,
    outcomes,
    discardedSet,
    phrasingOpts,
    formatQubitLabel,
    rawCandidates,
    maxTests,
  } = params
  let testsEvaluated = params.testsEvaluated

  const writtenPieces: WrittenPiece[] = []
  for (const d of dayByDate.values()) {
    if (!factByDate.has(d.date) || !d.highlight?.trim()) continue
    const toks = tokenizeWords(d.highlight)
    if (toks.length >= 2) {
      writtenPieces.push({
        date: d.date,
        sourceKey: 'highlight',
        sourceLabel: 'Daily highlight',
        text: d.highlight.trim(),
        tokens: toks,
        tokenSet: new Set(toks),
      })
    }
  }
  for (const ans of textAnswers) {
    if (!factByDate.has(ans.date) || typeof ans.value !== 'string') continue
    const q = qubitsById.get(ans.qubitId)
    if (!q || q.kind !== 'text') continue
    const toks = tokenizeWords(ans.value)
    if (toks.length >= 2) {
      writtenPieces.push({
        date: ans.date,
        sourceKey: `qubit:${q.id}`,
        sourceLabel: formatQubitLabel(q, trinketsById.get(q.trinketId)?.title),
        text: ans.value.trim(),
        tokens: toks,
        tokenSet: new Set(toks),
      })
    }
  }

  if (facts.length < 6 || writtenPieces.length < 3) {
    return testsEvaluated
  }

  // Phrase frequency across distinct dates (skip >70% boilerplate n-grams)
  const phraseDates = new Map<string, Set<string>>()
  for (const p of writtenPieces) {
    for (const gram of extractNgrams(p.tokens)) {
      const set = phraseDates.get(gram) ?? new Set<string>()
      set.add(p.date)
      phraseDates.set(gram, set)
    }
  }
  const maxBoilerplateDays = Math.floor(facts.length * 0.7)
  const repeatedPhrases = Array.from(phraseDates.entries())
    .filter(([, ds]) => ds.size >= 3 && ds.size <= maxBoilerplateDays)
    .sort((a, b) => b[1].size - a[1].size)
    .slice(0, 15)

  for (const [phrase, ds] of repeatedPhrases) {
    const recentEv = Array.from(ds).sort().slice(-5).map((date) => ({ date }))
    const sig = `phrase_freq|${phrase}`
    if (!discardedSet.has(sig)) {
      const pct = Math.round((ds.size / facts.length) * 100)
      rawCandidates.push({
        test: {
          id: sig,
          testType: 'phrase_frequency',
          driverKey: phrase,
          driverLabel: phrase,
          driverKind: 'phrase',
          outcomeKey: 'writing',
          outcomeLabel: 'Writing',
          outcomeKind: 'scale',
          lag: 0,
        },
        kind: 'text',
        n: facts.length,
        pValue: Math.max(0.005, 1 / (ds.size * 5)),
        effectSize: pct / 100,
        direction: 'neutral',
        headline: `Repeated phrase in your writing: "${phrase}"`,
        facts: [`Appeared across ${ds.size} distinct days (${pct}% of logged days).`],
        evidenceDays: recentEv,
        highlightPhrase: phrase,
        surprise: Math.min(8.5, Math.max(2.0, ds.size * 1.1)),
        signature: sig,
      })
    }

    for (const outcome of outcomes.slice(0, 6)) {
      if (testsEvaluated >= maxTests) break
      const g1: number[] = []
      const g0: number[] = []
      for (let i = 0; i < dates.length; i++) {
        const ov = outcome.detrendedValues[i]
        if (ov === null) continue
        if (ds.has(dates[i])) g1.push(ov)
        else g0.push(ov)
      }
      if (g1.length >= 3 && g0.length >= 5) {
        testsEvaluated++
        const mwu = mannWhitneyU(g1, g0)
        const diff = mwu.mean1 - mwu.mean0
        const dir = diff > 0 ? 'positive' : diff < 0 ? 'negative' : 'neutral'
        const sigP = `phrase_driver|${phrase}|${outcome.key}|${dir}`
        if (!discardedSet.has(sigP)) {
          rawCandidates.push({
            test: {
              id: sigP,
              testType: 'phrase_driver',
              driverKey: phrase,
              driverLabel: `"${phrase}"`,
              driverKind: 'phrase',
              outcomeKey: outcome.key,
              outcomeLabel: outcome.label,
              outcomeKind: outcome.kind,
              unit: outcome.unit,
              lag: 0,
            },
            kind: 'text',
            n: g1.length + g0.length,
            pValue: mwu.pValue,
            effectSize: mwu.cliffsDelta,
            direction: dir,
            headline: `When writing "${phrase}", ${outcome.label} was ${dir === 'positive' ? 'higher' : 'lower'}`,
            facts: [
              `${outcome.label} averaged ${formatValue(mwu.mean1, outcome.unit, phrasingOpts)} on "${phrase}" days vs ${formatValue(mwu.mean0, outcome.unit, phrasingOpts)} otherwise.`,
            ],
            evidenceDays: recentEv,
            highlightPhrase: phrase,
            surprise: Math.min(10.0, Math.max(2.0, Math.abs(mwu.cliffsDelta) * 9.5)),
            signature: sigP,
          })
        }
      }
    }
  }

  // Days that read alike (strictly within same sourceKey)
  const bySource = new Map<string, WrittenPiece[]>()
  for (const p of writtenPieces) {
    const list = bySource.get(p.sourceKey) ?? []
    list.push(p)
    bySource.set(p.sourceKey, list)
  }
  for (const [sKey, list] of bySource.entries()) {
    if (list.length < 4) continue
    const recent = list.slice(-40)
    let bestPair: { a: WrittenPiece; b: WrittenPiece; sim: number } | null = null
    for (let i = 0; i < recent.length; i++) {
      for (let j = i + 1; j < recent.length; j++) {
        if (recent[i].date === recent[j].date) continue
        if (recent[i].tokenSet.size < 4 || recent[j].tokenSet.size < 4) continue
        const sim = jaccardSimilarity(recent[i].tokenSet, recent[j].tokenSet)
        if (sim >= 0.45 && (!bestPair || sim > bestPair.sim)) {
          bestPair = { a: recent[i], b: recent[j], sim }
        }
      }
    }
    if (bestPair) {
      const sig = `days_alike|${sKey}|${bestPair.a.date}|${bestPair.b.date}`
      if (!discardedSet.has(sig)) {
        const pct = Math.round(bestPair.sim * 100)
        rawCandidates.push({
          test: {
            id: sig,
            testType: 'days_alike',
            driverKey: sKey,
            driverLabel: bestPair.a.sourceLabel,
            driverKind: 'phrase',
            outcomeKey: sKey,
            outcomeLabel: bestPair.a.sourceLabel,
            outcomeKind: 'scale',
            lag: 0,
          },
          kind: 'text',
          n: list.length,
          pValue: Math.max(0.005, 1 - bestPair.sim),
          effectSize: bestPair.sim,
          direction: 'neutral',
          headline: `Two ${bestPair.a.sourceLabel} entries read closely alike (${pct}% overlap)`,
          facts: [`${bestPair.a.date} and ${bestPair.b.date} share very similar wording.`],
          evidenceDays: [
            { date: bestPair.a.date, highlights: bestPair.a.text },
            { date: bestPair.b.date, highlights: bestPair.b.text },
          ],
          surprise: Math.min(8.5, Math.max(2.5, bestPair.sim * 9.0)),
          signature: sig,
        })
      }
    }
  }

  return testsEvaluated
}
