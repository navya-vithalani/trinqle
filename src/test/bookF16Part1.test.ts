// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { beforeEach, describe, it, expect } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { db } from '../data/db'
import { getAllThemes, getTheme } from '../themes/registry'
import { BookPageContent } from '../ui/book/BookPageContent'
import {
  BOOK_PAGE_ORDER,
  BOOK_PICK_MAX,
  addAnswerToReflections,
  assembleBookFromFrozen,
  assembleBookFromLive,
  computeAutofillBookPicks,
  isBookPickSelected,
  paginateLongTextBlocks,
  toggleBookPick,
} from '../core/book'
import { readChapterFrozen } from '../core/freeze'
import type {
  Answer,
  BookPick,
  Chapter,
  ChapterPhoto,
  Day,
  Insight,
  Item,
  Part,
  QotdEntry,
  Question,
  SavedChart,
  Section,
} from '../data/types'

describe('Feature 16 (Part 1): Storybook Core API, Skins, Picks & Long-Text Pagination Spike', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it('verifies every theme in registry has a complete BookSkin', () => {
    const themes = getAllThemes()
    expect(themes.length).toBe(8)
    for (const theme of themes) {
      expect(theme.book).toBeDefined()
      expect(theme.book?.coverGradients).toHaveLength(2)
      expect(theme.book?.coverInk).toBeTruthy()
      expect(theme.book?.spineColor).toBeTruthy()
      expect(theme.book?.coverPatternCss).toBeTruthy()
      expect(theme.book?.coverPatternSize).toBeTruthy()
      expect(theme.book?.shapes.length).toBeGreaterThan(0)
      expect(['dots', 'grid', 'stars', 'stripes', 'plain']).toContain(theme.book?.pattern)
      expect(theme.book?.pageBg).toBeTruthy()
      expect(theme.book?.pagePatternCss).toBeTruthy()
      expect(theme.book?.pagePatternSize).toBeTruthy()
      expect(theme.book?.borderStyle).toBeTruthy()
      expect(theme.book?.accentBorder).toBeTruthy()
      expect(theme.book?.fontTitle).toBeTruthy()
      expect(theme.book?.fontBody).toBeTruthy()
    }
  })

  it('toggles BookPicks cleanly by string ref and canonical SavedChartSpec and adds answers to reflections', async () => {
    const openChapter: Chapter = {
      id: 'ch_open',
      title: 'Autumn Chapter',
      startDate: '2026-11-01',
      plannedEndDate: '2026-11-30',
      status: 'open',
      themeId: 'cutesy-light',
      characterId: 'cat',
      createdAt: 0,
      updatedAt: 0,
    }
    await db.chapters.put(openChapter)

    // Toggle highlight pick
    const hl1 = await toggleBookPick({
      chapterId: 'ch_open',
      type: 'highlight',
      ref: '2026-11-05',
    })
    expect(hl1.added).toBe(true)
    expect(await isBookPickSelected({ chapterId: 'ch_open', type: 'highlight', ref: '2026-11-05' })).toBe(
      true
    )

    // Toggle chart pick with re-ordered object keys -> must still match canonically
    const chartAdd = await toggleBookPick({
      chapterId: 'ch_open',
      type: 'chart',
      ref: { chartType: 'scatter', outcomeKey: 'derived.dayRating', factorKey: 'p1', lag: 1, range: 'all' },
    })
    expect(chartAdd.added).toBe(true)
    expect(
      await isBookPickSelected({
        chapterId: 'ch_open',
        type: 'chart',
        ref: { range: 'all', lag: 1, factorKey: 'p1', outcomeKey: 'derived.dayRating', chartType: 'scatter' },
      })
    ).toBe(true)

    // Removing via second toggle deletes pick
    const chartRem = await toggleBookPick({
      chapterId: 'ch_open',
      type: 'chart',
      ref: { range: 'all', lag: 1, factorKey: 'p1', outcomeKey: 'derived.dayRating', chartType: 'scatter' },
    })
    expect(chartRem.added).toBe(false)

    // Add full text answer to chapter reflections without trimming
    const longAnswer = 'B'.repeat(4200)
    const r1 = await addAnswerToReflections({
      chapterId: 'ch_open',
      date: '2026-11-05',
      partId: 'p_text',
      questionLabel: 'Evening notes',
      answerText: longAnswer,
    })
    expect(r1.added).toBe(true)
    expect(r1.block?.text.length).toBe(4200)
    expect(r1.block?.source?.questionLabel).toBe('Evening notes')

    // Repeating same exact answer deduplicates instead of creating a duplicate block
    const r2 = await addAnswerToReflections({
      chapterId: 'ch_open',
      date: '2026-11-05',
      partId: 'p_text',
      questionLabel: 'Evening notes',
      answerText: longAnswer,
    })
    expect(r2.added).toBe(false)
    const refreshedCh = await db.chapters.get('ch_open')
    expect(refreshedCh?.reflections?.blocks.length).toBe(1)
  })

  it('paginates 5000+ char highlights across multiple numbered pages with zero trimming and skips empty sections', () => {
    const veryLongHighlight = Array.from({ length: 120 }, (_, i) => `Sentence ${i + 1} captures steady autumn rain and tea.`).join(' ')
    expect(veryLongHighlight.length).toBeGreaterThan(5000)

    const chunks = paginateLongTextBlocks({
      items: [{ id: 'hl1', heading: '2026-11-10', text: veryLongHighlight }],
      charsPerPage: 800,
    })
    expect(chunks.length).toBeGreaterThanOrEqual(6)
    const rejoined = chunks.flat().map((c) => c.text).join(' ')
    expect(rejoined.replace(/\s+/g, ' ').trim()).toBe(veryLongHighlight.replace(/\s+/g, ' ').trim())

    const startSnap = {
      sections: [{ id: 's1', name: 'Daily', icon: 'Sun', order: 0, createdAt: 0, updatedAt: 0 }] as Section[],
      questions: [{ id: 'q1', sectionId: 's1', label: 'Mood', repeats: false, order: 0, createdAt: 0, updatedAt: 0 }] as Question[],
      parts: [] as Part[],
      libraries: [],
    }
    const endQuestions: Question[] = [
      ...startSnap.questions,
      { id: 'q2', sectionId: 's1', label: 'Reading', repeats: false, order: 1, createdAt: 0, updatedAt: 0 },
    ]
    const ch: Chapter = {
      id: 'ch_book',
      title: 'Storybook One',
      summary: 'A quiet month.',
      startDate: '2026-11-01',
      plannedEndDate: '2026-11-30',
      status: 'open',
      themeId: 'newspaper',
      characterId: 'cat',
      formSnapshotStart: startSnap,
      createdAt: 0,
      updatedAt: 0,
    }
    const days: Day[] = [
      {
        date: '2026-11-10',
        chapterId: 'ch_book',
        title: 'Long Entry',
        highlights: veryLongHighlight,
        dayRating: 5,
        backfilled: false,
        filledAt: 0,
        updatedAt: 0,
        tz: 'UTC',
      },
    ]

    const book = assembleBookFromLive({
      chapter: ch,
      days,
      answers: [],
      sections: startSnap.sections,
      questions: endQuestions,
      parts: [],
      libraries: [],
      items: [],
      qotdEntries: [],
      insights: [],
      picks: [
        {
          id: 'pk1',
          chapterId: 'ch_book',
          type: 'highlight',
          ref: '2026-11-10',
          order: 0,
          createdAt: 0,
          updatedAt: 0,
        },
      ],
      photos: [],
      dayIdentifiers: { sticker: false, word: false, colour: false },
    })

    // Cover & back_cover have null pageNumber; inner pages start cleanly at 1..N
    expect(book.pages[0].section).toBe('cover')
    expect(book.pages[0].pageNumber).toBeNull()
    const last = book.pages[book.pages.length - 1]
    expect(last.section).toBe('back_cover')
    expect(last.pageNumber).toBeNull()

    const innerPages = book.pages.filter((p) => p.pageNumber !== null)
    expect(innerPages.map((p) => p.pageNumber)).toEqual(innerPages.map((_, i) => i + 1))

    // Unpicked empty sections (qotd, reflections, photos, charts, day_lines, insights) are skipped
    expect(book.pages.some((p) => p.section === 'qotd')).toBe(false)
    expect(book.pages.some((p) => p.section === 'photos')).toBe(false)
    expect(book.pages.some((p) => p.section === 'form_diff')).toBe(true) // q2 was added!
    expect(BOOK_PAGE_ORDER[0]).toBe('cover')
    expect(BOOK_PAGE_ORDER[BOOK_PAGE_ORDER.length - 1]).toBe('back_cover')

    // Also verifies assembleBookFromFrozen produces structured pages cleanly
    const frozenSample = readChapterFrozen({
      chapterId: 'ch_book',
      schemaVersion: 2,
      rendererVersion: 1,
      title: 'Frozen',
      startDate: '2026-11-01',
      endDate: '2026-11-30',
      themeId: 'royal',
      characterId: 'cat',
      overviewStats: { daysFilled: 1, totalDays: 30, completionRate: 3, metricStats: {} },
      daysPerRating: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 },
      highlights: [{ date: '2026-11-10', highlights: veryLongHighlight }],
      qotdEntries: [],
      reflections: [],
      insights: [],
      charts: [],
      dayStrip: [],
      dayLines: [],
      formSnapshotStart: startSnap,
      formSnapshotEnd: startSnap,
      formDiff: [],
      themeTokens: {},
    })
    expect(frozenSample).toBeDefined()
    const frozenBook = assembleBookFromFrozen(frozenSample!, [])
    expect(frozenBook.theme.id).toBe('royal')
    expect(frozenBook.innerPageCount).toBeGreaterThanOrEqual(5)
  })

  it('computes deterministic autofill selections respecting per-type maximums', () => {
    const days: Day[] = Array.from({ length: 15 }, (_, i) => ({
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      chapterId: 'ch_auto',
      highlights: `Highlight entry ${i + 1} with extra detail`,
      dayRating: ((i % 5) + 1) as 1 | 2 | 3 | 4 | 5,
      backfilled: false,
      filledAt: 0,
      updatedAt: 0,
      tz: 'UTC',
    }))
    const qotdEntries: QotdEntry[] = Array.from({ length: 14 }, (_, i) => ({
      id: `q_${i}`,
      date: `2026-11-${String(i + 1).padStart(2, '0')}`,
      promptText: 'Prompt',
      theme: 'gratitude',
      answer: `Answer ${i}`,
      rerollCount: 0,
      createdAt: i,
      updatedAt: i,
    }))
    const insights: Insight[] = Array.from({ length: 12 }, (_, i) => ({
      id: `ins_${i}`,
      runId: 'r1',
      signature: `sig_${i}`,
      kind: 'numeric',
      payload: { headline: `Insight ${i}`, facts: ['f'], evidenceDays: [] },
      sureness: 8,
      surprise: 8,
      score: i,
      status: 'active',
      createdAt: i,
      updatedAt: i,
    }))
    const savedCharts: SavedChart[] = Array.from({ length: 10 }, (_, i) => ({
      id: `c_${i}`,
      kind: 'premade',
      title: `Chart ${i}`,
      spec: { chartType: 'scale_number', partId: `p_${i}` },
      starred: i >= 7,
      onHome: false,
      createdAt: i,
      updatedAt: i,
    }))

    const first = computeAutofillBookPicks({
      chapterId: 'ch_auto',
      days,
      qotdEntries,
      insights,
      savedCharts,
    })
    const second = computeAutofillBookPicks({
      chapterId: 'ch_auto',
      days,
      qotdEntries,
      insights,
      savedCharts,
    })

    expect(first).toEqual(second)
    expect(first.highlightDates.length).toBe(BOOK_PICK_MAX.highlight)
    expect(first.qotdIds.length).toBe(BOOK_PICK_MAX.qotd)
    expect(first.insightIds.length).toBe(BOOK_PICK_MAX.insight)
    expect(first.charts.length).toBe(BOOK_PICK_MAX.chart)
    // Starred charts & recent QOTD prioritized cleanly
    expect(first.qotdIds[0]).toBe('q_13')
    expect(first.insightIds[0]).toBe('ins_11')
  })

  it('paginates long text, day strips, photos, and day lines into fixed numbered pages', () => {
    const longText = Array.from({ length: 180 }, (_, i) =>
      `Entry ${i + 1} remembers the entire moment.`
    ).join(' ')
    const startDate = '2026-11-01'
    const dates = Array.from({ length: 21 }, (_, i) => `2026-11-${String(i + 1).padStart(2, '0')}`)
    const chapter: Chapter = {
      id: 'ch_long_book',
      title: 'Long chapter',
      summary: longText,
      startDate,
      plannedEndDate: dates[dates.length - 1],
      status: 'open',
      themeId: 'cutesy-light',
      characterId: 'white-cat',
      formSnapshotStart: { sections: [], questions: [], parts: [], libraries: [] },
      createdAt: 0,
      updatedAt: 0,
    }
    const days: Day[] = dates.map((date, index) => ({
      date,
      chapterId: chapter.id,
      title: `Day ${index + 1}`,
      highlights: index === 0 ? longText : undefined,
      wordItemId: index === 0 ? 'long-word' : undefined,
      dayRating: 5,
      backfilled: false,
      filledAt: 0,
      updatedAt: 0,
      tz: 'UTC',
    }))
    const sections: Section[] = [
      { id: 's1', name: 'Daily', icon: 'Sun', order: 0, createdAt: 0, updatedAt: 0 },
    ]
    const questions: Question[] = [
      { id: 'q1', sectionId: 's1', label: 'Sleep', repeats: false, order: 0, createdAt: 0, updatedAt: 0 },
    ]
    const parts: Part[] = [
      { id: 'p_time', questionId: 'q1', kind: 'timerange', label: 'Sleep', order: 0, level: 'core', config: {}, createdAt: 0, updatedAt: 0 },
    ]
    const answers: Answer[] = dates.map((date, index) => ({
      id: `a${index}`,
      date,
      questionId: 'q1',
      partId: 'p_time',
      instance: 0,
      value: { start: '22:00', end: '23:00', crossesMidnight: false },
      createdAt: index,
      updatedAt: index,
    }))
    const qotdEntries: QotdEntry[] = [{
      id: 'qotd-long',
      date: dates[0],
      promptText: 'A prompt.',
      theme: 'gratitude',
      answer: longText,
      rerollCount: 0,
      createdAt: 0,
      updatedAt: 0,
    }]
    const reflection = {
      id: 'reflection-long',
      kind: 'custom' as const,
      title: 'Reflection',
      text: longText,
      order: 0,
      createdAt: 0,
      updatedAt: 0,
    }
    const photos: ChapterPhoto[] = [{
      id: 'photo-long',
      chapterId: chapter.id,
      blob: new Blob(['photo']),
      caption: longText,
      order: 0,
      isCover: false,
      createdAt: 0,
      updatedAt: 0,
    }]
    const insights: Insight[] = [{
      id: 'insight-long',
      runId: 'run1',
      signature: 'long-insight',
      kind: 'text',
      payload: { headline: 'A long observation', facts: [longText], evidenceDays: [] },
      sureness: 8,
      surprise: 8,
      score: 8,
      status: 'active',
      createdAt: 0,
      updatedAt: 0,
    }]
    const picks: BookPick[] = [
      { id: 'pick-highlight', chapterId: chapter.id, type: 'highlight', ref: dates[0], order: 0, createdAt: 0, updatedAt: 0 },
      { id: 'pick-qotd', chapterId: chapter.id, type: 'qotd', ref: 'qotd-long', order: 1, createdAt: 0, updatedAt: 0 },
      { id: 'pick-insight', chapterId: chapter.id, type: 'insight', ref: 'insight-long', order: 2, createdAt: 0, updatedAt: 0 },
      { id: 'pick-chart', chapterId: chapter.id, type: 'chart', ref: { chartType: 'day_lines' }, order: 3, createdAt: 0, updatedAt: 0 },
    ]
    const items: Item[] = [{
      id: 'long-word',
      libraryId: 'lib_words',
      name: longText,
      createdAt: 0,
      updatedAt: 0,
    }]

    const book = assembleBookFromLive({
      chapter: { ...chapter, reflections: { version: 1, blocks: [reflection] } },
      days,
      answers,
      sections,
      questions,
      parts,
      libraries: [],
      items,
      qotdEntries,
      insights,
      picks,
      photos,
      dayIdentifiers: { sticker: false, word: true, colour: false },
    })
    const pages = book.pages.filter((page) => page.pageNumber !== null)
    const sectionPages = (section: string) => pages.filter((page) => page.section === section)
    const normalize = (text: string) => text.replace(/\s+/g, ' ').trim()
    const sectionText = (section: string) =>
      sectionPages(section)
        .flatMap((page) => (page.data as { chunks?: Array<{ text: string }> }).chunks || [])
        .map((chunk) => chunk.text)
        .join(' ')

    expect(sectionPages('overview').length).toBeGreaterThan(1)
    expect(sectionPages('day_strip').length).toBeGreaterThan(1)
    expect(sectionPages('highlights').length).toBeGreaterThan(1)
    expect(sectionPages('qotd').length).toBeGreaterThan(1)
    expect(sectionPages('reflections').length).toBeGreaterThan(1)
    expect(sectionPages('photos').length).toBeGreaterThan(1)
    expect(sectionPages('charts')).toHaveLength(1)
    expect(sectionPages('day_lines').length).toBeGreaterThan(1)
    expect(sectionPages('insights').length).toBeGreaterThan(1)
    expect(normalize(sectionText('overview'))).toBe(normalize(longText))
    expect(normalize(sectionText('highlights'))).toContain(normalize(longText))
    expect(normalize(sectionText('qotd'))).toContain(normalize(longText))
    expect(normalize(sectionText('reflections'))).toContain(normalize(longText))
    expect(normalize(sectionText('insights'))).toContain(normalize(longText))

    const dayStripText = sectionPages('day_strip')
      .flatMap((page) => (page.data as { dayStrip: Array<{ wordText?: string }> }).dayStrip)
      .map((entry) => entry.wordText || '')
      .join('')
    expect(dayStripText).toBe(longText)
    const captionText = sectionPages('photos')
      .flatMap((page) => {
        const data = page.data as {
          photos?: ChapterPhoto[]
          captionChunks?: Array<{ text: string }>
        }
        return data.photos?.map((photo) => photo.caption || '') ||
          data.captionChunks?.map((chunk) => chunk.text) || []
      })
      .join(' ')
    expect(normalize(captionText)).toBe(normalize(longText))
    expect(sectionPages('day_lines').flatMap((page) =>
      (page.data as { dayLines: unknown[] }).dayLines
    )).toHaveLength(dates.length)

    for (const section of ['overview', 'day_strip', 'highlights', 'qotd', 'reflections', 'photos', 'day_lines', 'insights']) {
      const page = sectionPages(section)[0]
      const markup = renderToStaticMarkup(
        createElement(BookPageContent, { page, theme: getTheme('cutesy-light') })
      )
      expect(markup).not.toContain('overflow-y-auto')
      expect(markup).not.toContain('line-clamp-')
    }
  })

  it('uses 0-100 completion rates and omits raw metric-key blocks from live overviews', () => {
    const chapter: Chapter = {
      id: 'ch_completion',
      title: 'Completion',
      startDate: '2026-11-01',
      plannedEndDate: '2026-11-02',
      status: 'open',
      themeId: 'cutesy-light',
      characterId: 'white-cat',
      createdAt: 0,
      updatedAt: 0,
    }
    const book = assembleBookFromLive({
      chapter,
      days: [{
        date: '2026-11-01',
        chapterId: chapter.id,
        backfilled: false,
        filledAt: 0,
        updatedAt: 0,
        tz: 'UTC',
      }],
      answers: [],
      sections: [],
      questions: [],
      parts: [],
      libraries: [],
      items: [],
      qotdEntries: [],
      insights: [],
      picks: [],
      photos: [],
      dayIdentifiers: { sticker: false, word: false, colour: false },
    })
    const overview = book.pages.find((page) => page.section === 'overview')!
    const markup = renderToStaticMarkup(
      createElement(BookPageContent, { page: overview, theme: getTheme('cutesy-light') })
    )
    expect((overview.data as { overviewStats: { completionRate: number } }).overviewStats.completionRate).toBe(50)
    expect(markup).toContain('50%')
    expect(markup).not.toContain('p_bath done avg n=')
  })
})
