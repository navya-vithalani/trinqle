import 'fake-indexeddb/auto'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, it, expect, beforeEach } from 'vitest'
import { TrinqleDB } from '../data/db'
import {
  AnswerRepository,
  ChapterRepository,
  DayRepository,
  EntryRepository,
  LibraryRepository,
  StudioRepository,
} from '../data/repositories'
import {
  filterTrinketHistoryRecords,
  loadTrinketHistoryData,
  summarizeTrinketHistory,
  type TrinketHistoryRecord,
} from '../core/trinketHistory'
import { TrinketHistoryModal } from '../ui/screens/TrinketHistoryModal'

function makeTestDb() {
  return new TrinqleDB(`trinqle-b4-test-${Math.random().toString(36).slice(2)}`)
}

describe('Trinket History Loader, AND-Combined Filters, UI & Performance', () => {
  let db: TrinqleDB

  beforeEach(async () => {
    db = makeTestDb()
    await db.open()
  })

  it('filters entries newest-first by every filter alone and combined with AND logic', async () => {
    const ch = await new ChapterRepository(db).createChapter({
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-28',
    })
    const libs = new LibraryRepository(db)
    const studio = new StudioRepository(db)
    const days = new DayRepository(db)
    const entries = new EntryRepository(db)
    const answers = new AnswerRepository(db)

    const lib = await libs.createLibrary({ name: 'Activities', autoTag: false })
    const itCardioOld = await libs.createItem(lib.id, 'Jogging')
    const itCardio = await libs.createItem(lib.id, 'Running')
    await libs.mergeItems(lib.id, itCardioOld.id, itCardio.id)
    const itRead = await libs.createItem(lib.id, 'Reading')

    const jar = await studio.createJar({ title: 'Daily', validFrom: '2026-10-01' })
    const tr = await studio.createTrinket({
      jarId: jar.id,
      title: 'Session',
      repeats: true,
      validFrom: '2026-10-01',
    })
    const qYN = await studio.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Warmup',
      config: { noOnSavedDay: true },
      validFrom: '2026-10-01',
    })
    const qScale = await studio.createQubit({
      trinketId: tr.id,
      kind: 'scale',
      title: 'Intensity',
      config: { display: 'slider' },
      validFrom: '2026-10-01',
    })
    const qNum = await studio.createQubit({
      trinketId: tr.id,
      kind: 'number',
      title: 'Distance',
      config: { unit: 'km' },
      validFrom: '2026-10-01',
    })
    const qTime = await studio.createQubit({
      trinketId: tr.id,
      kind: 'time',
      title: 'Window',
      validFrom: '2026-10-01',
    })
    const qText = await studio.createQubit({
      trinketId: tr.id,
      kind: 'text',
      title: 'Notes',
      validFrom: '2026-10-01',
    })
    const qLink = await studio.createQubit({
      trinketId: tr.id,
      kind: 'link',
      title: 'Route',
      validFrom: '2026-10-01',
    })
    const qLib = await studio.createQubit({
      trinketId: tr.id,
      kind: 'library',
      title: 'Type',
      config: { libraryId: lib.id, multi: true },
      validFrom: '2026-10-01',
    })
    const qChoice = await studio.createQubit({
      trinketId: tr.id,
      kind: 'choice',
      title: 'Terrain',
      config: {
        mode: 'single',
        display: 'buttons',
        options: [
          { id: 'opt_road', importKey: 'road', title: 'Road' },
          { id: 'opt_trail', importKey: 'trail', title: 'Trail' },
        ],
      },
      validFrom: '2026-10-01',
    })

    // Entry 1 (2026-10-02): Morning 08:00-09:00 (60m), Warmup=Yes, Intensity=8, Distance=5, Road, Running (old canonical)
    await days.saveDay({ date: '2026-10-02', chapterId: ch.id, savedAt: Date.now(), updatedAt: Date.now(), tz: 'UTC' })
    const e1 = await entries.createEntry({ date: '2026-10-02', trinketId: tr.id })
    await answers.replaceEntryAnswers(e1.id, {
      [qYN.id]: true,
      [qScale.id]: 8,
      [qNum.id]: 5,
      [qTime.id]: { start: '2026-10-02T08:00', end: '2026-10-02T09:00' },
      [qText.id]: 'Crisp morning river loop',
      [qLink.id]: { url: 'https://maps.example.com/river', title: 'River Track' },
      [qLib.id]: [itCardioOld.id],
      [qChoice.id]: ['opt_road'],
    })

    // Entry 2 (2026-10-05): Evening 18:30-19:00 (30m), Warmup=unanswered (saved -> No), Intensity=4, Distance=10
    await days.saveDay({ date: '2026-10-05', chapterId: ch.id, savedAt: Date.now(), updatedAt: Date.now(), tz: 'UTC' })
    const e2 = await entries.createEntry({ date: '2026-10-05', trinketId: tr.id })
    await answers.replaceEntryAnswers(e2.id, {
      [qScale.id]: 4,
      [qNum.id]: 10,
      [qTime.id]: { start: '2026-10-05T18:30', end: '2026-10-05T19:00' },
      [qText.id]: 'Quiet evening chapter reading',
      [qLink.id]: { url: 'https://books.example.org/essay', title: 'Essay Link' },
      [qLib.id]: [itRead.id],
    })

    // Entry 3 (2026-10-09): Morning 07:00-08:30 (90m), Warmup=Yes, Intensity=9, Distance=8, Trail
    await days.saveDay({ date: '2026-10-09', chapterId: ch.id, savedAt: Date.now(), updatedAt: Date.now(), tz: 'UTC' })
    const e3 = await entries.createEntry({ date: '2026-10-09', trinketId: tr.id })
    await answers.replaceEntryAnswers(e3.id, {
      [qYN.id]: true,
      [qScale.id]: 9,
      [qNum.id]: 8,
      [qTime.id]: { start: '2026-10-09T07:00', end: '2026-10-09T08:30' },
      [qText.id]: 'Strong hill trail run',
      [qLink.id]: { url: 'https://maps.example.com/hill', title: 'Hill Trail' },
      [qLib.id]: [itCardio.id],
      [qChoice.id]: ['opt_trail'],
    })

    const data = await loadTrinketHistoryData(tr.id, db)
    expect(data.records.map((r) => r.entry.id)).toEqual([e3.id, e2.id, e1.id]) // newest-first

    // 1. Date range filter
    expect(
      filterTrinketHistoryRecords(data.records, { dateFrom: '2026-10-04', dateTo: '2026-10-06' }).map(
        (r) => r.entry.id
      )
    ).toEqual([e2.id])

    // 2. Tag / canonical library item filter
    expect(
      filterTrinketHistoryRecords(data.records, { tagOrItemId: itCardio.id }).map((r) => r.entry.id)
    ).toEqual([e3.id, e1.id])

    // 3. Choice option filter
    expect(
      filterTrinketHistoryRecords(data.records, {
        qubitFilters: { [qChoice.id]: { kind: 'choice', optionId: 'opt_trail' } },
      }).map((r) => r.entry.id)
    ).toEqual([e3.id])

    // 4. Yes/No filter (including saved-day unanswered -> No)
    expect(
      filterTrinketHistoryRecords(data.records, {
        qubitFilters: { [qYN.id]: { kind: 'yesno', value: 'no' } },
      }).map((r) => r.entry.id)
    ).toEqual([e2.id])

    // 5. Scale min filter
    expect(
      filterTrinketHistoryRecords(data.records, {
        qubitFilters: { [qScale.id]: { kind: 'scale', min: 9 } },
      }).map((r) => r.entry.id)
    ).toEqual([e3.id])

    // 6. Number range filter
    expect(
      filterTrinketHistoryRecords(data.records, {
        qubitFilters: { [qNum.id]: { kind: 'number', min: 6, max: 9 } },
      }).map((r) => r.entry.id)
    ).toEqual([e3.id])

    // 7. Time duration & time-of-day period filters
    expect(
      filterTrinketHistoryRecords(data.records, {
        qubitFilters: { [qTime.id]: { kind: 'time', minDurationMin: 45, period: 'morning' } },
      }).map((r) => r.entry.id)
    ).toEqual([e3.id, e1.id])
    expect(
      filterTrinketHistoryRecords(data.records, {
        qubitFilters: { [qTime.id]: { kind: 'time', period: 'evening' } },
      }).map((r) => r.entry.id)
    ).toEqual([e2.id])

    // 8. Text contains & Link contains
    expect(
      filterTrinketHistoryRecords(data.records, {
        qubitFilters: { [qText.id]: { kind: 'text', contains: 'river' } },
      }).map((r) => r.entry.id)
    ).toEqual([e1.id])
    expect(
      filterTrinketHistoryRecords(data.records, {
        qubitFilters: { [qLink.id]: { kind: 'link', contains: 'hill' } },
      }).map((r) => r.entry.id)
    ).toEqual([e3.id])

    // 9. Combined AND query across date + tag + qubit filters
    const combined = filterTrinketHistoryRecords(data.records, {
      dateFrom: '2026-10-01',
      dateTo: '2026-10-10',
      tagOrItemId: itCardio.id,
      qubitFilters: {
        [qYN.id]: { kind: 'yesno', value: 'yes' },
        [qScale.id]: { kind: 'scale', min: 9 },
        [qNum.id]: { kind: 'number', min: 7, max: 9 },
        [qTime.id]: { kind: 'time', minDurationMin: 75, period: 'morning' },
        [qText.id]: { kind: 'text', contains: 'trail' },
        [qLink.id]: { kind: 'link', contains: 'maps.example.com' },
        [qChoice.id]: { kind: 'choice', optionId: 'opt_trail' },
      },
    })
    expect(combined.map((r) => r.entry.id)).toEqual([e3.id])

    const stats = summarizeTrinketHistory(combined, data.qubits)
    expect(stats.totalEntries).toBe(1)
    expect(stats.distinctDays).toBe(1)

    // Render modal cleanly
    const modalHtml = renderToStaticMarkup(
      <TrinketHistoryModal isOpen trinketId={tr.id} onClose={() => {}} />
    )
    expect(modalHtml).toContain('Trinket History')
  })

  it('filters 1,500 full-history records under 50ms', () => {
    const records: TrinketHistoryRecord[] = []
    for (let i = 0; i < 1500; i++) {
      const m = String((i % 7) + 3).padStart(2, '0')
      const d = String((i % 28) + 1).padStart(2, '0')
      records.push({
        entry: {
          id: `e_${i}`,
          date: `2026-${m}-${d}`,
          trinketId: 'tr1',
          instance: 1,
          starred: i % 5 === 0,
          createdAt: i,
          updatedAt: i,
        },
        displayLabel: `Session ${i}`,
        daySaved: true,
        effectiveValues: {
          q_yn: i % 2 === 0,
          q_scale: (i % 10) + 1,
          q_num: i % 50,
          q_time: { start: `2026-${m}-${d}T08:00`, end: `2026-${m}-${d}T09:15` },
          q_text: i % 3 === 0 ? 'outdoor morning run' : 'indoor gym session',
        },
        canonicalItemIds: [i % 4 === 0 ? 'item_run' : 'item_gym'],
        textFragments: [],
      })
    }

    const t0 = performance.now()
    const filtered = filterTrinketHistoryRecords(records, {
      dateFrom: '2026-03-01',
      dateTo: '2026-10-31',
      tagOrItemId: 'item_run',
      qubitFilters: {
        q_yn: { kind: 'yesno', value: 'yes' },
        q_scale: { kind: 'scale', min: 7 },
        q_num: { kind: 'number', min: 10, max: 40 },
        q_time: { kind: 'time', minDurationMin: 60, period: 'morning' },
        q_text: { kind: 'text', contains: 'morning' },
      },
    })
    const elapsed = performance.now() - t0
    expect(filtered.length).toBeGreaterThan(0)
    expect(elapsed).toBeLessThan(50)
  })

  it('does not count a future yes/no qubit as No on historical saved entries', async () => {
    const ch = await new ChapterRepository(db).createChapter({
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-30',
    })
    const studio = new StudioRepository(db)
    const days = new DayRepository(db)
    const entries = new EntryRepository(db)
    const jar = await studio.createJar({ title: 'Daily', validFrom: '2026-10-01' })
    const tr = await studio.createTrinket({ jarId: jar.id, title: 'Walk', validFrom: '2026-10-01' })
    const qOld = await studio.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Outdoor',
      validFrom: '2026-10-01',
    })
    const qLater = await studio.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Weighted vest',
      validFrom: '2026-10-10',
    })
    await days.saveDay({
      date: '2026-10-02',
      chapterId: ch.id,
      savedAt: Date.now(),
      updatedAt: Date.now(),
      tz: 'UTC',
    })
    await entries.createEntry({ date: '2026-10-02', trinketId: tr.id })

    const data = await loadTrinketHistoryData(tr.id, db)
    expect(data.records).toHaveLength(1)
    expect(data.records[0].effectiveValues[qOld.id]).toBe(false)
    expect(data.records[0].effectiveValues[qLater.id]).toBeUndefined()
  })
})
