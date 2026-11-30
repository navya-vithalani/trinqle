// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { beforeEach, describe, it, expect } from 'vitest'
import { db } from '../data/db'
import { getAllThemes } from '../themes/registry'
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
import type { Chapter, Day, Insight, Part, QotdEntry, Question, SavedChart, Section } from '../data/types'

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
    expect(r1.block.text.length).toBe(4200)
    expect(r1.block.source?.questionLabel).toBe('Evening notes')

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
      overviewStats: { daysFilled: 1, totalDays: 30, completionRate: 0.03, metricStats: {} },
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
})
