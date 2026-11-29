import type { Answer, Chapter, Cycle, Day, Part, Question } from '../data/types'
import { isActiveOnDate } from './effectiveDating'
import {
  isQuestionVisible,
  passesShowWhenRule,
  type ChapterBounds,
  type FormSnapshot,
} from './formEngine'
import { addDays } from './logicalDay'
import { listDatesInclusive } from './charts/compiler'

export interface UnansweredReachablePart {
  part: Part
  questionId: string
  questionLabel: string
}

export interface HeatmapTileData {
  date: string
  dayNumber: number
  day?: Day
  isToday: boolean
  isFilled: boolean
  /** 0 = unfilled (--color-bg), 1..5 = 5 quantile completion steps */
  intensityStep: 0 | 1 | 2 | 3 | 4 | 5
  fillShare: number
  totalReachable: number
  answeredReachable: number
  addedLater: boolean
  canBackfill: boolean
  unansweredParts: UnansweredReachablePart[]
}

function hasUsableValue(val: unknown): boolean {
  if (val === null || val === undefined) return false
  if (typeof val === 'string') return val.trim().length > 0
  if (Array.isArray(val)) return val.length > 0
  if (typeof val === 'object' && 'start' in val && 'end' in val) {
    const tr = val as { start?: unknown; end?: unknown }
    return Boolean(tr.start && tr.end)
  }
  return true
}

function parseClockToHM(value: string | number | undefined, fallbackHour: number): [number, number] {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return [Math.max(0, Math.min(23, Math.floor(value))), 0]
  }
  if (typeof value === 'string' && value.includes(':')) {
    const [hStr, mStr] = value.split(':')
    const h = parseInt(hStr, 10)
    const m = parseInt(mStr, 10)
    if (Number.isFinite(h)) {
      return [
        Math.max(0, Math.min(23, h)),
        Number.isFinite(m) ? Math.max(0, Math.min(59, m)) : 0,
      ]
    }
  }
  return [fallbackHour, 0]
}

/**
 * Computes the timestamp (ms) when a logical day ends.
 */
export function getLogicalDayEndMs(
  date: string,
  windowStart: string | number = 21,
  windowEnd: string | number = 3
): number {
  const [sH, sM] = parseClockToHM(windowStart, 21)
  const [eH, eM] = parseClockToHM(windowEnd, 3)
  const startTotal = sH * 60 + sM
  const endTotal = eH * 60 + eM

  if (startTotal > endTotal) {
    const nextCalDate = addDays(date, 1)
    const [y, m, d] = nextCalDate.split('-').map(Number)
    return new Date(y, m - 1, d, eH, eM, 0, 0).getTime()
  }

  const [y, m, d] = date.split('-').map(Number)
  return new Date(y, m - 1, d, 23, 59, 59, 999).getTime()
}

/**
 * Returns true if strictly more than half of the day's answers were created after the logical day ended.
 */
export function isDayAddedLater(
  date: string,
  dayAnswers: Answer[],
  windowStart: string | number = 21,
  windowEnd: string | number = 3
): boolean {
  const validAnswers = dayAnswers.filter((a) => !a.deletedAt && hasUsableValue(a.value))
  if (validAnswers.length === 0) return false
  const cutoffMs = getLogicalDayEndMs(date, windowStart, windowEnd)
  let laterCount = 0
  let onTimeCount = 0
  for (const a of validAnswers) {
    if (typeof a.createdAt === 'number' && a.createdAt > cutoffMs) {
      laterCount++
    } else {
      onTimeCount++
    }
  }
  return laterCount > onTimeCount
}

function isCycleActiveOnDate(cycles: Cycle[], date: string): boolean {
  return cycles.some(
    (c) => !c.deletedAt && c.startDate <= date && (!c.endDate || date <= c.endDate)
  )
}

/**
 * Computes reachable parts, answered count, fill share, and unanswered reachable parts for a single date.
 */
export function getDayFillMetrics(params: {
  date: string
  snapshot: FormSnapshot
  dayAnswers: Answer[]
  cycles: Cycle[]
  chapterBounds?: ChapterBounds
}): {
  totalReachable: number
  answeredReachable: number
  share: number
  unansweredParts: UnansweredReachablePart[]
} {
  const { date, snapshot, dayAnswers, cycles, chapterBounds } = params
  const cycleActive = isCycleActiveOnDate(cycles, date)
  const qMap = new Map(snapshot.questions.map((q) => [q.id, q]))

  const answeredByPart = new Set<string>()
  for (const a of dayAnswers) {
    if (!a.deletedAt && hasUsableValue(a.value)) {
      answeredByPart.add(a.partId)
    }
  }

  // Deduplicate parts if schema has distinct IDs cleanly
  const reachableParts: UnansweredReachablePart[] = []
  for (const part of snapshot.parts) {
    if (part.deletedAt || !isActiveOnDate(part, date)) continue
    const q = qMap.get(part.questionId)
    if (!q || q.deletedAt) continue

    const qVisible = isQuestionVisible(
      q,
      snapshot,
      dayAnswers,
      date,
      cycleActive,
      0,
      new Set(),
      chapterBounds
    )
    if (!qVisible) continue

    const partVisible = passesShowWhenRule(
      part.showWhen,
      dayAnswers,
      date,
      cycleActive,
      0,
      chapterBounds
    )
    if (!partVisible) continue

    reachableParts.push({
      part,
      questionId: q.id,
      questionLabel: q.label,
    })
  }

  const totalReachable = reachableParts.length
  const unansweredParts: UnansweredReachablePart[] = []
  let answeredReachable = 0

  for (const entry of reachableParts) {
    if (answeredByPart.has(entry.part.id)) {
      answeredReachable++
    } else {
      unansweredParts.push(entry)
    }
  }

  const share = totalReachable > 0 ? answeredReachable / totalReachable : 0
  return { totalReachable, answeredReachable, share, unansweredParts }
}

export function computeFillShareCutpoints(shares: number[]): number[] {
  const nonZero = shares.filter((s) => s > 0).sort((a, b) => a - b)
  if (nonZero.length === 0) return []
  const pick = (p: number) => nonZero[Math.min(nonZero.length - 1, Math.floor(p * (nonZero.length - 1)))]
  return [pick(0.2), pick(0.4), pick(0.6), pick(0.8)]
}

export function assignFillStep(
  isFilled: boolean,
  share: number,
  cutpoints: number[]
): 0 | 1 | 2 | 3 | 4 | 5 {
  if (!isFilled) return 0
  if (share <= 0) return 1
  if (cutpoints.length < 4 || cutpoints[3] <= cutpoints[0]) {
    return Math.min(5, Math.max(1, Math.ceil(share * 5))) as 1 | 2 | 3 | 4 | 5
  }
  if (share >= cutpoints[3]) return 5
  if (share <= cutpoints[0]) return 1
  if (share <= cutpoints[1]) return 2
  if (share <= cutpoints[2]) return 3
  return 4
}

/**
 * Compiles Chapter Day 1 to today heatmap tiles using quantile fill steps over user history.
 */
export function buildHeatmapTiles(params: {
  chapter: Chapter
  todayLogicalDate: string
  days: Day[]
  allUserDays: Day[]
  answers: Answer[]
  questions: Question[]
  parts: Part[]
  cycles: Cycle[]
  windowStart?: string | number
  windowEnd?: string | number
}): HeatmapTileData[] {
  const {
    chapter,
    todayLogicalDate,
    days,
    allUserDays,
    answers,
    questions,
    parts,
    cycles,
    windowStart = 21,
    windowEnd = 3,
  } = params

  const endDate =
    todayLogicalDate < chapter.startDate
      ? chapter.startDate
      : chapter.endDate && chapter.endDate < todayLogicalDate
        ? chapter.endDate
        : todayLogicalDate

  const chapterDates = listDatesInclusive(chapter.startDate, endDate)
  const snapshot: FormSnapshot = { questions, parts }
  const chapterBounds: ChapterBounds = {
    startDate: chapter.startDate,
    endDate: chapter.endDate || chapter.plannedEndDate,
  }

  const dayMap = new Map(days.filter((d) => !d.deletedAt).map((d) => [d.date, d]))
  const answersByDate = new Map<string, Answer[]>()
  for (const a of answers) {
    if (a.deletedAt) continue
    const arr = answersByDate.get(a.date) || []
    arr.push(a)
    answersByDate.set(a.date, arr)
  }

  // Build empirical share distribution across all logged user days for quantile calibration
  const globalShares: number[] = []
  for (const d of allUserDays) {
    if (d.deletedAt) continue
    const dAns = answersByDate.get(d.date) || []
    const m = getDayFillMetrics({
      date: d.date,
      snapshot,
      dayAnswers: dAns,
      cycles,
    })
    if (m.answeredReachable > 0) {
      globalShares.push(m.share)
    }
  }
  const cutpoints = computeFillShareCutpoints(globalShares)

  const backfillCutoff = addDays(todayLogicalDate, -3)
  const isClosed = chapter.status === 'closed'

  return chapterDates.map((date, idx) => {
    const day = dayMap.get(date)
    const dayAnswers = answersByDate.get(date) || []
    const metrics = getDayFillMetrics({
      date,
      snapshot,
      dayAnswers,
      cycles,
      chapterBounds,
    })
    const isFilled = Boolean(day) || metrics.answeredReachable > 0
    const intensityStep = assignFillStep(isFilled, metrics.share, cutpoints)
    const addedLater = isFilled
      ? isDayAddedLater(date, dayAnswers, windowStart, windowEnd)
      : false

    const canBackfill =
      !isClosed &&
      !day &&
      date <= todayLogicalDate &&
      date >= backfillCutoff

    return {
      date,
      dayNumber: idx + 1,
      day,
      isToday: date === todayLogicalDate,
      isFilled,
      intensityStep,
      fillShare: metrics.share,
      totalReachable: metrics.totalReachable,
      answeredReachable: metrics.answeredReachable,
      addedLater,
      canBackfill,
      unansweredParts: isClosed ? [] : metrics.unansweredParts,
    }
  })
}
