import { describe, it, expect } from 'vitest'
import type { Answer, Chapter, Cycle, Day, Part, Question } from '../data/types'
import { MAX_HOME_CHARTS } from '../core/limits'
import {
  buildMonthLayerCells,
  getCyclePhaseForDate,
  listCalendarLayers,
  shiftMonth,
} from '../core/calendar'
import {
  buildHeatmapTiles,
  getDayFillMetrics,
  getLogicalDayEndMs,
  isDayAddedLater,
} from '../core/heatmap'

describe('Features 8 & 11: Month Calendar Layers, Heatmap Quantiles & Added-Later Logic', () => {
  const q1: Question = {
    id: 'q_main',
    sectionId: 's1',
    label: 'Daily Habit',
    order: 1,
    repeats: false,
    createdAt: 0,
    updatedAt: 0,
  }
  const qCond: Question = {
    id: 'q_cond',
    sectionId: 's1',
    label: 'Workout details',
    order: 2,
    repeats: false,
    createdAt: 0,
    updatedAt: 0,
  }

  const pYesNo: Part = {
    id: 'p_gate',
    questionId: 'q_main',
    label: 'Exercised',
    kind: 'yesno',
    level: 'core',
    gate: false,
    showInCalendar: true,
    order: 1,
    config: {},
    createdAt: 0,
    updatedAt: 0,
  }
  const pWater: Part = {
    id: 'p_water',
    questionId: 'q_main',
    label: 'Water',
    kind: 'number',
    level: 'core',
    gate: false,
    showInCalendar: true,
    order: 2,
    config: { unit: 'cups', aggregate: 'sum' },
    createdAt: 0,
    updatedAt: 0,
  }
  const pMood: Part = {
    id: 'p_mood',
    questionId: 'q_main',
    label: 'Mood',
    kind: 'scale',
    level: 'core',
    gate: false,
    showInCalendar: false, // NOT shown in calendar!
    order: 3,
    config: { display: 'stars', divisions: 5 },
    createdAt: 0,
    updatedAt: 0,
  }
  const pCondMinutes: Part = {
    id: 'p_cond_min',
    questionId: 'q_cond',
    label: 'Duration',
    kind: 'number',
    level: 'extra',
    gate: false,
    order: 1,
    showWhen: { partId: 'p_gate', op: 'eq', value: true },
    config: { unit: 'min' },
    createdAt: 0,
    updatedAt: 0,
  }

  it('exposes MAX_HOME_CHARTS from central limits.ts', () => {
    expect(MAX_HOME_CHARTS).toBe(5)
  })

  it('lists only enabled day identifiers, cycle (when on), and parts flagged showInCalendar', () => {
    const offAll = listCalendarLayers({
      dayIdentifiers: { sticker: false, word: false, colour: false },
      cycleEnabled: false,
      parts: [pYesNo, pWater, pMood],
      questions: [q1],
    })
    expect(offAll.map((l) => l.id)).toEqual(['rating', 'part:p_gate', 'part:p_water'])

    const onAll = listCalendarLayers({
      dayIdentifiers: { sticker: true, word: true, colour: true },
      cycleEnabled: true,
      parts: [pYesNo, pWater, pMood],
      questions: [q1],
    })
    expect(onAll.map((l) => l.id)).toEqual([
      'rating',
      'colour',
      'sticker',
      'cycle',
      'part:p_gate',
      'part:p_water',
    ])
    expect(onAll.some((l) => l.id === 'part:p_mood')).toBe(false)

    const retiredPart: Part = {
      ...pWater,
      id: 'p_old_water',
      label: 'Old Water',
      validFrom: '2026-01-01',
      validTo: '2026-02-01',
    }
    const withRetired = listCalendarLayers({
      dayIdentifiers: { sticker: false, word: false, colour: false },
      cycleEnabled: false,
      parts: [pYesNo, retiredPart],
      questions: [q1],
      referenceDate: '2026-02-15',
    })
    const activeEntry = withRetired.find((l) => l.id === 'part:p_gate')
    const retiredEntry = withRetired.find((l) => l.id === 'part:p_old_water')
    expect(activeEntry?.retired).toBe(false)
    expect(retiredEntry?.retired).toBe(true)
  })

  it('computes global quantile buckets across all user data, cycle phases, and chapter edges across months', () => {
    expect(shiftMonth('2026-01', -1)).toBe('2025-12')
    expect(shiftMonth('2026-12', 1)).toBe('2027-01')

    const closedChapter: Chapter = {
      id: 'ch_old',
      title: 'Old',
      status: 'closed',
      startDate: '2026-09-01',
      plannedEndDate: '2026-09-28',
      endDate: '2026-09-28',
      themeId: 'cozy',
      characterId: 'white-cat',
      createdAt: 0,
      updatedAt: 0,
    }
    const openChapter: Chapter = {
      id: 'ch_now',
      title: 'Now',
      status: 'open',
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-28',
      themeId: 'cozy',
      characterId: 'white-cat',
      createdAt: 0,
      updatedAt: 0,
    }

    const cycles: Cycle[] = [
      { id: 'cy1', startDate: '2026-09-10', endDate: '2026-09-14', createdAt: 0, updatedAt: 0 },
      { id: 'cy2', startDate: '2026-10-08', endDate: '2026-10-12', createdAt: 0, updatedAt: 0 },
    ]
    expect(getCyclePhaseForDate('2026-10-09', cycles, '2026-10-20')?.isPeriodDay).toBe(true)
    expect(getCyclePhaseForDate('2026-10-21', cycles, '2026-10-20')?.phase).toBe('ovulatory')

    // All user answers span 2..12 across chapters, while October only has a single day logged at value 4
    const allWaterAnswers: Answer[] = [
      { id: 'w1', date: '2026-09-02', questionId: 'q_main', partId: 'p_water', instance: 0, value: 2, createdAt: 1, updatedAt: 1 },
      { id: 'w2', date: '2026-09-05', questionId: 'q_main', partId: 'p_water', instance: 0, value: 4, createdAt: 1, updatedAt: 1 },
      { id: 'w3', date: '2026-09-09', questionId: 'q_main', partId: 'p_water', instance: 0, value: 8, createdAt: 1, updatedAt: 1 },
      { id: 'w4', date: '2026-09-15', questionId: 'q_main', partId: 'p_water', instance: 0, value: 12, createdAt: 1, updatedAt: 1 },
      { id: 'w5', date: '2026-10-03', questionId: 'q_main', partId: 'p_water', instance: 0, value: 4, createdAt: 1, updatedAt: 1 },
    ]

    const waterLayer = {
      id: 'part:p_water',
      label: 'Water',
      kind: 'part' as const,
      part: pWater,
      questionLabel: 'Daily Habit',
    }

    const octCells = buildMonthLayerCells({
      yearMonth: '2026-10',
      todayLogicalDate: '2026-10-15',
      days: [],
      monthAnswers: allWaterAnswers.filter((a) => a.date.startsWith('2026-10')),
      allPartAnswersForQuantiles: allWaterAnswers,
      chapters: [closedChapter, openChapter],
      cycles,
      activeLayer: waterLayer,
    })

    const oct1 = octCells.find((c) => c.date === '2026-10-01')!
    const oct3 = octCells.find((c) => c.date === '2026-10-03')!
    expect(oct1.chapterEdge).toBe('start')
    expect(oct1.isClosedChapter).toBe(false)
    // Global cutpoints for [2, 4, 4, 8, 12] -> 4 lands in bucket 2 or 3 (not bucket 5 just because it's the only Oct entry!)
    expect(oct3.layerDisplay.kind).toBe('number')
    if (oct3.layerDisplay.kind === 'number') {
      expect(oct3.layerDisplay.bucket).toBeLessThanOrEqual(3)
    }

    const sepCells = buildMonthLayerCells({
      yearMonth: '2026-09',
      todayLogicalDate: '2026-10-15',
      days: [],
      monthAnswers: [],
      chapters: [closedChapter, openChapter],
      cycles,
      activeLayer: { id: 'rating', label: 'Day rating', kind: 'rating' },
    })
    const sep10 = sepCells.find((c) => c.date === '2026-09-10')!
    expect(sep10.isClosedChapter).toBe(true)
  })

  it('excludes unreachable parts from heatmap denominator and flags majority added-later days', () => {
    const ch: Chapter = {
      id: 'ch1',
      title: 'Test Ch',
      status: 'open',
      startDate: '2026-11-01',
      plannedEndDate: '2026-11-28',
      themeId: 'cozy',
      characterId: 'white-cat',
      createdAt: 0,
      updatedAt: 0,
    }

    const cutoffNov1 = getLogicalDayEndMs('2026-11-01', '21:00', '03:00')

    // On Nov 1: gate p_gate = false -> p_cond_min is UNREACHABLE (only 3 base parts reachable!)
    // On Nov 2: gate p_gate = true  -> p_cond_min IS REACHABLE (4 parts reachable!)
    const answers: Answer[] = [
      { id: 'a1', date: '2026-11-01', questionId: 'q_main', partId: 'p_gate', instance: 0, value: false, createdAt: cutoffNov1 - 5000, updatedAt: cutoffNov1 - 5000 },
      { id: 'a2', date: '2026-11-01', questionId: 'q_main', partId: 'p_water', instance: 0, value: 6, createdAt: cutoffNov1 + 60_000, updatedAt: cutoffNov1 + 60_000 },
      { id: 'a3', date: '2026-11-01', questionId: 'q_main', partId: 'p_mood', instance: 0, value: 7, createdAt: cutoffNov1 + 60_000, updatedAt: cutoffNov1 + 60_000 },
      { id: 'a4', date: '2026-11-02', questionId: 'q_main', partId: 'p_gate', instance: 0, value: true, createdAt: 1000, updatedAt: 1000 },
    ]

    const nov1Metrics = getDayFillMetrics({
      date: '2026-11-01',
      snapshot: { questions: [q1, qCond], parts: [pYesNo, pWater, pMood, pCondMinutes] },
      dayAnswers: answers.filter((a) => a.date === '2026-11-01'),
      cycles: [],
    })
    expect(nov1Metrics.totalReachable).toBe(3)
    expect(nov1Metrics.answeredReachable).toBe(3)
    expect(nov1Metrics.share).toBe(1)
    expect(nov1Metrics.unansweredParts).toHaveLength(0)

    const nov2Metrics = getDayFillMetrics({
      date: '2026-11-02',
      snapshot: { questions: [q1, qCond], parts: [pYesNo, pWater, pMood, pCondMinutes] },
      dayAnswers: answers.filter((a) => a.date === '2026-11-02'),
      cycles: [],
    })
    expect(nov2Metrics.totalReachable).toBe(4)
    expect(nov2Metrics.answeredReachable).toBe(1)
    expect(nov2Metrics.unansweredParts.map((u) => u.part.id)).toContain('p_cond_min')

    // 2 of 3 answers created after 03:00 AM next day -> majority added-later = true
    expect(
      isDayAddedLater(
        '2026-11-01',
        answers.filter((a) => a.date === '2026-11-01'),
        '21:00',
        '03:00'
      )
    ).toBe(true)

    const days: Day[] = [
      { date: '2026-11-01', chapterId: 'ch1', dayRating: 4, filledAt: 1, backfilled: false, tz: 'UTC', updatedAt: 1 },
    ]
    const tiles = buildHeatmapTiles({
      chapter: ch,
      todayLogicalDate: '2026-11-03',
      days,
      allUserDays: days,
      answers,
      questions: [q1, qCond],
      parts: [pYesNo, pWater, pMood, pCondMinutes],
      cycles: [],
      windowStart: '21:00',
      windowEnd: '03:00',
    })

    expect(tiles).toHaveLength(3)
    expect(tiles[0].addedLater).toBe(true)
    expect(tiles[0].intensityStep).toBeGreaterThanOrEqual(4)
    expect(tiles[2].intensityStep).toBe(0) // Nov 3 unfilled
  })

  it('A2: excludes gated sibling parts when question gate is off, and counts them when gate is on', () => {
    const qGated: Question = {
      id: 'q_gated',
      sectionId: 's1',
      label: 'Coffee',
      order: 3,
      repeats: false,
      createdAt: 0,
      updatedAt: 0,
    }
    const gatePart: Part = {
      id: 'p_coffee_gate',
      questionId: 'q_gated',
      label: 'Had coffee?',
      kind: 'yesno',
      level: 'core',
      gate: true,
      order: 1,
      config: {},
      createdAt: 0,
      updatedAt: 0,
    }
    const cupsPart: Part = {
      id: 'p_coffee_cups',
      questionId: 'q_gated',
      label: 'Cups',
      kind: 'number',
      level: 'extra',
      gate: false,
      order: 2,
      config: { unit: 'cups' },
      createdAt: 0,
      updatedAt: 0,
    }

    const gateOff = getDayFillMetrics({
      date: '2026-11-05',
      snapshot: { questions: [qGated], parts: [gatePart, cupsPart] },
      dayAnswers: [
        {
          id: 'g_off',
          date: '2026-11-05',
          questionId: 'q_gated',
          partId: 'p_coffee_gate',
          instance: 0,
          value: false,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      cycles: [],
    })
    expect(gateOff.totalReachable).toBe(1)
    expect(gateOff.unansweredParts).toHaveLength(0)

    const gateOn = getDayFillMetrics({
      date: '2026-11-06',
      snapshot: { questions: [qGated], parts: [gatePart, cupsPart] },
      dayAnswers: [
        {
          id: 'g_on',
          date: '2026-11-06',
          questionId: 'q_gated',
          partId: 'p_coffee_gate',
          instance: 0,
          value: true,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      cycles: [],
    })
    expect(gateOn.totalReachable).toBe(2)
    expect(gateOn.answeredReachable).toBe(1)
    expect(gateOn.unansweredParts.map((u) => u.part.id)).toEqual(['p_coffee_cups'])
  })
})
