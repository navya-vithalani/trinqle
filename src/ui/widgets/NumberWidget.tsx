import React from 'react'
import { Minus, Plus } from 'lucide-react'
import type { NumberQubitConfig } from '../../data/types'

interface NumberWidgetProps {
  label: string
  value: number | undefined
  config?: NumberQubitConfig
  onChange: (val: number | undefined) => void
  disabled?: boolean
  isCore?: boolean
  isPulsing?: boolean
}

export const NumberWidget: React.FC<NumberWidgetProps> = ({
  label,
  value,
  config,
  onChange,
  disabled,
  isCore,
  isPulsing,
}) => {
  const min = config?.min ?? 0
  const max = config?.max ?? 99999
  const step = config?.step ?? 1
  const unit = config?.unit || ''
  const currentVal = value ?? min

  const handleStep = (delta: number) => {
    const next = Math.min(max, Math.max(min, currentVal + delta))
    onChange(next)
  }

  const labelClass = `${isCore ? 'core-label-glow' : 'font-medium text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  return (
    <div className="h-full flex flex-col justify-between p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-2">
      <div className="min-w-0">
        <span className={`text-xs leading-tight block break-words ${labelClass}`}>{label}</span>
        {unit && (
          <span className="text-[10px] text-[var(--color-ink-soft)] block break-words">{unit}</span>
        )}
      </div>

      <div className="flex items-center justify-between gap-1">
        <button
          type="button"
          data-icon-id="number_decrement"
          aria-label={`Decrease ${label}`}
          disabled={disabled || currentVal <= min}
          onClick={() => handleStep(-step)}
          className="w-6 h-6 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] flex items-center justify-center text-[var(--color-ink)] active:scale-95 disabled:opacity-40 shrink-0"
        >
          <Minus size={12} />
        </button>
        <input
          type="number"
          min={min}
          max={max}
          step={step}
          value={value ?? ''}
          placeholder="—"
          disabled={disabled}
          onChange={(e) => {
            const raw = e.target.value.trim()
            if (!raw) {
              onChange(undefined)
              return
            }
            const parsed = parseFloat(raw)
            onChange(isNaN(parsed) ? undefined : parsed)
          }}
          className="w-full min-w-0 text-center text-xs font-bold bg-[var(--color-surface)] rounded-[var(--radius-s)] py-1 border border-[var(--color-line)] text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)]"
        />
        <button
          type="button"
          data-icon-id="number_increment"
          aria-label={`Increase ${label}`}
          disabled={disabled || currentVal >= max}
          onClick={() => handleStep(step)}
          className="w-6 h-6 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] flex items-center justify-center text-[var(--color-ink)] active:scale-95 disabled:opacity-40 shrink-0"
        >
          <Plus size={12} />
        </button>
      </div>
    </div>
  )
}
