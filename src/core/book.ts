import type {
  Answer,
  BookPick,
  BookPickType,
  BookOverviewStatKey,
  BookSectionKind,
  Chapter,
  ChapterFrozen,
  ChapterPhoto,
  Day,
  DayRating,
  FormSnapshotData,
  FrozenChartModel,
  FrozenDayIdentifierStrip,
  FrozenDayLine,
  FrozenFormDiffItem,
  FrozenTargetStat,
  Insight,
  Item,
  Library,
  Part,
  PartTracking,
  QotdEntry,
  Question,
  ReflectionBlock,
  SavedChart,
  SavedChartSpec,
  Section,
} from '../data/types'
import { DEFAULT_CHAPTER_BOOK_PAGE_LIST } from '../data/types'
import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import { BookPickRepository } from '../data/repositories/V2Repositories'
import { ChapterRepository } from '../data/repositories/ChapterRepository'
import { generateUUIDv7 } from './ids'
import { computeFormDiff } from './freeze'
import { calculateDayRatingStats } from './metrics/calculator'
import { calculateChapterDuration } from './chapters'
import { deriveSessions } from './sessions'
import { computePartTrackingStats, formatTrackingTargetLabel } from './tracking'
import {
  DEFAULT_OVERVIEW_STAT_KEYS,
  computeBestWorstPicks,
  computeSelectedOverviewStats,
  seededRankHash,
} from './bookStats'
export {
  BOOK_OVERVIEW_STAT_OPTIONS,
  DEFAULT_OVERVIEW_STAT_KEYS,
  computeBestWorstPicks,
  computeSelectedOverviewStats,
  seededRankHash,
} from './bookStats'
import { getTheme } from '../themes/registry'
import type { Theme } from '../themes/types'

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

export const DEFAULT_FLOW_CHARS_PER_PAGE = 950

/**
 * Shared CSS multi-column page-box recipe used consistently across:
 * 1. The in-app Storybook viewer
 * 2. Standalone HTML export
 * 3. Browser @media print layout
 */
export const CSS_MULTICOLUMN_PAGE_BOX = {
  pageWidthPx: 320,
  pageHeightPx: 440,
  columnGapPx: 32,
  fontSizePx: 14,
  lineHeight: 1.55,
} as const

const DAY_STRIP_ITEMS_PER_PAGE = 16
const CHARTS_PER_PAGE = 2
const DAY_LINE_ITEMS_PER_PAGE = 10
const TARGETS_PER_PAGE = 6
const FORM_DIFF_ITEMS_PER_PAGE = 8
const COVER_SUMMARY_MAX_CHARS = 100

export interface BookTocEntry {
  section: BookSectionKind
  label: string
  pageNumber: number
  pageIndex: number
}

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
}): FrozenTargetStat[] {
  const { parts, questions, days, answers, chapterStartDate, chapterEndDate } = params
  const questionMap = new Map(questions.map((q) => [q.id, q]))
  const sessions = deriveSessions({
    answers: answers.filter(
      (a) => !a.deletedAt && a.date >= chapterStartDate && a.date <= chapterEndDate
    ),
    answerLinks: [],
    questions,
    parts,
    dayBoundaryMinutes: 180,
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
      dayBoundaryMinutes: 180,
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

export interface BookTextChunk {
  itemId: string
  heading?: string
  meta?: string
  text: string
  isContinuation: boolean
}

/**
 * Deterministic multi-page flow splitter guaranteeing NO text trimming.
 * Splits long highlights, QOTD answers, or reflections cleanly at word/newline
 * boundaries across consecutive fixed page boxes.
 */
export function paginateLongTextBlocks(params: {
  items: Array<{ id: string; heading?: string; meta?: string; text: string }>
  charsPerPage?: number
}): BookTextChunk[][] {
  const budget = Math.max(120, params.charsPerPage ?? DEFAULT_FLOW_CHARS_PER_PAGE)
  const pages: BookTextChunk[][] = []
  let currentPage: BookTextChunk[] = []
  let currentUsed = 0

  const flushPage = () => {
    if (currentPage.length > 0) {
      pages.push(currentPage)
      currentPage = []
      currentUsed = 0
    }
  }

  for (const item of params.items) {
    let remaining = item.text
    if (!remaining) continue
    let isContinuation = false

    while (remaining.length > 0) {
      const headingCost = isContinuation ? 40 : 75
      const available = budget - currentUsed - headingCost
      if (available < 80) {
        flushPage()
      }

      const effectiveAvail = Math.max(80, budget - currentUsed - (isContinuation ? 40 : 75))
      if (remaining.length <= effectiveAvail) {
        currentPage.push({
          itemId: item.id,
          heading: item.heading,
          meta: item.meta,
          text: remaining,
          isContinuation,
        })
        currentUsed += remaining.length + (isContinuation ? 40 : 75)
        remaining = ''
      } else {
        // Find clean break point inside effectiveAvail
        let cut = remaining.lastIndexOf('\n', effectiveAvail)
        if (cut < Math.floor(effectiveAvail * 0.45)) {
          cut = remaining.lastIndexOf(' ', effectiveAvail)
        }
        if (cut < Math.floor(effectiveAvail * 0.3)) {
          cut = effectiveAvail
        }
        const chunkText = remaining.slice(0, cut).trimEnd()
        const rest = remaining.slice(cut).trimStart()
        currentPage.push({
          itemId: item.id,
          heading: item.heading,
          meta: item.meta,
          text: chunkText || remaining.slice(0, effectiveAvail),
          isContinuation,
        })
        flushPage()
        remaining = chunkText ? rest : remaining.slice(effectiveAvail)
        isContinuation = true
      }
    }
  }

  flushPage()
  return pages
}

export interface BookRenderedPage {
  id: string
  section: BookSectionKind
  title: string
  pageNumber: number | null // null for cover & back_cover; 1-based for inner pages
  data: unknown
}

export interface AssembledBook {
  chapterId: string
  title: string
  summary?: string
  startDate: string
  endDate: string
  theme: Theme
  characterId: string
  backCoverText?: string
  coverPhotoBlob?: Blob
  innerPageCount: number
  pages: BookRenderedPage[]
}

export interface AutofillSelection {
  highlightDates: string[]
  qotdIds: string[]
  insightIds: string[]
  charts: SavedChartSpec[]
  photoIds: string[]
}

/**
 * Deterministic autofill seeded by `chapterId`:
 * - Highlights: alternating extremes of best & worst dayRatings, longest text tie-break
 * - QOTD: most recent answered entries first
 * - Insights: highest score first
 * - Charts: starred first, then newest
 * - Photos: existing non-cover photos sorted by order then seeded tie-break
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
    const extremity = Math.abs(r - 3) // 2 for 1 or 5, 1 for 2 or 4, 0 for 3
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

function buildNumberedBookPages(params: {
  title: string
  summary?: string
  startDate: string
  endDate: string
  theme: Theme
  characterId: string
  backCoverText?: string
  photos: ChapterPhoto[]
  daysPerRating: Record<DayRating, number>
  overviewStats: ChapterFrozen['overviewStats']
  dayStrip: FrozenDayIdentifierStrip[]
  highlights: ChapterFrozen['highlights']
  qotdEntries: QotdEntry[]
  reflections: ReflectionBlock[]
  charts: Array<{ id: string; title: string; data: unknown }>
  dayLines: FrozenDayLine[]
  targetStats?: FrozenTargetStat[]
  insights: Insight[]
  formDiff: FrozenFormDiffItem[]
  pageList?: BookSectionKind[]
  overviewStatKeys?: BookOverviewStatKey[]
  selectedOverviewStats?: Array<{ key: BookOverviewStatKey; label: string; value: string }>
  qotdSummary?: { totalAnswered: number; distinctThemes: number }
  openingQuote?: Chapter['openingQuote']
  closingQuote?: Chapter['closingQuote']
  bestWorstPicks?: { best: string[]; worst: string[] } | null
}): { innerPageCount: number; pages: BookRenderedPage[] } {
  const {
    title,
    summary,
    startDate,
    endDate,
    theme,
    characterId,
    backCoverText,
    photos,
    daysPerRating,
    overviewStats,
    dayStrip,
    highlights,
    qotdEntries,
    reflections,
    charts,
    dayLines,
    targetStats = [],
    insights,
    formDiff,
    pageList,
    overviewStatKeys,
    selectedOverviewStats,
    qotdSummary,
    openingQuote,
    closingQuote,
    bestWorstPicks,
  } = params

  const unnumbered: Array<Omit<BookRenderedPage, 'pageNumber'>> = []

  const coverPhoto = photos.find((p) => p.isCover) || photos[0]
  const paginatedDayStrip = dayStrip.flatMap((tile) => {
    if (!tile.wordText || tile.wordText.length <= 28) return [tile]
    const text = Array.from(tile.wordText)
    const chunks: FrozenDayIdentifierStrip[] = []
    for (let offset = 0; offset < text.length; offset += 28) {
      const wordText = text.slice(offset, offset + 28).join('')
      chunks.push(
        offset === 0
          ? { ...tile, wordText }
          : { date: tile.date, wordText }
      )
    }
    return chunks
  })

  const requestedPages = (pageList || [...DEFAULT_BOOK_PAGE_LIST]).filter((section) =>
    BOOK_PAGE_ORDER.includes(section)
  )
  const bodyPages = requestedPages.filter(
    (section) => section !== 'cover' && section !== 'overview' && section !== 'back_cover'
  )
  const orderedPages: BookSectionKind[] = ['cover', 'overview', ...bodyPages, 'back_cover']

  for (const section of orderedPages) {
    if (section === 'cover') {
      unnumbered.push({
        id: 'cover',
        section: 'cover',
        title,
        data: {
          title,
          summary: summary && summary.length <= COVER_SUMMARY_MAX_CHARS ? summary : undefined,
          startDate,
          endDate,
          characterId,
          coverPhoto,
          bookSkin: theme.book,
        },
      })
    } else if (section === 'overview') {
      unnumbered.push({
        id: 'overview-spread',
        section: 'overview',
        title: 'Chapter Overview',
        data: {
          title,
          startDate,
          endDate,
          characterId,
          daysPerRating,
          overviewStats,
          overviewStatKeys,
          selectedOverviewStats,
        },
      })
      if (summary && summary.length > COVER_SUMMARY_MAX_CHARS) {
        const summaryPages = paginateLongTextBlocks({
          items: [{ id: 'chapter-summary', heading: 'Chapter summary', text: summary }],
        })
        summaryPages.forEach((chunks, idx) => {
          unnumbered.push({
            id: `chapter-summary-${idx}`,
            section: 'overview',
            title: idx === 0 ? 'Chapter Summary' : 'Chapter Summary (continued)',
            data: { chunks },
          })
        })
      }
    } else if (section === 'day_strip') {
      if (paginatedDayStrip.length > 0) {
        const stripNote = `${overviewStats.daysFilled} of ${overviewStats.totalDays} days logged · ${Math.round(
          overviewStats.completionRate || 0
        )}%`
        for (let i = 0; i < paginatedDayStrip.length; i += DAY_STRIP_ITEMS_PER_PAGE) {
          unnumbered.push({
            id: `day-strip-${i}`,
            section: 'day_strip',
            title: i === 0 ? 'Days at a glance' : 'Days at a glance (continued)',
            data: {
              dayStrip: paginatedDayStrip.slice(i, i + DAY_STRIP_ITEMS_PER_PAGE),
              statNote: i === 0 ? stripNote : undefined,
            },
          })
        }
      }
    } else if (section === 'highlights') {
      if (highlights.length > 0) {
        const hlNote = `${highlights.length} highlight${highlights.length === 1 ? '' : 's'} selected`
        const hlPages = paginateLongTextBlocks({
          items: highlights.map((h) => {
            const showTitle = h.showTitle !== false
            const showText = h.showText !== false
            const parts: string[] = []
            if (showTitle && h.title) parts.push(h.title)
            if (h.showIdentifier) {
              const identBits = [
                h.wordText,
                h.colorKey ? `Color: ${h.colorKey}` : undefined,
                h.stickerId ? 'Sticker attached' : undefined,
              ].filter(Boolean)
              if (identBits.length > 0) parts.push(identBits.join(' · '))
            }
            if (showText && h.highlights) parts.push(h.highlights)
            const bodyText = parts.join('\n\n') || h.highlights || h.title || h.date
            return {
              id: `hl-${h.date}`,
              heading: h.date,
              meta: h.dayRating ? `Rating ${h.dayRating}/5` : undefined,
              text: bodyText,
            }
          }),
        })
        hlPages.forEach((chunks, idx) => {
          unnumbered.push({
            id: `highlights-${idx}`,
            section: 'highlights',
            title: 'Highlights',
            data: { chunks, statNote: idx === 0 ? hlNote : undefined },
          })
        })
      }
    } else if (section === 'qotd') {
      const answered = qotdEntries.filter((q) => Boolean(q.answer?.trim()))
      if (answered.length > 0) {
        const qotdStats = qotdSummary || computeQotdSummary(answered)
        const qotdNote = `${qotdStats.totalAnswered} QOTD${
          qotdStats.totalAnswered === 1 ? '' : 's'
        } answered across ${qotdStats.distinctThemes} theme${
          qotdStats.distinctThemes === 1 ? '' : 's'
        }`
        const qotdPages = paginateLongTextBlocks({
          items: answered.map((q) => ({
            id: `qotd-${q.id}`,
            heading: `${q.date} · ${q.theme}`,
            text: `${q.promptText}\n\n${q.answer || ''}`,
          })),
        })
        qotdPages.forEach((chunks, idx) => {
          unnumbered.push({
            id: `qotd-${idx}`,
            section: 'qotd',
            title: 'Questions of the Day',
            data: { chunks, statNote: idx === 0 ? qotdNote : undefined },
          })
        })
      }
    } else if (section === 'reflections') {
      if (reflections.length > 0) {
        const reflNote = `${reflections.length} reflection${reflections.length === 1 ? '' : 's'}`
        const reflPages = paginateLongTextBlocks({
          items: reflections.map((r) => {
            const created = new Date(r.createdAt)
            const addedDate = r.source?.date || (
              Number.isFinite(created.getTime())
                ? `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-${String(created.getDate()).padStart(2, '0')}`
                : 'Reflection'
            )
            return {
              id: `refl-${r.id}`,
              heading: r.title ? `${r.title} · ${addedDate}` : addedDate,
              meta: r.source ? `${r.source.questionLabel} · ${r.source.date}` : addedDate,
              text: r.text,
            }
          }),
        })
        reflPages.forEach((chunks, idx) => {
          unnumbered.push({
            id: `reflections-${idx}`,
            section: 'reflections',
            title: 'Chapter Reflections',
            data: { chunks, statNote: idx === 0 ? reflNote : undefined },
          })
        })
      }
    } else if (section === 'photos') {
      if (photos.length > 0) {
        const photoNote = `${photos.length} chapter photo${photos.length === 1 ? '' : 's'}`
        for (let i = 0; i < photos.length; i += 1) {
          const photo = photos[i]
          const captionPages = photo.caption
            ? paginateLongTextBlocks({
                items: [{ id: `caption-${photo.id}`, heading: 'Caption', text: photo.caption }],
                  charsPerPage: 150,
              })
            : []
          unnumbered.push({
            id: `photos-${i}`,
            section: 'photos',
            title: 'Photos',
            data: {
              statNote: i === 0 ? photoNote : undefined,
              photos: [{
                ...photo,
                caption: captionPages[0]?.[0]?.text ?? photo.caption,
              }],
            },
          })
          for (let pageIdx = 1; pageIdx < captionPages.length; pageIdx++) {
            unnumbered.push({
              id: `photo-caption-${i}-${pageIdx}`,
              section: 'photos',
              title: 'Photo caption (continued)',
              data: { captionChunks: captionPages[pageIdx] },
            })
          }
        }
      }
    } else if (section === 'charts') {
      const chartsNote = `${charts.length} chart${charts.length === 1 ? '' : 's'} featured`
      for (let i = 0; i < charts.length; i += CHARTS_PER_PAGE) {
        unnumbered.push({
          id: `charts-${i}`,
          section: 'charts',
          title: i === 0 ? 'Charts' : 'Charts (continued)',
          data: {
            charts: charts.slice(i, i + CHARTS_PER_PAGE),
            statNote: i === 0 ? chartsNote : undefined,
          },
        })
      }
    } else if (section === 'day_lines') {
      if (dayLines.length > 0) {
        const totalSessions = dayLines.reduce((acc, d) => acc + d.sessions.length, 0)
        const dlNote = `${totalSessions} sessions across ${dayLines.filter((d) => d.sessions.length > 0).length} days`
        for (let i = 0; i < dayLines.length; i += DAY_LINE_ITEMS_PER_PAGE) {
          unnumbered.push({
            id: `day-lines-${i}`,
            section: 'day_lines',
            title: i === 0 ? 'Day Lines' : 'Day Lines (continued)',
            data: {
              dayLines: dayLines.slice(i, i + DAY_LINE_ITEMS_PER_PAGE),
              statNote: i === 0 ? dlNote : undefined,
            },
          })
        }
      }
    } else if (section === 'targets') {
      if (targetStats.length > 0) {
        const avgPct = Math.round(
          targetStats.reduce((acc, t) => acc + t.hitRatePct, 0) / targetStats.length
        )
        const targetNote = `${targetStats.length} tracked target${targetStats.length === 1 ? '' : 's'} · ${avgPct}% avg hit rate`
        for (let i = 0; i < targetStats.length; i += TARGETS_PER_PAGE) {
          unnumbered.push({
            id: `targets-${i}`,
            section: 'targets',
            title: i === 0 ? 'Target Completion' : 'Target Completion (continued)',
            data: {
              targets: targetStats.slice(i, i + TARGETS_PER_PAGE),
              statNote: i === 0 ? targetNote : undefined,
            },
          })
        }
      }
    } else if (section === 'insights') {
      if (insights.length > 0) {
        const insNote = `${insights.length} insight${insights.length === 1 ? '' : 's'} saved`
        const insightPages = paginateLongTextBlocks({
          items: insights.map((insight) => ({
            id: `insight-${insight.id}`,
            heading: insight.payload.headline || 'Observation',
            meta: `Score ${insight.score}`,
            text: [
              ...insight.payload.facts,
              insight.payload.highlightPhrase
                ? `“${insight.payload.highlightPhrase}”`
                : '',
            ].filter(Boolean).join('\n\n'),
          })),
        })
        for (let i = 0; i < insightPages.length; i++) {
          unnumbered.push({
            id: `insights-${i}`,
            section: 'insights',
            title: i === 0 ? 'Noticed Patterns' : 'Noticed Patterns (continued)',
            data: { chunks: insightPages[i], statNote: i === 0 ? insNote : undefined },
          })
        }
      }
    } else if (section === 'best_worst') {
      if (bestWorstPicks) {
        const selectedDates = [...bestWorstPicks.best, ...bestWorstPicks.worst]
        const selectedStrip = dayStrip
          .filter((day) => selectedDates.includes(day.date))
          .sort((a, b) => a.date.localeCompare(b.date))
        if (selectedStrip.length > 0) {
          const mid = Math.ceil(selectedStrip.length / 2)
          const leftDays = selectedStrip.slice(0, mid)
          const rightDays = selectedStrip.slice(mid)
          unnumbered.push({
            id: 'best-worst-left',
            section: 'best_worst',
            title: 'Best & worst days',
            data: {
              side: 'left',
              bestWorstPicks,
              days: leftDays,
            },
          })
          unnumbered.push({
            id: 'best-worst-right',
            section: 'best_worst',
            title: 'Best & worst days',
            data: {
              side: 'right',
              bestWorstPicks,
              days: rightDays,
            },
          })
        }
      }
    } else if (section === 'form_diff') {
      if (formDiff.length > 0) {
        for (let i = 0; i < formDiff.length; i += FORM_DIFF_ITEMS_PER_PAGE) {
          unnumbered.push({
            id: `form-diff-${i}`,
            section: 'form_diff',
            title: i === 0 ? 'Form Then vs Now' : 'Form Then vs Now (continued)',
            data: { formDiff: formDiff.slice(i, i + FORM_DIFF_ITEMS_PER_PAGE) },
          })
        }
      }
    } else if (section === 'back_cover') {
      unnumbered.push({
        id: 'back-cover',
        section: 'back_cover',
        title: 'Back Cover',
        data: {
          backCoverText:
            backCoverText || `${title} · ${startDate} to ${endDate}`,
          openingQuote,
          closingQuote,
          title,
          startDate,
          endDate,
          bookSkin: theme.book,
        },
      })
    }
  }

  let pageCounter = 0
  const pages: BookRenderedPage[] = unnumbered.map((p) => {
    const isCover = p.section === 'cover' || p.section === 'back_cover'
    if (isCover) {
      return { ...p, pageNumber: null }
    }
    pageCounter += 1
    return { ...p, pageNumber: pageCounter }
  })

  // Inject clickable Table of Contents (TOC) entries onto the first overview page
  const tocEntries: BookTocEntry[] = []
  const seenTocSections = new Set<BookSectionKind>()
  pages.forEach((p, idx) => {
    if (p.section === 'cover' || p.section === 'overview' || p.section === 'back_cover') return
    if (seenTocSections.has(p.section) || p.pageNumber === null) return
    seenTocSections.add(p.section)
    tocEntries.push({
      section: p.section,
      label: p.title.replace(/\s*\(continued\)$/i, ''),
      pageNumber: p.pageNumber,
      pageIndex: idx,
    })
  })
  const overviewPage = pages.find((p) => p.id === 'overview-spread')
  if (overviewPage && typeof overviewPage.data === 'object' && overviewPage.data !== null) {
    overviewPage.data = { ...(overviewPage.data as Record<string, unknown>), tocEntries }
  }

  return { innerPageCount: pageCounter, pages }
}

/**
 * Builds the live preview book data from current open chapter & picks.
 */
export function assembleBookFromLive(params: {
  chapter: Chapter
  days: Day[]
  answers: Answer[]
  sections: Section[]
  questions: Question[]
  parts: Part[]
  libraries: Library[]
  items: Item[]
  qotdEntries: QotdEntry[]
  insights: Insight[]
  picks: BookPick[]
  photos: ChapterPhoto[]
  dayIdentifiers: { sticker: boolean; word: boolean; colour: boolean }
  overrideThemeId?: string
}): AssembledBook {
  const {
    chapter,
    days,
    answers,
    sections,
    questions,
    parts,
    libraries,
    items,
    qotdEntries,
    insights,
    picks,
    photos,
    dayIdentifiers,
    overrideThemeId,
  } = params

  const theme = getTheme(overrideThemeId || chapter.bookThemeId || chapter.themeId)
  const endDate = chapter.endDate || chapter.plannedEndDate
  const totalDays = calculateChapterDuration(chapter.startDate, endDate)

  const chapterDays = days
    .filter((d) => !d.deletedAt && d.date >= chapter.startDate && d.date <= endDate)
    .sort((a, b) => a.date.localeCompare(b.date))

  const ratingStats = calculateDayRatingStats(chapterDays)
  const daysPerRating: Record<DayRating, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  for (const d of chapterDays) {
    if (d.dayRating && d.dayRating >= 1 && d.dayRating <= 5) {
      daysPerRating[d.dayRating] += 1
    }
  }

  const overviewStats: ChapterFrozen['overviewStats'] = {
    daysFilled: chapterDays.length,
    totalDays,
    completionRate:
      totalDays > 0 ? Math.round((chapterDays.length / totalDays) * 100) : 0,
    avgDayRating: ratingStats.totalRatedDays > 0 ? ratingStats.avgRating : undefined,
  }

  const itemMap = new Map(items.map((it) => [it.id, it.name]))
  const dayStrip: FrozenDayIdentifierStrip[] = chapterDays.map((d) => ({
    date: d.date,
    title: d.title,
    dayRating: d.dayRating,
    stickerId: dayIdentifiers.sticker ? d.stickerId : undefined,
    wordText: dayIdentifiers.word && d.wordItemId ? itemMap.get(d.wordItemId) : undefined,
    colorKey: dayIdentifiers.colour ? d.colorKey : undefined,
  }))

  const activePicks = picks.filter((p) => !p.deletedAt)
  const pickedDates = new Set(
    activePicks.filter((p) => p.type === 'highlight').map((p) => String(p.ref))
  )
  const highlights = chapterDays
    .filter((d) => pickedDates.has(d.date) && Boolean(d.highlights?.trim()))
    .map((d) => {
      const prefs = chapter.highlightDisplay?.[d.date]
      return {
        date: d.date,
        title: d.title,
        highlights: d.highlights!,
        dayRating: d.dayRating,
        stickerId: d.stickerId,
        wordText: dayIdentifiers.word && d.wordItemId ? itemMap.get(d.wordItemId) : undefined,
        colorKey: dayIdentifiers.colour ? d.colorKey : undefined,
        showText: prefs?.text,
        showTitle: prefs?.title,
        showIdentifier: prefs?.identifier,
      }
    })

  const pickedQotdIds = new Set(
    activePicks.filter((p) => p.type === 'qotd').map((p) => String(p.ref))
  )
  const pickedQotd = qotdEntries.filter((q) => !q.deletedAt && pickedQotdIds.has(q.id))

  const pickedInsightIds = new Set(
    activePicks.filter((p) => p.type === 'insight').map((p) => String(p.ref))
  )
  const pickedInsights = insights.filter((i) => !i.deletedAt && pickedInsightIds.has(i.id))

  const chartPicks = activePicks.filter((p) => p.type === 'chart')
  const partMap = new Map(parts.map((p) => [p.id, p]))
  const charts = chartPicks.map((cp, idx) => {
    const spec =
      typeof cp.ref === 'string'
        ? ({ chartType: 'scale_number', partId: cp.ref } as SavedChartSpec)
        : cp.ref
    const partLabel = spec.partId ? partMap.get(spec.partId)?.label : undefined
    return {
      id: cp.id || `chart-${idx}`,
      title: partLabel || spec.outcomeKey || `Chart ${idx + 1}`,
      data: spec,
    }
  })

  const sessions = deriveSessions({
    answers: answers.filter((a) => !a.deletedAt && a.date >= chapter.startDate && a.date <= endDate),
    answerLinks: [],
    questions,
    parts,
    dayBoundaryMinutes: 180,
  })
  const dayLineMap = new Map<string, FrozenDayLine['sessions']>()
  const questionColorMap = new Map<string, number>()
  let nextQuestionColor = 0
  for (const s of sessions) {
    const qKey = s.questionId || s.partId
    let colorIndex = questionColorMap.get(qKey)
    if (colorIndex === undefined) {
      colorIndex = nextQuestionColor++
      questionColorMap.set(qKey, colorIndex)
    }
    const arr = dayLineMap.get(s.date) || []
    arr.push({
      partId: s.partId,
      label: s.partLabel || s.questionLabel || 'Session',
      questionLabel: s.questionLabel || s.partLabel || 'Activity',
      colorIndex,
      startMinutes: s.startMinutes,
      endMinutes: s.endMinutes,
    })
    dayLineMap.set(s.date, arr)
  }
  const dayLines: FrozenDayLine[] = Array.from(dayLineMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, sess]) => ({ date, sessions: sess }))

  const targetStats = computeChapterTargetStats({
    parts,
    questions,
    days,
    answers,
    chapterStartDate: chapter.startDate,
    chapterEndDate: endDate,
  })
  const qotdSummary = computeQotdSummary(
    qotdEntries.filter((q) => q.date >= chapter.startDate && q.date <= endDate)
  )

  const currentSnapshot: FormSnapshotData = {
    sections,
    questions,
    parts,
    libraries,
  }
  const formDiff = computeFormDiff(
    chapter.formSnapshotStart || { sections: [], questions: [], parts: [], libraries: [] },
    currentSnapshot
  )
  const pickedPhotoIds = activePicks
    .filter((pick) => pick.type === 'photo' && typeof pick.ref === 'string')
    .map((pick) => String(pick.ref))
  const bookPhotos = chapter.bookPageList
    ? photos.filter((photo) => photo.isCover || pickedPhotoIds.includes(photo.id))
    : photos
  const overviewStatKeys = chapter.overviewStatKeys || [...DEFAULT_OVERVIEW_STAT_KEYS]
  const selectedOverviewStats = computeSelectedOverviewStats({
    keys: overviewStatKeys,
    days: chapterDays,
    totalDays,
    qotdEntries,
    photosCount: bookPhotos.filter((photo) => !photo.deletedAt && !photo.isCover).length,
  })

  const title = chapter.title || 'Chapter'
  const built = buildNumberedBookPages({
    title,
    summary: chapter.summary,
    startDate: chapter.startDate,
    endDate,
    theme,
    characterId: chapter.characterId,
    backCoverText: chapter.backCoverText,
    photos: bookPhotos.filter((p) => !p.deletedAt),
    daysPerRating,
    overviewStats,
    dayStrip,
    highlights,
    qotdEntries: pickedQotd,
    reflections: chapter.reflections?.blocks || [],
    charts,
    dayLines,
    targetStats,
    insights: pickedInsights,
    formDiff,
    pageList: chapter.bookPageList,
    overviewStatKeys,
    selectedOverviewStats,
    qotdSummary,
    openingQuote: chapter.openingQuote,
    closingQuote: chapter.closingQuote,
    bestWorstPicks: computeBestWorstPicks(
      chapter.id,
      chapterDays,
      chapter.bestWorstPicks
    ),
  })

  return {
    chapterId: chapter.id,
    title,
    summary: chapter.summary,
    startDate: chapter.startDate,
    endDate,
    theme,
    characterId: chapter.characterId,
    backCoverText: chapter.backCoverText,
    coverPhotoBlob: (photos.find((p) => p.isCover) || photos[0])?.blob,
    innerPageCount: built.innerPageCount,
    pages: built.pages,
  }
}

/**
 * Builds the closed-chapter book strictly from its immutable `ChapterFrozen` snapshot.
 */
export function assembleBookFromFrozen(
  frozen: ChapterFrozen,
  photos: ChapterPhoto[],
  overrideThemeId?: string
): AssembledBook {
  const theme = getTheme(overrideThemeId || frozen.bookThemeId || frozen.themeId)
  const title = frozen.title || 'Chapter'
  const built = buildNumberedBookPages({
    title,
    summary: frozen.summary,
    startDate: frozen.startDate,
    endDate: frozen.endDate,
    theme,
    characterId: frozen.characterId,
    backCoverText: frozen.backCoverText,
    photos: photos.filter(
      (photo) =>
        !photo.deletedAt &&
        (photo.isCover ||
          frozen.pickedPhotoIds === undefined ||
          frozen.pickedPhotoIds.includes(photo.id))
    ),
    daysPerRating: frozen.daysPerRating,
    overviewStats: frozen.overviewStats,
    dayStrip: frozen.dayStrip,
    highlights: frozen.highlights,
    qotdEntries: frozen.qotdEntries,
    reflections: frozen.reflections,
    charts: frozen.charts.map((c: FrozenChartModel) => ({
      id: c.chartId,
      title: c.type,
      data: c,
    })),
    dayLines: frozen.dayLines,
    targetStats: frozen.targetStats || [],
    insights: frozen.insights,
    formDiff: frozen.formDiff,
    pageList: frozen.pageList,
    overviewStatKeys: frozen.overviewStatKeys,
    selectedOverviewStats: frozen.selectedOverviewStats,
    qotdSummary: frozen.qotdSummary || computeQotdSummary(frozen.qotdEntries),
    openingQuote: frozen.openingQuote,
    closingQuote: frozen.closingQuote,
    bestWorstPicks:
      frozen.bestWorstPicks ||
      computeBestWorstPicks(
        frozen.chapterId,
        frozen.dayStrip.map((day) => ({
          date: day.date,
          dayRating: day.dayRating,
        }))
      ),
  })

  return {
    chapterId: frozen.chapterId,
    title,
    summary: frozen.summary,
    startDate: frozen.startDate,
    endDate: frozen.endDate,
    theme,
    characterId: frozen.characterId,
    backCoverText: frozen.backCoverText,
    coverPhotoBlob: (photos.find((p) => p.isCover) || photos[0])?.blob,
    innerPageCount: built.innerPageCount,
    pages: built.pages,
  }
}
