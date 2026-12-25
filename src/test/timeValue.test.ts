import { describe, it, expect } from 'vitest'
import {
  applyDayToTimeValue,
  applyDurationToTimeValue,
  applyNowToTimeValue,
  deriveTimeValue,
  extractEntryAtFromAnswers,
  formatDuration,
  formatTimeValueDisplay,
  getAllowedTimeDates,
  getDateTimeLogicalOffsetMinutes,
  isValidTimeValue,
  migrateLegacyTimeValue,
  normalizeDayClockSegments,
  parseDuration,
  resolvePicks,
  updateRangeEnd,
  updateRangeStart,
} from '../core/timeValue'

describe('TimeValue, resolvePicks, parseDuration, and migration', () => {
  it.each([
    // Not crossing day start (03:00 = 180)
    {
      name: 'daytime startsOnDay',
      entryDate: '2026-12-16',
      dayStartMin: 180,
      picks: { start: '09:00', end: '11:30' },
      anchor: 'startsOnDay' as const,
      expected: { start: '2026-12-16T09:00', end: '2026-12-16T11:30' },
    },
    {
      name: 'cross-midnight inside logical day (22:00 -> 02:00, day start 03:00) endsOnDay',
      entryDate: '2026-12-16',
      dayStartMin: 180,
      picks: { start: '22:00', end: '02:00' },
      anchor: 'endsOnDay' as const,
      expected: { start: '2026-12-16T22:00', end: '2026-12-17T02:00' },
    },
    {
      name: 'cross-midnight inside logical day (22:00 -> 02:00, day start 03:00) startsOnDay',
      entryDate: '2026-12-16',
      dayStartMin: 180,
      picks: { start: '22:00', end: '02:00' },
      anchor: 'startsOnDay' as const,
      expected: { start: '2026-12-16T22:00', end: '2026-12-17T02:00' },
    },
    // Crossing day start (e.g. 22:00 -> 06:00 across 03:00)
    {
      name: 'sleep crossing day start 03:00 with endsOnDay starts on prev date',
      entryDate: '2026-12-16',
      dayStartMin: 180,
      picks: { start: '22:00', end: '06:00' },
      anchor: 'endsOnDay' as const,
      expected: { start: '2026-12-15T22:00', end: '2026-12-16T06:00' },
    },
    {
      name: 'overnight shift crossing day start 03:00 with startsOnDay ends on next date',
      entryDate: '2026-12-16',
      dayStartMin: 180,
      picks: { start: '22:00', end: '06:00' },
      anchor: 'startsOnDay' as const,
      expected: { start: '2026-12-16T22:00', end: '2026-12-17T06:00' },
    },
    // Day start at 00:00 and 05:00
    {
      name: 'day start 00:00 cross-midnight endsOnDay',
      entryDate: '2026-12-16',
      dayStartMin: 0,
      picks: { start: '23:00', end: '07:00' },
      anchor: 'endsOnDay' as const,
      expected: { start: '2026-12-15T23:00', end: '2026-12-16T07:00' },
    },
    {
      name: 'day start 05:00 cross-dayStart endsOnDay (04:00 is before 05:00 -> same logical end)',
      entryDate: '2026-12-16',
      dayStartMin: 300,
      picks: { start: '04:00', end: '08:00' },
      anchor: 'endsOnDay' as const,
      expected: { start: '2026-12-16T04:00', end: '2026-12-16T08:00' },
    },
    // Point picks
    {
      name: 'point after midnight before dayStart resolves to next calendar date',
      entryDate: '2026-12-16',
      dayStartMin: 180,
      picks: { start: '01:30' },
      anchor: 'endsOnDay' as const,
      expected: { start: '2026-12-17T01:30' },
    },
    // Max 1439 minute range
    {
      name: 'maximum 1439-minute clockwise range',
      entryDate: '2026-12-16',
      dayStartMin: 180,
      picks: { start: '10:00', end: '09:59' },
      anchor: 'startsOnDay' as const,
      expected: { start: '2026-12-16T10:00', end: '2026-12-17T09:59' },
    },
  ])('resolvePicks: $name', ({ entryDate, dayStartMin, picks, anchor, expected }) => {
    expect(resolvePicks(entryDate, dayStartMin, picks, anchor)).toEqual(expected)
  })

  it.each([
    ['2:10', 130],
    ['2h10', 130],
    ['2h 10m', 130],
    ['210', 130],
    ['120', 80],
    ['100', 60],
    ['2100', 1260],
    ['0130', 90],
    ['45', 45],
    ['5', 5],
    ['45m', 45],
    ['90m', 90],
    ['2h', 120],
    ['2 h', 120],
    ['3.5', 210],
    ['3,5', 210],
    ['.5', 30],
    ['1.25', 75],
    ['23:59', 1439],
    ['275', null],
    ['2:75', null],
    ['0', null],
    ['24:00', null],
    ['2400', null],
    ['1440m', null],
    ['', null],
    ['abc', null],
  ])('parseDuration(%j) -> %j', (input, expected) => {
    expect(parseDuration(input)).toBe(expected)
  })

  it('formats durations omitting zero parts everywhere and formats time chips cleanly', () => {
    expect(formatDuration(120)).toBe('2 h')
    expect(formatDuration(80)).toBe('1 h 20 min')
    expect(formatDuration(45)).toBe('45 min')
    expect(
      formatTimeValueDisplay(
        { start: '2026-12-15T21:00', end: '2026-12-16T06:00' },
        '12h'
      )
    ).toBe('9:00 PM – 6:00 AM (9 h)')
    expect(
      formatTimeValueDisplay(
        { start: '2026-12-15T21:00', end: '2026-12-16T06:00' },
        '12h',
        { includeWeekdays: 'differentDates' }
      )
    ).toBe('Tue 9:00 PM – Wed 6:00 AM (9 h)')
    expect(formatTimeValueDisplay({ start: '2026-12-16T14:20' }, '12h')).toBe('2:20 PM')
    expect(formatTimeValueDisplay({ durationMin: 90 }, '12h')).toBe('1 h 30 min')
  })

  it('validates strict shapes and rejects end-only, start===end, or duration 0', () => {
    expect(isValidTimeValue({ start: '2026-12-16T09:00' })).toBe(true)
    expect(isValidTimeValue({ start: '2026-12-16T09:00', end: '2026-12-16T10:30' })).toBe(true)
    expect(isValidTimeValue({ durationMin: 45 })).toBe(true)

    expect(isValidTimeValue({ end: '2026-12-16T10:00' })).toBe(false)
    expect(isValidTimeValue({ start: '2026-12-16T10:00', end: '2026-12-16T10:00' })).toBe(false)
    expect(isValidTimeValue({ durationMin: 0 })).toBe(false)
    expect(isValidTimeValue({ durationMin: 1440 })).toBe(false)
    expect(deriveTimeValue({ end: '2026-12-16T10:00' }).shape).toBe('empty')
  })

  it('keeps stored partner fixed when dragging a handle, applies duration, and handles Now', () => {
    // End handle dragged keeps start fixed
    expect(updateRangeEnd('2026-12-15T22:00', 7 * 60)).toEqual({
      start: '2026-12-15T22:00',
      end: '2026-12-16T07:00',
    })
    // Start handle dragged keeps end fixed
    expect(updateRangeStart(21 * 60, '2026-12-16T06:00')).toEqual({
      start: '2026-12-15T21:00',
      end: '2026-12-16T06:00',
    })
    // Duration typed with start present sets end = start + duration
    expect(applyDurationToTimeValue({ start: '2026-12-16T08:30' }, 90)).toEqual({
      start: '2026-12-16T08:30',
      end: '2026-12-16T10:00',
    })
    // Now on empty sets point
    const nowDt = new Date(2026, 11, 16, 14, 17)
    expect(applyNowToTimeValue(null, '2026-12-16', 'endsOnDay', nowDt, 180)).toEqual({
      start: '2026-12-16T14:17',
    })
    // Now on duration-only sets start=now, end=start+duration
    expect(
      applyNowToTimeValue({ durationMin: 90 }, '2026-12-16', 'endsOnDay', nowDt, 180)
    ).toEqual({
      start: '2026-12-16T14:17',
      end: '2026-12-16T15:47',
    })
    // Now on point sets end clockwise (and ignores if exact same minute)
    expect(
      applyNowToTimeValue(
        { start: '2026-12-16T13:00' },
        '2026-12-16',
        'endsOnDay',
        nowDt,
        180
      )
    ).toEqual({
      start: '2026-12-16T13:00',
      end: '2026-12-16T14:17',
    })
  })

  it('computes logical offset using full date-time and extracts earliest own start for entry.at', () => {
    expect(getDateTimeLogicalOffsetMinutes('2026-12-15T22:00', '2026-12-16', 180)).toBe(-300)
    expect(getDateTimeLogicalOffsetMinutes('2026-12-17T01:30', '2026-12-16', 180)).toBe(1350)

    expect(
      extractEntryAtFromAnswers([
        { value: { durationMin: 45 } },
        { value: { start: '2026-12-16T14:00', end: '2026-12-16T15:00' } },
        { value: { start: '2026-12-15T22:30' } },
      ])
    ).toBe('2026-12-15T22:30')
  })

  it.each([
    {
      name: 'start === end old point mode -> point',
      raw: { start: '09:30', end: '09:30', editOrder: ['start', 'end'] },
      anchor: undefined,
      expectedValue: { start: '2026-12-16T09:30' },
      expectedRule: 'start_eq_end_to_point',
      lossy: undefined,
    },
    {
      name: 'start and end different (unset anchor defaults to old startsOnDay)',
      raw: { start: '23:00', end: '06:00' },
      anchor: undefined,
      expectedValue: { start: '2026-12-16T23:00', end: '2026-12-17T06:00' },
      expectedRule: 'start_end_to_range',
      lossy: undefined,
    },
    {
      name: 'start and end different with explicit endsOnDay',
      raw: { start: '23:00', end: '06:00' },
      anchor: 'endsOnDay' as const,
      expectedValue: { start: '2026-12-15T23:00', end: '2026-12-16T06:00' },
      expectedRule: 'start_end_to_range',
      lossy: undefined,
    },
    {
      name: 'start and durationMin, no end -> range',
      raw: { start: '22:30', durationMin: 120 },
      anchor: 'startsOnDay' as const,
      expectedValue: { start: '2026-12-16T22:30', end: '2026-12-17T00:30' },
      expectedRule: 'start_dur_to_range',
      lossy: false,
    },
    {
      name: 'end and durationMin, no start -> range',
      raw: { end: '01:00', durationMin: 90 },
      anchor: 'startsOnDay' as const,
      expectedValue: { start: '2026-12-16T23:30', end: '2026-12-17T01:00' },
      expectedRule: 'end_dur_to_range',
      lossy: false,
    },
    {
      name: 'lone end -> lossy point',
      raw: { end: '19:40' },
      anchor: undefined,
      expectedValue: { start: '2026-12-16T19:40' },
      expectedRule: 'lone_end_to_point',
      lossy: true,
    },
    {
      name: 'lone start -> point',
      raw: { start: '08:05' },
      anchor: undefined,
      expectedValue: { start: '2026-12-16T08:05' },
      expectedRule: 'lone_start_to_point',
      lossy: undefined,
    },
    {
      name: 'at -> point',
      raw: { at: '14:20' },
      anchor: undefined,
      expectedValue: { start: '2026-12-16T14:20' },
      expectedRule: 'at_to_point',
      lossy: undefined,
    },
    {
      name: 'durationMin only -> unchanged',
      raw: { durationMin: 45 },
      anchor: undefined,
      expectedValue: { durationMin: 45 },
      expectedRule: 'duration_only',
      lossy: undefined,
    },
  ])('migrateLegacyTimeValue: $name', ({ raw, anchor, expectedValue, expectedRule, lossy }) => {
    const res = migrateLegacyTimeValue(raw, {
      entryDate: '2026-12-16',
      dayStartMin: 180,
      anchor,
    })
    expect(res.rule).toBe(expectedRule)
    expect(res.value).toEqual(expectedValue)
    expect(res.lossy).toBe(lossy)
  })

  it('normalizes cross-midnight and >24h intervals onto [0, 1440] without clamping', () => {
    expect(normalizeDayClockSegments(-120, 360)).toEqual([
      { startMin: 1320, endMin: 1440 },
      { startMin: 0, endMin: 360 },
    ])
    expect(normalizeDayClockSegments(1380, 1500)).toEqual([
      { startMin: 1380, endMin: 1440 },
      { startMin: 0, endMin: 60 },
    ])
    expect(normalizeDayClockSegments(540)).toEqual([{ startMin: 540, endMin: 555 }])
  })

  it('restricts manual day edits to [yesterday, entryDate, tomorrow] while keeping range invariants', () => {
    const allowed = getAllowedTimeDates('2026-12-16') // Wed -> [Tue 15, Wed 16, Thu 17]
    expect(allowed).toEqual(['2026-12-15', '2026-12-16', '2026-12-17'])

    // Empty / point -> moves start to chosen allowed day, rejects out-of-window dates
    expect(applyDayToTimeValue(null, 'start', '2026-12-15', allowed, '21:15')).toEqual({
      start: '2026-12-15T21:15',
    })
    expect(
      applyDayToTimeValue({ start: '2026-12-16T08:30' }, 'start', '2026-12-17', allowed)
    ).toEqual({
      start: '2026-12-17T08:30',
    })
    expect(
      applyDayToTimeValue({ start: '2026-12-16T08:30' }, 'start', '2026-12-18', allowed)
    ).toBeNull()
    expect(
      applyDayToTimeValue({ start: '2026-12-16T08:30' }, 'start', '2026-12-14', allowed)
    ).toBeNull()

    // Range start move: shifts end clockwise inside allowedDates; rejects if end would spill past tomorrow
    expect(
      applyDayToTimeValue(
        { start: '2026-12-15T08:00', end: '2026-12-16T07:00' },
        'start',
        '2026-12-16',
        allowed
      )
    ).toEqual({ start: '2026-12-16T08:00', end: '2026-12-17T07:00' })
    expect(
      applyDayToTimeValue(
        { start: '2026-12-16T09:00', end: '2026-12-16T11:00' },
        'start',
        '2026-12-15',
        allowed
      )
    ).toEqual({ start: '2026-12-15T09:00', end: '2026-12-15T11:00' })
    expect(
      applyDayToTimeValue(
        { start: '2026-12-16T22:00', end: '2026-12-17T06:00' },
        'start',
        '2026-12-17',
        allowed
      )
    ).toBeNull()

    // End move: valid strictly when 1..1439 min after start
    expect(
      applyDayToTimeValue(
        { start: '2026-12-15T22:00', end: '2026-12-16T06:00' },
        'end',
        '2026-12-15',
        allowed
      )
    ).toBeNull()
    expect(
      applyDayToTimeValue(
        { start: '2026-12-15T22:00', end: '2026-12-16T06:00' },
        'end',
        '2026-12-17',
        allowed
      )
    ).toBeNull()
    expect(
      applyDayToTimeValue(
        { start: '2026-12-15T22:00', end: '2026-12-15T23:00' },
        'end',
        '2026-12-16',
        allowed
      )
    ).toBeNull()
    expect(
      applyDayToTimeValue(
        { start: '2026-12-16T08:00', end: '2026-12-16T20:00' },
        'end',
        '2026-12-17',
        allowed
      )
    ).toBeNull()
    expect(
      applyDayToTimeValue(
        { start: '2026-12-16T08:00', end: '2026-12-17T07:00' },
        'end',
        '2026-12-16',
        allowed
      )
    ).toBeNull()
    expect(
      applyDayToTimeValue(
        { start: '2026-12-16T08:00', end: '2026-12-16T10:00' },
        'end',
        '2026-12-16',
        allowed
      )
    ).toEqual({ start: '2026-12-16T08:00', end: '2026-12-16T10:00' })
    expect(
      applyDayToTimeValue(
        { start: '2026-12-15T22:00', end: '2026-12-16T06:00' },
        'end',
        '2026-12-16',
        allowed
      )
    ).toEqual({ start: '2026-12-15T22:00', end: '2026-12-16T06:00' })
    expect(
      applyDayToTimeValue({ start: '2026-12-16T08:00' }, 'end', '2026-12-16', allowed)
    ).toBeNull()
    expect(applyDayToTimeValue(null, 'end', '2026-12-16', allowed)).toBeNull()
  })
})
