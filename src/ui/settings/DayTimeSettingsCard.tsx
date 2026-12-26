import React, { useState } from 'react'
import { Clock, X } from 'lucide-react'
import { getIconAriaLabel } from '../../core/iconRegistry'
import {
  formatDateByPreset,
  formatTimeByPreference,
  type DateFormatPreset,
} from '../../core/settings'
import { isDayReviewEndValidForBoundary } from '../../core/logicalDay'
import { syncDayReviewReminderSetting } from '../../core/notifications/client'
import { PreferenceTimeInput } from '../components/PreferenceTimeInput'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'

interface DayTimeSettingsCardProps {
  onSettingsChanged?: () => void
  showToast: (msg: string) => void
}

const DATE_PRESETS: { id: DateFormatPreset; label: string }[] = [
  { id: 'dmy', label: formatDateByPreset('2026-11-29', 'dmy') },
  { id: 'mdy', label: formatDateByPreset('2026-11-29', 'mdy') },
  { id: 'ymd', label: formatDateByPreset('2026-11-29', 'ymd') },
]

export const DayTimeSettingsCard: React.FC<DayTimeSettingsCardProps> = ({
  onSettingsChanged,
  showToast,
}) => {
  const [dayStartsAt, setDayStartsAt] = useSetting('dayStartsAt')
  const [dayReviewStart, setDayReviewStart] = useSetting('dayReviewStart')
  const [dayReviewEnd, setDayReviewEnd] = useSetting('dayReviewEnd')
  const [dayReviewAlwaysOpen, setDayReviewAlwaysOpen] = useSetting('dayReviewAlwaysOpen')
  const [ceremonyTime] = useSetting('ceremonyTime')
  const [timeFormat, setTimeFormat] = useSetting('timeFormat')
  const [weekStart, setWeekStart] = useSetting('weekStart')
  const [dateFormat, setDateFormat] = useSetting('dateFormat')
  const [boundaryConflict, setBoundaryConflict] = useState<{
    kind: 'boundary' | 'reviewStart' | 'reviewEnd'
    attempted: string
  } | null>(null)

  useBackLayer(!!boundaryConflict, () => setBoundaryConflict(null), { scrollLock: true })

  return (
    <div className="sticker-card p-4 space-y-3.5">
      <div className="pb-1 border-b border-[var(--color-line)] flex items-center gap-2">
        <Clock size={16} className="text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">Day and time</h2>
      </div>

      {/* Day starts at */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="text-xs font-bold text-[var(--color-ink)] block">Day starts at</span>
        </div>
        <PreferenceTimeInput
          ariaLabel="Day starts at"
          value={dayStartsAt}
          timeFormat={timeFormat}
          dayBoundaryMode
          onChange={async (nextBoundary) => {
            if (
              !dayReviewAlwaysOpen &&
              !isDayReviewEndValidForBoundary(dayReviewStart, dayReviewEnd, nextBoundary)
            ) {
              setBoundaryConflict({ kind: 'boundary', attempted: nextBoundary })
              return
            }
            await setDayStartsAt(nextBoundary)
            onSettingsChanged?.()
            showToast('Day start time updated')
          }}
        />
      </div>

      {/* Day Review window */}
      <div className="space-y-1.5 pt-1 border-t border-[var(--color-line)]">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[var(--color-ink)] block">Day Review Window</span>
          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--color-ink)]">
            <input
              type="checkbox"
              checked={dayReviewAlwaysOpen}
              onChange={async (e) => {
                const nextAlwaysOpen = e.target.checked
                if (
                  !nextAlwaysOpen &&
                  !isDayReviewEndValidForBoundary(dayReviewStart, dayReviewEnd, dayStartsAt)
                ) {
                  await setDayReviewEnd(dayStartsAt)
                }
                await setDayReviewAlwaysOpen(nextAlwaysOpen)
                void syncDayReviewReminderSetting({
                  dayReviewStart,
                  dayReviewAlwaysOpen: nextAlwaysOpen,
                  ceremonyTime,
                  dayChangeTime: dayStartsAt,
                })
                onSettingsChanged?.()
                showToast(nextAlwaysOpen ? 'Day Review always open' : 'Day Review uses window')
              }}
            />
            <span>Open 24/7</span>
          </label>
        </div>
        {!dayReviewAlwaysOpen && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="text-[10px] text-[var(--color-ink-soft)] block mb-0.5">
                Opens at
              </span>
              <PreferenceTimeInput
                ariaLabel="Day review opens at"
                value={dayReviewStart}
                timeFormat={timeFormat}
                className="w-full justify-center"
                onChange={async (nextStart) => {
                  if (!isDayReviewEndValidForBoundary(nextStart, dayReviewEnd, dayStartsAt)) {
                    setBoundaryConflict({ kind: 'reviewStart', attempted: nextStart })
                    return
                  }
                  await setDayReviewStart(nextStart)
                  void syncDayReviewReminderSetting({
                    dayReviewStart: nextStart,
                    dayReviewAlwaysOpen,
                    ceremonyTime,
                    dayChangeTime: dayStartsAt,
                  })
                  onSettingsChanged?.()
                  showToast('Day Review window updated')
                }}
              />
            </div>
            <div>
              <span className="text-[10px] text-[var(--color-ink-soft)] block mb-0.5">
                Closes at
              </span>
              <PreferenceTimeInput
                ariaLabel="Day review closes at"
                value={dayReviewEnd}
                timeFormat={timeFormat}
                className="w-full justify-center"
                onChange={async (nextEnd) => {
                  if (!isDayReviewEndValidForBoundary(dayReviewStart, nextEnd, dayStartsAt)) {
                    setBoundaryConflict({ kind: 'reviewEnd', attempted: nextEnd })
                    return
                  }
                  await setDayReviewEnd(nextEnd)
                  onSettingsChanged?.()
                  showToast('Day Review window updated')
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* 12h / 24h */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <span className="text-xs font-bold text-[var(--color-ink)] block">Time Format</span>
        <div className="flex items-center gap-1 shrink-0">
          {([
            { id: '12h', label: '12-hour' },
            { id: '24h', label: '24-hour' },
          ] as const).map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={async () => {
                await setTimeFormat(opt.id)
                onSettingsChanged?.()
                showToast(`Time format set to ${opt.label}`)
              }}
              className={`py-1 px-3 rounded-[var(--radius-pill)] text-[11px] font-bold transition-all ${
                timeFormat === opt.id
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] shadow-xs'
                  : 'bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Week start */}
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-bold text-[var(--color-ink)] block">Week Starts On</span>
        <div className="flex items-center gap-1 shrink-0">
          {(['Monday', 'Sunday'] as const).map((w) => (
            <button
              key={w}
              type="button"
              onClick={async () => {
                await setWeekStart(w)
                onSettingsChanged?.()
                showToast(`Week start set to ${w}`)
              }}
              className={`py-1 px-3 rounded-[var(--radius-pill)] text-[11px] font-bold transition-all ${
                weekStart === w
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] shadow-xs'
                  : 'bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)]'
              }`}
            >
              {w}
            </button>
          ))}
        </div>
      </div>

      {/* Date format */}
      <div className="space-y-1.5">
        <span className="text-xs font-bold text-[var(--color-ink)] block">Date Format</span>
        <div className="grid grid-cols-3 gap-1.5">
          {DATE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={async () => {
                await setDateFormat(preset.id)
                onSettingsChanged?.()
                showToast(`Date format: ${preset.label}`)
              }}
              className={`py-1.5 px-2 rounded-[var(--radius-s)] text-[11px] font-semibold border transition-all ${
                dateFormat === preset.id
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                  : 'bg-[var(--color-bg)] text-[var(--color-ink)] border-[var(--color-line)]'
              }`}
            >
              {preset.label}
            </button>
          ))}
        </div>
      </div>

      {boundaryConflict && (
        <div
          className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
          onClick={() => setBoundaryConflict(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Adjust Day Review time"
            className="w-full max-w-sm sticker-card p-4 space-y-3 bg-[var(--color-surface)] border-2 border-[var(--color-line)] rounded-2xl shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--color-line)]">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">
                Adjust Day Review time
              </h3>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close')}
                onClick={() => setBoundaryConflict(null)}
                className="w-7 h-7 rounded-full border border-[var(--color-line)] flex items-center justify-center text-[var(--color-ink-soft)]"
              >
                <X size={14} />
              </button>
            </div>
            <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
              {boundaryConflict.kind === 'boundary'
                ? `Your Day Review closes at ${formatTimeByPreference(dayReviewEnd, timeFormat)}, which crosses ${formatTimeByPreference(boundaryConflict.attempted, timeFormat)}. Day Review closing time cannot cross Day starts at.`
                : `Day Review (${formatTimeByPreference(boundaryConflict.kind === 'reviewStart' ? boundaryConflict.attempted : dayReviewStart, timeFormat)} to ${formatTimeByPreference(boundaryConflict.kind === 'reviewEnd' ? boundaryConflict.attempted : dayReviewEnd, timeFormat)}) cannot cross Day starts at (${formatTimeByPreference(dayStartsAt, timeFormat)}).`}
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setBoundaryConflict(null)}
                className="flex-1 py-2 rounded-xl border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink-soft)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (boundaryConflict.kind === 'boundary') {
                    await setDayReviewEnd(boundaryConflict.attempted)
                    await setDayStartsAt(boundaryConflict.attempted)
                    onSettingsChanged?.()
                    showToast('Day start & review close updated')
                  } else if (boundaryConflict.kind === 'reviewStart') {
                    await setDayReviewEnd(dayStartsAt)
                    await setDayReviewStart(boundaryConflict.attempted)
                    onSettingsChanged?.()
                    showToast('Day Review window updated')
                  } else {
                    await setDayReviewEnd(dayStartsAt)
                    onSettingsChanged?.()
                    showToast('Day Review close set to Day start')
                  }
                  setBoundaryConflict(null)
                }}
                className="flex-1 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
              >
                {boundaryConflict.kind === 'boundary'
                  ? 'Adjust Closes at & save'
                  : 'Set Closes at to Day start'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
