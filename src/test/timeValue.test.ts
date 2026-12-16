import { describe, it, expect } from 'vitest'
import {
  deriveTimeValue,
  fillNow,
  normalizeTimeValue,
  toLogicalDayOffsetMinutes,
} from '../core/timeValue'

describe('TimeValue (v3 section 3.4)', () => {
  it('derives duration from start and end, including midnight crossing', () => {
    const sameDay = deriveTimeValue({ start: '09:15', end: '11:45' })
    expect(sameDay).toEqual({
      shape: 'range',
      start: '09:15',
      end: '11:45',
      durationMin: 150,
      crossesMidnight: false,
      derivedFields: ['durationMin'],
    })

    const overnight = deriveTimeValue({ start: '23:30', end: '07:15' })
    expect(overnight).toEqual({
      shape: 'range',
      start: '23:30',
      end: '07:15',
      durationMin: 465,
      crossesMidnight: true,
      derivedFields: ['durationMin'],
    })
  })

  it('derives end from start + duration, and start from end + duration', () => {
    const fromStartDur = deriveTimeValue({ start: '22:30', durationMin: 120 })
    expect(fromStartDur).toEqual({
      shape: 'range',
      start: '22:30',
      end: '00:30',
      durationMin: 120,
      crossesMidnight: true,
      derivedFields: ['end'],
    })

    const fromEndDur = deriveTimeValue({ end: '01:00', durationMin: 90 })
    expect(fromEndDur).toEqual({
      shape: 'range',
      start: '23:30',
      end: '01:00',
      durationMin: 90,
      crossesMidnight: true,
      derivedFields: ['start'],
    })
  })

  it('keeps duration-only values and points without inventing ranges', () => {
    const durOnly = deriveTimeValue({ durationMin: 45 })
    expect(durOnly.shape).toBe('duration')
    expect(durOnly.durationMin).toBe(45)
    expect(durOnly.start).toBeUndefined()
    expect(durOnly.end).toBeUndefined()

    const atPoint = deriveTimeValue({ at: '14:20' })
    expect(atPoint).toEqual({
      shape: 'point',
      at: '14:20',
      pointClock: '14:20',
      crossesMidnight: false,
      derivedFields: [],
    })

    const loneStart = deriveTimeValue({ start: '08:05' })
    expect(loneStart.shape).toBe('point')
    expect(loneStart.pointClock).toBe('08:05')
    expect(loneStart.durationMin).toBeUndefined()
    expect(loneStart.end).toBeUndefined()

    const loneEnd = deriveTimeValue({ end: '19:40' })
    expect(loneEnd.shape).toBe('point')
    expect(loneEnd.pointClock).toBe('19:40')
    expect(loneEnd.durationMin).toBeUndefined()
    expect(loneEnd.start).toBeUndefined()

    const sameStartEndPoint = deriveTimeValue({ start: '09:30', end: '09:30' })
    expect(sameStartEndPoint.shape).toBe('point')
    expect(sameStartEndPoint.pointClock).toBe('09:30')
    expect(sameStartEndPoint.durationMin).toBe(0)
  })

  it('resolves conflicts by keeping the two most recently edited fields', () => {
    // User edited start, then end, then durationMin -> end + durationMin win
    const step1 = normalizeTimeValue({ start: '09:00' }, { editedField: 'start' })
    const step2 = normalizeTimeValue({ ...step1, end: '11:00' }, { editedField: 'end' })
    const step3 = normalizeTimeValue(
      { ...step2, durationMin: 45 },
      { editedField: 'durationMin' }
    )
    expect(step3?.start).toBeUndefined()
    expect(step3?.end).toBe('11:00')
    expect(step3?.durationMin).toBe(45)
    expect(deriveTimeValue(step3).start).toBe('10:15')

    // User then fills Now on end -> durationMin + end remain the two most recent
    const afterNow = fillNow(step3, 'end', new Date(2026, 11, 16, 15, 30), 5)
    expect(afterNow?.end).toBe('15:30')
    expect(afterNow?.durationMin).toBe(45)
    expect(deriveTimeValue(afterNow).start).toBe('14:45')
  })

  it('treats `at` as mutually exclusive with range fields and supports snapping', () => {
    const asAt = fillNow({ start: '09:00', end: '10:00' }, 'at', new Date(2026, 11, 16, 14, 17), 5)
    expect(asAt).toEqual({ at: '14:15' })

    const backToStart = fillNow(asAt, 'start', new Date(2026, 11, 16, 14, 22), 5)
    expect(backToStart?.at).toBeUndefined()
    expect(backToStart?.start).toBe('14:20')
  })

  it('measures time of day relative to logical day start and supports endsOnDay anchor', () => {
    // Day starts at 03:00 (180m)
    expect(toLogicalDayOffsetMinutes('23:30', 180)).toBe(1230)
    expect(toLogicalDayOffsetMinutes('00:30', 180)).toBe(1290)
    expect(toLogicalDayOffsetMinutes('03:00', 180)).toBe(0)

    // Sleep anchored to wake day: 23:30 -> 07:00
    const startOff = toLogicalDayOffsetMinutes('23:30', 180, {
      anchor: 'endsOnDay',
      isStartBeforeEnd: true,
    })
    const endOff = toLogicalDayOffsetMinutes('07:00', 180, { anchor: 'endsOnDay' })
    expect(startOff).toBe(-210)
    expect(endOff).toBe(240)
    expect(startOff!).toBeLessThan(endOff!)
  })
})
