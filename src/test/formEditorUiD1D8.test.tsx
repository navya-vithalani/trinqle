// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { db } from '../data/db'
import { useFormEditorDraft } from '../ui/editor/useFormEditorDraft'
import { PartSheet } from '../ui/editor/PartSheet'
import { QuestionSheet } from '../ui/editor/QuestionSheet'
import { getFixedScaleDivisions, type Part, type Question } from '../data/types'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 40) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

describe('Form Editor UI fixes D1, D2, D3, D5, D8', () => {
  beforeEach(async () => {
    await db.open()
    await db.sections.clear()
    await db.questions.clear()
    await db.parts.clear()
    await db.libraries.clear()
    await db.items.clear()
    await db.days.clear()
  })

  it('supports fixed scale options (D1), Single/Multi label toggle (D2), inline library creation (D3), and visual icon picker (D5)', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const onChangePart = vi.fn()
    const onChangeQuestion = vi.fn()
    const onCreateLibrary = vi.fn(async (name: string) => ({
      id: 'lib_new',
      name,
      createdAt: 0,
      updatedAt: 0,
    }))

    const question: Question = {
      id: 'q1',
      sectionId: 's1',
      label: 'Mood check',
      icon: 'Sparkles',
      order: 0,
      repeats: false,
      createdAt: 0,
      updatedAt: 0,
    }
    const scalePart: Part = {
      id: 'p_scale',
      questionId: 'q1',
      label: 'Energy',
      kind: 'scale',
      level: 'core',
      order: 0,
      config: { display: 'slider', divisions: 10 },
      createdAt: 0,
      updatedAt: 0,
    }
    const libPart: Part = {
      id: 'p_lib',
      questionId: 'q1',
      label: 'Tags',
      kind: 'library',
      level: 'extra',
      order: 1,
      config: { libraryId: 'lib1', multi: false, creatable: true },
      createdAt: 0,
      updatedAt: 0,
    }

    try {
      await act(async () => {
        root.render(
          <PartSheet
            isOpen={true}
            part={scalePart}
            partNumberInQuestion={1}
            question={question}
            hasOtherCorePartsInQuestion={false}
            candidateShowWhenParts={[]}
            libraries={[{ id: 'lib1', name: 'Tags', createdAt: 0, updatedAt: 0 }]}
            itemsByLibrary={{}}
            cycleModuleEnabled={false}
            trackingExtrasEnabled={false}
            onOpenLibraryManager={() => {}}
            onCreateLibrary={onCreateLibrary}
            onChange={onChangePart}
            onDelete={() => {}}
            onClose={() => {}}
          />
        )
      })
      await flushUi()

      // No numeric divisions input (D1)
      expect(container.querySelector('input[aria-label="Divisions"]')).toBeNull()
      const starsBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Stars')
      )
      expect(starsBtn).toBeDefined()
      await act(async () => {
        starsBtn?.click()
      })
      expect(onChangePart).toHaveBeenCalledWith(
        expect.objectContaining({
          config: expect.objectContaining({
            display: 'stars',
            divisions: getFixedScaleDivisions('stars'),
          }),
        })
      )

      // Library Single/Multi toggle + inline add new library (D2, D3)
      await act(async () => {
        root.render(
          <PartSheet
            isOpen={true}
            part={libPart}
            partNumberInQuestion={2}
            question={question}
            hasOtherCorePartsInQuestion={true}
            candidateShowWhenParts={[]}
            libraries={[{ id: 'lib1', name: 'Tags', createdAt: 0, updatedAt: 0 }]}
            itemsByLibrary={{}}
            cycleModuleEnabled={false}
            trackingExtrasEnabled={false}
            onOpenLibraryManager={() => {}}
            onCreateLibrary={onCreateLibrary}
            onChange={onChangePart}
            onDelete={() => {}}
            onClose={() => {}}
          />
        )
      })
      await flushUi()

      const modeBtn = container.querySelector('button[aria-label="Selection mode: Single"]')
      expect(modeBtn?.textContent).toBe('Single')
      await act(async () => {
        ;(modeBtn as HTMLButtonElement).click()
      })
      expect(onChangePart).toHaveBeenCalledWith(
        expect.objectContaining({
          config: expect.objectContaining({ multi: true }),
        })
      )

      const libSelect = container.querySelector('select[aria-label="Library"]') as HTMLSelectElement
      expect(
        Array.from(libSelect.options).some((o) => o.value === '__create_new__')
      ).toBe(true)

      // QuestionSheet visual icon grid instead of text select (D5)
      await act(async () => {
        root.render(
          <QuestionSheet
            isOpen={true}
            question={question}
            candidateShowWhenParts={[]}
            libraries={[]}
            itemsByLibrary={{}}
            cycleModuleEnabled={false}
            onChange={onChangeQuestion}
            onBulkUpdateParts={() => {}}
            onDelete={() => {}}
            onClose={() => {}}
          />
        )
      })
      await flushUi()
      expect(container.querySelector('select[aria-label="Question icon"]')).toBeNull()
      const iconToggle = container.querySelector('button[aria-label="Question icon"]')
      await act(async () => {
        ;(iconToggle as HTMLButtonElement).click()
      })
      const heartOpt = container.querySelector('button[role="option"][aria-label="Heart"]')
      expect(heartOpt).not.toBeNull()
      await act(async () => {
        ;(heartOpt as HTMLButtonElement).click()
      })
      expect(onChangeQuestion).toHaveBeenCalledWith(expect.objectContaining({ icon: 'Heart' }))
    } finally {
      await act(async () => {
        root.unmount()
      })
      container.remove()
    }
  })

  it('tracks Undo and Redo across Form Editor draft mutations (D8)', async () => {
    const now = Date.now()
    await db.sections.put({
      id: 'sec1',
      name: 'Night',
      icon: 'Moon',
      order: 0,
      validFrom: '2026-11-01',
      createdAt: now,
      updatedAt: now,
    })

    const latestRef: { current: ReturnType<typeof useFormEditorDraft> | null } = { current: null }
    const Harness: React.FC = () => {
      latestRef.current = useFormEditorDraft(true, () => {})
      return null
    }

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(<Harness />)
      })
      await flushUi(80)

      expect(latestRef.current?.loading).toBe(false)
      expect(latestRef.current?.canUndo).toBe(false)
      expect(latestRef.current?.draft.questions).toHaveLength(0)

      await act(async () => {
        latestRef.current?.addQuestion('sec1', 'First')
      })
      expect(latestRef.current?.draft.questions).toHaveLength(1)
      expect(latestRef.current?.canUndo).toBe(true)

      await act(async () => {
        latestRef.current?.undo()
      })
      expect(latestRef.current?.draft.questions).toHaveLength(0)
      expect(latestRef.current?.canUndo).toBe(false)
      expect(latestRef.current?.canRedo).toBe(true)

      await act(async () => {
        latestRef.current?.redo()
      })
      expect(latestRef.current?.draft.questions).toHaveLength(1)
      expect(latestRef.current?.canRedo).toBe(false)
    } finally {
      await act(async () => {
        root.unmount()
      })
      container.remove()
    }
  })
})
