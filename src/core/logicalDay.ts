/**
 * Logical day and time calculation utilities.
 *
 * Rules (architecture section 14):
 * - Day starts at boundary (default 03:00, editable independently of Day Review window).
 * - If local time < boundary, entry belongs to the PREVIOUS calendar date.
 * - Backfill: any past day from the open chapter's start date up to yesterday.
 */

export interface FormWindowHours {
  startHour: number // e.g. 21
  endHour: number // e.g. 3
}

export const DEFAULT_WINDOW: FormWindowHours = {
  startHour: 21,
  endHour: 3,
}

/**
 * Returns the IANA time zone of the current environment.
 */
export function getLocalTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

/**
 * Formats a Date object as YYYY-MM-DD.
 */
export function formatDate(date: Date): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Parses a YYYY-MM-DD string into a Date at local midnight.
 */
export function parseDate(dateStr: string): Date {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d, 12, 0, 0, 0)
}

/**
 * Adds N days to a YYYY-MM-DD date string.
 */
export function addDays(dateStr: string, days: number): string {
  const d = parseDate(dateStr)
  d.setDate(d.getDate() + days)
  return formatDate(d)
}

/**
 * Returns every calendar date from `startDate` through `endDate` (inclusive, capped safely).
 */
export function listDaysBetween(startDate: string, endDate: string): string[] {
  if (!startDate || !endDate || startDate > endDate) return []
  const out: string[] = []
  let cur = startDate
  for (let i = 0; i < 4000 && cur <= endDate; i++) {
    out.push(cur)
    cur = addDays(cur, 1)
  }
  return out
}

/**
 * Converts an integer hour or HH:mm string to minutes since midnight.
 */
function timeToMinutes(value: number | string): number {
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) return 0
    return Math.max(0, Math.min(24 * 60, Math.floor(value) * 60))
  }
  const [hStr, mStr] = value.trim().split(':')
  const h = parseInt(hStr, 10)
  const m = parseInt(mStr ?? '0', 10)
  if (isNaN(h) || h < 0 || h > 23) return 0
  const safeM = isNaN(m) || m < 0 || m > 59 ? 0 : m
  return h * 60 + safeM
}

/**
 * Calculates the logical date for a given instant and time zone.
 * For cross-midnight windows (e.g. 21:00 to 03:00), times before windowEnd
 * belong to the previous calendar day. Same-day windows stay on the calendar day.
 */
export function logicalDate(
  instant: Date | number,
  _tz?: string,
  windowEnd: number | string = DEFAULT_WINDOW.endHour,
  windowStart?: number | string
): string {
  const d = typeof instant === 'number' ? new Date(instant) : new Date(instant.getTime())
  const currentMinutes = d.getHours() * 60 + d.getMinutes()
  const endMinutes = timeToMinutes(windowEnd)

  const crossesMidnight =
    windowStart === undefined ? true : timeToMinutes(windowStart) > endMinutes

  if (crossesMidnight && currentMinutes < endMinutes) {
    // Falls into the previous calendar date's window
    d.setDate(d.getDate() - 1)
  }

  return formatDate(d)
}

/**
 * Calculates the logical date using an independent `dayStartsAt` boundary (v3 section 14.4).
 * Changing the Day Review window never affects this calculation.
 */
export function logicalDateFromBoundary(
  instant: Date | number,
  dayStartsAt: number | string = DEFAULT_WINDOW.endHour
): string {
  const d = typeof instant === 'number' ? new Date(instant) : new Date(instant.getTime())
  const currentMinutes = d.getHours() * 60 + d.getMinutes()
  const boundaryMinutes = timeToMinutes(dayStartsAt)

  if (currentMinutes < boundaryMinutes) {
    d.setDate(d.getDate() - 1)
  }

  return formatDate(d)
}

/**
 * Checks whether the Day Review window is open at `instant` (supports optional 24/7 mode).
 */
export function isDayReviewWindowOpen(
  instant: Date | number,
  windowStart: number | string = DEFAULT_WINDOW.startHour,
  windowEnd: number | string = DEFAULT_WINDOW.endHour,
  alwaysOpen = false
): boolean {
  if (alwaysOpen) return true
  return isWindowOpen(instant, windowStart, windowEnd)
}

/**
 * Validates that `dayReviewTo` does not cross `dayStartsAt` when the review window crosses midnight
 * or starts after midnight before `dayStartsAt`.
 */
export function isDayReviewEndValidForBoundary(
  dayReviewFrom: string,
  dayReviewTo: string,
  dayStartsAt: string
): boolean {
  const fromMin = timeToMinutes(dayReviewFrom)
  const toMin = timeToMinutes(dayReviewTo)
  const startMin = timeToMinutes(dayStartsAt)

  // If the review window crosses midnight (e.g. 21:00 -> 03:00), its close time must not pass dayStartsAt
  if (fromMin > toMin) {
    return toMin <= startMin
  }
  // If both from/to are in the early morning before/around dayStartsAt, toMin must still stay <= dayStartsAt
  if (fromMin < startMin && toMin > startMin) {
    return false
  }
  return true
}

/**
 * Checks whether the nightly diary form window is currently open.
 * Supports integer hours or HH:mm strings. For cross-midnight windows
 * (start > end), open when time >= start OR time < end. For same-day
 * windows (start <= end), open when time >= start AND time < end (with
 * '23:59' inclusive through the end of the day).
 */
export function isWindowOpen(
  instant: Date | number,
  windowStart: number | string = DEFAULT_WINDOW.startHour,
  windowEnd: number | string = DEFAULT_WINDOW.endHour
): boolean {
  const d = typeof instant === 'number' ? new Date(instant) : instant
  const currentMinutes = d.getHours() * 60 + d.getMinutes()
  const startMinutes = timeToMinutes(windowStart)
  const rawEndMinutes = timeToMinutes(windowEnd)
  const endMinutes =
    typeof windowEnd === 'string' && windowEnd.trim() === '23:59' ? 24 * 60 : rawEndMinutes

  if (startMinutes > endMinutes) {
    // Window spans across midnight (e.g. 21:00 to 03:00)
    return currentMinutes >= startMinutes || currentMinutes < endMinutes
  } else {
    // Window within the same calendar day (e.g. 00:00 to 23:59 or 18:00 to 23:00)
    return currentMinutes >= startMinutes && currentMinutes < endMinutes
  }
}

/**
 * Determines whether a target date is eligible for backfill under v3 rules (architecture 14.5):
 * any past day from the open chapter's start date up to yesterday (no 3-day cap).
 */
export function canBackfill(
  targetDate: string,
  todayLogicalDate: string,
  chapterStartDate: string,
  chapterPlannedEndDate?: string
): boolean {
  // Must be strictly before today
  if (targetDate >= todayLogicalDate) return false

  // Must not be earlier than chapter start
  if (targetDate < chapterStartDate) return false

  // Must not exceed planned chapter end date if provided
  if (chapterPlannedEndDate && targetDate > chapterPlannedEndDate) return false

  return true
}

/**
 * Calculates duration in minutes for a time range, supporting midnight crossing.
 */
export function calculateMinutes(start: string, end: string, crossesMidnight: boolean): number {
  const [sh, sm] = start.split(':').map(Number)
  const [eh, em] = end.split(':').map(Number)

  const startMinutes = sh * 60 + sm
  let endMinutes = eh * 60 + em

  if (crossesMidnight || endMinutes < startMinutes) {
    endMinutes += 24 * 60
  }

  return Math.max(0, endMinutes - startMinutes)
}

/**
 * Returns milliseconds from `now` until the next local day-change boundary (`windowEnd`),
 * safely bounded for browser `setTimeout` scheduling.
 */
export function msUntilNextLogicalDayBoundary(
  now: Date,
  windowEnd: number | string = DEFAULT_WINDOW.endHour
): number {
  const endMins = timeToMinutes(windowEnd)
  const targetH = Math.floor(endMins / 60) % 24
  const targetM = endMins % 60
  const next = new Date(now.getTime())
  next.setHours(targetH, targetM, 0, 250)
  if (next.getTime() <= now.getTime()) {
    next.setDate(next.getDate() + 1)
  }
  const diff = next.getTime() - now.getTime()
  return Math.max(250, Math.min(diff, 2_147_483_647))
}
