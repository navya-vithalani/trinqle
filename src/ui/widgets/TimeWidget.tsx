import React, { useRef, useState } from 'react'
import { Clock, X } from 'lucide-react'
import type { TimeAcceptField, TimeQubitConfig } from '../../data/types'
import {
  deriveTimeValue,
  fillNow,
  normalizeTimeValue,
  type TimeField,
  type TimeValue,
} from '../../core/timeValue'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { formatTimeByPreference } from '../../core/settings'
import { useSetting } from '../hooks/useSetting'

interface TimeWidgetProps {
  label: string
  value: TimeValue | null | undefined
  config?: TimeQubitConfig
  onChange: (val: TimeValue | null) => void
  disabled?: boolean
  isCore?: boolean
  isPulsing?: boolean
  dimmedPlaceholder?: string
}

const DEFAULT_ACCEPTS: TimeAcceptField[] = ['start', 'end', 'duration', 'at']

export const TimeWidget: React.FC<TimeWidgetProps> = ({
  label,
  value,
  config,
  onChange,
  disabled,
  isCore,
  isPulsing,
  dimmedPlaceholder,
}) => {
  const [timeFormat] = useSetting('timeFormat')
  const accepts = config?.accepts?.length ? config.accepts : DEFAULT_ACCEPTS
  const snapMinutes = config?.snapMinutes ?? 1
  const derived = deriveTimeValue(value)

  const allowStart = accepts.includes('start')
  const allowEnd = accepts.includes('end')
  const allowDuration = accepts.includes('duration')
  const allowAt = accepts.includes('at')
  const hasRangeFields = allowStart || allowEnd || allowDuration

  const [mode, setMode] = useState<'range' | 'at'>(() => {
    if (derived.shape === 'point' && allowAt) return 'at'
    return hasRangeFields ? 'range' : 'at'
  })

  const longPressTimerRef = useRef<number | null>(null)

  const startLongPress = (field: 'start' | 'end' | 'at') => {
    if (disabled) return
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current)
    }
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null
      onChange(fillNow(value, field, new Date(), snapMinutes))
    }, 450)
  }

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
  }

  const updateRangeField = (
    field: 'start' | 'end' | 'durationMin',
    nextRaw: string | number | undefined
  ) => {
    if (disabled) return
    const base: TimeValue = value ? { ...value, at: undefined } : {}
    if (field === 'durationMin') {
      if (nextRaw === undefined || nextRaw === '') {
        delete base.durationMin
      } else {
        base.durationMin = Number(nextRaw)
      }
    } else {
      const str = String(nextRaw ?? '').trim()
      if (!str) {
        delete base[field]
      } else {
        base[field] = str
      }
    }
    const normalized = normalizeTimeValue(base, {
      snapMinutes,
      editedField: field as TimeField,
    })
    onChange(normalized)
  }

  const updatePointField = (nextClock: string) => {
    if (disabled) return
    if (!nextClock.trim()) {
      onChange(null)
      return
    }
    onChange(normalizeTimeValue({ at: nextClock }, { snapMinutes, editedField: 'at' }))
  }

  const isCalculated = (field: 'start' | 'end' | 'durationMin') =>
    derived.derivedFields.includes(field)

  const labelClass = `${isCore ? 'core-label-glow' : 'font-semibold text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  const displayStart = derived.start ?? ''
  const displayEnd = derived.end ?? ''
  const displayDuration = derived.durationMin ?? ''
  const displayAt = derived.at ?? ''

  return (
    <div className="p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <Clock size={14} className="text-[var(--color-accent)] shrink-0" />
          <span className={`text-xs leading-tight break-words ${labelClass}`}>{label}</span>
          {derived.crossesMidnight && (
            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]">
              +1d
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {hasRangeFields && allowAt && (
            <div className="inline-flex rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5 text-[10px] font-bold">
              <button
                type="button"
                disabled={disabled}
                onClick={() => setMode('range')}
                className={`px-2 py-0.5 rounded-md ${
                  mode === 'range'
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                    : 'text-[var(--color-ink-soft)]'
                }`}
              >
                Range
              </button>
              <button
                type="button"
                disabled={disabled}
                onClick={() => setMode('at')}
                className={`px-2 py-0.5 rounded-md ${
                  mode === 'at'
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                    : 'text-[var(--color-ink-soft)]'
                }`}
              >
                Point
              </button>
            </div>
          )}
          {value && !disabled && (
            <button
              type="button"
              data-icon-id="time_clear"
              aria-label={getIconAriaLabel('time_clear')}
              onClick={() => onChange(null)}
              className="p-1 rounded-md border border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
            >
              <X size={12} />
            </button>
          )}
        </div>
      </div>

      {dimmedPlaceholder && derived.shape === 'empty' && (
        <p className="text-[11px] italic text-[var(--color-ink-soft)]">
          Inherited: {dimmedPlaceholder}
        </p>
      )}

      {mode === 'at' && allowAt ? (
        <div className="flex items-center gap-2">
          <div
            className="flex-1 space-y-1"
            onPointerDown={() => startLongPress('at')}
            onPointerUp={cancelLongPress}
            onPointerCancel={cancelLongPress}
            onPointerLeave={cancelLongPress}
          >
            <input
              type="time"
              aria-label={`${label} point time`}
              disabled={disabled}
              value={displayAt}
              onChange={(e) => updatePointField(e.target.value)}
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
            />
            {displayAt && (
              <p className="text-[10px] text-[var(--color-ink-soft)]">
                {formatTimeByPreference(displayAt, timeFormat)}
              </p>
            )}
          </div>
          {!disabled && (
            <button
              type="button"
              onClick={() => onChange(fillNow(value, 'at', new Date(), snapMinutes))}
              className="px-2.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-semibold text-[var(--color-ink)]"
            >
              Now
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          {allowStart && (
            <div
              className="space-y-1"
              onPointerDown={() => startLongPress('start')}
              onPointerUp={cancelLongPress}
              onPointerCancel={cancelLongPress}
              onPointerLeave={cancelLongPress}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
                  Start {isCalculated('start') ? '(Calculated)' : ''}
                </span>
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => onChange(fillNow(value, 'start', new Date(), snapMinutes))}
                    className="text-[10px] font-semibold text-[var(--color-accent)]"
                  >
                    Now
                  </button>
                )}
              </div>
              <input
                type="time"
                aria-label={`${label} start`}
                disabled={disabled}
                value={displayStart}
                onChange={(e) => updateRangeField('start', e.target.value)}
                className={`w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs ${
                  isCalculated('start') ? 'italic text-[var(--color-ink-soft)]' : 'text-[var(--color-ink)]'
                }`}
              />
              {displayStart && (
                <p className="text-[10px] text-[var(--color-ink-soft)]">
                  {formatTimeByPreference(displayStart, timeFormat)}
                </p>
              )}
            </div>
          )}

          {allowEnd && (
            <div
              className="space-y-1"
              onPointerDown={() => startLongPress('end')}
              onPointerUp={cancelLongPress}
              onPointerCancel={cancelLongPress}
              onPointerLeave={cancelLongPress}
            >
              <div className="flex items-center justify-between gap-1">
                <span className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
                  End {isCalculated('end') ? '(Calculated)' : ''}
                </span>
                {!disabled && (
                  <button
                    type="button"
                    onClick={() => onChange(fillNow(value, 'end', new Date(), snapMinutes))}
                    className="text-[10px] font-semibold text-[var(--color-accent)]"
                  >
                    Now
                  </button>
                )}
              </div>
              <input
                type="time"
                aria-label={`${label} end`}
                disabled={disabled}
                value={displayEnd}
                onChange={(e) => updateRangeField('end', e.target.value)}
                className={`w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs ${
                  isCalculated('end') ? 'italic text-[var(--color-ink-soft)]' : 'text-[var(--color-ink)]'
                }`}
              />
              {displayEnd && (
                <p className="text-[10px] text-[var(--color-ink-soft)]">
                  {formatTimeByPreference(displayEnd, timeFormat)}
                </p>
              )}
            </div>
          )}

          {allowDuration && (
            <div className="space-y-1">
              <span className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
                Duration (min) {isCalculated('durationMin') ? '(Calculated)' : ''}
              </span>
              <input
                type="number"
                aria-label={`${label} duration minutes`}
                min={0}
                max={1440}
                disabled={disabled}
                value={displayDuration}
                placeholder="—"
                onChange={(e) => {
                  const raw = e.target.value.trim()
                  updateRangeField('durationMin', raw === '' ? undefined : Number(raw))
                }}
                className={`w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs ${
                  isCalculated('durationMin')
                    ? 'italic text-[var(--color-ink-soft)]'
                    : 'text-[var(--color-ink)]'
                }`}
              />
            </div>
          )}
        </div>
      )}
    </div>
  )
}
