// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { db } from '../data/db'
import { DraftRepository, EntryRepository, LibraryRepository, StudioRepository } from '../data/repositories'
import { DEFAULT_APP_SETTINGS } from '../core/settings'
import { logicalDateFromBoundary } from '../core/logicalDay'
import { HomeScreen } from '../ui/screens/HomeScreen'
import { JarModal } from '../ui/screens/JarModal'
import { EntryModal } from '../ui/screens/EntryModal'
import { NumberWidget } from '../ui/widgets/NumberWidget'
import { ScaleWidget } from '../ui/widgets/ScaleWidget'
import { TimeRangeWidget } from '../ui/widgets/TimeRangeWidget'
import { MediaWidget } from '../ui/widgets/MediaWidget'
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

  it('JarModal auto-saves Form View drafts, warns on dirty exit, and saves atomically', async () => {
    const todayDate = logicalDateFromBoundary(new Date(), '03:00')
    const studioRepo = new StudioRepository()
    const jar = await studioRepo.createJar({
      title: 'Habits',
      color: 'mint',
      icon: 'Check',
      defaultView: 'form',
    })
    const trinket = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Water',
      repeats: true,
    })
    const qubit = await studioRepo.createQubit({
      trinketId: trinket.id,
      kind: 'number',
      title: 'Cups',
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

      const closeBtn = container.querySelector('button[data-icon-id="modal_close"]') as HTMLButtonElement
      await act(async () => {
        closeBtn.click()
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

  it('EntryModal stacks sub-entries without a child Save button and saves whole tree from parent', async () => {
    const studioRepo = new StudioRepository()
    const jar = await studioRepo.createJar({ title: 'Moments', color: 'amber', icon: 'Sparkles' })
    const parentTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Moment',
      repeats: true,
      label: { mode: 'text' },
      rating: { mode: 'scale', display: 'triangles' },
    })
    const childTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Snack',
      repeats: true,
      label: { mode: 'text' },
    })
    const loggedSingleTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Daily Check',
      repeats: false,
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
      await waitFor(() => container.textContent?.includes('Inside: Moment'))

      expect(container.textContent).toContain('Back to parent')
      const saveBtnsInChild = Array.from(container.querySelectorAll('button')).filter(
        (b) => b.textContent?.trim() === 'Save'
      )
      expect(saveBtnsInChild).toHaveLength(0)

      const backParentBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.includes('Back to parent')
      )!
      await act(async () => {
        backParentBtn.click()
      })
      await waitFor(() =>
        Array.from(container.querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Save')
      )

      const saveRootBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Save'
      )!
      await act(async () => {
        saveRootBtn.click()
      })

      await waitFor(() => onSaved.mock.calls.length > 0)
      expect(onSaved).toHaveBeenCalledWith('Entry saved')
      const parentEntries = await new EntryRepository().getEntriesForTrinketAndDate('2026-12-16', parentTr.id)
      const childEntries = await new EntryRepository().getEntriesForTrinketAndDate('2026-12-16', childTr.id)
      expect(parentEntries).toHaveLength(1)
      expect(childEntries).toHaveLength(1)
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

      // MediaWidget photo-only disables video option
      const mediaTrigger = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Snap')
      )!
      await act(async () => {
        mediaTrigger.click()
      })
      const videoBtn = await waitFor(() =>
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Record video')
        ) as HTMLButtonElement | undefined
      )
      expect(videoBtn.disabled).toBe(true)
      expect(container.textContent).toContain('placeholder until phase 2')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  }, 15_000)

  it('StudioScreen opens Home-style Jar icons, edits via bottom drawer, shows orange alert for unit change, and commits cleanly', async () => {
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

      // Opens Jar grid overview -> click Run jar tile
      const runJarBtn = await waitFor(() =>
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Run')
        )
      )
      await act(async () => {
        runJarBtn.click()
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

      // Click bottom 50/50 Save button -> verifies separate orange alert banner in Summary
      const saveBarBtn = await waitFor(() =>
        Array.from(container.querySelectorAll('button')).find((b) =>
          /^Save\s*\(/.test(b.textContent?.trim() ?? '')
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
})
