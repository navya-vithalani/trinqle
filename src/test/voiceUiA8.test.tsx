// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { db } from '../data/db'
import { insertTranscriptIntoText, type RecorderSession } from '../core/voice'
import { DictationButton } from '../ui/voice/DictationButton'
import { TextWidget } from '../ui/widgets/TextWidget'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 30) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

describe('v2.2 Section A8: Text Cursor Insertion & DictationButton Component States', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it('inserts transcripts at cursor for multiline and appends with space for single-line', () => {
    // Multiline insertion in the middle with smart spacing
    const mid = insertTranscriptIntoText({
      currentValue: 'Morning walk felt calm.',
      transcript: 'really',
      multiline: true,
      selectionStart: 13, // right after "Morning walk "
      selectionEnd: 13,
    })
    expect(mid.nextValue).toBe('Morning walk really felt calm.')

    // Multiline replacing selected text
    const replaceSel = insertTranscriptIntoText({
      currentValue: 'Today was bad overall.',
      transcript: 'peaceful',
      multiline: true,
      selectionStart: 10,
      selectionEnd: 13, // "bad"
    })
    expect(replaceSel.nextValue).toBe('Today was peaceful overall.')

    // Single-line appends with a single space
    const single = insertTranscriptIntoText({
      currentValue: 'Sunny morning',
      transcript: 'with coffee',
      multiline: false,
    })
    expect(single.nextValue).toBe('Sunny morning with coffee')

    // Respects maxLength
    const capped = insertTranscriptIntoText({
      currentValue: 'Hello',
      transcript: 'world',
      multiline: false,
      maxLength: 8,
    })
    expect(capped.nextValue).toBe('Hello wo')
  })

  it('routes to Voice settings when mode is off and transitions cleanly through recording, problem, and retry', async () => {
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

      // 2. Offline mode: record -> stop -> transcription_failed -> Try again succeeds without re-recording
      const sampleBlob = new Blob([new Uint8Array([1, 2, 3])], { type: 'audio/webm' })
      let resolveStop!: (res: { blob: Blob; mimeType: string; durationMs: number }) => void
      const startRecorderImpl = vi.fn(async (): Promise<RecorderSession> => ({
        getElapsedMs: () => 2000,
        cancel: vi.fn(),
        stop: () =>
          new Promise((resolve) => {
            resolveStop = resolve
          }),
      }))

      let callCount = 0
      const transcribeImpl = vi.fn(async () => {
        callCount += 1
        if (callCount === 1) {
          return {
            ok: false as const,
            reason: 'local_model_missing' as const,
            message: 'The offline speech model is not downloaded yet.',
            lastEngineTried: 'local' as const,
            canOfferDownload: true,
            canSwitchEngine: true,
          }
        }
        return {
          ok: true as const,
          text: 'calm evening notes',
          engine: 'local' as const,
          durationMs: 120,
          fellBackFromCloud: false,
        }
      })

      await act(async () => {
        root.render(
          <DictationButton
            value="Today:"
            multiline={true}
            voiceModeOverride="offline"
            localProviderOverride="whisper"
            onInsertText={onInsertText}
            startRecorderImpl={startRecorderImpl}
            transcribeImpl={transcribeImpl}
          />
        )
      })

      await act(async () => {
        ;(container.querySelector('button[data-icon-id="voice_dictate"]') as HTMLButtonElement).click()
      })
      await flushUi()

      // Should now be recording with Stop & Cancel visible
      expect(container.textContent).toContain('Stop')
      expect(container.textContent).toContain('Cancel')

      await act(async () => {
        ;(Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Stop')
        ) as HTMLButtonElement).click()
        resolveStop({ blob: sampleBlob, mimeType: 'audio/webm', durationMs: 2000 })
      })
      await flushUi()

      // Problem state offers Download offline model + Try again + Discard
      expect(container.textContent).toContain('The offline speech model is not downloaded yet.')
      expect(container.textContent).toContain('Download offline model')
      expect(container.textContent).toContain('Try again')

      // Retrying keeps the recorded audio in memory and inserts on success
      const tryAgainBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Try again')
      ) as HTMLButtonElement
      await act(async () => {
        tryAgainBtn.click()
      })
      await flushUi()

      expect(startRecorderImpl).toHaveBeenCalledTimes(1)
      expect(transcribeImpl).toHaveBeenCalledTimes(2)
      expect(onInsertText).toHaveBeenCalledWith('Today: calm evening notes')

      // 3. Offline Device speech mode inserts live transcript without requiring download
      let resolveDeviceSpeech!: (text: string) => void
      const startDeviceSpeechImpl = vi.fn(() => {
        const promise = new Promise<string>((resolve) => {
          resolveDeviceSpeech = resolve
        })
        return {
          promise,
          stop: async () => {
            resolveDeviceSpeech('spoke offline cleanly')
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
            voiceModeOverride="offline"
            localProviderOverride="device"
            onInsertText={onInsertText}
            startDeviceSpeechImpl={startDeviceSpeechImpl}
          />
        )
      })

      await act(async () => {
        ;(container.querySelector('button[data-icon-id="voice_dictate"]') as HTMLButtonElement).click()
      })
      await flushUi()

      expect(startDeviceSpeechImpl).toHaveBeenCalledTimes(1)
      await act(async () => {
        ;(Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Stop')
        ) as HTMLButtonElement).click()
      })
      await flushUi()
      expect(onInsertText).toHaveBeenCalledWith('Evening: spoke offline cleanly')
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
