import React, { useEffect, useRef, useState } from 'react'
import { Mic, RotateCcw, Settings, Square, X } from 'lucide-react'
import {
  insertTranscriptIntoText,
  startDeviceSpeechListening,
  type DeviceSpeechSession,
  type StartDeviceSpeechOptions,
  type VoiceMode,
} from '../../core/voice'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useSetting } from '../hooks/useSetting'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion'

export type DictationUiState =
  | 'idle'
  | 'recording'
  | 'transcribing'
  | 'done'
  | 'problem'

export interface DictationButtonProps {
  targetRef?: React.RefObject<HTMLInputElement | HTMLTextAreaElement | null>
  value: string
  multiline?: boolean
  maxLength?: number
  disabled?: boolean
  onInsertText: (nextValue: string) => void
  onOpenVoiceSettings?: () => void
  voiceModeOverride?: VoiceMode
  startDeviceSpeechImpl?: (opts: StartDeviceSpeechOptions) => DeviceSpeechSession
}

function openVoiceCaptureSettings(): void {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('trinqle:open-voice-settings'))
  }
}

function formatElapsedMmSs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000))
  const min = Math.floor(totalSec / 60)
  const sec = totalSec % 60
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`
}

export const DictationButton: React.FC<DictationButtonProps> = ({
  targetRef,
  value,
  multiline = false,
  maxLength,
  disabled = false,
  onInsertText,
  onOpenVoiceSettings,
  voiceModeOverride,
  startDeviceSpeechImpl = startDeviceSpeechListening,
}) => {
  const [storedVoiceMode] = useSetting('voiceMode')
  const effectiveMode = voiceModeOverride ?? storedVoiceMode

  const [uiState, setUiState] = useState<DictationUiState>('idle')
  const [elapsedMs, setElapsedMs] = useState(0)
  const [problemMessage, setProblemMessage] = useState('')
  const [livePartialPreview, setLivePartialPreview] = useState('')
  const [liveAnnouncement, setLiveAnnouncement] = useState('')

  const deviceSpeechRef = useRef<DeviceSpeechSession | null>(null)
  const tickTimerRef = useRef<number | null>(null)
  const selectionRef = useRef<{ start: number | null; end: number | null }>({
    start: null,
    end: null,
  })
  const mountedRef = useRef(true)
  const valueRef = useRef(value)
  valueRef.current = value

  const clearTickTimer = () => {
    if (tickTimerRef.current !== null) {
      window.clearInterval(tickTimerRef.current)
      tickTimerRef.current = null
    }
  }

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      clearTickTimer()
      deviceSpeechRef.current?.cancel()
      deviceSpeechRef.current = null
    }
  }, [])

  const captureSelection = () => {
    const el = targetRef?.current
    const fallbackLen = valueRef.current.length
    if (el) {
      selectionRef.current = {
        start: el.selectionStart ?? fallbackLen,
        end: el.selectionEnd ?? fallbackLen,
      }
    } else {
      selectionRef.current = { start: fallbackLen, end: fallbackLen }
    }
  }

  const announce = (msg: string) => {
    if (!mountedRef.current) return
    setLiveAnnouncement(msg)
  }

  const resetUi = () => {
    setProblemMessage('')
    setLivePartialPreview('')
    setUiState('idle')
  }

  const commitTranscript = (transcriptText: string) => {
    const inserted = insertTranscriptIntoText({
      currentValue: valueRef.current,
      transcript: transcriptText,
      multiline,
      selectionStart: selectionRef.current.start,
      selectionEnd: selectionRef.current.end,
      maxLength,
    })
    setLivePartialPreview('')
    onInsertText(inserted.nextValue)
    if (targetRef?.current && typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => {
        const el = targetRef.current
        if (el && typeof el.setSelectionRange === 'function') {
          try {
            el.setSelectionRange(inserted.nextCursor, inserted.nextCursor)
          } catch {
            // Ignore selection restore errors
          }
        }
      })
    }
    setUiState('done')
    announce('Transcript inserted')
    window.setTimeout(() => {
      if (mountedRef.current) setUiState('idle')
    }, 1200)
  }

  const beginRecording = async () => {
    if (disabled) return
    if (effectiveMode === 'off') {
      if (onOpenVoiceSettings) onOpenVoiceSettings()
      else openVoiceCaptureSettings()
      return
    }

    captureSelection()
    setProblemMessage('')
    setLivePartialPreview('')
    setElapsedMs(0)
    setUiState('recording')
    announce('Listening with device speech')

    const startedAt = Date.now()
    clearTickTimer()
    tickTimerRef.current = window.setInterval(() => {
      if (mountedRef.current) {
        setElapsedMs(Date.now() - startedAt)
      }
    }, 250)

    const session = startDeviceSpeechImpl({
      preferOffline: true,
      onPartial: (partial) => {
        if (mountedRef.current) setLivePartialPreview(partial)
      },
    })
    deviceSpeechRef.current = session

    try {
      const text = await session.promise
      if (!mountedRef.current || deviceSpeechRef.current !== session) return
      deviceSpeechRef.current = null
      clearTickTimer()
      if (!text.trim()) {
        setProblemMessage('No speech detected. Try speaking closer to the mic.')
        setUiState('problem')
        announce('No speech detected')
        return
      }
      commitTranscript(text)
    } catch (err: unknown) {
      if (!mountedRef.current) return
      const wasActive = deviceSpeechRef.current === session
      deviceSpeechRef.current = null
      clearTickTimer()
      if (!wasActive) return
      const msg = err instanceof Error && err.message ? err.message : 'Device speech failed.'
      if (msg.toLowerCase().includes('cancel')) {
        resetUi()
        return
      }
      setProblemMessage(msg)
      setUiState('problem')
      announce(msg)
    }
  }

  const handleStopRecording = async () => {
    const active = deviceSpeechRef.current
    if (!active) return
    deviceSpeechRef.current = null
    clearTickTimer()
    setUiState('transcribing')
    announce('Finishing transcription')
    try {
      const text = await active.stop()
      if (!mountedRef.current) return
      if (!text.trim()) {
        setProblemMessage('No speech detected. Try speaking closer to the mic.')
        setUiState('problem')
        return
      }
      commitTranscript(text)
    } catch (err: unknown) {
      if (!mountedRef.current) return
      const msg = err instanceof Error && err.message ? err.message : 'Device speech stopped.'
      setProblemMessage(msg)
      setUiState('problem')
    }
  }

  const handleCancelRecording = () => {
    clearTickTimer()
    deviceSpeechRef.current?.cancel()
    deviceSpeechRef.current = null
    resetUi()
    announce('Recording cancelled')
  }

  const reduceMotion = usePrefersReducedMotion()

  return (
    <div className="inline-flex flex-col items-end gap-1.5">
      <span className="sr-only" aria-live="polite">
        {liveAnnouncement}
      </span>

      {(uiState === 'idle' || uiState === 'done') && (
        <div className="inline-flex items-center gap-1.5">
          {uiState === 'done' && (
            <span className="text-[10px] font-semibold text-[var(--color-success)]">
              Inserted
            </span>
          )}
          <button
            type="button"
            data-icon-id="voice_dictate"
            disabled={disabled}
            aria-label={getIconAriaLabel('voice_dictate')}
            onPointerDown={captureSelection}
            onClick={() => void beginRecording()}
            className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:text-[var(--color-accent)] hover:border-[var(--color-accent)] active:scale-95 disabled:opacity-45"
          >
            <Mic size={13} />
          </button>
        </div>
      )}

      {uiState === 'recording' && (
        <div className="inline-flex flex-col items-end gap-1">
          <div className="inline-flex items-center gap-1.5 px-2 py-1 rounded-full bg-[var(--color-danger)]/10 border border-[var(--color-danger)]/40">
            <span
              className={`w-2 h-2 rounded-full bg-[var(--color-danger)] ${
                reduceMotion ? '' : 'animate-pulse'
              }`}
              aria-hidden="true"
            />
            <span className="text-[10px] font-bold text-[var(--color-ink)] tabular-nums">
              {formatElapsedMmSs(elapsedMs)}
            </span>
            <button
              type="button"
              onClick={() => void handleStopRecording()}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[10px] font-bold active:scale-95"
            >
              <Square size={9} fill="currentColor" />
              <span>Stop</span>
            </button>
            <button
              type="button"
              onClick={handleCancelRecording}
              className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[10px] font-semibold text-[var(--color-ink-soft)] active:scale-95"
            >
              <X size={10} />
              <span>Cancel</span>
            </button>
          </div>
          {livePartialPreview && (
            <span className="text-[10px] text-[var(--color-ink-soft)] max-w-[240px] break-words whitespace-normal">
              {livePartialPreview}
            </span>
          )}
        </div>
      )}

      {uiState === 'transcribing' && (
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)]">
          <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
            Finishing speech...
          </span>
        </div>
      )}

      {uiState === 'problem' && (
        <div
          role="alert"
          className="w-full max-w-[280px] p-2 rounded-[var(--radius-m)] border border-[var(--color-warn)]/50 bg-[var(--color-surface)] text-left space-y-1.5 shadow-xs"
        >
          <p className="text-[10px] leading-snug text-[var(--color-ink)] font-medium">
            {problemMessage}
          </p>
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => void beginRecording()}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-[10px] font-bold text-[var(--color-ink)]"
            >
              <RotateCcw size={10} />
              <span>Try again</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (onOpenVoiceSettings) onOpenVoiceSettings()
                else openVoiceCaptureSettings()
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-[10px] font-bold text-[var(--color-ink)]"
            >
              <Settings size={10} />
              <span>Voice settings</span>
            </button>
            <button
              type="button"
              onClick={resetUi}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
            >
              <span>Dismiss</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
