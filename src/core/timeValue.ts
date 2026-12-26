export type TimeAnchor = 'startsOnDay' | 'endsOnDay'

export const DEFAULT_TIME_ANCHOR: TimeAnchor = 'endsOnDay'
export const DIAL_SNAP_MINUTES = 10

/**
 * Unified v3 TimeValue (Pass A / A1.1):
 * - Point: { start }
 * - Range: { start, end } where end is 1..1439 min after start
 * - Duration only: { durationMin } where durationMin is 1..1439
 * `start` and `end` are local wall-clock strings `YYYY-MM-DDTHH:mm`.
 */
export interface TimeValue {
  start?: string
  end?: string
  durationMin?: number
}

export type TimeValueShape = 'empty' | 'point' | 'duration' | 'range'

export interface DerivedTimeValue {
  shape: TimeValueShape
  start?: string
  end?: string
  durationMin?: number
  startDate?: string
  endDate?: string
  startClock?: string
  endClock?: string
}

export interface ParsedLocalDateTime {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  date: string
  hhmm: string
  clockMin: number
}

export interface ResolvePicksInput {
  start: number | string
  end?: number | string
}

export type TimeMigrationRule =
  | 'already_v2'
  | 'start_eq_end_to_point'
  | 'start_end_to_range'
  | 'start_dur_to_range'
  | 'end_dur_to_range'
  | 'lone_end_to_point'
  | 'lone_start_to_point'
  | 'at_to_point'
  | 'duration_only'
  | 'unconvertible'

export interface TimeMigrationResult {
  value: TimeValue | null
  rule: TimeMigrationRule
  lossy?: boolean
  unconvertible?: boolean
}

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/
const LOCAL_DT_RE = /^(\d{4})-(\d{2})-(\d{2})T([01]\d|2[0-3]):([0-5]\d)$/
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const DAY_ABBREVS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const
const ALLOWED_TIME_KEYS = new Set(['start', 'end', 'durationMin'])

export function parseHHMMToMinutes(value: string | undefined | null): number | null {
  if (typeof value !== 'string') return null
  const match = HHMM_RE.exec(value.trim())
  if (!match) return null
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10)
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440
  const h = Math.floor(norm / 60)
  const m = norm % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function snapClockMinutes(totalMinutes: number, snapMinutes = DIAL_SNAP_MINUTES): number {
  const step = Math.max(1, Math.min(60, Math.round(snapMinutes)))
  const norm = ((totalMinutes % 1440) + 1440) % 1440
  if (step <= 1) return Math.round(norm) % 1440
  return (Math.round(norm / step) * step) % 1440
}

export function clockwiseMinutes(fromMin: number, toMin: number): number {
  const a = ((Math.round(fromMin) % 1440) + 1440) % 1440
  const b = ((Math.round(toMin) % 1440) + 1440) % 1440
  return ((b - a) % 1440 + 1440) % 1440
}

export function parseLocalDateTime(value: string | undefined | null): ParsedLocalDateTime | null {
  if (typeof value !== 'string') return null
  const match = LOCAL_DT_RE.exec(value.trim())
  if (!match) return null
  const year = parseInt(match[1], 10)
  const month = parseInt(match[2], 10)
  const day = parseInt(match[3], 10)
  const hour = parseInt(match[4], 10)
  const minute = parseInt(match[5], 10)
  const check = new Date(Date.UTC(year, month - 1, day, hour, minute))
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month - 1 ||
    check.getUTCDate() !== day
  ) {
    return null
  }
  const date = `${match[1]}-${match[2]}-${match[3]}`
  const hhmm = `${match[4]}:${match[5]}`
  return { year, month, day, hour, minute, date, hhmm, clockMin: hour * 60 + minute }
}

function toWallClockMs(parsed: ParsedLocalDateTime): number {
  return Date.UTC(parsed.year, parsed.month - 1, parsed.day, parsed.hour, parsed.minute)
}

function formatWallClockMs(ms: number): string {
  const d = new Date(ms)
  const y = String(d.getUTCFullYear()).padStart(4, '0')
  const m = String(d.getUTCMonth() + 1).padStart(2, '0')
  const day = String(d.getUTCDate()).padStart(2, '0')
  const hh = String(d.getUTCHours()).padStart(2, '0')
  const mm = String(d.getUTCMinutes()).padStart(2, '0')
  return `${y}-${m}-${day}T${hh}:${mm}`
}

export function makeLocalDateTime(entryDate: string, clockMinutes = 0): string {
  const match = DATE_RE.exec(entryDate.trim())
  if (!match) {
    throw new Error(`Invalid date string: ${entryDate}`)
  }
  const year = parseInt(match[1], 10)
  const month = parseInt(match[2], 10)
  const day = parseInt(match[3], 10)
  const baseMs = Date.UTC(year, month - 1, day, 0, 0) + Math.round(clockMinutes) * 60_000
  return formatWallClockMs(baseMs)
}

export function addMinutesToLocalDateTime(dt: string, deltaMinutes: number): string {
  const parsed = parseLocalDateTime(dt)
  if (!parsed) {
    throw new Error(`Invalid local datetime: ${dt}`)
  }
  return formatWallClockMs(toWallClockMs(parsed) + Math.round(deltaMinutes) * 60_000)
}

export function diffLocalDateTimeMinutes(
  startDt: string | undefined | null,
  endDt: string | undefined | null
): number | null {
  const s = parseLocalDateTime(startDt)
  const e = parseLocalDateTime(endDt)
  if (!s || !e) return null
  return Math.round((toWallClockMs(e) - toWallClockMs(s)) / 60_000)
}

export function getWeekdayAbbrevForDate(dateStr: string): string {
  const match = DATE_RE.exec(dateStr.trim())
  if (!match) return ''
  const dt = new Date(
    Date.UTC(parseInt(match[1], 10), parseInt(match[2], 10) - 1, parseInt(match[3], 10))
  )
  return DAY_ABBREVS[dt.getUTCDay()] ?? ''
}

function resolvePickMinute(pick: number | string): number {
  if (typeof pick === 'number') {
    return ((Math.round(pick) % 1440) + 1440) % 1440
  }
  const parsedDt = parseLocalDateTime(pick)
  if (parsedDt) return parsedDt.clockMin
  const parsedHhmm = parseHHMMToMinutes(pick)
  if (parsedHhmm !== null) return parsedHhmm
  throw new Error(`Invalid time pick: ${String(pick)}`)
}

/**
 * Turns dial picks into absolute local wall-clock datetimes (Pass A / A1.3).
 * Cross-midnight ranges stay inside the logical day when Le >= Ls, and consult
 * `anchor` only when the range crosses `dayStartMin` (`Le < Ls`).
 */
export function resolvePicks(
  entryDate: string,
  dayStartMin: number,
  picks: ResolvePicksInput,
  anchor: TimeAnchor = DEFAULT_TIME_ANCHOR
): TimeValue {
  const boundary = ((Math.round(dayStartMin) % 1440) + 1440) % 1440
  const base = makeLocalDateTime(entryDate, boundary)
  const offsetFromBoundary = (m: number) => ((m - boundary) % 1440 + 1440) % 1440

  const s = resolvePickMinute(picks.start)
  const ls = offsetFromBoundary(s)

  if (picks.end === undefined) {
    return { start: addMinutesToLocalDateTime(base, ls) }
  }

  const e = resolvePickMinute(picks.end)
  const d = clockwiseMinutes(s, e)
  if (d === 0) {
    return { start: addMinutesToLocalDateTime(base, ls) }
  }

  const le = offsetFromBoundary(e)
  if (le >= ls) {
    const start = addMinutesToLocalDateTime(base, ls)
    return { start, end: addMinutesToLocalDateTime(start, d) }
  }

  if (anchor === 'startsOnDay') {
    const start = addMinutesToLocalDateTime(base, ls)
    return { start, end: addMinutesToLocalDateTime(start, d) }
  }

  const end = addMinutesToLocalDateTime(base, le)
  return { start: addMinutesToLocalDateTime(end, -d), end }
}

/**
 * Editing the end handle keeps the stored start and adjusts end clockwise.
 */
export function updateRangeEnd(startDt: string, newEndClockMin: number): TimeValue {
  const s = parseLocalDateTime(startDt)
  if (!s) {
    throw new Error(`Invalid start datetime: ${startDt}`)
  }
  const d = clockwiseMinutes(s.clockMin, newEndClockMin)
  if (d === 0) {
    return { start: s.date + 'T' + s.hhmm }
  }
  const start = `${s.date}T${s.hhmm}`
  return { start, end: addMinutesToLocalDateTime(start, d) }
}

/**
 * Editing the start handle keeps the stored end and adjusts start counter-clockwise.
 */
export function updateRangeStart(newStartClockMin: number, endDt: string): TimeValue {
  const e = parseLocalDateTime(endDt)
  if (!e) {
    throw new Error(`Invalid end datetime: ${endDt}`)
  }
  const d = clockwiseMinutes(newStartClockMin, e.clockMin)
  const end = `${e.date}T${e.hhmm}`
  if (d === 0) {
    return { start: end }
  }
  return { start: addMinutesToLocalDateTime(end, -d), end }
}

/**
 * Returns [yesterday, entryDate, tomorrow] calendar dates for manual time-day selection.
 */
export function getAllowedTimeDates(entryDate: string): [string, string, string] {
  return [
    makeLocalDateTime(entryDate, -1440).slice(0, 10),
    entryDate,
    makeLocalDateTime(entryDate, 1440).slice(0, 10),
  ]
}

/**
 * Manually moves the start or end calendar date of a TimeValue to `chosenDate`,
 * restricted strictly to `allowedDates` ([yesterday, entryDate, tomorrow]).
 * Returns null if `chosenDate` is outside `allowedDates` or cannot form a valid 1..1439m range.
 */
export function applyDayToTimeValue(
  current: TimeValue | null | undefined,
  target: 'start' | 'end',
  chosenDate: string,
  allowedDates: readonly [string, string, string],
  fallbackStartClock = '09:00'
): TimeValue | null {
  if (!DATE_RE.test(chosenDate) || !allowedDates.includes(chosenDate)) {
    return null
  }
  const allowedSet = new Set(allowedDates)
  const derived = deriveTimeValue(current)

  if (target === 'start') {
    const fallbackMins = parseHHMMToMinutes(fallbackStartClock)
    const startHhmm =
      derived.startClock ??
      (fallbackMins !== null ? formatMinutesToHHMM(fallbackMins) : '09:00')
    const nextStart = `${chosenDate}T${startHhmm}`
    if (!parseLocalDateTime(nextStart)) return null

    if (derived.shape === 'range' && derived.end) {
      const directDiff = diffLocalDateTimeMinutes(nextStart, derived.end)
      if (directDiff !== null && directDiff >= 1 && directDiff <= 1439) {
        return { start: nextStart, end: derived.end }
      }
      const endParsed = parseLocalDateTime(derived.end)
      if (!endParsed) return null
      const shifted = updateRangeEnd(nextStart, endParsed.clockMin)
      const shiftedEndParsed = parseLocalDateTime(shifted.end)
      if (shifted.end && shiftedEndParsed && allowedSet.has(shiftedEndParsed.date)) {
        return shifted
      }
      return null
    }

    if (derived.shape === 'duration' && derived.durationMin !== undefined) {
      const nextEnd = addMinutesToLocalDateTime(nextStart, derived.durationMin)
      const nextEndParsed = parseLocalDateTime(nextEnd)
      if (!nextEndParsed || !allowedSet.has(nextEndParsed.date)) {
        return null
      }
      return { start: nextStart, end: nextEnd }
    }

    return { start: nextStart }
  }

  if (!derived.start) return null
  const endHhmm = derived.endClock ?? derived.startClock ?? '09:00'
  const nextEnd = `${chosenDate}T${endHhmm}`
  const diff = diffLocalDateTimeMinutes(derived.start, nextEnd)
  if (diff === null || diff < 1 || diff > 1439) {
    return null
  }
  return { start: derived.start, end: nextEnd }
}

/**
 * Applies a typed/valid duration (1..1439) to a TimeValue:
 * with start -> { start, end = start + duration }, without start -> { durationMin }.
 */
export function applyDurationToTimeValue(
  current: TimeValue | null | undefined,
  durationMin: number
): TimeValue {
  const d = Math.round(durationMin)
  if (!Number.isInteger(d) || d < 1 || d > 1439) {
    throw new Error(`Invalid duration minutes: ${durationMin}`)
  }
  const derived = deriveTimeValue(current)
  if (derived.start) {
    return { start: derived.start, end: addMinutesToLocalDateTime(derived.start, d) }
  }
  return { durationMin: d }
}

/**
 * Sets exact current local minute (`Now`, not snapped) per Pass A / A1.5 rules:
 * - empty -> point at now
 * - duration only -> start = now, end = start + durationMin
 * - point (start only) -> end = clockwise now from start (ignored if equal to start)
 * - range (start & end) -> replaces end with clockwise now from start (ignored if equal to start)
 */
export function applyNowToTimeValue(
  current: TimeValue | null | undefined,
  entryDate: string,
  anchor: TimeAnchor = DEFAULT_TIME_ANCHOR,
  now: Date = new Date(),
  dayStartMin = 180
): TimeValue | null {
  const nowMin = now.getHours() * 60 + now.getMinutes()
  const derived = deriveTimeValue(current)

  if (derived.shape === 'empty') {
    return resolvePicks(entryDate, dayStartMin, { start: nowMin }, anchor)
  }

  if (derived.shape === 'duration' && derived.durationMin !== undefined) {
    const pt = resolvePicks(entryDate, dayStartMin, { start: nowMin }, anchor)
    return {
      start: pt.start!,
      end: addMinutesToLocalDateTime(pt.start!, derived.durationMin),
    }
  }

  if (derived.start) {
    const parsedStart = parseLocalDateTime(derived.start)
    if (!parsedStart) return current ?? null
    const d = clockwiseMinutes(parsedStart.clockMin, nowMin)
    if (d === 0) {
      return current ?? null
    }
    return {
      start: derived.start,
      end: addMinutesToLocalDateTime(derived.start, d),
    }
  }

  return resolvePicks(entryDate, dayStartMin, { start: nowMin }, anchor)
}

/**
 * Parses natural duration inputs (Pass A / A1.6):
 * - 1-2 digits -> minutes ("45" -> 45, "5" -> 5)
 * - 3 digits -> H MM ("210" -> 130, "120" -> 80)
 * - 4 digits -> HH MM ("2100" -> 1260, "0130" -> 90)
 * - decimal with '.' or ',' -> decimal hours ("3.5" -> 210, ".5" -> 30)
 * - explicit units: "2:10", "2h10", "2h 10m", "2h", "45m", "90m"
 * Rejects >= 60 minutes without `m` suffix (e.g. "275"), empty, text, <= 0, or >= 1440.
 */
export function parseDuration(text: string | undefined | null): number | null {
  if (typeof text !== 'string') return null
  const raw = text.trim().toLowerCase()
  if (!raw) return null

  const validate = (mins: number): number | null => {
    const rounded = Math.round(mins)
    if (!Number.isFinite(rounded) || rounded <= 0 || rounded >= 1440) return null
    return rounded
  }

  // H:MM (e.g. 2:10, 0:45)
  const colonMatch = /^(\d{1,2})\s*:\s*(\d{1,2})$/.exec(raw)
  if (colonMatch) {
    const h = parseInt(colonMatch[1], 10)
    const m = parseInt(colonMatch[2], 10)
    if (m >= 60) return null
    return validate(h * 60 + m)
  }

  // Hours and/or minutes with unit suffixes (e.g. "2h", "2 h", "2h10", "2h 10m", "1 h 30 min")
  const hmMatch =
    /^(\d+)\s*h(?:ours?|rs?)?\s*(?:(\d+)\s*(?:m(?:in(?:utes?|s)?)?)?)?$/.exec(raw)
  if (hmMatch) {
    const h = parseInt(hmMatch[1], 10)
    const mStr = hmMatch[2]
    if (mStr === undefined) {
      return validate(h * 60)
    }
    const m = parseInt(mStr, 10)
    if (m >= 60) return null
    return validate(h * 60 + m)
  }

  // Decimal hours with optional 'h' (e.g. "3.5", "3,5", ".5", "1.25", "2.5h")
  const decMatch = /^((?:\d+[.,]\d+)|(?:[.,]\d+))\s*(?:h(?:ours?|rs?)?)?$/.exec(raw)
  if (decMatch) {
    const hours = parseFloat(decMatch[1].replace(',', '.'))
    if (!Number.isFinite(hours)) return null
    return validate(hours * 60)
  }

  // Explicit minutes suffix (e.g. "45m", "90m", "90 min")
  const mOnlyMatch = /^(\d+)\s*m(?:in(?:utes?|s)?)?$/.exec(raw)
  if (mOnlyMatch) {
    return validate(parseInt(mOnlyMatch[1], 10))
  }

  // Bare digits
  if (/^\d+$/.test(raw)) {
    if (raw.length <= 2) {
      return validate(parseInt(raw, 10))
    }
    if (raw.length === 3) {
      const h = parseInt(raw[0], 10)
      const m = parseInt(raw.slice(1), 10)
      if (m >= 60) return null
      return validate(h * 60 + m)
    }
    if (raw.length === 4) {
      const h = parseInt(raw.slice(0, 2), 10)
      const m = parseInt(raw.slice(2), 10)
      if (m >= 60) return null
      return validate(h * 60 + m)
    }
    return null
  }

  return null
}

/**
 * Formats duration omitting zero parts everywhere (e.g. "2 h", "1 h 30 min", "45 min").
 */
export function formatDuration(minutes: number): string {
  const total = Math.round(minutes)
  if (!Number.isFinite(total) || total <= 0) return ''
  const h = Math.floor(total / 60)
  const m = total % 60
  if (h > 0 && m > 0) return `${h} h ${m} min`
  if (h > 0) return `${h} h`
  return `${m} min`
}

export function formatDialHourLabel(hour: number, timeFormat: '12h' | '24h' = '12h'): string {
  const norm = ((Math.round(hour) % 24) + 24) % 24
  if (timeFormat === '24h') return String(norm)
  if (norm === 0) return '12 AM'
  if (norm < 12) return `${norm} AM`
  if (norm === 12) return '12 PM'
  return `${norm - 12} PM`
}

export function formatClockByPreference(hhmm: string, timeFormat: '12h' | '24h' = '12h'): string {
  const match = HHMM_RE.exec(hhmm.trim())
  if (!match) return hhmm
  const h24 = parseInt(match[1], 10)
  const mStr = match[2]
  if (timeFormat === '24h') {
    return `${String(h24).padStart(2, '0')}:${mStr}`
  }
  const period = h24 >= 12 ? 'PM' : 'AM'
  const h12 = h24 % 12 || 12
  return `${h12}:${mStr} ${period}`
}

export function formatLocalDateTimeDisplay(
  dt: string,
  timeFormat: '12h' | '24h' = '12h',
  includeWeekday = false
): string {
  const parsed = parseLocalDateTime(dt)
  if (!parsed) return dt
  const clock = formatClockByPreference(parsed.hhmm, timeFormat)
  if (!includeWeekday) return clock
  const day = getWeekdayAbbrevForDate(parsed.date)
  return day ? `${day} ${clock}` : clock
}

/**
 * Validates that a value strictly conforms to one of the 3 v3 TimeValue shapes.
 */
export function isValidTimeValue(val: unknown): val is TimeValue {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return false
  const obj = val as Record<string, unknown>
  for (const key of Object.keys(obj)) {
    if (!ALLOWED_TIME_KEYS.has(key) && obj[key] !== undefined) return false
  }

  const hasStart = obj.start !== undefined
  const hasEnd = obj.end !== undefined
  const hasDur = obj.durationMin !== undefined

  if (!hasStart && hasEnd) return false

  if (hasStart && hasEnd) {
    if (hasDur) return false
    const diff = diffLocalDateTimeMinutes(obj.start as string, obj.end as string)
    return diff !== null && diff >= 1 && diff <= 1439
  }

  if (hasStart) {
    if (hasDur) return false
    return parseLocalDateTime(obj.start as string) !== null
  }

  if (hasDur) {
    const dur = obj.durationMin
    return typeof dur === 'number' && Number.isInteger(dur) && dur >= 1 && dur <= 1439
  }

  return false
}

/**
 * Derives normalized presentation details for a TimeValue without mutating it.
 * Invalid values (e.g. end without start, start === end, duration <= 0 or >= 1440) return 'empty'.
 */
export function deriveTimeValue(val: TimeValue | null | undefined): DerivedTimeValue {
  if (!val || typeof val !== 'object') {
    return { shape: 'empty' }
  }

  const startParsed = parseLocalDateTime(val.start)
  const endParsed = parseLocalDateTime(val.end)
  const dur =
    typeof val.durationMin === 'number' &&
    Number.isInteger(val.durationMin) &&
    val.durationMin >= 1 &&
    val.durationMin <= 1439
      ? val.durationMin
      : null

  if (val.end !== undefined && !startParsed) {
    return { shape: 'empty' }
  }

  if (startParsed && endParsed) {
    if (val.durationMin !== undefined) return { shape: 'empty' }
    const diff = Math.round((toWallClockMs(endParsed) - toWallClockMs(startParsed)) / 60_000)
    if (diff < 1 || diff > 1439) {
      return { shape: 'empty' }
    }
    return {
      shape: 'range',
      start: `${startParsed.date}T${startParsed.hhmm}`,
      end: `${endParsed.date}T${endParsed.hhmm}`,
      durationMin: diff,
      startDate: startParsed.date,
      endDate: endParsed.date,
      startClock: startParsed.hhmm,
      endClock: endParsed.hhmm,
    }
  }

  if (startParsed && val.end === undefined && val.durationMin === undefined) {
    return {
      shape: 'point',
      start: `${startParsed.date}T${startParsed.hhmm}`,
      startDate: startParsed.date,
      startClock: startParsed.hhmm,
    }
  }

  if (!val.start && !val.end && dur !== null) {
    return {
      shape: 'duration',
      durationMin: dur,
    }
  }

  return { shape: 'empty' }
}

/**
 * Formats a TimeValue as a summary/chip string per A1.5 & A1.7:
 * - point: "9:00 PM" (or "Mon 9:00 PM" if showWeekdays)
 * - range: "9:00 PM – 6:00 AM (9 h)" (shows weekday on both when dates differ if autoWeekdays/showWeekdays)
 * - duration: "1 h 30 min"
 */
export function formatTimeValueDisplay(
  val: TimeValue | null | undefined,
  timeFormat: '12h' | '24h' = '12h',
  options: { includeWeekdays?: 'never' | 'differentDates' | 'always' } = {}
): string {
  const d = deriveTimeValue(val)
  if (d.shape === 'empty') return ''
  if (d.shape === 'duration' && d.durationMin !== undefined) {
    return formatDuration(d.durationMin)
  }
  const mode = options.includeWeekdays ?? 'never'
  if (d.shape === 'point' && d.start) {
    return formatLocalDateTimeDisplay(d.start, timeFormat, mode === 'always')
  }
  if (d.shape === 'range' && d.start && d.end && d.durationMin !== undefined) {
    const diffDates = d.startDate !== d.endDate
    const withDay = mode === 'always' || (mode === 'differentDates' && diffDates)
    const startLabel = formatLocalDateTimeDisplay(d.start, timeFormat, withDay)
    const endLabel = formatLocalDateTimeDisplay(d.end, timeFormat, withDay)
    return `${startLabel} – ${endLabel} (${formatDuration(d.durationMin)})`
  }
  return ''
}

/**
 * Extracts the earliest `start` (`YYYY-MM-DDTHH:mm`) from an entry's OWN time answers.
 * Ignores duration-only answers and non-time answer objects.
 */
export function extractEntryAtFromAnswers(
  ownAnswers: Array<{ value: unknown; deletedAt?: number }>
): string | undefined {
  let earliest: string | undefined
  for (const ans of ownAnswers) {
    if (ans.deletedAt) continue
    if (!ans.value || typeof ans.value !== 'object' || Array.isArray(ans.value)) continue
    const v = ans.value as Record<string, unknown>
    // Strict check so non-time values can never accidentally match
    if (v.start === undefined) continue
    if (!isValidTimeValue(v)) continue
    const derived = deriveTimeValue(v)
    if ((derived.shape === 'point' || derived.shape === 'range') && derived.start) {
      if (!earliest || derived.start < earliest) {
        earliest = derived.start
      }
    }
  }
  return earliest
}

/**
 * Converts a local datetime `YYYY-MM-DDTHH:mm` into signed minutes relative to
 * `entryDate` at `dayStartsAtMinutes`. Used to order and compare ranges across midnight
 * accurately (even when `start` falls on the previous calendar date under `endsOnDay`).
 */
export function getDateTimeLogicalOffsetMinutes(
  dt: string,
  entryDate: string,
  dayStartsAtMinutes = 180
): number | null {
  const parsed = parseLocalDateTime(dt)
  if (!parsed) return null
  if (!DATE_RE.test(entryDate.trim())) return null
  const boundary = ((Math.round(dayStartsAtMinutes) % 1440) + 1440) % 1440
  const base = parseLocalDateTime(makeLocalDateTime(entryDate, boundary))!
  return Math.round((toWallClockMs(parsed) - toWallClockMs(base)) / 60_000)
}

/**
 * Converts a clock time ('HH:mm') into minutes relative to `dayStartsAtMinutes`.
 */
export function toLogicalDayOffsetMinutes(
  hhmm: string,
  dayStartsAtMinutes = 180,
  options: { anchor?: TimeAnchor; isStartBeforeEnd?: boolean } = {}
): number | null {
  const clockMin = parseHHMMToMinutes(hhmm)
  if (clockMin === null) return null
  const b = ((Math.round(dayStartsAtMinutes) % 1440) + 1440) % 1440
  const forwardOffset = clockMin >= b ? clockMin - b : clockMin + (1440 - b)

  if (options.anchor === 'endsOnDay' && options.isStartBeforeEnd) {
    return forwardOffset - 1440
  }
  return forwardOffset
}

function circularClockDistanceMinutes(a: number, b: number): number {
  const diff = Math.abs((((a - b) % 1440) + 1440) % 1440)
  return Math.min(diff, 1440 - diff)
}

function isClockInWindowWithTolerance(clockMin: number, winStart: number, winEnd: number, tolMin: number): boolean {
  const c = ((clockMin % 1440) + 1440) % 1440
  const s = ((winStart % 1440) + 1440) % 1440
  const e = ((winEnd % 1440) + 1440) % 1440
  const span = ((e - s) % 1440 + 1440) % 1440
  const pos = ((c - s) % 1440 + 1440) % 1440
  if (pos <= span) return true
  return circularClockDistanceMinutes(c, s) <= tolMin || circularClockDistanceMinutes(c, e) <= tolMin
}

/**
 * Evaluates whether a logged time start/end offset meets a `window` target (`{ start, end, toleranceMin }`).
 * - Range logs compare both start and end clocks against target start/end within `toleranceMin`.
 * - Point logs check whether the logged clock falls inside `[target.start, target.end]` +/- `toleranceMin`.
 */
export function evaluateWindowTarget(params: {
  startOffsetMin: number | null | undefined
  endOffsetMin?: number | null
  windowStart: string
  windowEnd: string
  toleranceMin?: number
  dayStartsAtMinutes?: number
}): boolean | null {
  if (typeof params.startOffsetMin !== 'number' || !Number.isFinite(params.startOffsetMin)) {
    return null
  }
  const targetStart = parseHHMMToMinutes(params.windowStart)
  const targetEnd = parseHHMMToMinutes(params.windowEnd)
  if (targetStart === null || targetEnd === null) return null

  const boundary = ((Math.round(params.dayStartsAtMinutes ?? 180) % 1440) + 1440) % 1440
  const tol = Math.max(0, Math.round(params.toleranceMin ?? 0))
  const startClock = ((Math.round(params.startOffsetMin) + boundary) % 1440 + 1440) % 1440

  if (typeof params.endOffsetMin === 'number' && Number.isFinite(params.endOffsetMin)) {
    const endClock = ((Math.round(params.endOffsetMin) + boundary) % 1440 + 1440) % 1440
    return (
      circularClockDistanceMinutes(startClock, targetStart) <= tol &&
      circularClockDistanceMinutes(endClock, targetEnd) <= tol
    )
  }

  return isClockInWindowWithTolerance(startClock, targetStart, targetEnd, tol)
}

function parseClockOrDtToMinutes(val: unknown): number | null {
  if (typeof val !== 'string') return null
  const dt = parseLocalDateTime(val)
  if (dt) return dt.clockMin
  return parseHHMMToMinutes(val)
}

/**
 * Migrates legacy (v1 / old HH:mm + `at` + `editOrder`) TimeValue records into
 * the unified v2/v3 `{ start?, end?, durationMin? }` shape without throwing.
 * Unset qubit anchors fall back to the OLD default `'startsOnDay'` so historical
 * meanings are preserved.
 */
export function migrateLegacyTimeValue(
  raw: unknown,
  context: {
    entryDate: string
    dayStartMin: number
    anchor?: TimeAnchor
  }
): TimeMigrationResult {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { value: null, rule: 'unconvertible', unconvertible: true }
  }

  const obj = raw as Record<string, unknown>
  // Note: old TimeValue might have `editOrder` alongside already-valid fields -> strip extra keys if already valid
  const hasLegacyFields = obj.at !== undefined || obj.editOrder !== undefined
  if (!hasLegacyFields && obj.start !== undefined && isValidTimeValue(raw)) {
    return { value: raw, rule: 'already_v2' }
  }

  const anchor: TimeAnchor = context.anchor ?? 'startsOnDay'
  const dayStartMin = context.dayStartMin
  const entryDate = context.entryDate

  const rawStartDt = parseLocalDateTime(obj.start as string)
  const rawEndDt = parseLocalDateTime(obj.end as string)
  const startClock = parseClockOrDtToMinutes(obj.start)
  const endClock = parseClockOrDtToMinutes(obj.end)
  const atClock = parseClockOrDtToMinutes(obj.at)
  const rawDur =
    typeof obj.durationMin === 'number' && Number.isFinite(obj.durationMin)
      ? Math.round(obj.durationMin)
      : null

  // 1. start and end both present
  if (startClock !== null && endClock !== null) {
    if (startClock === endClock && (!rawStartDt || !rawEndDt || rawStartDt.date === rawEndDt.date)) {
      const pt = rawStartDt
        ? { start: `${rawStartDt.date}T${rawStartDt.hhmm}` }
        : resolvePicks(entryDate, dayStartMin, { start: startClock }, anchor)
      return { value: pt, rule: 'start_eq_end_to_point' }
    }
    if (rawStartDt && rawEndDt) {
      const diff = diffLocalDateTimeMinutes(obj.start as string, obj.end as string)
      if (diff !== null && diff >= 1 && diff <= 1439) {
        return {
          value: { start: `${rawStartDt.date}T${rawStartDt.hhmm}`, end: `${rawEndDt.date}T${rawEndDt.hhmm}` },
          rule: 'start_end_to_range',
        }
      }
    }
    const range = resolvePicks(entryDate, dayStartMin, { start: startClock, end: endClock }, anchor)
    return { value: range, rule: 'start_end_to_range' }
  }

  // 2. start and durationMin, no end
  if (startClock !== null && rawDur !== null) {
    const clampedDur = Math.max(1, Math.min(1439, rawDur))
    const pt = rawStartDt
      ? { start: `${rawStartDt.date}T${rawStartDt.hhmm}` }
      : resolvePicks(entryDate, dayStartMin, { start: startClock }, anchor)
    const range: TimeValue = {
      start: pt.start!,
      end: addMinutesToLocalDateTime(pt.start!, clampedDur),
    }
    return {
      value: range,
      rule: 'start_dur_to_range',
      lossy: clampedDur !== rawDur,
    }
  }

  // 3. end and durationMin, no start
  if (endClock !== null && rawDur !== null) {
    const clampedDur = Math.max(1, Math.min(1439, rawDur))
    const endPt = rawEndDt
      ? `${rawEndDt.date}T${rawEndDt.hhmm}`
      : resolvePicks(entryDate, dayStartMin, { start: endClock }, anchor).start!
    const range: TimeValue = {
      start: addMinutesToLocalDateTime(endPt, -clampedDur),
      end: endPt,
    }
    return {
      value: range,
      rule: 'end_dur_to_range',
      lossy: clampedDur !== rawDur,
    }
  }

  // 4. lone end (lossy conversion to point)
  if (endClock !== null) {
    const pt = rawEndDt
      ? { start: `${rawEndDt.date}T${rawEndDt.hhmm}` }
      : resolvePicks(entryDate, dayStartMin, { start: endClock }, anchor)
    return { value: pt, rule: 'lone_end_to_point', lossy: true }
  }

  // 5. lone start
  if (startClock !== null) {
    const pt = rawStartDt
      ? { start: `${rawStartDt.date}T${rawStartDt.hhmm}` }
      : resolvePicks(entryDate, dayStartMin, { start: startClock }, anchor)
    return { value: pt, rule: 'lone_start_to_point' }
  }

  // 6. at
  if (atClock !== null) {
    const atDt = parseLocalDateTime(obj.at as string)
    const pt = atDt
      ? { start: `${atDt.date}T${atDt.hhmm}` }
      : resolvePicks(entryDate, dayStartMin, { start: atClock }, anchor)
    return { value: pt, rule: 'at_to_point' }
  }

  // 7. durationMin only
  if (rawDur !== null) {
    if (rawDur >= 1 && rawDur <= 1439) {
      return { value: { durationMin: rawDur }, rule: 'duration_only' }
    }
    if (rawDur > 1439) {
      return { value: { durationMin: 1439 }, rule: 'duration_only', lossy: true }
    }
    return { value: null, rule: 'unconvertible', unconvertible: true }
  }

  return { value: null, rule: 'unconvertible', unconvertible: true }
}

/**
 * Splits a `[startOffsetMin, endOffsetMin]` interval (minutes relative to `dayStartsAt`)
 * onto the 24-hour `[0, 1440]` logical-day bar/dial without discarding pre-boundary (< 0) hours
 * (e.g. `22:00-06:00` around a `03:00` boundary = `[-300, +180]` -> `[1140..1440]` + `[0..180]`).
 */
export function normalizeDayClockSegments(
  startOffsetMin: number,
  endOffsetMin?: number
): Array<{ startMin: number; endMin: number }> {
  if (!Number.isFinite(startOffsetMin)) return []
  const rawEnd = typeof endOffsetMin === 'number' && Number.isFinite(endOffsetMin) ? endOffsetMin : startOffsetMin
  if (rawEnd <= startOffsetMin) {
    const wrapped = ((startOffsetMin % 1440) + 1440) % 1440
    return [{ startMin: wrapped, endMin: Math.min(1440, wrapped + 15) }]
  }

  const cappedEnd = Math.min(rawEnd, startOffsetMin + 1440)
  const out: Array<{ startMin: number; endMin: number }> = []

  if (startOffsetMin < 0 && cappedEnd > 0) {
    const preStart = Math.max(0, 1440 + Math.max(-1440, startOffsetMin))
    if (preStart < 1440) out.push({ startMin: preStart, endMin: 1440 })
    const postEnd = Math.min(1440, cappedEnd)
    if (postEnd > 0) out.push({ startMin: 0, endMin: postEnd })
    return out
  }

  if (cappedEnd <= 0) {
    const ws = ((startOffsetMin % 1440) + 1440) % 1440
    const rawWe = ((cappedEnd % 1440) + 1440) % 1440
    const we = rawWe === 0 ? 1440 : rawWe
    if (we > ws) return [{ startMin: ws, endMin: we }]
    if (ws < 1440) out.push({ startMin: ws, endMin: 1440 })
    if (we > 0) out.push({ startMin: 0, endMin: we })
    return out
  }

  const s = Math.max(0, Math.min(1440, startOffsetMin))
  const e = Math.min(1440, cappedEnd)
  if (e > s) out.push({ startMin: s, endMin: e })
  if (cappedEnd > 1440) {
    const overflow = Math.min(s, cappedEnd - 1440)
    if (overflow > 0) out.push({ startMin: 0, endMin: overflow })
  }
  return out
}
