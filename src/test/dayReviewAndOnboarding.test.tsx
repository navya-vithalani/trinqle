// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { db } from '../data/db'
import {
  CaptureRepository,
  ChapterRepository,
  DayRepository,
  EntryRepository,
  LibraryRepository,
  StudioRepository,
} from '../data/repositories'
import { buildSearchIndexDocsForDate } from '../core/searchIndex'
import { buildV3HeatmapTiles } from '../core/heatmap'
import { buildDayHighlightSentence, collectDayHighlightItems } from '../core/highlights'
import {
  buildSyntheticLegacyChapterZip,
  importLegacyChapterZip,
  inspectLegacyChapterZip,
} from '../core/legacyChapterImport'
import { deleteOldV2Data } from '../core/legacyCleanup'
import {
  clearPracticeData,
  scheduleChapterStart,
  startChapterAndClearPractice,
  syncPracticeAndScheduledChapter,
} from '../core/practiceMode'
import { pickAndApplyQotdForDate } from '../core/qotdEntryHelper'
import { DEFAULT_APP_SETTINGS, loadAppSettings } from '../core/settings'
import { SnapshotsDB, createSafetySnapshot } from '../core/snapshots'
import { applyStudioPreset, saveSelectedQotdThemes } from '../core/studioPresets'
import { OnboardingModal } from '../ui/onboarding/OnboardingModal'
import { DayReviewModal } from '../ui/screens/DayReviewModal'
import { StudioGalleryModal } from '../ui/studio/StudioGalleryModal'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 40) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

async function waitFor<T>(fn: () => T | null | undefined | false, timeoutMs = 4000): Promise<T> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const val = fn()
    if (val) return val
    await flushUi(30)
  }
  const finalVal = fn()
  if (!finalVal) {
    throw new Error(`Timed out after ${timeoutMs}ms waiting for UI condition`)
  }
  return finalVal
}

describe('Practice Mode, Highlights, Studio Gallery, Day Review, Heatmap & Onboarding', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
    await db.refreshChapterGuardCache()
    await new LibraryRepository().ensureWordsLibrary()
  })

  afterEach(() => {
    document.body.innerHTML = ''
  })

  it('Practice Mode stamps practice data, auto-wipes past days on rollover, and wipes all practice on Chapter 1 start', async () => {
    const studioRepo = new StudioRepository()
    const jar = await studioRepo.createJar({ title: 'Moments', color: 'amber', icon: 'Sparkles' })
    const trinket = await studioRepo.createTrinket({ jarId: jar.id, title: 'Moment', repeats: true })

    // No open chapter -> entries & days get stamped practice: true automatically
    const entryRepo = new EntryRepository()
    const pastEntry = await entryRepo.createEntry({
      date: '2026-12-09',
      trinketId: trinket.id,
      label: { text: 'Practice yesterday' },
    })
    const todayEntry = await entryRepo.createEntry({
      date: '2026-12-10',
      trinketId: trinket.id,
      label: { text: 'Practice today' },
    })
    await new DayRepository().markDaySaved('2026-12-09')

    expect(pastEntry.practice).toBe(true)
    expect(todayEntry.practice).toBe(true)

    // Rollover sync on 2026-12-10 wipes only past (< 2026-12-10) practice data
    const rollover = await syncPracticeAndScheduledChapter('2026-12-10')
    expect(rollover.wipedPastPractice?.clearedEntries).toBe(1)
    expect(rollover.activatedChapter).toBeNull()
    expect(await db.entries.get(pastEntry.id)).toBeUndefined()
    expect(await db.days.get('2026-12-09')).toBeUndefined()
    expect(await db.entries.get(todayEntry.id)).toBeDefined()

    // Schedule Chapter 1 for 2026-12-12, then trigger sync on 2026-12-12
    await scheduleChapterStart({
      startDate: '2026-12-12',
      lengthDays: 28,
      title: 'Winter Notes',
    })
    const startSync = await syncPracticeAndScheduledChapter('2026-12-12')
    expect(startSync.activatedChapter?.title).toBe('Winter Notes')
    expect(startSync.activatedChapter?.status).toBe('open')
    expect(await db.entries.get(todayEntry.id)).toBeUndefined()

    const settings = await loadAppSettings()
    expect(settings.scheduledChapterStart).toBeNull()

    // Manual startChapterAndClearPractice wipes again cleanly if run on new practice
    await clearPracticeData()
    await db.chapters.clear()
    await db.refreshChapterGuardCache()
    await entryRepo.createEntry({
      date: '2026-12-13',
      trinketId: trinket.id,
      label: { text: 'Scratch' },
    })
    const startedNow = await startChapterAndClearPractice({
      startDate: '2026-12-14',
      lengthDays: 30,
      title: 'Chapter One',
    })
    expect(startedNow.startDate).toBe('2026-12-14')
    expect(await db.entries.count()).toBe(0)

    // Once a real chapter has existed (and even if closed without an open chapter yet),
    // Practice Mode must NEVER re-activate or auto-wipe entries created afterwards.
    await db.chapters.update(startedNow.id, { status: 'closed', endDate: '2027-01-12' })
    await db.refreshChapterGuardCache()

    const postChapterEntry = await entryRepo.createEntry({
      date: '2027-01-13',
      trinketId: trinket.id,
      label: { text: 'Real inter-chapter note' },
    })
    expect(postChapterEntry.practice).toBeUndefined()

    const postSync = await syncPracticeAndScheduledChapter('2027-01-20')
    expect(postSync.wipedPastPractice).toBeNull()
    expect(await db.entries.get(postChapterEntry.id)).toBeDefined()
  })

  it('Highlights deduplicate user-labeled captures against starred entry labels and skip auto-labeled captures', () => {
    const items = collectDayHighlightItems({
      entries: [
        {
          id: 'e1',
          date: '2026-12-10',
          trinketId: 't1',
          instance: 1,
          starred: true,
          label: { text: 'Evening rain walk' },
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'e2',
          date: '2026-12-10',
          trinketId: 't1',
          instance: 2,
          starred: true,
          label: { text: 'Coffee with Sam' },
          createdAt: 2,
          updatedAt: 2,
        },
      ],
      captures: [
        {
          id: 'c1',
          at: 10,
          date: '2026-12-10',
          type: 'text',
          label: 'evening rain walk', // duplicate (case-insensitive)
          labelAuto: false,
          status: 'filed',
          createdAt: 10,
          updatedAt: 10,
        },
        {
          id: 'c2',
          at: 20,
          date: '2026-12-10',
          type: 'text',
          label: 'Auto snippet',
          labelAuto: true, // skipped
          status: 'inbox',
          createdAt: 20,
          updatedAt: 20,
        },
        {
          id: 'c3',
          at: 30,
          date: '2026-12-10',
          type: 'voice',
          label: 'Piano melody idea',
          labelAuto: false,
          status: 'inbox',
          createdAt: 30,
          updatedAt: 30,
        },
      ],
      trinketsById: new Map(),
      itemsById: new Map(),
    })

    expect(items).toEqual(['Evening rain walk', 'Coffee with Sam', 'Piano melody idea'])
    const sentence = buildDayHighlightSentence({
      date: '2026-12-10',
      entries: [
        {
          id: 'e1',
          date: '2026-12-10',
          trinketId: 't1',
          instance: 1,
          starred: true,
          label: { text: 'Evening rain walk' },
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      captures: [
        {
          id: 'c3',
          at: 30,
          date: '2026-12-10',
          type: 'voice',
          label: 'Piano melody idea',
          labelAuto: false,
          status: 'inbox',
          createdAt: 30,
          updatedAt: 30,
        },
      ],
      trinketsById: new Map(),
      itemsById: new Map(),
    })
    expect(sentence).toContain('Evening rain walk')
    expect(sentence).toContain('Piano melody idea')
  })

  it('Studio Gallery presets install QOTD & editable presets and QOTD re-roll avoids chapter repeats & autofills theme', async () => {
    const qotdRes = await applyStudioPreset({ id: 'qotd', effectiveDate: '2026-12-01' })
    expect(qotdRes.created).toBe(true)
    expect(qotdRes.trinket.label).toEqual({ mode: 'auto', source: 'qotd' })

    const sleepRes = await applyStudioPreset({ id: 'sleep-log', effectiveDate: '2026-12-01' })
    expect(sleepRes.created).toBe(true)

    const qubits = await new StudioRepository().getQubits(qotdRes.trinket.id)
    const items = await new LibraryRepository().getAllItems()
    const itemsById = new Map(items.map((i) => [i.id, i]))

    await saveSelectedQotdThemes(['gratitude'])
    const pick0 = await pickAndApplyQotdForDate({
      date: '2026-12-10',
      trinket: qotdRes.trinket,
      rerollCount: 0,
      qubits,
      itemsById,
    })
    const pick1 = await pickAndApplyQotdForDate({
      date: '2026-12-10',
      trinket: qotdRes.trinket,
      rerollCount: 1,
      qubits,
      itemsById,
    })

    expect(pick0.labelText).toBeTruthy()
    expect(pick1.labelText).not.toBe(pick0.labelText)
    expect(pick1.labelMeta.rerolls).toBe(1)
    expect(pick1.autofillQubitId).toBeTruthy()
    expect(pick1.autofillItem?.name.toLowerCase()).toBe('gratitude')

    // Render StudioGalleryModal and import Gratitude preset via UI button
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const onImported = vi.fn()
    try {
      await act(async () => {
        root.render(
          <StudioGalleryModal
            isOpen
            activeJars={[qotdRes.jar, sleepRes.jar]}
            activeTrinkets={[qotdRes.trinket, sleepRes.trinket]}
            selectedJarId={qotdRes.jar.id}
            effectiveDate="2026-12-10"
            onClose={vi.fn()}
            onImported={onImported}
          />
        )
      })
      expect(container.textContent).toContain('In Reflection')
      const importBtns = Array.from(container.querySelectorAll('button')).filter(
        (b) => b.textContent?.trim() === 'Import'
      )
      expect(importBtns.length).toBeGreaterThan(0)
      await act(async () => {
        importBtns[0].click()
      })
      await waitFor(() => onImported.mock.calls.length > 0)
    } finally {
      await act(async () => root.unmount())
    }
  })

  it('DayReviewModal completes the 5-step flow and persists day header, rating, highlight, and savedAt', async () => {
    const ch = await new ChapterRepository().createChapter({
      startDate: '2026-12-01',
      title: 'Test Chapter',
    })
    await db.refreshChapterGuardCache()

    const studioRepo = new StudioRepository()
    const jar = await studioRepo.createJar({
      title: 'Moments',
      color: 'amber',
      icon: 'Sparkles',
      validFrom: '2026-12-01',
    })
    const loggedTrinket = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Walk',
      repeats: true,
      label: { mode: 'text' },
      validFrom: '2026-12-01',
    })
    await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Reading',
      repeats: false,
      label: { mode: 'none' },
      validFrom: '2026-12-01',
    })
    await studioRepo.createQubit({
      trinketId: loggedTrinket.id,
      kind: 'yesno',
      title: 'Outside',
      level: 'extra',
      config: { noOnSavedDay: true },
      validFrom: '2026-12-01',
    })

    await new EntryRepository().createEntry({
      date: '2026-12-10',
      trinketId: loggedTrinket.id,
      label: { text: 'Canal loop' },
      starred: true,
    })
    await new CaptureRepository().createCapture({
      date: '2026-12-10',
      type: 'text',
      label: 'Orange sky',
      labelAuto: false,
      text: 'Watched the sky turn bright orange',
    })

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const onSaved = vi.fn()

    try {
      await act(async () => {
        root.render(
          <DayReviewModal
            isOpen
            date="2026-12-10"
            todayLogicalDate="2026-12-10"
            showWhenCtx={{ date: '2026-12-10', now: new Date(2026, 11, 10, 22, 0), dayStartsAt: '03:00', cycleActive: false }}
            onClose={vi.fn()}
            onSaved={onSaved}
            onOpenEntry={vi.fn()}
            onOpenCapture={vi.fn()}
          />
        )
      })

      await waitFor(() => container.textContent?.includes('Day title (optional)'))
      const titleInput = container.querySelector('input[aria-label="Day title"]') as HTMLInputElement
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
        setter?.call(titleInput, 'Calm evening')
        titleInput.dispatchEvent(new Event('input', { bubbles: true }))
        titleInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      const greatBtn = await waitFor(() =>
        container.querySelector('button[aria-label="Great"]') as HTMLButtonElement
      )
      await act(async () => greatBtn.click())

      // Step 0 -> Step 1 (Inbox & Drafts)
      await act(async () => {
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Continue')
        )?.click()
      })
      await waitFor(() => container.textContent?.includes('Orange sky'))

      // Step 1 -> Step 2 (Saved Entries & No message)
      await act(async () => {
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Continue')
        )?.click()
      })
      await waitFor(() => container.textContent?.includes('Saved Entries & Captures'))
      expect(container.textContent).toContain('Canal loop')
      expect(container.textContent).toMatch(/unanswered Yes\/No questions.*marked No/i)

      // Step 2 -> Step 3 (Zero-entry Trinkets, no "marked No" mention)
      await act(async () => {
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Continue')
        )?.click()
      })
      await waitFor(() => container.textContent?.includes('Unlogged Trinkets'))
      expect(container.textContent).toContain('Reading')
      expect(container.textContent).toMatch(/not done \/ no entry/i)

      // Step 3 -> Step 4 (Overview & Save)
      await act(async () => {
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Continue')
        )?.click()
      })
      await waitFor(() => container.textContent?.includes('Day entries ('))
      expect(container.textContent).toContain('Canal loop')

      const saveBtn = await waitFor(() =>
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Save day')
        ) as HTMLButtonElement
      )
      await act(async () => saveBtn.click())
      await waitFor(() => onSaved.mock.calls.length > 0)

      const savedDay = await new DayRepository().getDay('2026-12-10')
      expect(savedDay?.chapterId).toBe(ch.id)
      expect(savedDay?.dayRating).toBe(5)
      expect(savedDay?.savedAt).toBeTypeOf('number')
      expect(savedDay?.highlight).toContain('Canal loop')
    } finally {
      await act(async () => root.unmount())
    }
  })

  it('v3 Heatmap counts total entries (nested included) with 4 quantile bands & unsaved past badges, and searchIndex tokenizes captures', () => {
    const tiles = buildV3HeatmapTiles({
      chapter: {
        id: 'ch1',
        startDate: '2026-12-01',
        plannedEndDate: '2026-12-28',
        status: 'open',
        themeId: 'cutesy-light',
        characterId: 'white-cat',
        createdAt: 1,
        updatedAt: 1,
      },
      todayLogicalDate: '2026-12-05',
      days: [
        { date: '2026-12-01', savedAt: 10, updatedAt: 10, tz: 'UTC' },
        { date: '2026-12-03', updatedAt: 10, tz: 'UTC' }, // no savedAt
      ],
      entries: [
        { id: 'e1', date: '2026-12-01', trinketId: 't1', instance: 1, createdAt: 1, updatedAt: 1 },
        { id: 'e2', date: '2026-12-01', trinketId: 't2', instance: 1, parentEntryId: 'e1', createdAt: 2, updatedAt: 2 },
        { id: 'e3', date: '2026-12-02', trinketId: 't1', instance: 1, createdAt: 3, updatedAt: 3 },
        { id: 'e4', date: '2026-12-04', trinketId: 't1', instance: 1, createdAt: 4, updatedAt: 4 },
        { id: 'e5', date: '2026-12-04', trinketId: 't1', instance: 2, createdAt: 5, updatedAt: 5 },
        { id: 'e6', date: '2026-12-04', trinketId: 't1', instance: 3, createdAt: 6, updatedAt: 6 },
        { id: 'e7', date: '2026-12-05', trinketId: 't1', instance: 1, createdAt: 7, updatedAt: 7 },
      ],
    })

    expect(tiles).toHaveLength(5)
    expect(tiles[0].entryCount).toBe(2) // includes nested child
    expect(tiles[0].isUnsavedPast).toBe(false)
    expect(tiles[2].entryCount).toBe(0)
    expect(tiles[2].intensityStep).toBe(0)
    expect(tiles[2].isUnsavedPast).toBe(true)
    expect(tiles[4].isToday).toBe(true)
    expect(tiles[4].isUnsavedPast).toBe(false)

    const docs = buildSearchIndexDocsForDate({
      date: '2026-12-04',
      day: { date: '2026-12-04', title: 'Rainy cafe', updatedAt: 1, tz: 'UTC' },
      entries: [],
      answers: [],
      captures: [
        {
          id: 'cap1',
          at: 10,
          date: '2026-12-04',
          type: 'text',
          label: 'Morning espresso note',
          labelAuto: false,
          text: 'Shared an iced espresso on the terrace',
          status: 'inbox',
          createdAt: 10,
          updatedAt: 10,
        },
      ],
      spans: [],
      ctx: {
        jarsById: new Map(),
        trinketsById: new Map(),
        qubitsById: new Map(),
        itemsById: new Map(),
      },
      now: 10,
    })
    const capDoc = docs.find((d) => d.kind === 'capture')
    expect(capDoc).toBeDefined()
    expect(capDoc!.tokens).toContain('espresso')
  })

  it('Legacy Chapter ZIP import restores read-only legacy chapter + photos with skip/overwrite/copy & preserves v3 snapshots on v2 delete', async () => {
    const zipBytes = buildSyntheticLegacyChapterZip({
      chapter: {
        id: 'v2_ch_1',
        title: 'Autumn 2025',
        startDate: '2025-10-01',
        endDate: '2025-10-28',
      },
      frozen: {
        chapterId: 'v2_ch_1',
        schemaVersion: 3,
        rendererVersion: 1,
        overviewStats: { totalDays: 28, loggedDays: 25, backfillCount: 0, completionRate: 89 },
        highlights: ['Mountain train ride'],
      },
      days: [
        {
          date: '2025-10-05',
          dayRating: 5,
          title: 'Mountain Pass',
          updatedAt: 1,
          tz: 'UTC',
        },
      ],
      photos: [
        {
          id: 'ph1',
          filename: 'mountain.jpg',
          bytes: new Uint8Array([1, 2, 3, 4]),
          caption: 'Summit view',
          isCover: true,
        },
      ],
    })

    const inspection1 = await inspectLegacyChapterZip(zipBytes)
    expect(inspection1.bundles).toHaveLength(1)
    expect(inspection1.conflicts).toHaveLength(0)

    const res1 = await importLegacyChapterZip(zipBytes, 'skip')
    expect(res1.importedChapters).toBe(1)
    expect(res1.importedDays).toBe(1)
    expect(res1.importedPhotos).toBe(1)

    const imported = await db.chapters.get('v2_ch_1')
    expect(imported?.status).toBe('closed')
    expect(imported?.legacy).toBe(true)

    const frozen = await db.chapterFrozen.get('v2_ch_1')
    expect(frozen?.schemaVersion).toBe(3)

    // Re-importing with 'skip' skips conflict, 'copy' creates distinct copy
    const resSkip = await importLegacyChapterZip(zipBytes, 'skip')
    expect(resSkip.skippedChapters).toBe(1)
    const resCopy = await importLegacyChapterZip(zipBytes, 'copy')
    expect(resCopy.copiedChapters).toBe(1)
    expect(await db.chapters.count()).toBe(2)

    // Old v2 snapshot prune leaves v3 snapshots untouched
    const snapDb = new SnapshotsDB(`test_snaps_${Date.now()}_${Math.random()}`)
    await snapDb.open()
    await snapDb.snapshots.put({
      id: 'old_v2_snap',
      createdAt: 1,
      trigger: 'manual',
      formatVersion: 2,
      zipBytes: new Uint8Array([1]),
      summary: 'Old',
    } as never)
    await createSafetySnapshot('manual', 'V3 Keep', { db, snapshotsDb: snapDb })
    const cleanRes = await deleteOldV2Data({ idbFactory: undefined, snapshotsDb: snapDb })
    expect(cleanRes.prunedLegacySnapshots).toBe(1)
    expect(await snapDb.snapshots.count()).toBe(1)
    await snapDb.delete()
  })

  it('OnboardingModal renders welcome, Theme & companion, and Day boundary steps cleanly', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const onComplete = vi.fn()

    try {
      await act(async () => {
        root.render(
          <OnboardingModal isOpen appSettings={DEFAULT_APP_SETTINGS} onComplete={onComplete} />
        )
      })
      expect(container.textContent).toContain('Welcome to Trinqle')
      await act(async () => {
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Next')
        )?.click()
      })
      await waitFor(() => container.textContent?.includes('Theme & Companion'))
      await act(async () => {
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Next')
        )?.click()
      })
      await waitFor(() => container.textContent?.includes('Day boundary'))
    } finally {
      await act(async () => root.unmount())
    }
  })
})
