import { describe, it, expect } from 'vitest'
import {
  calculateCycleStats,
  calculateAdaptiveBaseline,
  isEarlyEnd,
  isEarlyPeriodStart,
  daysSinceLastPeriodEnd,
  EARLY_PERIOD_THRESHOLD_DAYS,
  isForgottenEnd,
  getPhaseForCycleDay,
  getCycleBannerSummary,
  buildCycleRows,
  buildCycleRowsFromFacts,
  buildV3PeriodConditionalTrends,
  calculateCompletedCycleDayAverages,
  calculateCycleDayPatterns,
  evaluateCycleTargetedInsights,
  evaluateV3CycleTargetedInsights,
  buildPeriodConditionalTrends,
} from '../core/cycle'
import type { FactRow, Qubit, Trinket } from '../data/types'
import { getCyclePhaseForDate } from '../core/calendar'
import { addDays } from '../core/logicalDay'
import type { Answer, Cycle, Part, Question } from '../legacy/types'
import type { CycleRowSummary } from '../core/cycle'

describe('Menstrual Cycle Statistics & Prediction', () => {
  it('averages only completed-cycle values where at least two other cycles have data', () => {
    const makeRow = (
      id: string,
      endDate: string | undefined,
      dayOne: number | null,
      dayTwo: number | null
    ): CycleRowSummary => ({
      cycle: { id, startDate: '2026-01-01', endDate, createdAt: 0, updatedAt: 0 },
      lengthDays: 2,
      bleedDays: 0,
      cells: [dayOne, dayTwo].map((value, index) => ({
        date: addDays('2026-01-01', index),
        dayInCycle: index + 1,
        weekdayShort: 'Mo',
        isPeriodDay: false,
        selectedNormalizedValue: value,
        valuesByPartId: {},
      })),
    })
    const rows = [
      makeRow('open', undefined, 9, 8),
      makeRow('completed-1', '2026-01-02', 4, 10),
      makeRow('completed-2', '2026-01-02', 6, null),
      makeRow('completed-3', '2026-01-02', null, null),
      makeRow('other-open', undefined, 0, 0),
    ]

    expect(calculateCompletedCycleDayAverages(rows, 'open')).toEqual([
      { dayInCycle: 1, sampleCount: 2, avgNormalized: 5 },
    ])
  })

  it('requires at least 3 cycles for statistical predictions', () => {
    const fewCycles: Cycle[] = [
      {
        id: 'c1',
        startDate: '2026-08-01',
        endDate: '2026-08-05',
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: 'c2',
        startDate: '2026-08-29',
        endDate: '2026-09-02',
        createdAt: 0,
        updatedAt: 0,
      },
    ]

    const stats = calculateCycleStats(fewCycles)
    expect(stats.hasEnoughData).toBe(false)
    expect(stats.cycleCount).toBe(2)
    expect(stats.averageLengthDays).toBeNull()
    expect(stats.predictedNextStart).toBeNull()
  })

  it('calculates average length, standard deviation, and predicted start when >= 3 cycles', () => {
    // 3 regular 28-day intervals
    const cycles: Cycle[] = [
      {
        id: 'c1',
        startDate: '2026-06-01',
        endDate: '2026-06-05', // 5 days bleed
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: 'c2',
        startDate: '2026-06-29', // 28 days later
        endDate: '2026-07-03',
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: 'c3',
        startDate: '2026-07-27', // 28 days later
        endDate: '2026-07-31',
        createdAt: 0,
        updatedAt: 0,
      },
    ]

    const stats = calculateCycleStats(cycles)
    expect(stats.hasEnoughData).toBe(true)
    expect(stats.cycleCount).toBe(3)
    expect(stats.averageLengthDays).toBe(28)
    expect(stats.stdDevDays).toBe(0)
    // Next prediction is 2026-07-27 + 28 days = 2026-08-24
    expect(stats.predictedNextStart).toBe('2026-08-24')
    expect(stats.averageBleedDays).toBe(5)
  })

  it('initializes adaptive baseline with cold start 28d cycle and 5d period', () => {
    const baseline = calculateAdaptiveBaseline([])
    expect(baseline.avgCycleDays).toBe(28)
    expect(baseline.avgPeriodDays).toBe(5)
    expect(baseline.hasEnoughData).toBe(false)
  })

  it('filters outlier cycles (< 15 days or > 90 days) from adaptive rolling average', () => {
    const cyclesWithOutliers: Cycle[] = [
      {
        id: 'c1',
        startDate: '2026-01-01',
        endDate: '2026-01-06', // 5d bleed
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: 'c2',
        startDate: '2026-01-31', // 30d interval
        endDate: '2026-02-05', // 5d bleed
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: 'c3',
        startDate: '2026-02-10', // 10d interval (OUTLIER < 15 days)
        endDate: '2026-02-15',
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: 'c4',
        startDate: '2026-03-12', // 30d interval from c3
        endDate: '2026-03-17', // 5d bleed
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: 'c5',
        startDate: '2026-06-25', // 105d interval (OUTLIER > 90 days)
        endDate: '2026-06-30',
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: 'c6',
        startDate: '2026-07-25', // 30d interval
        endDate: '2026-07-30', // 5d bleed
        createdAt: 0,
        updatedAt: 0,
      },
    ]

    const baseline = calculateAdaptiveBaseline(cyclesWithOutliers)
    // The valid intervals should be 30 days
    expect(baseline.avgCycleDays).toBe(30)
    expect(baseline.avgPeriodDays).toBe(6)
  })

  it('correctly flags early end guardrail (< 3 days)', () => {
    // 1 day (started and ended on same day) -> early end (< 3 days)
    expect(isEarlyEnd('2026-10-01', '2026-10-01')).toBe(true)
    // 2 days (Oct 1 and Oct 2) -> early end (< 3 days)
    expect(isEarlyEnd('2026-10-01', '2026-10-02')).toBe(true)
    // 3 days (Oct 1, 2, 3) -> valid, not early end
    expect(isEarlyEnd('2026-10-01', '2026-10-03')).toBe(false)
    // 5 days (Oct 1 through Oct 5) -> not early end
    expect(isEarlyEnd('2026-10-01', '2026-10-05')).toBe(false)
  })

  it('correctly flags forgotten end guardrail (> 9 days)', () => {
    // 8 days passed (Oct 1 to Oct 8) -> false
    expect(isForgottenEnd('2026-10-01', '2026-10-08')).toBe(false)
    // 9 days passed (Oct 1 to Oct 9) -> false
    expect(isForgottenEnd('2026-10-01', '2026-10-09')).toBe(false)
    // 10 days passed (Oct 1 to Oct 10) -> true (> 9 days)
    expect(isForgottenEnd('2026-10-01', '2026-10-10')).toBe(true)
  })

  it('calculates the 4 menstrual phases accurately across cycle days', () => {
    expect(getPhaseForCycleDay(1, 28, 5).phase).toBe('menstrual')
    expect(getPhaseForCycleDay(5, 28, 5).phase).toBe('menstrual')
    expect(getPhaseForCycleDay(6, 28, 5).phase).toBe('follicular')
    expect(getPhaseForCycleDay(12, 28, 5).phase).toBe('follicular')
    expect(getPhaseForCycleDay(14, 28, 5).phase).toBe('ovulatory')
    expect(getPhaseForCycleDay(16, 28, 5).phase).toBe('ovulatory')
    expect(getPhaseForCycleDay(18, 28, 5).phase).toBe('luteal')
    expect(getPhaseForCycleDay(28, 28, 5).phase).toBe('luteal')
  })

  it('loosens outlier cap up to 90 days and suppresses predictions/phases when irregular or off', () => {
    const irregularCycles: Cycle[] = [
      { id: 'c1', startDate: '2026-01-01', endDate: '2026-01-05', createdAt: 0, updatedAt: 0 },
      { id: 'c2', startDate: '2026-02-25', endDate: '2026-03-01', createdAt: 0, updatedAt: 0 }, // +55d
      { id: 'c3', startDate: '2026-04-02', endDate: '2026-04-06', createdAt: 0, updatedAt: 0 }, // +36d
      { id: 'c4', startDate: '2026-06-16', endDate: '2026-06-21', createdAt: 0, updatedAt: 0 }, // +75d
    ]

    const baseline = calculateAdaptiveBaseline(irregularCycles)
    expect(baseline.hasEnoughData).toBe(true)
    expect(baseline.isRegular).toBe(false)
    expect(baseline.regularity).toBe('variable')
    expect(baseline.lengthRange).toEqual([36, 75])

    const stats = calculateCycleStats(irregularCycles, true)
    expect(stats.isRegular).toBe(false)
    expect(stats.predictedNextStart).toBeNull()
    expect(stats.recordedIntervals).toEqual([55, 36, 75])

    // Banner hides countdown/phase guesses when cycles are irregular
    const bannerIrreg = getCycleBannerSummary({
      cycles: irregularCycles,
      todayLogicalDate: '2026-07-01',
      predictionsEnabled: true,
    })
    expect(bannerIrreg.countdownLabel).toBeNull()
    expect(bannerIrreg.phaseLabel).toBe('36–75d range')

    // Calendar suppresses non-period predicted phases on irregular cycles
    const nonPeriodCalPhase = getCyclePhaseForDate('2026-07-01', irregularCycles, '2026-07-01')
    expect(nonPeriodCalPhase).toBeNull()

    // Regular cycles suppress predictions cleanly when predictionsEnabled is false
    const regularCycles: Cycle[] = [
      { id: 'r1', startDate: '2026-07-01', endDate: '2026-07-05', createdAt: 0, updatedAt: 0 },
      { id: 'r2', startDate: '2026-07-29', endDate: '2026-08-02', createdAt: 0, updatedAt: 0 },
      { id: 'r3', startDate: '2026-08-26', endDate: '2026-08-30', createdAt: 0, updatedAt: 0 },
    ]
    const regNoPred = calculateCycleStats(regularCycles, false)
    expect(regNoPred.isRegular).toBe(true)
    expect(regNoPred.predictedNextStart).toBeNull()
    const bannerNoPred = getCycleBannerSummary({
      cycles: regularCycles,
      todayLogicalDate: '2026-09-05',
      predictionsEnabled: false,
    })
    expect(bannerNoPred.countdownLabel).toBeNull()
  })

  it('builds continuous cycle rows, cycle-day pattern averages, and k-of-n targeted insights strictly on showOnCycle parts', () => {
    const cycles: Cycle[] = [
      { id: 'c1', startDate: '2026-07-01', endDate: '2026-07-05', createdAt: 0, updatedAt: 0 },
      { id: 'c2', startDate: '2026-07-29', endDate: '2026-08-02', createdAt: 0, updatedAt: 0 },
      { id: 'c3', startDate: '2026-08-26', endDate: '2026-08-30', createdAt: 0, updatedAt: 0 },
    ]
    const questions: Question[] = [
      {
        id: 'q_energy',
        sectionId: 's1',
        label: 'State of Mind',
        repeats: false,
        order: 0,
        createdAt: 0,
        updatedAt: 0,
      },
    ]
    const parts: Part[] = [
      {
        id: 'p_energy',
        questionId: 'q_energy',
        label: 'Energy level',
        kind: 'scale',
        level: 'core',
        showOnCycle: true,
        config: { display: 'faces', divisions: 10 },
        order: 0,
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: 'p_unflagged',
        questionId: 'q_energy',
        label: 'Unflagged scale',
        kind: 'scale',
        level: 'core',
        showOnCycle: false,
        config: { display: 'faces', divisions: 10 },
        order: 1,
        createdAt: 0,
        updatedAt: 0,
      },
    ]

    const answers: Answer[] = []
    for (const start of ['2026-07-01', '2026-07-29', '2026-08-26']) {
      for (let d = 0; d < 20; d++) {
        const iso = addDays(start, d)
        // Energy noticeably dips around days 1..5 in every cycle
        const val = d < 5 ? 3 : 8
        answers.push({
          id: `a_${iso}`,
          instance: 0,
          date: iso,
          partId: 'p_energy',
          questionId: 'q_energy',
          value: val,
          createdAt: 0,
          updatedAt: 0,
        })
      }
    }

    const rows = buildCycleRows({
      cycles,
      answers,
      parts,
      selectedScalePartId: 'p_energy',
      todayLogicalDate: '2026-09-14',
    })
    expect(rows.length).toBe(3)
    expect(rows[0].cells[0].selectedNormalizedValue).toBe(3)
    expect(rows[0].cells[10].selectedNormalizedValue).toBe(8)

    const patterns = calculateCycleDayPatterns(rows, 'p_energy')
    expect(patterns.find((p) => p.dayInCycle === 1)?.avgNormalized).toBe(3)
    expect(patterns.find((p) => p.dayInCycle === 10)?.avgNormalized).toBe(8)

    const targeted = evaluateCycleTargetedInsights({
      rows,
      flaggedParts: parts, // even passing all parts should only evaluate showOnCycle: true
      questions,
    })
    expect(targeted.length).toBe(1)
    expect(targeted[0].partId).toBe('p_energy')
    expect(targeted[0].enoughData).toBe(true)
    expect(targeted[0].sentence).toMatch(/In 3 of your last 3 cycles, energy level dipped around days 1 to 5/i)
  })

  it('computes trends strictly for showWhen.cycleActive conditional questions/parts during period days', () => {
    const cycles: Cycle[] = [
      { id: 'c1', startDate: '2026-10-01', endDate: '2026-10-04', createdAt: 0, updatedAt: 0 },
      { id: 'c2', startDate: '2026-10-29', endDate: '2026-11-01', createdAt: 0, updatedAt: 0 },
    ]
    const questions: Question[] = [
      {
        id: 'q_period',
        sectionId: 's1',
        label: 'Period Check',
        repeats: false,
        showWhen: { cycleActive: true },
        order: 0,
        createdAt: 0,
        updatedAt: 0,
      },
    ]
    const parts: Part[] = [
      {
        id: 'p_cramps',
        questionId: 'q_period',
        label: 'Cramps',
        kind: 'yesno',
        level: 'extra',
        config: {},
        order: 0,
        createdAt: 0,
        updatedAt: 0,
      },
      {
        id: 'p_flow',
        questionId: 'q_period',
        label: 'Flow comfort',
        kind: 'scale',
        level: 'extra',
        config: { display: 'blocks', divisions: 10 },
        order: 1,
        createdAt: 0,
        updatedAt: 0,
      },
    ]
    const answers: Answer[] = [
      { id: 'a1', date: '2026-10-01', questionId: 'q_period', partId: 'p_cramps', instance: 0, value: true, createdAt: 0, updatedAt: 0 },
      { id: 'a2', date: '2026-10-02', questionId: 'q_period', partId: 'p_cramps', instance: 0, value: false, createdAt: 0, updatedAt: 0 },
      { id: 'a3', date: '2026-10-29', questionId: 'q_period', partId: 'p_flow', instance: 0, value: 4, createdAt: 0, updatedAt: 0 },
      { id: 'a4', date: '2026-10-30', questionId: 'q_period', partId: 'p_flow', instance: 0, value: 8, createdAt: 0, updatedAt: 0 },
      // Non-period date should be excluded from period trends
      { id: 'a5', date: '2026-10-15', questionId: 'q_period', partId: 'p_flow', instance: 0, value: 10, createdAt: 0, updatedAt: 0 },
    ]
    const rows = buildCycleRows({
      cycles,
      answers,
      parts,
      todayLogicalDate: '2026-11-10',
    })
    const trends = buildPeriodConditionalTrends({
      rows,
      answers,
      questions,
      parts,
    })
    expect(trends).toHaveLength(2)
    expect(trends[0].summaryLabel).toMatch(/Yes on 50% of logged period days \(1\/2\)/)
    expect(trends[1].summaryLabel).toMatch(/Avg 6\/10 across 2 period days/)
  })

  it('requires confirmation before starting a period fewer than 20 days after the last ended (E1)', () => {
    expect(EARLY_PERIOD_THRESHOLD_DAYS).toBe(20)
    const cycles: Cycle[] = [
      {
        id: 'c1',
        startDate: '2026-10-25',
        endDate: '2026-11-01',
        createdAt: 0,
        updatedAt: 0,
      },
    ]

    // Day 19 after end -> early, prompt required
    expect(daysSinceLastPeriodEnd(cycles, '2026-11-20')).toBe(19)
    expect(isEarlyPeriodStart(cycles, '2026-11-20')).toEqual({
      early: true,
      daysSinceEnded: 19,
    })

    // Day 20 after end -> threshold reached, starts directly without prompt
    expect(daysSinceLastPeriodEnd(cycles, '2026-11-21')).toBe(20)
    expect(isEarlyPeriodStart(cycles, '2026-11-21')).toEqual({
      early: false,
      daysSinceEnded: 20,
    })

    // No completed periods -> not early
    expect(daysSinceLastPeriodEnd([], '2026-11-20')).toBeNull()
    expect(isEarlyPeriodStart([], '2026-11-20')).toEqual({
      early: false,
      daysSinceEnded: null,
    })
  })

  it('B6: builds cycle trends from B1 FactRow[] strictly for Qubits with showOnCycle === true', () => {
    const tr: Trinket = {
      id: 'tr_daily',
      jarId: 'j1',
      title: 'Daily',
      order: 1,
      repeats: false,
      label: { mode: 'none' },
      rating: { mode: 'none' },
      children: [],
      suggestOnTag: true,
      tagLabel: true,
      pinToCapture: false,
      validFrom: '2026-06-01',
      createdAt: 1,
      updatedAt: 1,
    }
    const qFlagged: Qubit = {
      id: 'q_energy',
      trinketId: 'tr_daily',
      kind: 'scale',
      title: 'Energy',
      order: 1,
      level: 'extra',
      config: { display: 'slider' },
      inherit: false,
      showOnCycle: true,
      validFrom: '2026-06-01',
      createdAt: 1,
      updatedAt: 1,
    }
    const qUnflagged: Qubit = {
      id: 'q_other',
      trinketId: 'tr_daily',
      kind: 'scale',
      title: 'Other',
      order: 2,
      level: 'extra',
      config: { display: 'slider' },
      inherit: false,
      showOnCycle: false,
      validFrom: '2026-06-01',
      createdAt: 1,
      updatedAt: 1,
    }
    const qPeriodOnly: Qubit = {
      id: 'q_cramps',
      trinketId: 'tr_daily',
      kind: 'yesno',
      title: 'Cramps',
      order: 3,
      level: 'extra',
      config: { noOnSavedDay: true },
      inherit: false,
      showWhen: { cycleActive: true },
      validFrom: '2026-06-01',
      createdAt: 1,
      updatedAt: 1,
    }

    const cycles: Cycle[] = [
      { id: 'c1', startDate: '2026-06-01', endDate: '2026-06-05', createdAt: 1, updatedAt: 1 },
      { id: 'c2', startDate: '2026-06-29', endDate: '2026-07-03', createdAt: 1, updatedAt: 1 },
      { id: 'c3', startDate: '2026-07-27', endDate: '2026-07-31', createdAt: 1, updatedAt: 1 },
    ]

    const facts: FactRow[] = []
    for (const c of cycles) {
      for (let d = 0; d < 27; d++) {
        const dateStr = addDays(c.startDate, d)
        const dayInCycle = d + 1
        // Energy consistently dips on days 1..4 (3) vs 8 otherwise
        const energy = dayInCycle <= 4 ? 3 : 8
        facts.push({
          date: dateStr,
          saved: true,
          metrics: {
            [`qubit:${qFlagged.id}`]: energy,
            [`qubit:${qUnflagged.id}`]: 5,
            ...(dayInCycle <= 5 ? { [`qubit:${qPeriodOnly.id}`]: dayInCycle <= 2 } : {}),
          },
          itemIds: [],
          entryRows: [],
          updatedAt: 1,
        })
      }
    }

    // Practice FactRow must be ignored
    facts.push({
      date: '2026-06-02',
      saved: true,
      practice: true,
      metrics: { [`qubit:${qFlagged.id}`]: 10 },
      itemIds: [],
      entryRows: [],
      updatedAt: 1,
    })

    const rows = buildCycleRowsFromFacts({
      cycles,
      facts,
      qubits: [qFlagged, qUnflagged, qPeriodOnly],
      selectedQubitId: qFlagged.id,
      todayLogicalDate: '2026-08-23',
    })
    expect(rows).toHaveLength(3)

    const targeted = evaluateV3CycleTargetedInsights({
      rows,
      flaggedQubits: [qFlagged, qUnflagged],
      trinketsById: new Map([[tr.id, tr]]),
    })
    expect(targeted).toHaveLength(1) // qUnflagged excluded cleanly
    expect(targeted[0].partId).toBe(qFlagged.id)
    expect(targeted[0].matchedCycles).toBe(3)
    expect(targeted[0].sentence).toContain('dipped around days 1 to 5')

    const periodTrends = buildV3PeriodConditionalTrends({
      rows,
      facts,
      qubits: [qFlagged, qPeriodOnly],
      trinketsById: new Map([[tr.id, tr]]),
      itemsById: new Map(),
    })
    expect(periodTrends).toHaveLength(1)
    expect(periodTrends[0].summaryLabel).toContain('Yes on 40% of period days (6/15)')
  })
})
