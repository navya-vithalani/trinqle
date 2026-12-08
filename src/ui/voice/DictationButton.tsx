import React, { useEffect, useRef, useState } from 'react'
import { Mic, Square, X, RotateCcw, Download, ArrowLeftRight } from 'lucide-react'
import {
  MicPermissionError,
  downloadOfflineModel,
  insertTranscriptIntoText,
  startVoiceRecording,
  transcribeWithDeviceVoice,
  type OfflineModelProgress,
  type RecorderSession,
  type StartRecordingOptions,
  type TranscribeVoiceOptions,
  type VoiceEngineId,
  type VoiceMode,
  type VoiceRecordingResult,
  type VoiceTranscriptionOutcome,
} from '../../core/voice'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useSetting } from '../hooks/useSetting'

export type DictationUiState =
  | 'idle'
  | 'asking'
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
  // Optional overrides for deterministic unit/component testing
  voiceModeOverride?: VoiceMode
  startRecorderImpl?: (opts: StartRecordingOptions) => Promise<RecorderSession>
  transcribeImpl?: (
    blob: Blob,
    opts?: TranscribeVoiceOptions
  ) => Promise<VoiceTranscriptionOutcome>
  downloadModelImpl?: (onProgress?: (p: OfflineModelProgress) => void) => Promise<void>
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

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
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
  startRecorderImpl = startVoiceRecording,
  transcribeImpl = transcribeWithDeviceVoice,
  downloadModelImpl = downloadOfflineModel,
}) => {
  const [storedVoiceMode] = useSetting('voiceMode')
  const [onlineEnabled] = useSetting('voiceOnlineEnabled')
  const [groqApiKey] = useSetting('voiceGroqApiKey')
  const effectiveMode = voiceModeOverride ?? storedVoiceMode

  const [uiState, setUiState] = useState<DictationUiState>('idle')
  const [elapsedMs, setElapsedMs] = useState(0)
  const [nearLimitWarn, setNearLimitWarn] = useState(false)
  const [activeEngineLabel, setActiveEngineLabel] = useState('speech')
  const [problemMessage, setProblemMessage] = useState('')
  const [canOfferDownload, setCanOfferDownload] = useState(false)
  const [canSwitchEngine, setCanSwitchEngine] = useState(false)
  const [isDownloadingModel, setIsDownloadingModel] = useState(false)
  const [downloadPct, setDownloadPct] = useState(0)
  const [liveAnnouncement, setLiveAnnouncement] = useState('')
  const [lastEngineTried, setLastEngineTried] = useState<VoiceEngineId | undefined>(undefined)

  const sessionRef = useRef<RecorderSession | null>(null)
  const audioBlobRef = useRef<Blob | null>(null)
  const abortRef = useRef<AbortController | null>(null)
  const selectionRef = useRef<{ start: number | null; end: number | null }>({
    start: null,
    end: null,
  })
  const mountedRef = useRef(true)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      sessionRef.current?.cancel()
      sessionRef.current = null
      abortRef.current?.abort()
      abortRef.current = null
      audioBlobRef.current = null
    }
  }, [])

  const captureSelection = () => {
    const el = targetRef?.current
    if (el) {
      selectionRef.current = {
        start: el.selectionStart,
        end: el.selectionEnd,
      }
    } else {
      selectionRef.current = { start: value.length, end: value.length }
    }
  }

  const announce = (msg: string) => {
    if (!mountedRef.current) return
    setLiveAnnouncement(msg)
  }

  const clearAudioAndReset = () => {
    audioBlobRef.current = null
    setProblemMessage('')
    setCanOfferDownload(false)
    setCanSwitchEngine(false)
    setUiState('idle')
  }

  const runTranscription = async (blob: Blob, forceEngine?: VoiceEngineId) => {
    if (!mountedRef.current) return
    abortRef.current?.abort()
    const controller = new AbortController()
    abortRef.current = controller

    const engineForLabel: VoiceEngineId =
      forceEngine ??
      (effectiveMode === 'online_first' && onlineEnabled && Boolean(groqApiKey)
        ? 'groq'
        : 'local')

    setActiveEngineLabel(engineForLabel === 'groq' ? 'Groq' : 'offline Whisper')
    setUiState('transcribing')
    setProblemMessage('')
    announce(`Transcribing with ${engineForLabel === 'groq' ? 'Groq' : 'offline Whisper'}`)

    try {
      const outcome = await transcribeImpl(blob, {
        signal: controller.signal,
        forceEngine,
      })
      if (!mountedRef.current || controller.signal.aborted) return

      if (outcome.ok) {
        const inserted = insertTranscriptIntoText({
          currentValue: value,
          transcript: outcome.text,
          multiline,
          selectionStart: selectionRef.current.start,
          selectionEnd: selectionRef.current.end,
          maxLength,
        })
        audioBlobRef.current = null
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
        return
      }

      if (outcome.reason === 'voice_off') {
        audioBlobRef.current = null
        setUiState('idle')
        if (onOpenVoiceSettings) onOpenVoiceSettings()
        else openVoiceCaptureSettings()
        return
      }

      if (outcome.reason === 'cancelled') {
        clearAudioAndReset()
        return
      }

      if (outcome.reason === 'empty_audio') {
        audioBlobRef.current = null
      }

      setLastEngineTried(outcome.lastEngineTried)
      setProblemMessage(outcome.message)
      setCanOfferDownload(Boolean(outcome.canOfferDownload))
      setCanSwitchEngine(Boolean(outcome.canSwitchEngine) || Boolean(audioBlobRef.current))
      setUiState('problem')
      announce(outcome.message)
    } catch (err: unknown) {
      if (!mountedRef.current) return
      const msg = err instanceof Error && err.message ? err.message : 'Transcription failed.'
      setProblemMessage(msg)
      setCanOfferDownload(false)
      setCanSwitchEngine(Boolean(audioBlobRef.current))
      setUiState('problem')
      announce(msg)
    }
  }

  const beginRecording = async () => {
    if (disabled) return
    if (effectiveMode === 'off') {
      if (onOpenVoiceSettings) onOpenVoiceSettings()
      else openVoiceCaptureSettings()
      return
    }

    captureSelection()
    audioBlobRef.current = null
    setProblemMessage('')
    setCanOfferDownload(false)
    setCanSwitchEngine(false)
    setElapsedMs(0)
    setNearLimitWarn(false)
    setUiState('asking')
    announce('Asking for microphone permission')

    try {
      const session = await startRecorderImpl({
        onTick: (ms) => {
          if (mountedRef.current) setElapsedMs(ms)
        },
        onWarning: () => {
          if (mountedRef.current) {
            setNearLimitWarn(true)
            announce('Recording limit in 30 seconds')
          }
        },
        onMaxLimitReached: (result: VoiceRecordingResult) => {
          if (!mountedRef.current) return
          sessionRef.current = null
          audioBlobRef.current = result.blob
          void runTranscription(result.blob)
        },
        onError: (err) => {
          if (!mountedRef.current) return
          sessionRef.current = null
          setProblemMessage(err.message)
          setUiState('problem')
          announce(err.message)
        },
      })
      if (!mountedRef.current) {
        session.cancel()
        return
      }
      sessionRef.current = session
      setUiState('recording')
      announce('Recording started')
    } catch (err: unknown) {
      if (!mountedRef.current) return
      const msg =
        err instanceof MicPermissionError
          ? err.message
          : err instanceof Error && err.message
            ? err.message
            : 'Unable to start recording.'
      setProblemMessage(msg)
      setCanOfferDownload(false)
      setCanSwitchEngine(false)
      setUiState('problem')
      announce(msg)
    }
  }

  const handleStopRecording = async () => {
    const active = sessionRef.current
    if (!active) return
    sessionRef.current = null
    try {
      const result = await active.stop()
      if (!mountedRef.current) return
      audioBlobRef.current = result.blob
      await runTranscription(result.blob)
    } catch (err: unknown) {
      if (!mountedRef.current) return
      const msg = err instanceof Error && err.message ? err.message : 'Recording stopped.'
      setProblemMessage(msg)
      setUiState('problem')
      announce(msg)
    }
  }

  const handleCancelRecording = () => {
    sessionRef.current?.cancel()
    sessionRef.current = null
    abortRef.current?.abort()
    clearAudioAndReset()
    announce('Recording cancelled')
  }

  const handleDownloadOfflineModel = async () => {
    if (isDownloadingModel) return
    setIsDownloadingModel(true)
    setDownloadPct(0)
    announce('Downloading offline speech model')
    try {
      await downloadModelImpl((p) => {
        if (mountedRef.current) setDownloadPct(p.progressPct)
      })
      if (!mountedRef.current) return
      setIsDownloadingModel(false)
      setCanOfferDownload(false)
      if (audioBlobRef.current) {
        await runTranscription(audioBlobRef.current, 'local')
      } else {
        setUiState('idle')
      }
    } catch (err: unknown) {
      if (!mountedRef.current) return
      setIsDownloadingModel(false)
      setProblemMessage(
        err instanceof Error && err.message ? err.message : 'Model download failed.'
      )
    }
  }

  const handleTryAgain = () => {
    if (audioBlobRef.current) {
      void runTranscription(audioBlobRef.current)
    } else {
      void beginRecording()
    }
  }

  const handleSwitchEngine = () => {
    if (!audioBlobRef.current) {
      if (onOpenVoiceSettings) onOpenVoiceSettings()
      else openVoiceCaptureSettings()
      return
    }
    const nextEngine: VoiceEngineId = lastEngineTried === 'groq' ? 'local' : 'groq'
    void runTranscription(audioBlobRef.current, nextEngine)
  }

  const reduceMotion = prefersReducedMotion()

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
            onClick={() => void beginRecording()}
            className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:text-[var(--color-accent)] hover:border-[var(--color-accent)] active:scale-95 disabled:opacity-45"
          >
            <Mic size={13} />
          </button>
        </div>
      )}

      {uiState === 'asking' && (
        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)]">
          Asking for mic...
        </span>
      )}

      {uiState === 'recording' && (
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
          {nearLimitWarn && (
            <span className="text-[10px] font-semibold text-[var(--color-warn)]">
              5m cap soon
            </span>
          )}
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
      )}

      {uiState === 'transcribing' && (
        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)]">
          <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
            Transcribing ({activeEngineLabel})...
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
            {canOfferDownload && (
              <button
                type="button"
                disabled={isDownloadingModel}
                onClick={() => void handleDownloadOfflineModel()}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[10px] font-bold disabled:opacity-50"
              >
                <Download size={10} />
                <span>
                  {isDownloadingModel
                    ? `Downloading ${downloadPct}%`
                    : 'Download offline model'}
                </span>
              </button>
            )}
            <button
              type="button"
              onClick={handleTryAgain}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-[10px] font-bold text-[var(--color-ink)]"
            >
              <RotateCcw size={10} />
              <span>Try again</span>
            </button>
            {canSwitchEngine && (
              <button
                type="button"
                onClick={handleSwitchEngine}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-[10px] font-bold text-[var(--color-ink)]"
              >
                <ArrowLeftRight size={10} />
                <span>Use another engine</span>
              </button>
            )}
            {audioBlobRef.current && (
              <button
                type="button"
                onClick={clearAudioAndReset}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full text-[10px] font-semibold text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
              >
                <span>Discard</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
