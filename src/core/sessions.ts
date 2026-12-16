import type { Answer, AnswerLink, Part, Question, TimeRangeValue } from '../legacy/types'
import { calculateTimeRangeMinutes } from './metrics/calculator'
import { formatTimeByPreference } from './settings'

export interface SessionRecord {
  id: string
  date: string
  questionId: string
  questionLabel: string
  partId: string
  partLabel: string
  instance: number
  repeats: boolean
  startClock: string
  endClock: string
  crossesMidnight: boolean
  durationMinutes: number
  /** Minutes elapsed since logical day boundary (0..1439). */
  startMinutes: number
  /** startMinutes + durationMinutes (preserves multi-hour runs past midnight). */
  endMinutes: number
  /** startMinutes + durationMinutes / 2. */
  midpointMinutes: number
  /** Map of partId -> answer.value for all parts logged in this question instance. */
  partValues: Record<string, unknown>
  /** Distinct library item IDs associated with this instance. */
  itemIds: string[]
}

export interface PartTimeDaySessionEntry {
  slotIndex: number
  startClock: string
  endClock: string
  durationMinutes: number
  startMinutes: number
  endMinutes: number
  midpointMinutes: number
}

export interface PartTimeSlotSummary {
  slotIndex: number
  sessionCount: number
  meanStartMinutes: number | null
  meanEndMinutes: number | null
  meanMidpointMinutes: number | null
  startSpreadMinutes: number | null
  regularityLabel: string
}

export interface PartTimeDayPoint {
  date: string
  sessionCount: number
  totalMinutes: number
  sessions: PartTimeDaySessionEntry[]
  startMinutes: number | null
  endMinutes: number | null
  midpointMinutes: number | null
}

export interface PartTimeUseSummary {
  partId: string
  questionId: string
  questionLabel: string
  partLabel: string
  boundaryMinutes: number
  sessionCount: number
  activeDays: number
  totalMinutes: number
  avgSessionMinutes: number
  avgMinutesPerActiveDay: number
  longestSessionMinutes: number
  slotSummaries: PartTimeSlotSummary[]
  meanStartMinutes: number | null
  meanEndMinutes: number | null
  meanMidpointMinutes: number | null
  /** Population std dev of Session 1 startMinutes (spread of start times). */
  startSpreadMinutes: number | null
  regularityLabel: string
  points: PartTimeDayPoint[]
}

export interface TypicalPartClockBlock {
  partId: string
  questionId: string
  questionLabel: string
  partLabel: string
  slotIndex?: number
  colorIndex: number
  sessionCount: number
  totalMinutes: number
  meanStartMinutes: number
  meanEndMinutes: number
  startSpreadMinutes: number | null
  /** Representative intervals in minutes after boundary (wrapped within 0..1440 for clock arc rendering). */
  typicalArcs: Array<{ startMin: number; endMin: number }>
}

/**
 * Assigns a stable, deterministic colorIndex to every time-range part across all views.
 */
export function buildTimeRangeColorMap(parts: Part[]): Map<string, number> {
  const timeParts = parts
    .filter((p) => !p.deletedAt && p.kind === 'timerange')
    .slice()
    .sort((a, b) => a.order - b.order || a.questionId.localeCompare(b.questionId) || a.id.localeCompare(b.id))
  const map = new Map<string, number>()
  timeParts.forEach((p, idx) => {
    map.set(p.id, idx)
  })
  return map
}

function toClockMinutes(value: number | string | undefined, fallbackMin: number): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return fallbackMin
    return (((Math.floor(value) * 60) % 1440) + 1440) % 1440
  }
  if (typeof value === 'string') {
    const parsed = parseClockMinutes(value)
    if (parsed !== null) return parsed
  }
  return fallbackMin
}

/**
 * Parses an "HH:mm" string into clock minutes from midnight (0..1439).
 */
export function parseClockMinutes(hhmm: string): number | null {
  if (!hhmm || typeof hhmm !== 'string' || !hhmm.includes(':')) return null
  const [hStr, mStr] = hhmm.trim().split(':')
  const h = Number(hStr)
  const m = Number(mStr)
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) {
    return null
  }
  return Math.floor(h) * 60 + Math.floor(m)
}

/**
 * Computes the logical day boundary in minutes after midnight.
 * Cross-midnight nightly windows (e.g. 21:00..03:00) use windowEnd (180 min).
 * Same-day windows (start <= end) anchor at midnight (0 min).
 */
export function getDayBoundaryMinutes(
  windowStart?: number | string,
  windowEnd: number | string = 3
): number {
  const endMin = toClockMinutes(windowEnd, 180)
  if (windowStart === undefined) return endMin
  const startMin = toClockMinutes(windowStart, 21 * 60)
  return startMin > endMin ? endMin : 0
}

/**
 * Converts clock minutes (0..1439) to minutes after the logical day boundary (0..1439).
 * Example with 03:00 (180) boundary: 23:30 -> 1230, 00:30 -> 1290 (60 mins later).
 */
export function clockToMinutesSinceBoundary(clockMinutes: number, boundaryMinutes: number): number {
  const c = ((Math.round(clockMinutes) % 1440) + 1440) % 1440
  const b = ((Math.round(boundaryMinutes) % 1440) + 1440) % 1440
  return c >= b ? c - b : c + (1440 - b)
}

/**
 * Converts minutes after the logical day boundary back into a formatted clock string.
 */
export function minutesSinceBoundaryToClock(
  minutesAfterBoundary: number,
  boundaryMinutes: number,
  timeFormat: '12h' | '24h' = '12h'
): string {
  const totalClock = ((Math.round(minutesAfterBoundary) + Math.round(boundaryMinutes)) % 1440 + 1440) % 1440
  const h = Math.floor(totalClock / 60)
  const m = totalClock % 60
  const raw = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
  return formatTimeByPreference(raw, timeFormat)
}

/**
 * Formats minutes-after-boundary as concise axis tick labels respecting 12h/24h preference.
 */
export function formatBoundaryAxisTick(
  minutesAfterBoundary: number,
  boundaryMinutes: number,
  timeFormat: '12h' | '24h' = '12h'
): string {
  const clock = ((Math.round(minutesAfterBoundary) + Math.round(boundaryMinutes)) % 1440 + 1440) % 1440
  const h = Math.floor(clock / 60)
  const m = clock % 60
  if (timeFormat === '12h') {
    const ampm = h >= 12 ? 'p' : 'a'
    const h12 = h % 12 || 12
    return m === 0 ? `${h12}${ampm}` : `${h12}:${String(m).padStart(2, '0')}${ampm}`
  }
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function formatDurationMinutes(minutes: number): string {
  const rounded = Math.max(0, Math.round(minutes))
  const h = Math.floor(rounded / 60)
  const m = rounded % 60
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}

/**
 * Derives one SessionRecord per time-range answer within each (date, questionId, instance).
 * Captures all sibling part values and linked library item IDs from the same instance.
 */
export function deriveSessions(params: {
  answers: Answer[]
  answerLinks: AnswerLink[]
  questions: Question[]
  parts: Part[]
  dayBoundaryMinutes?: number
}): SessionRecord[] {
  const { answers, answerLinks, questions, parts, dayBoundaryMinutes = 180 } = params

  const qMap = new Map(questions.map((q) => [q.id, q]))
  const pMap = new Map(parts.map((p) => [p.id, p]))

  const linksByAnswerId = new Map<string, string[]>()
  for (const link of answerLinks) {
    if (!link.answerId || !link.itemId || link.deletedAt) continue
    const arr = linksByAnswerId.get(link.answerId) || []
    arr.push(link.itemId)
    linksByAnswerId.set(link.answerId, arr)
  }

  // Group answers by (date, questionId, instance)
  const groups = new Map<string, Answer[]>()
  for (const ans of answers) {
    if (ans.deletedAt) continue
    const key = `${ans.date}:::${ans.questionId}:::${ans.instance ?? 0}`
    const arr = groups.get(key) || []
    arr.push(ans)
    groups.set(key, arr)
  }

  const sessions: SessionRecord[] = []

  for (const groupAnswers of groups.values()) {
    if (groupAnswers.length === 0) continue
    const first = groupAnswers[0]
    const question = qMap.get(first.questionId)
    const partValues: Record<string, unknown> = {}
    const itemIdSet = new Set<string>()
    const timeRangeAnswers: Array<{ ans: Answer; part: Part; val: TimeRangeValue }> = []

    for (const ans of groupAnswers) {
      partValues[ans.partId] = ans.value
      const linked = linksByAnswerId.get(ans.id)
      if (linked) {
        for (const id of linked) itemIdSet.add(id)
      }

      const part = pMap.get(ans.partId)
      if (part?.kind === 'library') {
        if (Array.isArray(ans.value)) {
          for (const v of ans.value) {
            if (typeof v === 'string' && v) itemIdSet.add(v)
          }
        } else if (typeof ans.value === 'string' && ans.value) {
          itemIdSet.add(ans.value)
        }
      }

      if (
        part?.kind === 'timerange' &&
        ans.value &&
        typeof ans.value === 'object' &&
        'start' in ans.value &&
        'end' in ans.value
      ) {
        timeRangeAnswers.push({ ans, part, val: ans.value as TimeRangeValue })
      }
    }

    if (timeRangeAnswers.length === 0) continue

    const itemIds = Array.from(itemIdSet)

    for (const { ans, part, val } of timeRangeAnswers) {
      const startClockMin = parseClockMinutes(val.start)
      const endClockMin = parseClockMinutes(val.end)
      if (startClockMin === null || endClockMin === null) continue

      const crossesMidnight = Boolean(val.crossesMidnight) || startClockMin > endClockMin
      const durationMinutes = calculateTimeRangeMinutes({
        start: val.start,
        end: val.end,
        crossesMidnight,
      })

      const startMinutes = clockToMinutesSinceBoundary(startClockMin, dayBoundaryMinutes)
      const endMinutes = startMinutes + durationMinutes
      const midpointMinutes = startMinutes + durationMinutes / 2

      sessions.push({
        id: `${ans.date}:${ans.questionId}:${ans.instance ?? 0}:${ans.partId}`,
        date: ans.date,
        questionId: ans.questionId,
        questionLabel: question?.label || 'Question',
        partId: ans.partId,
        partLabel: part.label || 'When',
        instance: ans.instance ?? 0,
        repeats: Boolean(question?.repeats),
        startClock: val.start,
        endClock: val.end,
        crossesMidnight,
        durationMinutes,
        startMinutes,
        endMinutes,
        midpointMinutes,
        partValues: { ...partValues },
        itemIds,
      })
    }
  }

  sessions.sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      a.startMinutes - b.startMinutes ||
      a.questionId.localeCompare(b.questionId) ||
      a.instance - b.instance
  )

  return sessions
}

/**
 * Measures start-time spread (standard deviation in minutes after day boundary).
 */
export function calculateStartRegularity(startMinutesList: number[]): {
  stdDevMinutes: number | null
  label: string
} {
  if (startMinutesList.length < 2) {
    return { stdDevMinutes: null, label: 'Too few sessions' }
  }
  const mean = startMinutesList.reduce((acc, v) => acc + v, 0) / startMinutesList.length
  const variance =
    startMinutesList.reduce((acc, v) => acc + (v - mean) * (v - mean), 0) /
    startMinutesList.length
  const stdDev = Math.round(Math.sqrt(variance))

  if (stdDev <= 20) return { stdDevMinutes: stdDev, label: 'Very steady' }
  if (stdDev <= 45) return { stdDevMinutes: stdDev, label: 'Steady' }
  if (stdDev <= 90) return { stdDevMinutes: stdDev, label: 'Moderate' }
  return { stdDevMinutes: stdDev, label: 'Variable' }
}

/**
 * Summarizes time-use trends, regularity, and day-by-day series for one time-range part.
 * Preserves every session in time order (Session 1, Session 2, ...) without averaging across sessions.
 */
export function summarizePartTimeUse(params: {
  sessions: SessionRecord[]
  part: Part
  questionLabel: string
  chapterDates: string[]
  dayBoundaryMinutes?: number
}): PartTimeUseSummary {
  const { sessions, part, questionLabel, chapterDates, dayBoundaryMinutes = 180 } = params
  const matching = sessions.filter((s) => s.partId === part.id)

  const byDate = new Map<string, SessionRecord[]>()
  for (const s of matching) {
    const arr = byDate.get(s.date) || []
    arr.push(s)
    byDate.set(s.date, arr)
  }

  for (const arr of byDate.values()) {
    arr.sort((a, b) => a.startMinutes - b.startMinutes || a.instance - b.instance)
  }

  const allDates =
    chapterDates.length > 0
      ? chapterDates
      : Array.from(new Set(matching.map((s) => s.date))).sort()

  const bySlot = new Map<number, SessionRecord[]>()

  const points: PartTimeDayPoint[] = allDates.map((date) => {
    const daySessions = byDate.get(date) || []
    if (daySessions.length === 0) {
      return {
        date,
        sessionCount: 0,
        totalMinutes: 0,
        sessions: [],
        startMinutes: null,
        endMinutes: null,
        midpointMinutes: null,
      }
    }

    const totalMinutes = daySessions.reduce((acc, s) => acc + s.durationMinutes, 0)
    const entries: PartTimeDaySessionEntry[] = daySessions.map((s, slotIndex) => {
      const slotList = bySlot.get(slotIndex) || []
      slotList.push(s)
      bySlot.set(slotIndex, slotList)
      return {
        slotIndex,
        startClock: s.startClock,
        endClock: s.endClock,
        durationMinutes: s.durationMinutes,
        startMinutes: s.startMinutes,
        endMinutes: s.endMinutes,
        midpointMinutes: s.midpointMinutes,
      }
    })

    const primary = entries[0]
    return {
      date,
      sessionCount: entries.length,
      totalMinutes,
      sessions: entries,
      startMinutes: primary.startMinutes,
      endMinutes: primary.endMinutes,
      midpointMinutes: primary.midpointMinutes,
    }
  })

  const sessionCount = matching.length
  const activeDays = byDate.size
  const totalMinutes = matching.reduce((acc, s) => acc + s.durationMinutes, 0)
  const avgSessionMinutes = sessionCount > 0 ? Math.round(totalMinutes / sessionCount) : 0
  const avgMinutesPerActiveDay = activeDays > 0 ? Math.round(totalMinutes / activeDays) : 0
  const longestSessionMinutes =
    matching.length > 0 ? Math.max(...matching.map((s) => s.durationMinutes)) : 0

  const slotSummaries: PartTimeSlotSummary[] = Array.from(bySlot.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([slotIndex, slotSessions]) => {
      const starts = slotSessions.map((s) => s.startMinutes)
      const ends = slotSessions.map((s) => s.endMinutes)
      const mids = slotSessions.map((s) => s.midpointMinutes)
      const reg = calculateStartRegularity(starts)
      return {
        slotIndex,
        sessionCount: slotSessions.length,
        meanStartMinutes: Math.round(starts.reduce((a, b) => a + b, 0) / starts.length),
        meanEndMinutes: Math.round(ends.reduce((a, b) => a + b, 0) / ends.length),
        meanMidpointMinutes: Math.round(mids.reduce((a, b) => a + b, 0) / mids.length),
        startSpreadMinutes: reg.stdDevMinutes,
        regularityLabel: reg.label,
      }
    })

  const primarySlot = slotSummaries[0]
  return {
    partId: part.id,
    questionId: part.questionId,
    questionLabel,
    partLabel: part.label,
    boundaryMinutes: dayBoundaryMinutes,
    sessionCount,
    activeDays,
    totalMinutes,
    avgSessionMinutes,
    avgMinutesPerActiveDay,
    longestSessionMinutes,
    slotSummaries,
    meanStartMinutes: primarySlot?.meanStartMinutes ?? null,
    meanEndMinutes: primarySlot?.meanEndMinutes ?? null,
    meanMidpointMinutes: primarySlot?.meanMidpointMinutes ?? null,
    startSpreadMinutes: primarySlot?.startSpreadMinutes ?? null,
    regularityLabel: primarySlot?.regularityLabel ?? 'Too few sessions',
    points,
  }
}

/**
 * Splits a [startAfterBoundary, endAfterBoundary] span into wrapped [0, 1440] arcs
 * for rendering on a 24-hour polar clock or day-line row.
 */
export function clipIntervalToBoundaryDay(
  startMin: number,
  endMin: number
): Array<{ startMin: number; endMin: number }> {
  const dur = endMin - startMin
  if (dur <= 0) return []
  if (dur >= 1440) return [{ startMin: 0, endMin: 1440 }]

  const s = ((startMin % 1440) + 1440) % 1440
  const e = s + dur
  if (e <= 1440) {
    return [{ startMin: s, endMin: e }]
  }
  return [
    { startMin: s, endMin: 1440 },
    { startMin: 0, endMin: e - 1440 },
  ]
}

/**
 * Builds typical-day polar clock arcs per (time-range part, within-day session slot).
 * Never averages disjoint slots (e.g. night sleep + morning nap stay separate blocks).
 */
export function buildTypicalClockBlocks(params: {
  sessions: SessionRecord[]
  timeRangeParts: Array<{ part: Part; questionLabel: string }>
}): TypicalPartClockBlock[] {
  const { sessions, timeRangeParts } = params
  const blocks: TypicalPartClockBlock[] = []
  const colorMap = buildTimeRangeColorMap(timeRangeParts.map((t) => t.part))

  timeRangeParts.forEach(({ part, questionLabel }, idx) => {
    const partSessions = sessions.filter((s) => s.partId === part.id)
    if (partSessions.length === 0) return

    const byDate = new Map<string, SessionRecord[]>()
    for (const s of partSessions) {
      const arr = byDate.get(s.date) || []
      arr.push(s)
      byDate.set(s.date, arr)
    }

    const bySlot = new Map<number, SessionRecord[]>()
    for (const dayArr of byDate.values()) {
      dayArr.sort((a, b) => a.startMinutes - b.startMinutes || a.instance - b.instance)
      dayArr.forEach((s, slotIndex) => {
        const slotList = bySlot.get(slotIndex) || []
        slotList.push(s)
        bySlot.set(slotIndex, slotList)
      })
    }

    const colorIndex = colorMap.get(part.id) ?? idx
    const multiSlot = bySlot.size > 1

    for (const [slotIndex, slotSessions] of Array.from(bySlot.entries()).sort((a, b) => a[0] - b[0])) {
      const totalMinutes = slotSessions.reduce((acc, s) => acc + s.durationMinutes, 0)
      const meanStart = Math.round(
        slotSessions.reduce((acc, s) => acc + s.startMinutes, 0) / slotSessions.length
      )
      const meanEnd = Math.round(
        slotSessions.reduce((acc, s) => acc + s.endMinutes, 0) / slotSessions.length
      )
      const { stdDevMinutes } = calculateStartRegularity(slotSessions.map((s) => s.startMinutes))

      blocks.push({
        partId: part.id,
        questionId: part.questionId,
        questionLabel,
        partLabel: multiSlot ? `${part.label} (${slotIndex + 1})` : part.label,
        slotIndex,
        colorIndex,
        sessionCount: slotSessions.length,
        totalMinutes,
        meanStartMinutes: meanStart,
        meanEndMinutes: meanEnd,
        startSpreadMinutes: stdDevMinutes,
        typicalArcs: clipIntervalToBoundaryDay(meanStart, meanEnd),
      })
    }
  })

  return blocks
}
