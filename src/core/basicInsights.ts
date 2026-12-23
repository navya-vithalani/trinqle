/**
 * PLACEHOLDER MODULE UNTIL PHASE 5.
 * Generates simple deterministic pattern insights across all non-legacy, non-practice
 * logged history so Insights Generate / Rate / Discard flows work cleanly prior to
 * Phase 5's full statistical pattern engine.
 */

import {
  AnswerRepository,
  DayRepository,
  EntryRepository,
  InsightRepository,
  LibraryRepository,
  StudioRepository,
} from '../data/repositories'
import type { Insight, LibraryQubitConfig, YesNoQubitConfig } from '../data/types'
import { resolveCanonicalItemId } from './effectiveDating'
import { generateUUIDv7 } from './ids'

export interface BasicInsightItem {
  insight: Insight
  title: string
  summary: string
  evidence: string
  category: 'numeric' | 'text' | 'targets'
  tier: 'main' | 'curious'
}

export function describeInsightRecord(ins: Insight): BasicInsightItem {
  const p = ins.payload as Record<string, unknown>
  const title = typeof p.title === 'string' ? p.title : 'Pattern noted'
  const summary = typeof p.summary === 'string' ? p.summary : 'Based on your logged history.'
  const evidence = typeof p.evidence === 'string' ? p.evidence : ''
  const rawCat = p.category
  const category: 'numeric' | 'text' | 'targets' =
    rawCat === 'text' || rawCat === 'targets' ? rawCat : 'numeric'
  const tier: 'main' | 'curious' = ins.tier === 'curious' ? 'curious' : 'main'
  return { insight: ins, title, summary, evidence, category, tier }
}

export async function loadAllBasicInsights(): Promise<BasicInsightItem[]> {
  const all = await new InsightRepository().getAllInsights()
  return all.map(describeInsightRecord)
}

export async function generateBasicInsights(): Promise<{
  createdCount: number
  notice: string
}> {
  const dayRepo = new DayRepository()
  const entryRepo = new EntryRepository()
  const answerRepo = new AnswerRepository()
  const studioRepo = new StudioRepository()
  const libraryRepo = new LibraryRepository()
  const insightRepo = new InsightRepository()

  const [allDays, allEntries, qubits, trinkets, allItems, discardedSigs, knownSigs] =
    await Promise.all([
      dayRepo.getAllDays(),
      entryRepo.getAllEntries(),
      studioRepo.getQubits(undefined, { includeRetired: true }),
      studioRepo.getTrinkets(undefined, { includeRetired: true }),
      libraryRepo.getAllItems(),
      insightRepo.getDiscardedSignatures(),
      insightRepo.getKnownSignatures(),
    ])

  const suppressedSigs = new Set([...discardedSigs, ...knownSigs])

  // Non-legacy, non-practice data across all chapters (per AGENTS.md)
  const validDays = allDays.filter((d) => !d.deletedAt && !d.practice)
  const validEntries = allEntries.filter((e) => !e.deletedAt && !e.practice)
  const dayRatingByDate = new Map<string, number>()
  for (const d of validDays) {
    if (typeof d.dayRating === 'number') {
      // Day rating 1..5 mapped cleanly to 0..10 (per AGENTS.md)
      dayRatingByDate.set(d.date, (d.dayRating - 1) * 2.5)
    }
  }

  const dates = Array.from(new Set(validEntries.map((e) => e.date))).sort()
  if (dates.length < 2) {
    return {
      createdCount: 0,
      notice: 'Log at least 2 days of entries before running placeholder pattern detection.',
    }
  }

  const answersPerDate = await Promise.all(dates.map((dt) => answerRepo.getAnswersForDate(dt)))
  const validEntryIds = new Set(validEntries.map((e) => e.id))
  const validAnswers = answersPerDate
    .flat()
    .filter((a) => !a.deletedAt && !a.practice && validEntryIds.has(a.entryId))

  const trinketById = new Map(trinkets.map((t) => [t.id, t]))
  const itemById = new Map(allItems.map((it) => [it.id, it]))
  const candidates: Array<Omit<Insight, 'id' | 'createdAt' | 'updatedAt'>> = []

  // 1. Yes/No qubits vs Day Rating comparison (applying unanswered->No on existing entries when enabled)
  for (const q of qubits) {
    if (q.kind !== 'yesno' || q.deletedAt) continue
    const trEntries = validEntries.filter((e) => e.trinketId === q.trinketId)
    if (trEntries.length < 3) continue
    const yesNoCfg = q.config as YesNoQubitConfig
    const noOnSaved = yesNoCfg?.noOnSavedDay !== false
    const ansByEntry = new Map(
      validAnswers.filter((a) => a.qubitId === q.id).map((a) => [a.entryId, a.value])
    )
    const yesRatings: number[] = []
    const noRatings: number[] = []
    for (const ent of trEntries) {
      const dr = dayRatingByDate.get(ent.date)
      if (dr === undefined) continue
      const val = ansByEntry.get(ent.id)
      if (val === true) yesRatings.push(dr)
      else if (val === false || (val == null && noOnSaved)) noRatings.push(dr)
    }

    if (yesRatings.length >= 2 && noRatings.length >= 2) {
      const yesAvg = yesRatings.reduce((a, b) => a + b, 0) / yesRatings.length
      const noAvg = noRatings.reduce((a, b) => a + b, 0) / noRatings.length
      const diff = yesAvg - noAvg
      if (Math.abs(diff) >= 0.8) {
        const sig = `basic:yesno:${q.id}:${diff > 0 ? 'higher' : 'lower'}`
        if (!suppressedSigs.has(sig)) {
          const direction = diff > 0 ? 'higher' : 'lower'
          candidates.push({
            runId: '',
            signature: sig,
            kind: 'yesno_day_rating',
            tier: 'main',
            sureness: Math.min(0.95, 0.55 + (yesRatings.length + noRatings.length) * 0.02),
            surprise: Math.min(0.95, Math.abs(diff) / 5),
            score: Math.round(Math.abs(diff) * 18),
            status: 'active',
            payload: {
              title: `${q.title} & Day Rating`,
              summary: `Days with ${q.title} = Yes average ${(yesAvg / 2.5 + 1).toFixed(1)}/5 vs ${(noAvg / 2.5 + 1).toFixed(1)}/5 (${direction} by ${(Math.abs(diff) / 2.5).toFixed(1)} points).`,
              evidence: `${yesRatings.length} Yes days · ${noRatings.length} No days`,
              category: 'targets',
            },
          })
        }
      }
    }
  }

  // 2. Scale / Number qubit summaries
  for (const q of qubits) {
    if ((q.kind !== 'scale' && q.kind !== 'number') || q.deletedAt) continue
    const nums = validAnswers
      .filter(
        (a): a is typeof a & { value: number } =>
          a.qubitId === q.id && typeof a.value === 'number' && Number.isFinite(a.value)
      )
      .sort((a, b) => a.date.localeCompare(b.date))
    if (nums.length < 3) continue
    const avg = nums.reduce((acc, a) => acc + a.value, 0) / nums.length
    const maxV = Math.max(...nums.map((a) => a.value))
    const sig = `basic:num:${q.id}`
    if (!suppressedSigs.has(sig)) {
      const trTitle = trinketById.get(q.trinketId)?.title ?? 'Entry'
      candidates.push({
        runId: '',
        signature: sig,
        kind: 'numeric_baseline',
        tier: 'main',
        sureness: Math.min(0.92, 0.5 + nums.length * 0.02),
        surprise: 0.45,
        score: Math.round(40 + nums.length),
        status: 'active',
        payload: {
          title: `${q.title} baseline`,
          summary: `Across ${nums.length} ${trTitle} entries, ${q.title} averages ${avg.toFixed(1)} (peak ${maxV}).`,
          evidence: `${dates[0]} to ${dates[dates.length - 1]}`,
          category: 'numeric',
        },
      })
    }
  }

  // 3. Curious: Frequent Library tag paired with Day Rating
  const itemCounts = new Map<string, { count: number; ratings: number[] }>()
  for (const q of qubits) {
    if (q.kind !== 'library' || q.deletedAt) continue
    const _cfg = q.config as LibraryQubitConfig
    void _cfg
    for (const a of validAnswers) {
      if (a.qubitId !== q.id || !Array.isArray(a.value)) continue
      const dr = dayRatingByDate.get(a.date)
      for (const id of a.value) {
        if (typeof id !== 'string') continue
        const canonicalId = resolveCanonicalItemId(id, itemById)
        const cur = itemCounts.get(canonicalId) ?? { count: 0, ratings: [] }
        cur.count += 1
        if (dr !== undefined) cur.ratings.push(dr)
        itemCounts.set(canonicalId, cur)
      }
    }
  }

  const topTagged = Array.from(itemCounts.entries())
    .filter(([, info]) => info.count >= 2)
    .sort((a, b) => b[1].count - a[1].count)
    .slice(0, 3)

  for (const [itemId, info] of topTagged) {
    const itemName = itemById.get(itemId)?.name ?? itemId
    const sig = `basic:curious:tag:${itemId}`
    if (suppressedSigs.has(sig)) continue
    const avgNote =
      info.ratings.length > 0
        ? ` Average day rating: ${(info.ratings.reduce((a, b) => a + b, 0) / info.ratings.length / 2.5 + 1).toFixed(1)}/5.`
        : ''
    candidates.push({
      runId: '',
      signature: sig,
      kind: 'curious_tag_frequency',
      tier: 'curious',
      sureness: 0.48,
      surprise: 0.62,
      score: 30 + info.count,
      status: 'active',
      payload: {
        title: `Recurring tag: ${itemName}`,
        summary: `“${itemName}” appeared ${info.count} times across your logged days.${avgNote}`,
        evidence: 'Curious preview across all non-legacy chapters',
        category: 'text',
      },
    })
  }

  if (candidates.length === 0) {
    return {
      createdCount: 0,
      notice:
        knownSigs.length > 0
          ? 'All current placeholder patterns are already listed (or discarded).'
          : 'Not enough varied entries yet to surface placeholder patterns.',
    }
  }

  const now = Date.now()
  await insightRepo.saveRun(
    {
      at: now,
      trigger: 'manual',
      windowStart: dates[0],
      windowEnd: dates[dates.length - 1],
      nGenerated: candidates.length,
      nAboveBar: candidates.length,
      bar: 25,
    },
    candidates
  )

  return {
    createdCount: candidates.length,
    notice: `Generated ${candidates.length} placeholder ${candidates.length === 1 ? 'insight' : 'insights'} across ${dates.length} logged days.`,
  }
}

export async function rateBasicInsight(insightId: string, rating: 1 | 2 | 3 | 4 | 5): Promise<void> {
  await new InsightRepository().rateInsight(insightId, rating)
}

export async function discardBasicInsight(insightId: string): Promise<void> {
  await new InsightRepository().discardInsight(insightId)
}

export async function restoreBasicInsight(insightId: string): Promise<void> {
  await new InsightRepository().undoDiscardInsight(insightId)
}

export function createPlaceholderRunId(): string {
  return generateUUIDv7()
}
