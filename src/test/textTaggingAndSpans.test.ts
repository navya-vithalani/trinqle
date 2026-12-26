import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import 'fake-indexeddb/auto'
import { TrinqleDB } from '../data/db'
import {
  AnswerRepository,
  CaptureRepository,
  EntryLinkRepository,
  EntryRepository,
  LibraryRepository,
  SpanRepository,
  StudioRepository,
} from '../data/repositories'
import type { Item, Library } from '../data/types'
import { tokenizeTextWithOffsets, computeWordRangeSelection } from '../core/textTokens'
import { findAutoTagMatches } from '../core/autoTag'
import { reanchorRangesOnTextEdit } from '../core/spanReanchor'
import { copySpansForExcerpt } from '../core/spanCopy'
import {
  applyTagToEntryQubit,
  executeTagToEntryShortcut,
  getAddToQubitOptions,
  getTagToEntryShortcuts,
} from '../core/tagActions'

describe('Text Tokenization, Auto-Tagging, Re-anchoring, Spans & Shortcuts', () => {
  let db: TrinqleDB
  let studioRepo: StudioRepository
  let libRepo: LibraryRepository
  let entryRepo: EntryRepository
  let answerRepo: AnswerRepository
  let linkRepo: EntryLinkRepository
  let capRepo: CaptureRepository
  let spanRepo: SpanRepository

  beforeEach(async () => {
    db = new TrinqleDB(`trinqle_phase4_core_${Math.random().toString(36).slice(2)}`)
    await db.open()
    studioRepo = new StudioRepository(db)
    libRepo = new LibraryRepository(db)
    entryRepo = new EntryRepository(db)
    answerRepo = new AnswerRepository(db)
    linkRepo = new EntryLinkRepository(db)
    capRepo = new CaptureRepository(db)
    spanRepo = new SpanRepository(db)
  })

  afterEach(async () => {
    await db.delete()
  })

  it('tokenizes punctuation separately and supports multilingual text safely', () => {
    const text = 'Met Rahul, had a puff! राहुल और चाय.'
    const tokens = tokenizeTextWithOffsets(text)
    const words = tokens.filter((t) => t.kind === 'word').map((t) => t.text)
    expect(words).toEqual(['Met', 'Rahul', 'had', 'a', 'puff', 'राहुल', 'और', 'चाय'])

    const rahulTok = tokens.find((t) => t.text === 'Rahul')!
    const puffTok = tokens.find((t) => t.text === 'puff')!
    const selection = computeWordRangeSelection(text, rahulTok, puffTok)
    expect(selection.quote).toBe('Rahul, had a puff')
    expect(text.slice(selection.start, selection.end)).toBe('Rahul, had a puff')
  })

  it('auto-tags longest case-insensitive matches, allows short words, skips ambiguous & rejected terms', () => {
    const now = Date.now()
    const libPeople: Library = {
      id: 'lib-people',
      name: 'People',
      color: 'coral',
      underline: 'solid',
      autoTag: true,
      createdAt: now,
      updatedAt: now,
    }
    const libFoods: Library = {
      id: 'lib-foods',
      name: 'Foods',
      color: 'amber',
      underline: 'wavy',
      autoTag: true,
      createdAt: now,
      updatedAt: now,
    }
    const libDisabled: Library = {
      id: 'lib-common',
      name: 'Common',
      color: 'slate',
      underline: 'dotted',
      autoTag: false,
      createdAt: now,
      updatedAt: now,
    }

    const items: Item[] = [
      { id: 'i-rahul', libraryId: 'lib-people', name: 'Rahul', aliases: ['Gogo'], createdAt: now, updatedAt: now },
      { id: 'i-om', libraryId: 'lib-people', name: 'Om', aliases: [], createdAt: now, updatedAt: now }, // short 2-char item must still match
      { id: 'i-cafe', libraryId: 'lib-foods', name: 'Blue Tokai', aliases: [], createdAt: now, updatedAt: now },
      { id: 'i-tokai', libraryId: 'lib-foods', name: 'Tokai', aliases: [], createdAt: now, updatedAt: now },
      { id: 'i-shared-p', libraryId: 'lib-people', name: 'Apple', aliases: [], createdAt: now, updatedAt: now },
      { id: 'i-shared-f', libraryId: 'lib-foods', name: 'Apple', aliases: [], createdAt: now, updatedAt: now },
      { id: 'i-home', libraryId: 'lib-common', name: 'Home', aliases: [], createdAt: now, updatedAt: now },
    ]

    const text = 'Met gogo and om at blue tokai with Apple at Home.'
    const matches = findAutoTagMatches({
      text,
      libraries: [libPeople, libFoods, libDisabled],
      items,
      existingSpans: [
        // Reject "om" so it stays suppressed
        {
          start: text.indexOf('om'),
          end: text.indexOf('om') + 2,
          itemId: 'i-om',
          rejected: true,
        },
      ],
    })

    const matchedNames = matches.map((m) => m.quote)
    expect(matchedNames).toContain('gogo') // alias matched
    expect(matchedNames).toContain('blue tokai') // longest match beats shorter 'tokai'
    expect(matchedNames).not.toContain('tokai')
    expect(matchedNames).not.toContain('om') // rejected stays suppressed
    expect(matchedNames).not.toContain('Apple') // ambiguous across 2 libraries
    expect(matchedNames).not.toContain('Home') // autoTag false library skipped

    // Unrejected 2-char word 'om' DOES match (no min length blocklist)
    const unrejected = findAutoTagMatches({
      text: 'Met om today',
      libraries: [libPeople],
      items,
    })
    expect(unrejected.map((m) => m.quote)).toEqual(['om'])
  })

  it('re-anchors spans on edit (shifting unaffected, dropping edited) and copies excerpt spans strictly inside range', () => {
    const oldText = 'Met Rahul at cafe and had a puff.'
    const midText = 'Met Rahul at bakery and had a puff.'
    const res1 = reanchorRangesOnTextEdit(oldText, midText, [
      { id: 's-rahul', start: 4, end: 9, quote: 'Rahul' },
      { id: 's-cafe', start: 13, end: 17, quote: 'cafe' },
      { id: 's-puff', start: 28, end: 32, quote: 'puff' },
    ])

    expect(res1.kept.map((k) => k.id)).toEqual(['s-rahul'])
    expect(res1.dropped.map((d) => d.id)).toEqual(['s-cafe'])
    expect(res1.shifted.find((s) => s.id === 's-puff')?.start).toBe(midText.indexOf('puff'))

    const newText = `Early morning: ${midText}`
    const res2 = reanchorRangesOnTextEdit(midText, newText, [...res1.kept, ...res1.shifted])
    expect(res2.dropped).toEqual([])
    expect(res2.shifted.find((s) => s.id === 's-rahul')?.start).toBe(newText.indexOf('Rahul'))
    expect(res2.shifted.find((s) => s.id === 's-puff')?.start).toBe(newText.indexOf('puff'))

    // Boundary copy: range "had a puff" (22..32) copies 'puff' (28..32 -> 6..10) + rejected tag inside, drops partial boundary overlap
    const copied = copySpansForExcerpt(
      [
        { start: 4, end: 9, quote: 'Rahul', itemId: 'i1' }, // outside before
        { start: 18, end: 25, quote: 'and had', itemId: 'i2' }, // crosses start boundary (18 < 22)
        { start: 22, end: 25, quote: 'had', itemId: 'i3', auto: true, rejected: true }, // inside & rejected kept
        { start: 28, end: 32, quote: 'puff', itemId: 'i4', rating: 8 }, // inside
      ],
      { start: 22, end: 32 }
    )
    expect(copied).toEqual([
      { start: 0, end: 3, quote: 'had', itemId: 'i3', rating: undefined, auto: true, rejected: true },
      { start: 6, end: 10, quote: 'puff', itemId: 'i4', rating: 8, auto: undefined, rejected: undefined },
    ])
  })

  it('persists spans with auto-rejection, closed-chapter guards, Add-to-qubit branches, and Tag-to-entry shortcuts', async () => {
    const libFoods = await libRepo.createLibrary({ name: 'Foods', color: 'amber', underline: 'wavy', autoTag: true })
    const libPeople = await libRepo.createLibrary({ name: 'People', color: 'coral', underline: 'solid', autoTag: true })
    const puff = await libRepo.createItem(libFoods.id, 'Puff')
    const chai = await libRepo.createItem(libFoods.id, 'Chai')
    const rahul = await libRepo.createItem(libPeople.id, 'Rahul')
    const sam = await libRepo.createItem(libPeople.id, 'Sam')

    const jar = await studioRepo.createJar({ title: 'Journal', color: 'sage', icon: 'Sun', validFrom: '2026-12-01' })
    const mealTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Meal',
      repeats: true,
      label: { mode: 'library', libraryId: libFoods.id },
      suggestOnTag: true,
      validFrom: '2026-12-01',
    })
    const hangoutTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Hangout',
      repeats: true,
      label: { mode: 'text' },
      validFrom: '2026-12-01',
    })

    const qWho = await studioRepo.createQubit({
      trinketId: hangoutTr.id,
      kind: 'library',
      title: 'Who',
      config: { libraryId: libPeople.id, multi: true, max: 2 },
      validFrom: '2026-12-01',
    })
    const qFavorite = await studioRepo.createQubit({
      trinketId: hangoutTr.id,
      kind: 'library',
      title: 'Snack pick',
      config: { libraryId: libFoods.id, multi: false },
      validFrom: '2026-12-01',
    })
    const qNote = await studioRepo.createQubit({
      trinketId: hangoutTr.id,
      kind: 'text',
      title: 'Notes',
      validFrom: '2026-12-01',
    })

    const cap = await capRepo.createCapture({
      type: 'text',
      date: '2026-12-10',
      text: 'Met Rahul and had Puff',
    })
    const autoCapSpans = await spanRepo.getSpansForSource('capture', cap.id)
    expect(autoCapSpans.map((s) => s.quote)).toEqual(['Rahul', 'Puff'])

    // Removing auto span marks it rejected and keeps it suppressed on subsequent autoTag calls
    const rahulSpan = autoCapSpans.find((s) => s.quote === 'Rahul')!
    await spanRepo.removeSpan(rahulSpan.id)
    await spanRepo.autoTagTextForSource({
      sourceType: 'capture',
      sourceId: cap.id,
      date: '2026-12-10',
      text: 'Met Rahul and had Puff',
    })
    expect((await spanRepo.getSpansForSource('capture', cap.id)).map((s) => s.quote)).toEqual(['Puff'])

    // Add-to-qubit & Replace branches (4.5b)
    const entry = await entryRepo.createEntry({
      date: '2026-12-10',
      trinketId: hangoutTr.id,
      label: { text: 'Evening' },
    })
    const ans = (await answerRepo.setAnswer(entry.id, qNote.id, 'Met Rahul with Chai'))!
    const itemsMap = new Map([
      [puff.id, puff],
      [chai.id, chai],
      [rahul.id, rahul],
      [sam.id, sam],
    ])

    // Multi-select with room & single-select empty
    const addPeopleOpts = getAddToQubitOptions({
      libraryId: libPeople.id,
      itemId: rahul.id,
      targetItemName: 'Rahul',
      qubits: [qWho, qFavorite],
      answersByQubitId: {},
      itemsById: itemsMap,
      date: '2026-12-10',
    })
    expect(addPeopleOpts.map((o) => o.buttonLabel)).toEqual(['Add to Who'])
    await applyTagToEntryQubit({ entryId: entry.id, qubit: qWho, itemId: rahul.id, currentAnswers: {}, db })

    // Single-select holding Chai offers Replace Chai with Puff
    await applyTagToEntryQubit({ entryId: entry.id, qubit: qFavorite, itemId: chai.id, currentAnswers: {}, db })
    const replaceOpts = getAddToQubitOptions({
      libraryId: libFoods.id,
      itemId: puff.id,
      targetItemName: 'Puff',
      qubits: [qWho, qFavorite],
      answersByQubitId: { [qFavorite.id]: [chai.id] },
      itemsById: itemsMap,
      date: '2026-12-10',
    })
    expect(replaceOpts.map((o) => o.buttonLabel)).toEqual(['Replace Chai with Puff'])

    // Multi-select at max (2) returns empty
    const atLimitOpts = getAddToQubitOptions({
      libraryId: libPeople.id,
      itemId: sam.id,
      targetItemName: 'Sam',
      qubits: [qWho],
      answersByQubitId: { [qWho.id]: [rahul.id, 'extra-person'] },
      itemsById: itemsMap,
      date: '2026-12-10',
    })
    expect(atLimitOpts).toEqual([])

    // Disabled on draft/unfiled/closed
    expect(
      getAddToQubitOptions({
        libraryId: libPeople.id,
        itemId: rahul.id,
        targetItemName: 'Rahul',
        qubits: [qWho],
        answersByQubitId: {},
        itemsById: itemsMap,
        date: '2026-12-10',
        disabled: true,
      })
    ).toEqual([])

    // Tag-to-entry shortcut from Entry text creates top-level Entry + text-span EntryLink, then suppresses duplicate
    const shortcuts = getTagToEntryShortcuts({
      libraryId: libFoods.id,
      itemId: puff.id,
      itemName: 'Puff',
      date: '2026-12-10',
      allTrinkets: [mealTr, hangoutTr],
      relatedEntries: [],
      dateEntries: [entry],
    })
    expect(shortcuts.map((s) => s.buttonLabel)).toEqual(['Add Meal: Puff'])

    const createdMeal = await executeTagToEntryShortcut({
      date: '2026-12-10',
      trinketId: mealTr.id,
      itemId: puff.id,
      range: { start: 18, end: 22 },
      quote: 'Puff',
      entryContext: { fromEntryId: entry.id, sourceType: 'answer', sourceId: ans.id },
      db,
    })
    expect(createdMeal.parentEntryId).toBeUndefined()
    const spanLinks = await linkRepo.getSpanLinksForEntry(entry.id)
    expect(spanLinks).toHaveLength(1)
    expect(spanLinks[0].range).toEqual({ start: 18, end: 22 })

    // Duplicate shortcut suppressed when related entry already uses Puff
    const shortcutsAfter = getTagToEntryShortcuts({
      libraryId: libFoods.id,
      itemId: puff.id,
      itemName: 'Puff',
      date: '2026-12-10',
      allTrinkets: [mealTr, hangoutTr],
      relatedEntries: [createdMeal],
      dateEntries: [entry, createdMeal],
    })
    expect(shortcutsAfter).toEqual([])

    // Soft-deleting the parent entry cascades to its spans
    await spanRepo.createSpan({
      sourceType: 'answer',
      sourceId: ans.id,
      date: '2026-12-10',
      start: 4,
      end: 9,
      quote: 'Rahul',
      itemId: rahul.id,
    })
    await entryRepo.softDeleteEntry(entry.id)
    expect(await spanRepo.getSpansForSource('answer', ans.id)).toEqual([])
  })

  it('tokenizes Extended_Pictographic pictographs as tappable words and keeps re-anchoring surrogate-pair safe', () => {
    const runner = String.fromCodePoint(0x1f3c3)
    const text = `Ran ${runner} today`
    const tokens = tokenizeTextWithOffsets(text)
    const emojiToken = tokens.find((t) => t.text === runner)
    expect(emojiToken?.kind).toBe('word')

    const tagStart = text.indexOf('today')
    const editedText = `Ran fast ${runner} today`
    const anchored = reanchorRangesOnTextEdit(text, editedText, [
      { id: 's-today', start: tagStart, end: tagStart + 5, quote: 'today' },
    ])
    expect(anchored.shifted).toHaveLength(1)
    expect(editedText.slice(anchored.shifted[0].start, anchored.shifted[0].end)).toBe('today')
  })
})
