import type { Answer, Day, NumberConfig, Part, PartTracking } from '../legacy/types'
import { addDays } from './logicalDay'
import { calculateTimeRangeMinutes } from './metrics/calculator'
import {
  clockToMinutesSinceBoundary,
  formatDurationMinutes,
  parseClockMinutes,
  type SessionRecord,
} from './sessions'
import { formatTimeByPreference } from './settings'

export interface PartTrackingStats {
  partId: string
  tracking: PartTracking
  currentStreak: number
  chapterHits: number
  chapterTotalDays: number
  avgWindowDeviationMinutes: number | null
}

function circularMinuteDiff(a: number, b: number): number {
  const raw = Math.abs(((a % 1440) + 1440) % 1440 - (((b % 1440) + 1440) % 1440))
  return Math.min(raw, 1440 - raw)
}

export function evaluatePartHitOnDate(params: {
  part: Part
  tracking: PartTracking
  dayAnswers: Answer[]
  daySessions: SessionRecord[]
  dayBoundaryMinutes?: number
}): {
  answered: boolean
  hit: boolean
  windowDeviationMinutes: number | null
} {
  const { part, tracking, dayAnswers, daySessions, dayBoundaryMinutes = 180 } = params

  if (tracking.mode === 'yesno') {
    const valid = dayAnswers.filter((a) => !a.deletedAt && a.value !== null && a.value !== undefined)
    if (valid.length === 0) return { answered: false, hit: false, windowDeviationMinutes: null }
    const val = valid[0].value
    const isYes = val === true || val === 1
    const isNo = val === false || val === 0
    if (!isYes && !isNo) return { answered: false, hit: false, windowDeviationMinutes: null }
    const hit = tracking.want === 'yes' ? isYes : isNo
    return { answered: true, hit, windowDeviationMinutes: null }
  }

  if (tracking.mode === 'compare') {
    const nums = dayAnswers
      .filter((a) => !a.deletedAt)
      .map((a) => (typeof a.value === 'number' ? a.value : Number(a.value)))
      .filter((v) => Number.isFinite(v))
    if (nums.length === 0) return { answered: false, hit: false, windowDeviationMinutes: null }
    const numConf = part.config as NumberConfig
    const useMean = part.kind === 'scale' || numConf?.aggregate === 'mean'
    const aggregated = useMean
      ? nums.reduce((acc, v) => acc + v, 0) / nums.length
      : nums.reduce((acc, v) => acc + v, 0)
    const diff = Math.abs(aggregated - tracking.value)
    const hit =
      tracking.op === 'gte'
        ? aggregated >= tracking.value - 1e-6
        : tracking.op === 'lte'
          ? aggregated <= tracking.value + 1e-6
          : diff <= 0.05
    return { answered: true, hit, windowDeviationMinutes: null }
  }

  if (tracking.mode === 'duration') {
    const partSessions = daySessions.filter((s) => s.partId === part.id)
    if (partSessions.length === 0) {
      return { answered: false, hit: false, windowDeviationMinutes: null }
    }
    const totalMins = partSessions.reduce((acc, s) => acc + s.durationMinutes, 0)
    const hit =
      tracking.op === 'gte'
        ? totalMins >= tracking.minutes
        : tracking.op === 'lte'
          ? totalMins <= tracking.minutes
          : Math.abs(totalMins - tracking.minutes) <= 5
    return { answered: true, hit, windowDeviationMinutes: null }
  }

  if (tracking.mode === 'window') {
    const partSessions = daySessions.filter((s) => s.partId === part.id)
    if (partSessions.length === 0) {
      return { answered: false, hit: false, windowDeviationMinutes: null }
    }
    const targetStartClock = parseClockMinutes(tracking.start)
    const targetEndClock = parseClockMinutes(tracking.end)
    if (targetStartClock === null || targetEndClock === null) {
      return { answered: false, hit: false, windowDeviationMinutes: null }
    }
    const targetStartMin = clockToMinutesSinceBoundary(targetStartClock, dayBoundaryMinutes)
    const targetDuration = calculateTimeRangeMinutes({
      start: tracking.start,
      end: tracking.end,
      crossesMidnight: targetStartClock > targetEndClock,
    })
    const targetEndMin = targetStartMin + targetDuration

    // Evaluate against the main (longest) session of the day
    const primary = [...partSessions].sort((a, b) => b.durationMinutes - a.durationMinutes)[0]
    const startDiff = circularMinuteDiff(primary.startMinutes, targetStartMin)
    const endDiff = circularMinuteDiff(primary.endMinutes, targetEndMin)
    const avgDev = Math.round((startDiff + endDiff) / 2)
    const tol = Math.max(0, tracking.toleranceMin)
    const hit = startDiff <= tol && endDiff <= tol
    return { answered: true, hit, windowDeviationMinutes: avgDev }
  }

  return { answered: false, hit: false, windowDeviationMinutes: null }
}

/**
 * Computes cross-chapter consecutive hit streak, chapter hit counts ("hit on X of Y days"),
 * and average window deviation across the current chapter.
 */
export function computePartTrackingStats(params: {
  part: Part
  allDays: Day[]
  allAnswers: Answer[]
  allSessions: SessionRecord[]
  chapterStartDate: string
  todayLogicalDate: string
  dayBoundaryMinutes?: number
}): PartTrackingStats | null {
  const tracking = (params.part.config as { tracking?: PartTracking })?.tracking
  if (!tracking) return null

  const {
    part,
    allDays,
    allAnswers,
    allSessions,
    chapterStartDate,
    todayLogicalDate,
    dayBoundaryMinutes = 180,
  } = params

  const daySet = new Set(allDays.filter((d) => !d.deletedAt).map((d) => d.date))

  const answersByDate = new Map<string, Answer[]>()
  for (const a of allAnswers) {
    if (a.deletedAt || a.partId !== part.id) continue
    const arr = answersByDate.get(a.date) || []
    arr.push(a)
    answersByDate.set(a.date, arr)
  }

  const sessionsByDate = new Map<string, SessionRecord[]>()
  for (const s of allSessions) {
    if (s.partId !== part.id) continue
    const arr = sessionsByDate.get(s.date) || []
    arr.push(s)
    sessionsByDate.set(s.date, arr)
  }

  const evalDate = (date: string) =>
    evaluatePartHitOnDate({
      part,
      tracking,
      dayAnswers: answersByDate.get(date) || [],
      daySessions: sessionsByDate.get(date) || [],
      dayBoundaryMinutes,
    })

  // 1. Cross-chapter streak: walk backward day-by-day; a missing/unanswered day ends the streak
  const earliestKnown = [
    ...Array.from(daySet),
    ...Array.from(answersByDate.keys()),
  ].sort()[0]

  let currentStreak = 0
  if (earliestKnown && earliestKnown <= todayLogicalDate) {
    const todaySavedOrAnswered = daySet.has(todayLogicalDate) || answersByDate.has(todayLogicalDate)
    let cursor = todaySavedOrAnswered ? todayLogicalDate : addDays(todayLogicalDate, -1)
    let guard = 0
    while (cursor >= earliestKnown && guard < 1500) {
      const res = evalDate(cursor)
      if (!res.answered || !res.hit) break
      currentStreak++
      cursor = addDays(cursor, -1)
      guard++
    }
  }

  // 2. Chapter hit counts: Y = elapsed chapter days (day 1..today)
  let chapterHits = 0
  let chapterTotalDays = 0
  let deviationSum = 0
  let deviationCount = 0

  if (chapterStartDate <= todayLogicalDate) {
    let cursor = chapterStartDate
    let guard = 0
    while (cursor <= todayLogicalDate && guard < 1500) {
      chapterTotalDays++
      const res = evalDate(cursor)
      if (res.answered && res.hit) {
        chapterHits++
      }
      if (res.windowDeviationMinutes !== null) {
        deviationSum += res.windowDeviationMinutes
        deviationCount++
      }
      cursor = addDays(cursor, 1)
      guard++
    }
  } else {
    chapterTotalDays = 1
  }

  const avgWindowDeviationMinutes =
    deviationCount > 0 ? Math.round(deviationSum / deviationCount) : null

  return {
    partId: part.id,
    tracking,
    currentStreak,
    chapterHits,
    chapterTotalDays,
    avgWindowDeviationMinutes,
  }
}

export function formatTrackingTargetLabel(
  part: Part,
  tracking: PartTracking,
  timeFormat: '12h' | '24h' = '12h'
): string {
  if (tracking.mode === 'yesno') {
    return `Goal: ${tracking.want === 'yes' ? 'Yes' : 'No'}`
  }
  if (tracking.mode === 'compare') {
    const opLabel = tracking.op === 'gte' ? '≥' : tracking.op === 'lte' ? '≤' : '='
    if (part.kind === 'scale') {
      const divs = (part.config as { divisions?: number })?.divisions || 10
      const shown = Math.round((tracking.value / 10) * divs * 10) / 10
      return `Goal: ${opLabel} ${shown}/${divs}`
    }
    const unit = (part.config as NumberConfig)?.unit
    return `Goal: ${opLabel} ${tracking.value}${unit ? ` ${unit}` : ''}`
  }
  if (tracking.mode === 'duration') {
    const opLabel = tracking.op === 'gte' ? '≥' : tracking.op === 'lte' ? '≤' : '='
    return `Goal: ${opLabel} ${formatDurationMinutes(tracking.minutes)}`
  }
  return `Window: ${formatTimeByPreference(tracking.start, timeFormat)}–${formatTimeByPreference(tracking.end, timeFormat)} (±${tracking.toleranceMin}m)`
}
