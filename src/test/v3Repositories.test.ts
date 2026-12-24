import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { TrinqleDB } from '../data/db'
import {
  AnswerRepository,
  ChapterRepository,
  DayRepository,
  DraftRepository,
  EntryLinkRepository,
  EntryRepository,
  LibraryRepository,
  StudioRepository,
  QubitMeaningChangeError,
} from '../data/repositories'
import { resolveCanonicalItemId } from '../core/effectiveDating'
import { applyStudioPreset } from '../core/studioPresets'
import { DEFAULT_APP_SETTINGS } from '../core/settings'
import { resolveEffectiveAnswersForEntry } from '../core/inheritance'
import { isJarActiveNow, isQubitVisible, isTrinketVisible } from '../core/showWhen'
import { isAnswerMissingForQubit } from '../core/entryValidation'
import { WORDS_LIBRARY_ID } from '../data/types'
import { deleteAllData } from '../data/reset'

describe('Trinqle v3 Database & Repositories', () => {
  let db: TrinqleDB
  let studioRepo: StudioRepository
  let libRepo: LibraryRepository
  let entryRepo: EntryRepository
  let entryLinkRepo: EntryLinkRepository
  let answerRepo: AnswerRepository
  let draftRepo: DraftRepository
  let dayRepo: DayRepository
  let chapterRepo: ChapterRepository

  beforeEach(async () => {
    db = new TrinqleDB(`trinqle_v3_test_${Math.random().toString(36).slice(2)}`)
    await db.open()
    studioRepo = new StudioRepository(db)
    libRepo = new LibraryRepository(db)
    entryRepo = new EntryRepository(db)
    entryLinkRepo = new EntryLinkRepository(db)
    answerRepo = new AnswerRepository(db)
    draftRepo = new DraftRepository(db)
    dayRepo = new DayRepository(db)
    chapterRepo = new ChapterRepository(db)
  })

  afterEach(async () => {
    await db.delete()
  })

  it('auto-seeds and protects the Words library', async () => {
    const words = await libRepo.getLibraryById(WORDS_LIBRARY_ID)
    expect(words?.name).toBe('Words')
    await expect(libRepo.renameLibrary(WORDS_LIBRARY_ID, 'Other')).rejects.toThrow()
    await expect(libRepo.retireLibrary(WORDS_LIBRARY_ID)).rejects.toThrow()
  })

  it('enforces non-repeating trinkets, entryId answer survival, nesting <= 3, and entryLinks', async () => {
    const ch = await chapterRepo.createChapter({ startDate: '2026-12-01', plannedEndDate: '2026-12-28' })
    expect(ch.status).toBe('open')

    const places = await libRepo.createLibrary({ name: 'Places', color: 'mint', underline: 'dotted' })
    const cafe = await libRepo.createItem(places.id, 'Cafe')

    const jar = await studioRepo.createJar({ title: 'Moments', icon: 'Sparkles', color: 'amber' })
    const moment = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Moment',
      repeats: true,
    })
    const bath = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Bath',
      repeats: false,
    })
    const noteQubit = await studioRepo.createQubit({
      trinketId: moment.id,
      kind: 'text',
      title: 'Notes',
    })
    const whereQubit = await studioRepo.createQubit({
      trinketId: moment.id,
      kind: 'library',
      title: 'Where',
      config: { libraryId: places.id, multi: false, creatable: true },
    })

    // Non-repeating trinket allows at most 1 live entry per date
    await entryRepo.createEntry({ date: '2026-12-05', trinketId: bath.id })
    await expect(entryRepo.createEntry({ date: '2026-12-05', trinketId: bath.id })).rejects.toThrow(
      /Non-repeating/
    )

    // Answers follow entryId even when another instance on the same day is deleted
    const m1 = await entryRepo.createEntry({
      date: '2026-12-05',
      trinketId: moment.id,
      label: { text: 'Morning coffee' },
    })
    const m2 = await entryRepo.createEntry({
      date: '2026-12-05',
      trinketId: moment.id,
      label: { text: 'Evening walk' },
    })
    await answerRepo.setAnswer(m1.id, noteQubit.id, 'First note')
    await answerRepo.setAnswer(m2.id, noteQubit.id, 'Second note')
    await answerRepo.setAnswer(m1.id, whereQubit.id, [cafe.id])

    await entryRepo.softDeleteEntry(m1.id)
    const m2Answers = await answerRepo.getAnswersForEntry(m2.id)
    expect(m2Answers).toHaveLength(1)
    expect(m2Answers[0].value).toBe('Second note')

    // Clearing and re-setting an answer does not hit unique constraint error
    await answerRepo.clearAnswer(m2.id, noteQubit.id)
    expect(await answerRepo.getAnswersForEntry(m2.id)).toHaveLength(0)
    await answerRepo.setAnswer(m2.id, noteQubit.id, 'Re-written note')
    expect((await answerRepo.getAnswersForEntry(m2.id))[0].value).toBe('Re-written note')

    // Nesting up to 3 levels, refusing 4th and cycles
    const lvl2 = await entryRepo.createEntry({
      date: '2026-12-05',
      trinketId: moment.id,
      parentEntryId: m2.id,
    })
    const lvl3 = await entryRepo.createEntry({
      date: '2026-12-05',
      trinketId: moment.id,
      parentEntryId: lvl2.id,
    })
    await expect(
      entryRepo.createEntry({
        date: '2026-12-05',
        trinketId: moment.id,
        parentEntryId: lvl3.id,
      })
    ).rejects.toThrow(/at most 3 levels/)

    // Cycle check on update
    await expect(entryRepo.updateEntry(m2.id, { parentEntryId: lvl2.id })).rejects.toThrow(/Cycle/)

    // EntryLinks relate entries without nesting
    const otherDayEntry = await entryRepo.createEntry({
      date: '2026-12-06',
      trinketId: moment.id,
      label: { text: 'Follow-up' },
    })
    const link = await entryLinkRepo.linkEntries({
      fromEntryId: otherDayEntry.id,
      toEntryId: m2.id,
      label: 'Continued from yesterday',
    })
    expect(link.fromDate).toBe('2026-12-06')
    const related = await entryLinkRepo.getRelatedEntries(m2.id)
    expect(related).toHaveLength(1)
    expect(related[0].entry.id).toBe(otherDayEntry.id)
  })

  it('resolves inheritance on read without copying values to child rows', async () => {
    await chapterRepo.createChapter({ startDate: '2026-12-01', plannedEndDate: '2026-12-28' })
    const places = await libRepo.createLibrary({ name: 'Places', color: 'mint', underline: 'dotted' })
    const cafe = await libRepo.createItem(places.id, 'Cafe')

    const jar = await studioRepo.createJar({ title: 'Moments', icon: 'Sparkles', color: 'amber' })
    const moment = await studioRepo.createTrinket({ jarId: jar.id, title: 'Moment', repeats: true })
    const meal = await studioRepo.createTrinket({ jarId: jar.id, title: 'Meal', repeats: true })

    const mWhere = await studioRepo.createQubit({
      trinketId: moment.id,
      kind: 'library',
      title: 'Where',
      config: { libraryId: places.id, multi: false, creatable: true },
    })
    const mWhen = await studioRepo.createQubit({
      trinketId: moment.id,
      kind: 'time',
      title: 'When',
      config: {},
    })

    const mealWhere = await studioRepo.createQubit({
      trinketId: meal.id,
      kind: 'library',
      title: 'Where',
      config: { libraryId: places.id, multi: false, creatable: true },
      inherit: true,
    })
    const mealWhen = await studioRepo.createQubit({
      trinketId: meal.id,
      kind: 'time',
      title: 'When',
      config: {},
      inherit: true,
    })

    const parent = await entryRepo.createEntry({
      date: '2026-12-10',
      trinketId: moment.id,
      label: { text: 'Cafe visit' },
    })
    await answerRepo.setAnswer(parent.id, mWhere.id, [cafe.id])
    await answerRepo.setAnswer(parent.id, mWhen.id, {
      start: '2026-12-10T15:00',
      end: '2026-12-10T17:00',
    })
    const parentAfterSet = await entryRepo.getEntryById(parent.id)
    expect(parentAfterSet?.at).toBe('2026-12-10T15:00')

    const child = await entryRepo.createEntry({
      date: '2026-12-10',
      trinketId: meal.id,
      parentEntryId: parent.id,
    })

    // Confirm zero answers stored on child in DB and parent.at did not cascade to child
    expect(await answerRepo.getAnswersForEntry(child.id)).toHaveLength(0)
    expect((await entryRepo.getEntryById(child.id))?.at).toBeUndefined()

    const effective = resolveEffectiveAnswersForEntry({
      entry: child,
      qubits: [mealWhere, mealWhen],
      entriesById: new Map([
        [parent.id, parent],
        [child.id, child],
      ]),
      answersByEntryId: new Map([[parent.id, await answerRepo.getAnswersForEntry(parent.id)]]),
      qubitsById: new Map([
        [mWhere.id, mWhere],
        [mWhen.id, mWhen],
        [mealWhere.id, mealWhere],
        [mealWhen.id, mealWhen],
      ]),
      trinketsById: new Map([
        [moment.id, moment],
        [meal.id, meal],
      ]),
      itemsById: new Map([[cafe.id, cafe]]),
    })

    expect(effective.get(mealWhere.id)?.value).toEqual([cafe.id])
    expect(effective.get(mealWhere.id)?.inheritedFrom?.label).toBe('Cafe visit')
    expect((effective.get(mealWhen.id)?.value as { start?: string })?.start).toBe('2026-12-10T15:00')
  })

  it('blocks qubit meaning changes, enforces closed-chapter write protection, and commits jar drafts atomically', async () => {
    const ch = await chapterRepo.createChapter({ startDate: '2026-12-01', plannedEndDate: '2026-12-28' })
    const jar = await studioRepo.createJar({ title: 'Body', icon: 'Heart', color: 'rose', layout: 'form' })
    const water = await studioRepo.createTrinket({ jarId: jar.id, title: 'Water', repeats: false })
    const glasses = await studioRepo.createQubit({
      trinketId: water.id,
      kind: 'number',
      title: 'Glasses',
      config: { unit: 'glasses', aggregate: 'sum' },
    })

    // Meaning change blocked
    await expect(studioRepo.updateQubit(glasses.id, { kind: 'scale' })).rejects.toThrow(
      QubitMeaningChangeError
    )
    await expect(
      studioRepo.updateQubit(glasses.id, { config: { unit: 'liters' } })
    ).rejects.toThrow(QubitMeaningChangeError)

    // Save jar draft & commit atomically
    await draftRepo.saveDraft(jar.id, '2026-12-10', [
      {
        localId: 'd1',
        trinketId: water.id,
        answers: { [glasses.id]: 6 },
      },
    ])
    const loadedDraft = await draftRepo.getDraft(jar.id, '2026-12-10')
    expect(loadedDraft?.entries).toHaveLength(1)

    await draftRepo.saveJarFormDraftAtomic(jar.id, '2026-12-10', loadedDraft!.entries)
    expect(await draftRepo.getDraft(jar.id, '2026-12-10')).toBeUndefined()
    const entries = await entryRepo.getEntriesForDate('2026-12-10')
    expect(entries).toHaveLength(1)
    const answers = await answerRepo.getAnswersForEntry(entries[0].id)
    expect(answers[0].value).toBe(6)

    // Close chapter and verify write protection hooks
    await db.runBypassingClosedGuard(async () => {
      await db.chapters.put({
        ...ch,
        status: 'closed',
        endDate: '2026-12-28',
        closedAt: Date.now(),
      })
    })

    await expect(
      entryRepo.createEntry({ date: '2026-12-11', trinketId: water.id })
    ).rejects.toThrow(/closed and write-protected/i)
    await expect(dayRepo.markDaySaved('2026-12-10', ch.id)).rejects.toThrow(
      /closed and write-protected/i
    )
    await expect(
      answerRepo.setAnswer(entries[0].id, glasses.id, 8)
    ).rejects.toThrow(/closed and write-protected/i)
  })

  it('evaluates showWhen rules including logical-day timeWindow and same-trinket answers', async () => {
    const jar = await studioRepo.createJar({
      title: 'Reflection',
      icon: 'Sun',
      color: 'teal',
      showWhen: { timeWindow: { from: '21:00', to: '03:00' } },
      validFrom: '2026-12-01',
    })
    const tr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Bath',
      repeats: false,
      validFrom: '2026-12-01',
    })
    const qGate = await studioRepo.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Took bath',
      validFrom: '2026-12-01',
    })
    const qSoap = await studioRepo.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Used soap',
      showWhen: { answer: { qubitId: qGate.id, op: 'eq', value: true } },
      validFrom: '2026-12-01',
    })

    // At 01:00 AM (before 03:00 dayStartsAt) -> inside 21:00..03:00
    expect(
      isJarActiveNow(jar, {
        date: '2026-12-10',
        now: new Date(2026, 11, 11, 1, 0),
        dayStartsAt: '03:00',
      })
    ).toBe(true)

    // At 14:00 -> outside 21:00..03:00
    expect(
      isJarActiveNow(jar, {
        date: '2026-12-10',
        now: new Date(2026, 11, 10, 14, 0),
        dayStartsAt: '03:00',
      })
    ).toBe(false)

    // ignoreTimeWindow keeps trinket visible for Day Review / backfill
    expect(
      isTrinketVisible(tr, jar, {
        date: '2026-12-10',
        now: new Date(2026, 11, 10, 14, 0),
        ignoreTimeWindow: true,
      })
    ).toBe(true)

    expect(isQubitVisible(qSoap, { date: '2026-12-10', answers: [] })).toBe(false)
    expect(
      isQubitVisible(qSoap, {
        date: '2026-12-10',
        answers: [
          {
            id: 'a1',
            entryId: 'e1',
            date: '2026-12-10',
            trinketId: tr.id,
            qubitId: qGate.id,
            value: true,
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      })
    ).toBe(true)

    // deleteAllData resets cleanly and preserves Words library
    await deleteAllData('DELETE', db)
    expect(await libRepo.getLibraryById(WORDS_LIBRARY_ID)).toBeDefined()
  })

  it('LibraryRepository.getItemUsageCounts resolves spans by itemId without crashing, showWhen eq matches string[] library values, voice validates mediaIds, and JarForm delete cascades', async () => {
    const peopleLib = await libRepo.createLibrary({ name: 'People' })
    const alice = await libRepo.createItem(peopleLib.id, 'Alice')

    const jar = await studioRepo.createJar({
      title: 'Social',
      icon: 'Sparkles',
      color: 'amber',
      validFrom: '2026-12-01',
    })
    const talkTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Talk',
      validFrom: '2026-12-01',
    })
    const noteTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Note',
      validFrom: '2026-12-01',
    })

    const qWho = await studioRepo.createQubit({
      trinketId: talkTr.id,
      kind: 'library',
      title: 'Who',
      config: { libraryId: peopleLib.id, multi: false, creatable: true },
      validFrom: '2026-12-01',
    })
    const qWhenAlice = await studioRepo.createQubit({
      trinketId: talkTr.id,
      kind: 'text',
      title: 'Follow-up for Alice',
      showWhen: { answer: { qubitId: qWho.id, op: 'eq', value: alice.id } },
      validFrom: '2026-12-01',
    })
    const qVoice = await studioRepo.createQubit({
      trinketId: talkTr.id,
      kind: 'voice',
      title: 'Voice memo',
      level: 'core',
      validFrom: '2026-12-01',
    })

    await db.spans.add({
      id: 'span-1',
      sourceType: 'answer',
      sourceId: 'ans-fake',
      date: '2026-12-10',
      start: 0,
      end: 5,
      quote: 'Alice',
      itemId: alice.id,
      createdAt: 1,
      updatedAt: 1,
    })

    const counts = await libRepo.getItemUsageCounts(peopleLib.id)
    expect(counts[alice.id]).toBe(1)

    expect(
      isQubitVisible(qWhenAlice, {
        date: '2026-12-10',
        answers: [
          {
            id: 'a-who',
            entryId: 'e-who',
            date: '2026-12-10',
            trinketId: talkTr.id,
            qubitId: qWho.id,
            value: [alice.id],
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      })
    ).toBe(true)

    expect(isAnswerMissingForQubit(qVoice, { mediaIds: [] })).toBe(true)
    expect(isAnswerMissingForQubit(qVoice, { mediaIds: ['m-1'] })).toBe(false)

    // Cascade delete through saveJarFormDraftAtomic removes child entries and entryLinks
    const parent = await entryRepo.createEntry({ date: '2026-12-10', trinketId: talkTr.id })
    const child = await entryRepo.createEntry({
      date: '2026-12-10',
      trinketId: noteTr.id,
      parentEntryId: parent.id,
    })
    const link = await entryLinkRepo.linkEntries({ fromEntryId: parent.id, toEntryId: child.id })

    await draftRepo.saveJarFormDraftAtomic(jar.id, '2026-12-10', [
      { localId: parent.id, entryId: parent.id, trinketId: talkTr.id, answers: {}, deleted: true },
    ])

    expect(await entryRepo.getEntryById(parent.id)).toBeUndefined()
    expect(await entryRepo.getEntryById(child.id)).toBeUndefined()
    const deletedLink = await db.entryLinks.get(link.id)
    expect(deletedLink?.deletedAt).toBeDefined()

    // Deleted entry soft-deletes existing row in saveJarFormDraftAtomic
    const vitaminTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Vitamin',
      validFrom: '2026-12-01',
    })
    const vitaminEntry = await entryRepo.createEntry({ date: '2026-12-10', trinketId: vitaminTr.id })
    await draftRepo.saveJarFormDraftAtomic(jar.id, '2026-12-10', [
      { localId: vitaminEntry.id, entryId: vitaminEntry.id, trinketId: vitaminTr.id, deleted: true, answers: {} },
    ])
    expect(await entryRepo.getEntryById(vitaminEntry.id)).toBeUndefined()

    // retireAndCreateNewQubit clears dependent sibling showWhen.answer while preserving weekdays
    const qBase = await studioRepo.createQubit({
      trinketId: vitaminTr.id,
      kind: 'number',
      title: 'Amount',
      config: { unit: 'ml' },
      validFrom: '2026-12-01',
    })
    const qDependent = await studioRepo.createQubit({
      trinketId: vitaminTr.id,
      kind: 'text',
      title: 'Notes',
      showWhen: { weekdays: [1, 3], answer: { qubitId: qBase.id, op: 'truthy' } },
      validFrom: '2026-12-01',
    })
    await studioRepo.retireAndCreateNewQubit(
      qBase.id,
      { kind: 'number', title: 'Amount', config: { unit: 'drops' } },
      '2026-12-11'
    )
    const updatedSibling = await studioRepo.getQubitById(qDependent.id)
    expect(updatedSibling?.showWhen).toEqual({ weekdays: [1, 3] })
  })

  it('merges items in open chapters while keeping closed chapters immutable and resolves canonical IDs', async () => {
    const now = Date.now()
    await db.chapters.bulkPut([
      {
        id: 'ch-closed',
        title: 'Closed Ch',
        startDate: '2026-11-01',
        plannedEndDate: '2026-11-25',
        status: 'open',
        themeId: DEFAULT_APP_SETTINGS.themeId,
        characterId: DEFAULT_APP_SETTINGS.characterId,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'ch-open',
        title: 'Open Ch',
        startDate: '2026-12-01',
        plannedEndDate: '2026-12-25',
        status: 'open',
        themeId: DEFAULT_APP_SETTINGS.themeId,
        characterId: DEFAULT_APP_SETTINGS.characterId,
        createdAt: now,
        updatedAt: now,
      },
    ])

    const lib = await libRepo.createLibrary({ name: 'Places' })
    const itemOld = await libRepo.createItem(lib.id, 'Cafe A')
    const itemNew = await libRepo.createItem(lib.id, 'Cafe B')

    const jar = await studioRepo.createJar({ title: 'Daily', color: 'sage', icon: 'Sun', validFrom: '2026-11-01' })
    const tr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Visit',
      label: { mode: 'library', libraryId: lib.id },
      validFrom: '2026-11-01',
    })
    const qNote = await studioRepo.createQubit({
      trinketId: tr.id,
      kind: 'text',
      title: 'Notes',
      validFrom: '2026-11-01',
    })
    expect((qNote.config as { tags?: boolean }).tags).toBe(true)

    const closedEntry = await entryRepo.createEntry({
      date: '2026-11-10',
      trinketId: tr.id,
      label: { itemId: itemOld.id },
    })
    const openEntry = await entryRepo.createEntry({
      date: '2026-12-10',
      trinketId: tr.id,
      label: { itemId: itemOld.id },
    })
    await answerRepo.setAnswer(openEntry.id, qNote.id, 'Met at Cafe A')

    await db.runBypassingClosedGuard(async () => {
      await db.chapters.update('ch-closed', {
        status: 'closed',
        endDate: '2026-11-25',
        closedAt: now,
      })
    })
    await db.refreshChapterGuardCache()

    // Merging succeeds even when old item is referenced inside a closed chapter
    await libRepo.mergeItems(lib.id, itemOld.id, itemNew.id)

    const closedEntryAfter = await db.entries.get(closedEntry.id)
    const openEntryAfter = await db.entries.get(openEntry.id)
    expect(closedEntryAfter?.label).toEqual({ itemId: itemOld.id })
    expect(openEntryAfter?.label).toEqual({ itemId: itemNew.id })

    const allItems = await libRepo.getAllItems()
    const itemsMap = new Map(allItems.map((i) => [i.id, i]))
    expect(resolveCanonicalItemId(itemOld.id, itemsMap)).toBe(itemNew.id)

    // sleep-log preset conforms to QubitTracking duration schema
    const presetRes = await applyStudioPreset({ id: 'sleep-log', effectiveDate: '2026-12-01', db })
    const presetQubits = await studioRepo.getQubits(presetRes.trinket.id)
    const asleepQ = presetQubits.find((q) => q.kind === 'time')
    expect((asleepQ?.config as { tracking?: unknown }).tracking).toEqual({
      mode: 'duration',
      op: 'gte',
      minutes: 450,
    })
  })

  it('A.3 maintains entries.at atomically in AnswerRepository & DraftRepository transactions (including db.entries in rw tx)', async () => {
    const studioRepo = new StudioRepository(db)
    const entryRepo = new EntryRepository(db)
    const answerRepo = new AnswerRepository(db)
    const draftRepo = new DraftRepository(db)

    const jar = await studioRepo.createJar({ title: 'Day', icon: 'Sun', color: 'amber', layout: 'form' })
    const trinket = await studioRepo.createTrinket({ jarId: jar.id, title: 'Log' })
    const t1 = await studioRepo.createQubit({ trinketId: trinket.id, kind: 'time', title: 'Early', config: { anchor: 'startsOnDay' } })
    const t2 = await studioRepo.createQubit({ trinketId: trinket.id, kind: 'time', title: 'Late', config: { anchor: 'startsOnDay' } })
    const tDur = await studioRepo.createQubit({ trinketId: trinket.id, kind: 'time', title: 'DurOnly', config: { anchor: 'startsOnDay' } })

    const e = await entryRepo.createEntry({ date: '2026-12-10', trinketId: trinket.id })
    expect(e.at).toBeUndefined()

    const txTableSets: string[][] = []
    const origTx = db.transaction.bind(db)
    const spy = vi.spyOn(db, 'transaction').mockImplementation((...args: unknown[]) => {
      const tablesArg = args[1]
      if (Array.isArray(tablesArg)) {
        txTableSets.push(tablesArg.map((tbl: { name?: string }) => tbl?.name ?? ''))
      }
      return origTx(...(args as Parameters<typeof db.transaction>))
    })

    try {
      // Duration-only does not set entries.at
      await answerRepo.setAnswer(e.id, tDur.id, { durationMin: 45 })
      expect((await entryRepo.getEntryById(e.id))?.at).toBeUndefined()

      // Two time answers -> earliest start wins
      await answerRepo.setAnswer(e.id, t2.id, { start: '2026-12-10T18:00', end: '2026-12-10T19:00' })
      expect((await entryRepo.getEntryById(e.id))?.at).toBe('2026-12-10T18:00')

      await answerRepo.setAnswer(e.id, t1.id, { start: '2026-12-10T09:15' })
      expect((await entryRepo.getEntryById(e.id))?.at).toBe('2026-12-10T09:15')

      // Clearing earliest promotes remaining earliest start
      await answerRepo.clearAnswer(e.id, t1.id)
      expect((await entryRepo.getEntryById(e.id))?.at).toBe('2026-12-10T18:00')

      // replaceEntryAnswers clearing remaining time removes entries.at
      await answerRepo.replaceEntryAnswers(e.id, { [t2.id]: undefined })
      expect((await entryRepo.getEntryById(e.id))?.at).toBeUndefined()

      // DraftRepository.saveJarFormDraftAtomic updates entries.at atomically
      await draftRepo.saveJarFormDraftAtomic(jar.id, '2026-12-10', [
        {
          localId: 'c1',
          entryId: e.id,
          trinketId: trinket.id,
          answers: { [t1.id]: { start: '2026-12-10T07:30' } },
        },
      ])
      expect((await entryRepo.getEntryById(e.id))?.at).toBe('2026-12-10T07:30')

      // Verify every answer/draft write transaction explicitly included `entries`
      const answerTxSets = txTableSets.filter((tbls) => tbls.includes('answers'))
      expect(answerTxSets.length).toBeGreaterThanOrEqual(6)
      for (const tbls of answerTxSets) {
        expect(tbls).toContain('entries')
      }
    } finally {
      spy.mockRestore()
    }
  })
})
