import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { TrinqleDB } from '../data/db'
import { ChapterRepository } from '../data/repositories/ChapterRepository'
import { DayRepository } from '../data/repositories/DayRepository'
import { FormRepository } from '../data/repositories/FormRepository'
import { BookPickRepository, QotdRepository } from '../data/repositories/V2Repositories'
import { assembleBookFromLive } from '../core/book'
import { buildChapterDailyEntries } from '../core/bookChapterData'
import { generateStorybookHtml } from '../core/bookHtmlExport'
import {
  CHAPTER_ZIP_FORMAT_VERSION,
  exportChapterZip,
  importChapterZip,
  inspectChapterZip,
} from '../core/export'
import { createZipArchive, readZipArchiveAsync } from '../core/zip'
import { getTheme } from '../themes/registry'
import { BookPageContent } from '../ui/book/BookPageContent'
import { createCeremonySandboxSession } from '../tools/devSandbox'
import { db as defaultDb } from '../data/db'
import type { Chapter, Day } from '../data/types'

async function makeTempDb(name: string): Promise<TrinqleDB> {
  const db = new TrinqleDB(`f18_${name}_${Date.now()}_${Math.random().toString(36).slice(2)}`)
  await db.open()
  return db
}

describe('Feature 18: Storybook Exports (HTML, PDF/Print, Chapter ZIP v3)', () => {
  it('builds chronological Daily Forms entries with Highlights, Day Lines, Reading answers, and QOTD', () => {
    const chapter: Chapter = {
      id: 'ch1',
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-25',
      endDate: '2026-10-25',
      status: 'closed',
      themeId: 'cutesy-light',
      characterId: 'white-cat',
      title: 'Autumn Pages',
      createdAt: 1,
      updatedAt: 1,
    }
    const entries = buildChapterDailyEntries({
      chapter,
      days: [
        {
          date: '2026-10-02',
          chapterId: 'ch1',
          dayRating: 5,
          title: 'Second day',
          highlights: 'Evening walk under clear sky.',
          backfilled: false,
          filledAt: 1,
          updatedAt: 1,
          tz: 'UTC',
        },
        {
          date: '2026-10-01',
          chapterId: 'ch1',
          dayRating: 4,
          title: 'First day',
          highlights: 'Started my calm streak.',
          backfilled: false,
          filledAt: 1,
          updatedAt: 1,
          tz: 'UTC',
        },
      ],
      answers: [
        {
          id: 'a1',
          date: '2026-10-01',
          questionId: 'q1',
          partId: 'p1',
          instance: 1,
          value: { start: '07:00', end: '07:45', crossesMidnight: false },
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'a2',
          date: '2026-10-01',
          questionId: 'q1',
          partId: 'p2',
          instance: 1,
          value: true,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      sections: [
        {
          id: 's1',
          name: 'Morning',
          icon: 'sun',
          order: 0,
          validFrom: '2026-10-01',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      questions: [
        {
          id: 'q1',
          sectionId: 's1',
          label: 'Morning walk',
          repeats: false,
          order: 0,
          validFrom: '2026-10-01',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      parts: [
        {
          id: 'p1',
          questionId: 'q1',
          label: 'Walk window',
          kind: 'timerange',
          level: 'core',
          config: {},
          order: 0,
          validFrom: '2026-10-01',
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'p2',
          questionId: 'q1',
          label: 'Sunlight',
          kind: 'yesno',
          level: 'core',
          config: {},
          order: 1,
          validFrom: '2026-10-01',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      items: [],
      qotdEntries: [
        {
          id: 'qotd-1',
          date: '2026-10-01',
          promptText: 'What anchored today?',
          theme: 'gratitude',
          rerollCount: 0,
          answer: 'Hot tea on the porch.',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      timeFormat: '24h',
      dateFormat: 'dmy',
    })

    expect(entries.map((e) => e.date)).toEqual(['2026-10-01', '2026-10-02'])
    expect(entries[0].dayLines).toHaveLength(1)
    expect(entries[0].dayLines[0].label).toBe('Walk window')
    expect(entries[0].sections[0].questions[0].sessions[0].parts).toHaveLength(2)
    expect(entries[0].qotd?.answer).toBe('Hot tea on the porch.')
    expect(entries[1].qotd).toBeUndefined()
  })

  it('packs 2 charts per page & 16 compact tiles per day strip page, and renders standalone offline HTML with Daily Forms looping carousel', async () => {
    const days: Day[] = Array.from({ length: 18 }, (_, i) => ({
      date: `2026-10-${String(i + 1).padStart(2, '0')}`,
      chapterId: 'ch1',
      dayRating: ((i % 5) + 1) as Day['dayRating'],
      title: `Day ${i + 1}`,
      highlights: i === 0 ? 'Safe script check </script> hello' : `Highlight ${i + 1}`,
      backfilled: false,
      filledAt: 1,
      updatedAt: 1,
      tz: 'UTC',
    }))

    const assembled = assembleBookFromLive({
      chapter: {
        id: 'ch1',
        startDate: '2026-10-01',
        plannedEndDate: '2026-10-25',
        status: 'open',
        themeId: 'royal',
        bookThemeId: 'royal',
        characterId: 'white-cat',
        title: 'Royal Journey',
        bookPageList: ['cover', 'overview', 'day_strip', 'charts', 'highlights', 'back_cover'],
        createdAt: 1,
        updatedAt: 1,
      },
      days,
      answers: [],
      sections: [],
      questions: [],
      parts: [],
      libraries: [],
      items: [],
      qotdEntries: [],
      insights: [],
      picks: [
        { id: 'c1', chapterId: 'ch1', type: 'chart', ref: { chartType: 'scale_number', partId: 'p1' }, order: 0, createdAt: 1, updatedAt: 1 },
        { id: 'c2', chapterId: 'ch1', type: 'chart', ref: { chartType: 'yesno', partId: 'p2' }, order: 1, createdAt: 2, updatedAt: 2 },
        { id: 'h1', chapterId: 'ch1', type: 'highlight', ref: '2026-10-01', order: 2, createdAt: 1, updatedAt: 1 },
      ],
      photos: [],
      dayIdentifiers: { sticker: true, word: true, colour: true },
    })

    // 18 days -> 2 day_strip pages (16 + 2), 2 charts -> 1 charts page
    expect(assembled.pages.filter((p) => p.section === 'day_strip')).toHaveLength(2)
    expect(assembled.pages.filter((p) => p.section === 'charts')).toHaveLength(1)

    const stripMarkup = renderToStaticMarkup(
      createElement(BookPageContent, {
        page: assembled.pages.find((p) => p.section === 'day_strip')!,
        theme: assembled.theme,
      })
    )
    expect(stripMarkup).toContain('grid-cols-4')

    const dailyEntries = buildChapterDailyEntries({
      chapter: {
        id: 'ch1',
        startDate: '2026-10-01',
        plannedEndDate: '2026-10-25',
        status: 'open',
        themeId: 'royal',
        characterId: 'white-cat',
        createdAt: 1,
        updatedAt: 1,
      },
      days: days.slice(0, 2),
      answers: [],
      sections: [],
      questions: [],
      parts: [],
      items: [],
      qotdEntries: [
        {
          id: 'q1',
          date: '2026-10-01',
          promptText: 'End of day question',
          theme: 'gratitude',
          rerollCount: 0,
          answer: 'Quiet evening wind-down.',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      timeFormat: '12h',
      dateFormat: 'dmy',
    })

    const fakePhotoDataUrl =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+ip1sAAAAASUVORK5CYII='
    const html = await generateStorybookHtml({
      chapter: {
        id: 'ch1',
        startDate: '2026-10-01',
        plannedEndDate: '2026-10-25',
        status: 'open',
        themeId: 'royal',
        characterId: 'white-cat',
        title: 'Royal Journey',
        createdAt: 1,
        updatedAt: 1,
      },
      frozen: undefined,
      photos: [
        {
          id: 'ph1',
          chapterId: 'ch1',
          blob: new Blob([]),
          order: 0,
          isCover: true,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      assembled: {
        ...assembled,
        pages: assembled.pages.map((p) =>
          p.section === 'cover'
            ? { ...p, data: { ...(p.data as Record<string, unknown>), coverPhotoId: 'ph1' } }
            : p
        ),
      },
      photoDataUrls: { ph1: fakePhotoDataUrl },
      characterSvgText: '<svg viewBox="0 0 10 10"><circle cx="5" cy="5" r="4" /></svg>',
      dailyEntries,
    })

    expect(html.startsWith('<!doctype html>')).toBe(true)
    expect(html).not.toMatch(/<script[^>]+src=/i)
    expect(html).not.toMatch(/<link[^>]+href=["']https?:/i)
    expect(html).not.toContain('fonts.googleapis.com')
    expect(html).toContain(fakePhotoDataUrl)
    expect(html).toContain('mascot-stage')
    expect(html).toContain('data-mode-btn="daily"')
    expect(html).toContain('Daily Forms (2)')
    expect(html).toContain('Quiet evening wind-down.')
    expect(html).not.toContain('Safe script check </script>')
    expect(html).toContain('Safe script check \\u003c/script')
    expect(html).toContain(getTheme('royal').tokens.color.bg)
  })

  it('exports Chapter ZIP v3 cleanly, restores chapter as closed, and stays compatible with v2 ZIPs', async () => {
    const db = await makeTempDb('zip')
    const chRepo = new ChapterRepository(db)
    const dayRepo = new DayRepository(db)
    const formRepo = new FormRepository(db)
    const pickRepo = new BookPickRepository(db)
    const qotdRepo = new QotdRepository(db)

    await formRepo.createSection({ name: 'Evening', icon: 'moon' })
    const created = await chRepo.createChapter({
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-25',
      themeId: 'cutesy-light',
      characterId: 'white-cat',
      title: 'Archive Pack',
      openingQuote: { text: 'Start gentle.', name: 'Navya', date: '2026-10-01' },
    })
    const ch = await chRepo.updateChapter({ ...created, bookThemeId: 'royal' })

    await dayRepo.saveDay(
      {
        date: '2026-10-01',
        chapterId: ch.id,
        dayRating: 5,
        title: 'Opening Night',
        highlights: 'Memorable evening.',
        backfilled: false,
        filledAt: 1,
        updatedAt: 1,
        tz: 'UTC',
      },
      []
    )
    await qotdRepo.saveEntry({
      id: 'qotd-zip-1',
      date: '2026-10-01',
      promptText: 'Favorite sound today?',
      theme: 'memories',
      answer: 'Rain on metal.',
      rerollCount: 0,
      createdAt: 1,
      updatedAt: 1,
    })
    await pickRepo.addPick({ chapterId: ch.id, type: 'highlight', ref: '2026-10-01' })

    const pngBytes = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
      0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    ])
    await chRepo.addChapterPhoto({
      chapterId: ch.id,
      blob: new Blob([pngBytes], { type: 'image/png' }),
      caption: 'Porch lantern',
      order: 0,
      isCover: false,
    })

    await chRepo.closeChapterWithCeremony({
      chapterId: ch.id,
      title: 'Archive Pack',
      endDate: '2026-10-25',
      closingQuote: { text: 'Kept my pace.', name: 'Navya', date: '2026-10-25' },
      createNextChapter: false,
    })

    const { blob } = await exportChapterZip(ch.id, db)
    const zipBytes = new Uint8Array(await blob.arrayBuffer())
    const preview = await inspectChapterZip(zipBytes)
    expect(preview.manifest.formatVersion).toBe(CHAPTER_ZIP_FORMAT_VERSION)
    expect(CHAPTER_ZIP_FORMAT_VERSION).toBe(3)
    expect(preview.qotdCount).toBe(1)
    expect(preview.bookPicksCount).toBe(1)
    expect(preview.photosCount).toBe(1)

    const rawEntries = await readZipArchiveAsync(zipBytes)
    const v2Bytes = createZipArchive(
      rawEntries.map((entry) =>
        entry.name === 'manifest.json'
          ? {
              name: entry.name,
              content: JSON.stringify({ ...JSON.parse(entry.text()), formatVersion: 2 }),
            }
          : { name: entry.name, content: entry.content }
      )
    )
    const v2Preview = await inspectChapterZip(v2Bytes)
    expect(v2Preview.manifest.formatVersion).toBe(2)

    const openChapterInZipBytes = createZipArchive(
      rawEntries.map((entry) =>
        entry.name === 'chapter.json'
          ? {
              name: entry.name,
              content: JSON.stringify({ ...JSON.parse(entry.text()), status: 'open' }),
            }
          : { name: entry.name, content: entry.content }
      )
    )
    const targetDb = await makeTempDb('zip_import')
    const imported = await importChapterZip(openChapterInZipBytes, targetDb)
    expect(imported.chapter.status).toBe('closed')
    expect(imported.chapter.bookThemeId).toBe('royal')

    const storedCh = await new ChapterRepository(targetDb).getChapterById(ch.id)
    expect(storedCh?.status).toBe('closed')
    const storedPhotos = await new ChapterRepository(targetDb).getChapterPhotos(ch.id)
    expect(storedPhotos).toHaveLength(1)
    expect(storedPhotos[0].caption).toBe('Porch lantern')
    const storedQotd = await new QotdRepository(targetDb).getAll()
    expect(storedQotd[0].answer).toBe('Rain on metal.')
  })

  it('builds TOC links on overview, section statNote badges, Target completion page, single-line question-labeled Day Lines, and centered leaf-flip + parallax HTML', async () => {
    const chapter: Chapter = {
      id: 'ch-toc',
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-10',
      status: 'open',
      themeId: 'cutesy-light',
      bookThemeId: 'royal',
      characterId: 'white-cat',
      title: 'TOC & Targets',
      bookPageList: ['cover', 'overview', 'qotd', 'targets', 'day_lines', 'back_cover'],
      createdAt: 1,
      updatedAt: 1,
    }
    const days: Day[] = [
      {
        date: '2026-10-01',
        chapterId: 'ch-toc',
        dayRating: 5,
        title: 'Day One',
        backfilled: false,
        filledAt: 1,
        updatedAt: 1,
        tz: 'UTC',
      },
      {
        date: '2026-10-02',
        chapterId: 'ch-toc',
        dayRating: 4,
        title: 'Day Two',
        backfilled: false,
        filledAt: 1,
        updatedAt: 1,
        tz: 'UTC',
      },
    ]
    const assembled = assembleBookFromLive({
      chapter,
      days,
      answers: [
        {
          id: 'ans-yn-1',
          date: '2026-10-01',
          questionId: 'q-habit',
          partId: 'p-habit',
          instance: 1,
          value: true,
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'ans-tr-1',
          date: '2026-10-01',
          questionId: 'q-walk',
          partId: 'p-tr',
          instance: 1,
          value: { start: '07:00', end: '08:00', crossesMidnight: false },
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      sections: [
        {
          id: 's1',
          name: 'Daily',
          icon: 'sun',
          order: 0,
          validFrom: '2026-10-01',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      questions: [
        {
          id: 'q-habit',
          sectionId: 's1',
          label: 'Reading Habit',
          repeats: false,
          order: 0,
          validFrom: '2026-10-01',
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'q-walk',
          sectionId: 's1',
          label: 'Morning Walk',
          repeats: false,
          order: 1,
          validFrom: '2026-10-01',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      parts: [
        {
          id: 'p-habit',
          questionId: 'q-habit',
          label: 'Done',
          kind: 'yesno',
          level: 'core',
          config: { tracking: { direction: 'at_least', targetValue: 1, period: 'daily' } },
          order: 0,
          validFrom: '2026-10-01',
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'p-tr',
          questionId: 'q-walk',
          label: 'Time slot',
          kind: 'timerange',
          level: 'core',
          config: {},
          order: 0,
          validFrom: '2026-10-01',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      libraries: [],
      items: [],
      qotdEntries: [
        {
          id: 'q1',
          date: '2026-10-01',
          promptText: 'What brought peace?',
          theme: 'gratitude',
          answer: 'Tea on the porch.',
          rerollCount: 0,
          createdAt: 1,
          updatedAt: 1,
        },
        {
          id: 'q2',
          date: '2026-10-02',
          promptText: 'What did you notice?',
          theme: 'curiosity',
          answer: 'Gold autumn leaves.',
          rerollCount: 0,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      insights: [],
      picks: [
        {
          id: 'pk1',
          chapterId: 'ch-toc',
          type: 'qotd',
          ref: 'q1',
          order: 0,
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      photos: [],
      dayIdentifiers: { sticker: true, word: true, colour: true },
    })

    const overview = assembled.pages.find((p) => p.section === 'overview')
    expect(overview).toBeDefined()
    const overviewData = overview?.data as { tocEntries?: Array<{ section: string; label: string; pageIndex: number }> }
    expect(overviewData.tocEntries?.map((t) => t.section)).toEqual(['qotd', 'targets', 'day_lines'])

    const qotdPage = assembled.pages.find((p) => p.section === 'qotd')
    expect((qotdPage?.data as { statNote?: string }).statNote).toContain('2 QOTDs answered across 2 themes')

    const targetsPage = assembled.pages.find((p) => p.section === 'targets')
    expect(targetsPage).toBeDefined()
    expect((targetsPage?.data as { statNote?: string }).statNote).toContain('1 tracked target')

    const dayLinesPage = assembled.pages.find((p) => p.section === 'day_lines')
    const sessions = (dayLinesPage?.data as { dayLines: Array<{ sessions: Array<{ questionLabel?: string }> }> }).dayLines[0].sessions
    expect(sessions[0].questionLabel).toBe('Morning Walk')

    const overviewMarkup = renderToStaticMarkup(
      createElement(BookPageContent, { page: overview!, theme: getTheme('royal') })
    )
    expect(overviewMarkup).toContain('Contents')
    expect(overviewMarkup).toContain('Target Completion')

    const dailyEntries = buildChapterDailyEntries({
      chapter,
      days,
      answers: [
        {
          id: 'ans-tr-1',
          date: '2026-10-01',
          questionId: 'q-walk',
          partId: 'p-tr',
          instance: 1,
          value: { start: '07:00', end: '08:00', crossesMidnight: false },
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      sections: [
        {
          id: 's1',
          name: 'Daily',
          icon: 'sun',
          order: 0,
          validFrom: '2026-10-01',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      questions: [
        {
          id: 'q-walk',
          sectionId: 's1',
          label: 'Morning Walk',
          repeats: false,
          order: 1,
          validFrom: '2026-10-01',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      parts: [
        {
          id: 'p-tr',
          questionId: 'q-walk',
          label: 'Time slot',
          kind: 'timerange',
          level: 'core',
          config: {},
          order: 0,
          validFrom: '2026-10-01',
          createdAt: 1,
          updatedAt: 1,
        },
      ],
      items: [],
      qotdEntries: [],
      timeFormat: '24h',
      dateFormat: 'dmy',
    })
    expect(dailyEntries[0].dayLines[0].questionLabel).toBe('Morning Walk')

    const html = await generateStorybookHtml({
      chapter,
      photos: [],
      assembled,
      photoDataUrls: {},
      dailyEntries,
    })
    expect(html).toContain('data-toc-page=')
    expect(html).toContain('id="turnLeaf"')
    expect(html).toContain('id="bgFX"')
    expect(html).toContain('pointermove')
    expect(html).not.toContain('.book-frame.flip-next')
    expect(html).toContain('Morning Walk')
    expect(html).toContain('Reading Habit')
  })

  it('renders Best & Worst dates, Print top/bottom highlight blocks, Web highlight cards, and HTML click markup', async () => {
    const bwPage = {
      id: 'best-worst-left',
      section: 'best_worst' as const,
      title: 'Best & worst days',
      pageNumber: 3,
      data: {
        side: 'left' as const,
        bestWorstPicks: { best: ['2026-10-02'], worst: ['2026-10-04'] },
        days: [
          {
            date: '2026-10-02',
            title: 'Golden Run',
            highlights: 'Strong focus and sunshine.',
            dayRating: 5 as const,
          },
          {
            date: '2026-10-04',
            title: 'Heavy Fog',
            highlights: 'Exhausted all afternoon.',
            dayRating: 1 as const,
          },
        ],
      },
    }

    const theme = getTheme('cutesy-light')
    const printMarkup = renderToStaticMarkup(
      createElement(BookPageContent, {
        page: bwPage,
        theme,
        interactive: false,
        isPrintMode: true,
      })
    )
    expect(printMarkup).toContain('data-print-bw="good"')
    expect(printMarkup).toContain('data-print-bw="bad"')
    expect(printMarkup).toContain('Strong focus and sunshine.')
    expect(printMarkup).toContain('Exhausted all afternoon.')
    expect(printMarkup.indexOf('data-print-bw="good"')).toBeLessThan(
      printMarkup.indexOf('Golden Run')
    )
    expect(printMarkup.indexOf('Heavy Fog')).toBeLessThan(
      printMarkup.indexOf('data-print-bw="bad"')
    )

    const webMarkup = renderToStaticMarkup(
      createElement(BookPageContent, {
        page: bwPage,
        theme,
        interactive: true,
        isPrintMode: false,
      })
    )
    expect(webMarkup).toContain('Golden Run')
    expect(webMarkup).toContain('Tap highlight')
    expect(webMarkup).not.toContain('data-print-bw="good"')

    const html = await generateStorybookHtml({
      chapter: {
        id: 'ch-bw',
        startDate: '2026-10-01',
        plannedEndDate: '2026-10-25',
        status: 'open',
        themeId: 'cutesy-light',
        characterId: 'white-cat',
        title: 'Curve Test',
        createdAt: 1,
        updatedAt: 1,
      },
      photos: [],
      assembled: {
        chapterId: 'ch-bw',
        title: 'Curve Test',
        startDate: '2026-10-01',
        endDate: '2026-10-25',
        theme,
        characterId: 'white-cat',
        innerPageCount: 1,
        pages: [bwPage],
      },
      photoDataUrls: {},
      dailyEntries: [],
    })
    expect(html).toContain('data-bw-card')
    expect(html).toContain('Strong focus and sunshine.')
    expect(html).toContain('Exhausted all afternoon.')
    expect(html).toContain('Tap for highlight')
  })

  it(
    'creates and destroys isolated closing-ceremony sandbox sessions without writing defaultDb',
    async () => {
      const beforeCount = await defaultDb.chapters.count()
      const session = await createCeremonySandboxSession()
      try {
        expect(session.chapter.status).toBe('open')
        expect(session.todayLogicalDate > session.chapter.plannedEndDate).toBe(true)
        expect(await session.db.chapters.count()).toBeGreaterThanOrEqual(3)
        expect(await defaultDb.chapters.count()).toBe(beforeCount)
      } finally {
        await session.destroy()
      }
      expect(await defaultDb.chapters.count()).toBe(beforeCount)
    },
    20_000
  )
})
