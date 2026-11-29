import { describe, it, expect } from 'vitest'
import type { Answer, AnswerLink, Day, Item, Library, Part, QotdEntry, Question, Section } from '../data/types'
import { addDays } from '../core/logicalDay'
import { generateInsights } from '../core/engine/generator'
import { compileChartSpec, type ChartDatasetInput } from '../core/charts/compiler'
import { buildMonthLayerCells } from '../core/calendar'

describe('Features 12 & 13: Session/Text/Target Insights, Explore Compiler & Calendar Padding', () => {
  it('surfaces planted session, text (phrase + days-that-read-alike), and target insights', () => {
    const start = '2026-08-01'
    const nDays = 40
    const days: Day[] = []
    const answers: Answer[] = []
    const answerLinks: AnswerLink[] = []
    const qotdEntries: QotdEntry[] = []

    const qDeep: Question = {
      id: 'q_deep',
      sectionId: 's1',
      label: 'Deep Work',
      order: 1,
      repeats: true,
      createdAt: 0,
      updatedAt: 0,
    }
    const qWater: Question = {
      id: 'q_water',
      sectionId: 's1',
      label: 'Hydration',
      order: 2,
      repeats: false,
      createdAt: 0,
      updatedAt: 0,
    }
    const qNotes: Question = {
      id: 'q_notes',
      sectionId: 's1',
      label: 'Journal',
      order: 3,
      repeats: false,
      createdAt: 0,
      updatedAt: 0,
    }
    const qFit: Question = {
      id: 'q_fit',
      sectionId: 's1',
      label: 'Movement',
      order: 4,
      repeats: false,
      createdAt: 0,
      updatedAt: 0,
    }

    const pWhen: Part = {
      id: 'p_deep_when',
      questionId: 'q_deep',
      label: 'Block',
      kind: 'timerange',
      level: 'core',
      gate: false,
      order: 1,
      config: {},
      createdAt: 0,
      updatedAt: 0,
    }
    const pFocusTag: Part = {
      id: 'p_deep_tag',
      questionId: 'q_deep',
      label: 'Focus tag',
      kind: 'library',
      level: 'extra',
      gate: false,
      order: 2,
      config: { libraryId: 'lib_tags', multi: true, creatable: true },
      createdAt: 0,
      updatedAt: 0,
    }
    const pWater: Part = {
      id: 'p_water',
      questionId: 'q_water',
      label: 'Glasses',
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
    const pNotes: Part = {
      id: 'p_notes',
      questionId: 'q_notes',
      label: 'Entry',
      kind: 'text',
      level: 'core',
      gate: false,
      order: 1,
      config: { multiline: true },
      createdAt: 0,
      updatedAt: 0,
    }
    const pFit: Part = {
      id: 'p_fit',
      questionId: 'q_fit',
      label: 'Exercised',
      kind: 'yesno',
      level: 'core',
      gate: false,
      order: 1,
      config: {},
      createdAt: 0,
      updatedAt: 0,
    }

    const items: Item[] = [
      { id: 'it_flow', libraryId: 'lib_tags', name: 'Flow State', createdAt: 0, updatedAt: 0 },
      { id: 'it_admin', libraryId: 'lib_tags', name: 'Admin', createdAt: 0, updatedAt: 0 },
    ]

    for (let i = 0; i < nDays; i++) {
      const date = addDays(start, i)
      const isStrongDay = i % 2 === 0
      const didFit = i % 2 === 0

      // Give each non-target note varied vocabulary while planting one strong days_alike pair (day 5 & day 25)
      let noteText = isStrongDay
        ? `project milestone alpha${i} beta${i} gamma${i} note${i * 7}`
        : `routine errands delta${i} epsilon${i} zeta${i} entry${i * 11}`
      if (i === 5 || i === 25) {
        noteText =
          'Lantern rainstorm tea ceramic teapot autumn sketchbook quiet balcony evening candle'
      }

      days.push({
        date,
        chapterId: 'ch_1',
        dayRating: isStrongDay ? 5 : 2,
        highlights: isStrongDay
          ? `quiet sunset walk in the park number ${i}`
          : `rushed traffic indoor chores day ${i}`,
        backfilled: false,
        filledAt: 1,
        updatedAt: 1,
        tz: 'UTC',
      })

      // Repeating time-range sessions (morning + afternoon on even days)
      answers.push({
        id: `${date}_s0`,
        date,
        questionId: 'q_deep',
        partId: 'p_deep_when',
        instance: 0,
        value: isStrongDay ? { start: '09:00', end: '11:30', crossesMidnight: false } : { start: '10:00', end: '10:30', crossesMidnight: false },
        createdAt: 1,
        updatedAt: 1,
      })
      answerLinks.push({
        id: `${date}_l0`,
        answerId: `${date}_s0_lib`,
        date,
        libraryId: 'lib_tags',
        itemId: isStrongDay ? 'it_flow' : 'it_admin',
        createdAt: 1,
        updatedAt: 1,
      })
      if (isStrongDay) {
        answers.push({
          id: `${date}_s1`,
          date,
          questionId: 'q_deep',
          partId: 'p_deep_when',
          instance: 1,
          value: { start: '14:00', end: '16:30', crossesMidnight: false },
          createdAt: 1,
          updatedAt: 1,
        })
      }

      // Hydration target >= 8 hit whenever Exercised = true
      answers.push({
        id: `${date}_fit`,
        date,
        questionId: 'q_fit',
        partId: 'p_fit',
        instance: 0,
        value: didFit,
        createdAt: 1,
        updatedAt: 1,
      })
      answers.push({
        id: `${date}_water`,
        date,
        questionId: 'q_water',
        partId: 'p_water',
        instance: 0,
        value: didFit ? 9 : 4,
        createdAt: 1,
        updatedAt: 1,
      })
      answers.push({
        id: `${date}_note`,
        date,
        questionId: 'q_notes',
        partId: 'p_notes',
        instance: 0,
        value: noteText,
        createdAt: 1,
        updatedAt: 1,
      })

      // Identical QOTD entries on different prompts should NOT be matched as days_alike!
      if (i === 10 || i === 11) {
        qotdEntries.push({
          id: `qotd_${i}`,
          date,
          promptText: `Prompt ${i}`,
          theme: 'Growth',
          answer: 'Unrelated zebra kaleidoscope umbrella bicycle fountain',
          rerollCount: 0,
          createdAt: 1,
          updatedAt: 1,
        })
      }
    }

    const resultOff = generateInsights({
      days,
      answers,
      questions: [qDeep, qWater, qNotes, qFit],
      parts: [pWhen, pFocusTag, pWater, pNotes, pFit],
      answerLinks,
      items,
      qotdEntries,
      options: { bar: 6.0, minShow: 30, trackingExtras: { targets: false } },
    })

    // Session finding present and clustered with session + day counts
    const sessionFinding = resultOff.insights.find((c) => c.test.testType === 'session_metric')
    expect(sessionFinding).toBeDefined()
    expect(sessionFinding!.facts.join(' ')).toMatch(/sessions/)

    // Text phrase & same-label days_alike findings present (with QOTD excluded from days_alike)
    const phraseFinding = resultOff.insights.find(
      (c) => c.kind === 'text' && c.highlightPhrase?.includes('quiet sunset')
    )
    expect(phraseFinding).toBeDefined()
    const alikeFinding = resultOff.insights.find(
      (c) => c.test.testType === 'days_alike' && c.signature.includes('part:p_notes')
    )
    expect(alikeFinding).toBeDefined()
    expect(
      resultOff.insights.some(
        (c) => c.test.testType === 'days_alike' && c.signature.includes('qotd')
      )
    ).toBe(false)
    expect(alikeFinding!.evidenceDays.map((e) => e.date)).toContain('2026-08-06')
    expect(alikeFinding!.evidenceDays.map((e) => e.date)).toContain('2026-08-26')

    // With targets OFF, zero 'target' insights are generated
    expect(resultOff.insights.some((c) => c.kind === 'target')).toBe(false)

    // With targets ON, 3rd category 'target' insights surface cleanly
    const resultOn = generateInsights({
      days,
      answers,
      questions: [qDeep, qWater, qNotes, qFit],
      parts: [pWhen, pFocusTag, pWater, pNotes, pFit],
      answerLinks,
      items,
      qotdEntries,
      options: { bar: 6.0, minShow: 35, trackingExtras: { targets: true } },
    })
    const targetFinding = resultOn.insights.find((c) => c.kind === 'target')
    expect(targetFinding).toBeDefined()
    expect(targetFinding!.test.testType).toBe('target_factor')
  })

  it('compiles Explore custom_xy specs with Day Rating, item factors, lag 0..3 & correlation trend', () => {
    const sections: Section[] = [
      { id: 's1', name: 'Main', icon: 'list-checks', order: 1, createdAt: 0, updatedAt: 0 },
    ]
    const questions: Question[] = [
      { id: 'q1', sectionId: 's1', label: 'Intake', order: 1, repeats: false, createdAt: 0, updatedAt: 0 },
    ]
    const parts: Part[] = [
      { id: 'p_num', questionId: 'q1', label: 'Water', kind: 'number', level: 'core', gate: false, order: 1, config: { unit: 'cups' }, createdAt: 0, updatedAt: 0 },
    ]
    const libraries: Library[] = [{ id: 'l1', name: 'Tags', createdAt: 0, updatedAt: 0 }]
    const items: Item[] = [{ id: 'it_run', libraryId: 'l1', name: 'Run', createdAt: 0, updatedAt: 0 }]

    const days: Day[] = [
      { date: '2026-09-01', chapterId: 'c1', dayRating: 2, backfilled: false, filledAt: 1, updatedAt: 1, tz: 'UTC' },
      { date: '2026-09-02', chapterId: 'c1', dayRating: 5, backfilled: false, filledAt: 1, updatedAt: 1, tz: 'UTC' },
      { date: '2026-09-03', chapterId: 'c1', dayRating: 2, backfilled: false, filledAt: 1, updatedAt: 1, tz: 'UTC' },
      { date: '2026-09-04', chapterId: 'c2', dayRating: 5, backfilled: false, filledAt: 1, updatedAt: 1, tz: 'UTC' },
    ]
    const answers: Answer[] = [
      { id: 'a1', date: '2026-09-01', questionId: 'q1', partId: 'p_num', instance: 0, value: 8, createdAt: 1, updatedAt: 1 },
      { id: 'a2', date: '2026-09-02', questionId: 'q1', partId: 'p_num', instance: 0, value: 3, createdAt: 1, updatedAt: 1 },
      { id: 'a3', date: '2026-09-03', questionId: 'q1', partId: 'p_num', instance: 0, value: 9, createdAt: 1, updatedAt: 1 },
    ]
    const links: AnswerLink[] = [
      { id: 'lk1', answerId: 'x', date: '2026-09-02', libraryId: 'l1', itemId: 'it_run', createdAt: 1, updatedAt: 1 },
      { id: 'lk2', answerId: 'y', date: '2026-09-04', libraryId: 'l1', itemId: 'it_run', createdAt: 1, updatedAt: 1 },
    ]

    const dataset: ChartDatasetInput = {
      chapterStartDate: '2026-09-03',
      chapterEndDate: '2026-09-04',
      days: days.slice(2),
      answers: answers.slice(2),
      answerLinks: links,
      sections,
      questions,
      parts,
      libraries,
      items,
      allUserDays: days,
      allUserAnswers: answers,
    }

    // All-data Scatter: p_num (lag 1) -> derived.dayRating (Sep 01 num -> Sep 02 rating, etc.)
    const laggedModel = compileChartSpec(
      { chartType: 'scatter', outcomeKey: 'derived.dayRating', factorKey: 'q1.p_num.value', lag: 1, range: 'all' },
      dataset
    )
    expect(laggedModel?.kind).toBe('custom_xy')
    if (laggedModel?.kind === 'custom_xy') {
      expect(laggedModel.points).toHaveLength(3)
      expect(laggedModel.correlation?.n).toBe(3)
      expect(laggedModel.correlation?.r).toBeGreaterThan(0.9)
    }

    // Library item binary factor -> derived.dayRating
    const itemFactorModel = compileChartSpec(
      { chartType: 'scatter', outcomeKey: 'derived.dayRating', factorKey: 'item:it_run', lag: 0, range: 'all' },
      dataset
    )
    if (itemFactorModel?.kind === 'custom_xy') {
      expect(itemFactorModel.factorIsBinary).toBe(true)
      expect(itemFactorModel.binaryComparison?.yesMean).toBe(10)
      expect(itemFactorModel.binaryComparison?.noMean).toBe(2.5)
    }
  })

  it('pads Monthly Calendar with dulled leading/trailing adjacent-month days when weekStart is provided', () => {
    // November 2026 starts on Sunday -> Monday start has 6 leading days (Oct 26..31) & 6 trailing days (Dec 1..6) = 42 slots
    const cells = buildMonthLayerCells({
      yearMonth: '2026-11',
      todayLogicalDate: '2026-11-15',
      days: [],
      monthAnswers: [],
      chapters: [],
      cycles: [],
      activeLayer: { id: 'rating', label: 'Day rating', kind: 'rating' },
      weekStart: 'Monday',
    })
    expect(cells).toHaveLength(42)
    expect(cells[0].date).toBe('2026-10-26')
    expect(cells[0].isAdjacentMonth).toBe(true)
    expect(cells[5].date).toBe('2026-10-31')
    expect(cells[6].date).toBe('2026-11-01')
    expect(cells[6].isAdjacentMonth).toBe(false)
    expect(cells[36].date).toBe('2026-12-01')
    expect(cells[36].isAdjacentMonth).toBe(true)
    expect(cells[41].date).toBe('2026-12-06')
  })
})
