// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '../data/db'
import { ChapterRepository, DayRepository, FormRepository, LibraryRepository } from '../data/repositories'
import { WORDS_LIBRARY_ID } from '../data/types'
import { ReadingView } from '../ui/reading/ReadingView'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function waitForLoaded(container: HTMLElement) {
  for (let i = 0; i < 40; i++) {
    await act(async () => {
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 25))
    })
    if (!container.textContent?.includes('Opening entry...')) return
  }
}

describe('Feature 2: ReadingView', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it('renders header, all answered kinds in read-only form, includes retired parts, omits unanswered parts, and hides Edit on closed chapters', async () => {
    const chapRepo = new ChapterRepository()
    const formRepo = new FormRepository()
    const libRepo = new LibraryRepository()
    const dayRepo = new DayRepository()

    await libRepo.ensureWordsLibrary()
    const word = await libRepo.createItem(WORDS_LIBRARY_ID, 'Grounded', 'word-grounded')

    const actLib = await libRepo.createLibrary('Activities', 'lib-act')
    const walkItem = await libRepo.createItem(actLib.id, 'Evening Walk', 'item-walk')

    await chapRepo.createChapter({
      title: 'Chapter 1',
      startDate: '2026-11-01',
      plannedEndDate: '2026-11-30',
      themeId: 'cutesy-light',
      characterId: 'white-cat',
    })
    const openChapter = (await chapRepo.getOpenChapter())!

    const sec = await formRepo.createSection({
      name: 'Evening Check-In',
      validFrom: '2026-11-01',
    })
    const q = await formRepo.createQuestion({
      sectionId: sec.id,
      label: 'Daily Rhythm',
      validFrom: '2026-11-01',
    })

    const pYesNo = await formRepo.createPart({
      questionId: q.id,
      label: 'Journaled Mindfully',
      kind: 'yesno',
      level: 'core',
      validFrom: '2026-11-01',
    })
    const pScale = await formRepo.createPart({
      questionId: q.id,
      label: 'Energy Stars',
      kind: 'scale',
      level: 'core',
      config: { display: 'stars', divisions: 5 },
      validFrom: '2026-11-01',
    })
    const pNum = await formRepo.createPart({
      questionId: q.id,
      label: 'Distance Run',
      kind: 'number',
      level: 'extra',
      config: { unit: 'km' },
      validFrom: '2026-11-01',
    })
    const pTime = await formRepo.createPart({
      questionId: q.id,
      label: 'Deep Work Window',
      kind: 'timerange',
      level: 'extra',
      validFrom: '2026-11-01',
    })
    const pLib = await formRepo.createPart({
      questionId: q.id,
      label: 'Picked Activity',
      kind: 'library',
      level: 'extra',
      config: { libraryId: actLib.id },
      validFrom: '2026-11-01',
    })
    const pText = await formRepo.createPart({
      questionId: q.id,
      label: 'Night Thought',
      kind: 'text',
      level: 'extra',
      validFrom: '2026-11-01',
    })
    const pRetiredLater = await formRepo.createPart({
      questionId: q.id,
      label: 'Legacy Tea Count',
      kind: 'number',
      level: 'extra',
      config: { unit: 'cups' },
      validFrom: '2026-11-01',
    })
    await formRepo.retirePart(pRetiredLater.id, '2026-11-15')

    await formRepo.createPart({
      questionId: q.id,
      label: 'Skipped Unanswered Field',
      kind: 'text',
      level: 'extra',
      validFrom: '2026-11-01',
    })

    const now = Date.now()
    await dayRepo.saveDay(
      {
        date: '2026-11-10',
        chapterId: openChapter.id,
        title: 'Crisp November Night',
        highlights: 'Walked under amber streetlights and read two chapters.',
        dayRating: 4,
        wordItemId: word.id,
        colorKey: 'teal',
        backfilled: false,
        filledAt: now,
        updatedAt: now,
        tz: 'UTC',
      },
      [
        { questionId: q.id, partId: pYesNo.id, instance: 0, value: true },
        { questionId: q.id, partId: pScale.id, instance: 0, value: 7.5 },
        { questionId: q.id, partId: pNum.id, instance: 0, value: 6 },
        {
          questionId: q.id,
          partId: pTime.id,
          instance: 0,
          value: { start: '09:00', end: '11:30', crossesMidnight: false },
        },
        { questionId: q.id, partId: pLib.id, instance: 0, value: [walkItem.id] },
        {
          questionId: q.id,
          partId: pText.id,
          instance: 0,
          value: 'Full calm reflection text without truncation.',
        },
        { questionId: q.id, partId: pRetiredLater.id, instance: 0, value: 3 },
      ].map((entry, idx) => ({
        id: `ans-${idx}`,
        date: '2026-11-10',
        createdAt: now,
        updatedAt: now,
        ...entry,
      })),
      []
    )

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <ReadingView
            date="2026-11-10"
            todayLogicalDate="2026-11-16"
            lockedClosed={false}
            timeFormat="24h"
            dateFormat="dmy"
            reloadTick={0}
            onBack={() => {}}
            onEdit={() => {}}
          />
        )
      })
      await waitForLoaded(container)

      const text = container.textContent || ''
      expect(text).toContain('10 Nov 2026')
      expect(text).toContain('Crisp November Night')
      expect(text).toContain('Walked under amber streetlights and read two chapters.')
      expect(text).toContain('Grounded')
      expect(text).toContain('Teal')
      expect(text).toContain('Good')
      expect(text).toContain('Yes')
      expect(text).toContain('6km')
      expect(text).toContain('09:00')
      expect(text).toContain('11:30')
      expect(text).toContain('Evening Walk')
      expect(text).toContain('Full calm reflection text without truncation.')
      // Retired part active on 2026-11-10 must still display
      expect(text).toContain('Legacy Tea Count')
      expect(text).toContain('3cups')
      // Unanswered part must NOT render
      expect(text).not.toContain('Skipped Unanswered Field')

      const editBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Edit')
      )
      expect(editBtn).toBeDefined()

      // Close the chapter and verify Edit disappears
      await chapRepo.updateChapter({
        ...openChapter,
        status: 'closed',
        endDate: '2026-11-15',
      })

      await act(async () => {
        root.render(
          <ReadingView
            date="2026-11-10"
            todayLogicalDate="2026-11-16"
            lockedClosed={false}
            timeFormat="24h"
            dateFormat="dmy"
            reloadTick={1}
            onBack={() => {}}
            onEdit={() => {}}
          />
        )
      })
      await waitForLoaded(container)

      const closedText = container.textContent || ''
      expect(closedText).toContain('Closed chapter')
      const editBtnAfterClose = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Edit')
      )
      expect(editBtnAfterClose).toBeUndefined()
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })

  it('shows collapsible TOC when multiple sections exist and clicking a section scrolls smoothly to it', async () => {
    const chapRepo = new ChapterRepository()
    const formRepo = new FormRepository()
    const dayRepo = new DayRepository()

    await chapRepo.createChapter({
      title: 'Chapter Multi',
      startDate: '2026-11-01',
      plannedEndDate: '2026-11-30',
      themeId: 'cutesy-light',
      characterId: 'white-cat',
    })
    const openChapter = (await chapRepo.getOpenChapter())!

    const s1 = await formRepo.createSection({ name: 'Morning Rhythm', validFrom: '2026-11-01', order: 0 })
    const s2 = await formRepo.createSection({ name: 'Evening Wind Down', validFrom: '2026-11-01', order: 1 })
    const q1 = await formRepo.createQuestion({ sectionId: s1.id, label: 'Wake', validFrom: '2026-11-01' })
    const q2 = await formRepo.createQuestion({ sectionId: s2.id, label: 'Read', validFrom: '2026-11-01' })
    const p1 = await formRepo.createPart({ questionId: q1.id, kind: 'yesno', label: 'Rested', validFrom: '2026-11-01' })
    const p2 = await formRepo.createPart({ questionId: q2.id, kind: 'yesno', label: 'Read page', validFrom: '2026-11-01' })

    const now = Date.now()
    await dayRepo.saveDay(
      {
        date: '2026-11-12',
        chapterId: openChapter.id,
        title: 'Two Sections Day',
        backfilled: false,
        filledAt: now,
        updatedAt: now,
        tz: 'UTC',
      },
      [
        { id: 'a1', date: '2026-11-12', questionId: q1.id, partId: p1.id, instance: 0, value: true, createdAt: now, updatedAt: now },
        { id: 'a2', date: '2026-11-12', questionId: q2.id, partId: p2.id, instance: 0, value: false, createdAt: now, updatedAt: now },
      ],
      []
    )

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const scrolledIds: string[] = []
    const origScroll = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = function () {
      if (this.id) scrolledIds.push(this.id)
    }

    try {
      await act(async () => {
        root.render(
          <ReadingView
            date="2026-11-12"
            todayLogicalDate="2026-11-12"
            timeFormat="24h"
            dateFormat="dmy"
            reloadTick={0}
            onBack={() => {}}
            onEdit={() => {}}
          />
        )
      })
      await waitForLoaded(container)

      const tocToggle = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Jump to section (2)')
      )
      expect(tocToggle).toBeDefined()
      expect(container.textContent).not.toContain('2.Evening Wind Down')

      await act(async () => {
        tocToggle!.click()
      })
      const jumpTarget = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Evening Wind Down')
      )
      expect(jumpTarget).toBeDefined()

      await act(async () => {
        jumpTarget!.click()
      })
      expect(scrolledIds).toContain(`reading-sec-${s2.id}`)
    } finally {
      HTMLElement.prototype.scrollIntoView = origScroll
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })

  it('renders safe Markdown formatting in highlights and text parts inside ReadingView', async () => {
    const chapRepo = new ChapterRepository()
    const formRepo = new FormRepository()
    const dayRepo = new DayRepository()

    const openCh = await chapRepo.createChapter({
      startDate: '2026-11-01',
      plannedEndDate: '2026-11-30',
      title: 'Markdown Chapter',
    })

    const sec = await formRepo.createSection({ name: 'Notes', order: 0, validFrom: '2026-11-01' })
    const q = await formRepo.createQuestion({
      sectionId: sec.id,
      label: 'Evening Thoughts',
      order: 0,
      validFrom: '2026-11-01',
    })
    const pText = await formRepo.createPart({
      questionId: q.id,
      kind: 'text',
      label: 'Journal',
      order: 0,
      validFrom: '2026-11-01',
    })

    const now = Date.now()
    await dayRepo.saveDay(
      {
        date: '2026-11-12',
        chapterId: openCh.id,
        title: 'Markdown Test Day',
        highlights: 'Highlight with **bold** and *italic* and `code`',
        backfilled: false,
        filledAt: now,
        updatedAt: now,
        tz: 'UTC',
      },
      [
        {
          id: 'ans-md-1',
          date: '2026-11-12',
          questionId: q.id,
          partId: pText.id,
          instance: 0,
          value: '# Heading\n> Quiet quote\n- Item one\n- [Safe](https://example.com) and [Bad](javascript:alert(1))',
          createdAt: now,
          updatedAt: now,
        },
      ],
      []
    )

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <ReadingView
            date="2026-11-12"
            todayLogicalDate="2026-11-16"
            lockedClosed={false}
            timeFormat="24h"
            dateFormat="dmy"
            reloadTick={0}
            onBack={() => {}}
            onEdit={() => {}}
          />
        )
      })
      await waitForLoaded(container)

      expect(container.querySelector('strong')?.textContent).toBe('bold')
      expect(container.querySelector('em')?.textContent).toBe('italic')
      expect(container.querySelector('code')?.textContent).toBe('code')
      expect(container.querySelector('blockquote')?.textContent).toContain('Quiet quote')
      expect(container.querySelector('ul li')?.textContent).toBe('Item one')
      const links = Array.from(container.querySelectorAll('a'))
      expect(links.length).toBe(1)
      expect(links[0].getAttribute('href')).toBe('https://example.com')
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })
})
