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
        b.textContent?.includes('Day Colour')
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
      expect(container.textContent).not.toContain('Markdown in journal writing')
      expect(container.textContent).not.toContain('User Guide')
      expect(container.textContent).not.toContain('Logical day rolls over')
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })

  it('allows setting Day starts at to 12:00 AM cleanly with 24/7 Day Review and shows conflict dialog otherwise', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(<SettingsScreen onBack={() => {}} onSettingsChanged={() => {}} />)
      })
      await flushUi(80)

      // Turn OFF Companion floating button -> saved as 'hidden'
      const offRadio = Array.from(container.querySelectorAll('button[role="radio"]')).find(
        (b) => b.textContent?.trim() === 'Off'
      ) as HTMLButtonElement
      await act(async () => {
        offRadio.click()
      })
      await flushUi()
      expect((await loadAppSettings()).companionMode).toBe('hidden')

      // Setting Day starts at to 12:00 AM (00:00) while 24/7 is OFF shows conflict popup dialog
      const dayStartTrigger = container.querySelector(
        'button[aria-label="Day starts at"]'
      ) as HTMLButtonElement
      await act(async () => {
        dayStartTrigger.click()
      })
      await flushUi()

      const amBtn = Array.from(container.querySelectorAll('[role="dialog"] button')).find(
        (b) => b.textContent?.trim() === 'AM'
      ) as HTMLButtonElement
      const h12Btn = Array.from(container.querySelectorAll('[role="dialog"] button')).find(
        (b) => b.textContent?.trim() === '12'
      ) as HTMLButtonElement
      const m00Btn = Array.from(container.querySelectorAll('[role="dialog"] button')).find(
        (b) => b.textContent?.trim() === ':00'
      ) as HTMLButtonElement
      const setBtn = Array.from(container.querySelectorAll('[role="dialog"] button')).find(
        (b) => b.textContent?.trim() === 'Set time'
      ) as HTMLButtonElement

      await act(async () => {
        amBtn.click()
        h12Btn.click()
        m00Btn.click()
      })
      await act(async () => {
        setBtn.click()
      })
      await flushUi()

      const conflictDialog = container.querySelector('[role="dialog"][aria-label="Adjust Day Review time"]')
      expect(conflictDialog).not.toBeNull()

      const adjustBtn = Array.from(conflictDialog!.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Adjust Closes at & save')
      ) as HTMLButtonElement
      await act(async () => {
        adjustBtn.click()
      })
      await flushUi()
      const afterConflictFix = await loadAppSettings()
      expect(afterConflictFix.dayStartsAt).toBe('00:00')
      expect(afterConflictFix.dayReviewEnd).toBe('00:00')

      // Re-enable 24/7 mode and change Day starts at freely back to 12:00 AM after shifting back
      const alwaysOpenCheckbox = Array.from(container.querySelectorAll('label'))
        .find((l) => l.textContent?.includes('Open 24/7'))
        ?.querySelector('input[type="checkbox"]') as HTMLInputElement
      await act(async () => {
        alwaysOpenCheckbox.click()
      })
      await flushUi()
      expect((await loadAppSettings()).dayReviewAlwaysOpen).toBe(true)

      await act(async () => {
        ;(container.querySelector('button[aria-label="Day starts at"]') as HTMLButtonElement).click()
      })
      await flushUi()
      const amBtn2 = Array.from(container.querySelectorAll('[role="dialog"] button')).find(
        (b) => b.textContent?.trim() === 'AM'
      ) as HTMLButtonElement
      const h1Btn2 = Array.from(container.querySelectorAll('[role="dialog"] button')).find(
        (b) => b.textContent?.trim() === '1'
      ) as HTMLButtonElement
      const m00Btn2 = Array.from(container.querySelectorAll('[role="dialog"] button')).find(
        (b) => b.textContent?.trim() === ':00'
      ) as HTMLButtonElement
      const setBtn2 = Array.from(container.querySelectorAll('[role="dialog"] button')).find(
        (b) => b.textContent?.trim() === 'Set time'
      ) as HTMLButtonElement
      await act(async () => {
        amBtn2.click()
        h1Btn2.click()
        m00Btn2.click()
      })
      await act(async () => {
        setBtn2.click()
      })
      await flushUi()
      expect((await loadAppSettings()).dayStartsAt).toBe('01:00')
      expect(container.querySelector('[role="dialog"][aria-label="Adjust Day Review time"]')).toBeNull()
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
