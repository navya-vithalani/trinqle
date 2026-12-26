import { db as defaultDb, type TrinqleDB } from '../data/db'
import {
  ChapterRepository,
  FactsRepository,
  LibraryRepository,
  SavedChartRepository,
  StudioRepository,
} from '../data/repositories'
import type {
  Chapter,
  FactRow,
  FactTimeInterval,
  Item,
  Library,
  NumberQubitConfig,
  Qubit,
  QubitTracking,
  SavedChart,
  Trinket,
  YesNoQubitConfig,
} from '../data/types'
import { formatChoiceOptionLabel, getChoiceMeta } from './choiceGroup'
import { resolveCanonicalItemId } from './effectiveDating'
import { mannWhitneyU, mean, spearmanCorrelation } from './engine/stats'
import { addDays, listDaysBetween } from './logicalDay'
import { formatDateForUser, loadAppSettings } from './settings'
import {
  evaluateWindowTarget,
  formatClockByPreference,
  formatDuration,
  formatMinutesToHHMM,
  parseHHMMToMinutes,
} from './timeValue'

export type DashboardCategory =
  | 'overview'
  | 'time'
  | 'ratings'
  | 'numbers'
  | 'habits'
  | 'libraries'

export interface DashboardSeriesPoint {
  date: string
  label: string
  value: number | null
}

export interface DashboardSeriesVisual {
  kind: 'series'
  points: DashboardSeriesPoint[]
  minVal: number
  maxVal: number
  unit?: string
  isTimeOfDay?: boolean
  dayStartsAtMinutes?: number
  timeFormat?: '12h' | '24h'
  targetLine?: number
  supportsDisplayToggle: boolean
  stats: {
    min: number | null
    max: number | null
    mean: number | null
    sum: number | null
    count: number
  }
  weeklyBars: Array<{ weekLabel: string; avg: number; count: number }>
}

export interface DashboardYesNoVisual {
  kind: 'yesno'
  dots: Array<{ date: string; label: string; state: 'yes' | 'no' | 'empty' }>
  weeklyBars: Array<{ weekLabel: string; hit: number; total: number; pct: number }>
  yesCount: number
  evaluatedCount: number
  currentStreak?: number
  longestStreak?: number
}

export interface DashboardChoiceOptionSummary {
  qubitId: string
  title: string
  dots: Array<{ date: string; label: string; state: 'yes' | 'no' | 'empty' }>
  yesCount: number
  evaluatedCount: number
}

export interface DashboardChoiceGroupVisual {
  kind: 'choice_group'
  groupId: string
  groupTitle: string
  options: DashboardChoiceOptionSummary[]
}

export interface DashboardTextStripVisual {
  kind: 'text_strip'
  dots: Array<{ date: string; label: string; written: boolean }>
  writtenCount: number
  totalDays: number
}

export interface TimeBlockSeries {
  qubitId: string
  label: string
  colorIndex: number
  meanStartOffsetMin: number | null
  meanEndOffsetMin: number | null
  meanIntervalsCount: number
}

export interface TimeDayRow {
  date: string
  dayNumber: number
  segments: Array<{
    qubitId: string
    colorIndex: number
    startOffsetMin: number
    endOffsetMin: number
  }>
  points: Array<{
    qubitId: string
    colorIndex: number
    offsetMin: number
  }>
}

export interface DashboardTimeOverviewVisual {
  kind: 'time_overview'
  boundaryMinutes: number
  timeFormat: '12h' | '24h'
  blocks: TimeBlockSeries[]
  days: TimeDayRow[]
  totalLoggedDays: number
}

export interface DashboardLibraryBarsVisual {
  kind: 'library_bars'
  bars: Array<{ itemId: string; name: string; count: number }>
  maxCount: number
}

export interface DashboardExploreVisual {
  kind: 'explore_series'
  chartType: 'line' | 'scatter'
  outcomeLabel: string
  outcomeUnit?: string
  factorLabel?: string
  factorUnit?: string
  lag: number
  timeFormat: '12h' | '24h'
  dayStartsAtMinutes: number
  linePoints: Array<{
    date: string
    label: string
    y: number | null
    x: number | null
  }>
  scatterPoints: Array<{
    date: string
    x: number
    y: number
  }>
  statSummary: string
}

export type DashboardChartVisual =
  | DashboardSeriesVisual
  | DashboardYesNoVisual
  | DashboardChoiceGroupVisual
  | DashboardTextStripVisual
  | DashboardTimeOverviewVisual
  | DashboardLibraryBarsVisual
  | DashboardExploreVisual

export interface DashboardChartCard {
  chartKey: string
  viewFocus: 'questions' | 'libraries'
  categories: DashboardCategory[]
  title: string
  subtitle: string
  summaryText: string
  displayMode: 'line' | 'bar'
  timeUseMode?: 'polar_clock' | 'day_lines'
  trackingBadge?: string
  trinketId?: string
  qubitId?: string
  libraryId?: string
  starred: boolean
  onHome: boolean
  homeOrder?: number
  savedId?: string
  visual: DashboardChartVisual
}

export interface DashboardSnapshot {
  chapter: Chapter | null
  isPracticeMode: boolean
  cards: DashboardChartCard[]
  pinnedHomeCharts: DashboardChartCard[]
  itemsById: Map<string, Item>
  dayStartsAtMinutes: number
  timeFormat: '12h' | '24h'
  trackingExtras: { streaks: boolean; targets: boolean }
}

export const MAX_HOME_PINNED_CHARTS = 5

function shortDate(dateStr: string): string {
  return formatDateForUser(dateStr, { includeYear: false })
}

function round1(n: number): number {
  return Math.round(n * 10) / 10
}

/**
 * Normalizes legacy Phase-5 placeholder chart keys (`basic:*`) cleanly into v3 keys.
 */
export function normalizeDashboardChartKey(rawKey: unknown): string {
  if (typeof rawKey !== 'string') return ''
  if (rawKey === 'basic:day_rating') return 'v3:day_rating'
  if (rawKey.startsWith('basic:')) return `v3:${rawKey.slice('basic:'.length)}`
  return rawKey
}

function extractSavedChartKey(row: SavedChart): string {
  const spec = row.spec as Record<string, unknown>
  if (row.kind === 'custom') return `v3:custom:${row.id}`
  return normalizeDashboardChartKey(spec.chartKey)
}

function buildWeeklySeriesBars(
  points: DashboardSeriesPoint[]
): Array<{ weekLabel: string; avg: number; count: number }> {
  const out: Array<{ weekLabel: string; avg: number; count: number }> = []
  for (let i = 0; i < points.length; i += 7) {
    const chunk = points.slice(i, i + 7)
    const vals = chunk
      .map((p) => p.value)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
    if (vals.length === 0) {
      out.push({ weekLabel: `W${Math.floor(i / 7) + 1}`, avg: 0, count: 0 })
    } else {
      out.push({
        weekLabel: `W${Math.floor(i / 7) + 1}`,
        avg: round1(mean(vals)),
        count: vals.length,
      })
    }
  }
  return out
}

function buildSeriesStats(values: Array<number | null>) {
  const nums = values.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  if (nums.length === 0) {
    return { min: null, max: null, mean: null, sum: null, count: 0 }
  }
  return {
    min: round1(Math.min(...nums)),
    max: round1(Math.max(...nums)),
    mean: round1(mean(nums)),
    sum: round1(nums.reduce((a, b) => a + b, 0)),
    count: nums.length,
  }
}

function computeStreaksFromDots(dots: Array<{ state: 'yes' | 'no' | 'empty' }>): {
  current: number
  longest: number
} {
  let longest = 0
  let cur = 0
  for (let i = 0; i < dots.length; i++) {
    const d = dots[i]
    if (d.state === 'yes') {
      cur++
      if (cur > longest) longest = cur
    } else if (d.state === 'no' || i < dots.length - 1) {
      cur = 0
    }
  }
  return { current: cur, longest }
}

function evaluateQubitTracking(
  q: Qubit,
  chapterDates: string[],
  factByDate: Map<string, FactRow>,
  dayStartsAtMinutes = 180
): { hitCount: number; evalCount: number; badge?: string; targetLine?: number } {
  const cfg = q.config as { tracking?: QubitTracking }
  const t = cfg.tracking
  if (!t) return { hitCount: 0, evalCount: 0 }

  let hitCount = 0
  let evalCount = 0
  let targetLine: number | undefined

  if (t.mode === 'compare') targetLine = t.value
  if (t.mode === 'duration') targetLine = t.minutes

  for (const d of chapterDates) {
    const row = factByDate.get(d)
    if (t.mode === 'window') {
      const startOff = row?.metrics[`qubit:${q.id}:startOffsetMin`]
      if (typeof startOff !== 'number' || !Number.isFinite(startOff)) continue
      const endOff = row?.metrics[`qubit:${q.id}:endOffsetMin`]
      const matched = evaluateWindowTarget({
        startOffsetMin: startOff,
        endOffsetMin: typeof endOff === 'number' && Number.isFinite(endOff) ? endOff : null,
        windowStart: t.start,
        windowEnd: t.end,
        toleranceMin: t.toleranceMin,
        dayStartsAtMinutes,
      })
      if (matched === null) continue
      evalCount++
      if (matched) hitCount++
      continue
    }

    const val = row?.metrics[`qubit:${q.id}`]
    if (val === null || val === undefined) continue
    evalCount++
    if (t.mode === 'yesno' && typeof val === 'boolean') {
      if ((t.want === 'yes' && val) || (t.want === 'no' && !val)) hitCount++
    } else if (t.mode === 'compare' && typeof val === 'number') {
      if (
        (t.op === 'gte' && val >= t.value) ||
        (t.op === 'lte' && val <= t.value) ||
        (t.op === 'eq' && Math.abs(val - t.value) <= 1e-6)
      ) {
        hitCount++
      }
    } else if (t.mode === 'duration' && typeof val === 'number') {
      if (
        (t.op === 'gte' && val >= t.minutes) ||
        (t.op === 'lte' && val <= t.minutes) ||
        (t.op === 'eq' && Math.abs(val - t.minutes) <= 1e-6)
      ) {
        hitCount++
      }
    }
  }

  return {
    hitCount,
    evalCount,
    badge: evalCount > 0 ? `Target met ${hitCount}/${evalCount}` : undefined,
    targetLine,
  }
}

export async function loadDashboardSnapshot(
  todayLogicalDate: string,
  db: TrinqleDB = defaultDb
): Promise<DashboardSnapshot> {
  const factsRepo = new FactsRepository(db)
  await factsRepo.ensureFactsUpToDate()

  const [openChapter, settings, trinkets, qubits, libraries, allItems, savedCharts] =
    await Promise.all([
      new ChapterRepository(db).getOpenChapter(),
      loadAppSettings(db),
      new StudioRepository(db).getTrinkets(undefined, { includeRetired: true }),
      new StudioRepository(db).getQubits(undefined, { includeRetired: true }),
      new LibraryRepository(db).getAllLibraries(),
      new LibraryRepository(db).getAllItems(),
      new SavedChartRepository(db).getAll(),
    ])

  const isPracticeMode = !openChapter
  const dayStartsAtMinutes = parseHHMMToMinutes(settings.dayStartsAt) ?? 180
  const timeFormat = settings.timeFormat
  const trackingExtras = settings.modules.trackingExtras

  const itemsById = new Map(allItems.filter((i) => !i.deletedAt).map((i) => [i.id, i]))
  const libsById = new Map(libraries.filter((l) => !l.deletedAt).map((l) => [l.id, l]))
  const trinketById = new Map(trinkets.filter((t) => !t.deletedAt).map((t) => [t.id, t]))

  const rawFacts = isPracticeMode
    ? (await factsRepo.getAllFacts({ includePractice: true, includeLegacy: false })).filter(
        (f) => Boolean(f.practice)
      )
    : await factsRepo.getFactsInDateRange(
        openChapter.startDate,
        openChapter.endDate || openChapter.plannedEndDate,
        { includePractice: false, includeLegacy: false }
      )

  const chapterFacts = [...rawFacts].sort((a, b) => a.date.localeCompare(b.date))
  const factByDate = new Map(chapterFacts.map((f) => [f.date, f]))

  const minPracticeStart = addDays(todayLogicalDate, -59)
  const rawPracticeStart = chapterFacts[0]?.date ?? todayLogicalDate
  const rangeStart = isPracticeMode
    ? rawPracticeStart < minPracticeStart
      ? minPracticeStart
      : rawPracticeStart
    : openChapter.startDate
  const rangeEnd = isPracticeMode
    ? todayLogicalDate
    : todayLogicalDate < openChapter.startDate
      ? openChapter.startDate
      : todayLogicalDate > openChapter.plannedEndDate
        ? openChapter.plannedEndDate
        : todayLogicalDate

  const chapterDates = listDaysBetween(rangeStart, rangeEnd)
  if (chapterDates.length === 0) chapterDates.push(todayLogicalDate)

  // Map existing SavedChart rows cleanly (preserving backwards compatibility with `basic:*`)
  const savedByKey = new Map<string, SavedChart>()
  for (const row of savedCharts) {
    if (row.kind === 'custom') continue
    const normKey = extractSavedChartKey(row)
    if (normKey) {
      const prev = savedByKey.get(normKey)
      if (!prev || row.updatedAt > prev.updatedAt) {
        savedByKey.set(normKey, row)
      }
    }
  }

  const attachSaved = (
    chartKey: string,
    defaultMode: 'line' | 'bar',
    base: Omit<
      DashboardChartCard,
      'chartKey' | 'starred' | 'onHome' | 'homeOrder' | 'savedId' | 'displayMode' | 'timeUseMode'
    >
  ): DashboardChartCard => {
    const saved = savedByKey.get(chartKey)
    const spec = (saved?.spec ?? {}) as Record<string, unknown>
    const persistedMode = spec.displayMode === 'line' || spec.displayMode === 'bar'
      ? spec.displayMode
      : defaultMode
    const persistedTimeUse = spec.timeUseMode === 'polar_clock' || spec.timeUseMode === 'day_lines'
      ? spec.timeUseMode
      : 'polar_clock'
    return {
      ...base,
      chartKey,
      displayMode: persistedMode,
      ...(base.visual.kind === 'time_overview' ? { timeUseMode: persistedTimeUse } : {}),
      starred: Boolean(saved?.starred),
      onHome: Boolean(saved?.onHome),
      homeOrder: saved?.homeOrder,
      savedId: saved?.id,
    }
  }

  const cards: DashboardChartCard[] = []

  // 1. Day Rating Card
  const ratingPts: DashboardSeriesPoint[] = chapterDates.map((d) => ({
    date: d,
    label: shortDate(d),
    value: typeof factByDate.get(d)?.metrics.dayRating === 'number'
      ? (factByDate.get(d)!.metrics.dayRating as number)
      : null,
  }))
  if (ratingPts.some((p) => p.value !== null)) {
    const stats = buildSeriesStats(ratingPts.map((p) => p.value))
    cards.push(
      attachSaved('v3:day_rating', 'line', {
        viewFocus: 'questions',
        categories: ['overview', 'ratings'],
        title: 'Day Rating',
        subtitle: `${stats.count} rated ${stats.count === 1 ? 'day' : 'days'}`,
        summaryText: stats.mean !== null ? `Avg ${stats.mean.toFixed(1)} / 10` : 'No ratings yet',
        visual: {
          kind: 'series',
          points: ratingPts,
          minVal: 0,
          maxVal: 10,
          unit: '/10',
          supportsDisplayToggle: true,
          stats,
          weeklyBars: buildWeeklySeriesBars(ratingPts),
        },
      })
    )
  }

  // 2. Chapter Time Overview (Polar Clock / Day Lines fed from mergedTimeIntervals & timePoints)
  const timeQubits = qubits
    .filter((q) => !q.deletedAt && q.kind === 'time')
    .sort((a, b) => a.order - b.order)

  const timeBlocks: TimeBlockSeries[] = []
  const timeColorByQubitId = new Map<string, number>()

  timeQubits.forEach((tq) => {
    const allSegs: FactTimeInterval[] = []
    for (const f of chapterFacts) {
      const segs = f.mergedTimeIntervals?.[tq.id]
      if (segs && segs.length > 0) allSegs.push(...segs)
    }
    const ptsCount = chapterFacts.filter((f) => (f.timePoints?.[tq.id]?.length ?? 0) > 0).length
    if (allSegs.length === 0 && ptsCount === 0) return

    const colorIdx = timeBlocks.length
    timeColorByQubitId.set(tq.id, colorIdx)
    const tr = trinketById.get(tq.trinketId)
    timeBlocks.push({
      qubitId: tq.id,
      label: tr ? `${tr.title}: ${tq.title}` : tq.title,
      colorIndex: colorIdx,
      meanStartOffsetMin: allSegs.length > 0 ? Math.round(mean(allSegs.map((s) => s.startOffsetMin))) : null,
      meanEndOffsetMin: allSegs.length > 0 ? Math.round(mean(allSegs.map((s) => s.endOffsetMin))) : null,
      meanIntervalsCount: allSegs.length,
    })
  })

  if (timeBlocks.length > 0) {
    const dayRows: TimeDayRow[] = []
    chapterDates.forEach((d, idx) => {
      const fact = factByDate.get(d)
      if (!fact) return
      const segments: TimeDayRow['segments'] = []
      const points: TimeDayRow['points'] = []
      for (const tb of timeBlocks) {
        for (const seg of fact.mergedTimeIntervals?.[tb.qubitId] ?? []) {
          segments.push({
            qubitId: tb.qubitId,
            colorIndex: tb.colorIndex,
            startOffsetMin: seg.startOffsetMin,
            endOffsetMin: seg.endOffsetMin,
          })
        }
        for (const pt of fact.timePoints?.[tb.qubitId] ?? []) {
          points.push({
            qubitId: tb.qubitId,
            colorIndex: tb.colorIndex,
            offsetMin: pt,
          })
        }
      }
      if (segments.length > 0 || points.length > 0) {
        dayRows.push({ date: d, dayNumber: idx + 1, segments, points })
      }
    })

    if (dayRows.length > 0) {
      cards.push(
        attachSaved('v3:time_overview', 'bar', {
          viewFocus: 'questions',
          categories: ['overview', 'time'],
          title: '24h Time Rhythm',
          subtitle: `${dayRows.length} active ${dayRows.length === 1 ? 'day' : 'days'}`,
          summaryText: `${timeBlocks.length} time ${timeBlocks.length === 1 ? 'activity' : 'activities'}`,
          visual: {
            kind: 'time_overview',
            boundaryMinutes: dayStartsAtMinutes,
            timeFormat,
            blocks: timeBlocks,
            days: dayRows,
            totalLoggedDays: dayRows.length,
          },
        })
      )
    }
  }

  // 3. Choice Groups (grouped under group title!) + Non-choice Qubit Cards
  const activeChoiceGroups = new Map<
    string,
    { groupTitle: string; trinketId: string; options: Qubit[] }
  >()
  const regularQubits: Qubit[] = []

  for (const q of [...qubits].sort((a, b) => a.order - b.order)) {
    if (q.deletedAt) continue
    const tr = trinketById.get(q.trinketId)
    if (!tr) continue
    const choice = getChoiceMeta(q)
    if (choice) {
      const grp = activeChoiceGroups.get(choice.groupId) ?? {
        groupTitle: choice.groupTitle,
        trinketId: tr.id,
        options: [],
      }
      grp.options.push(q)
      activeChoiceGroups.set(choice.groupId, grp)
    } else {
      regularQubits.push(q)
    }
  }

  for (const [groupId, grp] of activeChoiceGroups.entries()) {
    const tr = trinketById.get(grp.trinketId)
    const optionSummaries: DashboardChoiceOptionSummary[] = grp.options.map((opt) => {
      let yesCount = 0
      let evaluatedCount = 0
      const dots = chapterDates.map((d) => {
        const val = factByDate.get(d)?.metrics[`qubit:${opt.id}`]
        if (val === true) {
          yesCount++
          evaluatedCount++
          return { date: d, label: shortDate(d), state: 'yes' as const }
        }
        if (val === false) {
          evaluatedCount++
          return { date: d, label: shortDate(d), state: 'no' as const }
        }
        return { date: d, label: shortDate(d), state: 'empty' as const }
      })
      return {
        qubitId: opt.id,
        title: opt.title,
        dots,
        yesCount,
        evaluatedCount,
      }
    })

    if (!optionSummaries.some((o) => o.evaluatedCount > 0)) continue

    const totalHits = optionSummaries.reduce((a, o) => a + o.yesCount, 0)
    cards.push(
      attachSaved(`v3:choice:${groupId}`, 'bar', {
        viewFocus: 'questions',
        categories: ['overview', 'habits'],
        title: grp.groupTitle,
        subtitle: `${tr?.title ?? 'Choice'} · ${optionSummaries.length} options`,
        summaryText: `${totalHits} selections in chapter`,
        trinketId: grp.trinketId,
        visual: {
          kind: 'choice_group',
          groupId,
          groupTitle: grp.groupTitle,
          options: optionSummaries,
        },
      })
    )
  }

  for (const q of regularQubits) {
    const tr = trinketById.get(q.trinketId)
    if (!tr) continue
    const key = `v3:qubit:${q.id}`
    const mKey = `qubit:${q.id}`

    if (q.kind === 'yesno') {
      let yesCount = 0
      let evaluatedCount = 0
      const dots = chapterDates.map((d) => {
        const val = factByDate.get(d)?.metrics[mKey]
        if (val === true) {
          yesCount++
          evaluatedCount++
          return { date: d, label: shortDate(d), state: 'yes' as const }
        }
        if (val === false) {
          evaluatedCount++
          return { date: d, label: shortDate(d), state: 'no' as const }
        }
        return { date: d, label: shortDate(d), state: 'empty' as const }
      })
      if (evaluatedCount === 0) continue

      const weeklyBars: DashboardYesNoVisual['weeklyBars'] = []
      for (let i = 0; i < dots.length; i += 7) {
        const slice = dots.slice(i, i + 7)
        const evalSlice = slice.filter((d) => d.state !== 'empty')
        const hits = evalSlice.filter((d) => d.state === 'yes').length
        weeklyBars.push({
          weekLabel: `W${Math.floor(i / 7) + 1}`,
          hit: hits,
          total: evalSlice.length,
          pct: evalSlice.length > 0 ? Math.round((hits / evalSlice.length) * 100) : 0,
        })
      }

      const streaks = trackingExtras.streaks ? computeStreaksFromDots(dots) : undefined
      const trackInfo = trackingExtras.targets
        ? evaluateQubitTracking(q, chapterDates, factByDate)
        : undefined
      const pct = evaluatedCount > 0 ? Math.round((yesCount / evaluatedCount) * 100) : 0

      cards.push(
        attachSaved(key, 'bar', {
          viewFocus: 'questions',
          categories: ['overview', 'habits'],
          title: q.title,
          subtitle: `${tr.title} · ${evaluatedCount} ${evaluatedCount === 1 ? 'day' : 'days'}`,
          summaryText: `${yesCount}/${evaluatedCount} Yes (${pct}%)`,
          trackingBadge: trackInfo?.badge,
          trinketId: tr.id,
          qubitId: q.id,
          visual: {
            kind: 'yesno',
            dots,
            weeklyBars,
            yesCount,
            evaluatedCount,
            ...(streaks ? { currentStreak: streaks.current, longestStreak: streaks.longest } : {}),
          },
        })
      )
    } else if (q.kind === 'scale' || q.kind === 'number') {
      const unit = q.kind === 'number' ? (q.config as Partial<NumberQubitConfig>).unit : '/10'
      const points: DashboardSeriesPoint[] = chapterDates.map((d) => {
        const v = factByDate.get(d)?.metrics[mKey]
        return {
          date: d,
          label: shortDate(d),
          value: typeof v === 'number' && Number.isFinite(v) ? v : null,
        }
      })
      const stats = buildSeriesStats(points.map((p) => p.value))
      if (stats.count === 0) continue

      const trackInfo = trackingExtras.targets
        ? evaluateQubitTracking(q, chapterDates, factByDate)
        : undefined

      const minVal = q.kind === 'scale' ? 0 : Math.min(0, stats.min ?? 0)
      const maxVal = q.kind === 'scale' ? 10 : Math.max(1, stats.max ?? 1, trackInfo?.targetLine ?? 0)

      cards.push(
        attachSaved(key, q.kind === 'scale' ? 'line' : 'bar', {
          viewFocus: 'questions',
          categories: q.kind === 'scale' ? ['overview', 'ratings'] : ['overview', 'numbers'],
          title: q.title,
          subtitle: `${tr.title} · ${stats.count} ${stats.count === 1 ? 'day' : 'days'}`,
          summaryText:
            stats.mean !== null
              ? `Avg ${stats.mean.toFixed(1)}${unit ? ` ${unit}` : ''}`
              : 'No logs',
          trackingBadge: trackInfo?.badge,
          trinketId: tr.id,
          qubitId: q.id,
          visual: {
            kind: 'series',
            points,
            minVal,
            maxVal,
            unit,
            targetLine: trackInfo?.targetLine,
            supportsDisplayToggle: true,
            stats,
            weeklyBars: buildWeeklySeriesBars(points),
          },
        })
      )
    } else if (q.kind === 'time') {
      const durPoints: DashboardSeriesPoint[] = chapterDates.map((d) => {
        const v = factByDate.get(d)?.metrics[mKey]
        return {
          date: d,
          label: shortDate(d),
          value: typeof v === 'number' && Number.isFinite(v) ? v : null,
        }
      })
      const durStats = buildSeriesStats(durPoints.map((p) => p.value))
      if (durStats.count > 0) {
        const trackInfo = trackingExtras.targets
          ? evaluateQubitTracking(q, chapterDates, factByDate, dayStartsAtMinutes)
          : undefined
        cards.push(
          attachSaved(key, 'bar', {
            viewFocus: 'questions',
            categories: ['overview', 'time'],
            title: `${q.title} (duration)`,
            subtitle: `${tr.title} · ${durStats.count} ${durStats.count === 1 ? 'day' : 'days'}`,
            summaryText:
              durStats.mean !== null
                ? `Avg ${formatDuration(durStats.mean)}`
                : 'No logs',
            trackingBadge: trackInfo?.badge,
            trinketId: tr.id,
            qubitId: q.id,
            visual: {
              kind: 'series',
              points: durPoints,
              minVal: 0,
              maxVal: Math.max(60, durStats.max ?? 60, trackInfo?.targetLine ?? 0),
              unit: 'min',
              targetLine: trackInfo?.targetLine,
              supportsDisplayToggle: true,
              stats: durStats,
              weeklyBars: buildWeeklySeriesBars(durPoints),
            },
          })
        )
      }

      // Start time-of-day chart (especially helpful for point-only time qubits!)
      const startKey = `qubit:${q.id}:startOffsetMin`
      const startPts: DashboardSeriesPoint[] = chapterDates.map((d) => {
        const v = factByDate.get(d)?.metrics[startKey]
        return {
          date: d,
          label: shortDate(d),
          value: typeof v === 'number' && Number.isFinite(v) ? v : null,
        }
      })
      const startStats = buildSeriesStats(startPts.map((p) => p.value))
      if (startStats.count > 0) {
        const startTrackInfo =
          durStats.count === 0 && trackingExtras.targets
            ? evaluateQubitTracking(q, chapterDates, factByDate, dayStartsAtMinutes)
            : undefined
        const meanClock =
          startStats.mean !== null
            ? formatClockByPreference(
                formatMinutesToHHMM(dayStartsAtMinutes + startStats.mean),
                timeFormat
              )
            : ''
        const rawMinStart = startStats.min ?? 0
        const rawMaxStart = startStats.max ?? 1440
        const boundMin = rawMinStart < 0 ? Math.floor(rawMinStart / 60) * 60 : 0
        const boundMax = rawMaxStart > 1440 ? Math.ceil(rawMaxStart / 60) * 60 : 1440
        cards.push(
          attachSaved(`v3:qubit:${q.id}:start`, 'line', {
            viewFocus: 'questions',
            categories: ['overview', 'time'],
            title: `${q.title} (start time)`,
            subtitle: `${tr.title} · ${startStats.count} logs`,
            summaryText: meanClock ? `Avg ${meanClock}` : 'No logs',
            trackingBadge: startTrackInfo?.badge,
            trinketId: tr.id,
            qubitId: q.id,
            visual: {
              kind: 'series',
              points: startPts,
              minVal: boundMin,
              maxVal: boundMax,
              isTimeOfDay: true,
              dayStartsAtMinutes,
              timeFormat,
              supportsDisplayToggle: true,
              stats: startStats,
              weeklyBars: buildWeeklySeriesBars(startPts),
            },
          })
        )
      }
    } else if (q.kind === 'text') {
      let writtenCount = 0
      const dots = chapterDates.map((d) => {
        const written = factByDate.get(d)?.metrics[mKey] === true
        if (written) writtenCount++
        return { date: d, label: shortDate(d), written }
      })
      if (writtenCount === 0) continue
      cards.push(
        attachSaved(key, 'bar', {
          viewFocus: 'questions',
          categories: ['overview', 'habits'],
          title: `${q.title} (days written)`,
          subtitle: `${tr.title} · ${writtenCount} / ${dots.length} days`,
          summaryText: `Written on ${writtenCount} ${writtenCount === 1 ? 'day' : 'days'}`,
          trinketId: tr.id,
          qubitId: q.id,
          visual: {
            kind: 'text_strip',
            dots,
            writtenCount,
            totalDays: dots.length,
          },
        })
      )
    }
  }

  // 4. Repeating Trinkets: Entries/day & Trinket Rating
  for (const tr of trinketById.values()) {
    if (tr.repeats) {
      const cKey = `trinket:${tr.id}:count`
      const points: DashboardSeriesPoint[] = chapterDates.map((d) => {
        const v = factByDate.get(d)?.metrics[cKey]
        return {
          date: d,
          label: shortDate(d),
          value: typeof v === 'number' && Number.isFinite(v) ? v : null,
        }
      })
      const stats = buildSeriesStats(points.map((p) => p.value))
      if (stats.sum !== null && stats.sum > 0) {
        cards.push(
          attachSaved(`v3:trinket:${tr.id}:count`, 'bar', {
            viewFocus: 'questions',
            categories: ['overview', 'numbers'],
            title: `${tr.title} entries/day`,
            subtitle: `${stats.sum} total entries`,
            summaryText: stats.mean !== null ? `Avg ${stats.mean.toFixed(1)} / day` : '0 entries',
            trinketId: tr.id,
            visual: {
              kind: 'series',
              points,
              minVal: 0,
              maxVal: Math.max(1, stats.max ?? 1),
              unit: 'entries',
              supportsDisplayToggle: true,
              stats,
              weeklyBars: buildWeeklySeriesBars(points),
            },
          })
        )
      }
    }

    if (tr.rating?.mode === 'scale') {
      const rKey = `trinket:${tr.id}:rating`
      const points: DashboardSeriesPoint[] = chapterDates.map((d) => {
        const v = factByDate.get(d)?.metrics[rKey]
        return {
          date: d,
          label: shortDate(d),
          value: typeof v === 'number' && Number.isFinite(v) ? v : null,
        }
      })
      const stats = buildSeriesStats(points.map((p) => p.value))
      if (stats.count > 0) {
        cards.push(
          attachSaved(`v3:trinket:${tr.id}:rating`, 'line', {
            viewFocus: 'questions',
            categories: ['overview', 'ratings'],
            title: `${tr.title} rating`,
            subtitle: `${stats.count} rated ${stats.count === 1 ? 'day' : 'days'}`,
            summaryText: stats.mean !== null ? `Avg ${stats.mean.toFixed(1)} / 10` : 'No ratings',
            trinketId: tr.id,
            visual: {
              kind: 'series',
              points,
              minVal: 0,
              maxVal: 10,
              unit: '/10',
              supportsDisplayToggle: true,
              stats,
              weeklyBars: buildWeeklySeriesBars(points),
            },
          })
        )
      }
    }
  }

  // 5. Libraries view: Canonical item frequency grouped by Library (from B1 itemIds)
  const itemCountsByLib = new Map<string, Map<string, number>>()
  for (const f of chapterFacts) {
    const daySeen = new Set<string>()
    for (const rawId of f.itemIds) {
      const canonical = resolveCanonicalItemId(rawId, itemsById)
      if (daySeen.has(canonical)) continue
      daySeen.add(canonical)
      const item = itemsById.get(canonical)
      if (!item) continue
      const map = itemCountsByLib.get(item.libraryId) ?? new Map<string, number>()
      map.set(canonical, (map.get(canonical) ?? 0) + 1)
      itemCountsByLib.set(item.libraryId, map)
    }
  }

  for (const [libId, countsMap] of itemCountsByLib.entries()) {
    const lib: Library | undefined = libsById.get(libId)
    if (!lib || countsMap.size === 0) continue
    const bars = Array.from(countsMap.entries())
      .map(([itemId, count]) => ({
        itemId,
        name: itemsById.get(itemId)?.name || itemId,
        count,
      }))
      .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
      .slice(0, 12)
    const maxCount = Math.max(1, ...bars.map((b) => b.count))

    cards.push(
      attachSaved(`v3:library:${libId}`, 'bar', {
        viewFocus: 'libraries',
        categories: ['libraries'],
        title: lib.name,
        subtitle: `${bars.length} active ${bars.length === 1 ? 'item' : 'items'} in chapter`,
        summaryText: `Top: ${bars[0].name} (${bars[0].count} ${bars[0].count === 1 ? 'day' : 'days'})`,
        libraryId: libId,
        visual: {
          kind: 'library_bars',
          bars,
          maxCount,
        },
      })
    )
  }

  // 6. Also include pinned/starred Custom Explore charts saved in `savedCharts`
  const customRows = savedCharts.filter((c) => c.kind === 'custom' && !c.deletedAt)
  if (customRows.length > 0) {
    const allNonPracticeFacts = (
      await factsRepo.getAllFacts({ includePractice: isPracticeMode, includeLegacy: false })
    ).filter((f) => (isPracticeMode ? Boolean(f.practice) : !f.practice))
    const exploreMetrics = buildExploreMetricDescriptors({
      trinkets: Array.from(trinketById.values()),
      qubits,
      items: Array.from(itemsById.values()),
      facts: allNonPracticeFacts,
      dayStartsAtMinutes,
      timeFormat,
    })

    for (const row of customRows) {
      const spec = row.spec as Record<string, unknown>
      const compiled = compileExploreVisualFromFacts({
        facts: allNonPracticeFacts,
        chapterDates,
        metrics: exploreMetrics,
        outcomeKey: typeof spec.outcomeKey === 'string' ? spec.outcomeKey : 'dayRating',
        factorKey: typeof spec.factorKey === 'string' ? spec.factorKey : undefined,
        chartType: spec.chartType === 'scatter' ? 'scatter' : 'line',
        lag: typeof spec.lag === 'number' ? spec.lag : 0,
        range: spec.range === 'chapter' || spec.range === 'custom' ? spec.range : 'all',
        customFrom: typeof spec.startDate === 'string' ? spec.startDate : undefined,
        customTo: typeof spec.endDate === 'string' ? spec.endDate : undefined,
        dayStartsAtMinutes,
        timeFormat,
        itemsById,
      })

      cards.push({
        chartKey: `v3:custom:${row.id}`,
        viewFocus: 'questions',
        categories: ['overview'],
        title: row.title || compiled.outcomeLabel,
        subtitle: compiled.factorLabel
          ? `vs ${compiled.factorLabel}${compiled.lag > 0 ? ` (+${compiled.lag}d)` : ''}`
          : 'Explore chart',
        summaryText: compiled.statSummary || 'Custom Explore view',
        displayMode: 'line',
        starred: Boolean(row.starred),
        onHome: Boolean(row.onHome),
        homeOrder: row.homeOrder,
        savedId: row.id,
        visual: compiled,
      })
    }
  }

  const pinnedHomeCharts = cards
    .filter((c) => c.onHome)
    .sort((a, b) => (a.homeOrder ?? 999) - (b.homeOrder ?? 999))
    .slice(0, MAX_HOME_PINNED_CHARTS)

  return {
    chapter: openChapter ?? null,
    isPracticeMode,
    cards,
    pinnedHomeCharts,
    itemsById,
    dayStartsAtMinutes,
    timeFormat,
    trackingExtras,
  }
}

async function upsertSavedChartForDashboardCard(
  card: DashboardChartCard,
  patch: {
    starred?: boolean
    onHome?: boolean
    homeOrder?: number
    displayMode?: 'line' | 'bar'
    timeUseMode?: 'polar_clock' | 'day_lines'
  },
  db: TrinqleDB
): Promise<SavedChart> {
  const repo = new SavedChartRepository(db)
  let existing = card.savedId ? await db.savedCharts.get(card.savedId) : undefined
  if (!existing && card.chartKey) {
    const allSaved = await repo.getAll()
    existing = allSaved.find(
      (r) => r.kind === 'premade' && extractSavedChartKey(r) === card.chartKey
    )
  }
  const prevSpec = (existing?.spec ?? {}) as Record<string, unknown>
  const prevDisplayMode =
    prevSpec.displayMode === 'line' || prevSpec.displayMode === 'bar'
      ? prevSpec.displayMode
      : card.displayMode
  const prevTimeUseMode =
    prevSpec.timeUseMode === 'polar_clock' || prevSpec.timeUseMode === 'day_lines'
      ? prevSpec.timeUseMode
      : card.timeUseMode

  return repo.saveChart({
    id: existing?.id,
    kind: existing?.kind ?? 'premade',
    title: card.title,
    spec: {
      ...prevSpec,
      chartKey: card.chartKey,
      displayMode: patch.displayMode ?? prevDisplayMode,
      ...(prevTimeUseMode || patch.timeUseMode
        ? { timeUseMode: patch.timeUseMode ?? prevTimeUseMode }
        : {}),
    },
    starred: patch.starred ?? existing?.starred ?? card.starred,
    onHome: patch.onHome ?? existing?.onHome ?? card.onHome,
    homeOrder: 'homeOrder' in patch ? patch.homeOrder : existing?.homeOrder ?? card.homeOrder,
  })
}

export async function toggleDashboardChartStar(
  card: DashboardChartCard,
  db: TrinqleDB = defaultDb
): Promise<void> {
  await upsertSavedChartForDashboardCard(card, { starred: !card.starred }, db)
}

export async function setDashboardChartDisplayMode(
  card: DashboardChartCard,
  mode: 'line' | 'bar',
  db: TrinqleDB = defaultDb
): Promise<void> {
  await upsertSavedChartForDashboardCard(card, { displayMode: mode }, db)
}

export async function setDashboardTimeUseMode(
  card: DashboardChartCard,
  mode: 'polar_clock' | 'day_lines',
  db: TrinqleDB = defaultDb
): Promise<void> {
  await upsertSavedChartForDashboardCard(card, { timeUseMode: mode }, db)
}

export async function toggleDashboardChartHomePin(
  card: DashboardChartCard,
  db: TrinqleDB = defaultDb
): Promise<{ pinned: boolean; limitReached?: boolean }> {
  const repo = new SavedChartRepository(db)
  const currentHome = await repo.getHomeCharts()
  if (card.onHome) {
    await upsertSavedChartForDashboardCard(card, { onHome: false, homeOrder: undefined }, db)
    return { pinned: false }
  }
  if (currentHome.length >= MAX_HOME_PINNED_CHARTS) {
    return { pinned: false, limitReached: true }
  }
  const nextOrder =
    currentHome.reduce((m, c) => Math.max(m, c.homeOrder ?? 0), 0) + 1
  await upsertSavedChartForDashboardCard(card, { onHome: true, homeOrder: nextOrder }, db)
  return { pinned: true }
}

export async function replacePinnedHomeChart(
  oldSavedId: string,
  newCard: DashboardChartCard,
  db: TrinqleDB = defaultDb
): Promise<void> {
  const repo = new SavedChartRepository(db)
  const oldRow = await db.savedCharts.get(oldSavedId)
  const targetOrder = oldRow?.homeOrder ?? 1
  if (oldRow) {
    await repo.saveChart({
      id: oldRow.id,
      kind: oldRow.kind,
      title: oldRow.title,
      spec: oldRow.spec,
      starred: oldRow.starred,
      onHome: false,
      homeOrder: undefined,
    })
  }
  await upsertSavedChartForDashboardCard(newCard, { onHome: true, homeOrder: targetOrder }, db)
}

export async function unpinDashboardHomeChart(
  savedId: string,
  db: TrinqleDB = defaultDb
): Promise<void> {
  const repo = new SavedChartRepository(db)
  const row = await db.savedCharts.get(savedId)
  if (!row) return
  await repo.saveChart({
    id: row.id,
    kind: row.kind,
    title: row.title,
    spec: row.spec,
    starred: row.starred,
    onHome: false,
    homeOrder: undefined,
  })
}

export interface ExploreMetricDescriptor {
  key: string
  label: string
  kind: 'rating' | 'scale' | 'number' | 'duration' | 'timeOfDay' | 'yesno' | 'item'
  unit?: string
}

export function buildExploreMetricDescriptors(params: {
  trinkets: Trinket[]
  qubits: Qubit[]
  items: Item[]
  facts: FactRow[]
  dayStartsAtMinutes: number
  timeFormat: '12h' | '24h'
}): ExploreMetricDescriptor[] {
  const { trinkets, qubits, items, facts } = params
  const trinketsById = new Map(trinkets.map((t) => [t.id, t]))
  const itemsById = new Map(items.map((i) => [i.id, i]))
  const descriptors: ExploreMetricDescriptor[] = []

  if (facts.some((f) => typeof f.metrics.dayRating === 'number')) {
    descriptors.push({ key: 'dayRating', label: 'Day Rating (/10)', kind: 'rating', unit: '/10' })
  }

  for (const q of [...qubits].sort((a, b) => a.order - b.order)) {
    if (q.deletedAt) continue
    const tr = trinketsById.get(q.trinketId)
    if (!tr) continue
    const baseLabel =
      q.kind === 'yesno' && (q.config as Partial<YesNoQubitConfig>).choice
        ? formatChoiceOptionLabel(q)
        : `${tr.title}: ${q.title}`
    const mKey = `qubit:${q.id}`
    if (!facts.some((f) => f.metrics[mKey] !== undefined && f.metrics[mKey] !== null)) {
      // Check startOffsetMin for time qubits too
      if (q.kind === 'time') {
        const sKey = `qubit:${q.id}:startOffsetMin`
        if (facts.some((f) => typeof f.metrics[sKey] === 'number')) {
          descriptors.push({
            key: sKey,
            label: `${baseLabel} (start time)`,
            kind: 'timeOfDay',
            unit: 'timeOfDay',
          })
        }
      }
      continue
    }

    if (q.kind === 'yesno') {
      descriptors.push({ key: mKey, label: baseLabel, kind: 'yesno' })
    } else if (q.kind === 'scale') {
      descriptors.push({ key: mKey, label: baseLabel, kind: 'scale', unit: '/10' })
    } else if (q.kind === 'number') {
      descriptors.push({
        key: mKey,
        label: baseLabel,
        kind: 'number',
        unit: (q.config as Partial<NumberQubitConfig>).unit,
      })
    } else if (q.kind === 'time') {
      descriptors.push({ key: mKey, label: `${baseLabel} (duration)`, kind: 'duration', unit: 'min' })
      const sKey = `qubit:${q.id}:startOffsetMin`
      if (facts.some((f) => typeof f.metrics[sKey] === 'number')) {
        descriptors.push({
          key: sKey,
          label: `${baseLabel} (start time)`,
          kind: 'timeOfDay',
          unit: 'timeOfDay',
        })
      }
    }
  }

  for (const tr of trinkets) {
    if (tr.repeats && facts.some((f) => (f.metrics[`trinket:${tr.id}:count`] as number) > 0)) {
      descriptors.push({
        key: `trinket:${tr.id}:count`,
        label: `${tr.title} entries/day`,
        kind: 'number',
        unit: 'entries',
      })
    }
  }

  // Canonical items used at least 2 days
  const itemCounts = new Map<string, number>()
  for (const f of facts) {
    const seen = new Set<string>()
    for (const rawId of f.itemIds) {
      const c = resolveCanonicalItemId(rawId, itemsById)
      if (!seen.has(c)) {
        seen.add(c)
        itemCounts.set(c, (itemCounts.get(c) ?? 0) + 1)
      }
    }
  }
  for (const [id, cnt] of itemCounts.entries()) {
    if (cnt >= 2) {
      const name = itemsById.get(id)?.name || id
      descriptors.push({ key: `item:${id}`, label: `Tag: ${name}`, kind: 'item' })
    }
  }

  return descriptors
}

function readMetricNumericValue(
  fact: FactRow | undefined,
  metricKey: string,
  itemsById?: Map<string, Item>
): number | null {
  if (!fact) return null
  if (metricKey.startsWith('item:')) {
    const targetId = metricKey.slice('item:'.length)
    const hit = itemsById
      ? fact.itemIds.some((rawId) => resolveCanonicalItemId(rawId, itemsById) === targetId)
      : fact.itemIds.includes(targetId)
    if (hit) return 1
    return fact.saved ? 0 : null
  }
  const v = fact.metrics[metricKey]
  if (typeof v === 'boolean') return v ? 1 : 0
  if (typeof v === 'number' && Number.isFinite(v)) return v
  return null
}

export function compileExploreVisualFromFacts(params: {
  facts: FactRow[]
  chapterDates: string[]
  metrics: ExploreMetricDescriptor[]
  outcomeKey: string
  factorKey?: string
  chartType: 'line' | 'scatter'
  lag: number
  range: 'all' | 'chapter' | 'custom'
  customFrom?: string
  customTo?: string
  dayStartsAtMinutes: number
  timeFormat: '12h' | '24h'
  itemsById?: Map<string, Item>
}): DashboardExploreVisual {
  const {
    facts,
    chapterDates,
    metrics,
    outcomeKey,
    factorKey,
    chartType,
    lag,
    range,
    customFrom,
    customTo,
    dayStartsAtMinutes,
    timeFormat,
    itemsById,
  } = params

  const sortedFacts = [...facts].sort((a, b) => a.date.localeCompare(b.date))
  const chapterSet = new Set(chapterDates)

  const scopedFacts = sortedFacts.filter((f) => {
    if (range === 'chapter') return chapterSet.has(f.date)
    if (range === 'custom') {
      if (customFrom && f.date < customFrom) return false
      if (customTo && f.date > customTo) return false
    }
    return true
  })

  const allFactByDate = new Map(sortedFacts.map((f) => [f.date, f]))
  const outDesc = metrics.find((m) => m.key === outcomeKey) ?? {
    key: outcomeKey,
    label: 'Day Rating (/10)',
    kind: 'rating' as const,
    unit: '/10',
  }
  const facDesc = factorKey ? metrics.find((m) => m.key === factorKey) : undefined

  const linePoints: DashboardExploreVisual['linePoints'] = []
  const scatterPoints: DashboardExploreVisual['scatterPoints'] = []

  const xs: number[] = []
  const ys: number[] = []

  for (const f of scopedFacts) {
    const targetDate = lag > 0 ? addDays(f.date, lag) : f.date
    const targetFact = allFactByDate.get(targetDate)
    const y = readMetricNumericValue(targetFact, outcomeKey, itemsById)
    const x = facDesc ? readMetricNumericValue(f, facDesc.key, itemsById) : null

    linePoints.push({
      date: f.date,
      label: shortDate(f.date),
      y,
      x,
    })
    if (facDesc && x !== null && y !== null) {
      scatterPoints.push({ date: f.date, x, y })
      xs.push(x)
      ys.push(y)
    }
  }

  let statSummary = `${linePoints.filter((p) => p.y !== null).length} days logged`
  if (facDesc && xs.length >= 2) {
    if (facDesc.kind === 'yesno' || facDesc.kind === 'item') {
      const g1 = ys.filter((_, i) => xs[i] > 0.5)
      const g0 = ys.filter((_, i) => xs[i] <= 0.5)
      if (g1.length > 0 && g0.length > 0) {
        const mwu = mannWhitneyU(g1, g0)
        statSummary = `With ${facDesc.label}: avg ${mwu.mean1.toFixed(1)} vs ${mwu.mean0.toFixed(1)} (p=${mwu.pValue.toFixed(3)}, n=${xs.length})`
      } else {
        statSummary = `${xs.length} paired days`
      }
    } else {
      const sp = spearmanCorrelation(xs, ys)
      statSummary = `Spearman rho = ${sp.rho.toFixed(2)}, p = ${sp.pValue.toFixed(3)} (n = ${xs.length})`
    }
  } else if (!facDesc) {
    const validYs = linePoints.map((p) => p.y).filter((v): v is number => v !== null)
    if (validYs.length > 0) {
      statSummary = `${validYs.length} days · Mean ${mean(validYs).toFixed(1)}${
        outDesc.unit && outDesc.unit !== 'timeOfDay' ? ` ${outDesc.unit}` : ''
      }`
    }
  }

  return {
    kind: 'explore_series',
    chartType,
    outcomeLabel: outDesc.label,
    outcomeUnit: outDesc.unit,
    factorLabel: facDesc?.label,
    factorUnit: facDesc?.unit,
    lag,
    timeFormat,
    dayStartsAtMinutes,
    linePoints,
    scatterPoints,
    statSummary,
  }
}

export async function loadItemHistoryEntries(
  itemId: string,
  chapter: Chapter | null,
  isPracticeMode: boolean,
  db: TrinqleDB = defaultDb
): Promise<Array<{ date: string; trinketTitle: string; entryId: string; excerpt?: string }>> {
  const [trinkets, items] = await Promise.all([
    new StudioRepository(db).getTrinkets(undefined, { includeRetired: true }),
    new LibraryRepository(db).getAllItems(),
  ])

  const itemsById = new Map(items.map((i) => [i.id, i]))
  const canonicalTarget = resolveCanonicalItemId(itemId, itemsById)
  const trinketsById = new Map(trinkets.map((t) => [t.id, t]))
  const chStart = chapter?.startDate
  const chEnd = chapter ? chapter.endDate || chapter.plannedEndDate : undefined

  const aliasIds = items
    .filter((i) => !i.deletedAt && resolveCanonicalItemId(i.id, itemsById) === canonicalTarget)
    .map((i) => i.id)
  if (!aliasIds.includes(canonicalTarget)) aliasIds.push(canonicalTarget)
  const targetIdSet = new Set(aliasIds)

  const [answerLinks, spans, libLabeledEntries] = await Promise.all([
    db.answerLinks
      .where('itemId')
      .anyOf(aliasIds)
      .filter((l) => !l.deletedAt && Boolean(l.practice) === isPracticeMode)
      .toArray(),
    db.spans
      .where('itemId')
      .anyOf(aliasIds)
      .filter((s) => !s.deletedAt && !s.rejected && Boolean(s.practice) === isPracticeMode)
      .toArray(),
    (() => {
      const libTrinketIds = trinkets
        .filter((t) => !t.deletedAt && t.label.mode === 'library')
        .map((t) => t.id)
      if (libTrinketIds.length === 0) return Promise.resolve([])
      return db.entries
        .where('trinketId')
        .anyOf(libTrinketIds)
        .filter((e) => {
          if (e.deletedAt || Boolean(e.practice) !== isPracticeMode) return false
          if (chStart && e.date < chStart) return false
          if (chEnd && e.date > chEnd) return false
          return Boolean(
            e.label &&
              'itemId' in e.label &&
              targetIdSet.has(resolveCanonicalItemId(e.label.itemId, itemsById))
          )
        })
        .toArray()
    })(),
  ])

  const entryIdsHit = new Set<string>(libLabeledEntries.map((e) => e.id))
  const answerIdsNeeded = new Set<string>()
  for (const l of answerLinks) {
    answerIdsNeeded.add(l.answerId)
  }
  for (const sp of spans) {
    if (sp.sourceType === 'entryLabel') entryIdsHit.add(sp.sourceId)
    if (sp.sourceType === 'answer') answerIdsNeeded.add(sp.sourceId)
  }

  if (answerIdsNeeded.size > 0) {
    const matchedAnswers = await db.answers
      .where('id')
      .anyOf(Array.from(answerIdsNeeded))
      .filter((a) => !a.deletedAt && Boolean(a.practice) === isPracticeMode)
      .toArray()
    for (const a of matchedAnswers) {
      entryIdsHit.add(a.entryId)
    }
  }

  if (entryIdsHit.size === 0) return []

  const entries = await db.entries
    .where('id')
    .anyOf(Array.from(entryIdsHit))
    .filter((e) => {
      if (e.deletedAt || Boolean(e.practice) !== isPracticeMode) return false
      if (chStart && e.date < chStart) return false
      if (chEnd && e.date > chEnd) return false
      return true
    })
    .toArray()

  return entries
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .map((e) => ({
      date: e.date,
      entryId: e.id,
      trinketTitle: trinketsById.get(e.trinketId)?.title ?? 'Entry',
      excerpt: e.label && 'text' in e.label ? e.label.text : undefined,
    }))
}
