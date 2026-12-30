import React from 'react'
import { Minus, Plus } from 'lucide-react'
import type { NumberQubitConfig } from '../../data/types'
import { QubitCardShell } from './QubitCardShell'

interface NumberQubitProps {
  label: string
  value: number | undefined
  config?: NumberQubitConfig
  onChange: (val: number | undefined) => void
  disabled?: boolean
  isCore?: boolean
  isPulsing?: boolean
  compact?: boolean
}

export const NumberQubit: React.FC<NumberQubitProps> = ({
  label,
  value,
  config,
  onChange,
  disabled,
  isCore,
  isPulsing,
  compact = false,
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

  return (
    <QubitCardShell
      label={label}
      isCore={isCore}
      isPulsing={isPulsing}
      compact={compact}
      headerRight={
        unit ? (
          <span className="text-[10px] text-[var(--color-ink-soft)] shrink-0 break-words">
            {unit}
          </span>
        ) : undefined
      }
    >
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
    </QubitCardShell>
  )
}
