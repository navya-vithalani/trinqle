import type {
  BookOverviewStatKey,
  BookSectionKind,
  Chapter,
  ChapterFrozen,
  ChapterPhoto,
  DayRating,
  FrozenDayIdentifierStrip,
  FrozenDayLine,
  FrozenFormDiffItem,
  FrozenTargetStat,
  Insight,
  QotdEntry,
  ReflectionBlock,
} from '../legacy/types'
import type { Theme } from '../themes/types'
import type { V4BookSectionKind } from '../data/types'
import { BOOK_PAGE_ORDER, DEFAULT_BOOK_PAGE_LIST, computeQotdSummary } from './bookPicks'

export type AnyBookSectionKind =
  | BookSectionKind
  | V4BookSectionKind
  | 'v4_overview'
  | 'v4_moments'
  | 'v4_days_highlights'
  | 'v4_reading_view'
  | 'v4_day_lines'
  | 'v4_charts'
  | 'v4_insights'
  | 'v4_photos'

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
  section: AnyBookSectionKind
  label: string
  pageNumber: number
  pageIndex: number
}

export interface BookTextChunk {
  itemId: string
  heading?: string
  meta?: string
  text: string
  isContinuation: boolean
}

export interface BookRenderedPage {
  id: string
  section: AnyBookSectionKind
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

/**
 * Deterministic multi-page flow splitter guaranteeing NO text trimming.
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

export function buildNumberedBookPages(params: {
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
      chunks.push(offset === 0 ? { ...tile, wordText } : { date: tile.date, wordText })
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
            const addedDate =
              r.source?.date ||
              (Number.isFinite(created.getTime())
                ? `${created.getFullYear()}-${String(created.getMonth() + 1).padStart(2, '0')}-${String(
                    created.getDate()
                  ).padStart(2, '0')}`
                : 'Reflection')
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
              photos: [
                {
                  ...photo,
                  caption: captionPages[0]?.[0]?.text ?? photo.caption,
                },
              ],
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
              insight.payload.highlightPhrase ? `“${insight.payload.highlightPhrase}”` : '',
            ]
              .filter(Boolean)
              .join('\n\n'),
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
        const highlightMap = new Map(
          highlights.filter((h) => h.highlights?.trim()).map((h) => [h.date, h.highlights])
        )
        const selectedDates = [...bestWorstPicks.best, ...bestWorstPicks.worst]
        const selectedStrip = dayStrip
          .filter((day) => selectedDates.includes(day.date))
          .map((day) => ({
            ...day,
            highlights: day.highlights?.trim() || highlightMap.get(day.date),
          }))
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
          backCoverText: backCoverText || `${title} · ${startDate} to ${endDate}`,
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

  const tocEntries: BookTocEntry[] = []
  const seenTocSections = new Set<AnyBookSectionKind>()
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
