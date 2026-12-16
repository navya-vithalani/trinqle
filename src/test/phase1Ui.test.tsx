// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { db } from '../data/db'
import { DraftRepository, EntryRepository, LibraryRepository, StudioRepository } from '../data/repositories'
import { DEFAULT_APP_SETTINGS } from '../core/settings'
import { HomeScreen } from '../ui/screens/HomeScreen'
import { JarScreen } from '../ui/screens/JarScreen'
import { NumberWidget } from '../ui/widgets/NumberWidget'
import { TimeWidget } from '../ui/widgets/TimeWidget'
import { StudioScreen } from '../ui/studio/StudioScreen'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 60) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

describe('Phase 1 UI Flows: Home, Jar Form/Drafts, Widgets & Studio', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
    await db.refreshChapterGuardCache()
    await new LibraryRepository().ensureWordsLibrary()
  })

  it('HomeScreen shows starter card when empty and grays out inactive showWhen jars', async () => {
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
      await flushUi(80)

      expect(container.textContent).toContain('Start your Studio')
      expect(container.textContent).toContain('Placeholder until phase 2')
      expect(container.textContent).toContain('Placeholder until phase 3')

      // Create an active jar and an inactive jar (date far in past)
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
      await flushUi(80)

      expect(container.textContent).toContain('Daily')
      expect(container.textContent).toContain('Special')

      const specialBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Special')
      )!
      expect(specialBtn.className).toContain('opacity-50')

      await act(async () => {
        specialBtn.click()
      })
      await flushUi()

      expect(container.textContent).toContain('outside its active schedule')
      expect(container.textContent).toContain('Open anyway')
      expect(container.textContent).toContain('Change settings')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('JarScreen auto-saves Form View drafts, warns on dirty exit, and saves atomically', async () => {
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
    const onBack = vi.fn()

    try {
      await act(async () => {
        root.render(
          <JarScreen
            jarId={jar.id}
            date="2026-12-16"
            showWhenCtx={{ date: '2026-12-16' }}
            onBack={onBack}
            onSelectJar={() => {}}
            onOpenEntries={() => {}}
            onOpenEntry={() => {}}
          />
        )
      })
      await flushUi(80)

      const input = container.querySelector('input[type="number"]') as HTMLInputElement
      expect(input).not.toBeNull()

      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
        setter.call(input, '3')
        input.dispatchEvent(new Event('input', { bubbles: true }))
        input.dispatchEvent(new Event('change', { bubbles: true }))
      })
      await flushUi(80)

      // Draft auto-saved in IndexedDB
      const draft = await new DraftRepository().getDraft(jar.id, '2026-12-16')
      expect(draft?.entries.length).toBe(1)

      // Tapping Back while dirty shows Save / Discard exit prompt
      const backBtn = container.querySelector('button[data-icon-id="back_arrow"]') as HTMLButtonElement
      await act(async () => {
        backBtn.click()
      })
      await flushUi()
      expect(container.textContent).toContain('Save your changes to Habits')

      // Click Save jar inside prompt
      const saveJarBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Save jar'
      )!
      await act(async () => {
        saveJarBtn.click()
      })
      await flushUi(80)

      expect(onBack).toHaveBeenCalled()
      expect(await new DraftRepository().getDraft(jar.id, '2026-12-16')).toBeUndefined()
      const savedEntries = await new EntryRepository().getEntriesForTrinketAndDate('2026-12-16', trinket.id)
      expect(savedEntries).toHaveLength(1)
      const savedAns = await db.answers.where('entryId').equals(savedEntries[0].id).toArray()
      expect(savedAns.find((a) => a.qubitId === qubit.id)?.value).toBe(3)
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('NumberWidget emits undefined on clear (never 0) and TimeWidget supports Now + calculated field', async () => {
    const onNumChange = vi.fn()
    const onTimeChange = vi.fn()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <div>
            <NumberWidget label="Pages" value={12} config={{ unit: 'pp' }} onChange={onNumChange} />
            <TimeWidget
              label="Focus"
              value={{ start: '09:00', durationMin: 45, editOrder: ['start', 'durationMin'] }}
              onChange={onTimeChange}
            />
          </div>
        )
      })
      await flushUi()

      const numInput = container.querySelector('input[type="number"][value="12"]') as HTMLInputElement
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
        setter.call(numInput, '')
        numInput.dispatchEvent(new Event('input', { bubbles: true }))
        numInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      expect(onNumChange).toHaveBeenCalledWith(undefined)

      expect(container.textContent).toContain('End (Calculated)')
      const endInput = container.querySelector('input[aria-label="Focus end"]') as HTMLInputElement
      expect(endInput.value).toBe('09:45')

      const nowBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Now'
      )!
      await act(async () => {
        nowBtn.click()
      })
      expect(onTimeChange).toHaveBeenCalled()
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('StudioScreen blocks changing qubit unit in place and offers Retire & create new', async () => {
    const studioRepo = new StudioRepository()
    const jar = await studioRepo.createJar({ title: 'Run', color: 'sky', icon: 'Activity' })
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
      await flushUi(80)

      const editQubitBtn = container.querySelector(
        'button[aria-label="Edit Distance"]'
      ) as HTMLButtonElement
      await act(async () => {
        editQubitBtn.click()
      })
      await flushUi()

      const unitInput = Array.from(container.querySelectorAll('input')).find(
        (i) => i.value === 'km'
      ) as HTMLInputElement
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
        setter.call(unitInput, 'miles')
        unitInput.dispatchEvent(new Event('input', { bubbles: true }))
        unitInput.dispatchEvent(new Event('change', { bubbles: true }))
      })

      const saveQubitBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Save qubit'
      )!
      await act(async () => {
        saveQubitBtn.click()
      })
      await flushUi(80)

      expect(container.textContent).toContain('Changing qubit meaning is blocked')

      const retireCreateBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Retire old')
      )!
      await act(async () => {
        retireCreateBtn.click()
      })
      await flushUi(80)

      const oldQubit = await studioRepo.getQubitById(q.id)
      const activeQubits = await studioRepo.getQubits(trinket.id)
      expect(oldQubit?.validTo).toBeTruthy()
      expect(activeQubits).toHaveLength(1)
      expect(activeQubits[0].id).not.toBe(q.id)
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })
})
