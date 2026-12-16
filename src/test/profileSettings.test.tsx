// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { db } from '../data/db'
import { loadAppSettings } from '../core/settings'
import { SettingsScreen } from '../ui/settings/SettingsScreen'
import { AppearanceCard } from '../ui/profile/AppearanceCard'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 40) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

describe('Profile Appearance & Settings Controls', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it('persists Settings cards (Preferences haptic, Day Setup preview popups, Day Review & boundary)', async () => {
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
      expect(container.textContent).toContain('Day and time')
      expect(container.textContent).toContain('Day starts at')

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

      // Toggle Haptic in Preferences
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

      // Cycle disclaimer appears once and turns Cycle Tracking ON upon acceptance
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
