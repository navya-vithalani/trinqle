// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../data/db'
import {
  AnswerRepository,
  ChapterRepository,
  DayRepository,
  EntryLinkRepository,
  EntryRepository,
  LibraryRepository,
  MediaRepository,
  SpanRepository,
  StudioRepository,
} from '../data/repositories'
import {
  DEFAULT_CHAPTER_TITLE,
  MAX_CHAPTER_DAYS,
  MIN_CHAPTER_DAYS,
  getNextChapterStartBounds,
  isPlannedEndDateValid,
} from '../core/chapters'
import { isChapterFrozenV4 } from '../core/freezeV4'
import { readChapterFrozen } from '../core/freeze'
import { InMemoryMediaFileAdapter } from '../core/media/mediaFileStore'
import { ChapterGate } from '../ui/screens/ChapterGate'

async function flushUi(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 25))
    })
  }
}

describe('Chapter Closing Ceremony & Frozen Snapshot (schemaVersion 4)', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it('freezes a self-contained schema 4 snapshot (without prior picks), isolates Studio edits, enforces read-only hooks, and preserves schema 3', async () => {
    const chRepo = new ChapterRepository()
    const studioRepo = new StudioRepository()
    const libRepo = new LibraryRepository()
    const entryRepo = new EntryRepository()
    const ansRepo = new AnswerRepository()
    const dayRepo = new DayRepository()
    const spanRepo = new SpanRepository()
    const linkRepo = new EntryLinkRepository()
    const mediaRepo = new MediaRepository()

    const chapter = await chRepo.createChapter({
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-05',
      title: 'October Chapter',
    })
    await db.refreshChapterGuardCache()

    const jar = await studioRepo.createJar({
      title: 'Daily Routines',
      color: 'teal',
      layout: 'tiles',
      validFrom: '2026-10-01',
    })
    const parentTrinket = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Sleep Log',
      repeats: true,
      label: { mode: 'text' },
      rating: { mode: 'scale', display: 'stars' },
      validFrom: '2026-10-01',
    })
    const childTrinket = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Dream Note',
      repeats: true,
      label: { mode: 'none' },
      rating: { mode: 'none' },
      validFrom: '2026-10-01',
    })
    await studioRepo.updateTrinket(parentTrinket.id, { children: [childTrinket.id] })

    const sleepTimeQ = await studioRepo.createQubit({
      trinketId: parentTrinket.id,
      title: 'Sleep hours',
      kind: 'time',
      level: 'core',
      config: { anchor: 'endsOnDay' },
      validFrom: '2026-10-01',
    })
    const choiceQubits = await studioRepo.createChoiceGroup({
      trinketId: parentTrinket.id,
      groupTitle: 'Rested state',
      mode: 'single',
      options: [
        { title: 'Fresh', importKey: 'rested__fresh' },
        { title: 'Tired', importKey: 'rested__tired' },
      ],
      validFrom: '2026-10-01',
    })
    const noteQ = await studioRepo.createQubit({
      trinketId: childTrinket.id,
      title: 'Dream memo',
      kind: 'text',
      level: 'extra',
      config: { multiline: true, tags: true },
      validFrom: '2026-10-01',
    })
    const mediaQ = await studioRepo.createQubit({
      trinketId: parentTrinket.id,
      title: 'Morning view',
      kind: 'media',
      level: 'extra',
      config: { allows: 'photo' },
      validFrom: '2026-10-01',
    })

    const tagLib = await libRepo.createLibrary({
      name: 'Mood Tags',
      color: 'amber',
      underline: 'wavy',
    })
    const calmItem = await libRepo.createItem(tagLib.id, 'Calm')

    // Put sample photo into media adapter + MediaRecord + ChapterPhoto
    const adapter = new InMemoryMediaFileAdapter()
    const sampleBlob = new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/jpeg' })
    await adapter.writeFile('media/photo-1.jpg', sampleBlob)
    const mediaRec = await mediaRepo.putRecord({
      id: 'media-1',
      kind: 'photo',
      mime: 'image/jpeg',
      bytes: 4,
      path: 'media/photo-1.jpg',
      takenAt: Date.now(),
      source: 'gallery',
      caption: 'Sunrise window',
      createdAt: Date.now(),
      updatedAt: Date.now(),
    })
    await chRepo.addChapterPhoto({
      chapterId: chapter.id,
      blob: sampleBlob,
      caption: 'Cover Memory',
      isCover: true,
    })

    // Day 1 & Day 4 saved; Day 2 has entry WITHOUT savedAt; Day 3 & 5 untouched -> 3 unsaved days!
    const parentEntry = await entryRepo.createEntry({
      date: '2026-10-01',
      trinketId: parentTrinket.id,
      label: { text: 'Deep night sleep' },
      rating: 9,
      starred: true,
    })
    await ansRepo.setAnswer(parentEntry.id, sleepTimeQ.id, {
      start: '2026-09-30T23:00',
      end: '2026-10-01T07:00',
    })
    await ansRepo.setAnswer(parentEntry.id, choiceQubits[0].id, true)
    await ansRepo.setAnswer(parentEntry.id, mediaQ.id, { mediaIds: [mediaRec.id] })

    const childEntry = await entryRepo.createEntry({
      date: '2026-10-01',
      trinketId: childTrinket.id,
      parentEntryId: parentEntry.id,
    })
    const noteAns = await ansRepo.setAnswer(childEntry.id, noteQ.id, 'Felt calm by the sea.')
    await spanRepo.createSpan({
      sourceType: 'answer',
      sourceId: noteAns!.id,
      date: '2026-10-01',
      start: 5,
      end: 9,
      quote: 'calm',
      itemId: calmItem.id,
    })
    await linkRepo.linkEntries({
      fromEntryId: parentEntry.id,
      toEntryId: childEntry.id,
      label: 'Dream attached',
    })

    await dayRepo.saveDay({
      date: '2026-10-01',
      title: 'Fresh Start',
      dayRating: 5,
      savedAt: Date.now(),
      updatedAt: Date.now(),
      tz: 'UTC',
    })

    // Unsaved day with an entry
    await entryRepo.createEntry({
      date: '2026-10-02',
      trinketId: parentTrinket.id,
      label: { text: 'Late midnight nap' },
    })
    await dayRepo.saveDay({
      date: '2026-10-02',
      dayRating: 2,
      updatedAt: Date.now(),
      tz: 'UTC',
      // savedAt omitted -> counts as unsaved!
    })

    await dayRepo.saveDay({
      date: '2026-10-04',
      title: 'Quiet Fourth',
      dayRating: 4,
      savedAt: Date.now(),
      updatedAt: Date.now(),
      tz: 'UTC',
    })

    // Check closing summary detects all 3 unsaved dates cleanly
    const summary = await chRepo.getChapterClosingSummary(chapter.id, '2026-10-05', '2026-10-05')
    expect(summary.unsavedDates).toEqual(['2026-10-02', '2026-10-03', '2026-10-05'])
    expect(summary.savedDaysCount).toBe(2)
    expect(summary.jarCounts[0]).toMatchObject({ title: 'Daily Routines', count: 3 })
    expect(summary.starredEntries).toHaveLength(1)
    expect(summary.bestDays.length).toBeGreaterThanOrEqual(2)
    expect(summary.toughDays).toHaveLength(1)

    // Freeze WITHOUT creating any BookPicks first (must work standalone!)
    const { closedChapter, frozen } = await chRepo.closeChapterV4({
      chapterId: chapter.id,
      endDate: '2026-10-05',
      todayLogicalDate: '2026-10-05',
      closingQuote: { text: 'Calm waves all month', name: 'Naves', date: '2026-10-05' },
      mediaAdapter: adapter,
    })

    expect(closedChapter.status).toBe('closed')
    expect(closedChapter.endDate).toBe('2026-10-05')
    expect(isChapterFrozenV4(frozen)).toBe(true)
    expect(frozen.schemaVersion).toBe(4)
    expect(frozen.entries).toHaveLength(3)
    expect(frozen.answers.length).toBeGreaterThanOrEqual(4)
    expect(frozen.entryLinks).toHaveLength(1)
    expect(frozen.spans).toHaveLength(1)
    expect(frozen.dayLines.some((dl) => dl.date === '2026-10-01')).toBe(true)
    expect(frozen.mediaRefs.some((m) => m.id === mediaRec.id && m.dataUrl?.startsWith('data:'))).toBe(
      true
    )
    expect(frozen.mediaRefs.some((m) => m.kind === 'chapter_photo' && m.isCover)).toBe(true)
    expect(frozen.days.find((d) => d.date === '2026-10-01')?.highlightSentence).toContain(
      'Deep night sleep'
    )

    // Later Studio rename & retirement must NOT mutate the frozen snapshot!
    await studioRepo.updateJar(jar.id, { title: 'Renamed Live Jar', color: 'plum' })
    await studioRepo.retireQubit(choiceQubits[0].id, '2026-10-06')
    const reRead = await db.chapterFrozen.get(chapter.id)
    expect(isChapterFrozenV4(reRead)).toBe(true)
    if (isChapterFrozenV4(reRead)) {
      expect(reRead.studioSnapshot.jars.find((j) => j.id === jar.id)?.title).toBe('Daily Routines')
      expect(reRead.studioSnapshot.qubits.some((q) => q.id === choiceQubits[0].id)).toBe(true)
    }

    // Closed chapter read-only IndexedDB hooks must reject writes inside [2026-10-01..2026-10-05]
    await expect(
      dayRepo.saveDay({
        date: '2026-10-03',
        title: 'Illegal edit',
        updatedAt: Date.now(),
        tz: 'UTC',
      })
    ).rejects.toThrow(/write-protected/i)
    await expect(
      db.chapterFrozen.put({ ...frozen, title: 'Tampered' })
    ).rejects.toThrow(/write-protected/i)

    // Schema 3 legacy record reader remains untouched and keeps schema 3
    const legacyV3 = readChapterFrozen({
      chapterId: 'legacy-3',
      schemaVersion: 3,
      rendererVersion: 1,
      startDate: '2025-01-01',
      endDate: '2025-01-25',
      themeId: 'royal',
      characterId: 'white-cat',
      overviewStats: { daysFilled: 10, totalDays: 25, completionRate: 40 },
      daysPerRating: { 1: 0, 2: 0, 3: 5, 4: 3, 5: 2 },
      highlights: [],
      qotdEntries: [],
      reflections: [],
      insights: [],
      charts: [],
      dayStrip: [],
      dayLines: [],
      formSnapshotStart: { sections: [], questions: [], parts: [], libraries: [] },
      formSnapshotEnd: { sections: [], questions: [], parts: [], libraries: [] },
      formDiff: [],
      themeTokens: {},
    })
    expect(legacyV3?.schemaVersion).toBe(3)
    expect(readChapterFrozen(reRead)?.schemaVersion).toBe(4)
  })

  it('ChapterGate Closing Ceremony surfaces unsaved days, lets user review one, and freezes on close anyway', async () => {
    const chRepo = new ChapterRepository()
    const studioRepo = new StudioRepository()
    const entryRepo = new EntryRepository()
    const dayRepo = new DayRepository()

    const chapter = await chRepo.createChapter({
      startDate: '2026-10-10',
      plannedEndDate: '2026-10-12',
      title: 'Harvest',
    })
    const jar = await studioRepo.createJar({ title: 'Journal', validFrom: '2026-10-10' })
    const tr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Note',
      validFrom: '2026-10-10',
    })
    await entryRepo.createEntry({
      date: '2026-10-10',
      trinketId: tr.id,
      label: { text: 'First crisp morning' },
      starred: true,
    })
    await dayRepo.saveDay({
      date: '2026-10-10',
      dayRating: 5,
      savedAt: Date.now(),
      updatedAt: Date.now(),
      tz: 'UTC',
    })

    const reviewedDates: string[] = []
    let closedInvoked = false
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <ChapterGate
            isOpen
            chapter={chapter}
            todayLogicalDate="2026-10-12"
            onClose={() => {}}
            onReviewUnsavedDate={(d) => reviewedDates.push(d)}
            onChapterClosed={() => {
              closedInvoked = true
            }}
          />
        )
      })
      await flushUi()

      expect(container.textContent).toContain('2 unsaved days before closing')
      expect(container.textContent).toContain('Journal')
      expect(container.textContent).toContain('First crisp morning')

      const reviewBtns = Array.from(container.querySelectorAll('button')).filter((b) =>
        b.textContent?.includes('Review & save')
      )
      expect(reviewBtns.length).toBe(2)
      await act(async () => {
        reviewBtns[0].click()
      })
      expect(reviewedDates).toEqual(['2026-10-11'])

      // Click Close anyway -> step 2 -> Close & Freeze Chapter
      const closeAnywayBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Close anyway')
      )!
      await act(async () => {
        closeAnywayBtn.click()
      })
      await flushUi()

      const freezeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Close & Freeze Chapter')
      )!
      await act(async () => {
        freezeBtn.click()
      })
      await flushUi()

      expect(container.textContent).toContain('Harvest frozen!')
      const dbCh = await db.chapters.get(chapter.id)
      const dbFrozen = await db.chapterFrozen.get(chapter.id)
      expect(dbCh?.status).toBe('closed')
      expect(dbFrozen?.schemaVersion).toBe(4)

      // Post-freeze is non-dismissable (no Done or close X), offers HTML/PDF/ZIP export, and starts Next Chapter
      expect(Array.from(container.querySelectorAll('button')).some((b) => b.textContent?.trim() === 'Done')).toBe(false)
      expect(container.querySelector('[data-icon-id="modal_close"]')).toBeNull()
      expect(container.textContent).toContain('HTML')
      expect(container.textContent).toContain('PDF')

      const startNextBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.trim() === 'Start Next Chapter'
      )!
      expect(startNextBtn).toBeDefined()
      await act(async () => {
        startNextBtn.click()
      })
      await flushUi()
      expect(closedInvoked).toBe(true)
      const nextCh = await chRepo.getOpenChapter()
      expect(nextCh).toBeDefined()
      expect(nextCh?.startDate).toBe('2026-10-13')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('provides New Chapter default title fallback and safe next-chapter date bounds when previous chapter ended long ago', () => {
    expect(DEFAULT_CHAPTER_TITLE).toBe('New Chapter')
    const stalePrev = { endDate: '2026-09-01', plannedEndDate: '2026-09-01' }
    const boundsInfo = getNextChapterStartBounds(stalePrev, '2026-12-25')
    expect(boundsInfo.fellBackToToday).toBe(true)
    expect(boundsInfo.startDate).toBe('2026-12-25')
    expect(boundsInfo.bounds.canExtend).toBe(true)
    expect(isPlannedEndDateValid(boundsInfo.startDate, boundsInfo.bounds.minDate, '2026-12-25')).toBe(true)
    expect(MIN_CHAPTER_DAYS).toBe(20)
    expect(MAX_CHAPTER_DAYS).toBe(45)
  })
})
