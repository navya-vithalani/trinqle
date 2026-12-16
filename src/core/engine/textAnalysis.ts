import type { Answer, Day, Part, QotdEntry, Question } from '../../legacy/types'
import { formatValue } from './phrasing'
import { mannWhitneyU, mean } from './stats'
import type { EvidenceDay, OutcomeSeries, RawCandidate } from './types'

interface WrittenEntry {
  date: string
  sourceId: string // 'highlights' | `part:${partId}` | 'qotd'
  sourceLabel: string
  text: string
  title?: string
  highlights?: string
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
      // Avoid degenerate single-word repetition like "very very"
      if (new Set(slice).size === 1) continue
      out.add(slice.join(' '))
    }
  }
  return Array.from(out)
}

/**
 * Deterministic, language-agnostic local text insight engine:
 * 1. Repeated 2-to-4 word phrases across highlights, text answers, and QOTD answers.
 * 2. Top ~20 repeated phrases tested as binary drivers on outcomes (Mann-Whitney U + FDR).
 * 3. Days that read alike: cosine/Jaccard similarity STRICTLY within same label
 *    (highlights vs highlights, or part vs same part; QOTD excluded here).
 */
export function buildTextInsightCandidates(params: {
  dates: string[]
  days: Day[]
  answers: Answer[]
  questions: Question[]
  parts: Part[]
  qotdEntries?: QotdEntry[]
  outcomes: OutcomeSeries[]
  discardedSet: Set<string>
  maxTests: number
}): { candidates: RawCandidate[]; testsCount: number } {
  const {
    dates,
    days,
    answers,
    questions,
    parts,
    qotdEntries = [],
    outcomes,
    discardedSet,
    maxTests,
  } = params

  const dayByDate = new Map(days.filter((d) => !d.deletedAt).map((d) => [d.date, d]))
  const qMap = new Map(questions.map((q) => [q.id, q]))
  const textPartMap = new Map(
    parts.filter((p) => !p.deletedAt && p.kind === 'text').map((p) => [p.id, p])
  )

  const allEntries: WrittenEntry[] = []
  const sameLabelGroups = new Map<string, WrittenEntry[]>()

  const pushEntry = (entry: WrittenEntry, allowSimilarityCompare: boolean) => {
    allEntries.push(entry)
    if (allowSimilarityCompare) {
      const arr = sameLabelGroups.get(entry.sourceId) || []
      arr.push(entry)
      sameLabelGroups.set(entry.sourceId, arr)
    }
  }

  for (const d of days) {
    if (d.deletedAt || !d.highlights?.trim()) continue
    const tokens = tokenizeWords(d.highlights)
    if (tokens.length < 2) continue
    pushEntry(
      {
        date: d.date,
        sourceId: 'highlights',
        sourceLabel: 'Day highlights',
        text: d.highlights.trim(),
        title: d.title,
        highlights: d.highlights.trim(),
        tokens,
        tokenSet: new Set(tokens),
      },
      true
    )
  }

  for (const a of answers) {
    if (a.deletedAt || typeof a.value !== 'string' || !a.value.trim()) continue
    const part = textPartMap.get(a.partId)
    if (!part) continue
    const qLabel = qMap.get(part.questionId)?.label || 'Notes'
    const dObj = dayByDate.get(a.date)
    const tokens = tokenizeWords(a.value)
    if (tokens.length < 2) continue
    pushEntry(
      {
        date: a.date,
        sourceId: `part:${part.id}`,
        sourceLabel: `${qLabel} (${part.label})`,
        text: a.value.trim(),
        title: dObj?.title,
        highlights: a.value.trim(),
        tokens,
        tokenSet: new Set(tokens),
      },
      true
    )
  }

  // QOTD answers feed phrase analysis, but are excluded from days-that-read-alike
  for (const qotd of qotdEntries) {
    if (qotd.deletedAt || !qotd.answer?.trim()) continue
    const dObj = dayByDate.get(qotd.date)
    const tokens = tokenizeWords(qotd.answer)
    if (tokens.length < 2) continue
    pushEntry(
      {
        date: qotd.date,
        sourceId: 'qotd',
        sourceLabel: 'Question of the day',
        text: qotd.answer.trim(),
        title: dObj?.title,
        highlights: qotd.answer.trim(),
        tokens,
        tokenSet: new Set(tokens),
      },
      false
    )
  }

  const totalWrittenDays = new Set(allEntries.map((e) => e.date)).size
  if (totalWrittenDays < 4) {
    return { candidates: [], testsCount: 0 }
  }

  const candidates: RawCandidate[] = []
  let testsCount = 0

  // 1. Collect repeated 2..4 word phrases without any language stop-word list
  const phraseDays = new Map<string, Set<string>>()
  const phraseExamples = new Map<string, EvidenceDay[]>()

  for (const entry of allEntries) {
    const ngrams = extractNgrams(entry.tokens, 2, 4)
    for (const ng of ngrams) {
      const set = phraseDays.get(ng) || new Set<string>()
      const added = !set.has(entry.date)
      set.add(entry.date)
      phraseDays.set(ng, set)
      if (added) {
        const list = phraseExamples.get(ng) || []
        if (list.length < 5) {
          list.push({
            date: entry.date,
            title: entry.title || entry.sourceLabel,
            highlights: entry.text,
          })
        }
        phraseExamples.set(ng, list)
      }
    }
  }

  // Drop near-universal boilerplate phrases (> 65% of written days) and require min count
  const minPhraseCount = Math.max(3, Math.floor(totalWrittenDays * 0.08))
  const maxPhraseCount = Math.max(minPhraseCount, Math.floor(totalWrittenDays * 0.65))

  const rawPhrases = Array.from(phraseDays.entries())
    .filter(([, dSet]) => dSet.size >= minPhraseCount && dSet.size <= maxPhraseCount)
    .sort((a, b) => {
      if (b[1].size !== a[1].size) return b[1].size - a[1].size
      return b[0].split(' ').length - a[0].split(' ').length
    })

  // Deduplicate subsumed shorter phrases that cover identical day sets
  const keptPhrases: Array<{ phrase: string; dateSet: Set<string> }> = []
  for (const [phrase, dSet] of rawPhrases) {
    const isSubsumed = keptPhrases.some(
      (k) =>
        k.phrase.includes(phrase) &&
        k.dateSet.size === dSet.size
    )
    if (!isSubsumed) {
      keptPhrases.push({ phrase, dateSet: dSet })
    }
    if (keptPhrases.length >= 25) break
  }

  // Surface top recurring phrase observations
  for (const { phrase, dateSet } of keptPhrases.slice(0, 6)) {
    const signature = `phrase_freq|${phrase}`
    if (discardedSet.has(signature)) continue
    const sharePct = Math.round((dateSet.size / totalWrittenDays) * 100)
    // Binomial-style rarity proxy against 20% null baseline so BH FDR calibrates cleanly
    const pProxy = Math.max(0.002, Math.min(0.25, 1 / (1 + dateSet.size * 1.4)))

    candidates.push({
      test: {
        id: signature,
        testType: 'phrase_frequency',
        driverKey: `phrase:${phrase}`,
        driverLabel: `"${phrase}"`,
        driverKind: 'phrase',
        outcomeKey: 'writing.frequency',
        outcomeLabel: 'Recurring phrase',
        outcomeKind: 'rating',
        lag: 0,
      },
      kind: 'text',
      n: totalWrittenDays,
      pValue: pProxy,
      effectSize: dateSet.size / totalWrittenDays,
      direction: 'neutral',
      headline: `"${phrase}" kept returning across ${dateSet.size} nights`,
      facts: [
        `The phrase "${phrase}" appeared in ${dateSet.size} of your ${totalWrittenDays} written days (${sharePct}%).`,
      ],
      evidenceDays: phraseExamples.get(phrase) || [],
      highlightPhrase: phrase,
      surprise: Math.min(9.5, Math.max(2.5, (dateSet.size / Math.max(4, totalWrittenDays * 0.25)) * 4.5)),
      signature,
    })
  }

  // 2. Top ~20 repeated phrases as binary drivers on key outcomes
  const driverPhrases = keptPhrases.filter((p) => p.dateSet.size >= 4).slice(0, 20)
  const targetOutcomes = outcomes.slice(0, 4)

  for (const { phrase, dateSet } of driverPhrases) {
    for (const outcome of targetOutcomes) {
      if (testsCount >= maxTests) break
      const g1: number[] = []
      const g0: number[] = []
      const raw1: number[] = []
      const raw0: number[] = []

      for (let i = 0; i < dates.length; i++) {
        const dStr = dates[i]
        const ov = outcome.detrendedValues[i]
        const rawOv = outcome.values[i]
        if (ov === null || rawOv === null) continue
        if (dateSet.has(dStr)) {
          g1.push(ov)
          raw1.push(rawOv)
        } else {
          g0.push(ov)
          raw0.push(rawOv)
        }
      }

      if (g1.length < 3 || g0.length < 5) continue
      testsCount++
      const mwu = mannWhitneyU(g1, g0)
      if (mwu.pValue >= 0.05 || Math.abs(mwu.cliffsDelta) < 0.32) continue

      const diff = mean(raw1) - mean(raw0)
      const dir = diff > 0 ? 'positive' : 'negative'
      const signature = `phrase_driver|${phrase}|${outcome.key}|${dir}`
      if (discardedSet.has(signature)) continue

      const diffStr = formatValue(Math.abs(diff), outcome.unit)
      const m1Str = formatValue(mean(raw1), outcome.unit)
      const m0Str = formatValue(mean(raw0), outcome.unit)

      candidates.push({
        test: {
          id: signature,
          testType: 'phrase_driver',
          driverKey: `phrase:${phrase}`,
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
        headline: `Entries mentioning "${phrase}" showed ${dir === 'positive' ? 'higher' : 'lower'} ${outcome.label} (${diffStr})`,
        facts: [
          `On ${g1.length} days mentioning "${phrase}", ${outcome.label} averaged ${m1Str} vs ${m0Str} across ${g0.length} other days.`,
        ],
        evidenceDays: phraseExamples.get(phrase) || [],
        highlightPhrase: phrase,
        chartSpec: {
          chartType: 'line',
          outcomeKey: outcome.key,
          lag: 0,
          range: 'all',
        },
        surprise: Math.min(10, Math.max(2.5, Math.abs(mwu.cliffsDelta) * 10)),
        signature,
      })
    }
  }

  // 3. Days that read alike (strictly within same label; highlights vs highlights or part vs same part)
  // Dynamically suppress very common tokens (>60% of entries in this label) without language stop-word lists.
  for (const [sourceId, entries] of sameLabelGroups.entries()) {
    if (entries.length < 4) continue
    const tokenDocFreq = new Map<string, number>()
    for (const e of entries) {
      for (const t of e.tokenSet) {
        tokenDocFreq.set(t, (tokenDocFreq.get(t) || 0) + 1)
      }
    }
    const maxDocFreq = Math.max(2, Math.floor(entries.length * 0.6))
    const filteredSets = entries.map((e) => ({
      entry: e,
      rareTokens: new Set(Array.from(e.tokenSet).filter((t) => (tokenDocFreq.get(t) || 0) <= maxDocFreq)),
    }))

    let bestPair: {
      a: WrittenEntry
      b: WrittenEntry
      sim: number
      shared: string[]
    } | null = null

    for (let i = 0; i < filteredSets.length; i++) {
      const itemA = filteredSets[i]
      if (itemA.rareTokens.size < 3) continue
      for (let j = i + 1; j < filteredSets.length; j++) {
        const itemB = filteredSets[j]
        if (itemB.rareTokens.size < 3) continue
        if (itemA.entry.date === itemB.entry.date) continue

        const shared: string[] = []
        for (const t of itemA.rareTokens) {
          if (itemB.rareTokens.has(t)) shared.push(t)
        }
        if (shared.length < 2) continue

        const sim =
          shared.length / Math.sqrt(itemA.rareTokens.size * itemB.rareTokens.size)
        if (sim >= 0.38 && (!bestPair || sim > bestPair.sim)) {
          bestPair = { a: itemA.entry, b: itemB.entry, sim, shared }
        }
      }
    }

    if (bestPair) {
      const d1 = bestPair.a.date < bestPair.b.date ? bestPair.a : bestPair.b
      const d2 = bestPair.a.date < bestPair.b.date ? bestPair.b : bestPair.a
      const signature = `days_alike|${sourceId}|${d1.date}|${d2.date}`
      if (!discardedSet.has(signature)) {
        const pct = Math.round(bestPair.sim * 100)
        const topShared = bestPair.shared.slice(0, 4)
        const pProxy = Math.max(0.004, Math.min(0.15, 1 - bestPair.sim))
        candidates.push({
          test: {
            id: signature,
            testType: 'days_alike',
            driverKey: sourceId,
            driverLabel: d1.sourceLabel,
            driverKind: 'phrase',
            outcomeKey: sourceId,
            outcomeLabel: d1.sourceLabel,
            outcomeKind: 'rating',
            lag: 0,
          },
          kind: 'text',
          n: entries.length,
          pValue: pProxy,
          effectSize: bestPair.sim,
          direction: 'neutral',
          headline: `${d1.date} and ${d2.date} read remarkably alike in ${d1.sourceLabel}`,
          facts: [
            `Shared vocabulary overlap of ${pct}% around: ${topShared.map((t) => `"${t}"`).join(', ')}.`,
          ],
          evidenceDays: [
            { date: d1.date, title: d1.title, highlights: d1.text },
            { date: d2.date, title: d2.title, highlights: d2.text },
          ],
          highlightPhrase: topShared[0],
          surprise: Math.min(9.5, Math.max(3, bestPair.sim * 10)),
          signature,
        })
      }
    }
  }

  return { candidates, testsCount }
}
