import { describe, it, expect } from 'vitest'
import type { Answer, AnswerValue, Day, Part, Question, Section } from '../data/types'
import { compileChartSpec, type ChartDatasetInput } from '../core/charts/compiler'
import { clockToMinutesSinceBoundary, type SessionRecord } from '../core/sessions'
import {
  computePartTrackingStats,
  evaluatePartHitOnDate,
  formatTrackingTargetLabel,
} from '../core/tracking'

function makeDay(date: string): Day {
  return {
    date,
    chapterId: 'ch_curr',
    backfilled: false,
    filledAt: 0,
    updatedAt: 0,
    tz: 'UTC',
  }
}

function makeAnswer(date: string, partId: string, questionId: string, value: AnswerValue, instance = 0): Answer {
  return {
    id: `${date}_${partId}_${instance}`,
    date,
    questionId,
    partId,
    instance,
    value,
    createdAt: 0,
    updatedAt: 0,
  }
}

function makeSession(
  date: string,
  partId: string,
  startClock: string,
  endClock: string,
  durationMinutes: number,
  boundary = 180
): SessionRecord {
  const [sh, sm] = startClock.split(':').map(Number)
  const [eh, em] = endClock.split(':').map(Number)
  const startMinutes = clockToMinutesSinceBoundary(sh * 60 + sm, boundary)
  const crossesMidnight = sh * 60 + sm > eh * 60 + em
  const endMinutes = startMinutes + durationMinutes
  return {
    id: `${date}_${partId}_${startClock}`,
    date,
    questionId: 'q_time',
    questionLabel: 'Time block',
    partId,
    partLabel: 'When',
    instance: 0,
    repeats: true,
    startClock,
    endClock,
    crossesMidnight,
    durationMinutes,
    startMinutes,
    endMinutes,
    midpointMinutes: startMinutes + durationMinutes / 2,
    partValues: {},
    itemIds: [],
  }
}

describe('Feature 20: Tracking extras (hit logic, cross-chapter streaks, targets)', () => {
  const yesNoPart: Part = {
    id: 'p_fit',
    questionId: 'q_fit',
    label: 'Moved',
    kind: 'yesno',
    level: 'core',
    gate: false,
    order: 1,
    config: { tracking: { mode: 'yesno', want: 'yes' } },
    createdAt: 0,
    updatedAt: 0,
  }

  const avoidPart: Part = {
    id: 'p_avoid',
    questionId: 'q_avoid',
    label: 'Late caffeine',
    kind: 'yesno',
    level: 'core',
    gate: false,
    order: 1,
    config: { tracking: { mode: 'yesno', want: 'no' } },
    createdAt: 0,
    updatedAt: 0,
  }

  const numberPart: Part = {
    id: 'p_water',
    questionId: 'q_water',
    label: 'Water',
    kind: 'number',
    level: 'core',
    gate: false,
    order: 1,
    config: {
      unit: 'glasses',
      aggregate: 'sum',
      tracking: { mode: 'compare', op: 'gte', value: 8 },
    },
    createdAt: 0,
    updatedAt: 0,
  }

  const scalePart: Part = {
    id: 'p_mood',
    questionId: 'q_mood',
    label: 'Mood',
    kind: 'scale',
    level: 'core',
    gate: false,
    order: 1,
    config: {
      display: 'stars',
      divisions: 5,
      tracking: { mode: 'compare', op: 'gte', value: 8 }, // 4/5 stars on normalized 0..10 scale
    },
    createdAt: 0,
    updatedAt: 0,
  }

  const durationPart: Part = {
    id: 'p_study',
    questionId: 'q_time',
    label: 'Study',
    kind: 'timerange',
    level: 'core',
    gate: false,
    order: 1,
    config: {
      tracking: { mode: 'duration', op: 'gte', minutes: 120 },
    },
    createdAt: 0,
    updatedAt: 0,
  }

  const sleepPart: Part = {
    id: 'p_sleep',
    questionId: 'q_time',
    label: 'Sleep',
    kind: 'timerange',
    level: 'core',
    gate: false,
    order: 2,
    config: {
      tracking: { mode: 'window', start: '23:30', end: '07:00', toleranceMin: 30 },
    },
    createdAt: 0,
    updatedAt: 0,
  }

  it('evaluates hit rules accurately across all 4 tracking modes', () => {
    // 1. Yes/No (want yes and want no)
    expect(
      evaluatePartHitOnDate({
        part: yesNoPart,
        tracking: { mode: 'yesno', want: 'yes' },
        dayAnswers: [makeAnswer('2026-04-10', 'p_fit', 'q_fit', true)],
        daySessions: [],
      })
    ).toEqual({ answered: true, hit: true, windowDeviationMinutes: null })

    expect(
      evaluatePartHitOnDate({
        part: avoidPart,
        tracking: { mode: 'yesno', want: 'no' },
        dayAnswers: [makeAnswer('2026-04-10', 'p_avoid', 'q_avoid', false)],
        daySessions: [],
      })
    ).toEqual({ answered: true, hit: true, windowDeviationMinutes: null })

    expect(
      evaluatePartHitOnDate({
        part: avoidPart,
        tracking: { mode: 'yesno', want: 'no' },
        dayAnswers: [],
        daySessions: [],
      }).answered
    ).toBe(false)

    // 2. Compare (gte / lte / eq + number sum vs scale mean)
    expect(
      evaluatePartHitOnDate({
        part: numberPart,
        tracking: { mode: 'compare', op: 'gte', value: 8 },
        dayAnswers: [
          makeAnswer('2026-04-10', 'p_water', 'q_water', 5, 0),
          makeAnswer('2026-04-10', 'p_water', 'q_water', 3, 1),
        ],
        daySessions: [],
      }).hit
    ).toBe(true)

    expect(
      evaluatePartHitOnDate({
        part: numberPart,
        tracking: { mode: 'compare', op: 'lte', value: 6 },
        dayAnswers: [makeAnswer('2026-04-10', 'p_water', 'q_water', 7)],
        daySessions: [],
      }).hit
    ).toBe(false)

    expect(
      evaluatePartHitOnDate({
        part: scalePart,
        tracking: { mode: 'compare', op: 'eq', value: 8 },
        dayAnswers: [makeAnswer('2026-04-10', 'p_mood', 'q_mood', 8)],
        daySessions: [],
      }).hit
    ).toBe(true)

    // 3. Duration summed across multiple sessions on one day
    expect(
      evaluatePartHitOnDate({
        part: durationPart,
        tracking: { mode: 'duration', op: 'gte', minutes: 120 },
        dayAnswers: [],
        daySessions: [
          makeSession('2026-04-10', 'p_study', '09:00', '10:15', 75),
          makeSession('2026-04-10', 'p_study', '14:00', '14:50', 50),
        ],
      }).hit
    ).toBe(true)

    // 4. Midnight-crossing window (target 23:30-07:00 ±30m; actual 23:50-07:10 -> diff 20m & 10m -> hit, avg 15m)
    const windowHit = evaluatePartHitOnDate({
      part: sleepPart,
      tracking: { mode: 'window', start: '23:30', end: '07:00', toleranceMin: 30 },
      dayAnswers: [],
      daySessions: [makeSession('2026-04-10', 'p_sleep', '23:50', '07:10', 440)],
    })
    expect(windowHit.answered).toBe(true)
    expect(windowHit.hit).toBe(true)
    expect(windowHit.windowDeviationMinutes).toBe(15)

    // Missed window (actual 01:00-07:00 -> startDiff 90m > 30m -> miss, avg 45m)
    const windowMiss = evaluatePartHitOnDate({
      part: sleepPart,
      tracking: { mode: 'window', start: '23:30', end: '07:00', toleranceMin: 30 },
      dayAnswers: [],
      daySessions: [makeSession('2026-04-10', 'p_sleep', '01:00', '07:00', 360)],
    })
    expect(windowMiss.hit).toBe(false)
    expect(windowMiss.windowDeviationMinutes).toBe(45)
  })

  it('counts cross-chapter streaks, stops at unanswered days, and averages window deviation', () => {
    // Previous chapter dates: Apr 07 (miss), Apr 08 (hit), Apr 09 (hit)
    // Current chapter dates: Apr 10 (hit), Apr 11 (hit), Apr 12 (hit)
    // Cross-chapter streak = 5 days (Apr 08..Apr 12); chapter hits = 3 of 3 days
    const allDays = [
      makeDay('2026-04-06'),
      makeDay('2026-04-07'),
      makeDay('2026-04-08'),
      makeDay('2026-04-09'),
      makeDay('2026-04-10'),
      makeDay('2026-04-11'),
      makeDay('2026-04-12'),
    ]
    const allAnswers = [
      makeAnswer('2026-04-06', 'p_fit', 'q_fit', true),
      // Apr 07 intentionally missing/unanswered -> must break streak before Apr 08
      makeAnswer('2026-04-08', 'p_fit', 'q_fit', true),
      makeAnswer('2026-04-09', 'p_fit', 'q_fit', true),
      makeAnswer('2026-04-10', 'p_fit', 'q_fit', true),
      makeAnswer('2026-04-11', 'p_fit', 'q_fit', true),
      makeAnswer('2026-04-12', 'p_fit', 'q_fit', true),
    ]

    const yesNoStats = computePartTrackingStats({
      part: yesNoPart,
      allDays,
      allAnswers,
      allSessions: [],
      chapterStartDate: '2026-04-10',
      todayLogicalDate: '2026-04-12',
    })
    expect(yesNoStats?.currentStreak).toBe(5)
    expect(yesNoStats?.chapterHits).toBe(3)
    expect(yesNoStats?.chapterTotalDays).toBe(3)

    // Window average deviation over chapter Apr 10..Apr 12 (15m + 45m -> avg 30m)
    const sleepStats = computePartTrackingStats({
      part: sleepPart,
      allDays,
      allAnswers: [],
      allSessions: [
        makeSession('2026-04-10', 'p_sleep', '23:50', '07:10', 440),
        makeSession('2026-04-11', 'p_sleep', '01:00', '07:00', 360),
      ],
      chapterStartDate: '2026-04-10',
      todayLogicalDate: '2026-04-12',
    })
    expect(sleepStats?.chapterHits).toBe(1)
    expect(sleepStats?.chapterTotalDays).toBe(3)
    expect(sleepStats?.avgWindowDeviationMinutes).toBe(30)

    expect(formatTrackingTargetLabel(scalePart, { mode: 'compare', op: 'gte', value: 8 })).toBe('Goal: ≥ 4/5')
    expect(formatTrackingTargetLabel(numberPart, { mode: 'compare', op: 'gte', value: 8 })).toBe('Goal: ≥ 8 glasses')
    expect(formatTrackingTargetLabel(sleepPart, { mode: 'window', start: '23:30', end: '07:00', toleranceMin: 30 }, '24h')).toBe(
      'Window: 23:30–07:00 (±30m)'
    )
  })

  it('leaves charts completely unaltered when all Feature 20 settings are OFF, and attaches stats/targets when ON', () => {
    const sections: Section[] = [
      { id: 's1', name: 'Daily', icon: 'list-checks', order: 1, createdAt: 0, updatedAt: 0 },
    ]
    const questions: Question[] = [
      { id: 'q_fit', sectionId: 's1', label: 'Movement', order: 1, repeats: false, createdAt: 0, updatedAt: 0 },
      { id: 'q_water', sectionId: 's1', label: 'Hydration', order: 2, repeats: false, createdAt: 0, updatedAt: 0 },
    ]
    const baseDataset: ChartDatasetInput = {
      chapterStartDate: '2026-04-10',
      chapterEndDate: '2026-04-11',
      days: [makeDay('2026-04-10'), makeDay('2026-04-11')],
      answers: [
        makeAnswer('2026-04-10', 'p_fit', 'q_fit', true),
        makeAnswer('2026-04-11', 'p_fit', 'q_fit', true),
        makeAnswer('2026-04-10', 'p_water', 'q_water', 8),
      ],
      answerLinks: [],
      sections,
      questions,
      parts: [yesNoPart, numberPart],
      libraries: [],
      items: [],
      trackingExtras: { streaks: false, targets: false, addedLater: false },
    }

    const offYesNo = compileChartSpec({ chartType: 'yesno', partId: 'p_fit' }, baseDataset)
    const offNumber = compileChartSpec({ chartType: 'scale_number', partId: 'p_water' }, baseDataset)
    expect(offYesNo?.kind).toBe('yesno_heatmap')
    if (offYesNo?.kind === 'yesno_heatmap') {
      expect(offYesNo.trackingStats).toBeUndefined()
      expect(offYesNo.showStreaks).toBe(false)
      expect(offYesNo.showTargets).toBe(false)
    }
    expect(offNumber?.kind).toBe('scale_number_series')
    if (offNumber?.kind === 'scale_number_series') {
      expect(offNumber.tracking).toBeUndefined()
      expect(offNumber.showTargets).toBe(false)
    }

    const onDataset: ChartDatasetInput = {
      ...baseDataset,
      trackingExtras: { streaks: true, targets: true, addedLater: true },
    }
    const onYesNo = compileChartSpec({ chartType: 'yesno', partId: 'p_fit' }, onDataset)
    const onNumber = compileChartSpec({ chartType: 'scale_number', partId: 'p_water' }, onDataset)
    if (onYesNo?.kind === 'yesno_heatmap') {
      expect(onYesNo.trackingStats?.currentStreak).toBe(2)
      expect(onYesNo.showStreaks).toBe(true)
      expect(onYesNo.showTargets).toBe(true)
      expect(onYesNo.trackingTargetLabel).toBe('Goal: Yes')
    }
    if (onNumber?.kind === 'scale_number_series') {
      expect(onNumber.tracking?.mode).toBe('compare')
      expect(onNumber.showTargets).toBe(true)
      expect(onNumber.trackingTargetLabel).toBe('Goal: ≥ 8 glasses')
    }
  })
})
