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
  FrozenChartModel,
  FrozenFormDiffItem,
  FrozenDayIdentifierStrip,
  FrozenDayLine,
  FormSnapshotData,
  TimeRangeValue,
} from '../data/types'
import {
  buildDailyMetricsTable,
  calculateScaleNumberStats,
  calculateTimeRangeStats,
  calculateStreak,
  calculateLibraryStats,
  calculateDayRatingStats,
} from './metrics'
import { calculateChapterDuration } from './chapters'
import { getTheme } from '../themes/registry'

export const CURRENT_FROZEN_SCHEMA_VERSION = 2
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
    const startMap = new Map(startList.map((x) => [x.id, x]))
    const endMap = new Map(endList.map((x) => [x.id, x]))

    for (const [id, item] of endMap.entries()) {
      const label = item.label || item.name || id
      if (!startMap.has(id)) {
        diff.push({ kind, id, label, change: 'added' })
      } else {
        const prev = startMap.get(id)!
        if ((prev.label || prev.name) !== (item.label || item.name)) {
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
  const dailyTable = buildDailyMetricsTable(sortedDays, answers, questions, parts)
  const ratingStats = calculateDayRatingStats(sortedDays)

  const chartModels: FrozenChartModel[] = []
  const metricStats: Record<string, MetricChapterStats> = {}

  for (const metric of dailyTable.metrics) {
    const points = dailyTable.byMetricKey[metric.key] || []
    const validPoints = points.filter((p) => !p.isMissing)
    const values = validPoints.map((p) => p.value)

    const n = validPoints.length
    const fillRate = sortedDays.length > 0 ? Math.round((n / sortedDays.length) * 100) : 0
    let mean = 0
    let median = 0
    let min = 0
    let max = 0

    if (values.length > 0) {
      const sum = values.reduce((a, b) => a + b, 0)
      mean = Math.round((sum / values.length) * 10) / 10
      const sortedVals = [...values].sort((a, b) => a - b)
      median = sortedVals[Math.floor(sortedVals.length / 2)]
      min = sortedVals[0]
      max = sortedVals[sortedVals.length - 1]
    }

    metricStats[metric.key] = {
      metricKey: metric.key,
      n,
      mean,
      median,
      min,
      max,
      fillRate,
    }

    if (metric.partKind === 'scale' || metric.partKind === 'number') {
      const scaleStats = calculateScaleNumberStats(points)
      chartModels.push({
        chartId: `chart_${metric.key}`,
        type: 'line',
        rendererVersion: CURRENT_FROZEN_RENDERER_VERSION,
        labels: points.map((p) => p.date),
        series: [
          {
            name: metric.label,
            data: points.map((p) => (p.isMissing ? null : p.value)),
            unit: metric.unit,
            mean: scaleStats.mean,
            min: scaleStats.min,
            max: scaleStats.max,
          },
        ],
        axes: {
          x: 'date',
          y: metric.label,
        },
      })
    } else if (metric.partKind === 'yesno') {
      const streakStats = calculateStreak(
        points.map((p) => ({
          date: p.date,
          done: p.value === 1,
          isSkipped: p.isMissing,
        }))
      )
      chartModels.push({
        chartId: `chart_${metric.key}`,
        type: 'heatmap_streak',
        rendererVersion: CURRENT_FROZEN_RENDERER_VERSION,
        labels: points.map((p) => p.date),
        series: [
          {
            name: metric.label,
            currentStreak: streakStats.currentStreak,
            longestStreak: streakStats.longestStreak,
            completionRate: streakStats.completionRate,
            totalDone: streakStats.totalDone,
            history: streakStats.history,
          },
        ],
      })
    } else if (metric.partKind === 'timerange') {
      const answersMap = new Map<string, Answer[]>()
      for (const a of answers) {
        if (a.questionId === metric.questionId && a.partId === metric.partId) {
          const list = answersMap.get(a.date) || []
          list.push(a)
          answersMap.set(a.date, list)
        }
      }
      const trStats = calculateTimeRangeStats(answersMap)
      chartModels.push({
        chartId: `chart_${metric.key}`,
        type: 'time_distribution',
        rendererVersion: CURRENT_FROZEN_RENDERER_VERSION,
        labels: points.map((p) => p.date),
        series: [
          {
            name: metric.label,
            totalMinutes: trStats.totalMinutes,
            avgMinutesPerDay: trStats.avgMinutesPerDay,
            hourBins: trStats.hourBins,
            peakHour: trStats.peakHour,
          },
        ],
      })
    } else if (metric.partKind === 'library') {
      const partAnswerIds = new Set(
        answers
          .filter((a) => a.questionId === metric.questionId && a.partId === metric.partId)
          .map((a) => a.id)
      )
      const partLinks = answerLinks.filter((l) => partAnswerIds.has(l.answerId))
      const libStats = calculateLibraryStats(partLinks, items)
      chartModels.push({
        chartId: `chart_${metric.key}`,
        type: 'library_frequency',
        rendererVersion: CURRENT_FROZEN_RENDERER_VERSION,
        labels: libStats.topItems.slice(0, 10).map((it) => it.name),
        series: [
          {
            name: metric.label,
            totalUsages: libStats.totalUsages,
            uniqueItemCount: libStats.uniqueItemCount,
            topItems: libStats.topItems.slice(0, 10).map((it) => ({
              name: it.name,
              count: it.count,
              firstUsed: it.firstUsed,
              lastUsed: it.lastUsed,
            })),
          },
        ],
      })
    } else if (metric.partKind === 'text' && metric.metric === 'written') {
      const textStreak = calculateStreak(
        points.map((p) => ({
          date: p.date,
          done: p.value === 1,
          isSkipped: p.isMissing,
        }))
      )
      chartModels.push({
        chartId: `chart_${metric.key}`,
        type: 'text_summary',
        rendererVersion: CURRENT_FROZEN_RENDERER_VERSION,
        labels: points.map((p) => p.date),
        series: [
          {
            name: `${metric.questionLabel} - ${metric.label}`,
            totalEntries: textStreak.totalDone,
            completionRate: textStreak.completionRate,
            currentStreak: textStreak.currentStreak,
            longestStreak: textStreak.longestStreak,
          },
        ],
      })
    }
  }

  // Picked items filtering (when bookPicks are provided, keep only picked items; otherwise stopgap keeps available models)
  const pickedHighlightDates = new Set(
    bookPicks.filter((p) => p.type === 'highlight' && typeof p.ref === 'string').map((p) => String(p.ref))
  )
  const pickedQotdIds = new Set(
    bookPicks.filter((p) => p.type === 'qotd' && typeof p.ref === 'string').map((p) => String(p.ref))
  )
  const pickedInsightIds = new Set(
    bookPicks.filter((p) => p.type === 'insight' && typeof p.ref === 'string').map((p) => String(p.ref))
  )

  const highlights = sortedDays
    .filter((d) => {
      if (!d.highlights?.trim()) return false
      return pickedHighlightDates.size > 0 ? pickedHighlightDates.has(d.date) : true
    })
    .map((d) => ({
      date: d.date,
      title: d.title,
      highlights: d.highlights!,
      dayRating: d.dayRating,
      stickerId: d.stickerId,
    }))

  const frozenQotd =
    pickedQotdIds.size > 0 ? qotdEntries.filter((e) => pickedQotdIds.has(e.id)) : qotdEntries
  const frozenInsights =
    pickedInsightIds.size > 0 ? insights.filter((ins) => pickedInsightIds.has(ins.id)) : insights

  const itemNameMap = new Map(items.map((it) => [it.id, it.name]))
  const partMap = new Map(parts.map((p) => [p.id, p]))

  const dayStrip: FrozenDayIdentifierStrip[] = sortedDays.map((d) => ({
    date: d.date,
    title: d.title,
    dayRating: d.dayRating,
    stickerId: d.stickerId,
    wordText: d.wordItemId ? itemNameMap.get(d.wordItemId) : undefined,
    colorKey: d.colorKey,
  }))

  const answersByDate = new Map<string, Answer[]>()
  for (const ans of answers) {
    const list = answersByDate.get(ans.date) || []
    list.push(ans)
    answersByDate.set(ans.date, list)
  }

  const dayLines: FrozenDayLine[] = sortedDays.map((d) => {
    const dayAnswers = answersByDate.get(d.date) || []
    const sessions = dayAnswers
      .filter((a) => {
        const part = partMap.get(a.partId)
        return part?.kind === 'timerange' && a.value && typeof a.value === 'object' && 'start' in a.value
      })
      .map((a) => {
        const part = partMap.get(a.partId)
        const tr = a.value as TimeRangeValue
        const startMinutes = hhmmToMinutes(tr.start)
        let endMinutes = hhmmToMinutes(tr.end)
        if (tr.crossesMidnight || endMinutes < startMinutes) {
          endMinutes += 1440
        }
        return {
          partId: a.partId,
          label: part?.label || 'Session',
          startMinutes,
          endMinutes,
        }
      })
    return { date: d.date, sessions }
  })

  const formSnapshotEnd: FormSnapshotData = {
    sections,
    questions,
    parts,
    libraries,
  }
  const formSnapshotStart: FormSnapshotData = chapter.formSnapshotStart || formSnapshotEnd
  const formDiff = computeFormDiff(formSnapshotStart, formSnapshotEnd)

  const totalDays = calculateChapterDuration(chapter.startDate, resolvedEndDate)
  const completionRate = totalDays > 0 ? Math.round((sortedDays.length / totalDays) * 100) : 0

  const resolvedThemeId = chapter.bookThemeId || chapter.themeId
  const theme = getTheme(resolvedThemeId)
  const resolvedThemeTokens =
    themeTokens || (theme.tokens as unknown as Record<string, unknown>)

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
    backCoverText: chapter.backCoverText,
    overviewStats: {
      daysFilled: sortedDays.length,
      totalDays,
      completionRate,
      avgDayRating: ratingStats.totalRatedDays > 0 ? ratingStats.avgRating : undefined,
      metricStats,
    },
    daysPerRating: ratingStats.counts,
    highlights,
    qotdEntries: frozenQotd,
    reflections: chapter.reflections?.blocks || [],
    insights: frozenInsights,
    charts: chartModels,
    dayStrip,
    dayLines,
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
  if (raw.schemaVersion === 2) {
    return raw as ChapterFrozen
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
