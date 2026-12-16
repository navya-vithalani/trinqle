import React from 'react'
import { Clock } from 'lucide-react'
import {
  formatDateByPreset,
  formatTimeByPreference,
  type DateFormatPreset,
} from '../../core/settings'
import { isDayReviewEndValidForBoundary } from '../../core/logicalDay'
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
  const [timeFormat, setTimeFormat] = useSetting('timeFormat')
  const [weekStart, setWeekStart] = useSetting('weekStart')
  const [dateFormat, setDateFormat] = useSetting('dateFormat')

  return (
    <div className="sticker-card p-4 space-y-3.5">
      <div className="pb-1 border-b border-[var(--color-line)] flex items-center gap-2">
        <Clock size={16} className="text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">Day and time</h2>
      </div>

      {/* Day starts at */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="text-xs font-bold text-[var(--color-ink)] block">
            Day starts at ({formatTimeByPreference(dayStartsAt, timeFormat)})
          </span>
          <span className="text-[10px] text-[var(--color-ink-soft)]">
            Logical day rolls over at this time (for night owls).
          </span>
        </div>
        <input
          type="time"
          aria-label="Day starts at"
          value={dayStartsAt}
          onChange={async (e) => {
            const nextBoundary = e.target.value || '03:00'
            if (!isDayReviewEndValidForBoundary(dayReviewStart, dayReviewEnd, nextBoundary)) {
              showToast('Adjust Day Review end time first so it does not cross Day starts at.')
              return
            }
            await setDayStartsAt(nextBoundary)
            onSettingsChanged?.()
            showToast('Day start time updated')
          }}
          className="w-28 shrink-0 p-2 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] text-center"
        />
      </div>

      {/* Day Review window */}
      <div className="space-y-1.5 pt-1 border-t border-[var(--color-line)]">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold text-[var(--color-ink)] block">
              Day Review Window
            </span>
            <span className="text-[10px] text-[var(--color-ink-soft)]">
              End time cannot cross Day starts at.
            </span>
          </div>
          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--color-ink)]">
            <input
              type="checkbox"
              checked={dayReviewAlwaysOpen}
              onChange={async (e) => {
                await setDayReviewAlwaysOpen(e.target.checked)
                onSettingsChanged?.()
                showToast(e.target.checked ? 'Day Review always open' : 'Day Review uses window')
              }}
            />
            <span>Open 24/7</span>
          </label>
        </div>
        {!dayReviewAlwaysOpen && (
          <div className="grid grid-cols-2 gap-2">
            <div>
              <span className="text-[10px] text-[var(--color-ink-soft)] block mb-0.5">
                Opens at ({formatTimeByPreference(dayReviewStart, timeFormat)})
              </span>
              <input
                type="time"
                aria-label="Day review opens at"
                value={dayReviewStart}
                onChange={async (e) => {
                  const nextStart = e.target.value || '21:00'
                  if (!isDayReviewEndValidForBoundary(nextStart, dayReviewEnd, dayStartsAt)) {
                    showToast('Day Review end cannot cross Day starts at.')
                    return
                  }
                  await setDayReviewStart(nextStart)
                  onSettingsChanged?.()
                  showToast('Day Review window updated')
                }}
                className="w-full p-2 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] text-center"
              />
            </div>
            <div>
              <span className="text-[10px] text-[var(--color-ink-soft)] block mb-0.5">
                Closes at ({formatTimeByPreference(dayReviewEnd, timeFormat)})
              </span>
              <input
                type="time"
                aria-label="Day review closes at"
                value={dayReviewEnd}
                onChange={async (e) => {
                  const nextEnd = e.target.value || '03:00'
                  if (!isDayReviewEndValidForBoundary(dayReviewStart, nextEnd, dayStartsAt)) {
                    showToast('Day Review end time cannot cross Day starts at.')
                    return
                  }
                  await setDayReviewEnd(nextEnd)
                  onSettingsChanged?.()
                  showToast('Day Review window updated')
                }}
                className="w-full p-2 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] text-center"
              />
            </div>
          </div>
        )}
      </div>

      {/* 12h / 24h */}
      <div className="flex items-center justify-between gap-2 pt-0.5">
        <div>
          <span className="text-xs font-bold text-[var(--color-ink)] block">Time Format</span>
          <span className="text-[10px] text-[var(--color-ink-soft)]">
            Clock labels & reading view
          </span>
        </div>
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
        <div>
          <span className="text-xs font-bold text-[var(--color-ink)] block">Week Starts On</span>
          <span className="text-[10px] text-[var(--color-ink-soft)]">
            Calendar & weekly reviews
          </span>
        </div>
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
    </div>
  )
}
