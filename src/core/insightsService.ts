import { db as defaultDb, type TrinqleDB } from '../data/db'
import {
  CycleRepository,
  DayRepository,
  FactsRepository,
  InsightRepository,
  LibraryRepository,
  StudioRepository,
} from '../data/repositories'
import type { Insight } from '../data/types'
import { loadAppSettings } from './settings'
import { parseHHMMToMinutes } from './timeValue'
import { runV3InsightsAsync } from './engine/workerClient'
import type { CandidateResult } from './engine/types'
import type { V3TextAnswerInput } from './engine/v3FactsEngine'

export interface V3InsightItem {
  insight: Insight
  title: string
  summary: string
  evidence: string
  facts: string[]
  evidenceDays: Array<{
    date: string
    title?: string
    highlights?: string
    driverValue?: number | string | boolean
    outcomeValue?: number
  }>
  sureness: number
  surprise: number
  score: number
  category: 'numeric' | 'text' | 'targets'
}

export function describeV3InsightRecord(ins: Insight): V3InsightItem {
  const p = ins.payload as Record<string, unknown>
  const title =
    typeof p.headline === 'string'
      ? p.headline
      : typeof p.title === 'string'
        ? p.title
        : 'Pattern noted'
  const rawFacts = Array.isArray(p.facts)
    ? p.facts.filter((f): f is string => typeof f === 'string')
    : []
  const summary =
    rawFacts[0] ||
    (typeof p.summary === 'string' ? p.summary : 'Observed across your logged history.')
  const evidence =
    typeof p.evidence === 'string'
      ? p.evidence
      : typeof p.n === 'number'
        ? `Based on ${p.n} logged days`
        : ''
  const rawEvidenceDays = Array.isArray(p.evidenceDays)
    ? p.evidenceDays.filter(
        (d): d is V3InsightItem['evidenceDays'][number] =>
          Boolean(d && typeof d === 'object' && typeof (d as { date?: unknown }).date === 'string')
      )
    : []
  const rawCat = p.category ?? ins.kind
  const category: 'numeric' | 'text' | 'targets' =
    rawCat === 'text'
      ? 'text'
      : rawCat === 'target' || rawCat === 'targets'
        ? 'targets'
        : 'numeric'

  return {
    insight: ins,
    title,
    summary,
    evidence,
    facts: rawFacts,
    evidenceDays: rawEvidenceDays,
    sureness: Number(ins.sureness ?? 0),
    surprise: Number(ins.surprise ?? 0),
    score: Number(ins.score ?? 0),
    category,
  }
}

export async function loadAllV3Insights(db: TrinqleDB = defaultDb): Promise<V3InsightItem[]> {
  const all = await new InsightRepository(db).getAllInsights()
  return all.filter((ins) => ins.tier !== 'curious').map(describeV3InsightRecord)
}

function candidateToInsightRecord(
  c: CandidateResult
): Omit<Insight, 'id' | 'createdAt' | 'updatedAt'> {
  return {
    runId: '',
    signature: c.signature,
    kind: c.test.testType,
    tier: 'main',
    sureness: c.sureness,
    surprise: c.surprise,
    score: c.score,
    status: 'active',
    payload: {
      headline: c.headline,
      facts: c.facts,
      evidenceDays: c.evidenceDays,
      n: c.n,
      qValue: c.qValue,
      effectSize: c.effectSize,
      direction: c.direction,
      driverKey: c.test.driverKey,
      outcomeKey: c.test.outcomeKey,
      lag: c.test.lag,
      category: c.kind === 'text' ? 'text' : c.kind === 'target' ? 'targets' : 'numeric',
      ...(c.highlightPhrase ? { highlightPhrase: c.highlightPhrase } : {}),
      evidence: `Observed across ${c.n} days`,
    },
  }
}

/**
 * Generates insights from B1 daily facts using the Web Worker and saves new findings.
 * Excludes practice and legacy data; keeps existing ratings and discarded suppressions intact.
 */
export async function generateAndSaveV3Insights(
  options: { trigger?: 'manual' | 'sunday'; db?: TrinqleDB } = {}
): Promise<{ createdCount: number; notice: string }> {
  const db = options.db ?? defaultDb
  const trigger = options.trigger ?? 'manual'

  const factsRepo = new FactsRepository(db)
  await factsRepo.ensureFactsUpToDate()

  const [
    allFacts,
    allDays,
    trinkets,
    qubits,
    items,
    cycles,
    settings,
    insightRepo,
  ] = await Promise.all([
    factsRepo.getAllFacts(),
    new DayRepository(db).getAllDays(),
    new StudioRepository(db).getTrinkets(undefined, { includeRetired: true }),
    new StudioRepository(db).getQubits(undefined, { includeRetired: true }),
    new LibraryRepository(db).getAllItems(),
    new CycleRepository(db).getAllCycles(),
    loadAppSettings(db),
    Promise.resolve(new InsightRepository(db)),
  ])

  const facts = allFacts.filter((f) => !f.practice && !f.legacy)
  if (facts.length < 2) {
    return {
      createdCount: 0,
      notice: 'Log at least 2 non-practice, non-legacy days before running Insights.',
    }
  }

  const discardedSigs = await insightRepo.getDiscardedSignatures()

  // Load text answer strings only for non-practice, non-legacy fact dates using indexed qubitId lookup
  const textQubitIds = Array.from(
    new Set(qubits.filter((q) => !q.deletedAt && q.kind === 'text').map((q) => q.id))
  )
  const validDatesSet = new Set(facts.map((f) => f.date))
  const textAnswers: V3TextAnswerInput[] = []
  if (textQubitIds.length > 0) {
    const allAns = await db.answers
      .where('qubitId')
      .anyOf(textQubitIds)
      .filter((a) => !a.deletedAt && !a.practice && validDatesSet.has(a.date))
      .toArray()
    for (const a of allAns) {
      if (typeof a.value === 'string' && a.value.trim()) {
        textAnswers.push({ date: a.date, qubitId: a.qubitId, value: a.value })
      }
    }
  }

  const validDays = allDays.filter((d) => !d.deletedAt && !d.practice && validDatesSet.has(d.date))
  const dayStartsAtMinutes = parseHHMMToMinutes(settings.dayStartsAt) ?? 180
  // Strip entryRows before posting across Worker structured-clone boundary
  const workerFacts = facts.map(({ entryRows: _omit, ...rest }) => ({ ...rest, entryRows: [] }))

  const output = await runV3InsightsAsync({
    facts: workerFacts,
    days: validDays,
    textAnswers,
    trinkets,
    qubits,
    items,
    cycles,
    options: {
      bar: 6.5,
      minShow: 20,
      minN: facts.length >= 10 ? 5 : 2,
      discardedSignatures: discardedSigs,
      dayBoundaryMinutes: dayStartsAtMinutes,
      dayStartsAtMinutes,
      timeFormat: settings.timeFormat,
      cycleEnabled: settings.modules.cycle,
      trackingExtras: settings.modules.trackingExtras,
    },
  })

  const discardedSet = new Set(discardedSigs)
  const activeRecords = output.insights
    .filter((c) => !discardedSet.has(c.signature))
    .map(candidateToInsightRecord)

  if (activeRecords.length === 0) {
    return {
      createdCount: 0,
      notice:
        output.insights.length === 0
          ? 'Keep logging a few more varied days for patterns to emerge.'
          : 'No active patterns found yet.',
    }
  }

  const existingActive = (await insightRepo.getAllInsights()).filter((i) => i.status === 'active')
  const existingBySig = new Map(existingActive.map((i) => [i.signature, i]))
  const hasAnyChange = activeRecords.some((rec) => {
    const prev = existingBySig.get(rec.signature)
    if (!prev) return true
    const prevN = (prev.payload as { n?: unknown }).n
    const nextN = (rec.payload as { n?: unknown }).n
    return prev.score !== rec.score || prev.sureness !== rec.sureness || prevN !== nextN
  })

  if (!hasAnyChange) {
    return {
      createdCount: 0,
      notice: 'No new patterns or updates since your last run.',
    }
  }

  const saveRes = await insightRepo.saveRun(
    {
      at: Date.now(),
      trigger,
      windowStart: output.windowStart,
      windowEnd: output.windowEnd,
      nGenerated: output.nGenerated,
      nAboveBar: output.nAboveBar,
      bar: output.bar,
    },
    activeRecords
  )

  return {
    createdCount: saveRes.insertedCount,
    notice:
      saveRes.insertedCount > 0
        ? `Found ${saveRes.insertedCount} new ${saveRes.insertedCount === 1 ? 'insight' : 'insights'} across ${facts.length} logged days.`
        : `Updated ${saveRes.updatedCount} existing ${saveRes.updatedCount === 1 ? 'insight' : 'insights'} with latest data.`,
  }
}

export async function rateV3Insight(
  insightId: string,
  rating: 1 | 2 | 3 | 4 | 5,
  db: TrinqleDB = defaultDb
): Promise<void> {
  await new InsightRepository(db).rateInsight(insightId, rating)
}

export async function discardV3Insight(
  insightId: string,
  db: TrinqleDB = defaultDb
): Promise<void> {
  await new InsightRepository(db).discardInsight(insightId)
}

export async function restoreV3Insight(
  insightId: string,
  db: TrinqleDB = defaultDb
): Promise<void> {
  await new InsightRepository(db).undoDiscardInsight(insightId)
}
