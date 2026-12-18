import type { Chapter, Cycle, Day, Entry } from '../data/types'
import { addDays } from './logicalDay'

export type HeatmapIntensityStep = 0 | 1 | 2 | 3 | 4

export interface HeatmapTileData {
  date: string
  dayNumber: number
  day?: Day
  entryCount: number
  isToday: boolean
  isSaved: boolean
  /** True for past days of an open chapter whose `day.savedAt` is not set */
  isUnsavedPast: boolean
  /** True when the tile represents practice data */
  isPractice: boolean
  /** 0 = empty, 1..4 = quantile bands based on non-zero entry counts */
  intensityStep: HeatmapIntensityStep
  hasCycleFlow: boolean
}

export function enumerateDatesInclusive(startDate: string, endDate: string, maxDays = 366): string[] {
  if (!startDate || !endDate || startDate > endDate) return []
  const out: string[] = []
  let cursor = startDate
  let guard = 0
  while (cursor <= endDate && guard < maxDays) {
    out.push(cursor)
    cursor = addDays(cursor, 1)
    guard += 1
  }
  return out
}

/**
 * Computes quartile thresholds [p25, p50, p75] over positive daily entry counts
 * so non-zero days distribute evenly into 4 intensity bands (1..4).
 */
export function computeEntryCountThresholds(nonZeroCounts: number[]): [number, number, number] | null {
  if (nonZeroCounts.length < 4) return null
  const sorted = [...nonZeroCounts].sort((a, b) => a - b)
  const pick = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))]
  const q1 = pick(0.25)
  const q2 = pick(0.5)
  const q3 = pick(0.75)
  if (q3 <= q1) return null
  return [q1, q2, q3]
}

export function assignV3IntensityStep(
  entryCount: number,
  thresholds: [number, number, number] | null,
  legacyDay?: Day,
  isLegacyChapter?: boolean
): HeatmapIntensityStep {
  if (entryCount <= 0) {
    if (isLegacyChapter && legacyDay) {
      if (legacyDay.dayRating && legacyDay.dayRating >= 1) {
        if (legacyDay.dayRating >= 4) return 4
        return legacyDay.dayRating as HeatmapIntensityStep
      }
      return 1
    }
    return 0
  }

  if (!thresholds) {
    if (entryCount >= 5) return 4
    if (entryCount >= 3) return 3
    if (entryCount === 2) return 2
    return 1
  }

  const [q1, q2, q3] = thresholds
  if (entryCount >= q3) return 4
  if (entryCount > q2) return 3
  if (entryCount > q1) return 2
  return 1
}

export function buildV3HeatmapTiles(params: {
  chapter: Chapter
  todayLogicalDate: string
  days: Day[]
  entries: Entry[]
  cycles?: Cycle[]
  isPracticeMode?: boolean
}): HeatmapTileData[] {
  const { chapter, todayLogicalDate, days, entries, cycles = [], isPracticeMode = false } = params

  const endDate = isPracticeMode
    ? todayLogicalDate
    : chapter.status === 'closed' && chapter.endDate
      ? chapter.endDate
      : todayLogicalDate < chapter.startDate
        ? chapter.startDate
        : todayLogicalDate

  const startDate = isPracticeMode ? todayLogicalDate : chapter.startDate
  const dates = enumerateDatesInclusive(startDate, endDate, 180)

  const dayByDate = new Map<string, Day>()
  for (const d of days) {
    if (!d.deletedAt) dayByDate.set(d.date, d)
  }

  const entryCountByDate = new Map<string, number>()
  for (const e of entries) {
    if (e.deletedAt) continue
    entryCountByDate.set(e.date, (entryCountByDate.get(e.date) ?? 0) + 1)
  }

  const nonZeroCounts = Array.from(entryCountByDate.values()).filter((c) => c > 0)
  const thresholds = computeEntryCountThresholds(nonZeroCounts)

  const cycleRanges = cycles.filter((c) => !c.deletedAt)

  return dates.map((date, idx) => {
    const day = dayByDate.get(date)
    const entryCount = entryCountByDate.get(date) ?? 0
    const isToday = date === todayLogicalDate
    const isSaved = Boolean(day?.savedAt)
    const isUnsavedPast = !isPracticeMode && chapter.status === 'open' && date < todayLogicalDate && !isSaved
    const hasCycleFlow = cycleRanges.some(
      (c) => c.startDate <= date && (!c.endDate || c.endDate >= date)
    )

    return {
      date,
      dayNumber: idx + 1,
      day,
      entryCount,
      isToday,
      isSaved,
      isUnsavedPast,
      isPractice: isPracticeMode || Boolean(day?.practice),
      intensityStep: assignV3IntensityStep(entryCount, thresholds, day, chapter.legacy),
      hasCycleFlow,
    }
  })
}
