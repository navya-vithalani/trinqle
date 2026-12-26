import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  Camera,
  Check,
  Mic,
  Pause,
  Play,
  Square,
  Trash2,
  Type,
  X,
} from 'lucide-react'
import { CameraCaptureModal } from './CameraCaptureModal'
import {
  DEFAULT_AUDIO_MAX_SECONDS,
  DEFAULT_AUDIO_WARNING_SECONDS,
  recordAudio,
  type AudioRecordingSession,
  type GalleryPickResult,
} from '../../core/capture'
import { saveMedia } from '../../core/media'
import { CaptureRepository, EntryRepository, StudioRepository } from '../../data/repositories'
import { type Capture, type Jar, type Trinket } from '../../data/types'
import { isTrinketVisible, type ShowWhenContext } from '../../core/showWhen'
import { logicalDateFromBoundary } from '../../core/logicalDay'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { LIMITS } from '../../core/limits'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import { TrinketShapeTile } from '../components/TrinketShapeTile'
import { VoiceLevelBars } from '../components/VoiceWaveform'
import { DictationButton } from '../voice/DictationButton'
import {
  computeQuickCaptureRadialLayout,
  type RadialPoint,
  type RadialRingLayout,
} from './radialLayout'

export type { RadialPoint, RadialRingLayout }

function formatSecClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${m}:${String(rem).padStart(2, '0')}`
}

interface QuickCaptureSheetProps {
  isOpen: boolean
  anchorPoint?: { x: number; y: number } | null
  showWhenCtx?: ShowWhenContext
  onClose: () => void
  onCaptured?: (capture: Capture) => void
  onOpenStructuring?: (captureId: string) => void
  onOpenPinnedTrinket?: (req: { date: string; trinketId: string; entryId?: string }) => void
  onOpenVoiceSettings?: () => void
  returnFocusToRef?: React.RefObject<HTMLElement | null>
}

type ActiveFlow =
  | { kind: 'menu' }
  | { kind: 'text_note' }
  | {
      kind: 'voice_recording'
      elapsedSec: number
      remainingSec: number
      warningReached: boolean
      paused: boolean
      level: number
    }
  | { kind: 'saving'; label: string }
  | { kind: 'post_save'; capture: Capture }
  | { kind: 'error'; message: string }

export const QuickCaptureSheet: React.FC<QuickCaptureSheetProps> = ({
  isOpen,
  anchorPoint = null,
  showWhenCtx,
  onClose,
  onCaptured,
  onOpenStructuring,
  onOpenPinnedTrinket,
  returnFocusToRef,
}) => {
  const [dayStartsAt] = useSetting('dayStartsAt')
  const [flow, setFlow] = useState<ActiveFlow>({ kind: 'menu' })
  const [menuEntered, setMenuEntered] = useState(false)
  const [textDraft, setTextDraft] = useState('')
  const [postSaveLabel, setPostSaveLabel] = useState('')
  const [cameraOpen, setCameraOpen] = useState(false)
  const [pinnedTrinkets, setPinnedTrinkets] = useState<Array<{ trinket: Trinket; jar?: Jar }>>([])

  const audioSessionRef = useRef<AudioRecordingSession | null>(null)
  const textAreaRef = useRef<HTMLTextAreaElement | null>(null)
  const firstMenuItemRef = useRef<HTMLButtonElement | null>(null)
  const wasOpenRef = useRef(false)

  const cleanupMedia = useCallback(() => {
    audioSessionRef.current?.cancel()
    audioSessionRef.current = null
  }, [])

  useBackLayer(
    isOpen && !cameraOpen,
    () => {
      cleanupMedia()
      setFlow({ kind: 'menu' })
      setTextDraft('')
      setPostSaveLabel('')
      onClose()
    },
    { scrollLock: true }
  )

  useEffect(() => {
    if (!isOpen) {
      cleanupMedia()
      setFlow({ kind: 'menu' })
      setTextDraft('')
      setPostSaveLabel('')
      setCameraOpen(false)
      if (wasOpenRef.current) {
        wasOpenRef.current = false
        const target = returnFocusToRef?.current
        if (target && typeof target.focus === 'function') {
          target.focus()
        }
      }
      return
    }

    wasOpenRef.current = true
    const timer = window.setTimeout(() => {
      firstMenuItemRef.current?.focus()
    }, 0)
    return () => {
      window.clearTimeout(timer)
      cleanupMedia()
    }
  }, [isOpen, cleanupMedia, returnFocusToRef])

  useEffect(() => {
    if (!isOpen) return
    let cancelled = false
    const ctxDate = showWhenCtx?.date ?? logicalDateFromBoundary(new Date(), dayStartsAt || '03:00')
    const ctxDayStartsAt = showWhenCtx?.dayStartsAt ?? (dayStartsAt || '03:00')
    const ctxCycleActive = showWhenCtx?.cycleActive
    const effectiveCtx: ShowWhenContext = {
      date: ctxDate,
      now: new Date(),
      dayStartsAt: ctxDayStartsAt,
      cycleActive: ctxCycleActive,
    }

    void Promise.all([
      new StudioRepository().getJars(),
      new StudioRepository().getTrinkets(),
    ])
      .then(([jars, trinkets]) => {
        if (cancelled) return
        const jarById = new Map(jars.map((j) => [j.id, j]))
        const visiblePinned = trinkets
          .filter(
            (t) =>
              Boolean(t.pinToCapture) &&
              isTrinketVisible(t, jarById.get(t.jarId), effectiveCtx)
          )
          .slice(0, 3)
          .map((trinket) => ({ trinket, jar: jarById.get(trinket.jarId) }))
        setPinnedTrinkets(visiblePinned)
      })
      .catch(() => {
        if (!cancelled) setPinnedTrinkets([])
      })

    return () => {
      cancelled = true
    }
  }, [
    isOpen,
    showWhenCtx?.date,
    showWhenCtx?.dayStartsAt,
    showWhenCtx?.cycleActive,
    dayStartsAt,
  ])

  const effectiveLogicalDate = useMemo(
    () => showWhenCtx?.date ?? logicalDateFromBoundary(new Date(), dayStartsAt || '03:00'),
    [showWhenCtx?.date, dayStartsAt]
  )

  useEffect(() => {
    if (!isOpen || flow.kind !== 'menu' || cameraOpen) {
      setMenuEntered(false)
      return
    }
    const rafId = window.requestAnimationFrame(() => setMenuEntered(true))
    return () => window.cancelAnimationFrame(rafId)
  }, [isOpen, flow.kind, cameraOpen])

  if (!isOpen) return null

  const handleDiscardAndMenu = () => {
    cleanupMedia()
    setTextDraft('')
    setPostSaveLabel('')
    setFlow({ kind: 'menu' })
  }

  const finishCaptureSave = (saved: Capture) => {
    setPostSaveLabel('')
    setFlow({ kind: 'post_save', capture: saved })
    onCaptured?.(saved)
  }

  const handleSaveTextCapture = async () => {
    const trimmed = textDraft.trim()
    if (!trimmed) return
    setFlow({ kind: 'saving', label: 'Saving note...' })
    try {
      const saved = await new CaptureRepository().createCapture({
        type: 'text',
        text: trimmed,
        date: effectiveLogicalDate,
      })
      setTextDraft('')
      finishCaptureSave(saved)
    } catch (err: unknown) {
      setFlow({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Unable to save text capture.',
      })
    }
  }

  const handleStartVoiceCapture = async () => {
    setFlow({
      kind: 'voice_recording',
      elapsedSec: 0,
      remainingSec: DEFAULT_AUDIO_MAX_SECONDS,
      warningReached: false,
      paused: false,
      level: 0,
    })
    try {
      const session = await recordAudio({
        maxSeconds: DEFAULT_AUDIO_MAX_SECONDS,
        warningSeconds: DEFAULT_AUDIO_WARNING_SECONDS,
        onTick: (elapsedSec, remainingSec, warningReached) => {
          setFlow((cur) =>
            cur.kind === 'voice_recording'
              ? { ...cur, elapsedSec, remainingSec, warningReached }
              : cur
          )
        },
        onLevel: (level) => {
          setFlow((cur) => (cur.kind === 'voice_recording' ? { ...cur, level } : cur))
        },
        onAutoStop: async (res) => {
          audioSessionRef.current = null
          setFlow({ kind: 'saving', label: 'Saving voice recording...' })
          try {
            const media = await saveMedia({
              kind: 'audio',
              blob: res.blob,
              mime: res.mimeType,
              durationSec: Math.max(1, Math.round(res.durationMs / 1000)),
              source: 'recorder',
            })
            const saved = await new CaptureRepository().createCapture({
              type: 'voice',
              mediaId: media.id,
              date: effectiveLogicalDate,
            })
            finishCaptureSave(saved)
          } catch (err: unknown) {
            setFlow({
              kind: 'error',
              message: err instanceof Error ? err.message : 'Unable to save voice capture.',
            })
          }
        },
        onError: (err) => {
          audioSessionRef.current = null
          setFlow({ kind: 'error', message: err.message })
        },
      })
      audioSessionRef.current = session
    } catch (err: unknown) {
      audioSessionRef.current = null
      setFlow({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Microphone capture is unavailable.',
      })
    }
  }

  const handleStopAndSaveVoice = async () => {
    const session = audioSessionRef.current
    if (!session) return
    audioSessionRef.current = null
    setFlow({ kind: 'saving', label: 'Saving voice recording...' })
    try {
      const res = await session.stop()
      const media = await saveMedia({
        kind: 'audio',
        blob: res.blob,
        mime: res.mimeType,
        durationSec: Math.max(1, Math.round(res.durationMs / 1000)),
        source: 'recorder',
      })
      const saved = await new CaptureRepository().createCapture({
        type: 'voice',
        mediaId: media.id,
        date: effectiveLogicalDate,
      })
      finishCaptureSave(saved)
    } catch (err: unknown) {
      setFlow({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Unable to save voice recording.',
      })
    }
  }

  const handleSaveMediaCapture = async (picked: GalleryPickResult) => {
    setFlow({ kind: 'saving', label: 'Saving media...' })
    try {
      if (picked.kind === 'photo') {
        const media = await saveMedia({
          kind: 'photo',
          blob: picked.result.blob,
          mime: picked.result.blob.type || 'image/jpeg',
          width: picked.result.width,
          height: picked.result.height,
          source: picked.result.source,
        })
        const saved = await new CaptureRepository().createCapture({
          type: 'photo',
          mediaId: media.id,
          date: effectiveLogicalDate,
        })
        finishCaptureSave(saved)
        return
      }
      const media = await saveMedia({
        kind: 'video',
        blob: picked.result.blob,
        mime: picked.result.mimeType,
        durationSec: Math.max(1, Math.round(picked.result.durationMs / 1000)),
        source: 'camera',
      })
      const saved = await new CaptureRepository().createCapture({
        type: 'video',
        mediaId: media.id,
        date: effectiveLogicalDate,
      })
      finishCaptureSave(saved)
    } catch (err: unknown) {
      setFlow({
        kind: 'error',
        message: err instanceof Error ? err.message : 'Unable to save media capture.',
      })
    }
  }

  const handleTapPinnedTrinket = async (t: Trinket) => {
    try {
      const existing = t.repeats
        ? []
        : await new EntryRepository().getEntriesForTrinketAndDate(effectiveLogicalDate, t.id)
      const entryId = !t.repeats && existing.length > 0 ? existing[0].id : undefined
      handleDiscardAndMenu()
      onClose()
      onOpenPinnedTrinket?.({
        date: effectiveLogicalDate,
        trinketId: t.id,
        entryId,
      })
    } catch {
      onClose()
      onOpenPinnedTrinket?.({ date: effectiveLogicalDate, trinketId: t.id })
    }
  }

  const applyPostSaveLabelIfAny = async (capture: Capture): Promise<Capture> => {
    const trimmed = postSaveLabel.trim()
    if (!trimmed) return capture
    const updated = await new CaptureRepository().updateCapture(capture.id, {
      label: trimmed,
      labelAuto: false,
    })
    onCaptured?.(updated)
    return updated
  }

  const anchorPos = (() => {
    if (typeof window === 'undefined') return { x: 195, y: 740, width: 390, height: 844 }
    const w = window.innerWidth || 390
    const h = window.innerHeight || 844
    if (anchorPoint && Number.isFinite(anchorPoint.x) && Number.isFinite(anchorPoint.y)) {
      return { x: anchorPoint.x, y: anchorPoint.y, width: w, height: h }
    }
    const rect = returnFocusToRef?.current?.getBoundingClientRect()
    if (rect && rect.width > 0 && rect.height > 0) {
      return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2, width: w, height: h }
    }
    return { x: Math.round(w * 0.5), y: Math.max(180, h - 120), width: w, height: h }
  })()

  const fixedActions = [
    {
      id: 'type',
      label: 'Type',
      iconId: 'capture_type',
      icon: Type,
      onClick: () => {
        setTextDraft('')
        setFlow({ kind: 'text_note' })
      },
      ref: firstMenuItemRef,
      pinned: false as const,
    },
    {
      id: 'voice',
      label: 'Voice',
      iconId: 'capture_voice',
      icon: Mic,
      onClick: () => void handleStartVoiceCapture(),
      ref: undefined,
      pinned: false as const,
    },
    {
      id: 'media',
      label: 'Media',
      iconId: 'capture_media',
      icon: Camera,
      onClick: () => setCameraOpen(true),
      ref: undefined,
      pinned: false as const,
    },
  ]

  const pinnedActions = pinnedTrinkets.map(({ trinket, jar }) => ({
    id: `pinned_${trinket.id}`,
    label: trinket.title,
    iconId: 'trinket_shape',
    shape: trinket.shape,
    trinketId: trinket.id,
    color: jar?.color ?? 'amber',
    iconName: trinket.icon ?? jar?.icon,
    onClick: () => void handleTapPinnedTrinket(trinket),
    ref: undefined,
    pinned: true as const,
  }))

  const allRadialActions = [...fixedActions, ...pinnedActions]
  const radialLayout = computeQuickCaptureRadialLayout({
    anchorX: anchorPos.x,
    anchorY: anchorPos.y,
    viewportW: anchorPos.width,
    viewportH: anchorPos.height,
    itemCount: allRadialActions.length,
  })

  if (flow.kind === 'menu' && !cameraOpen) {
    const xPos =
      menuEntered || !radialLayout.pushedFromAnchor
        ? radialLayout.center
        : { x: anchorPos.x, y: anchorPos.y }

    return (
      <>
        <div
          className="fixed inset-0 z-[80] bg-[var(--color-ink)]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Quick capture menu"
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              handleDiscardAndMenu()
              onClose()
            }
          }}
        >
          <div role="menu" aria-label="Quick capture actions" className="fixed inset-0 pointer-events-none">
            {allRadialActions.map((opt, idx) => {
              const pt = radialLayout.items[idx] ?? radialLayout.center
              if (opt.pinned) {
                return (
                  <button
                    key={opt.id}
                    ref={opt.ref}
                    type="button"
                    role="menuitem"
                    data-icon-id={opt.iconId}
                    onClick={opt.onClick}
                    style={{
                      left: `${pt.x}px`,
                      top: `${pt.y}px`,
                      transform: menuEntered
                        ? 'translate(-50%, -50%) scale(1)'
                        : 'translate(-50%, -50%) scale(0.82)',
                    }}
                    className="fixed pointer-events-auto flex flex-col items-center justify-center gap-0.5 transition-[transform,opacity] duration-200 ease-out hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
                  >
                    <TrinketShapeTile
                      shape={opt.shape}
                      trinketId={opt.trinketId}
                      color={opt.color}
                      icon={opt.iconName}
                      size="md"
                    />
                    <span className="text-[9px] font-bold leading-none text-center max-w-[74px] break-words whitespace-normal px-1.5 py-0.5 rounded-full bg-[var(--color-surface)]/95 border border-[var(--color-line)] text-[var(--color-ink)] shadow-sm">
                      {opt.label}
                    </span>
                  </button>
                )
              }

              const Icon = opt.icon
              return (
                <button
                  key={opt.id}
                  ref={opt.ref}
                  type="button"
                  role="menuitem"
                  data-icon-id={opt.iconId}
                  onClick={opt.onClick}
                  style={{
                    left: `${pt.x}px`,
                    top: `${pt.y}px`,
                    transform: menuEntered
                      ? 'translate(-50%, -50%) scale(1)'
                      : 'translate(-50%, -50%) scale(0.82)',
                  }}
                  className="fixed pointer-events-auto w-14 h-14 rounded-full border-2 border-[var(--color-accent)] bg-[var(--color-surface)] text-[var(--color-ink)] shadow-2xl flex flex-col items-center justify-center gap-0.5 transition-[transform,opacity] duration-200 ease-out hover:scale-105 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)]"
                >
                  <Icon size={17} className="text-[var(--color-accent)]" />
                  <span className="text-[10px] font-bold leading-none text-center max-w-full break-words whitespace-normal px-0.5">
                    {opt.label}
                  </span>
                </button>
              )
            })}

            <button
              type="button"
              data-icon-id="modal_close"
              aria-label={getIconAriaLabel('modal_close', { subject: 'Quick capture' })}
              onClick={() => {
                handleDiscardAndMenu()
                onClose()
              }}
              style={{
                left: `${xPos.x}px`,
                top: `${xPos.y}px`,
                transform: 'translate(-50%, -50%)',
              }}
              className="fixed pointer-events-auto w-12 h-12 rounded-full border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] shadow-xl flex items-center justify-center transition-[left,top,transform] duration-200 ease-out"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        <CameraCaptureModal
          isOpen={cameraOpen}
          onClose={() => setCameraOpen(false)}
          onConfirmMedia={handleSaveMediaCapture}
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
        className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[var(--color-ink)]/45 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-label="Quick capture menu"
        onClick={(e) => {
          if (e.target === e.currentTarget && flow.kind !== 'saving') {
            handleDiscardAndMenu()
            onClose()
          }
        }}
      >
        <div
          className="w-full max-w-[360px] max-h-[92dvh] overflow-y-auto bg-[var(--color-surface)] border-2 border-[var(--color-line)] rounded-[var(--radius-l)] shadow-2xl p-3.5 space-y-3"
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
                handleDiscardAndMenu()
                onClose()
              }}
              className="p-1 rounded-full text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
            >
              <X size={15} />
            </button>
          </div>

          {flow.kind === 'text_note' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <p className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                  Saved straight to Inbox
                </p>
                <DictationButton
                  targetRef={textAreaRef}
                  value={textDraft}
                  multiline
                  maxLength={LIMITS.LONG_TEXT}
                  onInsertText={setTextDraft}
                />
              </div>
              <textarea
                ref={textAreaRef}
                autoFocus
                rows={4}
                maxLength={LIMITS.LONG_TEXT}
                aria-label="Quick capture text"
                value={textDraft}
                onChange={(e) => setTextDraft(e.target.value)}
                placeholder="Write a quick note..."
                className="w-full rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)] resize-y"
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setFlow({ kind: 'menu' })}
                  className="min-h-[44px] px-3.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] inline-flex items-center justify-center gap-1"
                >
                  <ArrowLeft size={13} />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  disabled={!textDraft.trim()}
                  onClick={() => void handleSaveTextCapture()}
                  className="min-h-[44px] flex-1 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-45"
                >
                  <Check size={14} />
                  <span>Save capture</span>
                </button>
              </div>
            </div>
          )}

          {flow.kind === 'voice_recording' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--color-ink)] flex items-center gap-1.5">
                  <Mic size={14} className="text-[var(--color-accent)]" />
                  <span>{flow.paused ? 'Recording paused' : 'Recording audio...'}</span>
                </span>
                <span className="text-xs font-extrabold tabular-nums text-[var(--color-accent)]">
                  {formatSecClock(flow.elapsedSec)} / {formatSecClock(DEFAULT_AUDIO_MAX_SECONDS)}
                </span>
              </div>

              <VoiceLevelBars level={flow.level} paused={flow.paused} />

              {flow.warningReached && (
                <div className="rounded-xl border border-[var(--color-warn)]/50 bg-[var(--color-warn)]/15 px-3 py-1.5 text-[11px] font-semibold text-[var(--color-ink)]">
                  Nearing 5-minute limit ({flow.remainingSec}s remaining)
                </div>
              )}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const sess = audioSessionRef.current
                    if (!sess) return
                    if (flow.paused) {
                      sess.resume()
                      setFlow((cur) =>
                        cur.kind === 'voice_recording' ? { ...cur, paused: false } : cur
                      )
                    } else {
                      sess.pause()
                      setFlow((cur) =>
                        cur.kind === 'voice_recording' ? { ...cur, paused: true } : cur
                      )
                    }
                  }}
                  className="min-h-[44px] px-3.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] inline-flex items-center gap-1"
                >
                  {flow.paused ? <Play size={12} /> : <Pause size={12} />}
                  <span>{flow.paused ? 'Resume' : 'Pause'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleStopAndSaveVoice()}
                  className="min-h-[44px] flex-1 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1.5"
                >
                  <Square size={11} fill="currentColor" />
                  <span>Save</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    handleDiscardAndMenu()
                    onClose()
                  }}
                  className="min-h-[44px] px-3 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          )}

          {flow.kind === 'saving' && (
            <p className="text-xs text-[var(--color-ink-soft)] py-4 text-center font-semibold">
              {flow.label}
            </p>
          )}

          {flow.kind === 'post_save' && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-bold text-[var(--color-success)]">
                  Saved to Inbox
                </span>
                <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                  {flow.capture.label}
                </span>
              </div>

              <input
                type="text"
                maxLength={LIMITS.SHORT_TEXT}
                aria-label="Capture label"
                value={postSaveLabel}
                onChange={(e) => setPostSaveLabel(e.target.value)}
                placeholder="Optional label (blank uses auto label)"
                className="w-full rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)]"
              />

              <div className="flex gap-2">
                <button
                  type="button"
                  data-icon-id="entry_delete"
                  aria-label="Delete capture"
                  onClick={async () => {
                    try {
                      await new CaptureRepository().softDeleteCapture(flow.capture.id)
                      handleDiscardAndMenu()
                      onClose()
                    } catch (err: unknown) {
                      setFlow({
                        kind: 'error',
                        message: err instanceof Error ? err.message : 'Unable to delete capture.',
                      })
                    }
                  }}
                  className="min-h-[44px] px-3 rounded-[var(--radius-pill)] border border-[var(--color-danger)]/40 text-[var(--color-danger)] text-xs font-bold inline-flex items-center justify-center"
                >
                  <Trash2 size={14} />
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      await applyPostSaveLabelIfAny(flow.capture)
                      handleDiscardAndMenu()
                      onClose()
                    } catch (err: unknown) {
                      setFlow({
                        kind: 'error',
                        message: err instanceof Error ? err.message : 'Unable to update capture.',
                      })
                    }
                  }}
                  className="min-h-[44px] flex-1 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)]"
                >
                  Later
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const updated = await applyPostSaveLabelIfAny(flow.capture)
                      handleDiscardAndMenu()
                      onClose()
                      onOpenStructuring?.(updated.id)
                    } catch (err: unknown) {
                      setFlow({
                        kind: 'error',
                        message: err instanceof Error ? err.message : 'Unable to open capture.',
                      })
                    }
                  }}
                  className="min-h-[44px] flex-1 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
                >
                  Review now
                </button>
              </div>
            </div>
          )}

          {flow.kind === 'error' && (
            <div className="space-y-2.5">
              <p className="text-xs text-[var(--color-danger)] font-medium">{flow.message}</p>
              <button
                type="button"
                onClick={handleDiscardAndMenu}
                className="min-h-[44px] w-full rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)]"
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
        onConfirmMedia={handleSaveMediaCapture}
        onDiscardCapture={() => {
          setFlow({ kind: 'menu' })
        }}
      />
    </>
  )
}
