// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach } from 'vitest'
import type { Answer, Item, Part, Question } from '../data/types'
import { CalendarLayerDayPreview } from '../ui/home/CalendarLayerDayPreview'
import { DayPreviewStrip } from '../ui/home/DayPreviewStrip'
import type { MonthCalendarCell } from '../core/calendar'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 20) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

describe('Backlog 2: Layer-aware Monthly Calendar Day Preview & Slim Heatmap Strip', () => {
  beforeEach(() => {
    document.body.innerHTML = ''
  })

  it('shows parent question + all answered parts and repeating sessions on a Part layer tap', async () => {
    const qSport: Question = {
      id: 'q_sport',
      sectionId: 'sec1',
      label: 'Movement & Focus',
      order: 0,
      repeats: true,
      createdAt: 1,
      updatedAt: 1,
    }
    const pActivity: Part = {
      id: 'p_act',
      questionId: 'q_sport',
      label: 'Activity',
      kind: 'library',
      level: 'core',
      order: 0,
      showInCalendar: true,
      config: { libraryId: 'lib1', multiple: false },
      createdAt: 1,
      updatedAt: 1,
    }
    const pHours: Part = {
      id: 'p_hrs',
      questionId: 'q_sport',
      label: 'Effort',
      kind: 'scale',
      level: 'core',
      order: 1,
      showInCalendar: true,
      config: { display: 'slider', divisions: 10 },
      createdAt: 1,
      updatedAt: 1,
    }
    const pOther: Part = {
      id: 'p_other',
      questionId: 'q_other',
      label: 'Mood note',
      kind: 'text',
      level: 'extra',
      order: 0,
      config: { multiline: false },
      createdAt: 1,
      updatedAt: 1,
    }
    const itemRun: Item = {
      id: 'it_run',
      libraryId: 'lib1',
      name: 'Morning Run',
      createdAt: 1,
      updatedAt: 1,
    }
    const answers: Answer[] = [
      { id: 'a1', date: '2026-12-08', questionId: 'q_sport', partId: 'p_act', value: 'it_run', instance: 0, createdAt: 1, updatedAt: 1 },
      { id: 'a2', date: '2026-12-08', questionId: 'q_sport', partId: 'p_hrs', value: 8, instance: 0, createdAt: 1, updatedAt: 1 },
      { id: 'a3', date: '2026-12-08', questionId: 'q_sport', partId: 'p_hrs', value: 6, instance: 1, createdAt: 1, updatedAt: 1 },
      { id: 'a4', date: '2026-12-08', questionId: 'q_other', partId: 'p_other', value: 'Should NOT appear here', instance: 0, createdAt: 1, updatedAt: 1 },
    ]
    const cell: MonthCalendarCell = {
      date: '2026-12-08',
      dayOfMonth: 8,
      isToday: true,
      isFuture: false,
      isClosedChapter: false,
      chapterEdge: 'none',
      layerDisplay: { kind: 'scale', value: 8, step: 4 },
    }

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <CalendarLayerDayPreview
            cell={cell}
            activeLayer={{ id: 'part:p_hrs', label: 'Effort', kind: 'part', part: pHours, questionLabel: 'Movement & Focus' }}
            questions={[qSport]}
            parts={[pActivity, pHours, pOther]}
            dayAnswers={answers}
            itemsById={new Map([['it_run', itemRun]])}
            timeFormat="12h"
            dayIdentifiers={{ sticker: true, word: false, colour: false }}
            customStickers={[]}
            wordNameMap={new Map()}
            onOpenReadingView={() => {}}
          />
        )
      })
      await flushUi()

      expect(container.textContent).toContain('Movement & Focus')
      expect(container.textContent).toContain('Session 1')
      expect(container.textContent).toContain('Session 2')
      expect(container.textContent).toContain('Morning Run')
      expect(container.textContent).toContain('Effort')
      expect(container.textContent).not.toContain('Should NOT appear here')
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })

  it('distinguishes period days vs non-period days on Cycle layer and renders identifiers without Left unanswered on Heatmap strip', async () => {
    const qCramps: Question = {
      id: 'q_cramps',
      sectionId: 'sec1',
      label: 'Period Symptoms',
      order: 0,
      repeats: false,
      showWhen: { cycleActive: true },
      createdAt: 1,
      updatedAt: 1,
    }
    const pCramps: Part = {
      id: 'p_cramps',
      questionId: 'q_cramps',
      label: 'Cramps',
      kind: 'yesno',
      level: 'core',
      order: 0,
      config: {},
      createdAt: 1,
      updatedAt: 1,
    }
    const qEnergy: Question = {
      id: 'q_energy',
      sectionId: 'sec1',
      label: 'Daily Energy',
      order: 1,
      repeats: false,
      createdAt: 1,
      updatedAt: 1,
    }
    const pCycleNote: Part = {
      id: 'p_energy',
      questionId: 'q_energy',
      label: 'Flow note',
      kind: 'text',
      level: 'extra',
      order: 0,
      showOnCycle: true,
      config: { multiline: false },
      createdAt: 1,
      updatedAt: 1,
    }
    const answers: Answer[] = [
      { id: 'c1', date: '2026-12-08', questionId: 'q_cramps', partId: 'p_cramps', value: true, instance: 0, createdAt: 1, updatedAt: 1 },
      { id: 'c2', date: '2026-12-08', questionId: 'q_energy', partId: 'p_energy', value: 'Steady mood', instance: 0, createdAt: 1, updatedAt: 1 },
    ]

    const periodCell: MonthCalendarCell = {
      date: '2026-12-08',
      dayOfMonth: 8,
      isToday: true,
      isFuture: false,
      isClosedChapter: false,
      chapterEdge: 'none',
      layerDisplay: { kind: 'cycle', phase: 'menstrual', label: 'Period', isPeriodDay: true, cycleDay: 2 },
    }
    const follicularCell: MonthCalendarCell = {
      ...periodCell,
      layerDisplay: { kind: 'cycle', phase: 'follicular', label: 'Follicular', isPeriodDay: false, cycleDay: 9 },
    }

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      // 1. Period day includes both cycleActive AND showOnCycle answered parts
      await act(async () => {
        root.render(
          <CalendarLayerDayPreview
            cell={periodCell}
            activeLayer={{ id: 'cycle', label: 'Cycle phases', kind: 'cycle' }}
            questions={[qCramps, qEnergy]}
            parts={[pCramps, pCycleNote]}
            dayAnswers={answers}
            itemsById={new Map()}
            timeFormat="12h"
            dayIdentifiers={{ sticker: false, word: false, colour: false }}
            customStickers={[]}
            wordNameMap={new Map()}
            onOpenReadingView={() => {}}
          />
        )
      })
      await flushUi()
      expect(container.textContent).toContain('Cycle day 2')
      expect(container.textContent).toContain('Cramps')
      expect(container.textContent).toContain('Flow note')

      // 2. Non-period day hides cycleActive-only question while showing showOnCycle + phase summary
      await act(async () => {
        root.render(
          <CalendarLayerDayPreview
            cell={follicularCell}
            activeLayer={{ id: 'cycle', label: 'Cycle phases', kind: 'cycle' }}
            questions={[qCramps, qEnergy]}
            parts={[pCramps, pCycleNote]}
            dayAnswers={answers}
            itemsById={new Map()}
            timeFormat="12h"
            dayIdentifiers={{ sticker: false, word: false, colour: false }}
            customStickers={[]}
            wordNameMap={new Map()}
            onOpenReadingView={() => {}}
          />
        )
      })
      await flushUi()
      expect(container.textContent).toContain('Cycle day 9')
      expect(container.textContent).toContain('Follicular phase')
      expect(container.textContent).not.toContain('Cramps')
      expect(container.textContent).toContain('Flow note')

      // 3. Slim Heatmap DayPreviewStrip without unanswered parts list
      await act(async () => {
        root.render(
          <DayPreviewStrip
            date="2026-12-08"
            day={{
              date: '2026-12-08',
              chapterId: 'ch1',
              title: 'Quiet evening',
              highlights: 'Walked by the park.',
              dayRating: 4,
              backfilled: false,
              filledAt: 1,
              updatedAt: 1,
              tz: 'UTC',
            }}
            dayIdentifiers={{ sticker: false, word: false, colour: false }}
            customStickers={[]}
            wordNameMap={new Map()}
            showUnansweredParts={false}
            unansweredParts={[{ questionId: 'q_sleep', questionLabel: 'Sleep', part: pCramps }]}
            onOpenReadingView={() => {}}
          />
        )
      })
      await flushUi()
      expect(container.textContent).toContain('Quiet evening')
      expect(container.textContent).toContain('Walked by the park.')
      expect(container.textContent).not.toContain('Left unanswered')
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })
})
