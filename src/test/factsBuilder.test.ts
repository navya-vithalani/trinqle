import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { TrinqleDB } from '../data/db'
import {
  AnswerRepository,
  CaptureRepository,
  ChapterRepository,
  DayRepository,
  EntryRepository,
  FactsRepository,
  flushPendingFactsRebuilds,
  LibraryRepository,
  SpanRepository,
  StudioRepository,
} from '../data/repositories'
import { FACTS_BUILDER_VERSION, mergeTimeIntervals } from '../core/factsBuilder'
import { saveAppSetting } from '../core/settings'

function makeTestDb() {
  return new TrinqleDB(`trinqle-facts-test-${Math.random().toString(36).slice(2)}`)
}

describe('Facts Layer Builder & Repository', () => {
  let db: TrinqleDB
  let studio: StudioRepository
  let libs: LibraryRepository
  let entries: EntryRepository
  let answers: AnswerRepository
  let days: DayRepository
  let captures: CaptureRepository
  let spans: SpanRepository
  let chapters: ChapterRepository
  let facts: FactsRepository

  beforeEach(async () => {
    db = makeTestDb()
    await db.open()
    studio = new StudioRepository(db)
    libs = new LibraryRepository(db)
    entries = new EntryRepository(db)
    answers = new AnswerRepository(db)
    days = new DayRepository(db)
    captures = new CaptureRepository(db)
    spans = new SpanRepository(db)
    chapters = new ChapterRepository(db)
    facts = new FactsRepository(db)
  })

  it('merges overlapping and contiguous time intervals without losing discontiguous segments', () => {
    const merged = mergeTimeIntervals([
      { startOffsetMin: 300, endOffsetMin: 360 },
      { startOffsetMin: 330, endOffsetMin: 420 },
      { startOffsetMin: 420, endOffsetMin: 450 },
      { startOffsetMin: 600, endOffsetMin: 645 },
      { startOffsetMin: 700, endOffsetMin: 690 }, // invalid
    ])
    expect(merged).toEqual([
      { startOffsetMin: 300, endOffsetMin: 450 },
      { startOffsetMin: 600, endOffsetMin: 645 },
    ])
  })

  it('builds FactRows across all qubit kinds, repeating entries, canonical tags, merged times, and choice options without double counting', async () => {
    await saveAppSetting('dayStartsAt', '03:00', db)
    const ch = await chapters.createChapter({ startDate: '2026-11-01', plannedEndDate: '2026-11-28' })

    const tagLib = await libs.createLibrary({ name: 'Activities', autoTag: false })
    const oldItem = await libs.createItem(tagLib.id, 'Jogging')
    const newItem = await libs.createItem(tagLib.id, 'Running')
    await libs.mergeItems(tagLib.id, oldItem.id, newItem.id)
    const focusItem = await libs.createItem(tagLib.id, 'Deep Work')
    const wordItem = await libs.createItem(await (await libs.ensureWordsLibrary()).id, 'Serene')

    const jar = await studio.createJar({ title: 'Daily', validFrom: '2026-11-01' })
    const parentTr = await studio.createTrinket({
      jarId: jar.id,
      title: 'Session',
      repeats: true,
      validFrom: '2026-11-01',
    })
    const qYesNo = await studio.createQubit({
      trinketId: parentTr.id,
      kind: 'yesno',
      title: 'Completed',
      config: { noOnSavedDay: true },
      validFrom: '2026-11-01',
    })
    const qScale = await studio.createQubit({
      trinketId: parentTr.id,
      kind: 'scale',
      title: 'Focus',
      config: { display: 'slider' },
      validFrom: '2026-11-01',
    })
    const qNumSum = await studio.createQubit({
      trinketId: parentTr.id,
      kind: 'number',
      title: 'Pages',
      config: { aggregate: 'sum' },
      validFrom: '2026-11-01',
    })
    const qNumAvg = await studio.createQubit({
      trinketId: parentTr.id,
      kind: 'number',
      title: 'Pace',
      config: { aggregate: 'avg' },
      validFrom: '2026-11-01',
    })
    const qNumLast = await studio.createQubit({
      trinketId: parentTr.id,
      kind: 'number',
      title: 'Final Level',
      config: { aggregate: 'last' },
      validFrom: '2026-11-01',
    })
    const qTime = await studio.createQubit({
      trinketId: parentTr.id,
      kind: 'time',
      title: 'Window',
      config: { anchor: 'startsOnDay' },
      validFrom: '2026-11-01',
    })
    const qLib = await studio.createQubit({
      trinketId: parentTr.id,
      kind: 'library',
      title: 'Tag',
      config: { libraryId: tagLib.id, multi: true },
      validFrom: '2026-11-01',
    })
    const qText = await studio.createQubit({
      trinketId: parentTr.id,
      kind: 'text',
      title: 'Notes',
      validFrom: '2026-11-01',
    })
    const qChoice = await studio.createQubit({
      trinketId: parentTr.id,
      kind: 'choice',
      title: 'Slot',
      config: {
        mode: 'single',
        display: 'buttons',
        unansweredOnSavedDay: 'no',
        options: [
          { id: 'opt_morning', importKey: 'morning', title: 'Morning' },
          { id: 'opt_evening', importKey: 'evening', title: 'Evening' },
        ],
      },
      validFrom: '2026-11-01',
    })

    const childTr = await studio.createTrinket({
      jarId: jar.id,
      title: 'Note',
      repeats: true,
      validFrom: '2026-11-01',
    })

    const date = '2026-11-02'
    await days.saveDay({
      date,
      chapterId: ch.id,
      dayRating: 4, // 7.5
      wordItemId: wordItem.id,
      savedAt: Date.now(),
      updatedAt: Date.now(),
      tz: 'UTC',
    })

    const e1 = await entries.createEntry({
      date,
      trinketId: parentTr.id,
      label: { itemId: oldItem.id },
    })
    await answers.replaceEntryAnswers(e1.id, {
      [qYesNo.id]: false,
      [qScale.id]: 6,
      [qNumSum.id]: 12,
      [qNumAvg.id]: 10,
      [qNumLast.id]: 3,
      // 22:00 to 01:00 next calendar day -> 180 min
      [qTime.id]: { start: '2026-11-02T22:00', end: '2026-11-03T01:00' },
      [qLib.id]: [oldItem.id],
      [qText.id]: 'Had a great run',
      [qChoice.id]: ['opt_morning'],
    })

    const e2 = await entries.createEntry({
      date,
      trinketId: parentTr.id,
    })
    await answers.replaceEntryAnswers(e2.id, {
      [qYesNo.id]: true,
      [qScale.id]: 8,
      [qNumSum.id]: 8,
      [qNumAvg.id]: 20,
      [qNumLast.id]: 9,
      // Overlaps e1 (23:00 to 02:00 -> union is 22:00..02:00 = 240 min, NOT 360)
      [qTime.id]: { start: '2026-11-02T23:00', end: '2026-11-03T02:00' },
      [qLib.id]: [newItem.id, focusItem.id],
    })

    // Child inherits library + time from e1; must not duplicate itemIds in day total
    await entries.createEntry({
      date,
      trinketId: childTr.id,
      parentEntryId: e1.id,
    })

    // Capture with accepted and rejected spans
    const cap = await captures.createCapture({
      type: 'text',
      text: 'Quick capture thought',
      date,
    })
    await spans.createSpan({
      sourceType: 'capture',
      sourceId: cap.id,
      date,
      start: 0,
      end: 5,
      quote: 'Quick',
      itemId: focusItem.id,
    })
    await spans.createSpan({
      sourceType: 'capture',
      sourceId: cap.id,
      date,
      start: 6,
      end: 13,
      quote: 'capture',
      itemId: oldItem.id,
      auto: true,
      rejected: true,
    })

    await flushPendingFactsRebuilds(db)
    const row = await facts.getFactForDate(date)
    expect(row).toBeDefined()
    expect(row?.builderVersion).toBe(FACTS_BUILDER_VERSION)
    expect(row?.saved).toBe(true)
    expect(row?.chapterId).toBe(ch.id)
    expect(row?.dayRatingScore).toBe(7.5)
    expect(row?.metrics.dayRating).toBe(7.5)
    expect(row?.metrics[`trinket:${parentTr.id}:count`]).toBe(2)
    expect(row?.metrics[`qubit:${qYesNo.id}`]).toBe(true) // e1=false, e2=true -> true
    expect(row?.metrics[`qubit:${qScale.id}`]).toBe(7) // mean(6,8)
    expect(row?.metrics[`qubit:${qNumSum.id}`]).toBe(20) // sum(12,8)
    expect(row?.metrics[`qubit:${qNumAvg.id}`]).toBe(15) // avg(10,20)
    expect(row?.metrics[`qubit:${qNumLast.id}`]).toBe(9) // last(3,9)
    expect(row?.metrics[`qubit:${qTime.id}`]).toBe(240) // union of 22:00..01:00 and 23:00..02:00
    expect(row?.mergedTimeIntervals?.[qTime.id]).toEqual([
      { startOffsetMin: 1140, endOffsetMin: 1380 },
    ])
    expect(row?.metrics[`qubit:${qTime.id}:startOffsetMin`]).toBe(1140)
    expect(row?.metrics[`qubit:${qTime.id}:endOffsetMin`]).toBe(1380)
    expect(row?.metrics[`qubit:${qLib.id}`]).toBe(2) // newItem (canonical) + focusItem
    expect(row?.metrics[`qubit:${qText.id}`]).toBe(true)
    expect(row?.metrics[`qubit:${qChoice.id}`]).toBe(true)
    expect(row?.metrics['qubit:opt_morning']).toBe(true)
    expect(row?.metrics['qubit:opt_evening']).toBe(false)
    expect(row?.itemIds).toEqual([focusItem.id, newItem.id, wordItem.id].sort())
    expect(row?.entryRows).toHaveLength(3)

    // Full rebuild must produce exact same snapshot (except updatedAt)
    const [fullRow] = await facts.rebuildAllFacts()
    expect({ ...fullRow, updatedAt: 0 }).toEqual({ ...row!, updatedAt: 0 })
  })

  it('enforces saved-day absence rules, validFrom cutoffs, lone time points, and deleted day cleanup', async () => {
    const ch = await chapters.createChapter({ startDate: '2026-11-01', plannedEndDate: '2026-11-28' })
    const jar = await studio.createJar({ title: 'Trackers', validFrom: '2026-11-01' })

    const tLogged = await studio.createTrinket({
      jarId: jar.id,
      title: 'Sleep',
      repeats: false,
      validFrom: '2026-11-01',
    })
    const qYN = await studio.createQubit({
      trinketId: tLogged.id,
      kind: 'yesno',
      title: 'Rested',
      config: { noOnSavedDay: true },
      validFrom: '2026-11-01',
    })
    const qYNOptOut = await studio.createQubit({
      trinketId: tLogged.id,
      kind: 'yesno',
      title: 'Dream',
      config: { noOnSavedDay: false },
      validFrom: '2026-11-01',
    })
    const qWakePoint = await studio.createQubit({
      trinketId: tLogged.id,
      kind: 'time',
      title: 'Wake',
      config: { anchor: 'endsOnDay' },
      validFrom: '2026-11-01',
    })
    const qFutureQubit = await studio.createQubit({
      trinketId: tLogged.id,
      kind: 'yesno',
      title: 'Created Later',
      config: { noOnSavedDay: true },
      validFrom: '2026-11-10',
    })

    const tZeroEntry = await studio.createTrinket({
      jarId: jar.id,
      title: 'Water',
      repeats: false,
      validFrom: '2026-11-01',
    })
    const qWaterCups = await studio.createQubit({
      trinketId: tZeroEntry.id,
      kind: 'number',
      title: 'Cups',
      config: { zeroOnSavedDay: true },
      validFrom: '2026-11-01',
    })
    const qWaterYN = await studio.createQubit({
      trinketId: tZeroEntry.id,
      kind: 'yesno',
      title: 'Hydrated',
      config: { noOnSavedDay: true },
      validFrom: '2026-11-01',
    })
    const qManualNull = await studio.createQubit({
      trinketId: tZeroEntry.id,
      kind: 'number',
      title: 'Electrolytes',
      config: { zeroOnSavedDay: false },
      validFrom: '2026-11-01',
    })

    const unsavedDate = '2026-11-05'
    await days.saveDay({ date: unsavedDate, chapterId: ch.id, updatedAt: Date.now(), tz: 'UTC' })
    const eUnsaved = await entries.createEntry({ date: unsavedDate, trinketId: tLogged.id })
    await answers.setAnswer(eUnsaved.id, qWakePoint.id, { start: '2026-11-05T07:30' })

    await flushPendingFactsRebuilds(db)
    const unsavedFact = await facts.getFactForDate(unsavedDate)
    expect(unsavedFact?.saved).toBe(false)
    expect(unsavedFact?.metrics[`qubit:${qYN.id}`]).toBeNull()
    expect(unsavedFact?.timePoints?.[qWakePoint.id]).toEqual([270]) // 07:30 - 03:00 = 270 min
    expect(unsavedFact?.metrics[`qubit:${qWakePoint.id}`]).toBeNull()
    expect(unsavedFact?.metrics[`qubit:${qWakePoint.id}:startOffsetMin`]).toBe(270)
    expect(unsavedFact?.metrics[`trinket:${tZeroEntry.id}:count`]).toBeUndefined()

    // Now mark day saved
    await days.markDaySaved(unsavedDate, ch.id)
    await flushPendingFactsRebuilds(db)
    const savedFact = await facts.getFactForDate(unsavedDate)
    expect(savedFact?.saved).toBe(true)
    expect(savedFact?.metrics[`qubit:${qYN.id}`]).toBe(false) // unanswered inside existing entry -> No
    expect(savedFact?.metrics[`qubit:${qYNOptOut.id}`]).toBeNull()
    expect(savedFact?.metrics[`qubit:${qFutureQubit.id}`]).toBeUndefined() // respects validFrom
    expect(savedFact?.metrics[`trinket:${tZeroEntry.id}:count`]).toBe(0) // zero-entry active trinket counts 0
    expect(savedFact?.metrics[`qubit:${qWaterCups.id}`]).toBe(0) // zeroOnSavedDay=true -> 0
    expect(savedFact?.metrics[`qubit:${qWaterYN.id}`]).toBeNull() // no fabricated entry for zero-entry trinket
    expect(savedFact?.metrics[`qubit:${qManualNull.id}`]).toBeNull()

    // Practice date excluded by default from getAllFacts
    await db.facts.clear()
    await saveAppSetting('scheduledChapterStart', { startDate: '2099-01-01', lengthDays: 28 }, db)
    const practiceDate = '2026-11-06'
    await db.days.put({ date: practiceDate, practice: true, updatedAt: Date.now(), tz: 'UTC' })
    const rebuilt = await facts.ensureFactsUpToDate()
    expect(rebuilt).toBe(true)
    const nonPracticeFacts = await facts.getAllFacts()
    expect(nonPracticeFacts.map((f) => f.date)).toEqual([unsavedDate])
    const allWithPractice = await facts.getAllFacts({ includePractice: true })
    expect(allWithPractice.map((f) => f.date)).toEqual([unsavedDate, practiceDate])

    // Deleting the sole entry + day removes the FactRow on rebuild
    await entries.softDeleteEntry(eUnsaved.id)
    await db.days.delete(unsavedDate)
    await facts.rebuildFactsForDate(unsavedDate)
    expect(await facts.getFactForDate(unsavedDate)).toBeUndefined()
  })

  it('rebuilds stale facts rows when builderVersion is missing or mismatched', async () => {
    await days.saveDay({ date: '2026-11-08', dayRating: 5, updatedAt: Date.now(), tz: 'UTC' })
    await flushPendingFactsRebuilds(db)
    const original = await facts.getFactForDate('2026-11-08')
    expect(original?.builderVersion).toBe(FACTS_BUILDER_VERSION)

    // Simulate legacy pre-version FactRow
    await db.facts.update('2026-11-08', { builderVersion: undefined, dayRatingScore: undefined })
    const didRebuild = await facts.ensureFactsUpToDate()
    expect(didRebuild).toBe(true)
    const repaired = await facts.getFactForDate('2026-11-08')
    expect(repaired?.builderVersion).toBe(FACTS_BUILDER_VERSION)
    expect(repaired?.dayRatingScore).toBe(10)
  })

  it('supports 3-way unansweredOnSavedDay (null, no, yes) on saved days for yesno and multi Choice qubits', async () => {
    const ch = await chapters.createChapter({ startDate: '2026-11-01', plannedEndDate: '2026-11-28' })
    const jar = await studio.createJar({ title: 'Checks', validFrom: '2026-11-01' })
    const tr = await studio.createTrinket({ jarId: jar.id, title: 'Daily', validFrom: '2026-11-01' })

    const qUnanswered = await studio.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Stay Null',
      config: { unansweredOnSavedDay: 'null' },
      validFrom: '2026-11-01',
    })
    const qNo = await studio.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Default No',
      config: { unansweredOnSavedDay: 'no' },
      validFrom: '2026-11-01',
    })
    const qYes = await studio.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Default Yes',
      config: { unansweredOnSavedDay: 'yes' },
      validFrom: '2026-11-01',
    })
    const choiceNo = await studio.createQubit({
      trinketId: tr.id,
      kind: 'choice',
      title: 'Multi Defaults',
      config: {
        mode: 'multi',
        display: 'buttons',
        unansweredOnSavedDay: 'no',
        options: [
          { id: 'opt_alpha', importKey: 'alpha', title: 'Alpha' },
          { id: 'opt_beta', importKey: 'beta', title: 'Beta' },
        ],
      },
      validFrom: '2026-11-01',
    })
    const choiceNull = await studio.createQubit({
      trinketId: tr.id,
      kind: 'choice',
      title: 'Nullable Choice',
      config: {
        mode: 'single',
        display: 'buttons',
        unansweredOnSavedDay: 'null',
        options: [
          { id: 'opt_x', importKey: 'x', title: 'X' },
          { id: 'opt_y', importKey: 'y', title: 'Y' },
        ],
      },
      validFrom: '2026-11-01',
    })

    const dSaved = '2026-11-12'
    await entries.createEntry({ date: dSaved, trinketId: tr.id })
    await days.saveDay({ date: dSaved, chapterId: ch.id, savedAt: Date.now(), updatedAt: Date.now(), tz: 'UTC' })
    await flushPendingFactsRebuilds(db)

    const fact = await facts.getFactForDate(dSaved)
    expect(fact?.metrics[`qubit:${qUnanswered.id}`]).toBeNull()
    expect(fact?.metrics[`qubit:${qNo.id}`]).toBe(false)
    expect(fact?.metrics[`qubit:${qYes.id}`]).toBe(true)
    expect(fact?.metrics[`qubit:${choiceNo.id}`]).toBeNull()
    expect(fact?.metrics['qubit:opt_alpha']).toBe(false)
    expect(fact?.metrics['qubit:opt_beta']).toBe(false)
    expect(fact?.metrics[`qubit:${choiceNull.id}`]).toBeNull()
    expect(fact?.metrics['qubit:opt_x']).toBeNull()
  })
})
