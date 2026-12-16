import React, { useState } from 'react'
import { Camera, Image, Video, X } from 'lucide-react'
import type { MediaAnswerValue, MediaQubitConfig } from '../../data/types'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'

interface MediaWidgetProps {
  label: string
  value: MediaAnswerValue | undefined
  config?: MediaQubitConfig
  disabled?: boolean
  isCore?: boolean
  isPulsing?: boolean
}

export const MediaWidget: React.FC<MediaWidgetProps> = ({
  label,
  value,
  config,
  disabled,
  isCore,
  isPulsing,
}) => {
  const [sheetOpen, setSheetOpen] = useState(false)
  const [modeNote, setModeNote] = useState<string | null>(null)
  useBackLayer(sheetOpen, () => setSheetOpen(false), { scrollLock: true })

  const allows = config?.allows ?? 'both'
  const allowPhoto = allows === 'photo' || allows === 'both'
  const allowVideo = allows === 'video' || allows === 'both'
  const count = value?.mediaIds?.length ?? 0

  const badgeText =
    allows === 'photo'
      ? 'Photo only'
      : allows === 'video'
        ? `Video only (max ${config?.maxSeconds ?? 30}s)`
        : `Photo & Video (max ${config?.maxSeconds ?? 30}s)`

  const labelClass = `${isCore ? 'core-label-glow' : 'font-semibold text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  return (
    <>
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          setModeNote(null)
          setSheetOpen(true)
        }}
        className="w-full h-full min-h-[7.5rem] p-2.5 rounded-[var(--radius-m)] border-2 border-dashed border-[var(--color-line)] bg-[var(--color-bg)]/40 hover:border-[var(--color-accent)]/60 flex flex-col justify-between text-left transition-all active:scale-[0.98]"
      >
        <div className="flex items-start justify-between gap-1">
          <span className={`text-xs leading-tight break-words ${labelClass}`}>{label}</span>
          <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink-soft)] shrink-0">
            {count > 0 ? `${count} item${count === 1 ? '' : 's'}` : badgeText}
          </span>
        </div>

        <div className="flex-1 flex flex-col items-center justify-center gap-1 py-2 text-[var(--color-ink-soft)]">
          <div className="flex items-center gap-2 text-[var(--color-accent)]">
            {allowPhoto && <Camera size={18} />}
            {allowVideo && <Video size={18} />}
          </div>
          <span className="text-[11px] font-semibold">Tap for gallery or live capture</span>
          <span className="text-[10px] text-[var(--color-ink-soft)]">
            Media saving placeholder until phase 2
          </span>
        </div>
      </button>

      {sheetOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--color-ink)]/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={`${label} media options`}
        >
          <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 space-y-4 shadow-2xl">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[var(--color-ink)]">{label}</h3>
                <p className="text-[11px] text-[var(--color-ink-soft)]">{badgeText}</p>
              </div>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close')}
                onClick={() => setSheetOpen(false)}
                className="p-1.5 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)]"
              >
                <X size={15} />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--color-ink-soft)]">
                Live capture
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={!allowPhoto}
                  onClick={() =>
                    setModeNote('Live photo capture & saving placeholder until phase 2.')
                  }
                  className="flex flex-col items-center gap-1.5 p-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] disabled:opacity-40"
                >
                  <Camera size={18} className="text-[var(--color-accent)]" />
                  <span>Take photo</span>
                  {!allowPhoto && (
                    <span className="text-[10px] font-normal text-[var(--color-ink-soft)]">
                      Blocked (video only)
                    </span>
                  )}
                </button>
                <button
                  type="button"
                  disabled={!allowVideo}
                  onClick={() =>
                    setModeNote('Live 30s video recording placeholder until phase 2.')
                  }
                  className="flex flex-col items-center gap-1.5 p-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] disabled:opacity-40"
                >
                  <Video size={18} className="text-[var(--color-accent)]" />
                  <span>Record video</span>
                  {!allowVideo && (
                    <span className="text-[10px] font-normal text-[var(--color-ink-soft)]">
                      Blocked (photo only)
                    </span>
                  )}
                </button>
              </div>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-bold uppercase tracking-wide text-[var(--color-ink-soft)]">
                Scroll gallery
              </p>
              <button
                type="button"
                onClick={() =>
                  setModeNote(
                    `Gallery picker (${badgeText}) placeholder until phase 2 media store.`
                  )
                }
                className="w-full flex items-center justify-center gap-2 p-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)]"
              >
                <Image size={16} className="text-[var(--color-accent)]" />
                <span>Browse gallery ({badgeText.toLowerCase()})</span>
              </button>
            </div>

            {modeNote && (
              <p className="text-xs text-[var(--color-accent)] font-semibold">{modeNote}</p>
            )}
          </div>
        </div>
      )}
    </>
  )
}
