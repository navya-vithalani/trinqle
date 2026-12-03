import type {
  Answer,
  BookPick,
  Chapter,
  ChapterFrozen,
  ChapterPhoto,
  Day,
  DayRating,
  FormSnapshotData,
  FrozenChartModel,
  FrozenDayIdentifierStrip,
  FrozenDayLine,
  Insight,
  Item,
  Library,
  Part,
  QotdEntry,
  Question,
  SavedChartSpec,
  Section,
} from '../data/types'
import { computeFormDiff } from './freeze'
import { calculateDayRatingStats } from './metrics/calculator'
import { calculateChapterDuration } from './chapters'
import { deriveSessions } from './sessions'
import {
  DEFAULT_OVERVIEW_STAT_KEYS,
  computeBestWorstPicks,
  computeSelectedOverviewStats,
} from './bookStats'
import {
  computeChapterTargetStats,
  computeQotdSummary,
} from './bookPicks'
import {
  buildNumberedBookPages,
  type AssembledBook,
} from './bookPagination'
import { getTheme } from '../themes/registry'

export {
  BOOK_OVERVIEW_STAT_OPTIONS,
  DEFAULT_OVERVIEW_STAT_KEYS,
  computeBestWorstPicks,
  computeSelectedOverviewStats,
  seededRankHash,
} from './bookStats'

export {
  BOOK_PICK_MAX,
  BOOK_PAGE_ORDER,
  DEFAULT_BOOK_PAGE_LIST,
  computeQotdSummary,
  computeChapterTargetStats,
  canonicalChartSpecKey,
  getChartSpecDisplayTitle,
  matchesBookPickRef,
  countBookPicksByType,
  isBookPickSelected,
  toggleBookPick,
  addAnswerToReflections,
  computeAutofillBookPicks,
  type AutofillSelection,
} from './bookPicks'

export {
  DEFAULT_FLOW_CHARS_PER_PAGE,
  CSS_MULTICOLUMN_PAGE_BOX,
  paginateLongTextBlocks,
  type BookTocEntry,
  type BookTextChunk,
  type BookRenderedPage,
  type AssembledBook,
} from './bookPagination'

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
    highlights: d.highlights?.trim() || undefined,
    dayRating: d.dayRating,
    stickerId: dayIdentifiers?.sticker ? d.stickerId : undefined,
    wordText: dayIdentifiers?.word && d.wordItemId ? itemMap.get(d.wordItemId) : undefined,
    colorKey: dayIdentifiers?.colour ? d.colorKey : undefined,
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
