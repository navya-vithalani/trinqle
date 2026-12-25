import { formatDateByPreset, getActiveDateFormat, type DateFormatPreset } from './settings'

export const MIN_PARTIAL_DATE_YEAR = 1900
export const MAX_PARTIAL_DATE_YEAR = 2100

export interface ParsedPartialDate {
  year: number
  month?: number
  day?: number
}

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

const FULL_RE = /^(\d{4})-(\d{2})-(\d{2})$/
const MONTH_RE = /^(\d{4})-(\d{2})$/
const YEAR_RE = /^(\d{4})$/

export function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

export function daysInMonth(year: number, month: number): number {
  if (month === 2) return isLeapYear(year) ? 29 : 28
  if (month === 4 || month === 6 || month === 9 || month === 11) return 30
  if (month >= 1 && month <= 12) return 31
  return 0
}

/**
 * Parses a library-item partial date (`YYYY`, `YYYY-MM`, or `YYYY-MM-DD`).
 * Valid years are 1900..2100; months are 01..12; days must be valid in that month/year (including leap Feb 29).
 * Future dates are permitted.
 */
export function parsePartialDate(text: string | null | undefined): ParsedPartialDate | null {
  if (typeof text !== 'string') return null
  const trimmed = text.trim()
  if (!trimmed) return null

  const yearMatch = YEAR_RE.exec(trimmed)
  if (yearMatch) {
    const year = Number(yearMatch[1])
    if (year < MIN_PARTIAL_DATE_YEAR || year > MAX_PARTIAL_DATE_YEAR) return null
    return { year }
  }

  const monthMatch = MONTH_RE.exec(trimmed)
  if (monthMatch) {
    const year = Number(monthMatch[1])
    const month = Number(monthMatch[2])
    if (year < MIN_PARTIAL_DATE_YEAR || year > MAX_PARTIAL_DATE_YEAR) return null
    if (month < 1 || month > 12) return null
    return { year, month }
  }

  const fullMatch = FULL_RE.exec(trimmed)
  if (fullMatch) {
    const year = Number(fullMatch[1])
    const month = Number(fullMatch[2])
    const day = Number(fullMatch[3])
    if (year < MIN_PARTIAL_DATE_YEAR || year > MAX_PARTIAL_DATE_YEAR) return null
    if (month < 1 || month > 12) return null
    const maxDay = daysInMonth(year, month)
    if (day < 1 || day > maxDay) return null
    return { year, month, day }
  }

  return null
}

export function isValidPartialDate(value: unknown): value is string {
  return typeof value === 'string' && parsePartialDate(value) !== null
}

export function normalizePartialDate(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const parsed = parsePartialDate(value)
  if (!parsed) return undefined
  return formatPartialDateString(parsed.year, parsed.month, parsed.day)
}

export function formatPartialDateString(year: number, month?: number, day?: number): string {
  const y = String(year).padStart(4, '0')
  if (month === undefined) return y
  const m = String(month).padStart(2, '0')
  if (day === undefined) return `${y}-${m}`
  const d = String(day).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function partialDatePrecision(value: string | null | undefined): 0 | 1 | 2 | 3 {
  const parsed = parsePartialDate(value)
  if (!parsed) return 0
  if (parsed.day !== undefined) return 3
  if (parsed.month !== undefined) return 2
  return 1
}

/**
 * Period start key (`YYYY-MM-DD`). Years sort as Jan 1; months as the 1st.
 * Unknown/invalid dates sort last (`9999-99-99`).
 */
export function partialDateSortKey(value: string | null | undefined): string {
  const parsed = parsePartialDate(value)
  if (!parsed) return '9999-99-99'
  const y = String(parsed.year).padStart(4, '0')
  const m = String(parsed.month ?? 1).padStart(2, '0')
  const d = String(parsed.day ?? 1).padStart(2, '0')
  return `${y}-${m}-${d}`
}

/**
 * Formats a partial date (`2019`, `Mar 2024` / `2024-03`, `12 Mar 2024` / `Mar 12, 2024` / `2024-03-12`)
 * honoring the user's `dateFormat` setting (`dmy` | `mdy` | `ymd`).
 */
export function formatPartialDate(
  value: string | null | undefined,
  dateFormat: DateFormatPreset = getActiveDateFormat()
): string {
  const parsed = parsePartialDate(value)
  if (!parsed) return ''
  const yStr = String(parsed.year).padStart(4, '0')
  if (parsed.month === undefined) {
    return yStr
  }
  const mStr = String(parsed.month).padStart(2, '0')
  if (parsed.day === undefined) {
    if (dateFormat === 'ymd') return `${yStr}-${mStr}`
    return `${MONTH_ABBR[parsed.month - 1]} ${yStr}`
  }
  const isoFull = `${yStr}-${mStr}-${String(parsed.day).padStart(2, '0')}`
  return formatDateByPreset(isoFull, dateFormat)
}

/**
 * Compares two partial dates (`asc` oldest first, or `desc` newest first).
 * Missing/unknown values always sort last. When period start keys tie, the more precise date comes first.
 */
export function comparePartialDates(
  a: string | null | undefined,
  b: string | null | undefined,
  direction: 'asc' | 'desc' = 'asc'
): number {
  const pa = partialDatePrecision(a)
  const pb = partialDatePrecision(b)
  if (pa === 0 && pb === 0) return 0
  if (pa === 0) return 1
  if (pb === 0) return -1

  const ka = partialDateSortKey(a)
  const kb = partialDateSortKey(b)
  if (ka !== kb) {
    return direction === 'asc' ? ka.localeCompare(kb) : kb.localeCompare(ka)
  }
  // Equal sort key: more precise comes first (YYYY-MM-DD before YYYY-MM before YYYY)
  return pb - pa
}

/**
 * Returns the earlier of two partial dates (used when merging library items).
 * If only one has a valid date, returns it. If sort keys match, keeps the more precise one.
 */
export function earliestPartialDate(
  a: string | null | undefined,
  b: string | null | undefined
): string | undefined {
  const na = normalizePartialDate(a)
  const nb = normalizePartialDate(b)
  if (!na && !nb) return undefined
  if (!na) return nb
  if (!nb) return na
  return comparePartialDates(na, nb, 'asc') <= 0 ? na : nb
}
