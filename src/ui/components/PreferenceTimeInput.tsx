import React, { useState } from 'react'
import { Clock, X } from 'lucide-react'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { formatTimeByPreference } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'
import { InlineDropdown } from './InlineDropdown'

interface PreferenceTimeInputProps {
  value: string
  timeFormat: '12h' | '24h'
  onChange: (nextHHmm: string) => void | Promise<void>
  ariaLabel: string
  placeholder?: string
  defaultDraft?: string
  disabled?: boolean
  dayBoundaryMode?: boolean
  className?: string
}

const MINUTE_QUICK_STEPS = [0, 5, 10, 15, 20, 25, 30, 35, 40, 45, 50, 55]

function parseHHmm(raw: string): { hour24: number; minute: number } {
  const match = /^(\d{1,2}):(\d{2})$/.exec((raw || '').trim())
  if (!match) return { hour24: 0, minute: 0 }
  const h = Math.max(0, Math.min(23, Number(match[1])))
  const m = Math.max(0, Math.min(59, Number(match[2])))
  return { hour24: h, minute: m }
}

function toHHmm(hour24: number, minute: number): string {
  return `${String(hour24).padStart(2, '0')}:${String(minute).padStart(2, '0')}`
}

export const PreferenceTimeInput: React.FC<PreferenceTimeInputProps> = ({
  value,
  timeFormat,
  onChange,
  ariaLabel,
  placeholder,
  defaultDraft = '20:00',
  disabled = false,
  dayBoundaryMode = false,
  className = '',
}) => {
  const [open, setOpen] = useState(false)
  const effectiveSeed = value.trim() || defaultDraft
  const initial = parseHHmm(effectiveSeed)
  const [draftHour24, setDraftHour24] = useState(initial.hour24)
  const [draftMinute, setDraftMinute] = useState(initial.minute)

  useBackLayer(open, () => setOpen(false), { scrollLock: true })

  const openPicker = () => {
    if (disabled) return
    const parsed = parseHHmm(value.trim() || defaultDraft)
    setDraftHour24(parsed.hour24)
    setDraftMinute(parsed.minute)
    setOpen(true)
  }

  const draftHHmm = toHHmm(draftHour24, draftMinute)
  const formattedTrigger = value.trim()
    ? formatTimeByPreference(value, timeFormat)
    : placeholder || formatTimeByPreference(defaultDraft, timeFormat)
  const formattedDraft = formatTimeByPreference(draftHHmm, timeFormat)
  const is12h = timeFormat !== '24h'
  const amButtonLabel = timeFormat === '24h' ? '00-11' : 'AM'
  const pmButtonLabel = timeFormat === '24h' ? '12-23' : 'PM'
  const isPm = draftHour24 >= 12
  const displayHour12 = draftHour24 % 12 === 0 ? 12 : draftHour24 % 12

  const handleSelectHour12 = (h12: number) => {
    const base = h12 === 12 ? 0 : h12
    setDraftHour24(isPm ? base + 12 : base)
  }

  const handleSelectPeriod = (nextPm: boolean) => {
    if (nextPm && draftHour24 < 12) {
      setDraftHour24(draftHour24 + 12)
    } else if (!nextPm && draftHour24 >= 12) {
      setDraftHour24(draftHour24 - 12)
    }
  }

  const handleConfirm = async () => {
    setOpen(false)
    await onChange(draftHHmm)
  }

  const boundaryHours = [0, 1, 2, 3, 4, 5] as const
  const boundaryRangeLabel = `${formatTimeByPreference('00:00', timeFormat)} – ${formatTimeByPreference('05:00', timeFormat)}`
  const isStoredOutOfBoundaryRange =
    dayBoundaryMode && (draftHour24 > 5 || (draftHour24 === 5 && draftMinute !== 0))

  const handleSelectBoundaryHour = (h24: number) => {
    setDraftHour24(h24)
    if (h24 === 5) {
      setDraftMinute(0)
    } else if (draftHour24 > 5 && draftMinute % 5 !== 0) {
      setDraftMinute(Math.floor(draftMinute / 5) * 5)
    }
  }

  return (
    <>
      <button
        type="button"
        aria-label={ariaLabel}
        disabled={disabled}
        onClick={openPicker}
        className={`inline-flex items-center gap-1.5 border-2 border-[var(--color-line)] rounded-xl px-2.5 py-1.5 text-xs font-semibold bg-[var(--color-bg)] text-[var(--color-ink)] disabled:opacity-50 ${className}`}
      >
        <Clock size={13} className="text-[var(--color-ink-soft)] shrink-0" />
        <span>{formattedTrigger}</span>
      </button>

      {open && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={ariaLabel}
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-xs sticker-card p-4 space-y-3 bg-[var(--color-surface)] border-2 border-[var(--color-line)] rounded-2xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--color-line)]">
              <div className="min-w-0">
                <h3 className="text-sm font-bold text-[var(--color-ink)] truncate">{ariaLabel}</h3>
                <p className="text-xs font-bold text-[var(--color-accent)]">{formattedDraft}</p>
              </div>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close')}
                onClick={() => setOpen(false)}
                className="w-7 h-7 rounded-full border border-[var(--color-line)] flex items-center justify-center text-[var(--color-ink-soft)]"
              >
                <X size={14} />
              </button>
            </div>

            {dayBoundaryMode ? (
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-[var(--color-ink-soft)] block">
                  Hour ({boundaryRangeLabel})
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {boundaryHours.map((h24) => {
                    const selected = draftHour24 === h24
                    const label =
                      timeFormat === '24h'
                        ? String(h24).padStart(2, '0')
                        : `${h24 === 0 ? 12 : h24} AM`
                    return (
                      <button
                        key={h24}
                        type="button"
                        onClick={() => handleSelectBoundaryHour(h24)}
                        className={`py-1.5 rounded-lg text-xs font-bold border ${
                          selected
                            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] border-[var(--color-accent)]'
                            : 'bg-[var(--color-bg)] text-[var(--color-ink)] border-[var(--color-line)]'
                        }`}
                      >
                        {label}
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : is12h ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold text-[var(--color-ink-soft)]">Hour</span>
                  <div className="grid grid-cols-2 gap-1">
                    <button
                      type="button"
                      onClick={() => handleSelectPeriod(false)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                        !isPm
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] border-[var(--color-accent)]'
                          : 'bg-[var(--color-bg)] text-[var(--color-ink)] border-[var(--color-line)]'
                      }`}
                    >
                      {amButtonLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPeriod(true)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border ${
                        isPm
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] border-[var(--color-accent)]'
                          : 'bg-[var(--color-bg)] text-[var(--color-ink)] border-[var(--color-line)]'
                      }`}
                    >
                      {pmButtonLabel}
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((h12) => {
                    const selected = displayHour12 === h12
                    return (
                      <button
                        key={h12}
                        type="button"
                        onClick={() => handleSelectHour12(h12)}
                        className={`py-1.5 rounded-lg text-xs font-bold border ${
                          selected
                            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] border-[var(--color-accent)]'
                            : 'bg-[var(--color-bg)] text-[var(--color-ink)] border-[var(--color-line)]'
                        }`}
                      >
                        {h12}
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold text-[var(--color-ink-soft)] block">Hour</span>
                <div className="grid grid-cols-6 gap-1">
                  {Array.from({ length: 24 }, (_, h24) => {
                    const selected = draftHour24 === h24
                    return (
                      <button
                        key={h24}
                        type="button"
                        onClick={() => setDraftHour24(h24)}
                        className={`py-1 rounded-lg text-[11px] font-bold border ${
                          selected
                            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] border-[var(--color-accent)]'
                            : 'bg-[var(--color-bg)] text-[var(--color-ink)] border-[var(--color-line)]'
                        }`}
                      >
                        {String(h24).padStart(2, '0')}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold text-[var(--color-ink-soft)]">Minute</span>
                {!dayBoundaryMode && (
                  <InlineDropdown
                    ariaLabel="Exact minute"
                    value={String(draftMinute)}
                    align="right"
                    minMenuWidth={72}
                    options={Array.from({ length: 60 }, (_, m) => ({
                      value: String(m),
                      label: `:${String(m).padStart(2, '0')}`,
                    }))}
                    onChange={(val) => setDraftMinute(Number(val))}
                    className="border border-[var(--color-line)] rounded-lg px-2 py-0.5 text-[11px] font-bold bg-[var(--color-bg)] text-[var(--color-ink)]"
                  />
                )}
              </div>
              <div className="grid grid-cols-6 gap-1">
                {MINUTE_QUICK_STEPS.map((m) => {
                  const selected = draftMinute === m
                  const minuteDisabled = dayBoundaryMode && draftHour24 === 5 && m !== 0
                  return (
                    <button
                      key={m}
                      type="button"
                      disabled={minuteDisabled}
                      onClick={() => setDraftMinute(m)}
                      className={`py-1 rounded-lg text-[11px] font-bold border disabled:opacity-35 ${
                        selected
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] border-[var(--color-accent)]'
                          : 'bg-[var(--color-bg)] text-[var(--color-ink)] border-[var(--color-line)]'
                      }`}
                    >
                      :{String(m).padStart(2, '0')}
                    </button>
                  )
                })}
              </div>
              {isStoredOutOfBoundaryRange && (
                <p className="text-[10px] text-[var(--color-ink-soft)]">
                  Current selection ({formattedDraft}) is outside {boundaryRangeLabel}. Pick an hour above to change it.
                </p>
              )}
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="flex-1 py-2 rounded-xl border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink-soft)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirm()}
                className="flex-1 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
              >
                Set time
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
