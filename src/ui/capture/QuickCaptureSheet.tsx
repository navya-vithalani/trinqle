import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Camera, Copy, Mic, Square, Stethoscope, Trash2, Video, X } from 'lucide-react'
import {
  DEFAULT_VIDEO_MAX_SECONDS,
  recordVideo,
  stopMediaStream,
  type RecordedVideoResult,
  type VideoRecordingSession,
} from '../../core/capture'
import { CameraCaptureModal } from './CameraCaptureModal'
import {
  startDeviceSpeechListening,
  startVoiceRecording,
  transcribeWithDeviceVoice,
  type DeviceSpeechSession,
  type RecorderSession,
} from '../../core/voice'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import { CaptureDiagnosticsModal } from './CaptureDiagnosticsModal'

interface QuickCaptureSheetProps {
  isOpen: boolean
  onClose: () => void
  onOpenVoiceSettings?: () => void
  returnFocusToRef?: React.RefObject<HTMLElement | null>
}

type ActiveFlow =
  | { kind: 'menu' }
  | { kind: 'voice_recording' }
  | { kind: 'voice_transcribing' }
  | { kind: 'voice_result'; text: string; engine: string }
  | { kind: 'photo_result'; url: string; width: number; height: number }
  | { kind: 'video_recording'; remainingSec: number }
  | { kind: 'video_result'; url: string; durationMs: number }
  | { kind: 'error'; message: string }

export const QuickCaptureSheet: React.FC<QuickCaptureSheetProps> = ({
  isOpen,
  onClose,
  onOpenVoiceSettings,
  returnFocusToRef,
}) => {
  const [voiceMode] = useSetting('voiceMode')
  const [localProvider] = useSetting('voiceLocalProvider')
  const [flow, setFlow] = useState<ActiveFlow>({ kind: 'menu' })
  const [diagnosticsOpen, setDiagnosticsOpen] = useState(false)
  const [cameraOpen, setCameraOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  const voiceSessionRef = useRef<RecorderSession | null>(null)
  const deviceSpeechRef = useRef<DeviceSpeechSession | null>(null)
  const videoSessionRef = useRef<VideoRecordingSession | null>(null)
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null)
  const objectUrlsRef = useRef<Set<string>>(new Set())
  const firstMenuItemRef = useRef<HTMLButtonElement | null>(null)
  const wasOpenRef = useRef(false)

  const cleanupMedia = useCallback(() => {
    deviceSpeechRef.current?.cancel()
    deviceSpeechRef.current = null
    voiceSessionRef.current?.cancel()
    voiceSessionRef.current = null
    videoSessionRef.current?.cancel()
    if (videoSessionRef.current?.stream) {
      stopMediaStream(videoSessionRef.current.stream)
    }
    videoSessionRef.current = null
    if (videoPreviewRef.current) {
      videoPreviewRef.current.srcObject = null
    }
    for (const u of objectUrlsRef.current) {
      try {
        URL.revokeObjectURL(u)
      } catch {
        // Ignore URL cleanup errors
      }
    }
    objectUrlsRef.current.clear()
  }, [])

  useBackLayer(isOpen && !diagnosticsOpen && !cameraOpen, () => {
    cleanupMedia()
    setFlow({ kind: 'menu' })
    onClose()
  }, { scrollLock: true })

  useEffect(() => {
    if (isOpen) {
      wasOpenRef.current = true
      const timer = window.setTimeout(() => {
        firstMenuItemRef.current?.focus()
      }, 0)
      return () => {
        window.clearTimeout(timer)
      }
    }
    cleanupMedia()
    setFlow({ kind: 'menu' })
    setDiagnosticsOpen(false)
    setCameraOpen(false)
    setCopied(false)
    if (wasOpenRef.current) {
      wasOpenRef.current = false
      const target = returnFocusToRef?.current
      if (target && typeof target.focus === 'function') {
        target.focus()
      }
    }
    return () => {
      cleanupMedia()
    }
  }, [isOpen, cleanupMedia, returnFocusToRef])

  if (!isOpen) return null

  const trackUrl = (blob: Blob): string => {
    const url = URL.createObjectURL(blob)
    objectUrlsRef.current.add(url)
    return url
  }

  const handleDiscard = () => {
    cleanupMedia()
    setCopied(false)
    setFlow({ kind: 'menu' })
  }

  const finishVoice = async (blob: Blob) => {
    setFlow({ kind: 'voice_transcribing' })
    const res = await transcribeWithDeviceVoice(blob)
    if (res.ok) {
      setFlow({ kind: 'voice_result', text: res.text, engine: res.engine })
    } else if (res.reason === 'voice_off') {
      if (onOpenVoiceSettings) onOpenVoiceSettings()
      else window.dispatchEvent(new CustomEvent('trinqle:open-voice-settings'))
      onClose()
    } else {
      setFlow({ kind: 'error', message: res.message })
    }
  }

  const startDeviceSpeechQuickCapture = async () => {
    const session = startDeviceSpeechListening({ preferOffline: true })
    deviceSpeechRef.current = session
    setFlow({ kind: 'voice_recording' })
    try {
      const text = await session.promise
      if (deviceSpeechRef.current !== session) return
      deviceSpeechRef.current = null
      setFlow({ kind: 'voice_result', text, engine: 'device' })
    } catch (err: unknown) {
      if (deviceSpeechRef.current !== session) return
      deviceSpeechRef.current = null
      setFlow({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Device speech failed.',
      })
    }
  }

  const handleVoiceAction = async () => {
    if (voiceMode === 'off') {
      if (onOpenVoiceSettings) onOpenVoiceSettings()
      else window.dispatchEvent(new CustomEvent('trinqle:open-voice-settings'))
      onClose()
      return
    }
    if (voiceMode === 'offline' && localProvider === 'device') {
      await startDeviceSpeechQuickCapture()
      return
    }
    try {
      const session = await startVoiceRecording({
        onMaxLimitReached: (rec) => {
          voiceSessionRef.current = null
          void finishVoice(rec.blob)
        },
        onError: (err) => {
          voiceSessionRef.current = null
          setFlow({ kind: 'error', message: err.message })
        },
      })
      voiceSessionRef.current = session
      setFlow({ kind: 'voice_recording' })
    } catch (err: unknown) {
      setFlow({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Unable to start voice recording.',
      })
    }
  }

  const handleStopVoice = async () => {
    const activeDevice = deviceSpeechRef.current
    if (activeDevice) {
      deviceSpeechRef.current = null
      setFlow({ kind: 'voice_transcribing' })
      try {
        const text = await activeDevice.stop()
        setFlow({ kind: 'voice_result', text, engine: 'device' })
      } catch (err: unknown) {
        setFlow({
          kind: 'error',
          message: err instanceof Error ? err.message : 'Device speech failed.',
        })
      }
      return
    }

    const active = voiceSessionRef.current
    if (!active) return
    voiceSessionRef.current = null
    try {
      const rec = await active.stop()
      await finishVoice(rec.blob)
    } catch (err: unknown) {
      setFlow({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Recording failed.',
      })
    }
  }

  const handlePhotoAction = () => {
    setCameraOpen(true)
  }

  const finishVideo = (res: RecordedVideoResult) => {
    if (videoPreviewRef.current) videoPreviewRef.current.srcObject = null
    const url = trackUrl(res.blob)
    setFlow({ kind: 'video_result', url, durationMs: res.durationMs })
  }

  const handleVideoAction = async () => {
    try {
      const session = await recordVideo({
        maxSeconds: DEFAULT_VIDEO_MAX_SECONDS,
        onTick: (rem) => setFlow({ kind: 'video_recording', remainingSec: rem }),
        onAutoStop: (res) => {
          videoSessionRef.current = null
          finishVideo(res)
        },
        onError: (err) => {
          videoSessionRef.current = null
          setFlow({ kind: 'error', message: err.message })
        },
      })
      videoSessionRef.current = session
      setFlow({ kind: 'video_recording', remainingSec: DEFAULT_VIDEO_MAX_SECONDS })
      if (videoPreviewRef.current) {
        videoPreviewRef.current.srcObject = session.stream
        void videoPreviewRef.current.play().catch(() => {})
      }
    } catch (err: unknown) {
      setFlow({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Unable to start video recording.',
      })
    }
  }

  const handleStopVideo = async () => {
    const active = videoSessionRef.current
    if (!active) return
    videoSessionRef.current = null
    try {
      const res = await active.stop()
      finishVideo(res)
    } catch (err: unknown) {
      setFlow({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Video recording failed.',
      })
    }
  }

  return (
    <>
      <div
        className="fixed inset-0 z-[80] flex items-end justify-center p-4 pb-20 bg-black/45 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-label="Quick capture menu"
        onClick={(e) => {
          if (e.target === e.currentTarget) {
            handleDiscard()
            onClose()
          }
        }}
      >
        <div
          className="w-full max-w-[360px] bg-[var(--color-surface)] border-2 border-[var(--color-line)] rounded-[var(--radius-l)] shadow-2xl p-3.5 space-y-3"
          role="menu"
          aria-label="Quick capture actions"
        >
          <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-2">
            <span className="text-xs font-extrabold text-[var(--color-ink)]">Quick capture</span>
            <button
              type="button"
              data-icon-id="modal_close"
              aria-label={getIconAriaLabel('modal_close', { subject: 'Quick capture' })}
              onClick={() => {
                handleDiscard()
                onClose()
              }}
              className="p-1 rounded-full text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
            >
              <X size={15} />
            </button>
          </div>

          {flow.kind === 'menu' && (
            <div className="grid grid-cols-2 gap-2">
              <button
                ref={firstMenuItemRef}
                type="button"
                role="menuitem"
                onClick={() => void handleVoiceAction()}
                className="min-h-[48px] px-3 py-2.5 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] flex items-center gap-2 text-xs font-bold text-[var(--color-ink)]"
              >
                <Mic size={15} className="text-[var(--color-accent)] shrink-0" />
                <span>Voice</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={handlePhotoAction}
                className="min-h-[48px] px-3 py-2.5 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] flex items-center gap-2 text-xs font-bold text-[var(--color-ink)]"
              >
                <Camera size={15} className="text-[var(--color-accent)] shrink-0" />
                <span>Photo</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => void handleVideoAction()}
                className="min-h-[48px] px-3 py-2.5 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] flex items-center gap-2 text-xs font-bold text-[var(--color-ink)]"
              >
                <Video size={15} className="text-[var(--color-accent)] shrink-0" />
                <span>Video</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => setDiagnosticsOpen(true)}
                className="min-h-[48px] px-3 py-2.5 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] flex items-center gap-2 text-xs font-bold text-[var(--color-ink)]"
              >
                <Stethoscope size={15} className="text-[var(--color-accent)] shrink-0" />
                <span>Check</span>
              </button>
            </div>
          )}

          {flow.kind === 'voice_recording' && (
            <div className="space-y-2.5">
              <p className="text-xs font-semibold text-[var(--color-ink)]">Recording voice...</p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => void handleStopVoice()}
                  className="min-h-[48px] flex-1 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Square size={11} fill="currentColor" />
                  <span>Stop</span>
                </button>
                <button
                  type="button"
                  onClick={handleDiscard}
                  className="min-h-[48px] px-4 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {flow.kind === 'voice_transcribing' && (
            <p className="text-xs text-[var(--color-ink-soft)] py-3 text-center">
              Transcribing speech...
            </p>
          )}

          {flow.kind === 'voice_result' && (
            <div className="space-y-2.5">
              <p className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                Transient preview ({flow.engine}, not saved)
              </p>
              <p className="p-2.5 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] text-xs text-[var(--color-ink)] leading-relaxed">
                {flow.text || '(No speech detected)'}
              </p>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await navigator.clipboard?.writeText(flow.text)
                      setCopied(true)
                    } catch {
                      // Ignore clipboard errors
                    }
                  }}
                  className="min-h-[48px] flex-1 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] inline-flex items-center justify-center gap-1.5"
                >
                  <Copy size={13} />
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDiscard}
                  className="min-h-[48px] flex-1 rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Trash2 size={13} />
                  <span>Discard</span>
                </button>
              </div>
            </div>
          )}

          {flow.kind === 'photo_result' && (
            <div className="space-y-2.5">
              <p className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                {flow.width}x{flow.height} transient photo (not saved)
              </p>
              <img
                src={flow.url}
                alt="Transient capture preview"
                className="w-full max-h-48 object-contain rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)]"
              />
              <button
                type="button"
                onClick={handleDiscard}
                className="min-h-[48px] w-full rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Trash2 size={13} />
                <span>Discard</span>
              </button>
            </div>
          )}

          {flow.kind === 'video_recording' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="text-[var(--color-ink)]">Recording video...</span>
                <span className="text-[var(--color-danger)] tabular-nums">
                  {flow.remainingSec}s left
                </span>
              </div>
              <video
                ref={videoPreviewRef}
                muted
                playsInline
                className="w-full max-h-40 rounded-[var(--radius-m)] bg-black"
              />
              <button
                type="button"
                onClick={() => void handleStopVideo()}
                className="min-h-[48px] w-full rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Square size={11} fill="currentColor" />
                <span>Stop video</span>
              </button>
            </div>
          )}

          {flow.kind === 'video_result' && (
            <div className="space-y-2.5">
              <p className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                {(flow.durationMs / 1000).toFixed(1)}s transient video (not saved)
              </p>
              <video
                src={flow.url}
                controls
                playsInline
                className="w-full max-h-48 rounded-[var(--radius-m)] bg-black"
              />
              <button
                type="button"
                onClick={handleDiscard}
                className="min-h-[48px] w-full rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1.5"
              >
                <Trash2 size={13} />
                <span>Discard</span>
              </button>
            </div>
          )}

          {flow.kind === 'error' && (
            <div className="space-y-2.5">
              <p className="text-xs text-[var(--color-danger)] font-medium">{flow.message}</p>
              <button
                type="button"
                onClick={handleDiscard}
                className="min-h-[48px] w-full rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)]"
              >
                Back
              </button>
            </div>
          )}
        </div>
      </div>

      <CaptureDiagnosticsModal
        isOpen={diagnosticsOpen}
        onClose={() => setDiagnosticsOpen(false)}
      />

      <CameraCaptureModal
        isOpen={cameraOpen}
        onClose={() => setCameraOpen(false)}
        onDiscardCapture={() => {
          setFlow({ kind: 'menu' })
        }}
      />
    </>
  )
}
