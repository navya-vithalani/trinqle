import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { TrinqleDB } from '../data/db'
import {
  AnswerRepository,
  CaptureRepository,
  ChapterRepository,
  DayRepository,
  EntryRepository,
  flushPendingSearchIndexRebuilds,
  LibraryRepository,
  SearchIndexRepository,
  SpanRepository,
  StudioRepository,
} from '../data/repositories'
import {
  buildSearchIndexDocsForDate,
  isWithinEditDistanceOne,
  scoreTokenMatch,
  searchJournalWithIndex,
  tokenizeUnicodeText,
} from '../core/searchIndex'
import { getWeekStripDates, loadDayPageBundle } from '../core/dayPage'
import { addDays } from '../core/logicalDay'

function makeTestDb() {
  return new TrinqleDB(`trinqle-b5-test-${Math.random().toString(36).slice(2)}`)
}

describe('Unicode Search Index, Incremental Maintenance & Day Page Bundle', () => {
  let db: TrinqleDB

  beforeEach(async () => {
    db = makeTestDb()
    await db.open()
  })

  it('normalizes Unicode text across accents and scripts with prefix, light suffix, and edit distance <= 1', () => {
    expect(tokenizeUnicodeText('Café résumé — mañana 日本語')).toEqual([
      'cafe',
      'resume',
      'manana',
      '日本語',
    ])
    expect(isWithinEditDistanceOne('meditation', 'meditaton')).toBe(true)
    expect(isWithinEditDistanceOne('meditation', 'meditat')).toBe(false)

    expect(scoreTokenMatch('running', 'running')).toBe(1.0)
    expect(scoreTokenMatch('journaling', 'journal')).toBe(0.85) // prefix
    expect(scoreTokenMatch('projects', 'project')).toBe(0.85)
    expect(scoreTokenMatch('meditation', 'meditaton')).toBeGreaterThan(0) // edit distance <= 1
    expect(scoreTokenMatch('meditations', 'meditation')).toBe(0.85) // light suffix/prefix
  })

  it('indexes labels, text, aliases, tags, captures, and day headers incrementally and ranks hits by field weight', async () => {
    const ch = await new ChapterRepository(db).createChapter({
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-28',
    })
    const libs = new LibraryRepository(db)
    const studio = new StudioRepository(db)
    const days = new DayRepository(db)
    const entries = new EntryRepository(db)
    const answers = new AnswerRepository(db)
    const captures = new CaptureRepository(db)
    const spans = new SpanRepository(db)
    const searchRepo = new SearchIndexRepository(db)

    const lib = await libs.createLibrary({ name: 'People', autoTag: false })
    const itemFriend = await libs.createItem(lib.id, 'Ananya', { aliases: ['Nanya'] })

    const jar = await studio.createJar({ title: 'Reflections', validFrom: '2026-10-01' })
    const tr = await studio.createTrinket({
      jarId: jar.id,
      title: 'Evening Log',
      validFrom: '2026-10-01',
    })
    const qNote = await studio.createQubit({
      trinketId: tr.id,
      kind: 'text',
      title: 'Thoughts',
      validFrom: '2026-10-01',
    })
    const qPeople = await studio.createQubit({
      trinketId: tr.id,
      kind: 'library',
      title: 'With',
      config: { libraryId: lib.id, multi: true },
      validFrom: '2026-10-01',
    })

    // Day 1: entry with alias tag + typo-testable word + Day highlight
    await days.saveDay({
      date: '2026-10-03',
      chapterId: ch.id,
      dayRating: 5,
      title: 'Quiet lakeside café',
      highlight: 'Peaceful afternoon walk',
      updatedAt: Date.now(),
      tz: 'UTC',
    })
    const e1 = await entries.createEntry({
      date: '2026-10-03',
      trinketId: tr.id,
      label: { text: 'Lakeside sketch' },
    })
    await answers.replaceEntryAnswers(e1.id, {
      [qNote.id]: 'Practiced watercolor landscapes for an hour',
      [qPeople.id]: [itemFriend.id],
    })

    // Capture on Day 2 (filed & unfiled)
    const cap = await captures.createCapture({
      type: 'voice',
      label: 'Station memo',
      text: 'Quick subway thought about watercolor paper',
      transcript: 'Buy thicker cold press sheets',
      date: '2026-10-04',
    })
    await spans.createSpan({
      sourceType: 'capture',
      sourceId: cap.id,
      date: '2026-10-04',
      start: 6,
      end: 12,
      quote: 'subway',
      itemId: itemFriend.id,
    })

    await flushPendingSearchIndexRebuilds(db)

    // Alias lookup finds entry on 2026-10-03 with jar/trinket badges
    const aliasHits = await searchRepo.search({ query: 'Nanya' })
    expect(aliasHits.map((g) => g.date)).toContain('2026-10-03')
    const entryHit = aliasHits.find((g) => g.date === '2026-10-03')?.hits[0]
    expect(entryHit?.jarTitle).toBe('Reflections')
    expect(entryHit?.trinketTitle).toBe('Evening Log')

    // Accent folding + edit distance 1 ("watrecolor" matches "watercolor") across entry + capture
    const fuzzyGroups = await searchRepo.search({ query: 'watrecolor' })
    expect(fuzzyGroups.map((g) => g.date)).toEqual(['2026-10-04', '2026-10-03'])

    // Prefix + jar/tag filters
    const filteredGroups = await searchRepo.search({
      query: 'cafe',
      sourceKind: 'day',
    })
    expect(filteredGroups.map((g) => g.date)).toEqual(['2026-10-03'])

    // Exact index rebuild parity after clearing index
    await db.searchIndex.clear()
    const rebuiltCount = await searchRepo.rebuildAll()
    expect(rebuiltCount).toBeGreaterThanOrEqual(3)
    const afterRestoreHits = await searchRepo.search({ query: 'cold press', exactPhrase: true })
    expect(afterRestoreHits[0]?.hits[0]?.captureId).toBe(cap.id)
  })

  it('loads DayPageBundle with nested entries tree, highlight sentence, captures, and week strip', async () => {
    const ch = await new ChapterRepository(db).createChapter({
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-28',
    })
    const studio = new StudioRepository(db)
    const days = new DayRepository(db)
    const entries = new EntryRepository(db)
    const answers = new AnswerRepository(db)
    const captures = new CaptureRepository(db)

    const jar = await studio.createJar({ title: 'Moments', validFrom: '2026-10-01' })
    const parentTr = await studio.createTrinket({
      jarId: jar.id,
      title: 'Outing',
      validFrom: '2026-10-01',
    })
    const childTr = await studio.createTrinket({
      jarId: jar.id,
      title: 'Coffee',
      validFrom: '2026-10-01',
    })
    const qNote = await studio.createQubit({
      trinketId: parentTr.id,
      kind: 'text',
      title: 'Story',
      validFrom: '2026-10-01',
    })

    await days.saveDay({
      date: '2026-10-07',
      chapterId: ch.id,
      dayRating: 4,
      title: 'Wednesday walk',
      highlight: 'Sunny skies all afternoon',
      updatedAt: Date.now(),
      tz: 'UTC',
    })
    const parent = await entries.createEntry({
      date: '2026-10-07',
      trinketId: parentTr.id,
      starred: true,
      label: { text: 'Park Loop' },
    })
    await answers.setAnswer(parent.id, qNote.id, 'Met old college friend')
    await entries.createEntry({
      date: '2026-10-07',
      trinketId: childTr.id,
      parentEntryId: parent.id,
      label: { text: 'Cortado' },
    })
    await captures.createCapture({
      type: 'text',
      label: 'Bench quote',
      labelAuto: false,
      text: 'Remember this book title',
      date: '2026-10-07',
    })

    const bundle = await loadDayPageBundle('2026-10-07', db)
    expect(bundle.day?.title).toBe('Wednesday walk')
    expect(bundle.entries).toHaveLength(2)
    expect(bundle.captures).toHaveLength(1)
    expect(bundle.highlightSentence).toContain('Park Loop')

    const week = getWeekStripDates('2026-10-07', 'Monday')
    expect(week).toHaveLength(7)
    expect(week[0]).toBe('2026-10-05')
    expect(week[6]).toBe('2026-10-11')
  })

  it('indexes and searches 1,200 docs well under 100ms', async () => {
    const ch = await new ChapterRepository(db).createChapter({
      startDate: '2025-01-01',
      plannedEndDate: '2027-01-01',
    })
    expect(ch.id).toBeTruthy()
    const docs = []
    const targetDay = {
      date: addDays('2023-01-01', 777),
      title: 'Mountain sunrise breakthrough',
      updatedAt: 777,
      tz: 'UTC',
    }
    await db.days.put(targetDay)
    for (let i = 0; i < 1200; i++) {
      const dateStr = addDays('2023-01-01', i)
      const built = buildSearchIndexDocsForDate({
        date: dateStr,
        day: i === 777 ? targetDay : { date: dateStr, title: `Routine day ${i}`, updatedAt: i, tz: 'UTC' },
        entries: [],
        answers: [],
        captures: [],
        spans: [],
        ctx: {
          jarsById: new Map(),
          trinketsById: new Map(),
          qubitsById: new Map(),
          itemsById: new Map(),
        },
      })
      docs.push(...built)
    }
    await db.searchIndex.bulkPut(docs)
    const t0 = performance.now()
    const res = await searchJournalWithIndex({ query: 'breakthrough' }, db)
    const elapsed = performance.now() - t0
    expect(res).toHaveLength(1)
    expect(elapsed).toBeLessThan(100)
  })

  it('matches cross-field multi-word queries, media captions, and NFD accents cleanly', async () => {
    const ch = await new ChapterRepository(db).createChapter({
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-30',
    })
    expect(ch.id).toBeTruthy()
    const studio = new StudioRepository(db)
    const jar = await studio.createJar({ title: 'Moments', validFrom: '2026-10-01' })
    const tr = await studio.createTrinket({
      jarId: jar.id,
      title: 'Sketchbook',
      label: { mode: 'text' },
      validFrom: '2026-10-01',
    })
    const qNote = await studio.createQubit({
      trinketId: tr.id,
      kind: 'text',
      title: 'Note',
      validFrom: '2026-10-01',
    })
    const e = await new EntryRepository(db).createEntry({
      date: '2026-10-12',
      trinketId: tr.id,
      label: { text: 'Cafe\u0301 Espresso' },
    })
    await new AnswerRepository(db).setAnswer(e.id, qNote.id, 'Met friend at station')
    await db.media.put({
      id: 'm_cap_1',
      kind: 'photo',
      mime: 'image/jpeg',
      path: 'media/m_cap_1.jpg',
      source: 'camera',
      bytes: 100,
      takenAt: 1000,
      caption: 'Sunset harbor lantern',
      createdAt: 1000,
      updatedAt: 1000,
    })
    await new CaptureRepository(db).createCapture({
      date: '2026-10-12',
      type: 'photo',
      mediaId: 'm_cap_1',
      status: 'inbox',
    })
    await flushPendingSearchIndexRebuilds(db)

    // Cross-field multi-word query: "espresso" (label) + "station" (body)
    const crossField = await searchJournalWithIndex({ query: 'espresso station' }, db)
    expect(crossField).toHaveLength(1)
    expect(crossField[0].date).toBe('2026-10-12')

    // NFD diacritic normalization finds snippet properly
    const cafeHits = await searchJournalWithIndex({ query: 'cafe' }, db)
    expect(cafeHits.length).toBeGreaterThanOrEqual(1)

    // Media caption searchable on unfiled capture
    const capHits = await searchJournalWithIndex({ query: 'lantern' }, db)
    expect(capHits).toHaveLength(1)
    expect(capHits[0].hits[0].snippet.toLowerCase()).toContain('lantern')
  })

  it('indexes and scores selected Choice options and standalone checked yesno qubits without matching unselected siblings', async () => {
    await new ChapterRepository(db).createChapter({
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-30',
    })
    const studio = new StudioRepository(db)
    const jar = await studio.createJar({ title: 'Routine', validFrom: '2026-10-01' })
    const tr = await studio.createTrinket({
      jarId: jar.id,
      title: 'Morning',
      validFrom: '2026-10-01',
    })
    const choiceMeta = {
      groupId: 'grp_bev',
      groupTitle: 'Beverage',
      mode: 'single' as const,
      display: 'row' as const,
    }
    const qCoffee = await studio.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Coffee',
      level: 'core',
      config: { noOnSavedDay: true, choice: choiceMeta },
      validFrom: '2026-10-01',
    })
    const qMatcha = await studio.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Matcha',
      level: 'core',
      config: { noOnSavedDay: true, choice: choiceMeta },
      validFrom: '2026-10-01',
    })
    const qStretch = await studio.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Stretched',
      level: 'extra',
      config: { noOnSavedDay: true },
      validFrom: '2026-10-01',
    })

    const entry = await new EntryRepository(db).createEntry({
      date: '2026-10-14',
      trinketId: tr.id,
    })
    const ansRepo = new AnswerRepository(db)
    await ansRepo.setAnswer(entry.id, qCoffee.id, false)
    await ansRepo.setAnswer(entry.id, qMatcha.id, true)
    await ansRepo.setAnswer(entry.id, qStretch.id, true)
    await flushPendingSearchIndexRebuilds(db)

    // Selected choice option & group title both match with grouped snippet
    const matchaHits = await searchJournalWithIndex({ query: 'Matcha' }, db)
    expect(matchaHits).toHaveLength(1)
    expect(matchaHits[0].hits[0].snippet).toContain('Beverage: Matcha')

    const bevHits = await searchJournalWithIndex({ query: 'Beverage' }, db)
    expect(bevHits).toHaveLength(1)

    // Unselected sibling (false) must NOT match
    const coffeeHits = await searchJournalWithIndex({ query: 'Coffee' }, db)
    expect(coffeeHits).toHaveLength(0)

    // Standalone yesno=true matches
    const stretchHits = await searchJournalWithIndex({ query: 'Stretched' }, db)
    expect(stretchHits).toHaveLength(1)
  })
})
