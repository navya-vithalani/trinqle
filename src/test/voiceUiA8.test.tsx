// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { db } from '../data/db'
import { loadAppSettings } from '../core/settings'
import { VoiceProviderError } from '../core/voice'
import { DictationButton } from '../ui/voice/DictationButton'
import { VoiceCaptureSettingsCard } from '../ui/settings/VoiceCaptureSettingsCard'
import { TextWidget } from '../ui/widgets/TextWidget'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 30) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

describe('v2.2 Section A8: DictationButton & Voice Settings (Device Speech)', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it('routes to Voice settings when off and inserts live device speech when on', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    const onOpenVoiceSettings = vi.fn()
    const onInsertText = vi.fn()

    try {
      // 1. Voice Off -> tapping mic opens Voice settings
      await act(async () => {
        root.render(
          <DictationButton
            value=""
            multiline={true}
            voiceModeOverride="off"
            onInsertText={onInsertText}
            onOpenVoiceSettings={onOpenVoiceSettings}
          />
        )
      })
      const micBtn = container.querySelector('button[data-icon-id="voice_dictate"]') as HTMLButtonElement
      expect(micBtn).not.toBeNull()
      await act(async () => {
        micBtn.click()
      })
      expect(onOpenVoiceSettings).toHaveBeenCalledTimes(1)

      // 2. Device speech error shows Try again + Voice settings -> retry succeeds cleanly
      let attempt = 0
      const startDeviceSpeechImpl = vi.fn(() => {
        attempt += 1
        let resolveSpeech!: (text: string) => void
        let rejectSpeech!: (err: Error) => void
        const promise = new Promise<string>((resolve, reject) => {
          resolveSpeech = resolve
          rejectSpeech = reject
        })
        if (attempt === 1) {
          queueMicrotask(() => rejectSpeech(new VoiceProviderError('network', 'Try offline language pack.')))
        }
        return {
          promise,
          stop: async () => {
            resolveSpeech('calm evening notes')
            return promise
          },
          cancel: vi.fn(),
        }
      })

      await act(async () => {
        root.render(
          <DictationButton
            value="Evening:"
            multiline={false}
            voiceModeOverride="on"
            onInsertText={onInsertText}
            onOpenVoiceSettings={onOpenVoiceSettings}
            startDeviceSpeechImpl={startDeviceSpeechImpl}
          />
        )
      })

      await act(async () => {
        ;(container.querySelector('button[data-icon-id="voice_dictate"]') as HTMLButtonElement).click()
      })
      await flushUi()

      expect(container.textContent).toContain('Try offline language pack.')
      expect(container.textContent).toContain('Try again')
      expect(container.textContent).toContain('Voice settings')

      const tryAgainBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Try again')
      ) as HTMLButtonElement
      await act(async () => {
        tryAgainBtn.click()
      })
      await flushUi()

      await act(async () => {
        ;(Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Stop')
        ) as HTMLButtonElement).click()
      })
      await flushUi()
      expect(onInsertText).toHaveBeenCalledWith('Evening: calm evening notes')
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })

  it('toggles Device speech dictation cleanly in VoiceCaptureSettingsCard', async () => {
    const showToast = vi.fn()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(<VoiceCaptureSettingsCard showToast={showToast} />)
      })
      await flushUi()

      const switchBtn = container.querySelector(
        'button[role="switch"][aria-label="Device speech dictation"]'
      ) as HTMLButtonElement
      expect(switchBtn.getAttribute('aria-checked')).toBe('false')

      await act(async () => {
        switchBtn.click()
      })
      await flushUi()

      expect(switchBtn.getAttribute('aria-checked')).toBe('true')
      expect((await loadAppSettings()).voiceMode).toBe('on')
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })

  it('renders DictationButton on both single-line and multiline TextWidget', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <>
            <TextWidget label="Short note" value="" multiline={false} onChange={() => {}} />
            <TextWidget label="Long note" value="" multiline={true} onChange={() => {}} />
          </>
        )
      })
      const mics = container.querySelectorAll('button[data-icon-id="voice_dictate"]')
      expect(mics.length).toBe(2)
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })
})
