import React from 'react'
import {
  MAX_PARTIAL_DATE_YEAR,
  MIN_PARTIAL_DATE_YEAR,
  daysInMonth,
  formatPartialDateString,
  parsePartialDate,
} from '../../core/partialDate'

const MONTH_OPTIONS = [
  { value: 1, label: 'Jan' },
  { value: 2, label: 'Feb' },
  { value: 3, label: 'Mar' },
  { value: 4, label: 'Apr' },
  { value: 5, label: 'May' },
  { value: 6, label: 'Jun' },
  { value: 7, label: 'Jul' },
  { value: 8, label: 'Aug' },
  { value: 9, label: 'Sep' },
  { value: 10, label: 'Oct' },
  { value: 11, label: 'Nov' },
  { value: 12, label: 'Dec' },
]

interface PartialDateFieldProps {
  value: string
  todayLogicalDate: string
  onChange: (next: string) => void
}

const YEAR_OPTIONS: number[] = []
for (let y = MAX_PARTIAL_DATE_YEAR; y >= MIN_PARTIAL_DATE_YEAR; y--) {
  YEAR_OPTIONS.push(y)
}

/**
 * Compact Year / Month / Day picker for library item `since` dates (`YYYY`, `YYYY-MM`, `YYYY-MM-DD`).
 */
export const PartialDateField: React.FC<PartialDateFieldProps> = ({
  value,
  todayLogicalDate,
  onChange,
}) => {
  const parsed = parsePartialDate(value)
  const year = parsed?.year
  const month = parsed?.month
  const day = parsed?.day
  const maxDay = year && month ? daysInMonth(year, month) : 31

  const dayOptions: number[] = []
  for (let d = 1; d <= maxDay; d++) {
    dayOptions.push(d)
  }

  return (
    <div className="space-y-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-[var(--color-ink-soft)]">Since</span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onChange(todayLogicalDate)}
            className="px-2 py-0.5 rounded-md border border-[var(--color-line)] bg-[var(--color-bg)] text-[10px] font-semibold text-[var(--color-ink)]"
          >
            Today
          </button>
          <button
            type="button"
            disabled={!value}
            onClick={() => onChange('')}
            className="px-2 py-0.5 rounded-md border border-[var(--color-line)] bg-[var(--color-bg)] text-[10px] font-semibold text-[var(--color-ink-soft)] disabled:opacity-45"
          >
            Clear
          </button>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <select
          aria-label="Since year"
          value={year ?? ''}
          onChange={(e) => {
            const raw = e.target.value
            if (!raw) {
              onChange('')
              return
            }
            const nextY = Number(raw)
            if (month === undefined) {
              onChange(formatPartialDateString(nextY))
            } else if (day === undefined) {
              onChange(formatPartialDateString(nextY, month))
            } else {
              const clampedDay = Math.min(day, daysInMonth(nextY, month))
              onChange(formatPartialDateString(nextY, month, clampedDay))
            }
          }}
          className="rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1 text-xs text-[var(--color-ink)]"
        >
          <option value="">Year</option>
          {YEAR_OPTIONS.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>

        <select
          aria-label="Since month"
          disabled={year === undefined}
          value={month ?? ''}
          onChange={(e) => {
            if (year === undefined) return
            const raw = e.target.value
            if (!raw) {
              onChange(formatPartialDateString(year))
              return
            }
            const nextM = Number(raw)
            if (day === undefined) {
              onChange(formatPartialDateString(year, nextM))
            } else {
              const clampedDay = Math.min(day, daysInMonth(year, nextM))
              onChange(formatPartialDateString(year, nextM, clampedDay))
            }
          }}
          className="rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1 text-xs text-[var(--color-ink)] disabled:opacity-45"
        >
          <option value="">Month</option>
          {MONTH_OPTIONS.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Since day"
          disabled={year === undefined || month === undefined}
          value={day ?? ''}
          onChange={(e) => {
            if (year === undefined || month === undefined) return
            const raw = e.target.value
            if (!raw) {
              onChange(formatPartialDateString(year, month))
              return
            }
            onChange(formatPartialDateString(year, month, Number(raw)))
          }}
          className="rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1 text-xs text-[var(--color-ink)] disabled:opacity-45"
        >
          <option value="">Day</option>
          {dayOptions.map((d) => (
            <option key={d} value={d}>
              {d}
            </option>
          ))}
        </select>
      </div>

      <p className="text-[10px] text-[var(--color-ink-soft)]">
        When you met, first visited, or started. Leave empty if unknown.
      </p>
    </div>
  )
}
