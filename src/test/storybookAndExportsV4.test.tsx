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
  EntryRepository,
  LibraryRepository,
  SavedChartRepository,
  SpanRepository,
  StudioRepository,
} from '../data/repositories'
import { assembleBookFromFrozen } from '../core/book'
import { assembleV4BookFromFrozen, type V4ReadingDayGroup } from '../core/bookV4'
import { loadChapterExportPayload } from '../core/bookChapterData'
import { exportChapterHtml } from '../core/bookHtmlExport'
import { exportChapterZipV3 } from '../core/chapterZipV3'
import { isChapterFrozenV4 } from '../core/freezeV4'
import {
  buildSyntheticLegacyChapterZip,
  importLegacyChapterZip,
} from '../core/legacyChapterImport'
import { BookViewer } from '../ui/book/BookViewer'
import { BasicCalendarCard } from '../ui/home/BasicCalendarCard'
import { DEFAULT_APP_SETTINGS } from '../core/settings'

async function flushUi(): Promise<void> {
  for (let i = 0; i < 6; i++) {
    await act(async () => {
      await new Promise((r) => setTimeout(r, 25))
    })
  }
}

describe('B8 Storybook v4, Exports, Chapter ZIP v3 Round-Trip, Legacy v2 & Calendar Layers', () => {
  beforeEach(async () => {
    if (typeof URL.createObjectURL !== 'function') {
      URL.createObjectURL = () => 'blob:mock'
    }
    if (typeof URL.revokeObjectURL !== 'function') {
      URL.revokeObjectURL = () => {}
    }
    await db.delete()
    await db.open()
  })

  it('assembles schema 4 storybook, exports self-contained HTML/PDF payload, round-trips Chapter ZIP v3, and preserves v2 legacy chapters', async () => {
    const chRepo = new ChapterRepository()
    const studioRepo = new StudioRepository()
    const libRepo = new LibraryRepository()
    const entryRepo = new EntryRepository()
    const ansRepo = new AnswerRepository()
    const dayRepo = new DayRepository()
    const spanRepo = new SpanRepository()
    const chartRepo = new SavedChartRepository()

    const ch = await chRepo.createChapter({
      startDate: '2026-11-01',
      plannedEndDate: '2026-11-03',
      title: 'Autumn Pages',
    })
    await db.refreshChapterGuardCache()

    const jar = await studioRepo.createJar({
      title: 'Reflections',
      color: 'teal',
      layout: 'tiles',
      validFrom: '2026-11-01',
    })
    const parentTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Evening Walk',
      repeats: true,
      label: { mode: 'text' },
      rating: { mode: 'scale', display: 'stars' },
      validFrom: '2026-11-01',
    })
    const childTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Sky Note',
      repeats: true,
      label: { mode: 'none' },
      rating: { mode: 'none' },
      validFrom: '2026-11-01',
    })
    await studioRepo.updateTrinket(parentTr.id, { children: [childTr.id] })

    const moodQ = await studioRepo.createQubit({
      trinketId: parentTr.id,
      title: 'Energy',
      kind: 'scale',
      level: 'extra',
      config: { display: 'stars' },
      validFrom: '2026-11-01',
    })
    const timeQ = await studioRepo.createQubit({
      trinketId: parentTr.id,
      title: 'Walk time',
      kind: 'time',
      level: 'extra',
      config: { anchor: 'endsOnDay' },
      validFrom: '2026-11-01',
    })
    const textQ = await studioRepo.createQubit({
      trinketId: childTr.id,
      title: 'Detail',
      kind: 'text',
      level: 'extra',
      config: { multiline: true, tags: true },
      validFrom: '2026-11-01',
    })

    const tagLib = await libRepo.createLibrary({
      name: 'Nature',
      color: 'amber',
      underline: 'wavy',
    })
    const sunsetItem = await libRepo.createItem(tagLib.id, 'Sunset')

    const parentEntry = await entryRepo.createEntry({
      date: '2026-11-01',
      trinketId: parentTr.id,
      label: { text: 'Golden harbor walk' },
      rating: 10,
      starred: true,
    })
    await ansRepo.setAnswer(parentEntry.id, moodQ.id, 9)
    await ansRepo.setAnswer(parentEntry.id, timeQ.id, {
      start: '2026-11-01T17:00',
      end: '2026-11-01T18:00',
    })

    const childEntry = await entryRepo.createEntry({
      date: '2026-11-01',
      trinketId: childTr.id,
      parentEntryId: parentEntry.id,
    })
    const noteAns = await ansRepo.setAnswer(childEntry.id, textQ.id, 'Bright amber sunset over water.')
    await spanRepo.createSpan({
      sourceType: 'answer',
      sourceId: noteAns!.id,
      date: '2026-11-01',
      start: 13,
      end: 19,
      quote: 'sunset',
      itemId: sunsetItem.id,
    })

    await dayRepo.saveDay({
      date: '2026-11-01',
      title: 'Harbor Light',
      dayRating: 5,
      savedAt: Date.now(),
      updatedAt: Date.now(),
      tz: 'UTC',
    })

    await chRepo.addChapterPhoto({
      chapterId: ch.id,
      blob: new Blob([new Uint8Array([9, 8, 7, 6])], { type: 'image/jpeg' }),
      caption: 'Pier lantern',
      isCover: false,
    })
    await chartRepo.saveChart({
      kind: 'premade',
      title: 'Energy Trend',
      starred: true,
      spec: { metricKey: `qubit:${moodQ.id}` },
    })

    // Close & freeze into schema 4
    const { frozen } = await chRepo.closeChapterV4({
      chapterId: ch.id,
      endDate: '2026-11-03',
      todayLogicalDate: '2026-11-03',
      closingQuote: { text: 'Clear evenings.', name: 'Naves', date: '2026-11-03' },
    })
    const photos = await chRepo.getChapterPhotos(ch.id)
    const originalBook = assembleV4BookFromFrozen(frozen, photos)

    expect(originalBook.pages.some((p) => p.section === 'v4_overview')).toBe(true)
    expect(originalBook.pages.some((p) => p.section === 'v4_moments')).toBe(true)
    expect(originalBook.pages.some((p) => p.section === 'v4_days_highlights')).toBe(true)
    expect(originalBook.pages.some((p) => p.section === 'v4_day_lines')).toBe(true)
    expect(originalBook.pages.some((p) => p.section === 'v4_charts')).toBe(true)
    expect(originalBook.pages.some((p) => p.section === 'v4_photos')).toBe(true)

    const readingPage = originalBook.pages.find((p) => p.section === 'v4_reading_view')
    expect(readingPage).toBeDefined()
    const readingGroups = (readingPage!.data as { dayGroups: V4ReadingDayGroup[] }).dayGroups
    const nestedNode = readingGroups[0]?.jarGroups[0]?.entries.find((e) => e.depth === 1)
    expect(nestedNode?.trinketTitle).toBe('Sky Note')
    expect(nestedNode?.answers[0]?.spans[0]?.underline).toBe('wavy')

    // Render BookViewer on schema 4 snapshot cleanly
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(<BookViewer chapterId={ch.id} frozen={frozen as never} frozenPhotos={photos as never} onClose={() => {}} />)
      })
      await flushUi()
      expect(container.textContent).toContain('Autumn Pages')
    } finally {
      act(() => root.unmount())
      container.remove()
    }

    // Export Print payload & Offline standalone HTML
    const exportPayload = await loadChapterExportPayload(ch.id)
    expect(exportPayload.dailyEntries).toHaveLength(1)
    const htmlRes = await exportChapterHtml(ch.id)
    expect(htmlRes.html).toContain('Autumn Pages')
    expect(htmlRes.html).toContain('text-decoration:underline wavy')
    expect(htmlRes.html).toContain('Golden harbor walk')
    expect(htmlRes.html).toContain('data:image/')
    expect(htmlRes.html).not.toContain('https://fonts.googleapis')

    // Export Chapter ZIP v3, wipe DB completely, import, and assert identical book!
    const zipV3 = await exportChapterZipV3(ch.id)
    expect(zipV3.bytes.byteLength).toBeGreaterThan(200)
    await db.deleteAllData()
    await db.refreshChapterGuardCache()

    const importRes = await importLegacyChapterZip(zipV3.bytes, 'skip')
    expect(importRes.importedChapters).toBe(1)

    const restoredChapter = await db.chapters.get(ch.id)
    const restoredFrozen = await db.chapterFrozen.get(ch.id)
    const restoredPhotos = await chRepo.getChapterPhotos(ch.id)
    expect(restoredChapter?.status).toBe('closed')
    expect(restoredChapter?.legacy).toBe(false)
    expect(isChapterFrozenV4(restoredFrozen)).toBe(true)

    if (isChapterFrozenV4(restoredFrozen)) {
      const roundTrippedBook = assembleV4BookFromFrozen(restoredFrozen, restoredPhotos)
      expect(roundTrippedBook.title).toBe(originalBook.title)
      expect(roundTrippedBook.innerPageCount).toBe(originalBook.innerPageCount)
      expect(roundTrippedBook.pages.map((p) => p.section)).toEqual(
        originalBook.pages.map((p) => p.section)
      )
    }

    // Also verify v2 Chapter ZIP (schemaVersion 3) STILL imports & renders cleanly alongside v3!
    const v2Zip = buildSyntheticLegacyChapterZip({
      chapter: {
        id: 'v2-legacy-ch',
        title: 'Old Diary',
        startDate: '2025-05-01',
        plannedEndDate: '2025-05-25',
      },
      frozen: {
        chapterId: 'v2-legacy-ch',
        schemaVersion: 3,
        rendererVersion: 1,
        title: 'Old Diary',
        startDate: '2025-05-01',
        endDate: '2025-05-25',
        themeId: 'royal',
        characterId: 'white-cat',
        overviewStats: { daysFilled: 2, totalDays: 25, completionRate: 8 },
        daysPerRating: { 1: 0, 2: 0, 3: 1, 4: 1, 5: 0 },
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
      },
    })
    const v2Import = await importLegacyChapterZip(v2Zip, 'skip')
    expect(v2Import.importedChapters).toBe(1)
    const v2Ch = await db.chapters.get('v2-legacy-ch')
    const v2Frozen = await db.chapterFrozen.get('v2-legacy-ch')
    expect(v2Ch?.legacy).toBe(true)
    expect(v2Frozen?.schemaVersion).toBe(3)
    const v2Book = assembleBookFromFrozen(v2Frozen as never, [])
    expect(v2Book.title).toBe('Old Diary')
  }, 25000)

  it('BasicCalendarCard supports Completion, Rating, and Cycle layers plus Day preview strip opening Day page', async () => {
    const openedDayPages: string[] = []
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <BasicCalendarCard
            todayLogicalDate="2026-11-10"
            days={[
              {
                date: '2026-11-05',
                title: 'Rainy Walk',
                highlight: 'Coffee by the window.',
                dayRating: 5,
                savedAt: Date.now(),
                updatedAt: Date.now(),
                tz: 'UTC',
              },
              {
                date: '2026-11-06',
                updatedAt: Date.now(),
                tz: 'UTC',
                // Unsaved day with entries!
              },
            ]}
            entries={[
              {
                id: 'e1',
                date: '2026-11-05',
                trinketId: 't1',
                instance: 1,
                createdAt: 1,
                updatedAt: 1,
              },
              {
                id: 'e2',
                date: '2026-11-06',
                trinketId: 't1',
                instance: 1,
                createdAt: 1,
                updatedAt: 1,
              },
            ]}
            cycles={[
              {
                id: 'c1',
                startDate: '2026-11-04',
                endDate: '2026-11-06',
                createdAt: 1,
                updatedAt: 1,
              },
            ]}
            weekStart={DEFAULT_APP_SETTINGS.weekStart}
            dateFormat={DEFAULT_APP_SETTINGS.dateFormat}
            heatmapMarker={DEFAULT_APP_SETTINGS.heatmapMarker}
            stickersById={new Map()}
            onSelectDate={() => {}}
            onOpenDayPage={(d) => openedDayPages.push(d)}
          />
        )
      })

      // Switch between Completion, Rating, Cycle layers
      const ratingBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'rating'
      )!
      const cycleBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'cycle'
      )!
      await act(async () => {
        ratingBtn.click()
      })
      expect(ratingBtn.getAttribute('aria-pressed')).toBe('true')
      await act(async () => {
        cycleBtn.click()
      })
      expect(cycleBtn.getAttribute('aria-pressed')).toBe('true')

      // Tap Nov 5 -> Day preview strip shows highlight sentence & Day page button
      const nov5Btn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '5'
      )!
      await act(async () => {
        nov5Btn.click()
      })
      expect(container.textContent).toContain('Rainy Walk')
      expect(container.textContent).toContain('Coffee by the window.')

      const dayPageBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.trim() === 'Day page'
      )!
      await act(async () => {
        dayPageBtn.click()
      })
      expect(openedDayPages).toEqual(['2026-11-05'])
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })
})
