import type {
  Answer,
  AnswerLink,
  Day,
  Item,
  Library,
  NumberConfig,
  Part,
  PartTracking,
  Question,
  SavedChartSpec,
  Section,
} from '../../data/types'
import { isActiveOnDate } from '../effectiveDating'
import { dayRatingToEngineScore } from '../colors'
import { addDays } from '../logicalDay'
import { buildDailyMetricsTable, calculateScaleNumberStats } from '../metrics'
import {
  buildTypicalClockBlocks,
  deriveSessions,
  summarizePartTimeUse,
  type PartTimeDayPoint,
  type PartTimeSlotSummary,
  type SessionRecord,
  type TypicalPartClockBlock,
} from '../sessions'
import {
  computePartTrackingStats,
  formatTrackingTargetLabel,
  type PartTrackingStats,
} from '../tracking'

export interface YesNoHeatmapCell {
  date: string
  status: 'yes' | 'no' | 'missing' | 'unreachable'
}

export interface TextHeatmapCell {
  date: string
  dayTitle?: string
  charCount: number
  wordCount: number
  /** 0 = empty, 1..4 = quartiles/length intensity bands */
  intensity: 0 | 1 | 2 | 3 | 4
  text: string
  isUnreachable: boolean
}

export interface ScaleNumberPoint {
  date: string
  value: number | null
  rollingAvg: number | null
  isMissing: boolean
  isUnreachable: boolean
}

export interface LibraryPartItemEntry {
  itemId: string
  name: string
  count: number
  dates: string[]
}

export interface LibraryItemPartEntry {
  partId: string
  questionId: string
  questionLabel: string
  partLabel: string
  count: number
  dates: string[]
}

export interface CompiledDayClock {
  date: string
  dayNumber: number
  sessions: SessionRecord[]
}

export type CompiledChartModel =
  | {
      kind: 'yesno_heatmap'
      spec: SavedChartSpec
      title: string
      subtitle: string
      questionId: string
      partId: string
      chapterDates: string[]
      cells: YesNoHeatmapCell[]
      yesCount: number
      noCount: number
      answeredCount: number
      tracking?: PartTracking
      trackingStats?: PartTrackingStats
      trackingTargetLabel?: string
      showStreaks?: boolean
      showTargets?: boolean
    }
  | {
      kind: 'scale_number_series'
      spec: SavedChartSpec
      title: string
      subtitle: string
      questionId: string
      partId: string
      partKind: 'scale' | 'number'
      displayStyle: 'line' | 'bar'
      unit?: string
      aggregate: 'sum' | 'mean'
      yMin: number
      yMax: number
      mean: number | null
      min: number | null
      max: number | null
      latest: number | null
      points: ScaleNumberPoint[]
      tracking?: PartTracking
      trackingStats?: PartTrackingStats
      trackingTargetLabel?: string
      showStreaks?: boolean
      showTargets?: boolean
    }
  | {
      kind: 'text_heatmap'
      spec: SavedChartSpec
      title: string
      subtitle: string
      questionId: string
      partId: string
      chapterDates: string[]
      cells: TextHeatmapCell[]
      filledDays: number
      totalWords: number
    }
  | {
      kind: 'library_part'
      spec: SavedChartSpec
      title: string
      subtitle: string
      questionId: string
      partId: string
      libraryId: string
      libraryName: string
      chapterDates: string[]
      items: LibraryPartItemEntry[]
      totalUsages: number
    }
  | {
      kind: 'library_item'
      spec: SavedChartSpec
      title: string
      subtitle: string
      libraryId: string
      libraryName: string
      itemId: string
      itemName: string
      chapterDates: string[]
      parts: LibraryItemPartEntry[]
      dates: string[]
      totalUses: number
    }
  | {
      kind: 'polar_clock'
      spec: SavedChartSpec
      title: string
      subtitle: string
      boundaryMinutes: number
      timeFormat: '12h' | '24h'
      blocks: TypicalPartClockBlock[]
      dayClocks: CompiledDayClock[]
      totalSessions: number
      activeDays: number
    }
  | {
      kind: 'day_lines'
      spec: SavedChartSpec
      title: string
      subtitle: string
      boundaryMinutes: number
      timeFormat: '12h' | '24h'
      blocks: TypicalPartClockBlock[]
      dayClocks: CompiledDayClock[]
      totalSessions: number
      activeDays: number
    }
  | {
      kind: 'timerange_part'
      spec: SavedChartSpec
      title: string
      subtitle: string
      questionId: string
      partId: string
      boundaryMinutes: number
      timeFormat: '12h' | '24h'
      sessionCount: number
      activeDays: number
      totalMinutes: number
      avgSessionMinutes: number
      meanStartMinutes: number | null
      meanEndMinutes: number | null
      meanMidpointMinutes: number | null
      startSpreadMinutes: number | null
      regularityLabel: string
      slotSummaries?: PartTimeSlotSummary[]
      points: PartTimeDayPoint[]
      tracking?: PartTracking
      trackingStats?: PartTrackingStats
      trackingTargetLabel?: string
      showStreaks?: boolean
      showTargets?: boolean
    }
  | {
      kind: 'custom_xy'
      spec: SavedChartSpec
      title: string
      subtitle: string
      mode: 'line' | 'scatter'
      outcomeLabel: string
      outcomeUnit?: string
      factorLabel?: string
      factorIsBinary?: boolean
      lag: number
      points: Array<{ date: string; x: number; y: number; label: string }>
      correlation?: {
        n: number
        r: number
        slope: number
        intercept: number
        label: string
      }
      binaryComparison?: {
        yesMean: number
        yesN: number
        noMean: number
        noN: number
      }
    }

export interface ChartDatasetInput {
  chapterStartDate: string
  chapterEndDate: string
  days: Day[]
  answers: Answer[]
  answerLinks: AnswerLink[]
  sections: Section[]
  questions: Question[]
  parts: Part[]
  libraries: Library[]
  items: Item[]
  dayBoundaryMinutes?: number
  timeFormat?: '12h' | '24h'
  /** Optional pre-derived sessions so callers avoid re-deriving per chart. */
  sessions?: SessionRecord[]
  /** Optional cross-chapter history & module flags for Feature 20 tracking extras. */
  allUserDays?: Day[]
  allUserAnswers?: Answer[]
  allUserSessions?: SessionRecord[]
  trackingExtras?: {
    streaks?: boolean
    targets?: boolean
    addedLater?: boolean
  }
}

export function listDatesInclusive(startDate: string, endDate: string): string[] {
  if (!startDate || !endDate || startDate > endDate) return []
  const dates: string[] = []
  let curr = startDate
  let guard = 0
  while (curr <= endDate && guard < 1500) {
    dates.push(curr)
    curr = addDays(curr, 1)
    guard++
  }
  return dates
}

function isPartActiveInRange(part: Part, question: Question | undefined, dates: string[]): boolean {
  if (dates.length === 0) {
    return !part.deletedAt && (!question || !question.deletedAt)
  }
  return dates.some(
    (d) => isActiveOnDate(part, d) && (!question || isActiveOnDate(question, d))
  )
}

function resolveChapterScope(dataset: ChartDatasetInput): {
  dates: string[]
  dayMap: Map<string, Day>
  answers: Answer[]
  links: AnswerLink[]
} {
  const dates = listDatesInclusive(dataset.chapterStartDate, dataset.chapterEndDate)
  const dateSet = new Set(dates)
  const dayMap = new Map<string, Day>()
  for (const d of dataset.days) {
    if (!d.deletedAt && (dateSet.size === 0 || dateSet.has(d.date))) {
      dayMap.set(d.date, d)
    }
  }
  const answers = dataset.answers.filter(
    (a) => !a.deletedAt && (dateSet.size === 0 || dateSet.has(a.date))
  )
  const links = dataset.answerLinks.filter(
    (l) => !l.deletedAt && (dateSet.size === 0 || dateSet.has(l.date))
  )
  return { dates, dayMap, answers, links }
}

function resolveSessions(dataset: ChartDatasetInput, scopedAnswers: Answer[], scopedLinks: AnswerLink[]): SessionRecord[] {
  if (dataset.sessions) {
    const start = dataset.chapterStartDate
    const end = dataset.chapterEndDate
    return dataset.sessions.filter((s) => (!start || s.date >= start) && (!end || s.date <= end))
  }
  return deriveSessions({
    answers: scopedAnswers,
    answerLinks: scopedLinks,
    questions: dataset.questions,
    parts: dataset.parts,
    dayBoundaryMinutes: dataset.dayBoundaryMinutes ?? 180,
  })
}

function textLengthIntensity(charCount: number): 0 | 1 | 2 | 3 | 4 {
  if (charCount <= 0) return 0
  if (charCount <= 45) return 1
  if (charCount <= 120) return 2
  if (charCount <= 260) return 3
  return 4
}

function buildLegendColorMap(
  parts: Part[],
  questions: Question[],
  dates: string[]
): Array<{ part: Part; questionLabel: string }> {
  const qMap = new Map(questions.map((q) => [q.id, q]))
  return parts
    .filter((p) => p.kind === 'timerange' && !p.deletedAt && isPartActiveInRange(p, qMap.get(p.questionId), dates))
    .map((part) => ({
      part,
      questionLabel: qMap.get(part.questionId)?.label || 'Question',
    }))
}

/**
 * Compiles a single serialisable SavedChartSpec into a ready-to-render CompiledChartModel.
 */
export function compileChartSpec(
  spec: SavedChartSpec,
  dataset: ChartDatasetInput
): CompiledChartModel | null {
  const qMap = new Map(dataset.questions.map((q) => [q.id, q]))
  const pMap = new Map(dataset.parts.map((p) => [p.id, p]))
  const libMap = new Map(dataset.libraries.map((l) => [l.id, l]))
  const itemMap = new Map(dataset.items.map((i) => [i.id, i]))

  const boundaryMinutes = dataset.dayBoundaryMinutes ?? 180
  const timeFormat = dataset.timeFormat ?? '12h'
  const { dates, dayMap, answers, links } = resolveChapterScope(dataset)

  // Time-use overview: polar_clock or day_lines
  if (spec.chartType === 'polar_clock' || spec.chartType === 'day_lines') {
    const timeRangeParts = buildLegendColorMap(dataset.parts, dataset.questions, dates)
    if (timeRangeParts.length === 0) return null

    const sessions = resolveSessions(dataset, answers, links)
    const blocks = buildTypicalClockBlocks({ sessions, timeRangeParts })

    const sessionsByDate = new Map<string, SessionRecord[]>()
    for (const s of sessions) {
      const arr = sessionsByDate.get(s.date) || []
      arr.push(s)
      sessionsByDate.set(s.date, arr)
    }

    const dayClocks: CompiledDayClock[] = dates
      .map((date, idx) => ({
        date,
        dayNumber: idx + 1,
        sessions: sessionsByDate.get(date) || [],
      }))
      .filter((dc) => dc.sessions.length > 0)

    return {
      kind: spec.chartType,
      spec,
      title: 'Time use across the day',
      subtitle:
        spec.chartType === 'day_lines'
          ? 'Daily 24h timeline from day boundary'
          : 'Typical 24h rhythm & daily mini clocks',
      boundaryMinutes,
      timeFormat,
      blocks,
      dayClocks,
      totalSessions: sessions.length,
      activeDays: dayClocks.length,
    }
  }

  // Per-part charts
  if (
    spec.chartType === 'yesno' ||
    spec.chartType === 'scale_number' ||
    spec.chartType === 'text' ||
    spec.chartType === 'timerange' ||
    spec.chartType === 'library_part'
  ) {
    const part = spec.partId ? pMap.get(spec.partId) : undefined
    if (!part) return null
    const question = qMap.get(part.questionId)
    const questionLabel = question?.label || 'Question'
    const title = `${questionLabel} > ${part.label}`

    // Group answers for this part by date
    const ansByDate = new Map<string, Answer[]>()
    for (const a of answers) {
      if (a.partId === part.id) {
        const arr = ansByDate.get(a.date) || []
        arr.push(a)
        ansByDate.set(a.date, arr)
      }
    }

    const tracking = (part.config as { tracking?: PartTracking })?.tracking
    const showStreaks = Boolean(dataset.trackingExtras?.streaks)
    const showTargets = Boolean(dataset.trackingExtras?.targets)

    const computeTrackingMeta = () => {
      if (!tracking || (!showStreaks && !showTargets)) {
        return {
          tracking: undefined,
          trackingStats: undefined,
          trackingTargetLabel: undefined,
          showStreaks: false,
          showTargets: false,
        }
      }
      const allDays = dataset.allUserDays ?? dataset.days
      const allAnswers = dataset.allUserAnswers ?? dataset.answers
      const allSessions =
        dataset.allUserSessions ??
        deriveSessions({
          answers: allAnswers,
          answerLinks: dataset.answerLinks,
          questions: dataset.questions,
          parts: dataset.parts,
          dayBoundaryMinutes: boundaryMinutes,
        })
      const trackingStats = computePartTrackingStats({
        part,
        allDays,
        allAnswers,
        allSessions,
        chapterStartDate: dataset.chapterStartDate,
        todayLogicalDate: dataset.chapterEndDate,
        dayBoundaryMinutes: boundaryMinutes,
      }) ?? undefined

      return {
        tracking,
        trackingStats,
        trackingTargetLabel: formatTrackingTargetLabel(part, tracking, timeFormat),
        showStreaks,
        showTargets,
      }
    }

    if (spec.chartType === 'yesno') {
      let yesCount = 0
      let noCount = 0
      let answeredCount = 0
      const cells: YesNoHeatmapCell[] = dates.map((date) => {
        const active = isActiveOnDate(part, date) && (!question || isActiveOnDate(question, date))
        if (!active) return { date, status: 'unreachable' }
        const list = ansByDate.get(date) || []
        if (list.length === 0) return { date, status: 'missing' }
        const hasYes = list.some((a) => a.value === true || a.value === 1)
        const hasExplicitNo = list.some((a) => a.value === false || a.value === 0)
        if (hasYes) {
          yesCount++
          answeredCount++
          return { date, status: 'yes' }
        }
        if (hasExplicitNo) {
          noCount++
          answeredCount++
          return { date, status: 'no' }
        }
        return { date, status: 'missing' }
      })

      return {
        kind: 'yesno_heatmap',
        spec,
        title,
        subtitle: `Day 1 to ${dates.length || 1}`,
        questionId: part.questionId,
        partId: part.id,
        chapterDates: dates,
        cells,
        yesCount,
        noCount,
        answeredCount,
        ...computeTrackingMeta(),
      }
    }

    if (spec.chartType === 'scale_number') {
      const isScale = part.kind === 'scale'
      const numConf = part.config as NumberConfig
      const aggregate = isScale ? 'mean' : numConf?.aggregate || 'sum'
      const unit = !isScale ? numConf?.unit : undefined

      const rawDaily: Array<{ date: string; value: number | null; unreachable: boolean }> = dates.map(
        (date) => {
          const active = isActiveOnDate(part, date) && (!question || isActiveOnDate(question, date))
          if (!active) return { date, value: null, unreachable: true }
          const list = ansByDate.get(date) || []
          const nums = list
            .map((a) => (typeof a.value === 'number' ? a.value : Number(a.value)))
            .filter((v) => Number.isFinite(v))
          if (nums.length === 0) return { date, value: null, unreachable: false }
          const val =
            aggregate === 'mean'
              ? Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10
              : Math.round(nums.reduce((a, b) => a + b, 0) * 10) / 10
          return { date, value: val, unreachable: false }
        }
      )

      const validNums = rawDaily
        .map((r) => r.value)
        .filter((v): v is number => v !== null)

      const mean =
        validNums.length > 0
          ? Math.round((validNums.reduce((a, b) => a + b, 0) / validNums.length) * 10) / 10
          : null
      const min = validNums.length > 0 ? Math.min(...validNums) : null
      const max = validNums.length > 0 ? Math.max(...validNums) : null
      const latest = validNums.length > 0 ? validNums[validNums.length - 1] : null

      // Rolling 7-day avg on active days
      const points: ScaleNumberPoint[] = rawDaily.map((pt, idx) => {
        if (pt.value === null) {
          return {
            date: pt.date,
            value: null,
            rollingAvg: null,
            isMissing: !pt.unreachable,
            isUnreachable: pt.unreachable,
          }
        }
        let sum = 0
        let cnt = 0
        for (let b = 0; b < 7 && idx - b >= 0; b++) {
          const prev = rawDaily[idx - b]
          if (prev.value !== null) {
            sum += prev.value
            cnt++
          }
        }
        return {
          date: pt.date,
          value: pt.value,
          rollingAvg: cnt > 0 ? Math.round((sum / cnt) * 10) / 10 : pt.value,
          isMissing: false,
          isUnreachable: false,
        }
      })

      const yMin = isScale ? 0 : Math.min(0, min ?? 0)
      const yMax = isScale ? 10 : Math.max(1, max ?? 10)

      return {
        kind: 'scale_number_series',
        spec,
        title,
        subtitle: isScale
          ? '0–10 chapter trend'
          : `${aggregate === 'mean' ? 'Daily avg' : 'Daily total'}${unit ? ` (${unit})` : ''}`,
        questionId: part.questionId,
        partId: part.id,
        partKind: isScale ? 'scale' : 'number',
        displayStyle: isScale ? 'line' : 'bar',
        unit,
        aggregate,
        yMin,
        yMax,
        mean,
        min,
        max,
        latest,
        points,
        ...computeTrackingMeta(),
      }
    }

    if (spec.chartType === 'text') {
      let filledDays = 0
      let totalWords = 0
      const cells: TextHeatmapCell[] = dates.map((date) => {
        const active = isActiveOnDate(part, date) && (!question || isActiveOnDate(question, date))
        if (!active) {
          return {
            date,
            charCount: 0,
            wordCount: 0,
            intensity: 0,
            text: '',
            isUnreachable: true,
          }
        }
        const list = ansByDate.get(date) || []
        const text = list
          .map((a) => (typeof a.value === 'string' ? a.value.trim() : ''))
          .filter(Boolean)
          .join('\n\n')
        const charCount = text.length
        const wordCount = charCount > 0 ? text.split(/\s+/).filter(Boolean).length : 0
        if (charCount > 0) {
          filledDays++
          totalWords += wordCount
        }
        return {
          date,
          dayTitle: dayMap.get(date)?.title,
          charCount,
          wordCount,
          intensity: textLengthIntensity(charCount),
          text,
          isUnreachable: false,
        }
      })

      return {
        kind: 'text_heatmap',
        spec,
        title,
        subtitle: 'Tap any filled day to read the entry',
        questionId: part.questionId,
        partId: part.id,
        chapterDates: dates,
        cells,
        filledDays,
        totalWords,
      }
    }

    if (spec.chartType === 'timerange') {
      const sessions = resolveSessions(dataset, answers, links)
      const summary = summarizePartTimeUse({
        sessions,
        part,
        questionLabel,
        chapterDates: dates,
        dayBoundaryMinutes: boundaryMinutes,
      })

      return {
        kind: 'timerange_part',
        spec,
        title,
        subtitle: 'Start, end & midpoint trends',
        questionId: part.questionId,
        partId: part.id,
        boundaryMinutes,
        timeFormat,
        sessionCount: summary.sessionCount,
        activeDays: summary.activeDays,
        totalMinutes: summary.totalMinutes,
        avgSessionMinutes: summary.avgSessionMinutes,
        meanStartMinutes: summary.meanStartMinutes,
        meanEndMinutes: summary.meanEndMinutes,
        meanMidpointMinutes: summary.meanMidpointMinutes,
        startSpreadMinutes: summary.startSpreadMinutes,
        regularityLabel: summary.regularityLabel,
        slotSummaries: summary.slotSummaries,
        points: summary.points,
        ...computeTrackingMeta(),
      }
    }

    if (spec.chartType === 'library_part') {
      const cfg = part.config as { libraryId?: string }
      const library = cfg?.libraryId ? libMap.get(cfg.libraryId) : undefined
      const partAnswerIds = new Set(answers.filter((a) => a.partId === part.id).map((a) => a.id))
      const ansIdToDate = new Map(answers.map((a) => [a.id, a.date]))

      const byItem = new Map<string, { count: number; dates: Set<string> }>()
      for (const link of links) {
        if (!partAnswerIds.has(link.answerId) || !link.itemId) continue
        const rec = byItem.get(link.itemId) || { count: 0, dates: new Set<string>() }
        rec.count++
        rec.dates.add(link.date || ansIdToDate.get(link.answerId) || '')
        byItem.set(link.itemId, rec)
      }

      // Fallback when answers carry raw itemIds without link rows
      if (byItem.size === 0) {
        for (const ans of answers) {
          if (ans.partId !== part.id) continue
          const ids = Array.isArray(ans.value)
            ? ans.value.filter((v): v is string => typeof v === 'string' && v.length > 0)
            : typeof ans.value === 'string' && ans.value
              ? [ans.value]
              : []
          for (const itemId of ids) {
            const rec = byItem.get(itemId) || { count: 0, dates: new Set<string>() }
            rec.count++
            rec.dates.add(ans.date)
            byItem.set(itemId, rec)
          }
        }
      }

      let totalUsages = 0
      const entries: LibraryPartItemEntry[] = Array.from(byItem.entries())
        .map(([itemId, rec]) => {
          totalUsages += rec.count
          return {
            itemId,
            name: itemMap.get(itemId)?.name || 'Unknown item',
            count: rec.count,
            dates: Array.from(rec.dates).filter(Boolean).sort(),
          }
        })
        .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))

      return {
        kind: 'library_part',
        spec,
        title,
        subtitle: library?.name || 'Library items used',
        questionId: part.questionId,
        partId: part.id,
        libraryId: library?.id || cfg?.libraryId || '',
        libraryName: library?.name || 'Library',
        chapterDates: dates,
        items: entries,
        totalUsages,
      }
    }
  }

  // Library by item
  if (spec.chartType === 'library_item' && spec.itemId) {
    const item = itemMap.get(spec.itemId)
    if (!item) return null
    const library = libMap.get(item.libraryId)
    const ansById = new Map(answers.map((a) => [a.id, a]))

    const byPart = new Map<string, { part: Part; questionLabel: string; count: number; dates: Set<string> }>()
    const allDates = new Set<string>()
    let totalUses = 0

    for (const link of links) {
      if (link.itemId !== item.id) continue
      const ans = ansById.get(link.answerId)
      if (!ans) continue
      const part = pMap.get(ans.partId)
      if (!part) continue
      const qLabel = qMap.get(ans.questionId)?.label || 'Question'
      const d = link.date || ans.date
      if (d) allDates.add(d)
      totalUses++
      const rec = byPart.get(part.id) || { part, questionLabel: qLabel, count: 0, dates: new Set<string>() }
      rec.count++
      if (d) rec.dates.add(d)
      byPart.set(part.id, rec)
    }

    const partsList: LibraryItemPartEntry[] = Array.from(byPart.values())
      .map((rec) => ({
        partId: rec.part.id,
        questionId: rec.part.questionId,
        questionLabel: rec.questionLabel,
        partLabel: rec.part.label,
        count: rec.count,
        dates: Array.from(rec.dates).sort(),
      }))
      .sort((a, b) => b.count - a.count)

    return {
      kind: 'library_item',
      spec,
      title: `${item.name} > ${library?.name || 'Library'}`,
      subtitle: 'Parts using this item',
      libraryId: item.libraryId,
      libraryName: library?.name || 'Library',
      itemId: item.id,
      itemName: item.name,
      chapterDates: dates,
      parts: partsList,
      dates: Array.from(allDates).sort(),
      totalUses,
    }
  }

  // Custom line / scatter charts (Explore / Insights saved specs)
  if ((spec.chartType === 'line' || spec.chartType === 'scatter') && spec.outcomeKey) {
    const useAllScope = spec.range === 'all' || spec.range === 'custom'
    const baseDays = useAllScope && dataset.allUserDays ? dataset.allUserDays : dataset.days
    const baseAns = useAllScope && dataset.allUserAnswers ? dataset.allUserAnswers : dataset.answers

    const scopeStart =
      spec.range === 'custom' && spec.startDate
        ? spec.startDate
        : spec.range === 'all'
          ? '2000-01-01'
          : dataset.chapterStartDate
    const scopeEnd =
      spec.range === 'custom' && spec.endDate
        ? spec.endDate
        : spec.range === 'all'
          ? '2099-12-31'
          : dataset.chapterEndDate

    const scopedDays = baseDays
      .filter((d) => !d.deletedAt && d.date >= scopeStart && d.date <= scopeEnd)
      .sort((a, b) => a.date.localeCompare(b.date))
    const scopedAns = baseAns.filter(
      (a) => !a.deletedAt && a.date >= scopeStart && a.date <= scopeEnd
    )
    const table = buildDailyMetricsTable(scopedDays, scopedAns, dataset.questions, dataset.parts)
    const scopedDates = table.dates
    const dayByDate = new Map(scopedDays.map((d) => [d.date, d]))

    const resolveSeries = (
      key: string
    ): { label: string; unit?: string; isBinary: boolean; values: Array<number | null> } | null => {
      if (key === 'derived.dayRating') {
        return {
          label: 'Day rating (/10)',
          isBinary: false,
          values: scopedDates.map((d) => dayRatingToEngineScore(dayByDate.get(d)?.dayRating)),
        }
      }
      if (key.startsWith('item:')) {
        const itemId = key.slice(5)
        const itName = itemMap.get(itemId)?.name || 'Item'
        const usedDates = new Set<string>()
        for (const l of dataset.answerLinks) {
          if (!l.deletedAt && l.itemId === itemId && l.date >= scopeStart && l.date <= scopeEnd) {
            usedDates.add(l.date)
          }
        }
        for (const a of scopedAns) {
          if (Array.isArray(a.value) && a.value.includes(itemId)) usedDates.add(a.date)
        }
        return {
          label: itName,
          isBinary: true,
          values: scopedDates.map((d) => (usedDates.has(d) ? 1 : 0)),
        }
      }
      if (key.startsWith('session.')) {
        const [, partId, metric] = key.split('.')
        const part = pMap.get(partId)
        if (!part) return null
        const qLabel = qMap.get(part.questionId)?.label || 'Session'
        const derived = deriveSessions({
          answers: scopedAns,
          answerLinks: dataset.answerLinks,
          questions: dataset.questions,
          parts: dataset.parts,
          dayBoundaryMinutes: boundaryMinutes,
        }).filter((s) => s.partId === partId)
        const byDate = new Map<string, SessionRecord[]>()
        for (const s of derived) {
          const arr = byDate.get(s.date) || []
          arr.push(s)
          byDate.set(s.date, arr)
        }
        const values = scopedDates.map((d) => {
          const dayS = byDate.get(d)
          if (!dayS || dayS.length === 0) return null
          if (metric === 'firstStart') return Math.min(...dayS.map((s) => s.startMinutes))
          if (metric === 'lastEnd') return Math.max(...dayS.map((s) => s.endMinutes))
          if (metric === 'count') return dayS.length
          if (metric === 'longest') return Math.max(...dayS.map((s) => s.durationMinutes))
          if (metric === 'total') return dayS.reduce((acc, s) => acc + s.durationMinutes, 0)
          return null
        })
        const suffixMap: Record<string, string> = {
          firstStart: 'first start (min)',
          lastEnd: 'last end (min)',
          count: 'sessions/day',
          longest: 'longest session (min)',
          total: 'total time (min)',
        }
        return {
          label: `${qLabel}: ${part.label} ${suffixMap[metric] || metric}`,
          unit: metric === 'count' ? '' : 'min',
          isBinary: false,
          values,
        }
      }
      const def = table.metrics.find((m) => m.key === key)
      if (!def) return null
      const pts = table.byMetricKey[key] || []
      return {
        label: `${def.questionLabel} > ${def.label}`,
        unit: def.unit,
        isBinary: def.partKind === 'yesno' || def.metric === 'done' || def.metric === 'written',
        values: pts.map((p) => (p.isMissing ? null : p.value)),
      }
    }

    const outResolved = resolveSeries(spec.outcomeKey)
    if (!outResolved) return null
    const facResolved = spec.factorKey ? resolveSeries(spec.factorKey) : null
    const lag = Math.max(0, Math.min(3, spec.lag ?? 0))
    const rangeTag =
      spec.range === 'all' ? 'All data' : spec.range === 'custom' ? `${scopeStart} to ${scopeEnd}` : 'Current chapter'

    if (spec.chartType === 'line' || !facResolved) {
      const stats = calculateScaleNumberStats(
        scopedDates.map((d, idx) => ({ date: d, value: outResolved.values[idx] ?? null }))
      )
      const pts = stats.points
        .filter((p) => !p.isMissing)
        .map((p, idx) => ({ date: p.date, x: idx, y: p.value, label: p.date }))

      let correlation:
        | { n: number; r: number; slope: number; intercept: number; label: string }
        | undefined
      if (pts.length >= 2) {
        const n = pts.length
        const mx = pts.reduce((a, b) => a + b.x, 0) / n
        const my = pts.reduce((a, b) => a + b.y, 0) / n
        let num = 0
        let denX = 0
        let denY = 0
        for (const p of pts) {
          const dx = p.x - mx
          const dy = p.y - my
          num += dx * dy
          denX += dx * dx
          denY += dy * dy
        }
        const slope = denX > 0 ? num / denX : 0
        const intercept = my - slope * mx
        const r = denX > 0 && denY > 0 ? num / Math.sqrt(denX * denY) : 0
        correlation = {
          n,
          r: Math.round(r * 100) / 100,
          slope,
          intercept,
          label: `n = ${n} · trend r = ${r >= 0 ? '+' : ''}${r.toFixed(2)}`,
        }
      }

      return {
        kind: 'custom_xy',
        spec,
        title: outResolved.label,
        subtitle: `${rangeTag} · Line`,
        mode: 'line',
        outcomeLabel: outResolved.label,
        outcomeUnit: outResolved.unit,
        lag,
        points: pts,
        correlation,
      }
    }

    const points: Array<{ date: string; x: number; y: number; label: string }> = []
    for (let i = lag; i < scopedDates.length; i++) {
      const yVal = outResolved.values[i]
      const xVal = facResolved.values[i - lag]
      if (yVal === null || xVal === null) continue
      points.push({ date: scopedDates[i], x: xVal, y: yVal, label: scopedDates[i] })
    }

    let binaryComparison:
      | { yesMean: number; yesN: number; noMean: number; noN: number }
      | undefined
    let correlation:
      | { n: number; r: number; slope: number; intercept: number; label: string }
      | undefined

    if (facResolved.isBinary && points.length > 0) {
      const y1 = points.filter((p) => p.x > 0).map((p) => p.y)
      const y0 = points.filter((p) => p.x <= 0).map((p) => p.y)
      if (y1.length > 0 && y0.length > 0) {
        const m1 = y1.reduce((a, b) => a + b, 0) / y1.length
        const m0 = y0.reduce((a, b) => a + b, 0) / y0.length
        binaryComparison = {
          yesMean: Math.round(m1 * 100) / 100,
          yesN: y1.length,
          noMean: Math.round(m0 * 100) / 100,
          noN: y0.length,
        }
      }
    }

    if (points.length >= 2) {
      const n = points.length
      const mx = points.reduce((a, b) => a + b.x, 0) / n
      const my = points.reduce((a, b) => a + b.y, 0) / n
      let num = 0
      let denX = 0
      let denY = 0
      for (const p of points) {
        const dx = p.x - mx
        const dy = p.y - my
        num += dx * dy
        denX += dx * dx
        denY += dy * dy
      }
      const slope = denX > 0 ? num / denX : 0
      const intercept = my - slope * mx
      const r = denX > 0 && denY > 0 ? num / Math.sqrt(denX * denY) : 0
      correlation = {
        n,
        r: Math.round(r * 100) / 100,
        slope,
        intercept,
        label: binaryComparison
          ? `n = ${n} · Yes (${binaryComparison.yesN}): ${binaryComparison.yesMean} vs No (${binaryComparison.noN}): ${binaryComparison.noMean}`
          : `n = ${n} · r = ${r >= 0 ? '+' : ''}${r.toFixed(2)}`,
      }
    }

    return {
      kind: 'custom_xy',
      spec,
      title: `${facResolved.label} → ${outResolved.label}`,
      subtitle: `${rangeTag} · Scatter${lag > 0 ? ` (lag ${lag}d)` : ''}`,
      mode: 'scatter',
      outcomeLabel: outResolved.label,
      outcomeUnit: outResolved.unit,
      factorLabel: facResolved.label,
      factorIsBinary: facResolved.isBinary,
      lag,
      points,
      correlation,
      binaryComparison,
    }
  }

  return null
}

/**
 * Returns true if a compiled chart model has zero recorded observations in its window.
 */
export function isChartModelEmpty(model: CompiledChartModel): boolean {
  switch (model.kind) {
    case 'yesno_heatmap':
      return model.answeredCount === 0
    case 'scale_number_series':
      return model.points.every((p) => p.value === null || p.isMissing || p.isUnreachable)
    case 'text_heatmap':
      return model.filledDays === 0
    case 'library_part':
      return model.totalUsages === 0 || model.items.length === 0
    case 'library_item':
      return model.totalUses === 0 || model.parts.length === 0
    case 'polar_clock':
    case 'day_lines':
      return model.totalSessions === 0
    case 'timerange_part':
      return model.sessionCount === 0
    case 'custom_xy':
      return model.points.length === 0
  }
}

/**
 * Generates and compiles all premade chapter charts for the current chapter.
 */
export function buildChapterDashboardModels(
  dataset: ChartDatasetInput,
  options?: { timeUseMode?: 'polar_clock' | 'day_lines' }
): CompiledChartModel[] {
  const { dates, answers, links } = resolveChapterScope(dataset)
  const qMap = new Map(dataset.questions.map((q) => [q.id, q]))
  const sessions = resolveSessions(dataset, answers, links)
  const enriched: ChartDatasetInput = { ...dataset, sessions }

  const models: CompiledChartModel[] = []

  // 1. Time-use overview card (if >= 1 active timerange part exists in chapter)
  const hasTimeRange = dataset.parts.some(
    (p) => p.kind === 'timerange' && !p.deletedAt && isPartActiveInRange(p, qMap.get(p.questionId), dates)
  )
  if (hasTimeRange) {
    const overviewMode = options?.timeUseMode ?? 'polar_clock'
    const overviewModel = compileChartSpec({ chartType: overviewMode }, enriched)
    if (overviewModel) models.push(overviewModel)
  }

  // 2. Per-part cards in form order (sections -> questions -> parts)
  const sectionOrder = new Map(dataset.sections.map((s) => [s.id, s.order]))
  const orderedParts = [...dataset.parts]
    .filter((p) => !p.deletedAt && isPartActiveInRange(p, qMap.get(p.questionId), dates))
    .sort((a, b) => {
      const qa = qMap.get(a.questionId)
      const qb = qMap.get(b.questionId)
      const sa = qa ? (sectionOrder.get(qa.sectionId) ?? 999) : 999
      const sb = qb ? (sectionOrder.get(qb.sectionId) ?? 999) : 999
      if (sa !== sb) return sa - sb
      if ((qa?.order ?? 999) !== (qb?.order ?? 999)) return (qa?.order ?? 999) - (qb?.order ?? 999)
      return a.order - b.order
    })

  for (const part of orderedParts) {
    let chartType: SavedChartSpec['chartType']
    if (part.kind === 'yesno') chartType = 'yesno'
    else if (part.kind === 'scale' || part.kind === 'number') chartType = 'scale_number'
    else if (part.kind === 'timerange') chartType = 'timerange'
    else if (part.kind === 'text') chartType = 'text'
    else chartType = 'library_part'

    const model = compileChartSpec(
      { chartType, questionId: part.questionId, partId: part.id },
      enriched
    )
    if (model) models.push(model)
  }

  // 3. Library by item cards (items used during this chapter, ranked by usage count)
  const usedItemIds = new Map<string, number>()
  for (const link of links) {
    if (!link.itemId) continue
    usedItemIds.set(link.itemId, (usedItemIds.get(link.itemId) ?? 0) + 1)
  }
  const itemMap = new Map(dataset.items.map((i) => [i.id, i]))
  const rankedUsedItems = Array.from(usedItemIds.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([id]) => itemMap.get(id))
    .filter((it): it is Item => Boolean(it && !it.deletedAt && !it.mergedInto))

  for (const item of rankedUsedItems) {
    const model = compileChartSpec(
      { chartType: 'library_item', libraryId: item.libraryId, itemId: item.id },
      enriched
    )
    if (model) models.push(model)
  }

  return models
}
