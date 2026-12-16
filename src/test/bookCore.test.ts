// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { beforeEach, describe, it, expect } from 'vitest'
import { db } from '../data/db'
import { getAllThemes } from '../themes/registry'
import {
  BOOK_PAGE_ORDER,
  assembleBookFromFrozen,
  paginateLongTextBlocks,
} from '../core/book'
import { readChapterFrozen } from '../core/freeze'
import type { Part, Question, Section } from '../legacy/types'

describe('Storybook Core API, Skins & Long-Text Pagination', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it('verifies every theme in registry has a complete BookSkin', () => {
    const themes = getAllThemes()
    expect(themes.length).toBe(13)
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

  it('paginates 5000+ char highlights cleanly and renders assembleBookFromFrozen', () => {
    const veryLongHighlight = Array.from(
      { length: 120 },
      (_, i) => `Sentence ${i + 1} captures steady autumn rain and tea.`
    ).join(' ')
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

    expect(BOOK_PAGE_ORDER[0]).toBe('cover')
    expect(BOOK_PAGE_ORDER[BOOK_PAGE_ORDER.length - 1]).toBe('back_cover')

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
})
