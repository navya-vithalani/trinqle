import type { Answer, Chapter, Cycle, Day, NumberConfig, Part, Question } from '../legacy/types'
import { addDays, formatDate } from './logicalDay'
import { isActiveOnDate } from './effectiveDating'
import {
  calculateAdaptiveBaseline,
  daysBetween,
  getPhaseForCycleDay,
  type CyclePhaseName,
} from './cycle'
import { getColorSwatch, DAY_RATING_LABELS } from './colors'
import { formatDateForUser } from './settings'

export interface CalendarLayerOption {
  id: string // 'rating' | 'colour' | 'sticker' | 'cycle' | `part:${string}`
  label: string
  kind: 'rating' | 'colour' | 'sticker' | 'cycle' | 'part'
  part?: Part
  questionLabel?: string
  retired?: boolean
}

export interface MonthCalendarCell {
  date: string
  dayOfMonth: number
  isAdjacentMonth?: boolean
  isToday: boolean
  isFuture: boolean
  day?: Day
  chapter?: Chapter
  isClosedChapter: boolean
  chapterEdge: 'start' | 'end' | 'both' | 'inside' | 'none'
  /** Normalized visual representation for the active layer */
  layerDisplay:
    | { kind: 'empty' }
    | { kind: 'rating'; rating: 1 | 2 | 3 | 4 | 5; label: string }
    | { kind: 'colour'; hex: string; label: string }
    | { kind: 'sticker'; stickerId: string }
    | { kind: 'cycle'; phase: CyclePhaseName; label: string; isPeriodDay: boolean; cycleDay: number }
    | { kind: 'scale'; value: number; step: 1 | 2 | 3 | 4 | 5 }
    | { kind: 'yesno'; done: boolean }
    | { kind: 'number'; value: number; bucket: 1 | 2 | 3 | 4 | 5; unit?: string }
}

/**
 * Returns YYYY-MM shifted by delta months (-1 prev, +1 next).
 */
export function shiftMonth(yearMonth: string, delta: number): string {
  const [yStr, mStr] = yearMonth.split('-')
  const y = Number(yStr) || new Date().getFullYear()
  const m = (Number(mStr) || 1) - 1
  const d = new Date(y, m + delta, 1, 12, 0, 0, 0)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

export function getMonthLabel(yearMonth: string): string {
  const [yStr, mStr] = yearMonth.split('-')
  return formatDateForUser(`${yStr}-${String(Number(mStr) || 1).padStart(2, '0')}-01`, {
    includeDay: false,
    monthStyle: 'long',
  })
}

export function getMonthBounds(yearMonth: string): {
  startDate: string
  endDate: string
  daysInMonth: number
  firstWeekdaySun0: number
} {
  const [yStr, mStr] = yearMonth.split('-')
  const year = Number(yStr)
  const month = Number(mStr)
  const daysInMonth = new Date(year, month, 0).getDate()
  const firstWeekdaySun0 = new Date(year, month - 1, 1).getDay()
  const startDate = `${yStr}-${mStr}-01`
  const endDate = `${yStr}-${mStr}-${String(daysInMonth).padStart(2, '0')}`
  return { startDate, endDate, daysInMonth, firstWeekdaySun0 }
}

export function getLeadingBlanks(firstWeekdaySun0: number, weekStart: 'Monday' | 'Sunday'): number {
  return weekStart === 'Monday' ? (firstWeekdaySun0 + 6) % 7 : firstWeekdaySun0
}

/**
 * Lists available calendar layer chips based on enabled modules, day identifiers, and showInCalendar parts.
 */
export function listCalendarLayers(params: {
  dayIdentifiers: { sticker: boolean; word: boolean; colour: boolean }
  cycleEnabled: boolean
  parts: Part[]
  questions: Question[]
  referenceDate?: string
}): CalendarLayerOption[] {
  const layers: CalendarLayerOption[] = [{ id: 'rating', label: 'Day rating', kind: 'rating' }]

  if (params.dayIdentifiers.colour) {
    layers.push({ id: 'colour', label: 'Day colour', kind: 'colour' })
  }
  if (params.dayIdentifiers.sticker) {
    layers.push({ id: 'sticker', label: 'Sticker', kind: 'sticker' })
  }
  if (params.cycleEnabled) {
    layers.push({ id: 'cycle', label: 'Cycle phases', kind: 'cycle' })
  }

  const qMap = new Map(params.questions.map((q) => [q.id, q]))
  const flaggedParts = params.parts.filter(
    (p) =>
      !p.deletedAt &&
      p.showInCalendar &&
      (p.kind === 'scale' || p.kind === 'yesno' || p.kind === 'number')
  )

  for (const part of flaggedParts) {
    const q = qMap.get(part.questionId)
    const retired = params.referenceDate
      ? !isActiveOnDate(part, params.referenceDate) || (q ? !isActiveOnDate(q, params.referenceDate) : false)
      : Boolean(part.validTo || q?.validTo)
    layers.push({
      id: `part:${part.id}`,
      label: part.label,
      kind: 'part',
      part,
      questionLabel: q?.label,
      retired,
    })
  }

  return layers
}

/**
 * Computes 4 cutpoints dividing sorted numeric values into 5 global quantile buckets (1..5).
 */
export function computeQuantileCutpoints(values: number[]): number[] {
  if (values.length === 0) return []
  const sorted = [...values].sort((a, b) => a - b)
  const quantile = (p: number) => sorted[Math.min(sorted.length - 1, Math.floor(p * (sorted.length - 1)))]
  return [quantile(0.2), quantile(0.4), quantile(0.6), quantile(0.8)]
}

export function assignQuantileBucket(value: number, cutpoints: number[]): 1 | 2 | 3 | 4 | 5 {
  if (cutpoints.length < 4) return 3
  if (value <= cutpoints[0]) return 1
  if (value <= cutpoints[1]) return 2
  if (value <= cutpoints[2]) return 3
  if (value <= cutpoints[3]) return 4
  return 5
}

/**
 * Maps a YYYY-MM-DD date to its menstrual/cycle phase and period membership.
 */
export function getCyclePhaseForDate(
  date: string,
  cycles: Cycle[],
  todayStr: string
): { phase: CyclePhaseName; label: string; isPeriodDay: boolean; cycleDay: number } | null {
  const activeCycles = cycles.filter((c) => !c.deletedAt).sort((a, b) => a.startDate.localeCompare(b.startDate))
  if (activeCycles.length === 0) return null

  const baseline = calculateAdaptiveBaseline(activeCycles)
  const avgLen = Math.round(baseline.averageLengthDays || 28)
  const avgBleed = Math.round(baseline.averageBleedDays || 5)

  // Check explicit period spans first
  for (const c of activeCycles) {
    const endBound = c.endDate || todayStr
    if (c.startDate <= date && date <= endBound) {
      const cycleDay = daysBetween(c.startDate, date) + 1
      return {
        phase: 'menstrual',
        label: 'Period',
        isPeriodDay: true,
        cycleDay,
      }
    }
  }

  // When recorded cycles are irregular/variable, show factual period spans without guessing phases
  if (baseline.hasEnoughData && !baseline.isRegular) {
    return null
  }

  // Otherwise locate the most recent cycle starting strictly before date
  let latestBefore: Cycle | undefined
  for (const c of activeCycles) {
    if (c.startDate <= date) latestBefore = c
  }
  if (!latestBefore) return null

  const dayInCycle = daysBetween(latestBefore.startDate, date) + 1
  if (dayInCycle < 1 || dayInCycle > Math.max(avgLen + 7, 45)) {
    return null
  }

  const info = getPhaseForCycleDay(dayInCycle, avgLen, avgBleed)
  return {
    phase: info.phase === 'menstrual' ? 'follicular' : info.phase,
    label: info.phase === 'menstrual' ? 'Follicular Phase' : info.label,
    isPeriodDay: false,
    cycleDay: dayInCycle,
  }
}

function aggregateDayNumberAnswers(answers: Answer[], aggregate: 'sum' | 'mean'): number | null {
  const nums = answers
    .map((a) => (typeof a.value === 'number' ? a.value : Number(a.value)))
    .filter((v) => Number.isFinite(v))
  if (nums.length === 0) return null
  if (aggregate === 'mean') {
    return Math.round((nums.reduce((a, b) => a + b, 0) / nums.length) * 10) / 10
  }
  return Math.round(nums.reduce((a, b) => a + b, 0) * 10) / 10
}

/**
 * Builds cell data for a single visible month across chapters and any active layer.
 */
export function buildMonthLayerCells(params: {
  yearMonth: string
  todayLogicalDate: string
  days: Day[]
  monthAnswers: Answer[]
  allPartAnswersForQuantiles?: Answer[]
  chapters: Chapter[]
  cycles: Cycle[]
  activeLayer: CalendarLayerOption
  weekStart?: 'Monday' | 'Sunday'
}): MonthCalendarCell[] {
  const {
    yearMonth,
    todayLogicalDate,
    days,
    monthAnswers,
    allPartAnswersForQuantiles,
    chapters,
    cycles,
    activeLayer,
    weekStart,
  } = params

  const { startDate, daysInMonth, firstWeekdaySun0 } = getMonthBounds(yearMonth)
  const leadingCount = weekStart ? getLeadingBlanks(firstWeekdaySun0, weekStart) : 0
  const trailingCount = weekStart ? (7 - ((leadingCount + daysInMonth) % 7)) % 7 : 0
  const dayMap = new Map(days.filter((d) => !d.deletedAt).map((d) => [d.date, d]))

  const answersByDate = new Map<string, Answer[]>()
  if (activeLayer.kind === 'part' && activeLayer.part) {
    for (const a of monthAnswers) {
      if (a.deletedAt || a.partId !== activeLayer.part.id) continue
      const arr = answersByDate.get(a.date) || []
      arr.push(a)
      answersByDate.set(a.date, arr)
    }
  }

  // Global quantile cutpoints computed across ALL user answers (not per chapter)
  let numberCutpoints: number[] = []
  let numberAgg: 'sum' | 'mean' = 'sum'
  let numberUnit: string | undefined
  if (activeLayer.kind === 'part' && activeLayer.part?.kind === 'number') {
    const cfg = activeLayer.part.config as NumberConfig
    numberAgg = cfg?.aggregate || 'sum'
    numberUnit = cfg?.unit
    const sourceAnswers = (allPartAnswersForQuantiles ?? monthAnswers).filter(
      (a) => !a.deletedAt && a.partId === activeLayer.part?.id
    )
    const perDate = new Map<string, Answer[]>()
    for (const a of sourceAnswers) {
      const arr = perDate.get(a.date) || []
      arr.push(a)
      perDate.set(a.date, arr)
    }
    const globalValues: number[] = []
    for (const list of perDate.values()) {
      const v = aggregateDayNumberAnswers(list, numberAgg)
      if (v !== null) globalValues.push(v)
    }
    numberCutpoints = computeQuantileCutpoints(globalValues)
  }

  const orderedChapters = [...chapters]
    .filter((c) => !c.deletedAt)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))

  const findChapterForDate = (date: string): Chapter | undefined =>
    orderedChapters.find((c) => {
      const end = c.endDate || c.plannedEndDate
      return c.startDate <= date && (!end || date <= end)
    })

  const cells: MonthCalendarCell[] = []
  const totalSlots = leadingCount + daysInMonth + trailingCount
  for (let slot = 0; slot < totalSlots; slot++) {
    const offset = slot - leadingCount
    const date = addDays(startDate, offset)
    const isAdjacentMonth = offset < 0 || offset >= daysInMonth
    const dayOfMonth = Number(date.slice(8, 10)) || 1
    const day = dayMap.get(date)
    const ch = findChapterForDate(date)
    const isClosed = ch?.status === 'closed'
    let chapterEdge: MonthCalendarCell['chapterEdge'] = 'none'
    if (ch) {
      const chEnd = ch.endDate || ch.plannedEndDate
      const isStart = ch.startDate === date
      const isEnd = chEnd === date
      chapterEdge = isStart && isEnd ? 'both' : isStart ? 'start' : isEnd ? 'end' : 'inside'
    }

    let layerDisplay: MonthCalendarCell['layerDisplay'] = { kind: 'empty' }

    if (activeLayer.kind === 'rating' && day?.dayRating) {
      layerDisplay = {
        kind: 'rating',
        rating: day.dayRating,
        label: DAY_RATING_LABELS[day.dayRating],
      }
    } else if (activeLayer.kind === 'colour' && day?.colorKey) {
      const sw = getColorSwatch(day.colorKey)
      if (sw) {
        layerDisplay = { kind: 'colour', hex: sw.hex, label: sw.label }
      }
    } else if (activeLayer.kind === 'sticker' && day?.stickerId) {
      layerDisplay = { kind: 'sticker', stickerId: day.stickerId }
    } else if (activeLayer.kind === 'cycle') {
      const phaseInfo = getCyclePhaseForDate(date, cycles, todayLogicalDate)
      if (phaseInfo) {
        layerDisplay = {
          kind: 'cycle',
          phase: phaseInfo.phase,
          label: phaseInfo.label,
          isPeriodDay: phaseInfo.isPeriodDay,
          cycleDay: phaseInfo.cycleDay,
        }
      }
    } else if (activeLayer.kind === 'part' && activeLayer.part) {
      const list = answersByDate.get(date) || []
      if (list.length > 0) {
        if (activeLayer.part.kind === 'scale') {
          const val = aggregateDayNumberAnswers(list, 'mean')
          if (val !== null) {
            const clamped = Math.min(10, Math.max(0, val))
            const step = Math.min(5, Math.max(1, Math.ceil((clamped / 10) * 5))) as 1 | 2 | 3 | 4 | 5
            layerDisplay = { kind: 'scale', value: val, step }
          }
        } else if (activeLayer.part.kind === 'yesno') {
          const yes = list.some((a) => a.value === true || a.value === 1)
          layerDisplay = { kind: 'yesno', done: yes }
        } else if (activeLayer.part.kind === 'number') {
          const val = aggregateDayNumberAnswers(list, numberAgg)
          if (val !== null) {
            layerDisplay = {
              kind: 'number',
              value: val,
              bucket: assignQuantileBucket(val, numberCutpoints),
              unit: numberUnit,
            }
          }
        }
      }
    }

    cells.push({
      date,
      dayOfMonth,
      isAdjacentMonth,
      isToday: date === todayLogicalDate,
      isFuture: date > todayLogicalDate,
      day,
      chapter: ch,
      isClosedChapter: Boolean(isClosed),
      chapterEdge,
      layerDisplay,
    })
  }

  return cells
}

export function formatMonthYearFromDate(dateStr: string): string {
  if (/^\d{4}-\d{2}/.test(dateStr)) return dateStr.slice(0, 7)
  return formatDate(new Date()).slice(0, 7)
}
