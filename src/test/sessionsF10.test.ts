import { describe, it, expect } from 'vitest'
import type { Answer, AnswerLink, Part, Question } from '../data/types'
import {
  buildTypicalClockBlocks,
  calculateStartRegularity,
  clockToMinutesSinceBoundary,
  deriveSessions,
  getDayBoundaryMinutes,
  minutesSinceBoundaryToClock,
  summarizePartTimeUse,
} from '../core/sessions'

describe('Feature 10: Session Derivation & Time-Use Maths', () => {
  const sleepQuestion: Question = {
    id: 'q_sleep',
    sectionId: 's_routine',
    label: 'Sleep',
    order: 1,
    repeats: true,
    createdAt: 0,
    updatedAt: 0,
  }
  const studyQuestion: Question = {
    id: 'q_studies',
    sectionId: 's_activities',
    label: 'Studies',
    order: 2,
    repeats: true,
    createdAt: 0,
    updatedAt: 0,
  }
  const sleepWhen: Part = {
    id: 'p_sleep_when',
    questionId: 'q_sleep',
    label: 'Slept from / until',
    kind: 'timerange',
    level: 'core',
    gate: false,
    order: 1,
    config: { snapMinutes: 5 },
    createdAt: 0,
    updatedAt: 0,
  }
  const sleepRest: Part = {
    id: 'p_sleep_rest',
    questionId: 'q_sleep',
    label: 'Rested',
    kind: 'scale',
    level: 'core',
    gate: false,
    order: 2,
    config: { display: 'stars', divisions: 5 },
    createdAt: 0,
    updatedAt: 0,
  }
  const studyWhen: Part = {
    id: 'p_studies_when',
    questionId: 'q_studies',
    label: 'When',
    kind: 'timerange',
    level: 'core',
    gate: false,
    order: 1,
    config: { snapMinutes: 5 },
    createdAt: 0,
    updatedAt: 0,
  }
  const studyType: Part = {
    id: 'p_studies_type',
    questionId: 'q_studies',
    label: 'What kind',
    kind: 'library',
    level: 'core',
    gate: false,
    order: 2,
    config: { libraryId: 'lib_study_types', multi: false, creatable: true },
    createdAt: 0,
    updatedAt: 0,
  }

  it('computes day boundary and minutes after boundary across midnight cleanly', () => {
    const boundary = getDayBoundaryMinutes('21:00', '03:00')
    expect(boundary).toBe(180) // 03:00 AM
    expect(getDayBoundaryMinutes('08:00', '22:00')).toBe(0) // same-day window anchors at midnight

    // 23:30 = 1410 -> 1230 mins after 03:00
    // 00:30 = 30   -> 1290 mins after 03:00
    const m1 = clockToMinutesSinceBoundary(23 * 60 + 30, boundary)
    const m2 = clockToMinutesSinceBoundary(30, boundary)
    expect(m1).toBe(1230)
    expect(m2).toBe(1290)

    const avg = (m1 + m2) / 2
    expect(avg).toBe(1260)
    // Averaged back to clock time -> 00:00 (Midnight), NOT noon!
    expect(minutesSinceBoundaryToClock(avg, boundary, '24h')).toBe('00:00')
  })

  it('derives one session per repeat with sibling part values, linked items, and midnight duration', () => {
    const answers: Answer[] = [
      {
        id: 'a1',
        date: '2026-11-01',
        questionId: 'q_sleep',
        partId: 'p_sleep_when',
        instance: 0,
        value: { start: '23:30', end: '07:30', crossesMidnight: true },
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: 'a2',
        date: '2026-11-01',
        questionId: 'q_sleep',
        partId: 'p_sleep_rest',
        instance: 0,
        value: 8,
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: 'a3',
        date: '2026-11-02',
        questionId: 'q_sleep',
        partId: 'p_sleep_when',
        instance: 0,
        value: { start: '00:30', end: '08:30', crossesMidnight: false },
        createdAt: 0,
        updatedAt: 0,
      },
      // Two study instances on the same day
      {
        id: 'a4',
        date: '2026-11-01',
        questionId: 'q_studies',
        partId: 'p_studies_when',
        instance: 0,
        value: { start: '10:00', end: '12:00', crossesMidnight: false },
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: 'a5',
        date: '2026-11-01',
        questionId: 'q_studies',
        partId: 'p_studies_type',
        instance: 0,
        value: ['item_notes'],
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: 'a6',
        date: '2026-11-01',
        questionId: 'q_studies',
        partId: 'p_studies_when',
        instance: 1,
        value: { start: '16:00', end: '17:30', crossesMidnight: false },
        createdAt: 0,
        updatedAt: 0,
      },
    ]

    const answerLinks: AnswerLink[] = [
      {
        id: 'lnk1',
        answerId: 'a5',
        date: '2026-11-01',
        libraryId: 'lib_study_types',
        itemId: 'item_notes',
        createdAt: 0,
        updatedAt: 0,
      },
    ]

    const sessions = deriveSessions({
      answers,
      answerLinks,
      questions: [sleepQuestion, studyQuestion],
      parts: [sleepWhen, sleepRest, studyWhen, studyType],
      dayBoundaryMinutes: 180,
    })

    expect(sessions).toHaveLength(4)

    const day1StudyMorning = sessions.find((s) => s.id === '2026-11-01:q_studies:0:p_studies_when')
    expect(day1StudyMorning?.durationMinutes).toBe(120)
    expect(day1StudyMorning?.itemIds).toEqual(['item_notes'])
    expect(day1StudyMorning?.startMinutes).toBe(420) // 10:00 is 7h after 03:00

    const day1Sleep = sessions.find((s) => s.id === '2026-11-01:q_sleep:0:p_sleep_when')
    expect(day1Sleep?.durationMinutes).toBe(480)
    expect(day1Sleep?.startMinutes).toBe(1230)
    expect(day1Sleep?.endMinutes).toBe(1710)
    expect(day1Sleep?.midpointMinutes).toBe(1470)
    expect(day1Sleep?.partValues['p_sleep_rest']).toBe(8)

    const summary = summarizePartTimeUse({
      sessions,
      part: sleepWhen,
      questionLabel: 'Sleep',
      chapterDates: ['2026-11-01', '2026-11-02'],
      dayBoundaryMinutes: 180,
    })

    expect(summary.sessionCount).toBe(2)
    expect(summary.meanStartMinutes).toBe(1260) // 00:00 midnight!
    expect(summary.startSpreadMinutes).toBe(30) // stddev of [1230, 1290] = 30m
    expect(summary.regularityLabel).toBe('Steady')

    const blocks = buildTypicalClockBlocks({
      sessions,
      timeRangeParts: [
        { part: sleepWhen, questionLabel: 'Sleep' },
        { part: studyWhen, questionLabel: 'Studies' },
      ],
    })
    // Studies had 2 disjoint sessions on the same day, so each slot keeps its own typical block (Sleep + Studies (1) + Studies (2))
    expect(blocks).toHaveLength(3)
    expect(blocks[0].typicalArcs.length).toBeGreaterThan(0)
  })

  it('A1: keeps 00:00-06:00 and 09:00-10:00 with 03:00 boundary as two separate sessions with 7h total and no afternoon average', () => {
    const dayAnswers: Answer[] = [
      {
        id: 'sl_night',
        date: '2026-11-10',
        questionId: 'q_sleep',
        partId: 'p_sleep_when',
        instance: 0,
        value: { start: '00:00', end: '06:00', crossesMidnight: false },
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: 'sl_nap',
        date: '2026-11-10',
        questionId: 'q_sleep',
        partId: 'p_sleep_when',
        instance: 1,
        value: { start: '09:00', end: '10:00', crossesMidnight: false },
        createdAt: 0,
        updatedAt: 0,
      },
    ]

    const derived = deriveSessions({
      answers: dayAnswers,
      answerLinks: [],
      questions: [sleepQuestion],
      parts: [sleepWhen],
      dayBoundaryMinutes: 180,
    })
    expect(derived).toHaveLength(2)

    const summary = summarizePartTimeUse({
      sessions: derived,
      part: sleepWhen,
      questionLabel: 'Sleep',
      chapterDates: ['2026-11-10'],
      dayBoundaryMinutes: 180,
    })
    expect(summary.totalMinutes).toBe(420)
    expect(summary.points[0].sessions).toHaveLength(2)
    expect(summary.points[0].sessions[0].startClock).toBe('09:00')
    expect(summary.points[0].sessions[1].startClock).toBe('00:00')
    expect(summary.slotSummaries).toHaveLength(2)
    // Neither slot summary sits in the afternoon (~16:30 = 810 min after 03:00)
    expect(summary.slotSummaries[0].meanStartMinutes).toBe(360) // 09:00
    expect(summary.slotSummaries[1].meanStartMinutes).toBe(1260) // 00:00

    const blocks = buildTypicalClockBlocks({
      sessions: derived,
      timeRangeParts: [{ part: sleepWhen, questionLabel: 'Sleep' }],
    })
    expect(blocks).toHaveLength(2)
    expect(blocks[0].meanStartMinutes).toBe(360)
    expect(blocks[1].meanStartMinutes).toBe(1260)
  })

  it('reports start regularity labels accurately', () => {
    expect(calculateStartRegularity([100]).stdDevMinutes).toBeNull()
    expect(calculateStartRegularity([1200, 1220]).label).toBe('Very steady')
    expect(calculateStartRegularity([1200, 1260]).label).toBe('Steady')
    expect(calculateStartRegularity([1000, 1140]).label).toBe('Moderate')
    expect(calculateStartRegularity([600, 1000]).label).toBe('Variable')
  })
})
