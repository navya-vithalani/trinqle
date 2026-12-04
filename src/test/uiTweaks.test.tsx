// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '../data/db'
import { ChapterRepository, DayRepository, FormRepository } from '../data/repositories'
import { MonthCalendarCard } from '../ui/home/MonthCalendarCard'
import { PolarClockVisual } from '../ui/charts/PolarClockVisual'
import { FlowingTextBody } from '../ui/book/BookVisualSections'
import type { CompiledDayClock } from '../core/charts/compiler'
import type { TypicalPartClockBlock } from '../core/sessions'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flush() {
  for (let i = 0; i < 15; i++) {
    await act(async () => {
      await Promise.resolve()
      await new Promise((r) => setTimeout(r, 15))
    })
  }
}

describe('UI Tweaks: Calendar Scale %, Layer Manager, & Polar Clock Legend Toggles', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
    window.localStorage.clear()
  })

  it('displays scale values as percentages in MonthCalendarCard and opens CalendarLayersModal', async () => {
    const chapRepo = new ChapterRepository()
    const formRepo = new FormRepository()
    const dayRepo = new DayRepository()
    const ch = await chapRepo.createChapter({
      startDate: '2026-11-01',
      plannedEndDate: '2026-11-30',
      title: 'Test Ch',
    })
    const sec = await formRepo.createSection({ name: 'Daily', validFrom: '2026-11-01' })
    const q = await formRepo.createQuestion({ sectionId: sec.id, label: 'Mood', validFrom: '2026-11-01' })
    const pScale = await formRepo.createPart({
      questionId: q.id,
      kind: 'scale',
      label: 'Energy',
      showInCalendar: true,
      config: { display: 'slider', divisions: 5 },
      validFrom: '2026-11-01',
    })
    const pRetired = await formRepo.createPart({
      questionId: q.id,
      kind: 'yesno',
      label: 'Walk',
      showInCalendar: true,
      validFrom: '2026-11-01',
    })
    await formRepo.retirePart(pRetired.id, '2026-11-10')

    const parts = await formRepo.getParts()
    const questions = await formRepo.getQuestions()

    const now = Date.now()
    await dayRepo.saveDay(
      {
        date: '2026-11-12',
        chapterId: ch.id,
        title: 'Mid Nov',
        backfilled: false,
        filledAt: now,
        updatedAt: now,
        tz: 'UTC',
      },
      [
        {
          id: 'a-scale-1',
          date: '2026-11-12',
          questionId: q.id,
          partId: pScale.id,
          instance: 0,
          value: 2.5,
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
          <MonthCalendarCard
            todayLogicalDate="2026-11-15"
            chapters={[]}
            parts={parts}
            questions={questions}
            dayIdentifiers={{ sticker: false, word: false, colour: false }}
            cycleEnabled={false}
            customStickers={[]}
            wordNameMap={new Map()}
            onOpenReadingView={() => {}}
          />
        )
      })

      // Expand Monthly calendar
      const expandBtn = container.querySelector('button[aria-label="Expand Monthly calendar"]') as HTMLButtonElement
      expect(expandBtn).toBeTruthy()
      await act(async () => {
        expandBtn.click()
      })
      await flush()

      // Retired chip is still present and labeled as retired
      const retiredChip = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Walk · retired')
      )
      expect(retiredChip).toBeDefined()

      // Select Energy scale layer -> 2.5 out of 10 displays as 25%
      const energyChip = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.trim() === 'Energy'
      ) as HTMLButtonElement
      expect(energyChip).toBeDefined()
      await act(async () => {
        energyChip.click()
      })
      await flush()

      expect(container.textContent).toContain('25%')
      expect(container.textContent).toContain('0–100% heat ramp')

      // Click left Layers icon to open CalendarLayersModal
      const manageBtn = container.querySelector(
        'button[aria-label="Manage calendar parts"]'
      ) as HTMLButtonElement
      expect(manageBtn).toBeTruthy()
      await act(async () => {
        manageBtn.click()
      })
      expect(container.textContent).toContain('Calendar layers')
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })

  it('temporarily toggles legend categories in PolarClockVisual without persisting changes', async () => {
    const blocks: TypicalPartClockBlock[] = [
      {
        questionId: 'q_sleep',
        partId: 'p_sleep',
        partLabel: 'Sleep',
        questionLabel: 'Sleep',
        colorIndex: 0,
        sessionCount: 1,
        totalMinutes: 360,
        startSpreadMinutes: 0,
        meanStartMinutes: 120,
        meanEndMinutes: 480,
        typicalArcs: [{ startMin: 120, endMin: 480 }],
      },
      {
        questionId: 'q_study',
        partId: 'p_study',
        partLabel: 'Study',
        questionLabel: 'Study',
        colorIndex: 1,
        sessionCount: 1,
        totalMinutes: 120,
        startSpreadMinutes: 0,
        meanStartMinutes: 600,
        meanEndMinutes: 720,
        typicalArcs: [{ startMin: 600, endMin: 720 }],
      },
    ]
    const dayClocks: CompiledDayClock[] = [
      {
        date: '2026-11-12',
        dayNumber: 12,
        sessions: [
          {
            id: 's1',
            date: '2026-11-12',
            questionId: 'q_sleep',
            partId: 'p_sleep',
            instance: 0,
            repeats: false,
            questionLabel: 'Sleep',
            partLabel: 'Sleep',
            startMinutes: 120,
            endMinutes: 480,
            midpointMinutes: 300,
            startClock: '02:00',
            endClock: '08:00',
            durationMinutes: 360,
            crossesMidnight: false,
            partValues: {},
            itemIds: [],
          },
          {
            id: 's2',
            date: '2026-11-12',
            questionId: 'q_study',
            partId: 'p_study',
            instance: 0,
            repeats: false,
            questionLabel: 'Study',
            partLabel: 'Study',
            startMinutes: 600,
            endMinutes: 720,
            midpointMinutes: 660,
            startClock: '10:00',
            endClock: '12:00',
            durationMinutes: 120,
            crossesMidnight: false,
            partValues: {},
            itemIds: [],
          },
        ],
      },
    ]

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <PolarClockVisual
            mode="day_lines"
            boundaryMinutes={180}
            timeFormat="24h"
            blocks={blocks}
            dayClocks={dayClocks}
          />
        )
      })

      const legendButtons = Array.from(container.querySelectorAll('button')).filter(
        (b) => b.getAttribute('aria-pressed') !== null
      )
      expect(legendButtons.length).toBe(2)

      // Both bars render initially
      const getRowBarsCount = () =>
        container.querySelectorAll('button[title*="tap to inspect"] div[style*="background-color"]')
          .length
      expect(getRowBarsCount()).toBe(2)

      // Toggle off 'Study'
      const studyBtn = legendButtons.find((b) => b.textContent?.includes('Study')) as HTMLButtonElement
      await act(async () => {
        studyBtn.click()
      })
      expect(studyBtn.getAttribute('aria-pressed')).toBe('false')
      expect(getRowBarsCount()).toBe(1)

      // Toggle 'Study' back on
      await act(async () => {
        studyBtn.click()
      })
      expect(studyBtn.getAttribute('aria-pressed')).toBe('true')
      expect(getRowBarsCount()).toBe(2)
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })

  it('renders Markdown formatting in Chapter Reflections / FlowingTextBody chunks', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <FlowingTextBody
            chunks={[
              {
                itemId: 'refl-1',
                heading: 'What I learned',
                isContinuation: false,
                text: 'Focus on **deep work** and *calm mornings*:\n- Slow breath\n> Keep going',
              },
            ]}
            accent="#3b82f6"
            inkSoft="#6b7280"
          />
        )
      })
      expect(container.querySelector('strong')?.textContent).toBe('deep work')
      expect(container.querySelector('em')?.textContent).toBe('calm mornings')
      expect(container.querySelector('ul li')?.textContent).toBe('Slow breath')
      expect(container.querySelector('blockquote')?.textContent).toContain('Keep going')
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })
})
