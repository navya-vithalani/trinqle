import type {
  Chapter,
  ChapterFrozen,
  Day,
  DayRating,
  Answer,
  AnswerLink,
  Question,
  Part,
  Library,
  Item,
  Section,
  Insight,
  QotdEntry,
  BookPick,
  BookOverviewStatKey,
  BookSectionKind,
  FrozenChartModel,
  FrozenFormDiffItem,
  FrozenDayIdentifierStrip,
  FrozenDayLine,
  FormSnapshotData,
  TimeRangeValue,
  SavedChartSpec,
} from '../data/types'
import { DEFAULT_CHAPTER_BOOK_PAGE_LIST, DEFAULT_CHAPTER_OVERVIEW_STATS } from '../data/types'
import {
  calculateDayRatingStats,
} from './metrics'
import { calculateChapterDuration } from './chapters'
import { getTheme } from '../themes/registry'
import { compileChartSpec } from './charts/compiler'
import type { CompiledChartModel } from './charts/compiler'
import { computeBestWorstPicks, computeSelectedOverviewStats } from './bookStats'

import { computePartTrackingStats, formatTrackingTargetLabel } from './tracking'
import { deriveSessions } from './sessions'

export const CURRENT_FROZEN_SCHEMA_VERSION = 3
export const CURRENT_FROZEN_RENDERER_VERSION = 1

export interface FreezeChapterOptions {
  chapter: Chapter
  days: Day[]
  answers: Answer[]
  answerLinks?: AnswerLink[]
  items?: Item[]
  insights?: Insight[]
  qotdEntries?: QotdEntry[]
  bookPicks?: BookPick[]
  sections: Section[]
  questions: Question[]
  parts: Part[]
  libraries: Library[]
  title?: string
  summary?: string
  endDate?: string
  themeTokens?: Record<string, unknown>
}

export interface MetricChapterStats {
  metricKey: string
  n: number
  mean: number
  median: number
  min: number
  max: number
  fillRate: number
}

export function computeFormDiff(
  start: FormSnapshotData,
  end: FormSnapshotData
): FrozenFormDiffItem[] {
  const diff: FrozenFormDiffItem[] = []

  const checkGroup = <T extends { id: string; label?: string; name?: string }>(
    kind: 'section' | 'question' | 'part',
    startList: T[],
    endList: T[]
  ) => {
    const comparable = (value: unknown): string => {
      const normalize = (entry: unknown): unknown => {
        if (Array.isArray(entry)) return entry.map(normalize)
        if (!entry || typeof entry !== 'object') return entry
        return Object.fromEntries(
          Object.entries(entry as Record<string, unknown>)
            .filter(([key]) => !['id', 'createdAt', 'updatedAt', 'deletedAt', 'order'].includes(key))
            .map(([key, child]) => [key, normalize(child)])
        )
      }
      return JSON.stringify(normalize(value))
    }
    const startMap = new Map(startList.map((x) => [x.id, x]))
    const endMap = new Map(endList.map((x) => [x.id, x]))

    for (const [id, item] of endMap.entries()) {
      const label = item.label || item.name || id
      if (!startMap.has(id)) {
        diff.push({ kind, id, label, change: 'added' })
      } else {
        const prev = startMap.get(id)!
        if (comparable(prev) !== comparable(item)) {
          diff.push({ kind, id, label, change: 'modified' })
        }
      }
    }

    for (const [id, item] of startMap.entries()) {
      if (!endMap.has(id)) {
        diff.push({
          kind,
          id,
          label: item.label || item.name || id,
          change: 'retired',
        })
      }
    }
  }

  checkGroup('section', start.sections, end.sections)
  checkGroup('question', start.questions, end.questions)
  checkGroup('part', start.parts, end.parts)
  return diff
}

function hhmmToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map(Number)
  if (!Number.isFinite(h) || !Number.isFinite(m)) return 0
  return h * 60 + m
}

/**
 * Computes the v2 ChapterFrozen payload stored in `chapterFrozen`.
 * Keeps only what the Storybook uses: overview stats, days-per-rating,
 * picked highlights / QOTD / insights / charts, day strip, day lines,
 * start/end form snapshots with diff, and theme tokens.
 */
export function buildFrozenChapter(options: FreezeChapterOptions): ChapterFrozen {
  const {
    chapter,
    days,
    answers,
    answerLinks = [],
    items = [],
    insights = [],
    qotdEntries = [],
    bookPicks = [],
    sections,
    questions,
    parts,
    libraries,
    title,
    summary,
    endDate,
    themeTokens,
  } = options

  const resolvedEndDate = endDate || chapter.endDate || chapter.plannedEndDate
  const sortedDays = [...days].sort((a, b) => a.date.localeCompare(b.date))
  const ratingStats = calculateDayRatingStats(sortedDays)
  const pageList: BookSectionKind[] = chapter.bookPageList || [...DEFAULT_CHAPTER_BOOK_PAGE_LIST]
  const pageSet = new Set(pageList)

  const pickedCharts = pageSet.has('charts')
    ? bookPicks.filter((pick) => pick.type === 'chart' && !pick.deletedAt)
    : []
  const chartModels: FrozenChartModel[] = pickedCharts.flatMap((pick, index) => {
    let spec: SavedChartSpec | undefined
    if (typeof pick.ref === 'string') {
      const part = parts.find((candidate) => candidate.id === pick.ref)
      const chartType =
        part?.kind === 'yesno'
          ? 'yesno'
          : part?.kind === 'timerange'
            ? 'timerange'
            : part?.kind === 'text'
              ? 'text'
              : part?.kind === 'library'
                ? 'library_part'
                : 'scale_number'
      spec = part ? { chartType, partId: part.id } : undefined
    } else {
      spec = pick.ref
    }

    if (!spec) return []
    const model = compileChartSpec(spec, {
      chapterStartDate: chapter.startDate,
      chapterEndDate: resolvedEndDate,
      days: sortedDays,
      answers,
      answerLinks,
      sections,
      questions,
      parts,
      libraries,
      items,
    })
    if (!model) return []
    return [{
      chartId: pick.id || `picked-chart-${index}`,
      type: model.kind,
      series: [],
      rendererVersion: CURRENT_FROZEN_RENDERER_VERSION,
      model: model satisfies CompiledChartModel,
    }]
  })

  // Only explicitly picked items are frozen into the Storybook.
  const pickedHighlightDates = new Set(
    bookPicks.filter((p) => p.type === 'highlight' && typeof p.ref === 'string').map((p) => String(p.ref))
  )
  const pickedQotdIds = new Set(
    bookPicks.filter((p) => p.type === 'qotd' && typeof p.ref === 'string').map((p) => String(p.ref))
  )
  const pickedInsightIds = new Set(
    bookPicks.filter((p) => p.type === 'insight' && typeof p.ref === 'string').map((p) => String(p.ref))
  )

  const itemNameMap = new Map(items.map((it) => [it.id, it.name]))
  const partMap = new Map(parts.map((p) => [p.id, p]))

  const highlights = pageSet.has('highlights')
    ? sortedDays
        .filter((d) => Boolean(d.highlights?.trim()) && pickedHighlightDates.has(d.date))
        .map((d) => {
          const prefs = chapter.highlightDisplay?.[d.date]
          return {
            date: d.date,
            title: d.title,
            highlights: d.highlights!,
            dayRating: d.dayRating,
            stickerId: d.stickerId,
            wordText: d.wordItemId ? itemNameMap.get(d.wordItemId) : undefined,
            colorKey: d.colorKey,
            showText: prefs?.text,
            showTitle: prefs?.title,
            showIdentifier: prefs?.identifier,
          }
        })
    : []

  const frozenQotd = pageSet.has('qotd') ? qotdEntries.filter((e) => pickedQotdIds.has(e.id)) : []
  const frozenInsights = pageSet.has('insights') ? insights.filter((ins) => pickedInsightIds.has(ins.id)) : []
  const pickedPhotoIds = pageSet.has('photos')
    ? bookPicks
        .filter((pick) => pick.type === 'photo' && !pick.deletedAt && typeof pick.ref === 'string')
        .map((pick) => String(pick.ref))
    : []

  const dayStrip: FrozenDayIdentifierStrip[] =
    pageSet.has('day_strip') || pageSet.has('best_worst')
      ? sortedDays.map((d) => ({
          date: d.date,
          title: d.title,
          highlights: d.highlights?.trim() || undefined,
          dayRating: d.dayRating,
          stickerId: d.stickerId,
          wordText: d.wordItemId ? itemNameMap.get(d.wordItemId) : undefined,
          colorKey: d.colorKey,
        }))
      : []

  const answersByDate = new Map<string, Answer[]>()
  for (const ans of answers) {
    const list = answersByDate.get(ans.date) || []
    list.push(ans)
    answersByDate.set(ans.date, list)
  }

  const questionColorMap = new Map<string, number>()
  let nextQuestionColor = 0
  for (const p of parts) {
    if (!questionColorMap.has(p.questionId)) {
      questionColorMap.set(p.questionId, nextQuestionColor++)
    }
  }
  const qMap = new Map(questions.map((q) => [q.id, q]))

  const dayLines: FrozenDayLine[] = pageSet.has('day_lines')
    ? sortedDays.map((d) => {
        const dayAnswers = answersByDate.get(d.date) || []
        const sessions = dayAnswers
          .filter((a) => {
            const part = partMap.get(a.partId)
            return (
              part?.kind === 'timerange' &&
              a.value &&
              typeof a.value === 'object' &&
              'start' in a.value
            )
          })
          .map((a) => {
            const part = partMap.get(a.partId)
            const qLabel = (part ? qMap.get(part.questionId)?.label : undefined) || part?.label || 'Activity'
            const colorIndex = part ? (questionColorMap.get(part.questionId) ?? 0) : 0
            const tr = a.value as TimeRangeValue
            const startMinutes = hhmmToMinutes(tr.start)
            let endMinutes = hhmmToMinutes(tr.end)
            if (tr.crossesMidnight || endMinutes < startMinutes) {
              endMinutes += 1440
            }
            return {
              partId: a.partId,
              label: part?.label || 'Session',
              questionLabel: qLabel,
              colorIndex,
              startMinutes,
              endMinutes,
            }
          })
        return { date: d.date, sessions }
      })
    : []

  const formSnapshotEnd: FormSnapshotData = {
    sections,
    questions,
    parts,
    libraries,
  }
  const formSnapshotStart: FormSnapshotData = chapter.formSnapshotStart || {
    sections: [],
    questions: [],
    parts: [],
    libraries: [],
  }
  const formDiff = pageSet.has('form_diff') ? computeFormDiff(formSnapshotStart, formSnapshotEnd) : []

  const totalDays = calculateChapterDuration(chapter.startDate, resolvedEndDate)
  const completionRate = totalDays > 0 ? Math.round((sortedDays.length / totalDays) * 100) : 0
  const overviewStatKeys: BookOverviewStatKey[] =
    chapter.overviewStatKeys || [...DEFAULT_CHAPTER_OVERVIEW_STATS]
  const selectedOverviewStats = computeSelectedOverviewStats({
    keys: overviewStatKeys,
    days: sortedDays,
    totalDays,
    qotdEntries,
    photosCount: pickedPhotoIds.length,
  })
  const bestWorstPicks = pageSet.has('best_worst')
    ? computeBestWorstPicks(chapter.id, sortedDays, chapter.bestWorstPicks)
    : null

  const resolvedThemeId = chapter.bookThemeId || chapter.themeId
  const theme = getTheme(resolvedThemeId)
  const resolvedThemeTokens =
    themeTokens || (theme.tokens as unknown as Record<string, unknown>)

  const targetStats = pageSet.has('targets')
    ? (() => {
        const sessionsForTargets = deriveSessions({
          answers,
          answerLinks: [],
          questions,
          parts,
          dayBoundaryMinutes: 180,
        })
        const out: NonNullable<ChapterFrozen['targetStats']> = []
        for (const part of parts) {
          if (part.deletedAt) continue
          const tracking = (part.config as { tracking?: import('../data/types').PartTracking } | undefined)?.tracking
          if (!tracking) continue
          const st = computePartTrackingStats({
            part,
            allDays: sortedDays,
            allAnswers: answers,
            allSessions: sessionsForTargets,
            chapterStartDate: chapter.startDate,
            todayLogicalDate: resolvedEndDate,
            dayBoundaryMinutes: 180,
          })
          if (!st) continue
          const questionLabel = qMap.get(part.questionId)?.label || part.label
          out.push({
            partId: part.id,
            label: part.label,
            questionLabel,
            targetLabel: formatTrackingTargetLabel(part, tracking),
            hits: st.chapterHits,
            totalDays: st.chapterTotalDays,
            hitRatePct:
              st.chapterTotalDays > 0
                ? Math.round((st.chapterHits / st.chapterTotalDays) * 100)
                : 0,
            currentStreak: st.currentStreak,
          })
        }
        return out
      })()
    : []
  const answeredChapterQotd = qotdEntries.filter((q) => !q.deletedAt && Boolean(q.answer?.trim()))
  const qotdSummary = {
    totalAnswered: answeredChapterQotd.length,
    distinctThemes: new Set(answeredChapterQotd.map((q) => q.theme).filter(Boolean)).size,
  }

  return {
    chapterId: chapter.id,
    schemaVersion: CURRENT_FROZEN_SCHEMA_VERSION,
    rendererVersion: CURRENT_FROZEN_RENDERER_VERSION,
    title: title ?? chapter.title,
    summary: summary ?? chapter.summary,
    startDate: chapter.startDate,
    endDate: resolvedEndDate,
    themeId: chapter.themeId,
    characterId: chapter.characterId,
    bookThemeId: chapter.bookThemeId,
    pageList,
    overviewStatKeys,
    selectedOverviewStats,
    backCoverText: chapter.backCoverText,
    openingQuote: chapter.openingQuote,
    closingQuote: chapter.closingQuote,
    bestWorstPicks: bestWorstPicks || undefined,
    pickedPhotoIds,
    overviewStats: {
      daysFilled: sortedDays.length,
      totalDays,
      completionRate,
      avgDayRating: ratingStats.totalRatedDays > 0 ? ratingStats.avgRating : undefined,
    },
    daysPerRating: ratingStats.counts,
    highlights,
    qotdEntries: frozenQotd,
    reflections: pageSet.has('reflections') ? chapter.reflections?.blocks || [] : [],
    insights: frozenInsights,
    charts: chartModels,
    dayStrip,
    dayLines,
    targetStats,
    qotdSummary,
    formSnapshotStart,
    formSnapshotEnd,
    formDiff,
    themeTokens: resolvedThemeTokens,
  }
}

interface LegacyFrozenRecord {
  chapterId?: string
  schemaVersion?: number
  rendererVersion?: number
  title?: string
  summary?: string
  startDate?: string
  endDate?: string
  themeId?: string
  characterId?: string
  legacyFrozen?: {
    formSnapshot?: FormSnapshotData
    dashboard?: FrozenChartModel[]
    insights?: Insight[]
    themeId?: string
    characterId?: string
    stats?: Record<string, MetricChapterStats>
    metadata?: { daysFilled?: number }
  }
  formSnapshot?: FormSnapshotData
  dashboard?: FrozenChartModel[]
  insights?: Insight[]
  stats?: Record<string, MetricChapterStats>
  metadata?: { daysFilled?: number }
}

/**
 * Version-aware reader for `chapterFrozen`.
 * Never mutates stored records; upgrades v1 frozen payloads to v2 shape in memory.
 */
export function readChapterFrozen(record: unknown): ChapterFrozen | undefined {
  if (!record || typeof record !== 'object') return undefined

  const raw = record as Partial<ChapterFrozen> & LegacyFrozenRecord
  if (typeof raw.schemaVersion === 'number' && raw.schemaVersion >= 2) {
    return {
      ...raw,
      schemaVersion: CURRENT_FROZEN_SCHEMA_VERSION,
    } as ChapterFrozen
  }

  // Convert legacy v1 frozen record (either wrapped with `legacyFrozen` or raw v1 object) in memory
  const legacy = raw.legacyFrozen || raw
  const formSnapshot: FormSnapshotData = legacy.formSnapshot || {
    sections: [],
    questions: [],
    parts: [],
    libraries: [],
  }
  const daysFilled = legacy.metadata?.daysFilled ?? 0
  const startDate = raw.startDate || ''
  const endDate = raw.endDate || startDate
  const totalDays =
    startDate && endDate ? calculateChapterDuration(startDate, endDate) : daysFilled

  const themeId = raw.themeId || legacy.themeId || 'cutesy-light'
  const theme = getTheme(themeId)
  const daysPerRating: Record<DayRating, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }

  const convertedInsights = Array.isArray(legacy.insights)
    ? (
        legacy.insights as Array<
          Omit<Insight, 'payload'> & {
            payload?: {
              facts?: Insight['payload']['facts']
              evidenceDays?: Array<{ date: string; title?: string; oneliner?: string; highlights?: string }>
            }
          }
        >
      ).map((ins) => ({
        ...ins,
        kind: ins.kind || ('numeric' as const),
        payload: {
          facts: ins.payload?.facts || [],
          evidenceDays: (ins.payload?.evidenceDays || []).map((ed) => ({
            date: ed.date,
            title: ed.title,
            highlights: ed.highlights ?? ed.oneliner,
          })),
        },
      }))
    : []

  return {
    chapterId: raw.chapterId || '',
    schemaVersion: 1,
    rendererVersion: raw.rendererVersion || 1,
    title: raw.title,
    summary: raw.summary,
    startDate,
    endDate,
    themeId,
    characterId: raw.characterId || legacy.characterId || 'white-cat',
    overviewStats: {
      daysFilled,
      totalDays,
      completionRate: totalDays > 0 ? Math.round((daysFilled / totalDays) * 100) : 0,
      metricStats: legacy.stats || {},
    },
    daysPerRating,
    highlights: [],
    qotdEntries: [],
    reflections: [],
    insights: convertedInsights,
    charts: Array.isArray(legacy.dashboard) ? legacy.dashboard : [],
    dayStrip: [],
    dayLines: [],
    formSnapshotStart: formSnapshot,
    formSnapshotEnd: formSnapshot,
    formDiff: [],
    themeTokens: theme.tokens as unknown as Record<string, unknown>,
  }
}
