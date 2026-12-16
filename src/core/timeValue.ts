export type TimeAnchor = 'startsOnDay' | 'endsOnDay'

export type TimeRangeField = 'start' | 'end' | 'durationMin'
export type TimeField = TimeRangeField | 'at'

export interface TimeValue {
  start?: string // HH:mm
  end?: string // HH:mm
  durationMin?: number
  at?: string // HH:mm (mutually exclusive with start, end, durationMin)
  /** Ordered list (oldest -> newest) of up to 2 explicitly edited range fields. */
  editOrder?: TimeRangeField[]
}

export type TimeValueShape = 'empty' | 'point' | 'duration' | 'range'

export interface DerivedTimeValue {
  shape: TimeValueShape
  start?: string
  end?: string
  durationMin?: number
  at?: string
  crossesMidnight: boolean
  derivedFields: TimeRangeField[]
  pointClock?: string
}

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

export function parseHHMMToMinutes(value: string | undefined | null): number | null {
  if (typeof value !== 'string') return null
  const trimmed = value.trim()
  const match = HHMM_RE.exec(trimmed)
  if (!match) return null
  return parseInt(match[1], 10) * 60 + parseInt(match[2], 10)
}

export function formatMinutesToHHMM(totalMinutes: number): string {
  const norm = ((Math.round(totalMinutes) % 1440) + 1440) % 1440
  const h = Math.floor(norm / 60)
  const m = norm % 60
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`
}

export function snapClockMinutes(totalMinutes: number, snapMinutes = 1): number {
  const step = Math.max(1, Math.min(60, Math.round(snapMinutes)))
  const norm = ((totalMinutes % 1440) + 1440) % 1440
  if (step <= 1) return Math.round(norm) % 1440
  return (Math.round(norm / step) * step) % 1440
}

export function snapDurationMinutes(durationMin: number, snapMinutes = 1): number {
  const step = Math.max(1, Math.min(60, Math.round(snapMinutes)))
  const clamped = Math.max(0, Math.min(24 * 60, Math.round(durationMin)))
  if (step <= 1) return clamped
  return Math.max(0, Math.min(24 * 60, Math.round(clamped / step) * step))
}

function normalizeEditOrder(
  presentRangeFields: TimeRangeField[],
  prevOrder: TimeRangeField[] = [],
  editedField?: TimeRangeField
): TimeRangeField[] {
  const present = new Set(presentRangeFields)
  const filtered = prevOrder.filter((f) => present.has(f))
  for (const f of presentRangeFields) {
    if (!filtered.includes(f)) {
      filtered.push(f)
    }
  }
  if (editedField && present.has(editedField)) {
    const without = filtered.filter((f) => f !== editedField)
    without.push(editedField)
    return without.slice(-2)
  }
  return filtered.slice(-2)
}

/**
 * Normalizes a TimeValue according to Trinqle v3 section 3.4:
 * - `at` is mutually exclusive with `start`, `end`, and `durationMin`.
 * - At most two of `start`, `end`, `durationMin` are stored; if three are present,
 *   the two most recently edited fields win.
 */
export function normalizeTimeValue(
  raw: TimeValue | null | undefined,
  options: { snapMinutes?: number; editedField?: TimeField } = {}
): TimeValue | null {
  if (!raw) return null
  const snap = options.snapMinutes ?? 1
  const edited = options.editedField

  // Handle `at` point selection (mutually exclusive with range fields)
  if (edited === 'at' || (raw.at !== undefined && edited === undefined && raw.start === undefined && raw.end === undefined && raw.durationMin === undefined)) {
    const atMin = parseHHMMToMinutes(raw.at)
    if (atMin === null) return null
    return { at: formatMinutesToHHMM(snapClockMinutes(atMin, snap)) }
  }

  let start = parseHHMMToMinutes(raw.start)
  let end = parseHHMMToMinutes(raw.end)
  const durationMin =
    typeof raw.durationMin === 'number' && Number.isFinite(raw.durationMin)
      ? snapDurationMinutes(raw.durationMin, snap)
      : null

  if (start !== null) start = snapClockMinutes(start, snap)
  if (end !== null) end = snapClockMinutes(end, snap)

  const present: TimeRangeField[] = []
  if (start !== null) present.push('start')
  if (end !== null) present.push('end')
  if (durationMin !== null) present.push('durationMin')

  if (present.length === 0) {
    const atMin = parseHHMMToMinutes(raw.at)
    if (atMin !== null && edited === undefined) {
      return { at: formatMinutesToHHMM(snapClockMinutes(atMin, snap)) }
    }
    return null
  }

  const order = normalizeEditOrder(present, raw.editOrder, edited)

  const keep = new Set(order)
  const out: TimeValue = {}
  if (keep.has('start') && start !== null) out.start = formatMinutesToHHMM(start)
  if (keep.has('end') && end !== null) out.end = formatMinutesToHHMM(end)
  if (keep.has('durationMin') && durationMin !== null) out.durationMin = durationMin
  out.editOrder = order
  return out
}

/**
 * Sets one field of a TimeValue to the current local minute (`Now`) and marks it as edited.
 */
export function fillNow(
  current: TimeValue | null | undefined,
  field: 'start' | 'end' | 'at',
  now: Date = new Date(),
  snapMinutes = 1
): TimeValue | null {
  const nowMinutes = snapClockMinutes(now.getHours() * 60 + now.getMinutes(), snapMinutes)
  const nowStr = formatMinutesToHHMM(nowMinutes)

  if (field === 'at') {
    return normalizeTimeValue({ at: nowStr }, { snapMinutes, editedField: 'at' })
  }

  const base: TimeValue = current ? { ...current, at: undefined } : {}
  base[field] = nowStr
  return normalizeTimeValue(base, { snapMinutes, editedField: field })
}

/**
 * Derives shape, calculated field, and midnight-crossing status without mutating stored fields.
 */
export function deriveTimeValue(val: TimeValue | null | undefined): DerivedTimeValue {
  if (!val) {
    return { shape: 'empty', crossesMidnight: false, derivedFields: [] }
  }

  const atMin = parseHHMMToMinutes(val.at)
  const startMin = parseHHMMToMinutes(val.start)
  const endMin = parseHHMMToMinutes(val.end)
  const dur =
    typeof val.durationMin === 'number' && Number.isFinite(val.durationMin)
      ? Math.max(0, Math.min(1440, Math.round(val.durationMin)))
      : null

  if (atMin !== null && startMin === null && endMin === null && dur === null) {
    const atStr = formatMinutesToHHMM(atMin)
    return {
      shape: 'point',
      at: atStr,
      pointClock: atStr,
      crossesMidnight: false,
      derivedFields: [],
    }
  }

  // Point stored as start === end (no separate schema needed)
  if (startMin !== null && endMin !== null && startMin === endMin) {
    const pointStr = formatMinutesToHHMM(startMin)
    return {
      shape: 'point',
      start: pointStr,
      end: pointStr,
      durationMin: 0,
      pointClock: pointStr,
      crossesMidnight: false,
      derivedFields: [],
    }
  }

  // Range when at least 2 of start, end, durationMin are present
  if (startMin !== null && endMin !== null) {
    const crossesMidnight = endMin < startMin
    const derivedDuration = crossesMidnight ? 1440 - startMin + endMin : endMin - startMin
    return {
      shape: 'range',
      start: formatMinutesToHHMM(startMin),
      end: formatMinutesToHHMM(endMin),
      durationMin: derivedDuration,
      crossesMidnight,
      derivedFields: ['durationMin'],
    }
  }

  if (startMin !== null && dur !== null) {
    const rawEnd = startMin + dur
    const crossesMidnight = rawEnd >= 1440
    return {
      shape: 'range',
      start: formatMinutesToHHMM(startMin),
      end: formatMinutesToHHMM(rawEnd),
      durationMin: dur,
      crossesMidnight,
      derivedFields: ['end'],
    }
  }

  if (endMin !== null && dur !== null) {
    const rawStart = endMin - dur
    const crossesMidnight = rawStart < 0
    return {
      shape: 'range',
      start: formatMinutesToHHMM(rawStart),
      end: formatMinutesToHHMM(endMin),
      durationMin: dur,
      crossesMidnight,
      derivedFields: ['start'],
    }
  }

  if (dur !== null) {
    return {
      shape: 'duration',
      durationMin: dur,
      crossesMidnight: false,
      derivedFields: [],
    }
  }

  if (startMin !== null) {
    const startStr = formatMinutesToHHMM(startMin)
    return {
      shape: 'point',
      start: startStr,
      pointClock: startStr,
      crossesMidnight: false,
      derivedFields: [],
    }
  }

  if (endMin !== null) {
    const endStr = formatMinutesToHHMM(endMin)
    return {
      shape: 'point',
      end: endStr,
      pointClock: endStr,
      crossesMidnight: false,
      derivedFields: [],
    }
  }

  return { shape: 'empty', crossesMidnight: false, derivedFields: [] }
}

/**
 * Converts a clock time ('HH:mm') into minutes relative to `dayStartsAtMinutes`.
 * For `anchor === 'startsOnDay'`, returns `[0, 1440)` so times either side of midnight stay close.
 * For `anchor === 'endsOnDay'` (e.g. overnight sleep), `end` stays anchored on the wake day,
 * while a pre-boundary / midnight-crossing `start` can be negative so `start <= end`.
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
