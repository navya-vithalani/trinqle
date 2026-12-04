import { describe, it, expect, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'
import { TrinqleDB } from '../data/db'
import { SavedChartRepository } from '../data/repositories'
import {
  buildChapterDashboardModels,
  compileChartSpec,
  isChartModelEmpty,
  type ChartDatasetInput,
} from '../core/charts/compiler'
import {
  MAX_HOME_CHARTS,
  toggleSavedChartHome,
  toggleSavedChartStar,
} from '../core/charts/spec'
import type {
  Answer,
  AnswerLink,
  Day,
  Item,
  Library,
  Part,
  Question,
  Section,
} from '../data/types'

function buildFixtureDataset(includeTimeRange = true): ChartDatasetInput {
  const sections: Section[] = [
    { id: 'sec_1', name: 'Daily', icon: 'list-checks', order: 1, createdAt: 0, updatedAt: 0 },
  ]
  const questions: Question[] = [
    { id: 'q_fit', sectionId: 'sec_1', label: 'Fitness', order: 1, repeats: false, createdAt: 0, updatedAt: 0 },
    { id: 'q_mood', sectionId: 'sec_1', label: 'State', order: 2, repeats: false, createdAt: 0, updatedAt: 0 },
    { id: 'q_water', sectionId: 'sec_1', label: 'Water', order: 3, repeats: false, createdAt: 0, updatedAt: 0 },
    { id: 'q_notes', sectionId: 'sec_1', label: 'Notes', order: 4, repeats: false, createdAt: 0, updatedAt: 0 },
    { id: 'q_sleep', sectionId: 'sec_1', label: 'Sleep', order: 5, repeats: true, createdAt: 0, updatedAt: 0 },
  ]
  const parts: Part[] = [
    { id: 'p_fit', questionId: 'q_fit', label: 'Moved body', kind: 'yesno', level: 'core', gate: false, order: 1, config: {}, createdAt: 0, updatedAt: 0 },
    { id: 'p_mood', questionId: 'q_mood', label: 'Mood', kind: 'scale', level: 'core', gate: false, order: 1, config: { display: 'stars', divisions: 5 }, createdAt: 0, updatedAt: 0 },
    { id: 'p_water', questionId: 'q_water', label: 'Glasses', kind: 'number', level: 'core', gate: false, order: 1, config: { unit: 'cups', aggregate: 'sum' }, createdAt: 0, updatedAt: 0 },
    { id: 'p_tags', questionId: 'q_fit', label: 'Workout type', kind: 'library', level: 'extra', gate: false, order: 2, config: { libraryId: 'lib_wo', multi: true, creatable: true }, createdAt: 0, updatedAt: 0 },
    { id: 'p_notes', questionId: 'q_notes', label: 'Reflection', kind: 'text', level: 'core', gate: false, order: 1, config: { multiline: true }, createdAt: 0, updatedAt: 0 },
    ...(includeTimeRange
      ? [
          {
            id: 'p_sleep',
            questionId: 'q_sleep',
            label: 'When',
            kind: 'timerange' as const,
            level: 'core' as const,
            gate: false,
            order: 1,
            config: { snapMinutes: 5 },
            createdAt: 0,
            updatedAt: 0,
          },
        ]
      : []),
  ]
  const libraries: Library[] = [
    { id: 'lib_wo', name: 'Workouts', createdAt: 0, updatedAt: 0 },
  ]
  const items: Item[] = [
    { id: 'it_run', libraryId: 'lib_wo', name: 'Run', createdAt: 0, updatedAt: 0 },
    { id: 'it_yoga', libraryId: 'lib_wo', name: 'Yoga', createdAt: 0, updatedAt: 0 },
  ]
  const days: Day[] = [
    { date: '2026-11-01', chapterId: 'ch_1', dayRating: 4, filledAt: 1, backfilled: false, tz: 'UTC', updatedAt: 1 },
    { date: '2026-11-02', chapterId: 'ch_1', dayRating: 5, filledAt: 2, backfilled: false, tz: 'UTC', updatedAt: 2 },
  ]
  const answers: Answer[] = [
    { id: 'a1', date: '2026-11-01', questionId: 'q_fit', partId: 'p_fit', instance: 0, value: true, createdAt: 1, updatedAt: 1 },
    { id: 'a2', date: '2026-11-02', questionId: 'q_fit', partId: 'p_fit', instance: 0, value: false, createdAt: 2, updatedAt: 2 },
    { id: 'a3', date: '2026-11-01', questionId: 'q_mood', partId: 'p_mood', instance: 0, value: 6, createdAt: 1, updatedAt: 1 },
    { id: 'a4', date: '2026-11-02', questionId: 'q_mood', partId: 'p_mood', instance: 0, value: 8, createdAt: 2, updatedAt: 2 },
    { id: 'a5', date: '2026-11-01', questionId: 'q_water', partId: 'p_water', instance: 0, value: 7, createdAt: 1, updatedAt: 1 },
    { id: 'a6', date: '2026-11-02', questionId: 'q_water', partId: 'p_water', instance: 0, value: 9, createdAt: 2, updatedAt: 2 },
    { id: 'a7', date: '2026-11-01', questionId: 'q_fit', partId: 'p_tags', instance: 0, value: ['it_run'], createdAt: 1, updatedAt: 1 },
    { id: 'a8', date: '2026-11-02', questionId: 'q_notes', partId: 'p_notes', instance: 0, value: 'Quiet evening walk in cool air.', createdAt: 2, updatedAt: 2 },
    ...(includeTimeRange
      ? [
          {
            id: 'a9',
            date: '2026-11-01',
            questionId: 'q_sleep',
            partId: 'p_sleep',
            instance: 0,
            value: { start: '23:30', end: '07:00', crossesMidnight: true },
            createdAt: 1,
            updatedAt: 1,
          },
        ]
      : []),
  ]
  const answerLinks: AnswerLink[] = [
    { id: 'lnk_1', answerId: 'a7', date: '2026-11-01', libraryId: 'lib_wo', itemId: 'it_run', createdAt: 1, updatedAt: 1 },
  ]

  return {
    chapterStartDate: '2026-11-01',
    chapterEndDate: '2026-11-02',
    days,
    answers,
    answerLinks,
    sections,
    questions,
    parts,
    libraries,
    items,
    dayBoundaryMinutes: 180,
    timeFormat: '24h',
  }
}

describe('Feature 9: Unified Chart Compiler & SavedCharts Rules', () => {
  let db: TrinqleDB
  let repo: SavedChartRepository

  beforeEach(() => {
    db = new TrinqleDB(`test_dash_f9_${Date.now()}_${Math.random()}`)
    repo = new SavedChartRepository(db)
  })

  it('compiles specs for every chart type consistently', () => {
    const dataset = buildFixtureDataset(true)
    const models = buildChapterDashboardModels(dataset)

    const kinds = new Set(models.map((m) => m.kind))
    expect(kinds.has('polar_clock')).toBe(true)
    expect(kinds.has('yesno_heatmap')).toBe(true)
    expect(kinds.has('scale_number_series')).toBe(true)
    expect(kinds.has('text_heatmap')).toBe(true)
    expect(kinds.has('library_part')).toBe(true)
    expect(kinds.has('library_item')).toBe(true)
    expect(kinds.has('timerange_part')).toBe(true)

    const dayLines = compileChartSpec({ chartType: 'day_lines' }, dataset)
    expect(dayLines?.kind).toBe('day_lines')

    const yesNo = models.find((m) => m.kind === 'yesno_heatmap')
    expect(yesNo?.kind === 'yesno_heatmap' && yesNo.yesCount).toBe(1)
    expect(yesNo?.kind === 'yesno_heatmap' && yesNo.noCount).toBe(1)

    const numberCard = models.find(
      (m) => m.kind === 'scale_number_series' && m.partKind === 'number'
    )
    expect(numberCard?.kind === 'scale_number_series' && numberCard.displayStyle).toBe('bar')
    expect(numberCard?.kind === 'scale_number_series' && numberCard.unit).toBe('cups')

    const libItem = models.find((m) => m.kind === 'library_item')
    expect(libItem?.kind === 'library_item' && libItem.itemName).toBe('Run')
    expect(libItem?.kind === 'library_item' && libItem.parts[0]?.partId).toBe('p_tags')

    const customLine = compileChartSpec(
      { chartType: 'line', outcomeKey: 'q_mood.p_mood.value', range: 'chapter' },
      dataset
    )
    expect(customLine?.kind).toBe('custom_xy')
    expect(customLine?.kind === 'custom_xy' && customLine.points).toHaveLength(2)

    const customScatter = compileChartSpec(
      {
        chartType: 'scatter',
        outcomeKey: 'q_mood.p_mood.value',
        factorKey: 'q_water.p_water.value',
        lag: 0,
        range: 'chapter',
      },
      dataset
    )
    expect(customScatter?.kind).toBe('custom_xy')
    expect(customScatter?.kind === 'custom_xy' && customScatter.points).toHaveLength(2)
  })

  it('omits time-use overview when chapter has no timerange parts', () => {
    const noTime = buildFixtureDataset(false)
    const models = buildChapterDashboardModels(noTime)
    expect(models.some((m) => m.kind === 'polar_clock' || m.kind === 'timerange_part')).toBe(
      false
    )
    expect(compileChartSpec({ chartType: 'polar_clock' }, noTime)).toBeNull()
  })

  it('stars charts and enforces the 5-chart Home cap with replacement', async () => {
    // 1. Star toggles
    const s1 = await toggleSavedChartStar(repo, await repo.getAll(), {
      title: 'Fitness > Moved body',
      spec: { chartType: 'yesno', questionId: 'q_fit', partId: 'p_fit' },
    })
    expect(s1.starred).toBe(true)

    const s1Unstar = await toggleSavedChartStar(repo, await repo.getAll(), {
      title: 'Fitness > Moved body',
      spec: { chartType: 'yesno', questionId: 'q_fit', partId: 'p_fit' },
    })
    expect(s1Unstar.starred).toBe(false)

    // 2. Pin 5 charts to Home
    for (let i = 0; i < MAX_HOME_CHARTS; i++) {
      const res = await toggleSavedChartHome(repo, await repo.getAll(), {
        title: `Chart ${i + 1}`,
        spec: { chartType: 'scale_number', questionId: `q_${i}`, partId: `p_${i}` },
      })
      expect(res.status).toBe('updated')
    }

    const pinnedBefore = await repo.getHomeCharts()
    expect(pinnedBefore).toHaveLength(5)

    // 3. Attempting to pin a 6th prompts for replacement
    const sixthSpec = { chartType: 'text' as const, questionId: 'q_notes', partId: 'p_notes' }
    const attempt6 = await toggleSavedChartHome(repo, await repo.getAll(), {
      title: 'Notes > Reflection',
      spec: sixthSpec,
    })
    expect(attempt6.status).toBe('needs_replace')
    if (attempt6.status !== 'needs_replace') return
    expect(attempt6.currentHomeCharts).toHaveLength(5)

    // 4. Confirm replacement of the 2nd pinned chart
    const targetToReplace = attempt6.currentHomeCharts[1]
    const replaced = await toggleSavedChartHome(repo, await repo.getAll(), {
      title: 'Notes > Reflection',
      spec: sixthSpec,
      replaceChartId: targetToReplace.id,
    })
    expect(replaced.status).toBe('updated')

    const pinnedAfter = await repo.getHomeCharts()
    expect(pinnedAfter).toHaveLength(5)
    expect(pinnedAfter.some((c) => c.id === targetToReplace.id)).toBe(false)
    expect(pinnedAfter.some((c) => c.title === 'Notes > Reflection')).toBe(true)
  })

  it('flags empty chart models so Dashboard hides cards without data (C1)', () => {
    const populated = buildChapterDashboardModels(buildFixtureDataset(true))
    expect(populated.some((m) => !isChartModelEmpty(m))).toBe(true)

    const base = buildFixtureDataset(true)
    const emptyModels = buildChapterDashboardModels({
      ...base,
      days: [],
      answers: [],
      answerLinks: [],
    })
    expect(emptyModels.length).toBeGreaterThan(0)
    expect(emptyModels.every((m) => isChartModelEmpty(m))).toBe(true)
  })
})
