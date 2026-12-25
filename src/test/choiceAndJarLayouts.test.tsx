// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, createRef } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { db } from '../data/db'
import { AnswerRepository, DraftRepository, EntryRepository, StudioRepository } from '../data/repositories'
import { TRINKET_SHAPES, type Qubit, type Trinket } from '../data/types'
import { DEFAULT_APP_SETTINGS } from '../core/settings'
import { DEFAULT_THEME_ID } from '../themes/registry'
import { useStudioDraft } from '../ui/studio/useStudioDraft'
import { deriveDefaultTrinketShape } from '../core/appIconShape'
import {
  buildChoiceInheritedValues,
  findChoiceTitleValidationError,
  reorderQubitsWithChoiceBlock,
  resolveChoiceGroupSelection,
} from '../core/choiceGroup'
import { validateEntryFields } from '../core/entryValidation'
import { logicalDateFromBoundary } from '../core/logicalDay'
import { commitStudioDraft, computeStudioDiff, type StudioSnapshot } from '../ui/studio/studioDraftEngine'
import { TrinketShapeTile } from '../ui/components/TrinketShapeTile'
import { PreferenceTimeInput } from '../ui/components/PreferenceTimeInput'
import { JarFormView, type JarFormViewHandle } from '../ui/screens/JarFormView'
import { JarModal } from '../ui/screens/JarModal'
import { EntriesModal } from '../ui/screens/EntriesModal'
import { EntryModal } from '../ui/screens/EntryModal'
import { JarEditorModal } from '../ui/studio/JarEditorModal'
import { QubitSheet } from '../ui/studio/QubitSheet'
import { ChoiceGroupWidget } from '../ui/widgets/ChoiceGroupWidget'
import { TrinketSheet } from '../ui/studio/TrinketSheet'
import { StudioScreen } from '../ui/studio/StudioScreen'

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
    await flushUi(35)
  }
  const finalVal = fn()
  if (!finalVal) {
    throw new Error(`Timed out after ${timeoutMs}ms waiting for UI condition`)
  }
  return finalVal
}

describe('Check-in vs Moments Jars, Form UX, Choice Groups, Trinket Shapes & Studio Controls', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it('enforces Check-in invariants across updateJar, updateTrinket, and commitStudioDraft', async () => {
    const repo = new StudioRepository()
    const momentsJar = await repo.createJar({ title: 'Moments', layout: 'tiles' })
    const formJar = await repo.createJar({ title: 'Check-in', layout: 'form' })

    const trMoment = await repo.createTrinket({
      jarId: momentsJar.id,
      title: 'Moment',
      pinToCapture: true,
    })
    const trPinned = await repo.createTrinket({
      jarId: momentsJar.id,
      title: 'Walk',
      pinToCapture: true,
    })
    await repo.updateTrinket(trMoment.id, { children: [trPinned.id] })

    // 1. Moving trPinned into formJar clears pinToCapture & removes it from trMoment.children
    const moved = await repo.updateTrinket(trPinned.id, {
      jarId: formJar.id,
      children: [trPinned.id],
    })
    expect(moved.pinToCapture).toBe(false)
    expect(moved.children).toEqual([])
    expect((await repo.getTrinketById(trMoment.id))?.children).toEqual([])

    // 2. Switching momentsJar -> Check-in clears trMoment.pinToCapture & removes from other parents
    const extraMoments = await repo.createJar({ title: 'Extra', layout: 'tiles' })
    const parentInExtra = await repo.createTrinket({
      jarId: extraMoments.id,
      title: 'Day Note',
      children: [trMoment.id],
    })
    await repo.updateJar(momentsJar.id, { layout: 'form' })
    expect((await repo.getTrinketById(trMoment.id))?.pinToCapture).toBe(false)
    expect((await repo.getTrinketById(parentInExtra.id))?.children).toEqual([])

    // 3. commitStudioDraft enforces Check-in pinToCapture=false and omits Check-in children
    const jars = await repo.getJars()
    const trinkets = await repo.getTrinkets()
    const qubits = await repo.getQubits()
    const original: StudioSnapshot = { jars, trinkets, qubits }
    const draft: StudioSnapshot = {
      jars: structuredClone(jars),
      trinkets: trinkets.map((t) =>
        t.id === trPinned.id
          ? { ...t, pinToCapture: true, children: [trMoment.id] }
          : t.id === parentInExtra.id
            ? { ...t, children: [trPinned.id] }
            : structuredClone(t)
      ),
      qubits: structuredClone(qubits),
    }
    await commitStudioDraft(original, draft, '2026-12-24')
    expect((await repo.getTrinketById(trPinned.id))?.pinToCapture).toBe(false)
    expect((await repo.getTrinketById(trPinned.id))?.children).toEqual([])
    expect((await repo.getTrinketById(parentInExtra.id))?.children).toEqual([])
  })

  it('JarFormView hides "Entry n of m" and arrows for <=1 card, shows subtle "+" button, and surfaces conflict prompt when updated outside form', async () => {
    const repo = new StudioRepository()
    const entryRepo = new EntryRepository()
    const answerRepo = new AnswerRepository()
    const jar = await repo.createJar({ title: 'Journal', layout: 'form', validFrom: '2026-12-01' })
    const trRepeat = await repo.createTrinket({
      jarId: jar.id,
      title: 'Water',
      repeats: true,
      validFrom: '2026-12-01',
    })
    const trSingle = await repo.createTrinket({
      jarId: jar.id,
      title: 'Sleep',
      repeats: false,
      validFrom: '2026-12-01',
    })
    const qNote = await repo.createQubit({
      trinketId: trSingle.id,
      kind: 'text',
      title: 'Sleep note',
      validFrom: '2026-12-01',
    })

    const date = '2026-12-20'
    // Seed 1 repeating entry so trRepeat starts with 1 card
    await entryRepo.createEntry({ date, trinketId: trRepeat.id })

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const handleRef = createRef<JarFormViewHandle>()

    try {
      await act(async () => {
        root.render(
          <JarFormView
            jar={jar}
            date={date}
            showWhenCtx={{ date, dayStartsAt: '03:00' }}
            onDirtyChange={() => {}}
            handleRef={handleRef}
          />
        )
      })
      await waitFor(() => container.textContent?.includes('Sleep note'))

      // <= 1 repeating card -> NO "Entry 1 of 1", NO prev/next arrows, YES "Add another entry" "+" button
      expect(container.textContent).not.toContain('Entry 1 of 1')
      expect(container.querySelector('button[aria-label="Previous Water"]')).toBeNull()
      expect(container.querySelector('button[aria-label="Next Water"]')).toBeNull()
      const addAnother = container.querySelector('button[aria-label="Add another entry"]') as HTMLButtonElement | null
      expect(addAnother).not.toBeNull()

      // Clicking "+" creates card 2 -> now "Entry 2 of 2" and prev/next arrows appear
      await act(async () => {
        addAnother!.click()
      })
      await waitFor(() => container.textContent?.includes('Entry 2 of 2'))
      expect(container.querySelector('button[aria-label="Previous Water"]')).not.toBeNull()
      expect(container.querySelector('button[aria-label="Next Water"]')).not.toBeNull()

      // Type into unlinked non-repeating Sleep draft card while another screen saves a Sleep entry
      const sleepInput = container.querySelector('textarea') ?? container.querySelector('input[type="text"]')
      expect(sleepInput).not.toBeNull()
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(
          sleepInput instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype,
          'value'
        )?.set
        setter?.call(sleepInput, 'My draft note')
        sleepInput!.dispatchEvent(new Event('input', { bubbles: true }))
        sleepInput!.dispatchEvent(new Event('change', { bubbles: true }))
      })

      const externalEntry = await entryRepo.createEntry({ date, trinketId: trSingle.id })
      await answerRepo.setAnswer(externalEntry.id, qNote.id, 'External saved note')

      let saveResult = true
      await act(async () => {
        saveResult = (await handleRef.current?.saveJar()) ?? true
      })
      expect(saveResult).toBe(false)

      const dialog = await waitFor(() =>
        container.querySelector('[aria-label="Entry updated outside form"]')
      )!
      expect(dialog.textContent).toContain('Keep my version')
      expect(dialog.textContent).toContain('Use the saved one')

      const keepBtn = Array.from(dialog.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Keep my version')
      ) as HTMLButtonElement
      await act(async () => {
        keepBtn.click()
      })
      await waitFor(() => !container.querySelector('[aria-label="Entry updated outside form"]'))

      const updatedAnsList = await answerRepo.getAnswersForEntry(externalEntry.id)
      const updatedAns = updatedAnsList.find((a) => a.qubitId === qNote.id)
      expect(updatedAns?.value).toBe('My draft note')
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('Choice group supports single re-tap clear to undefined, core validation, contiguous drag reorder, segmented rows, and single diff line', async () => {
    const repo = new StudioRepository()
    const entryRepo = new EntryRepository()
    const answerRepo = new AnswerRepository()
    const jar = await repo.createJar({ title: 'Daily', layout: 'tiles' })
    const trinket = await repo.createTrinket({ jarId: jar.id, title: 'Drink' })
    const group = await repo.createChoiceGroup({
      trinketId: trinket.id,
      groupTitle: 'Beverage',
      mode: 'single',
      level: 'core',
      options: [{ title: 'Coffee' }, { title: 'Tea' }],
    })
    const followUp = await repo.createQubit({
      trinketId: trinket.id,
      kind: 'text',
      title: 'Note',
      level: 'extra',
      showWhen: { answer: { qubitId: group[0].id, op: 'truthy' } },
    })

    // 1. Core choice validation
    expect(
      validateEntryFields({
        trinket,
        visibleQubits: [...group, followUp],
        answers: {},
        rating: undefined,
      })
    ).not.toBeNull()
    expect(
      validateEntryFields({
        trinket,
        visibleQubits: [...group, followUp],
        answers: { [group[0].id]: false, [group[1].id]: false },
        rating: undefined,
      })
    ).not.toBeNull()
    expect(
      validateEntryFields({
        trinket,
        visibleQubits: [...group, followUp],
        answers: { [group[0].id]: true, [group[1].id]: false },
        rating: undefined,
      })
    ).toBeNull()

    // 2. EntryModal single mode select & re-tap clear -> undefined (plus conditional follow-up visibility)
    const today = logicalDateFromBoundary(new Date(), '03:00')
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <EntryModal
            isOpen
            date={today}
            trinketId={trinket.id}
            showWhenCtx={{ date: today, dayStartsAt: '03:00' }}
            onClose={() => {}}
          />
        )
      })
      const coffeeBtn = await waitFor(() =>
        Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.includes('Coffee'))
      )
      await act(async () => {
        coffeeBtn.click()
      })
      await waitFor(() => container.textContent?.includes('Note'))
      const teaBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Tea')
      )!
      expect(coffeeBtn.getAttribute('aria-checked')).toBe('true')
      expect(teaBtn.getAttribute('aria-checked')).toBe('false')

      // Re-tap Coffee -> clears all options (undefined) & hides follow-up
      await act(async () => {
        coffeeBtn.click()
      })
      await flushUi()
      expect(coffeeBtn.getAttribute('aria-checked')).toBe('false')
      expect(teaBtn.getAttribute('aria-checked')).toBe('false')
      expect(container.textContent).not.toContain('Note')

      // Cannot save cleared core choice group
      const saveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.trim() === 'Save'
      ) as HTMLButtonElement
      await act(async () => {
        saveBtn.click()
      })
      await flushUi()
      expect(await entryRepo.getEntriesForDate(today)).toHaveLength(0)

      // Pick Coffee and Save -> DB gets true/false explicitly
      await act(async () => {
        coffeeBtn.click()
      })
      await flushUi()
      await act(async () => {
        saveBtn.click()
      })
      const entries = await waitFor(async () => {
        const list = await entryRepo.getEntriesForDate(today)
        return list.length === 1 ? list : null
      })
      const savedAnswers = await answerRepo.getAnswersForEntry(entries![0].id)
      expect(savedAnswers.find((a) => a.qubitId === group[0].id)?.value).toBe(true)
      expect(savedAnswers.find((a) => a.qubitId === group[1].id)?.value).toBe(false)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }

    // 3. Contiguous drag reorder & single group-level diff line
    const reordered = reorderQubitsWithChoiceBlock(
      [group[0], group[1], followUp],
      `choice:${group[0].config && 'choice' in group[0].config ? (group[0].config as { choice: { groupId: string } }).choice.groupId : ''}`,
      `qubit:${followUp.id}`
    )
    expect(reordered).toEqual([followUp.id, group[0].id, group[1].id])

    const origSnap: StudioSnapshot = {
      jars: [jar],
      trinkets: [trinket],
      qubits: [followUp],
    }
    const nextSnap: StudioSnapshot = {
      jars: [jar],
      trinkets: [trinket],
      qubits: [followUp, group[0], group[1]],
    }
    const diff = computeStudioDiff(origSnap, nextSnap, '2026-12-24')
    const choiceLines = diff.summaryLines.filter((l) => l.includes('Beverage'))
    expect(choiceLines).toHaveLength(1)

    // 4. QubitSheet renders drag-to-reorder handles and up/down controls for choice options
    const reorderSpy = vi.fn()
    const sheetContainer = document.createElement('div')
    document.body.appendChild(sheetContainer)
    const sheetRoot = createRoot(sheetContainer)
    try {
      await act(async () => {
        sheetRoot.render(
          <QubitSheet
            isOpen
            qubit={group[0]}
            originalQubit={group[0]}
            meaningConflictReason={null}
            trinket={trinket}
            sameTrinketQubits={[group[0], group[1], followUp]}
            libraries={[]}
            itemsByLibrary={{}}
            cycleModuleEnabled={false}
            onOpenLibraryManager={() => {}}
            onCreateLibrary={async () => null}
            onChange={() => {}}
            onRetire={() => {}}
            onUpdateChoiceGroup={() => {}}
            onReorderChoiceOptions={reorderSpy}
            onClose={() => {}}
          />
        )
      })
      const dragCoffee = sheetContainer.querySelector(
        'button[aria-label="Drag option Coffee"]'
      ) as HTMLButtonElement | null
      const dragTea = sheetContainer.querySelector(
        'button[aria-label="Drag option Tea"]'
      ) as HTMLButtonElement | null
      expect(dragCoffee).toBeTruthy()
      expect(dragTea).toBeTruthy()

      const moveTeaUp = sheetContainer.querySelector(
        'button[aria-label="Move Tea up"]'
      ) as HTMLButtonElement
      await act(async () => {
        moveTeaUp.click()
      })
      expect(reorderSpy).toHaveBeenCalledWith(
        (group[0].config as { choice: { groupId: string } }).choice.groupId,
        [group[1].id, group[0].id]
      )
    } finally {
      await act(async () => sheetRoot.unmount())
      sheetContainer.remove()
    }

    // 5. ChoiceGroupWidget renders 1 connected row for <=5 options and 2 equal split rows for >5 options
    const sixOptsGroup = await repo.createChoiceGroup({
      trinketId: trinket.id,
      groupTitle: 'Weather',
      mode: 'multi',
      level: 'extra',
      options: [
        { title: 'Sunny' },
        { title: 'Cloudy' },
        { title: 'Rainy' },
        { title: 'Windy' },
        { title: 'Stormy' },
        { title: 'Humid' },
      ],
    })
    const sevenOptsGroup = await repo.createChoiceGroup({
      trinketId: trinket.id,
      groupTitle: 'Activity',
      mode: 'multi',
      level: 'extra',
      options: [
        { title: 'Run' },
        { title: 'Walk' },
        { title: 'Cycle' },
        { title: 'Swim' },
        { title: 'Yoga' },
        { title: 'Read' },
        { title: 'Cook' },
      ],
    })
    const choiceWidgetEl = document.createElement('div')
    document.body.appendChild(choiceWidgetEl)
    const choiceWidgetRoot = createRoot(choiceWidgetEl)
    try {
      await act(async () => {
        choiceWidgetRoot.render(
          <div>
            <ChoiceGroupWidget
              meta={(group[0].config as { choice: { groupId: string; groupTitle: string; mode: 'single'; display: 'row' } }).choice}
              options={group}
              answers={{}}
              onBatchChange={() => {}}
            />
            <ChoiceGroupWidget
              meta={(sixOptsGroup[0].config as { choice: { groupId: string; groupTitle: string; mode: 'multi'; display: 'row' } }).choice}
              options={sixOptsGroup}
              answers={{}}
              onBatchChange={() => {}}
            />
            <ChoiceGroupWidget
              meta={(sevenOptsGroup[0].config as { choice: { groupId: string; groupTitle: string; mode: 'multi'; display: 'row' } }).choice}
              options={sevenOptsGroup}
              answers={{}}
              onBatchChange={() => {}}
            />
          </div>
        )
      })
      const r2 = choiceWidgetEl.querySelector('[aria-label="Beverage"]')!
      expect(r2.querySelectorAll('[data-choice-row]')).toHaveLength(1)
      expect(r2.querySelectorAll('[data-choice-row="0"] button')).toHaveLength(2)

      const r6 = choiceWidgetEl.querySelector('[aria-label="Weather"]')!
      expect(r6.querySelectorAll('[data-choice-row]')).toHaveLength(2)
      expect(r6.querySelectorAll('[data-choice-row="0"] button')).toHaveLength(3)
      expect(r6.querySelectorAll('[data-choice-row="1"] button')).toHaveLength(3)

      const r7 = choiceWidgetEl.querySelector('[aria-label="Activity"]')!
      expect(r7.querySelectorAll('[data-choice-row]')).toHaveLength(2)
      expect(r7.querySelectorAll('[data-choice-row="0"] button')).toHaveLength(4)
      expect(r7.querySelectorAll('[data-choice-row="1"] button')).toHaveLength(3)
    } finally {
      await act(async () => choiceWidgetRoot.unmount())
      choiceWidgetEl.remove()
    }
  })

  it('renders all 16 shapes, derives deterministic shape from ID when omitted, and removes trinket color picker', () => {
    expect(TRINKET_SHAPES).toHaveLength(16)
    const firstRender = deriveDefaultTrinketShape('trinket_alpha_123')
    expect(TRINKET_SHAPES).toContain(firstRender)
    expect(deriveDefaultTrinketShape('trinket_alpha_123')).toBe(firstRender)

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      act(() => {
        root.render(
          <div>
            {TRINKET_SHAPES.map((shape) => (
              <TrinketShapeTile key={shape} shape={shape} color="rose" previewOnly />
            ))}
          </div>
        )
      })
      expect(container.querySelectorAll('svg')).toHaveLength(16)

      const mockTrinket: Trinket = {
        id: 't1',
        jarId: 'j1',
        title: 'Mood',
        order: 1,
        repeats: true,
        label: { mode: 'none' },
        rating: { mode: 'none' },
        children: [],
        suggestOnTag: false,
        validFrom: '2026-12-01',
        validTo: null,
        createdAt: 1,
        updatedAt: 1,
      }
      act(() => {
        root.render(
          <TrinketSheet
            isOpen
            trinket={mockTrinket}
            jars={[
              {
                id: 'j1',
                title: 'Daily',
                icon: 'Sun',
                color: 'teal',
                order: 1,
                layout: 'tiles',
                validFrom: '2026-12-01',
                validTo: null,
                createdAt: 1,
                updatedAt: 1,
              },
            ]}
            allTrinkets={[mockTrinket]}
            libraries={[]}
            itemsByLibrary={{}}
            pinnedCountOtherThanCurrent={0}
            cycleModuleEnabled={false}
            onChange={() => {}}
            onRetire={() => {}}
            onClose={() => {}}
          />
        )
      })
      expect(container.querySelector('button[aria-label^="Trinket color"]')).toBeNull()
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('QubitSheet hides flags/Daily summary/ShowWhen under Advanced, PreferenceTimeInput restricts dayStartsAt to 12-5 AM, random creation avoids duplicates, and centered modal discards on Close', async () => {
    const repo = new StudioRepository()
    const j1 = await repo.createJar({ title: 'Jar 1' })
    const j2 = await repo.createJar({ title: 'Jar 2' })
    expect(j1.color).not.toBe(j2.color)

    const t1 = await repo.createTrinket({ jarId: j1.id, title: 'T1' })
    const t2 = await repo.createTrinket({ jarId: j1.id, title: 'T2' })
    expect(t1.shape).toBeTruthy()
    expect(t2.shape).toBeTruthy()
    expect(t1.shape === t2.shape && t1.icon === t2.icon).toBe(false)

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      // 1. QubitSheet hides Daily summary, Inherit, Show in calendar inside Advanced settings
      const numQ: Qubit = {
        id: 'q-num',
        trinketId: t1.id,
        kind: 'number',
        title: 'Steps',
        order: 1,
        level: 'extra',
        config: { unit: 'steps', aggregate: 'sum' },
        inherit: false,
        validFrom: '2026-12-01',
        validTo: null,
        createdAt: 1,
        updatedAt: 1,
      }
      act(() => {
        root.render(
          <QubitSheet
            isOpen
            qubit={numQ}
            originalQubit={numQ}
            meaningConflictReason={null}
            trinket={t1}
            sameTrinketQubits={[numQ]}
            libraries={[]}
            itemsByLibrary={{}}
            cycleModuleEnabled={false}
            onOpenLibraryManager={() => {}}
            onCreateLibrary={async () => null}
            onChange={() => {}}
            onRetire={() => {}}
            onClose={() => {}}
          />
        )
      })
      expect(container.textContent).not.toContain('Daily summary')
      expect(container.textContent).not.toContain('Show in calendar')
      expect(container.textContent).not.toContain('Inherit from parent')
      const advBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Advanced settings')
      ) as HTMLButtonElement
      act(() => advBtn.click())
      expect(container.textContent).toContain('Daily summary')
      expect(container.textContent).toContain('Show in calendar')
      expect(container.textContent).toContain('Inherit from parent')

      // 2. PreferenceTimeInput dayBoundaryMode: keeps out-of-range stored display, restricts hours 12-5 AM & locks 5 AM to :00
      let picked = ''
      act(() => {
        root.render(
          <PreferenceTimeInput
            ariaLabel="Day starts at"
            value="06:30"
            timeFormat="12h"
            dayBoundaryMode
            onChange={(v) => {
              picked = v
            }}
          />
        )
      })
      const trigger = container.querySelector('button[aria-label="Day starts at"]') as HTMLButtonElement
      expect(trigger.textContent).toContain('6:30 AM')
      act(() => trigger.click())
      const modalBtns = Array.from(container.querySelectorAll('button')).map((b) =>
        b.textContent?.trim()
      )
      expect(modalBtns).toContain('12 AM')
      expect(modalBtns).toContain('5 AM')
      expect(modalBtns).not.toContain('6 AM')
      expect(container.querySelector('select[aria-label="Exact minute"]')).toBeNull()

      const fiveAmBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '5 AM'
      ) as HTMLButtonElement
      act(() => fiveAmBtn.click())
      const min05Btn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === ':05'
      ) as HTMLButtonElement
      expect(min05Btn.disabled).toBe(true)
      const setBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Set time'
      ) as HTMLButtonElement
      await act(async () => setBtn.click())
      expect(picked).toBe('05:00')

      // 3. U2: StudioScreen Add jar opens centered dialog with Done; Close discards, Done keeps
      await act(async () => {
        root.render(<StudioScreen />)
      })
      const editBtn = await waitFor(() =>
        Array.from(container.querySelectorAll('button')).find(
          (b) =>
            b.getAttribute('aria-label')?.toLowerCase().includes('edit') ||
            b.textContent?.toLowerCase().includes('edit mode')
        ) ?? null
      )
      await act(async () => editBtn.click())
      const addJarBtn = await waitFor(() =>
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Add jar')
        ) as HTMLButtonElement | undefined
      )

      // Tap Add jar -> centered dialog opens -> close without Done -> discards
      await act(async () => addJarBtn.click())
      const dialog1 = await waitFor(() =>
        container.querySelector('[role="dialog"][aria-label^="New Jar"]')
      )
      expect(dialog1.textContent).toContain('Done')
      const closeBtn = dialog1.querySelector('button[data-icon-id="modal_close"]') as HTMLButtonElement
      await act(async () => closeBtn.click())
      await flushUi()
      expect(container.querySelectorAll('[role="tab"]')).toHaveLength(2)

      // Tap Add jar -> Done -> kept in draft (3 tabs)
      await act(async () => addJarBtn.click())
      const dialog2 = await waitFor(() =>
        container.querySelector('[role="dialog"][aria-label^="New Jar"]')
      )
      const doneBtn = Array.from(dialog2.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Done'
      ) as HTMLButtonElement
      await act(async () => doneBtn.click())
      await flushUi()
      expect(container.querySelectorAll('[role="tab"]')).toHaveLength(3)
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('Choice group: helpers, QubitSheet inherit/showOnCycle & empty title validation, inheritance display, and EntriesModal grouped read view', async () => {
    const repo = new StudioRepository()
    const entryRepo = new EntryRepository()
    const answerRepo = new AnswerRepository()
    const jar = await repo.createJar({ title: 'Moments', layout: 'tiles', validFrom: '2026-12-01' })
    const tr = await repo.createTrinket({
      jarId: jar.id,
      title: 'Drinks',
      repeats: true,
      validFrom: '2026-12-01',
    })
    const meta = { groupId: 'g_bev', groupTitle: 'Beverage', mode: 'single' as const, display: 'row' as const }
    const q1 = await repo.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Coffee',
      level: 'core',
      inherit: true,
      showOnCycle: false,
      config: { noOnSavedDay: true, choice: meta },
      validFrom: '2026-12-01',
    })
    const q2 = await repo.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Tea',
      level: 'core',
      inherit: true,
      showOnCycle: false,
      config: { noOnSavedDay: true, choice: meta },
      validFrom: '2026-12-01',
    })

    // 1. Helper coverage: resolveChoiceGroupSelection, buildChoiceInheritedValues, findChoiceTitleValidationError
    expect(resolveChoiceGroupSelection([q1, q2], (id) => (id === q2.id ? true : false))?.text).toBe('Tea')
    expect(resolveChoiceGroupSelection([q1, q2], () => false)).toBeNull()
    const inh = buildChoiceInheritedValues(
      [q1, q2],
      new Map([[q2.id, { value: true, inheritedFrom: { label: 'Parent Drinks' } }]])
    )
    expect(inh?.get(q2.id)?.label).toBe('Parent Drinks')
    expect(findChoiceTitleValidationError([q1, { ...q2, title: '   ' }])?.emptyOptionIds).toEqual([q2.id])
    expect(
      findChoiceTitleValidationError([{ ...q1, config: { noOnSavedDay: true, choice: { ...meta, groupTitle: ' ' } } }, q2])
        ?.emptyGroupTitle
    ).toBe(true)

    // commitStudioDraft rejects blank Choice titles
    const snap = { jars: [jar], trinkets: [tr], qubits: [q1, { ...q2, title: '' }] }
    await expect(commitStudioDraft({ jars: [jar], trinkets: [tr], qubits: [q1, q2] }, snap, '2026-12-20')).rejects.toThrow(
      /must have a title/i
    )

    // 2. QubitSheet exposes Inherit & Show in cycle page and alerts on blank Choice titles while keeping Done blocked
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      let doneCalled = 0
      const updatedPatches: Array<Record<string, unknown>> = []
      const blankQ2: Qubit = { ...q2, title: '' }
      act(() => {
        root.render(
          <QubitSheet
            isOpen
            variant="center"
            qubit={q1}
            originalQubit={q1}
            meaningConflictReason={null}
            trinket={tr}
            sameTrinketQubits={[q1, blankQ2]}
            libraries={[]}
            itemsByLibrary={{}}
            cycleModuleEnabled
            onOpenLibraryManager={() => {}}
            onCreateLibrary={async () => null}
            onChange={() => {}}
            onRetire={() => {}}
            onUpdateChoiceGroup={(_gId, p) => updatedPatches.push(p as Record<string, unknown>)}
            onUpdateChoiceOptionTitle={() => {}}
            onDone={() => {
              doneCalled++
            }}
            onClose={() => {}}
          />
        )
      })
      expect(container.querySelector('[role="alert"]')?.textContent).toContain('Beverage')
      const doneBtn = Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Done')!
      act(() => doneBtn.click())
      expect(doneCalled).toBe(0)

      // Open Advanced settings -> toggle Inherit from parent and Show in cycle page
      const advBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Advanced settings')
      )!
      act(() => advBtn.click())
      const cycleCb = Array.from(container.querySelectorAll('label')).find((l) =>
        l.textContent?.includes('Show in cycle page')
      )?.querySelector('input[type="checkbox"]') as HTMLInputElement
      expect(cycleCb).toBeTruthy()
      act(() => {
        cycleCb.click()
      })
      expect(updatedPatches.some((p) => p.showOnCycle === true)).toBe(true)

      // Single-select Choice exposes Unanswered & No (disallowing all-Yes); multi-select exposes all 3
      const unansweredGroup = container.querySelector('[aria-label="Unanswered on saved day"]')!
      expect(unansweredGroup.textContent).toContain('Unanswered')
      expect(unansweredGroup.textContent).toContain('No')
      expect(unansweredGroup.textContent).not.toContain('Yes')
      const unansBtn = Array.from(unansweredGroup.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Unanswered'
      )!
      act(() => {
        unansBtn.click()
      })
      expect(updatedPatches.some((p) => p.unansweredOnSavedDay === 'null')).toBe(true)

      const multiQ1: Qubit = { ...q1, config: { ...q1.config, choice: { ...meta, mode: 'multi' } } }
      act(() => {
        root.render(
          <QubitSheet
            isOpen
            variant="center"
            qubit={multiQ1}
            originalQubit={multiQ1}
            meaningConflictReason={null}
            trinket={tr}
            sameTrinketQubits={[multiQ1, q2]}
            libraries={[]}
            itemsByLibrary={{}}
            cycleModuleEnabled
            onOpenLibraryManager={() => {}}
            onCreateLibrary={async () => null}
            onChange={() => {}}
            onRetire={() => {}}
            onUpdateChoiceGroup={(_gId, p) => updatedPatches.push(p as Record<string, unknown>)}
            onUpdateChoiceOptionTitle={() => {}}
            onDone={() => {}}
            onClose={() => {}}
          />
        )
      })
      const multiGroup = container.querySelector('[aria-label="Unanswered on saved day"]')!
      expect(multiGroup.textContent).toContain('Yes')
      const yesDefaultBtn = Array.from(multiGroup.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Yes'
      )!
      act(() => {
        yesDefaultBtn.click()
      })
      expect(updatedPatches.some((p) => p.unansweredOnSavedDay === 'yes')).toBe(true)

      // 3. ChoiceGroupWidget shows inherited hint and EntriesModal renders grouped "Beverage: Tea" without Coffee: No
      act(() => {
        root.render(
          <ChoiceGroupWidget
            meta={meta}
            options={[q1, q2]}
            answers={{}}
            inheritedValues={inh}
            onBatchChange={() => {}}
          />
        )
      })
      expect(container.textContent).toContain('from Parent Drinks')
      const teaRadio = Array.from(container.querySelectorAll('[role="radio"]')).find((el) =>
        el.textContent?.includes('Tea')
      )
      expect(teaRadio?.getAttribute('aria-checked')).toBe('true')

      const entry = await entryRepo.createEntry({ date: '2026-12-20', trinketId: tr.id })
      await answerRepo.setAnswer(entry.id, q1.id, false)
      await answerRepo.setAnswer(entry.id, q2.id, true)
      await act(async () => {
        root.render(
          <EntriesModal
            isOpen
            date="2026-12-20"
            trinketId={tr.id}
            dayBoundaryMinutes={180}
            showWhenCtx={{ date: '2026-12-20', dayStartsAt: '03:00' }}
            onClose={() => {}}
            onOpenEntry={() => {}}
          />
        )
      })
      await waitFor(() => container.textContent?.includes('Beverage'))
      expect(container.textContent).toContain('Tea')
      expect(container.textContent).not.toContain('Coffee')
    } finally {
      await act(async () => root.unmount())
      container.remove()
    }
  })

  it('reloads Check-in saved entries & Save draft on reopen, resumes non-repeatable draft in JarModal, and validates Studio defaults/JarEditorModal inline alerts', async () => {
    const studioRepo = new StudioRepository()
    const entryRepo = new EntryRepository()
    const answerRepo = new AnswerRepository()
    const draftRepo = new DraftRepository()

    expect(DEFAULT_THEME_ID).toBe('paper-journal')
    expect(DEFAULT_APP_SETTINGS.themeId).toBe('paper-journal')

    // 1. Check-in Jar: save -> reopen loads the exact saved entries/answers (not blank); Save draft -> reopen restores draft
    const checkInJar = await studioRepo.createJar({ title: 'Evening Check-in', layout: 'form', validFrom: '2026-12-01' })
    const nonRepeatTr = await studioRepo.createTrinket({
      jarId: checkInJar.id,
      title: 'Sleep',
      repeats: false,
      label: { mode: 'none' },
      rating: { mode: 'none' },
      validFrom: '2026-12-01',
    })
    const notesQ = await studioRepo.createQubit({
      trinketId: nonRepeatTr.id,
      kind: 'text',
      title: 'Sleep notes',
      level: 'extra',
      validFrom: '2026-12-01',
    })
    const repeatTr = await studioRepo.createTrinket({
      jarId: checkInJar.id,
      title: 'Water',
      repeats: true,
      label: { mode: 'none' },
      rating: { mode: 'none' },
      validFrom: '2026-12-01',
    })
    const cupsQ = await studioRepo.createQubit({
      trinketId: repeatTr.id,
      kind: 'number',
      title: 'Cups',
      level: 'extra',
      validFrom: '2026-12-01',
    })

    const savedSleep = await entryRepo.createEntry({ date: '2026-12-20', trinketId: nonRepeatTr.id })
    await answerRepo.setAnswer(savedSleep.id, notesQ.id, 'Slept well')
    const savedWater = await entryRepo.createEntry({ date: '2026-12-20', trinketId: repeatTr.id })
    await answerRepo.setAnswer(savedWater.id, cupsQ.id, 3)

    const formContainer = document.createElement('div')
    document.body.appendChild(formContainer)
    const formRoot = createRoot(formContainer)
    const handleRef = createRef<JarFormViewHandle | null>()
    try {
      await act(async () => {
        formRoot.render(
          <JarFormView
            jar={checkInJar}
            date="2026-12-20"
            showWhenCtx={{ date: '2026-12-20', dayStartsAt: '03:00' }}
            onDirtyChange={() => {}}
            handleRef={handleRef}
          />
        )
      })
      const sleepTextarea = await waitFor(
        () =>
          Array.from(formContainer.querySelectorAll('textarea')).find(
            (t) => t.value === 'Slept well'
          ) ?? null
      )
      expect(sleepTextarea.value).toBe('Slept well')
      const cupsInput = formContainer.querySelector('input[type="number"]') as HTMLInputElement
      expect(cupsInput.value).toBe('3')

      // Save as draft with edited answer, unmount, remount -> draft restores edited answer; Save clears draft and reloads saved entry
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
        setter.call(sleepTextarea, 'Slept even deeper')
        sleepTextarea.dispatchEvent(new Event('input', { bubbles: true }))
        sleepTextarea.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await act(async () => {
        await handleRef.current!.saveDraft()
      })
      const storedDraft = await draftRepo.getDraft(checkInJar.id, '2026-12-20')
      expect(storedDraft?.savedAsDraft).toBe(true)

      await act(async () => {
        formRoot.unmount()
      })
      const formRoot2 = createRoot(formContainer)
      try {
        await act(async () => {
          formRoot2.render(
            <JarFormView
              jar={checkInJar}
              date="2026-12-20"
              showWhenCtx={{ date: '2026-12-20', dayStartsAt: '03:00' }}
              onDirtyChange={() => {}}
              handleRef={handleRef}
            />
          )
        })
        await waitFor(
          () =>
            Array.from(formContainer.querySelectorAll('textarea')).find(
              (t) => t.value === 'Slept even deeper'
            ) ?? null
        )
        await act(async () => {
          expect(await handleRef.current!.saveJar()).toBe(true)
        })
        expect(await draftRepo.getDraft(checkInJar.id, '2026-12-20')).toBeUndefined()
        const afterSaveEntries = await entryRepo.getEntriesForDate('2026-12-20')
        expect(afterSaveEntries.filter((e) => !e.deletedAt && e.trinketId === nonRepeatTr.id)).toHaveLength(1)
        expect(afterSaveEntries[0]?.id).toBe(savedSleep.id)
      } finally {
        await act(async () => formRoot2.unmount())
      }
    } finally {
      formContainer.remove()
    }

    // 2. Non-repeatable trinket with entry in Drafts opens that draft on tile click in JarModal
    const momentsJar = await studioRepo.createJar({ title: 'Moments', layout: 'tiles', validFrom: '2026-12-01' })
    const moodTr = await studioRepo.createTrinket({
      jarId: momentsJar.id,
      title: 'Evening Mood',
      repeats: false,
      label: { mode: 'none' },
      rating: { mode: 'none' },
      validFrom: '2026-12-01',
    })
    const moodQ = await studioRepo.createQubit({
      trinketId: moodTr.id,
      kind: 'text',
      title: 'Thought',
      level: 'extra',
      validFrom: '2026-12-01',
    })
    await draftRepo.saveEntryDraft({
      draftId: 'nr_draft_1',
      date: '2026-12-20',
      trinketId: moodTr.id,
      node: {
        localId: 'n_nr_1',
        trinketId: moodTr.id,
        starred: false,
        labelText: '',
        labelItemId: '',
        answers: { [moodQ.id]: 'Resume me from draft' },
        linksToAdd: [],
        children: [],
      },
      updatedAt: Date.now(),
    })

    const jmContainer = document.createElement('div')
    document.body.appendChild(jmContainer)
    const jmRoot = createRoot(jmContainer)
    try {
      await act(async () => {
        jmRoot.render(
          <JarModal
            isOpen
            jarId={momentsJar.id}
            date="2026-12-20"
            dayBoundaryMinutes={180}
            showWhenCtx={{ date: '2026-12-20', dayStartsAt: '03:00' }}
            onClose={() => {}}
          />
        )
      })
      const tileBtn = await waitFor(
        () =>
          Array.from(jmContainer.querySelectorAll('button')).find((b) =>
            b.textContent?.includes('Evening Mood')
          ) ?? null
      )
      expect(tileBtn.textContent).toContain('Draft')
      await act(async () => {
        tileBtn.click()
      })
      await waitFor(
        () =>
          Boolean(
            Array.from(jmContainer.querySelectorAll('input, textarea')).find(
              (el) => (el as HTMLInputElement).value === 'Resume me from draft'
            ) || jmContainer.textContent?.includes('Resume me from draft')
          )
      )
    } finally {
      await act(async () => jmRoot.unmount())
      jmContainer.remove()
    }

    // 3. JarEditorModal: compact toggle + info popover + inline orange alert (no modal popup) & new qubit default 'extra'
    const jeContainer = document.createElement('div')
    document.body.appendChild(jeContainer)
    const jeRoot = createRoot(jeContainer)
    let latestLayout = momentsJar.layout
    try {
      await act(async () => {
        jeRoot.render(
          <JarEditorModal
            isOpen
            jar={{ ...momentsJar, layout: 'form' }}
            originalJar={momentsJar}
            showCycleOption={false}
            onChange={(_id, patch) => {
              latestLayout = patch.layout
            }}
            onClose={() => {}}
          />
        )
      })
      const alertEl = jeContainer.querySelector('[role="alert"]')
      expect(alertEl?.textContent).toContain('On Save:')
      const infoBtn = jeContainer.querySelector('button[aria-label="Explain Moments vs Check-in jars"]') as HTMLButtonElement
      expect(jeContainer.textContent).not.toContain('stacked form')
      await act(async () => {
        infoBtn.click()
      })
      expect(jeContainer.textContent).toContain('stacked form')
      const revertBtn = Array.from(jeContainer.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Revert'
      )!
      await act(async () => {
        revertBtn.click()
      })
      expect(latestLayout).toBe('tiles')
    } finally {
      await act(async () => jeRoot.unmount())
      jeContainer.remove()
    }

    const diff = computeStudioDiff(
      { jars: [momentsJar], trinkets: [moodTr], qubits: [moodQ] },
      { jars: [{ ...momentsJar, layout: 'form' }], trinkets: [moodTr], qubits: [moodQ] },
      '2026-12-20'
    )
    expect(diff.jarLayoutWarnings?.length).toBe(1)

    const draftProbeContainer = document.createElement('div')
    document.body.appendChild(draftProbeContainer)
    const probeRoot = createRoot(draftProbeContainer)
    let draftHook: ReturnType<typeof useStudioDraft> | null = null
    function DraftProbe() {
      const api = useStudioDraft()
      draftHook = api
      return null
    }
    try {
      await act(async () => {
        probeRoot.render(<DraftProbe />)
      })
      await waitFor(() => (draftHook && !draftHook.loading ? true : null))
      let createdQubitId: string | undefined
      act(() => {
        createdQubitId = draftHook!.createQubit(moodTr.id, 'number').id
      })
      const createdQ = draftHook!.present.qubits.find((q: Qubit) => q.id === createdQubitId)
      expect(createdQ?.level).toBe('extra')
    } finally {
      await act(async () => probeRoot.unmount())
      draftProbeContainer.remove()
    }
  })
})
