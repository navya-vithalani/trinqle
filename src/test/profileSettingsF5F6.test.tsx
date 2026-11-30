// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { db } from '../data/db'
import { loadAppSettings } from '../core/settings'
import { SettingsScreen } from '../ui/settings/SettingsScreen'
import { AppearanceCard } from '../ui/profile/AppearanceCard'
import { NightlyFormModal } from '../ui/form/NightlyFormModal'
import { ChapterRepository, FormRepository, LibraryRepository } from '../data/repositories'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 40) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

describe('Features 5 & 6: Profile Appearance Modal, Settings Controls & Day Header Hierarchy', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it('persists Settings cards (Preferences haptic, Day Setup preview popups) and switches Day Header to hero row + modals', async () => {
    const chapRepo = new ChapterRepository()
    const formRepo = new FormRepository()
    const libRepo = new LibraryRepository()
    await libRepo.ensureWordsLibrary()
    await libRepo.createItem('lib_words', 'Serene', 'w-serene')

    const ch = await chapRepo.createChapter({
      title: 'Test Chap',
      startDate: '2026-11-01',
      plannedEndDate: '2026-11-30',
      themeId: 'cutesy-light',
      characterId: 'white-cat',
    })
    const sec = await formRepo.createSection({ name: 'Daily', validFrom: '2026-11-01' })
    const q = await formRepo.createQuestion({ sectionId: sec.id, label: 'Mood', validFrom: '2026-11-01' })
    await formRepo.createPart({ questionId: q.id, kind: 'yesno', label: 'Good?', validFrom: '2026-11-01' })

    const vibrateSpy = vi.fn()
    Object.defineProperty(navigator, 'vibrate', {
      value: vibrateSpy,
      configurable: true,
    })

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(<SettingsScreen onBack={() => {}} onSettingsChanged={() => {}} />)
      })
      await flushUi(80)

      expect(container.textContent).toContain('Preferences')

      // Preview popup for Day Colour shows all 12 swatches
      const colourPreviewBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Tap to see all 12 day swatches')
      )!
      await act(async () => {
        colourPreviewBtn.click()
      })
      await flushUi()
      expect(container.textContent).toContain('Day Colours (12)')
      expect(container.textContent).toContain('Teal')
      await act(async () => {
        ;(container.querySelector('button[aria-label="Close preview"]') as HTMLButtonElement).click()
      })
      await flushUi()

      // Toggle Day identifiers: turn Sticker OFF, Word ON, Colour ON, Cycle ON, plus Haptic in Preferences
      const hapticSwitch = container.querySelector('button[aria-label="Haptic Tick"]') as HTMLButtonElement
      await act(async () => {
        hapticSwitch.click()
      })
      await flushUi()
      await act(async () => {
        hapticSwitch.click()
      })
      await flushUi()
      expect(vibrateSpy).toHaveBeenCalled()

      const stickerSwitch = container.querySelector('button[aria-label="Day Sticker"]') as HTMLButtonElement
      const wordSwitch = container.querySelector('button[aria-label="Word of the Day"]') as HTMLButtonElement
      const colourSwitch = container.querySelector('button[aria-label="Day Colour"]') as HTMLButtonElement
      const cycleSwitch = container.querySelector('button[aria-label="Cycle Tracking"]') as HTMLButtonElement

      await act(async () => {
        stickerSwitch.click()
        wordSwitch.click()
        colourSwitch.click()
        cycleSwitch.click()
      })
      await flushUi()

      // First-time Cycle Tracking disclaimer appears once and turns Cycle Tracking ON upon acceptance
      const confirmBtn = Array.from(document.body.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'I understand'
      ) as HTMLButtonElement | undefined
      expect(confirmBtn).toBeDefined()
      await act(async () => {
        confirmBtn?.click()
      })
      await flushUi()

      const saved = await loadAppSettings()
      expect(saved.dayIdentifiers).toEqual({ sticker: false, word: true, colour: true })
      expect(saved.modules.cycle).toBe(true)
      expect(saved.cycleDisclaimerSeen).toBe(true)

      // NightlyFormModal renders Word & Colour above headline in equal row and opens modals
      await act(async () => {
        root.render(
          <NightlyFormModal
            isOpen={true}
            date="2026-11-15"
            chapterId={ch.id}
            todayLogicalDate="2026-11-15"
            onClose={() => {}}
            onSaved={() => {}}
          />
        )
      })
      await flushUi(120)

      expect(container.querySelector('button[aria-label="Pick sticker"]')).toBeNull()
      const wordBtn = container.querySelector('button[aria-label="Word of the day"]') as HTMLButtonElement
      const colourBtn = container.querySelector('button[aria-label="Day colour"]') as HTMLButtonElement
      expect(wordBtn).not.toBeNull()
      expect(colourBtn).not.toBeNull()

      // Word opens modal & picks existing word
      await act(async () => {
        wordBtn.click()
      })
      await flushUi()
      const sereneChip = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Serene')
      )!
      await act(async () => {
        sereneChip.click()
      })
      await flushUi()
      expect(wordBtn.textContent).toContain('Serene')

      // Colour opens modal & picks Rose
      await act(async () => {
        colourBtn.click()
      })
      await flushUi()
      const roseBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Rose'
      )!
      await act(async () => {
        roseBtn.click()
      })
      await flushUi()
      expect(colourBtn.textContent).toContain('Rose')
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })

  it('AppearanceCard displays single card and applies theme/character only when modal Save is clicked', async () => {
    const onSelectTheme = vi.fn()
    const onSelectCharacter = vi.fn()

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <AppearanceCard
            selectedThemeId="cutesy-light"
            selectedCharacterId="white-cat"
            onSelectTheme={onSelectTheme}
            onSelectCharacter={onSelectCharacter}
          />
        )
      })

      // Opens theme modal, picks Cyberpunk, should NOT call onSelectTheme until Save is clicked
      const themeTrigger = container.querySelector('button[aria-label^="Change theme"]') as HTMLButtonElement
      await act(async () => {
        themeTrigger.click()
      })
      const cyberBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Cyberpunk')
      )!
      await act(async () => {
        cyberBtn.click()
      })
      expect(onSelectTheme).not.toHaveBeenCalled()

      const saveBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Save'
      )!
      await act(async () => {
        saveBtn.click()
      })
      expect(onSelectTheme).toHaveBeenCalledWith('cyberpunk')
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })
})
