// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { db } from '../data/db'
import { AnswerRepository, ChapterRepository, DraftRepository, EntryRepository, LibraryRepository, StudioRepository } from '../data/repositories'
import { DEFAULT_APP_SETTINGS } from '../core/settings'
import { logicalDateFromBoundary } from '../core/logicalDay'
import { HomeScreen } from '../ui/screens/HomeScreen'
import { JarModal } from '../ui/screens/JarModal'
import { EntryModal } from '../ui/screens/EntryModal'
import { EntriesModal } from '../ui/screens/EntriesModal'
import { NumberWidget } from '../ui/widgets/NumberWidget'
import { ScaleWidget } from '../ui/widgets/ScaleWidget'
import { TimeRangeWidget } from '../ui/widgets/TimeRangeWidget'
import { MediaWidget } from '../ui/widgets/MediaWidget'
import { ShowWhenEditor } from '../ui/studio/ShowWhenEditor'
import { StudioScreen } from '../ui/studio/StudioScreen'
import { SearchableLibrarySelect } from '../ui/widgets/SearchableLibrarySelect'
import { QuickCaptureSheet } from '../ui/capture/QuickCaptureSheet'
import { StorybookSettingsCard } from '../ui/settings/StorybookSettingsCard'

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

describe('Phase 1 UI Flows: V2 Layout over V3 Studio, Jars, Layered Entries & Widgets', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
    await db.refreshChapterGuardCache()
    await new LibraryRepository().ensureWordsLibrary()
  })

  it('HomeScreen renders App Icon jars, dims inactive showWhen jars, and opens JarModal pop-up', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const onOpenStudio = vi.fn()

    try {
      await act(async () => {
        root.render(
          <HomeScreen appSettings={DEFAULT_APP_SETTINGS} onOpenStudio={onOpenStudio} />
        )
      })
      await waitFor(() => container.textContent?.includes('Start your Studio'))

      const studioRepo = new StudioRepository()
      await studioRepo.createJar({ title: 'Daily', color: 'sage', icon: 'Sun' })
      await studioRepo.createJar({
        title: 'Special',
        color: 'lavender',
        icon: 'Star',
        showWhen: { date: '2000-01-01' },
      })

      await act(async () => {
        root.render(
          <HomeScreen
            key="reload"
            appSettings={DEFAULT_APP_SETTINGS}
            onOpenStudio={onOpenStudio}
          />
        )
      })

      const specialBtn = await waitFor(() =>
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Special')
        )
      )
      expect(specialBtn.className).toContain('opacity-45')

      await act(async () => {
        specialBtn.click()
      })
      await waitFor(() => container.textContent?.includes('outside its active schedule'))

      const closePromptBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Close'
      )!
      await act(async () => {
        closePromptBtn.click()
      })

      const dailyBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.trim() === 'Daily'
      )!
      await act(async () => {
        dailyBtn.click()
      })
      const modal = await waitFor(() =>
        container.querySelector('[role="dialog"][aria-label="Daily jar modal"]')
      )
      expect(modal).not.toBeNull()
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  }, 15_000)

  it('JarModal auto-saves Form View drafts, warns on dirty exit, displays jar description, and blocks unfilled core fields', async () => {
    const todayDate = logicalDateFromBoundary(new Date(), '03:00')
    const studioRepo = new StudioRepository()
    const jar = await studioRepo.createJar({
      title: 'Habits',
      description: 'Daily hydration and vitals',
      color: 'mint',
      icon: 'Check',
      defaultView: 'form',
    })
    const trinket = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Water',
      shape: 'star',
      repeats: true,
    })
    const qubit = await studioRepo.createQubit({
      trinketId: trinket.id,
      kind: 'number',
      title: 'Cups',
      level: 'core',
      config: { unit: 'cups' },
    })

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const onClose = vi.fn()

    try {
      await act(async () => {
        root.render(
          <JarModal
            isOpen
            jarId={jar.id}
            date={todayDate}
            dayBoundaryMinutes={180}
            showWhenCtx={{ date: todayDate }}
            onClose={onClose}
            onSelectJar={() => {}}
          />
        )
      })

      await waitFor(() => container.textContent?.includes('Daily hydration and vitals'))

      // Clicking Save before filling core field blocks saving & pulses label
      const saveFooterBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Save'
      )!
      await act(async () => {
        saveFooterBtn.click()
      })
      await waitFor(() => container.textContent?.includes('Please fill core field "Cups"'))
      expect(container.querySelector('.core-label-nudge')).not.toBeNull()

      const input = await waitFor(
        () => container.querySelector('input[type="number"]') as HTMLInputElement | null
      )

      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
        setter.call(input, '3')
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })

      await waitFor(async () => undefined).catch(() => {})
      await flushUi(120)

      const draft = await new DraftRepository().getDraft(jar.id, todayDate)
      expect(draft?.entries.length).toBe(1)

      const exitBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Exit'
      )!
      await act(async () => {
        exitBtn.click()
      })
      await waitFor(() => container.textContent?.includes('Unsaved jar changes'))

      const saveChangesBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Save changes'
      )!
      await act(async () => {
        saveChangesBtn.click()
      })

      await waitFor(() => onClose.mock.calls.length > 0)
      expect(await new DraftRepository().getDraft(jar.id, todayDate)).toBeUndefined()
      const savedEntries = await new EntryRepository().getEntriesForTrinketAndDate(todayDate, trinket.id)
      expect(savedEntries).toHaveLength(1)
      const savedAns = await db.answers.where('entryId').equals(savedEntries[0].id).toArray()
      expect(savedAns.find((a) => a.qubitId === qubit.id)?.value).toBe(3)
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  }, 15_000)

  it('EntryModal renders sub-entries inline, blocks saving without required labels/ratings, and saves whole tree together', async () => {
    const studioRepo = new StudioRepository()
    const jar = await studioRepo.createJar({
      title: 'Moments',
      color: 'amber',
      icon: 'Sparkles',
      validFrom: '2026-12-01',
    })
    const parentTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Moment',
      repeats: true,
      label: { mode: 'text' },
      rating: { mode: 'scale', display: 'triangles' },
      validFrom: '2026-12-01',
    })
    const childTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Snack',
      repeats: true,
      label: { mode: 'text' },
      validFrom: '2026-12-01',
    })
    const loggedSingleTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Daily Check',
      repeats: false,
      validFrom: '2026-12-01',
    })
    await new EntryRepository().createEntry({ date: '2026-12-16', trinketId: loggedSingleTr.id })

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const onSaved = vi.fn()

    try {
      await act(async () => {
        root.render(
          <EntryModal
            isOpen
            date="2026-12-16"
            trinketId={parentTr.id}
            showWhenCtx={{ date: '2026-12-16' }}
            onClose={() => {}}
            onSaved={onSaved}
          />
        )
      })

      const nestBtn = await waitFor(
        () => container.querySelector('button[data-icon-id="entry_nest"]') as HTMLButtonElement | null
      )
      await act(async () => {
        nestBtn.click()
      })
      await waitFor(() => container.textContent?.includes('Snack'))
      expect(container.textContent).not.toContain('Daily Check')

      const snackPickBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Snack'
      )!
      await act(async () => {
        snackPickBtn.click()
      })
      // Inline sub-entry box renders right inside the modal without navigating away from parent
      await waitFor(() => container.textContent?.includes('Sub-entries (1)'))
      expect(container.textContent).not.toContain('Back to parent')

      // Save is blocked when parent label is missing
      const saveRootBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Save'
      )!
      await act(async () => {
        saveRootBtn.click()
      })
      await waitFor(() => container.textContent?.includes('Please fill in the label for "Moment"'))

      // Fill parent label + rating + child inline label
      const labelInputs = container.querySelectorAll('input[type="text"]') as NodeListOf<HTMLInputElement>
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      await act(async () => {
        setter.call(labelInputs[0], 'Coffee break')
        labelInputs[0].dispatchEvent(new Event('input', { bubbles: true }))
        labelInputs[0].dispatchEvent(new Event('change', { bubbles: true }))
        setter.call(labelInputs[1], 'Croissant')
        labelInputs[1].dispatchEvent(new Event('input', { bubbles: true }))
        labelInputs[1].dispatchEvent(new Event('change', { bubbles: true }))
      })
      const ratingBtn = container.querySelector('button[role="radio"]') as HTMLButtonElement
      await act(async () => {
        ratingBtn.click()
      })

      await act(async () => {
        saveRootBtn.click()
      })

      await waitFor(() => onSaved.mock.calls.length > 0)
      expect(onSaved).toHaveBeenCalledWith('Entry saved')
      const parentEntries = await new EntryRepository().getEntriesForTrinketAndDate('2026-12-16', parentTr.id)
      const childEntries = await new EntryRepository().getEntriesForTrinketAndDate('2026-12-16', childTr.id)
      expect(parentEntries).toHaveLength(1)
      expect(parentEntries[0].label).toEqual({ text: 'Coffee break' })
      expect(childEntries).toHaveLength(1)
      expect(childEntries[0].label).toEqual({ text: 'Croissant' })
      expect(childEntries[0].parentEntryId).toBe(parentEntries[0].id)
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  }, 15_000)

  it('Widgets: Triangles 7-step clears on second click, Number clears to undefined, TimeRange supports Point mode, Media enforces allows', async () => {
    const onNumChange = vi.fn()
    const onScaleChange = vi.fn()
    const onTimeChange = vi.fn()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <div>
            <NumberWidget label="Pages" value={12} config={{ unit: 'pp' }} onChange={onNumChange} />
            <ScaleWidget
              label="Vibe"
              value={10}
              config={{ display: 'triangles' }}
              onChange={onScaleChange}
            />
            <TimeRangeWidget
              label="Focus"
              value={{ start: '09:00', end: '09:00' }}
              config={{ mode: 'point', snapMinutes: 5 }}
              onChange={onTimeChange}
            />
            <MediaWidget
              label="Snap"
              value={undefined}
              config={{ allows: 'photo', maxSeconds: 30 }}
            />
          </div>
        )
      })
      await flushUi()

      // Number clear -> undefined
      const numInput = container.querySelector('input[type="number"][value="12"]') as HTMLInputElement
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
        setter.call(numInput, '')
        numInput.dispatchEvent(new Event('input', { bubbles: true }))
        numInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(onNumChange).toHaveBeenCalledWith(undefined)

      // Triangles 7th step already selected (=10) -> tapping clears to undefined
      const radioButtons = container.querySelectorAll('button[role="radio"]')
      const step7Btn = radioButtons[6] as HTMLButtonElement
      await act(async () => {
        step7Btn.click()
      })
      expect(onScaleChange).toHaveBeenCalledWith(undefined)

      // Point mode clock opens single dial ('Selected time') + Now & OK emits { start: t, end: t }
      const focusTrigger = container.querySelector(
        'button[aria-label^="Time:"]'
      ) as HTMLButtonElement
      await act(async () => {
        focusTrigger.click()
      })
      await waitFor(() => container.textContent?.includes('Selected time'))
      expect(container.querySelector('input[aria-label="End time"]')).toBeNull()

      const okBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'OK'
      )!
      await act(async () => {
        okBtn.click()
      })
      expect(onTimeChange).toHaveBeenCalledWith(
        expect.objectContaining({ start: '09:00', end: '09:00' })
      )

      // MediaWidget photo-only exposes Camera + Gallery without video-only labels
      const mediaTrigger = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Tap to add media')
      )!
      await act(async () => {
        mediaTrigger.click()
      })
      const galleryBtn = await waitFor(() =>
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Gallery')
        ) as HTMLButtonElement | undefined
      )
      expect(galleryBtn.disabled).toBe(false)
      expect(container.textContent).toContain('Photo')
      expect(container.textContent).not.toContain('Photo & Video')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  }, 15_000)

  it('StudioScreen opens in Read-only Form View with Jar tabs, switches to Edit Mode for bottom sheet edits, shows orange alert for unit change, and commits cleanly', async () => {
    const studioRepo = new StudioRepository()
    const jar = await studioRepo.createJar({ title: 'Run', color: 'sky', icon: 'Activity', defaultView: 'form' })
    const trinket = await studioRepo.createTrinket({ jarId: jar.id, title: 'Jog' })
    const q = await studioRepo.createQubit({
      trinketId: trinket.id,
      kind: 'number',
      title: 'Distance',
      config: { unit: 'km' },
    })

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(<StudioScreen />)
      })

      // Opens directly in Read-only Form View with Edit Mode toggle off (`aria-pressed="false"`) and Jar/Library tabs
      await waitFor(() => container.textContent?.includes('Distance'))
      const editToggleInitial = Array.from(container.querySelectorAll('button')).find((b) =>
        b.getAttribute('aria-label')?.includes('Edit Mode')
      )!
      expect(editToggleInitial.getAttribute('aria-pressed')).toBe('false')
      expect(container.textContent).toContain('Jars (1)')
      expect(container.textContent).toContain('Libraries (1)')
      expect(
        Array.from(container.querySelectorAll('button')).some((b) =>
          b.getAttribute('aria-label')?.includes('Retired (0)')
        )
      ).toBe(true)
      expect(container.querySelector('footer')).toBeNull()

      // Enable Edit Mode from top bar
      const editModeBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.getAttribute('aria-label')?.includes('Edit Mode')
      )!
      await act(async () => {
        editModeBtn.click()
      })

      // Tap Bento Qubit tile to open bottom sheet
      const qTileBtn = await waitFor(() =>
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Distance')
        )
      )
      await act(async () => {
        qTileBtn.click()
      })

      const unitInput = await waitFor(
        () => Array.from(container.querySelectorAll('input')).find((i) => i.value === 'km') as
          | HTMLInputElement
          | undefined
      )
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
        setter.call(unitInput, 'miles')
        unitInput.dispatchEvent(new Event('input', { bubbles: true }))
        unitInput.dispatchEvent(new Event('change', { bubbles: true }))
      })

      await waitFor(() => container.textContent?.includes('Retires old & creates new on Save'))

      // Click top Save icon button -> verifies separate orange alert banner in Summary
      const saveBarBtn = await waitFor(() =>
        Array.from(container.querySelectorAll('button')).find((b) =>
          /^Save\s*\(/.test(b.getAttribute('aria-label') ?? '')
        )
      )
      await act(async () => {
        saveBarBtn.click()
      })
      const alertBanner = await waitFor(() => container.querySelector('[role="alert"]'))
      expect(alertBanner.textContent).toContain('Qubit type change')
      expect(alertBanner.textContent).toContain('Retire "Distance"')

      const confirmSaveBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Save changes'
      )!
      await act(async () => {
        confirmSaveBtn.click()
      })

      await waitFor(async () => {
        const oldQ = await studioRepo.getQubitById(q.id)
        return oldQ?.validTo ? oldQ : null
      })

      const oldQubit = await studioRepo.getQubitById(q.id)
      const activeQubits = await studioRepo.getQubits(trinket.id)
      expect(oldQubit?.validTo).toBeTruthy()
      expect(activeQubits).toHaveLength(1)
      expect(activeQubits[0].id).not.toBe(q.id)
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  }, 15_000)

  it('DualClockModal converts AM/PM/Prev PM/Next AM across 12:xx and 00:xx cleanly without producing 24:00', async () => {
    const onChange = vi.fn()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <TimeRangeWidget
            label="Sleep"
            value={{ start: '00:30', end: '07:00' }}
            config={{ mode: 'range', snapMinutes: 5 }}
            date="2026-12-16"
            onChange={onChange}
          />
        )
      })

      const trigger = container.querySelector('button[aria-label^="Time:"]') as HTMLButtonElement
      await act(async () => {
        trigger.click()
      })
      await waitFor(() => container.textContent?.includes('Total Duration'))

      const prevPmBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Prev PM'
      )!
      const pmBtns = Array.from(container.querySelectorAll('button')).filter(
        (b) => b.textContent?.trim() === 'PM'
      )
      await act(async () => {
        prevPmBtn.click()
        pmBtns[1].click()
      })

      const startInput = container.querySelector('input[aria-label="Start time"]') as HTMLInputElement
      const endInput = container.querySelector('input[aria-label="End time"]') as HTMLInputElement
      expect(startInput.value).toBe('12:30')
      expect(endInput.value).toBe('19:00')

      const okBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'OK'
      )!
      await act(async () => {
        okBtn.click()
      })
      expect(onChange).toHaveBeenCalledWith(
        expect.objectContaining({ start: '12:30', end: '19:00' })
      )
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  }, 15_000)

  it('EntriesModal shows entry timestamp and hides unanswered or showWhen-hidden qubits', async () => {
    const todayDate = logicalDateFromBoundary(new Date(), '03:00')
    const studioRepo = new StudioRepository()
    const entryRepo = new EntryRepository()
    const answerRepo = new AnswerRepository()

    const jar = await studioRepo.createJar({ title: 'Pulse', color: 'rose', icon: 'HeartPulse' })
    const trinket = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Check-in',
      label: { mode: 'text' },
    })
    const qGate = await studioRepo.createQubit({
      trinketId: trinket.id,
      kind: 'yesno',
      title: 'Rough morning',
    })
    const qShown = await studioRepo.createQubit({
      trinketId: trinket.id,
      kind: 'text',
      title: 'Note',
    })
    const qHiddenByShowWhen = await studioRepo.createQubit({
      trinketId: trinket.id,
      kind: 'text',
      title: 'Why rough',
      showWhen: { answer: { qubitId: qGate.id, op: 'eq', value: true } },
    })
    const qUnanswered = await studioRepo.createQubit({
      trinketId: trinket.id,
      kind: 'number',
      title: 'Skipped Metric',
    })

    const entry = await entryRepo.createEntry({
      date: todayDate,
      trinketId: trinket.id,
      label: { text: 'Morning pulse' },
    })
    await answerRepo.replaceEntryAnswers(entry.id, {
      [qGate.id]: false,
      [qShown.id]: 'Feeling steady',
      [qHiddenByShowWhen.id]: 'Should stay hidden',
      [qUnanswered.id]: undefined,
    })

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <EntriesModal
            isOpen
            date={todayDate}
            trinketId={trinket.id}
            dayBoundaryMinutes={180}
            showWhenCtx={{ date: todayDate }}
            onClose={() => {}}
            onOpenEntry={() => {}}
          />
        )
      })

      await waitFor(() => container.textContent?.includes('Feeling steady'))
      expect(container.textContent).toContain('Logged ')
      expect(container.textContent).toContain('Feeling steady')
      expect(container.textContent).not.toContain('Should stay hidden')
      expect(container.textContent).not.toContain('Skipped Metric')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  }, 15_000)

  it('ShowWhenEditor uses Conditional display label, pill buttons without checkboxes, and renders per-rule conditions below', async () => {
    const onChange = vi.fn()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <ShowWhenEditor
            targetKind="qubit"
            value={{ weekdays: [1, 3] }}
            showCycleOption
            candidateQubits={[]}
            onChange={onChange}
          />
        )
      })

      expect(container.textContent).toContain('Conditional display')
      expect(container.textContent).toContain('When answer')
      expect(container.textContent).toContain('Mon, Wed')
      // Master checkbox only — condition pills do not render extra checkboxes beside them
      expect(container.querySelectorAll('input[type="checkbox"]')).toHaveLength(1)
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  }, 15_000)

  it('HomeScreen omits duplicate cycle tracking block below CharacterStage even when cycle module is enabled', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <HomeScreen
            appSettings={{
              ...DEFAULT_APP_SETTINGS,
              modules: { ...DEFAULT_APP_SETTINGS.modules, cycle: true },
            }}
            onOpenStudio={() => {}}
            onOpenCyclePopup={() => {}}
          />
        )
      })

      await waitFor(() => container.querySelector('[aria-label^="Chapter strip:"], [aria-label="Practice Mode"]'))
      expect(container.textContent).not.toContain('Cycle tracking')
      expect(container.textContent).not.toContain('Open Cycle')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  }, 15_000)

  it('HomeScreen renders V2 Chapter Strip, opens Chapter Overview, and launches Storybook Builder UI preview', async () => {
    await new ChapterRepository().createChapter({
      startDate: '2026-12-01',
      title: 'Chapter One',
    })
    await db.refreshChapterGuardCache()

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <HomeScreen appSettings={DEFAULT_APP_SETTINGS} onOpenStudio={() => {}} />
        )
      })

      const chapterBtn = await waitFor(() =>
        container.querySelector('div[aria-label^="Chapter strip:"]') as HTMLDivElement | null
      )
      await act(async () => {
        chapterBtn.click()
      })
      await waitFor(() => container.textContent?.includes('Chapter Overview'))

      const openBuilderBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Open Storybook Builder')
      )!
      await act(async () => {
        openBuilderBtn.click()
      })
      await waitFor(() => container.textContent?.includes('Storybook Builder'))
      expect(container.textContent).toContain('Placeholder until phase 6')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  }, 15_000)

  it('SearchableLibrarySelect filters existing items and creates unmatched items inline, while QuickCaptureSheet spaces radial buttons without overlapping', async () => {
    const libRepo = new LibraryRepository()
    const peopleLib = await libRepo.createLibrary({ name: 'People' })
    const sam = await libRepo.createItem(peopleLib.id, 'Sam')
    await libRepo.createItem(peopleLib.id, 'Maya')

    let selectedId = ''
    let items = [sam, ...(await libRepo.getItems(peopleLib.id)).filter((i) => i.id !== sam.id)]

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <SearchableLibrarySelect
            libraryId={peopleLib.id}
            items={items}
            value={selectedId}
            ariaLabel="Person label"
            onChange={(id) => {
              selectedId = id
            }}
            onItemCreated={(created) => {
              items = [...items, created]
            }}
          />
        )
      })

      const input = container.querySelector('input[role="combobox"]') as HTMLInputElement
      await act(async () => {
        input.focus()
      })
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value')!.set!
        setter.call(input, 'Jordan')
        input.dispatchEvent(new Event('input', { bubbles: true }))
      })

      const createBtn = await waitFor(() =>
        Array.from(document.body.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Create “Jordan”') || b.textContent?.includes('Create "Jordan"')
        )
      )
      await act(async () => {
        createBtn.click()
      })

      await waitFor(() => selectedId.length > 0)
      const persisted = (await libRepo.getItems(peopleLib.id)).find((i) => i.id === selectedId)
      expect(persisted?.name).toBe('Jordan')

      // Check QuickCaptureSheet radial geometry has zero overlap (center-to-center >= 64px for 64px spheres)
      await act(async () => {
        root.render(<QuickCaptureSheet isOpen onClose={() => {}} />)
      })
      const menuButtons = Array.from(
        container.querySelectorAll('[role="menu"] button[role="menuitem"]')
      ) as HTMLButtonElement[]
      expect(menuButtons).toHaveLength(3)
      const centers = menuButtons.map((btn) => ({
        x: parseFloat(btn.style.left),
        y: parseFloat(btn.style.top),
      }))
      for (let i = 0; i < centers.length; i++) {
        for (let j = i + 1; j < centers.length; j++) {
          const dist = Math.hypot(centers[i].x - centers[j].x, centers[i].y - centers[j].y)
          expect(dist).toBeGreaterThanOrEqual(64)
        }
      }
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  }, 15_000)

  it('Practice & ceremony alerts render cleanly, and TimeRangeWidget supports Duration mode via accepts config', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(<HomeScreen appSettings={DEFAULT_APP_SETTINGS} onOpenStudio={() => {}} />)
      })
      await waitFor(() => container.textContent?.includes('Practice Mode'))

      await act(async () => {
        root.render(<StorybookSettingsCard showToast={() => {}} />)
      })
      expect(container.textContent).toContain('Closing ceremony time')

      const onTimeChange = vi.fn()
      await act(async () => {
        root.render(
          <TimeRangeWidget
            label="Session window"
            config={{ accepts: ['start', 'end', 'duration', 'at'], anchor: 'startsOnDay' }}
            date="2026-12-16"
            onChange={onTimeChange}
          />
        )
      })
      const openBtn = container.querySelector('button[aria-label="Set range for Session window"]') as HTMLButtonElement
      await act(async () => {
        openBtn.click()
      })
      const durTab = await waitFor(() =>
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Duration only')
        )
      )
      await act(async () => {
        durTab.click()
      })
      const presetBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === '1h'
      )!
      await act(async () => {
        presetBtn.click()
      })
      const okBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'OK'
      )!
      await act(async () => {
        okBtn.click()
      })
      expect(onTimeChange).toHaveBeenCalledWith({
        durationMin: 60,
        editOrder: ['durationMin'],
      })
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  }, 15_000)
})
