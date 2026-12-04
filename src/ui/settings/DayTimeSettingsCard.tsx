import React from 'react'
import { Clock } from 'lucide-react'
import {
  formatDateByPreset,
  formatTimeByPreference,
  type DateFormatPreset,
} from '../../core/settings'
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
  const [formWindowStart, setFormWindowStart] = useSetting('formWindowStart')
  const [formWindowEnd, setFormWindowEnd] = useSetting('formWindowEnd')
  const [timeFormat, setTimeFormat] = useSetting('timeFormat')
  const [weekStart, setWeekStart] = useSetting('weekStart')
  const [dateFormat, setDateFormat] = useSetting('dateFormat')

  return (
    <div className="sticker-card p-4 space-y-3.5">
      <div className="pb-1 border-b border-[var(--color-line)] flex items-center gap-2">
        <Clock size={16} className="text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">Day and time</h2>
      </div>

      {/* Form window (end hour acts as day boundary) */}
      <div className="space-y-1.5">
        <div>
          <span className="text-xs font-bold text-[var(--color-ink)] block">
            Nightly Form Window
          </span>
          <span className="text-[10px] text-[var(--color-ink-soft)]">
            Its closing hour doubles as your logical day boundary.
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <div>
            <span className="text-[10px] text-[var(--color-ink-soft)] block mb-0.5">
              Opens at ({formatTimeByPreference(formWindowStart, timeFormat)})
            </span>
            <input
              type="time"
              aria-label="Form opens at"
              value={formWindowStart}
              onChange={async (e) => {
                await setFormWindowStart(e.target.value)
                onSettingsChanged?.()
                showToast('Form window updated')
              }}
              className="w-full p-2 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] text-center"
            />
          </div>
          <div>
            <span className="text-[10px] text-[var(--color-ink-soft)] block mb-0.5">
              Closes at ({formatTimeByPreference(formWindowEnd, timeFormat)})
            </span>
            <input
              type="time"
              aria-label="Form closes at"
              value={formWindowEnd}
              onChange={async (e) => {
                await setFormWindowEnd(e.target.value)
                onSettingsChanged?.()
                showToast('Form window updated')
              }}
              className="w-full p-2 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] text-center"
            />
          </div>
        </div>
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
