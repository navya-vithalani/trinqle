import 'fake-indexeddb/auto'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, it, expect, beforeEach } from 'vitest'
import { TrinqleDB } from '../data/db'
import {
  AnswerRepository,
  ChapterRepository,
  DayRepository,
  EntryRepository,
  flushPendingFactsRebuilds,
  LibraryRepository,
  SavedChartRepository,
  StudioRepository,
} from '../data/repositories'
import {
  buildExploreMetricDescriptors,
  compileExploreVisualFromFacts,
  loadDashboardSnapshot,
  normalizeDashboardChartKey,
  setDashboardChartDisplayMode,
  toggleDashboardChartHomePin,
  toggleDashboardChartStar,
} from '../core/dashboardCharts'
import { listDaysBetween } from '../core/logicalDay'
import { ChartCardVisual } from '../ui/charts/ChartCardVisual'
import { PolarClockVisual } from '../ui/charts/PolarClockVisual'
import { HomeChartCarousel } from '../ui/charts/HomeChartCarousel'

function makeTestDb() {
  return new TrinqleDB(`trinqle-b3-test-${Math.random().toString(36).slice(2)}`)
}

describe('Dashboard Compiler, Chart Visual Components & Explore', () => {
  let db: TrinqleDB

  beforeEach(async () => {
    db = makeTestDb()
    await db.open()
  })

  it('compiles cards by qubit kind, groups choice options, handles merged time + lone points, and migrates basic:* keys', async () => {
    const chapters = new ChapterRepository(db)
    const studio = new StudioRepository(db)
    const libs = new LibraryRepository(db)
    const days = new DayRepository(db)
    const entries = new EntryRepository(db)
    const answers = new AnswerRepository(db)
    const chartsRepo = new SavedChartRepository(db)

    const ch = await chapters.createChapter({ startDate: '2026-10-01', plannedEndDate: '2026-10-28' })
    const lib = await libs.createLibrary({ name: 'Tags', autoTag: false })
    const itRun = await libs.createItem(lib.id, 'Running')

    const jar = await studio.createJar({ title: 'Journal', validFrom: '2026-10-01' })
    const tr = await studio.createTrinket({
      jarId: jar.id,
      title: 'Check-in',
      repeats: true,
      rating: { mode: 'scale', display: 'slider' },
      validFrom: '2026-10-01',
    })
    const qYN = await studio.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Walked',
      validFrom: '2026-10-01',
    })
    const qOptA = await studio.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Tea',
      config: {
        choice: { groupId: 'drink_grp', groupTitle: 'Beverage', mode: 'single', display: 'row' },
      },
      validFrom: '2026-10-01',
    })
    const qOptB = await studio.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Coffee',
      config: {
        choice: { groupId: 'drink_grp', groupTitle: 'Beverage', mode: 'single', display: 'row' },
      },
      validFrom: '2026-10-01',
    })
    const qScale = await studio.createQubit({
      trinketId: tr.id,
      kind: 'scale',
      title: 'Energy',
      config: { display: 'slider' },
      validFrom: '2026-10-01',
    })
    const qNum = await studio.createQubit({
      trinketId: tr.id,
      kind: 'number',
      title: 'Water',
      config: { unit: 'cups' },
      validFrom: '2026-10-01',
    })
    const qTime = await studio.createQubit({
      trinketId: tr.id,
      kind: 'time',
      title: 'Focus',
      validFrom: '2026-10-01',
    })
    const qPoint = await studio.createQubit({
      trinketId: tr.id,
      kind: 'time',
      title: 'Wake',
      validFrom: '2026-10-01',
    })
    const qText = await studio.createQubit({
      trinketId: tr.id,
      kind: 'text',
      title: 'Journal',
      validFrom: '2026-10-01',
    })
    const qLib = await studio.createQubit({
      trinketId: tr.id,
      kind: 'library',
      title: 'Tags',
      config: { libraryId: lib.id, multi: true },
      validFrom: '2026-10-01',
    })

    // Seed legacy Phase-5 placeholder savedChart row (`basic:*`) to test safe backwards mapping
    await chartsRepo.saveChart({
      kind: 'premade',
      title: 'Day Rating',
      spec: { chartKey: 'basic:day_rating', placeholderPhase: 5 },
      starred: true,
      onHome: true,
      homeOrder: 1,
    })

    expect(normalizeDashboardChartKey('basic:day_rating')).toBe('v3:day_rating')
    expect(normalizeDashboardChartKey('basic:qubit:abc')).toBe('v3:qubit:abc')

    for (let i = 0; i < 4; i++) {
      const date = `2026-10-0${i + 1}`
      await days.saveDay({ date, chapterId: ch.id, dayRating: 4, updatedAt: Date.now(), tz: 'UTC' })
      const ent = await entries.createEntry({ date, trinketId: tr.id, rating: 7 + (i % 2) })
      await answers.replaceEntryAnswers(ent.id, {
        [qYN.id]: i % 2 === 0,
        [qOptA.id]: i === 0,
        [qOptB.id]: i > 0,
        [qScale.id]: 6 + i,
        [qNum.id]: 5 + i,
        [qTime.id]: { start: `${date}T09:00`, end: `${date}T10:30` },
        [qPoint.id]: { start: `${date}T07:15` },
        [qText.id]: `Day ${i + 1} reflection notes`,
        [qLib.id]: [itRun.id],
      })
    }

    await flushPendingFactsRebuilds(db)
    const snap = await loadDashboardSnapshot('2026-10-04', db)
    expect(snap.chapter?.id).toBe(ch.id)

    // Day Rating picked up legacy basic:* star & Home pin!
    const dayRatingCard = snap.cards.find((c) => c.chartKey === 'v3:day_rating')
    expect(dayRatingCard).toBeDefined()
    expect(dayRatingCard?.starred).toBe(true)
    expect(dayRatingCard?.onHome).toBe(true)

    // Choice group options grouped into ONE card titled "Beverage"
    const choiceCard = snap.cards.find((c) => c.visual.kind === 'choice_group')
    expect(choiceCard).toBeDefined()
    expect(choiceCard?.title).toBe('Beverage')
    expect(choiceCard?.visual.kind === 'choice_group' && choiceCard.visual.options).toHaveLength(2)

    // Polar Clock / Day Lines present and captures BOTH merged intervals AND lone start points
    const timeCard = snap.cards.find((c) => c.visual.kind === 'time_overview')
    expect(timeCard).toBeDefined()
    if (timeCard?.visual.kind === 'time_overview') {
      expect(timeCard.visual.blocks.length).toBe(2)
      expect(timeCard.visual.days[0].segments.length).toBe(1)
      expect(timeCard.visual.days[0].points.length).toBe(1)
    }

    // Library item bars populated cleanly
    const libCard = snap.cards.find((c) => c.viewFocus === 'libraries' && c.libraryId === lib.id)
    expect(libCard).toBeDefined()
    expect(libCard?.visual.kind === 'library_bars' && libCard.visual.bars[0].name).toBe('Running')

    // Persist Bar / Line toggle + Star + Pin
    const scaleCard = snap.cards.find((c) => c.chartKey === `v3:qubit:${qScale.id}`)!
    expect(scaleCard.displayMode).toBe('line')
    await setDashboardChartDisplayMode(scaleCard, 'bar', db)
    await toggleDashboardChartStar(scaleCard, db)
    const pinRes = await toggleDashboardChartHomePin(scaleCard, db)
    expect(pinRes.pinned).toBe(true)

    const reloaded = await loadDashboardSnapshot('2026-10-04', db)
    const scaleReloaded = reloaded.cards.find((c) => c.chartKey === `v3:qubit:${qScale.id}`)!
    expect(scaleReloaded.displayMode).toBe('bar')
    expect(scaleReloaded.starred).toBe(true)
    expect(scaleReloaded.onHome).toBe(true)

    // Render SVG/HTML visuals cleanly without runtime exceptions or empty output
    for (const c of reloaded.cards) {
      const markup = renderToStaticMarkup(<ChartCardVisual card={c} compact />)
      expect(markup.length).toBeGreaterThan(20)
    }
    if (timeCard?.visual.kind === 'time_overview') {
      const linesMarkup = renderToStaticMarkup(
        <PolarClockVisual visual={timeCard.visual} mode="day_lines" />
      )
      expect(linesMarkup).toContain('D1')
    }
    const carouselMarkup = renderToStaticMarkup(
      <HomeChartCarousel
        chapter={ch}
        todayLogicalDate="2026-10-04"
        days={[]}
        entries={[]}
        cycles={[]}
        dateFormat="dmy"
        heatmapMarker="face"
        stickersById={new Map()}
        isPracticeMode={false}
        pinnedCharts={reloaded.pinnedHomeCharts}
        onSelectDate={() => {}}
        onUnpinChart={() => {}}
      />
    )
    expect(carouselMarkup).toContain('snap-x')
    expect(carouselMarkup).toContain('Pinned chart')
  })

  it('compiles Explore line & scatter series with lag 0..3 from B1 FactRows', async () => {
    const ch = await new ChapterRepository(db).createChapter({
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-28',
    })
    const studio = new StudioRepository(db)
    const days = new DayRepository(db)
    const entries = new EntryRepository(db)
    const answers = new AnswerRepository(db)

    const jar = await studio.createJar({ title: 'Daily', validFrom: '2026-10-01' })
    const tr = await studio.createTrinket({ jarId: jar.id, title: 'Log', validFrom: '2026-10-01' })
    const qSteps = await studio.createQubit({
      trinketId: tr.id,
      kind: 'number',
      title: 'Steps',
      config: { unit: 'steps' },
      validFrom: '2026-10-01',
    })

    for (let i = 0; i < 6; i++) {
      const d = `2026-10-0${i + 1}`
      await days.saveDay({
        date: d,
        chapterId: ch.id,
        dayRating: ((i % 4) + 2) as 1 | 2 | 3 | 4 | 5,
        updatedAt: Date.now(),
        tz: 'UTC',
      })
      const ent = await entries.createEntry({ date: d, trinketId: tr.id })
      await answers.setAnswer(ent.id, qSteps.id, (i + 1) * 1000)
    }

    await flushPendingFactsRebuilds(db)
    const facts = await db.facts.orderBy('date').toArray()
    const desc = buildExploreMetricDescriptors({
      trinkets: [tr],
      qubits: [qSteps],
      items: [],
      facts,
      dayStartsAtMinutes: 180,
      timeFormat: '24h',
    })

    const scatter = compileExploreVisualFromFacts({
      facts,
      chapterDates: listDaysBetween('2026-10-01', '2026-10-28'),
      metrics: desc,
      outcomeKey: 'dayRating',
      factorKey: `qubit:${qSteps.id}`,
      chartType: 'scatter',
      lag: 1,
      range: 'chapter',
      dayStartsAtMinutes: 180,
      timeFormat: '24h',
    })

    expect(scatter.chartType).toBe('scatter')
    expect(scatter.scatterPoints).toHaveLength(5) // 6 days with lag +1 -> 5 paired points
    expect(scatter.statSummary).toContain('Spearman rho')
  })

  it('resets yes/no streaks across empty/unsaved days rather than bridging gaps', async () => {
    await new ChapterRepository(db).createChapter({
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-28',
    })
    const studio = new StudioRepository(db)
    const entries = new EntryRepository(db)
    const answers = new AnswerRepository(db)

    const jar = await studio.createJar({ title: 'Habits', validFrom: '2026-10-01' })
    const tr = await studio.createTrinket({ jarId: jar.id, title: 'Daily', validFrom: '2026-10-01' })
    const q = await studio.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Stretch',
      validFrom: '2026-10-01',
    })

    // Yes on Oct 1 & Oct 2, Oct 3 skipped (empty), Yes on Oct 4 -> longestStreak must be 2, not 3!
    for (const d of ['2026-10-01', '2026-10-02', '2026-10-04']) {
      const e = await entries.createEntry({ date: d, trinketId: tr.id })
      await answers.setAnswer(e.id, q.id, true)
    }
    await db.settings.put({
      key: 'modules',
      value: { cycle: false, trackingExtras: { streaks: true, targets: false } },
    })
    await flushPendingFactsRebuilds(db)

    const snap = await loadDashboardSnapshot('2026-10-04', db)
    const card = snap.cards.find((c) => c.qubitId === q.id)!
    expect(card.visual.kind === 'yesno' && card.visual.longestStreak).toBe(2)
    expect(card.visual.kind === 'yesno' && card.visual.currentStreak).toBe(1)
  })

  it('emits both start-time and duration cards for range Time qubits on Dashboard', async () => {
    await new ChapterRepository(db).createChapter({
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-28',
    })
    const studio = new StudioRepository(db)
    const entries = new EntryRepository(db)
    const answers = new AnswerRepository(db)

    const jar = await studio.createJar({ title: 'Rest', validFrom: '2026-10-01' })
    const tr = await studio.createTrinket({ jarId: jar.id, title: 'Sleep', validFrom: '2026-10-01' })
    const qSleep = await studio.createQubit({
      trinketId: tr.id,
      kind: 'time',
      title: 'Sleep',
      config: { mode: 'range' },
      validFrom: '2026-10-01',
    })

    const e = await entries.createEntry({ date: '2026-10-02', trinketId: tr.id })
    await answers.setAnswer(e.id, qSleep.id, {
      start: '2026-10-01T23:00',
      end: '2026-10-02T07:00',
    })
    await flushPendingFactsRebuilds(db)

    const snap = await loadDashboardSnapshot('2026-10-02', db)
    const sleepCards = snap.cards.filter((c) => c.qubitId === qSleep.id)
    expect(sleepCards.map((c) => c.chartKey)).toEqual([
      `v3:qubit:${qSleep.id}`,
      `v3:qubit:${qSleep.id}:start`,
    ])
  })
})
