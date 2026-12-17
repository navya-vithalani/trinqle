import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, Camera, Copy, Mic, Square, Trash2, Type, X } from 'lucide-react'
import { CameraCaptureModal } from './CameraCaptureModal'
import {
  startDeviceSpeechListening,
  type DeviceSpeechSession,
} from '../../core/voice'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'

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
  | { kind: 'text_note' }
  | { kind: 'error'; message: string }

export const QuickCaptureSheet: React.FC<QuickCaptureSheetProps> = ({
  isOpen,
  onClose,
  onOpenVoiceSettings,
  returnFocusToRef,
}) => {
  const [voiceMode] = useSetting('voiceMode')
  const [flow, setFlow] = useState<ActiveFlow>({ kind: 'menu' })
  const [textDraft, setTextDraft] = useState('')
  const [cameraOpen, setCameraOpen] = useState(false)
  const [copied, setCopied] = useState(false)

  const deviceSpeechRef = useRef<DeviceSpeechSession | null>(null)
  const firstMenuItemRef = useRef<HTMLButtonElement | null>(null)
  const wasOpenRef = useRef(false)

  const cleanupMedia = useCallback(() => {
    deviceSpeechRef.current?.cancel()
    deviceSpeechRef.current = null
  }, [])

  useBackLayer(isOpen && !cameraOpen, () => {
    cleanupMedia()
    setFlow({ kind: 'menu' })
    setTextDraft('')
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
    setTextDraft('')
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

  const handleDiscard = () => {
    cleanupMedia()
    setCopied(false)
    setTextDraft('')
    setFlow({ kind: 'menu' })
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
    await startDeviceSpeechQuickCapture()
  }

  const handleStopVoice = async () => {
    const activeDevice = deviceSpeechRef.current
    if (!activeDevice) return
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
  }

  const handleCameraAction = () => {
    setCameraOpen(true)
  }

  const handleTextAction = () => {
    setTextDraft('')
    setFlow({ kind: 'text_note' })
  }

  const anchorPos = (() => {
    if (typeof window === 'undefined') return { x: 195, y: 740, width: 390, height: 844 }
    const w = window.innerWidth || 390
    const h = window.innerHeight || 844
    const rect = returnFocusToRef?.current?.getBoundingClientRect()
    if (rect && rect.width > 0 && rect.height > 0) {
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, width: w, height: h }
    }
    return { x: Math.round(w * 0.5), y: Math.max(180, h - 120), width: w, height: h }
  })()

  const centerX = Math.max(36, Math.min(anchorPos.width - 36, Math.round(anchorPos.x)))
  const centerY = Math.max(36, Math.min(anchorPos.height - 80, Math.round(anchorPos.y)))
  const fanDown = centerY < 160
  const nearLeft = centerX < 136
  const nearRight = centerX > anchorPos.width - 136
  const radialRadius = nearLeft || nearRight ? 100 : 96
  const [typeDeg, voiceDeg, mediaDeg] = fanDown
    ? nearLeft
      ? [0, 45, 90]
      : nearRight
        ? [180, 135, 90]
        : [145, 90, 35]
    : nearLeft
      ? [0, -45, -90]
      : nearRight
        ? [-180, -135, -90]
        : [-145, -90, -35]
  const polarOffset = (deg: number, r: number) => ({
    dx: Math.round(Math.cos((deg * Math.PI) / 180) * r),
    dy: Math.round(Math.sin((deg * Math.PI) / 180) * r),
  })

  const radialSphereOffsets = [
    {
      id: 'type',
      label: 'Type',
      iconId: 'capture_type',
      ...polarOffset(typeDeg, radialRadius),
      icon: Type,
      onClick: handleTextAction,
      ref: firstMenuItemRef,
    },
    {
      id: 'voice',
      label: 'Voice',
      iconId: 'capture_voice',
      ...polarOffset(voiceDeg, radialRadius),
      icon: Mic,
      onClick: () => void handleVoiceAction(),
      ref: undefined,
    },
    {
      id: 'media',
      label: 'Media',
      iconId: 'capture_media',
      ...polarOffset(mediaDeg, radialRadius),
      icon: Camera,
      onClick: handleCameraAction,
      ref: undefined,
    },
  ]

  if (flow.kind === 'menu' && !cameraOpen) {
    return (
      <>
        <div
          className="fixed inset-0 z-[80] bg-[var(--color-ink)]/45 backdrop-blur-xs"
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
          <div role="menu" aria-label="Quick capture actions">
            {radialSphereOffsets.map((opt) => {
              const Icon = opt.icon
              const clampedX = Math.max(
                38,
                Math.min(anchorPos.width - 38, centerX + opt.dx)
              )
              const clampedY = Math.max(
                38,
                Math.min(anchorPos.height - 80, centerY + opt.dy)
              )
              return (
                <button
                  key={opt.id}
                  ref={opt.ref}
                  type="button"
                  role="menuitem"
                  data-icon-id={opt.iconId}
                  onClick={opt.onClick}
                  style={{
                    left: `${clampedX}px`,
                    top: `${clampedY}px`,
                    transform: 'translate(-50%, -50%)',
                  }}
                  className="fixed w-16 h-16 rounded-full border-2 border-[var(--color-accent)] bg-[var(--color-surface)] text-[var(--color-ink)] shadow-2xl flex flex-col items-center justify-center gap-0.5 hover:scale-105 active:scale-95 transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
                >
                  <Icon size={18} className="text-[var(--color-accent)]" />
                  <span className="text-[11px] font-bold leading-none">{opt.label}</span>
                </button>
              )
            })}

            <button
              type="button"
              data-icon-id="modal_close"
              aria-label={getIconAriaLabel('modal_close', { subject: 'Quick capture' })}
              onClick={() => {
                handleDiscard()
                onClose()
              }}
              style={{
                left: `${centerX}px`,
                top: `${centerY}px`,
                transform: 'translate(-50%, -50%)',
              }}
              className="fixed w-12 h-12 rounded-full border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] shadow-xl flex items-center justify-center"
            >
              <X size={18} />
            </button>
          </div>
        </div>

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

  return (
    <>
      <div
        className="fixed inset-0 z-[80] flex items-end justify-center p-4 pb-20 bg-[var(--color-ink)]/45 backdrop-blur-xs"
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

          {flow.kind === 'text_note' && (
            <div className="space-y-2.5">
              <p className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                Transient note (not saved)
              </p>
              <textarea
                autoFocus
                rows={4}
                aria-label="Quick capture text"
                value={textDraft}
                onChange={(e) => {
                  setCopied(false)
                  setTextDraft(e.target.value)
                }}
                placeholder="Write a quick note..."
                className="w-full rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)] resize-y"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCopied(false)
                    setFlow({ kind: 'menu' })
                  }}
                  className="min-h-[48px] px-3.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] inline-flex items-center justify-center gap-1"
                >
                  <ArrowLeft size={13} />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  disabled={!textDraft.trim()}
                  onClick={async () => {
                    try {
                      await navigator.clipboard?.writeText(textDraft)
                      setCopied(true)
                    } catch {
                      // Ignore clipboard errors
                    }
                  }}
                  className="min-h-[48px] flex-1 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] inline-flex items-center justify-center gap-1.5 disabled:opacity-45"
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
