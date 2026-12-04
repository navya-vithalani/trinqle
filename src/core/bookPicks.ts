import type {
  Answer,
  BookPick,
  BookPickType,
  BookSectionKind,
  Day,
  Insight,
  Part,
  PartTracking,
  QotdEntry,
  Question,
  ReflectionBlock,
  SavedChart,
  SavedChartSpec,
  ChapterPhoto,
  FrozenTargetStat,
} from '../data/types'
import { DEFAULT_CHAPTER_BOOK_PAGE_LIST } from '../data/types'
import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import { BookPickRepository } from '../data/repositories/V2Repositories'
import { ChapterRepository } from '../data/repositories/ChapterRepository'
import { generateUUIDv7 } from './ids'
import { deriveSessions } from './sessions'
import { computePartTrackingStats, formatTrackingTargetLabel } from './tracking'
import { seededRankHash } from './bookStats'

/**
 * Per-type pick limits enforced during Closing Ceremony (Feature 17).
 * Never enforced when picking items day-to-day during the open chapter.
 */
export const BOOK_PICK_MAX = {
  highlight: 10,
  qotd: 10,
  reflection: 10,
  chart: 8,
  insight: 8,
  photo: 10,
} as const

/**
 * Single source of truth for Storybook section order.
 */
export const BOOK_PAGE_ORDER: readonly BookSectionKind[] = DEFAULT_CHAPTER_BOOK_PAGE_LIST

export const DEFAULT_BOOK_PAGE_LIST: readonly BookSectionKind[] = BOOK_PAGE_ORDER

export function computeQotdSummary(qotdEntries: QotdEntry[]): {
  totalAnswered: number
  distinctThemes: number
} {
  const answered = qotdEntries.filter((q) => !q.deletedAt && Boolean(q.answer?.trim()))
  const themes = new Set(answered.map((q) => q.theme).filter(Boolean))
  return { totalAnswered: answered.length, distinctThemes: themes.size }
}

export function computeChapterTargetStats(params: {
  parts: Part[]
  questions: Question[]
  days: Day[]
  answers: Answer[]
  chapterStartDate: string
  chapterEndDate: string
  dayBoundaryMinutes?: number
}): FrozenTargetStat[] {
  const {
    parts,
    questions,
    days,
    answers,
    chapterStartDate,
    chapterEndDate,
    dayBoundaryMinutes = 180,
  } = params
  const questionMap = new Map(questions.map((q) => [q.id, q]))
  const sessions = deriveSessions({
    answers: answers.filter(
      (a) => !a.deletedAt && a.date >= chapterStartDate && a.date <= chapterEndDate
    ),
    answerLinks: [],
    questions,
    parts,
    dayBoundaryMinutes,
  })
  const results: FrozenTargetStat[] = []
  for (const part of parts) {
    if (part.deletedAt) continue
    const tracking = (part.config as { tracking?: PartTracking } | undefined)?.tracking
    if (!tracking) continue
    const stats = computePartTrackingStats({
      part,
      allDays: days,
      allAnswers: answers,
      allSessions: sessions,
      chapterStartDate,
      todayLogicalDate: chapterEndDate,
      dayBoundaryMinutes,
    })
    if (!stats) continue
    const questionLabel = questionMap.get(part.questionId)?.label || part.label
    const hitRatePct =
      stats.chapterTotalDays > 0
        ? Math.round((stats.chapterHits / stats.chapterTotalDays) * 100)
        : 0
    results.push({
      partId: part.id,
      label: part.label,
      questionLabel,
      targetLabel: formatTrackingTargetLabel(part, tracking),
      hits: stats.chapterHits,
      totalDays: stats.chapterTotalDays,
      hitRatePct,
      currentStreak: stats.currentStreak,
    })
  }
  return results
}

export function canonicalChartSpecKey(spec: SavedChartSpec): string {
  const ordered: Record<string, unknown> = {
    chartType: spec.chartType,
    partId: spec.partId ?? null,
    questionId: spec.questionId ?? null,
    libraryId: spec.libraryId ?? null,
    itemId: spec.itemId ?? null,
    outcomeKey: spec.outcomeKey ?? null,
    factorKey: spec.factorKey ?? null,
    lag: spec.lag ?? 0,
    range: spec.range ?? 'chapter',
    startDate: spec.startDate ?? null,
    endDate: spec.endDate ?? null,
    filters: spec.filters ?? null,
  }
  return JSON.stringify(ordered)
}

export function getChartSpecDisplayTitle(spec: SavedChartSpec): string {
  if (spec.chartType === 'day_lines') return 'Day lines timeline'
  if (spec.chartType === 'scatter') {
    return `${spec.factorKey || 'Factor'} vs ${spec.outcomeKey || 'Outcome'}`
  }
  if (spec.chartType === 'library_item' && spec.itemId) return `Tag: ${spec.itemId}`
  if (spec.outcomeKey) return spec.outcomeKey
  if (spec.partId) return `Chart (${spec.chartType})`
  return spec.chartType
}

export function matchesBookPickRef(
  pickRef: string | SavedChartSpec,
  targetRef: string | SavedChartSpec
): boolean {
  if (typeof pickRef === 'string' && typeof targetRef === 'string') {
    return pickRef === targetRef
  }
  if (typeof pickRef !== 'string' && typeof targetRef !== 'string') {
    return canonicalChartSpecKey(pickRef) === canonicalChartSpecKey(targetRef)
  }
  return false
}

export function countBookPicksByType(picks: BookPick[]): Record<BookPickType, number> {
  const counts: Record<BookPickType, number> = {
    highlight: 0,
    qotd: 0,
    insight: 0,
    chart: 0,
    photo: 0,
  }
  for (const p of picks) {
    if (p.deletedAt) continue
    counts[p.type] = (counts[p.type] || 0) + 1
  }
  return counts
}

export async function isBookPickSelected(params: {
  chapterId: string
  type: BookPickType
  ref: string | SavedChartSpec
  db?: TrinqleDB
}): Promise<boolean> {
  const repo = new BookPickRepository(params.db || defaultDb)
  const picks = await repo.getByChapter(params.chapterId)
  return picks.some(
    (p) => !p.deletedAt && p.type === params.type && matchesBookPickRef(p.ref, params.ref)
  )
}

export async function toggleBookPick(params: {
  chapterId: string
  type: BookPickType
  ref: string | SavedChartSpec
  db?: TrinqleDB
}): Promise<{ added: boolean; pick?: BookPick; limitReached?: boolean }> {
  const repo = new BookPickRepository(params.db || defaultDb)
  const picks = await repo.getByChapter(params.chapterId)
  const existing = picks.find(
    (p) => !p.deletedAt && p.type === params.type && matchesBookPickRef(p.ref, params.ref)
  )
  if (existing) {
    await repo.removePick(existing.id)
    return { added: false }
  }
  const max = BOOK_PICK_MAX[params.type]
  if (picks.filter((p) => !p.deletedAt && p.type === params.type).length >= max) {
    return { added: false, limitReached: true }
  }
  const pick = await repo.addPick({
    chapterId: params.chapterId,
    type: params.type,
    ref: params.ref,
  })
  return { added: true, pick }
}

/**
 * Adds a free-text answer snippet directly into the open chapter's reflection blocks
 * without truncation, carrying the source question label and date.
 */
export async function addAnswerToReflections(params: {
  chapterId: string
  date: string
  partId: string
  questionLabel: string
  answerText: string
  db?: TrinqleDB
}): Promise<{ added: boolean; block?: ReflectionBlock; limitReached?: boolean }> {
  const trimmed = params.answerText.trim()
  if (!trimmed) {
    throw new Error('Cannot add an empty answer to reflections')
  }
  const chapterRepo = new ChapterRepository(params.db || defaultDb)
  const existing = await chapterRepo.getReflections(params.chapterId)
  const duplicate = existing.blocks.find(
    (b) =>
      b.kind === 'answer' &&
      b.source?.date === params.date &&
      b.source?.partId === params.partId &&
      b.text === trimmed
  )
  if (duplicate) {
    return { added: false, block: duplicate }
  }
  if (existing.blocks.length >= BOOK_PICK_MAX.reflection) {
    return { added: false, limitReached: true }
  }

  const now = Date.now()
  const block: ReflectionBlock = {
    id: generateUUIDv7(now),
    kind: 'answer',
    title: `${params.questionLabel} (${params.date})`,
    text: trimmed,
    source: {
      date: params.date,
      partId: params.partId,
      questionLabel: params.questionLabel,
    },
    order: existing.blocks.length,
    createdAt: now,
    updatedAt: now,
  }
  await chapterRepo.saveReflections(params.chapterId, [...existing.blocks, block])
  return { added: true, block }
}

export interface AutofillSelection {
  highlightDates: string[]
  qotdIds: string[]
  insightIds: string[]
  charts: SavedChartSpec[]
  photoIds: string[]
}

/**
 * Deterministic autofill seeded by `chapterId`.
 */
export function computeAutofillBookPicks(params: {
  chapterId: string
  days: Day[]
  qotdEntries: QotdEntry[]
  insights: Insight[]
  savedCharts: SavedChart[]
  photos?: ChapterPhoto[]
}): AutofillSelection {
  const { chapterId, days, qotdEntries, insights, savedCharts, photos = [] } = params

  const withHighlights = days.filter((d) => !d.deletedAt && Boolean(d.highlights?.trim()))
  const scoreHighlightPriority = (d: Day): [number, number, number] => {
    const r = d.dayRating ?? 3
    const extremity = Math.abs(r - 3)
    const len = d.highlights?.trim().length ?? 0
    const tie = seededRankHash(chapterId, `hl:${d.date}`)
    return [extremity, len, tie]
  }
  const sortedHighlights = [...withHighlights].sort((a, b) => {
    const [ea, la, ta] = scoreHighlightPriority(a)
    const [eb, lb, tb] = scoreHighlightPriority(b)
    if (eb !== ea) return eb - ea
    if (lb !== la) return lb - la
    return tb - ta
  })

  const answeredQotd = [...qotdEntries]
    .filter((q) => !q.deletedAt && Boolean(q.answer?.trim()))
    .sort((a, b) => {
      const cmp = b.date.localeCompare(a.date)
      if (cmp !== 0) return cmp
      return seededRankHash(chapterId, b.id) - seededRankHash(chapterId, a.id)
    })

  const activeInsights = [...insights]
    .filter((i) => !i.deletedAt && i.status !== 'discarded')
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score
      return seededRankHash(chapterId, b.id) - seededRankHash(chapterId, a.id)
    })

  const activeCharts = [...savedCharts]
    .filter((c) => !c.deletedAt)
    .sort((a, b) => {
      if (a.starred !== b.starred) return a.starred ? -1 : 1
      if (b.createdAt !== a.createdAt) return b.createdAt - a.createdAt
      return seededRankHash(chapterId, b.id) - seededRankHash(chapterId, a.id)
    })

  const activePhotos = [...photos]
    .filter((photo) => !photo.deletedAt && !photo.isCover)
    .sort((a, b) => {
      if (a.order !== b.order) return a.order - b.order
      return seededRankHash(chapterId, b.id) - seededRankHash(chapterId, a.id)
    })

  return {
    highlightDates: sortedHighlights.slice(0, BOOK_PICK_MAX.highlight).map((d) => d.date),
    qotdIds: answeredQotd.slice(0, BOOK_PICK_MAX.qotd).map((q) => q.id),
    insightIds: activeInsights.slice(0, BOOK_PICK_MAX.insight).map((i) => i.id),
    charts: activeCharts.slice(0, BOOK_PICK_MAX.chart).map((c) => c.spec),
    photoIds: activePhotos.slice(0, BOOK_PICK_MAX.photo).map((p) => p.id),
  }
}
