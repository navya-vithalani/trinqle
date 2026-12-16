import type { Answer, Cycle, Item, NumberConfig, Part, Question } from '../legacy/types'
import { addDays } from './logicalDay'

export type CyclePhaseName = 'menstrual' | 'follicular' | 'ovulatory' | 'luteal'
export type CycleRegularity = 'regular' | 'variable' | 'insufficient'

export interface CycleStats {
  hasEnoughData: boolean
  isRegular: boolean
  regularity: CycleRegularity
  cycleCount: number
  averageLengthDays: number | null
  stdDevDays: number | null
  lengthRange: [number, number] | null
  recordedIntervals: number[]
  predictedNextStart: string | null
  averageBleedDays: number
}

export interface AdaptiveBaseline {
  avgCycleDays: number
  avgPeriodDays: number
  averageLengthDays: number
  averageBleedDays: number
  isColdStart: boolean
  hasEnoughData: boolean
  isRegular: boolean
  regularity: CycleRegularity
  lengthRange: [number, number] | null
}

export const CYCLE_MIN_DAYS = 15
export const CYCLE_MAX_DAYS = 90

/**
 * Calculates calendar days between two YYYY-MM-DD dates (date2 - date1).
 */
export function daysBetween(date1: string, date2: string): number {
  const [y1, m1, d1] = date1.split('-').map(Number)
  const [y2, m2, d2] = date2.split('-').map(Number)
  const ms1 = Date.UTC(y1, m1 - 1, d1)
  const ms2 = Date.UTC(y2, m2 - 1, d2)
  return Math.round((ms2 - ms1) / 86400000)
}

function summarizeIntervals(intervals: number[]): {
  avgLength: number
  stdDev: number
  range: [number, number] | null
  isRegular: boolean
  regularity: CycleRegularity
} {
  if (intervals.length === 0) {
    return { avgLength: 28, stdDev: 0, range: null, isRegular: false, regularity: 'insufficient' }
  }
  const minLen = Math.min(...intervals)
  const maxLen = Math.max(...intervals)
  const avgLength = intervals.reduce((a, b) => a + b, 0) / intervals.length
  const variance =
    intervals.reduce((acc, val) => acc + Math.pow(val - avgLength, 2), 0) / intervals.length
  const stdDev = Math.round(Math.sqrt(variance) * 10) / 10

  if (intervals.length < 2) {
    return {
      avgLength,
      stdDev,
      range: [minLen, maxLen],
      isRegular: true,
      regularity: 'insufficient',
    }
  }

  const isRegular = stdDev <= 6 && maxLen - minLen <= 10
  return {
    avgLength,
    stdDev,
    range: [minLen, maxLen],
    isRegular,
    regularity: isRegular ? 'regular' : 'variable',
  }
}

/**
 * Baseline calculations with loosened outlier cap (15..90 days for PCOS / irregular cycles)
 * and explicit regularity indicator so phases/predictions stay honest.
 */
export function calculateAdaptiveBaseline(cycles: Cycle[]): AdaptiveBaseline {
  const completed = [...cycles]
    .filter((c) => !c.deletedAt && c.endDate)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))

  if (completed.length < 3) {
    return {
      avgCycleDays: 28,
      avgPeriodDays: 5,
      averageLengthDays: 28,
      averageBleedDays: 5,
      isColdStart: true,
      hasEnoughData: false,
      isRegular: false,
      regularity: 'insufficient',
      lengthRange: null,
    }
  }

  const intervals: number[] = []
  for (let i = 0; i < completed.length - 1; i++) {
    const diff = daysBetween(completed[i].startDate, completed[i + 1].startDate)
    if (diff >= CYCLE_MIN_DAYS && diff <= CYCLE_MAX_DAYS) {
      intervals.push(diff)
    }
  }

  const recentCompleted = completed.slice(-6)
  const bleedDurations: number[] = []
  for (const c of recentCompleted) {
    if (c.endDate) {
      const dur = daysBetween(c.startDate, c.endDate) + 1
      if (dur >= 1 && dur <= 20) {
        bleedDurations.push(dur)
      }
    }
  }

  const avgBleed =
    bleedDurations.length > 0
      ? Math.round((bleedDurations.reduce((a, b) => a + b, 0) / bleedDurations.length) * 10) / 10
      : 5

  const recentIntervals = intervals.slice(-6)
  if (recentIntervals.length === 0) {
    return {
      avgCycleDays: 28,
      avgPeriodDays: avgBleed,
      averageLengthDays: 28,
      averageBleedDays: avgBleed,
      isColdStart: true,
      hasEnoughData: false,
      isRegular: false,
      regularity: 'insufficient',
      lengthRange: null,
    }
  }

  const summary = summarizeIntervals(recentIntervals)
  const roundedLength = Math.round(summary.avgLength * 10) / 10

  return {
    avgCycleDays: roundedLength,
    avgPeriodDays: avgBleed,
    averageLengthDays: roundedLength,
    averageBleedDays: avgBleed,
    isColdStart: false,
    hasEnoughData: true,
    isRegular: summary.isRegular,
    regularity: summary.regularity,
    lengthRange: summary.range,
  }
}

/**
 * Returns overall cycle statistics and predictions.
 * Predictions are suppressed (`predictedNextStart: null`) when cycles are irregular/variable.
 */
export function calculateCycleStats(
  cycles: Cycle[],
  predictionsEnabled = true
): CycleStats {
  const completed = [...cycles]
    .filter((c) => !c.deletedAt && c.endDate)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))

  const allActive = [...cycles]
    .filter((c) => !c.deletedAt)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))

  const count = allActive.length

  if (completed.length < 3) {
    return {
      hasEnoughData: false,
      isRegular: false,
      regularity: 'insufficient',
      cycleCount: count,
      averageLengthDays: null,
      stdDevDays: null,
      lengthRange: null,
      recordedIntervals: [],
      predictedNextStart: null,
      averageBleedDays: 5,
    }
  }

  const intervals: number[] = []
  for (let i = 0; i < completed.length - 1; i++) {
    const diff = daysBetween(completed[i].startDate, completed[i + 1].startDate)
    if (diff >= CYCLE_MIN_DAYS && diff <= CYCLE_MAX_DAYS) {
      intervals.push(diff)
    }
  }

  if (intervals.length === 0) {
    return {
      hasEnoughData: false,
      isRegular: false,
      regularity: 'insufficient',
      cycleCount: count,
      averageLengthDays: null,
      stdDevDays: null,
      lengthRange: null,
      recordedIntervals: [],
      predictedNextStart: null,
      averageBleedDays: 5,
    }
  }

  const summary = summarizeIntervals(intervals)
  const bleedDurations = completed.map((c) => daysBetween(c.startDate, c.endDate!) + 1)
  const avgBleed =
    bleedDurations.length > 0
      ? Math.round((bleedDurations.reduce((a, b) => a + b, 0) / bleedDurations.length) * 10) / 10
      : 5

  const latestCycle = allActive[allActive.length - 1]
  const roundedAvg = Math.round(summary.avgLength)
  const predictedNextStart =
    predictionsEnabled && summary.isRegular && latestCycle
      ? addDays(latestCycle.startDate, roundedAvg)
      : null

  return {
    hasEnoughData: true,
    isRegular: summary.isRegular,
    regularity: summary.regularity,
    cycleCount: count,
    averageLengthDays: Math.round(summary.avgLength * 10) / 10,
    stdDevDays: summary.stdDev,
    lengthRange: summary.range,
    recordedIntervals: intervals,
    predictedNextStart,
    averageBleedDays: avgBleed,
  }
}

export const PHASE_COLORS: Record<CyclePhaseName, string> = {
  menstrual: 'rgba(244, 63, 94, 0.18)',
  follicular: 'rgba(168, 85, 247, 0.14)',
  ovulatory: 'rgba(59, 130, 246, 0.18)',
  luteal: 'rgba(245, 158, 11, 0.14)',
}

export const PHASE_BORDER_COLORS: Record<CyclePhaseName, string> = {
  menstrual: 'rgba(244, 63, 94, 0.55)',
  follicular: 'rgba(168, 85, 247, 0.45)',
  ovulatory: 'rgba(59, 130, 246, 0.55)',
  luteal: 'rgba(245, 158, 11, 0.45)',
}

export function getPhaseForCycleDay(
  dayInCycle: number,
  cycleLengthDays = 28,
  periodDurationDays = 5
): {
  phase: CyclePhaseName
  label: string
  color: string
} {
  const safeLen = Math.max(15, Math.round(cycleLengthDays))
  const normDay = ((dayInCycle - 1) % safeLen) + 1
  const ovulationDay = Math.max(periodDurationDays + 3, Math.round(safeLen - 14))

  if (normDay <= periodDurationDays) {
    return {
      phase: 'menstrual',
      label: 'Menstrual Phase',
      color: PHASE_COLORS.menstrual,
    }
  }

  if (normDay < ovulationDay - 1) {
    return {
      phase: 'follicular',
      label: 'Follicular Phase',
      color: PHASE_COLORS.follicular,
    }
  }

  if (normDay <= ovulationDay + 2) {
    return {
      phase: 'ovulatory',
      label: 'Ovulatory Phase',
      color: PHASE_COLORS.ovulatory,
    }
  }

  return {
    phase: 'luteal',
    label: 'Luteal Phase',
    color: PHASE_COLORS.luteal,
  }
}

export const EARLY_PERIOD_THRESHOLD_DAYS = 20

/**
 * Returns whole calendar days elapsed since the most recent completed period ended
 * on or before `todayLogicalDate` (`null` when there is no prior completed period).
 */
export function daysSinceLastPeriodEnd(
  cycles: Cycle[],
  todayLogicalDate: string
): number | null {
  const ended = cycles
    .filter((c) => !c.deletedAt && c.endDate && c.endDate <= todayLogicalDate)
    .sort((a, b) => (a.endDate! > b.endDate! ? -1 : a.endDate! < b.endDate! ? 1 : 0))
  if (ended.length === 0) return null
  return Math.max(0, daysBetween(ended[0].endDate!, todayLogicalDate))
}

export function isEarlyPeriodStart(
  cycles: Cycle[],
  todayLogicalDate: string
): { early: boolean; daysSinceEnded: number | null } {
  const daysSinceEnded = daysSinceLastPeriodEnd(cycles, todayLogicalDate)
  return {
    early: daysSinceEnded !== null && daysSinceEnded < EARLY_PERIOD_THRESHOLD_DAYS,
    daysSinceEnded,
  }
}

export function isEarlyEnd(startDate: string, endDate: string): boolean {
  return daysBetween(startDate, endDate) + 1 < 3
}

export function isForgottenEnd(startDate: string, todayDate: string): boolean {
  return daysBetween(startDate, todayDate) + 1 > 9
}

export interface CycleBannerSummary {
  dayLabel: string
  phaseLabel: string
  countdownLabel: string | null
  narrativeSummary: string
  dayInPeriod: number | null
  daysSinceLastEnded: number | null
  cycleDay: number | null
  activeCycle?: Cycle
  lastCompleted?: Cycle
  stats: CycleStats
}

/**
 * Produces calm, facts-first copy for Home Banner 2 & the Cycle Narrative Page.
 * Hides phases/predictions automatically when cycles are irregular or predictions are OFF.
 */
export function getCycleBannerSummary(params: {
  cycles: Cycle[]
  todayLogicalDate: string
  predictionsEnabled: boolean
}): CycleBannerSummary {
  const { cycles, todayLogicalDate, predictionsEnabled } = params
  const sorted = [...cycles]
    .filter((c) => !c.deletedAt)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))

  const stats = calculateCycleStats(sorted, predictionsEnabled)
  const latest = sorted[sorted.length - 1]
  const activeCycle = sorted.find((c) => !c.endDate && c.startDate <= todayLogicalDate)
  const completedList = sorted.filter((c) => Boolean(c.endDate))
  const lastCompleted = completedList[completedList.length - 1]

  if (!latest) {
    return {
      dayLabel: 'Cycle',
      phaseLabel: 'No logs yet',
      countdownLabel: null,
      narrativeSummary: 'No periods logged yet. Tap Start period whenever you want to begin observing.',
      dayInPeriod: null,
      daysSinceLastEnded: null,
      cycleDay: null,
      stats,
    }
  }

  const cycleDay = Math.max(1, daysBetween(latest.startDate, todayLogicalDate) + 1)

  if (activeCycle) {
    const dayInPeriod = Math.max(1, daysBetween(activeCycle.startDate, todayLogicalDate) + 1)
    let countdownLabel: string | null = null
    if (predictionsEnabled && stats.isRegular) {
      const rem = Math.max(0, Math.round(stats.averageBleedDays - dayInPeriod))
      countdownLabel = rem > 0 ? `about ${Math.max(1, rem - 1)} to ${rem + 2} days left` : null
    }
    return {
      dayLabel: `Day ${dayInPeriod}`,
      phaseLabel: 'Period',
      countdownLabel,
      narrativeSummary: `Day ${dayInPeriod} of your current period (started ${activeCycle.startDate}).`,
      dayInPeriod,
      daysSinceLastEnded: null,
      cycleDay: dayInPeriod,
      activeCycle,
      lastCompleted,
      stats,
    }
  }

  const daysSinceLastEnded = lastCompleted?.endDate
    ? Math.max(0, daysBetween(lastCompleted.endDate, todayLogicalDate))
    : null

  const reliablePhaseAndPred = predictionsEnabled && stats.isRegular && stats.averageLengthDays !== null
  let phaseLabel: string
  let countdownLabel: string | null = null
  let narrativeSummary: string

  if (reliablePhaseAndPred && stats.averageLengthDays !== null) {
    const avgLen = Math.round(stats.averageLengthDays)
    const phaseInfo = getPhaseForCycleDay(cycleDay, avgLen, Math.round(stats.averageBleedDays))
    phaseLabel = phaseInfo.label.replace(' Phase', '')
    const ovulationDay = Math.max(Math.round(stats.averageBleedDays) + 3, Math.round(avgLen - 14))
    let nextBoundaryDay = avgLen + 1
    if (phaseInfo.phase === 'follicular') nextBoundaryDay = ovulationDay - 1
    else if (phaseInfo.phase === 'ovulatory') nextBoundaryDay = ovulationDay + 3
    else if (phaseInfo.phase === 'luteal') nextBoundaryDay = avgLen + 1

    const daysLeft = Math.max(1, nextBoundaryDay - cycleDay)
    const spread = Math.max(1, Math.round((stats.stdDevDays ?? 2) / 2))
    const lo = Math.max(1, daysLeft - spread)
    const hi = daysLeft + spread
    countdownLabel = `about ${lo} to ${hi} days`

    narrativeSummary = `Day ${cycleDay} since your last period started (${phaseInfo.label}), with typical cycles around ${stats.averageLengthDays} days.`
  } else {
    if (stats.lengthRange && stats.regularity === 'variable') {
      phaseLabel = `${stats.lengthRange[0]}–${stats.lengthRange[1]}d range`
      narrativeSummary = `Day ${cycleDay} since your last period started. Recorded cycle lengths range from ${stats.lengthRange[0]} to ${stats.lengthRange[1]} days.`
    } else if (daysSinceLastEnded !== null) {
      phaseLabel = 'Observing'
      narrativeSummary = `${daysSinceLastEnded} day${daysSinceLastEnded === 1 ? '' : 's'} since your last period ended (Day ${cycleDay} since start).`
    } else {
      phaseLabel = 'Observing'
      narrativeSummary = `Day ${cycleDay} since your recorded start (${latest.startDate}).`
    }
  }

  return {
    dayLabel: daysSinceLastEnded !== null ? `Day ${daysSinceLastEnded}` : `Day ${cycleDay}`,
    phaseLabel,
    countdownLabel,
    narrativeSummary,
    dayInPeriod: null,
    daysSinceLastEnded,
    cycleDay,
    activeCycle: undefined,
    lastCompleted,
    stats,
  }
}

export interface CycleRowCell {
  date: string
  dayInCycle: number
  weekdayShort: string
  isPeriodDay: boolean
  selectedNormalizedValue: number | null // 0..10
  valuesByPartId: Record<string, number | boolean | null>
}

export interface CycleRowSummary {
  cycle: Cycle
  lengthDays: number
  bleedDays: number
  cells: CycleRowCell[]
}

const WEEKDAY_SHORT = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

function normalizePartValueForCycle(part: Part, raw: unknown): number | null {
  if (raw === null || raw === undefined) return null
  if (part.kind === 'scale') {
    const v = typeof raw === 'number' ? raw : Number(raw)
    return Number.isFinite(v) ? Math.min(10, Math.max(0, v)) : null
  }
  if (part.kind === 'yesno') {
    if (raw === true || raw === 1) return 10
    if (raw === false || raw === 0) return 0
    return null
  }
  if (part.kind === 'number') {
    const v = typeof raw === 'number' ? raw : Number(raw)
    if (!Number.isFinite(v)) return null
    const cfg = part.config as NumberConfig
    const max = typeof cfg?.max === 'number' && cfg.max > 0 ? cfg.max : 10
    const min = typeof cfg?.min === 'number' ? cfg.min : 0
    const span = max - min || 10
    return Math.min(10, Math.max(0, ((v - min) / span) * 10))
  }
  return null
}

/**
 * Builds continuous cycle blocks (Day 1..N) carrying normalized scale fills & flagged part values.
 */
export function buildCycleRows(params: {
  cycles: Cycle[]
  answers: Answer[]
  parts: Part[]
  selectedScalePartId?: string
  todayLogicalDate: string
}): CycleRowSummary[] {
  const { cycles, answers, parts, selectedScalePartId, todayLogicalDate } = params
  const sorted = [...cycles]
    .filter((c) => !c.deletedAt && c.startDate <= todayLogicalDate)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))

  const partMap = new Map(parts.filter((p) => !p.deletedAt).map((p) => [p.id, p]))
  const selectedPart = selectedScalePartId ? partMap.get(selectedScalePartId) : undefined

  const ansMap = new Map<string, Answer[]>()
  for (const a of answers) {
    if (a.deletedAt) continue
    const k = `${a.date}|${a.partId}`
    const arr = ansMap.get(k) || []
    arr.push(a)
    ansMap.set(k, arr)
  }

  const flaggedParts = parts.filter(
    (p) => !p.deletedAt && p.showOnCycle && (p.kind === 'scale' || p.kind === 'yesno' || p.kind === 'number')
  )

  const rows: CycleRowSummary[] = []
  for (let i = 0; i < sorted.length; i++) {
    const c = sorted[i]
    const nextStart = sorted[i + 1]?.startDate
    const spanEnd = nextStart ? addDays(nextStart, -1) : todayLogicalDate
    const rawLen = Math.max(1, daysBetween(c.startDate, spanEnd) + 1)
    const lengthDays = Math.min(rawLen, 90)
    const bleedEnd = c.endDate || todayLogicalDate
    const bleedDays = Math.max(1, Math.min(20, daysBetween(c.startDate, bleedEnd) + 1))

    const cells: CycleRowCell[] = []
    for (let dIdx = 0; dIdx < lengthDays; dIdx++) {
      const date = addDays(c.startDate, dIdx)
      const [yy, mm, dd] = date.split('-').map(Number)
      const wd = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay()
      const weekdayShort = WEEKDAY_SHORT[wd] || ''

      let selectedVal: number | null = null
      if (selectedPart) {
        const list = ansMap.get(`${date}|${selectedPart.id}`) || []
        if (list.length > 0) {
          selectedVal = normalizePartValueForCycle(selectedPart, list[0].value)
        }
      }

      const valuesByPartId: Record<string, number | boolean | null> = {}
      for (const fp of flaggedParts) {
        const list = ansMap.get(`${date}|${fp.id}`) || []
        if (list.length === 0) {
          valuesByPartId[fp.id] = null
        } else if (fp.kind === 'yesno') {
          valuesByPartId[fp.id] = list.some((a) => a.value === true || a.value === 1)
        } else {
          const norm = normalizePartValueForCycle(fp, list[0].value)
          valuesByPartId[fp.id] = norm !== null ? Math.round(norm * 10) / 10 : null
        }
      }

      cells.push({
        date,
        dayInCycle: dIdx + 1,
        weekdayShort,
        isPeriodDay: dIdx < bleedDays,
        selectedNormalizedValue: selectedVal,
        valuesByPartId,
      })
    }

    rows.push({
      cycle: c,
      lengthDays,
      bleedDays,
      cells,
    })
  }

  return rows.reverse() // newest cycle first for display
}

export interface CycleDayPatternPoint {
  dayInCycle: number
  sampleCount: number
  avgNormalized: number
}

export function calculateCompletedCycleDayAverages(
  rows: CycleRowSummary[],
  excludedCycleId: string,
  minCycles = 2
): CycleDayPatternPoint[] {
  const buckets = new Map<number, Array<{ cycleId: string; value: number }>>()
  for (const row of rows) {
    if (!row.cycle.endDate || row.cycle.id === excludedCycleId) continue
    for (const cell of row.cells) {
      const value = cell.selectedNormalizedValue
      if (value === null) continue
      const values = buckets.get(cell.dayInCycle) || []
      values.push({ cycleId: row.cycle.id, value })
      buckets.set(cell.dayInCycle, values)
    }
  }

  return Array.from(buckets.entries())
    .map(([dayInCycle, samples]) => {
      const cycleValues = new Map(samples.map((sample) => [sample.cycleId, sample.value]))
      const values = Array.from(cycleValues.values())
      return {
        dayInCycle,
        sampleCount: values.length,
        avgNormalized: Math.round((values.reduce((sum, value) => sum + value, 0) / values.length) * 10) / 10,
      }
    })
    .filter((point) => point.sampleCount >= minCycles)
    .sort((a, b) => a.dayInCycle - b.dayInCycle)
}

export function calculateCycleDayPatterns(
  rows: CycleRowSummary[],
  partId: string,
  maxDays = 35
): CycleDayPatternPoint[] {
  const buckets = new Map<number, number[]>()
  for (const r of rows) {
    for (const cell of r.cells) {
      if (cell.dayInCycle > maxDays) break
      const val = cell.valuesByPartId[partId]
      if (val === null || val === undefined) continue
      const num = typeof val === 'boolean' ? (val ? 10 : 0) : val
      const arr = buckets.get(cell.dayInCycle) || []
      arr.push(num)
      buckets.set(cell.dayInCycle, arr)
    }
  }
  return Array.from(buckets.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([dayInCycle, vals]) => ({
      dayInCycle,
      sampleCount: vals.length,
      avgNormalized: Math.round((vals.reduce((a, b) => a + b, 0) / vals.length) * 10) / 10,
    }))
}

export interface CycleTargetedInsight {
  partId: string
  partLabel: string
  enoughData: boolean
  cycleCount: number
  matchedCycles: number
  sentence: string
}

/**
 * Evaluates k-of-n targeted cycle insights strictly for parts flagged `showOnCycle`.
 * Aligns cycles on days since period start (`dayInCycle`) so both regular & irregular cycles work.
 */
export function evaluateCycleTargetedInsights(params: {
  rows: CycleRowSummary[]
  flaggedParts: Part[]
  questions: Question[]
}): CycleTargetedInsight[] {
  const { rows, flaggedParts, questions } = params
  const qMap = new Map(questions.map((q) => [q.id, q]))
  const out: CycleTargetedInsight[] = []

  const windows: Array<{ start: number; end: number }> = [
    { start: 1, end: 5 },
    { start: 6, end: 11 },
    { start: 12, end: 16 },
    { start: 17, end: 22 },
    { start: 23, end: 28 },
  ]

  for (const part of flaggedParts) {
    if (!part.showOnCycle) continue
    const qLabel = qMap.get(part.questionId)?.label
    const partLabel = qLabel ? `${part.label} (${qLabel})` : part.label

    const cyclesWithData = rows.filter((r) =>
      r.cells.some((c) => c.valuesByPartId[part.id] !== null && c.valuesByPartId[part.id] !== undefined)
    )
    const n = cyclesWithData.length

    if (n < 3) {
      out.push({
        partId: part.id,
        partLabel,
        enoughData: false,
        cycleCount: n,
        matchedCycles: 0,
        sentence: `Not enough cycles yet for ${part.label} (${n} of 3 cycles with data).`,
      })
      continue
    }

    let bestResult: {
      start: number
      end: number
      k: number
      n: number
      dir: 'dipped' | 'rose'
      strength: number
    } | null = null

    for (const win of windows) {
      let dippedK = 0
      let roseK = 0
      let winSamples = 0
      let sumShift = 0

      for (const cyc of cyclesWithData) {
        const allVals = cyc.cells
          .map((c) => ({
            day: c.dayInCycle,
            val: c.valuesByPartId[part.id],
          }))
          .filter((x) => x.val !== null && x.val !== undefined)
          .map((x) => ({
            day: x.day,
            num: typeof x.val === 'boolean' ? (x.val ? 10 : 0) : (x.val as number),
          }))

        const inWin = allVals.filter((v) => v.day >= win.start && v.day <= win.end)
        const outside = allVals.filter((v) => v.day < win.start || v.day > win.end)
        if (inWin.length === 0 || outside.length === 0) continue

        winSamples++
        const mWin = inWin.reduce((a, b) => a + b.num, 0) / inWin.length
        const mOut = outside.reduce((a, b) => a + b.num, 0) / outside.length
        const diff = mWin - mOut
        sumShift += Math.abs(diff)
        if (diff <= -0.8) dippedK++
        if (diff >= 0.8) roseK++
      }

      if (winSamples < 3) continue
      const k = Math.max(dippedK, roseK)
      const dir: 'dipped' | 'rose' = dippedK >= roseK ? 'dipped' : 'rose'
      if (k >= Math.ceil(winSamples * 0.6)) {
        const strength = (k / winSamples) * 10 + sumShift / winSamples
        if (!bestResult || strength > bestResult.strength) {
          bestResult = { start: win.start, end: win.end, k, n: winSamples, dir, strength }
        }
      }
    }

    if (bestResult) {
      out.push({
        partId: part.id,
        partLabel,
        enoughData: true,
        cycleCount: bestResult.n,
        matchedCycles: bestResult.k,
        sentence: `In ${bestResult.k} of your last ${bestResult.n} cycles, ${part.label.toLowerCase()} ${bestResult.dir} around days ${bestResult.start} to ${bestResult.end} (n = ${bestResult.n} cycles).`,
      })
    } else {
      out.push({
        partId: part.id,
        partLabel,
        enoughData: true,
        cycleCount: n,
        matchedCycles: 0,
        sentence: `${part.label} stayed relatively steady across your last ${n} cycles (n = ${n} cycles).`,
      })
    }
  }

  return out
}

export interface PeriodConditionalDayStat {
  dayInCycle: number
  sampleCount: number
  avgValue: number // normalized 0..10 for scale/yesno/number
}

export interface PeriodConditionalTrend {
  partId: string
  questionLabel: string
  partLabel: string
  kind: Part['kind']
  sampleDays: number
  cycleCount: number
  summaryLabel: string
  byPeriodDay: PeriodConditionalDayStat[]
  topItems?: Array<{ name: string; count: number }>
  recentSnippets?: Array<{ date: string; text: string }>
}

/**
 * Computes trends strictly for questions/parts gated with `showWhen.cycleActive`
 * using answers recorded during logged period days across all cycles.
 */
export function buildPeriodConditionalTrends(params: {
  rows: CycleRowSummary[]
  answers: Answer[]
  questions: Question[]
  parts: Part[]
  items?: Item[]
}): PeriodConditionalTrend[] {
  const { rows, answers, questions, parts, items = [] } = params
  const qMap = new Map(questions.filter((q) => !q.deletedAt).map((q) => [q.id, q]))
  const itemMap = new Map(items.filter((it) => !it.deletedAt).map((it) => [it.id, it.name]))

  const conditionalParts = parts.filter((p) => {
    if (p.deletedAt) return false
    const q = qMap.get(p.questionId)
    return Boolean(p.showWhen?.cycleActive || q?.showWhen?.cycleActive)
  })
  if (conditionalParts.length === 0) return []

  // Map date -> { cycleId, dayInCycle } for period days only
  const periodDateInfo = new Map<string, { cycleId: string; dayInCycle: number }>()
  for (const r of rows) {
    for (const c of r.cells) {
      if (c.isPeriodDay) {
        periodDateInfo.set(c.date, { cycleId: r.cycle.id, dayInCycle: c.dayInCycle })
      }
    }
  }

  const ansByPart = new Map<string, Answer[]>()
  for (const a of answers) {
    if (a.deletedAt || !periodDateInfo.has(a.date)) continue
    const arr = ansByPart.get(a.partId) || []
    arr.push(a)
    ansByPart.set(a.partId, arr)
  }

  const out: PeriodConditionalTrend[] = []
  for (const part of conditionalParts) {
    const qLabel = qMap.get(part.questionId)?.label || 'Question'
    const partAnswers = ansByPart.get(part.id) || []
    const uniqueDates = new Set(partAnswers.map((a) => a.date))
    const cycleSet = new Set(
      partAnswers.map((a) => periodDateInfo.get(a.date)?.cycleId).filter(Boolean) as string[]
    )
    const sampleDays = uniqueDates.size
    const cycleCount = cycleSet.size

    if (sampleDays === 0) {
      out.push({
        partId: part.id,
        questionLabel: qLabel,
        partLabel: part.label,
        kind: part.kind,
        sampleDays: 0,
        cycleCount: 0,
        summaryLabel: 'No answers logged during periods yet',
        byPeriodDay: [],
      })
      continue
    }

    const dayBuckets = new Map<number, number[]>()
    if (part.kind === 'yesno') {
      let yesDays = 0
      const byDate = new Map<string, boolean>()
      for (const a of partAnswers) {
        const prev = byDate.get(a.date) || false
        byDate.set(a.date, prev || a.value === true || a.value === 1)
      }
      for (const [dt, isYes] of byDate.entries()) {
        if (isYes) yesDays++
        const dayIdx = periodDateInfo.get(dt)?.dayInCycle
        if (dayIdx && dayIdx <= 10) {
          const arr = dayBuckets.get(dayIdx) || []
          arr.push(isYes ? 10 : 0)
          dayBuckets.set(dayIdx, arr)
        }
      }
      const pct = Math.round((yesDays / byDate.size) * 100)
      const byPeriodDay = Array.from(dayBuckets.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([dayInCycle, vals]) => ({
          dayInCycle,
          sampleCount: vals.length,
          avgValue: Math.round((vals.reduce((x, y) => x + y, 0) / vals.length) * 10) / 10,
        }))
      out.push({
        partId: part.id,
        questionLabel: qLabel,
        partLabel: part.label,
        kind: part.kind,
        sampleDays: byDate.size,
        cycleCount,
        summaryLabel: `Yes on ${pct}% of logged period days (${yesDays}/${byDate.size})`,
        byPeriodDay,
      })
    } else if (part.kind === 'scale' || part.kind === 'number') {
      const nums: number[] = []
      for (const a of partAnswers) {
        const norm = normalizePartValueForCycle(part, a.value)
        if (norm === null) continue
        nums.push(norm)
        const dayIdx = periodDateInfo.get(a.date)?.dayInCycle
        if (dayIdx && dayIdx <= 10) {
          const arr = dayBuckets.get(dayIdx) || []
          arr.push(norm)
          dayBuckets.set(dayIdx, arr)
        }
      }
      const avg =
        nums.length > 0
          ? Math.round((nums.reduce((x, y) => x + y, 0) / nums.length) * 10) / 10
          : 0
      const byPeriodDay = Array.from(dayBuckets.entries())
        .sort((a, b) => a[0] - b[0])
        .map(([dayInCycle, vals]) => ({
          dayInCycle,
          sampleCount: vals.length,
          avgValue: Math.round((vals.reduce((x, y) => x + y, 0) / vals.length) * 10) / 10,
        }))
      out.push({
        partId: part.id,
        questionLabel: qLabel,
        partLabel: part.label,
        kind: part.kind,
        sampleDays,
        cycleCount,
        summaryLabel:
          part.kind === 'scale'
            ? `Avg ${avg}/10 across ${sampleDays} period day${sampleDays === 1 ? '' : 's'}`
            : `Avg normalized ${avg}/10 across ${sampleDays} period day${sampleDays === 1 ? '' : 's'}`,
        byPeriodDay,
      })
    } else if (part.kind === 'library') {
      const counts = new Map<string, number>()
      for (const a of partAnswers) {
        const ids = Array.isArray(a.value)
          ? a.value
          : typeof a.value === 'string' && a.value
            ? [a.value]
            : []
        for (const id of ids) {
          const label = itemMap.get(id) || id
          counts.set(label, (counts.get(label) || 0) + 1)
        }
      }
      const topItems = Array.from(counts.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([name, count]) => ({ name, count }))
      out.push({
        partId: part.id,
        questionLabel: qLabel,
        partLabel: part.label,
        kind: part.kind,
        sampleDays,
        cycleCount,
        summaryLabel:
          topItems.length > 0
            ? `Top: ${topItems.map((t) => `${t.name} (${t.count})`).join(', ')}`
            : `${sampleDays} period day${sampleDays === 1 ? '' : 's'} logged`,
        byPeriodDay: [],
        topItems,
      })
    } else {
      const recentSnippets = partAnswers
        .filter((a) => typeof a.value === 'string' && a.value.trim().length > 0)
        .sort((a, b) => b.date.localeCompare(a.date))
        .slice(0, 3)
        .map((a) => ({ date: a.date, text: String(a.value).trim() }))
      out.push({
        partId: part.id,
        questionLabel: qLabel,
        partLabel: part.label,
        kind: part.kind,
        sampleDays,
        cycleCount,
        summaryLabel: `${recentSnippets.length} period note${recentSnippets.length === 1 ? '' : 's'} recorded`,
        byPeriodDay: [],
        recentSnippets,
      })
    }
  }

  return out
}
