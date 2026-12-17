import React from 'react'
import { Check, X } from 'lucide-react'
import { triggerHapticIfEnabled } from '../../core/settings'

interface YesNoWidgetProps {
  label: string
  value: boolean | undefined
  onChange: (val: boolean | undefined) => void
  disabled?: boolean
  isCore?: boolean
  isPulsing?: boolean
  isGate?: boolean
}

export const YesNoWidget: React.FC<YesNoWidgetProps> = ({
  label,
  value,
  onChange,
  disabled,
  isCore,
  isPulsing,
  isGate,
}) => {
  // Tri-state cycle: undefined (blank) -> true (Yes) -> false (No) -> true (Yes)
  const handleClick = () => {
    if (disabled) return
    triggerHapticIfEnabled(12, 'tick')
    if (value === undefined) {
      onChange(true)
    } else if (value === true) {
      onChange(false)
    } else {
      onChange(true)
    }
  }

  const labelClass = `${isCore ? 'core-label-glow' : 'font-medium text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  if (isGate) {
    return (
      <div
        role="button"
        tabIndex={disabled ? -1 : 0}
        onClick={handleClick}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            handleClick()
          }
        }}
        className="flex items-center justify-between py-2 px-3 rounded-[var(--radius-m)] cursor-pointer select-none transition-colors border-2 border-[var(--color-line)] bg-[var(--color-bg)]/50 hover:bg-[var(--color-bg)]"
      >
        <span className={`text-xs leading-snug ${labelClass}`}>{label}</span>

        <div className="flex items-center space-x-2 shrink-0">
          {value !== undefined && (
            <span
              className={`text-[11px] font-bold ${
                value ? 'text-[var(--color-accent)]' : 'text-[var(--color-ink-soft)]'
              }`}
            >
              {value ? 'Yes' : 'No'}
            </span>
          )}
          <div
            className={`w-6 h-6 rounded-[var(--radius-s)] border-2 flex items-center justify-center transition-all ${
              value === true
                ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)] shadow-xs scale-105'
                : value === false
                  ? 'bg-[var(--color-line)] border-[var(--color-ink-soft)] text-[var(--color-ink-soft)]'
                  : 'bg-[var(--color-surface)] border-[var(--color-line)]'
            }`}
          >
            {value === true && <Check size={15} strokeWidth={3} />}
            {value === false && <X size={14} strokeWidth={2.5} />}
          </div>
        </div>
      </div>
    )
  }

  // Compact Bento tile for regular yes/no parts
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={handleClick}
      className="w-full h-full flex flex-col justify-between p-2.5 rounded-[var(--radius-m)] text-left select-none transition-colors border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 hover:bg-[var(--color-bg)] active:scale-[0.98] disabled:opacity-75"
    >
      <span className={`text-xs leading-tight break-words whitespace-normal ${labelClass}`}>{label}</span>

      <div className="flex items-center justify-between w-full pt-2">
        <span
          className={`text-[11px] font-bold ${
            value === true
              ? 'text-[var(--color-accent)]'
              : 'text-[var(--color-ink-soft)]'
          }`}
        >
          {value === true ? 'Yes' : value === false ? 'No' : '—'}
        </span>

        <div
          className={`w-6 h-6 rounded-[var(--radius-s)] border-2 flex items-center justify-center transition-all ${
            value === true
              ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)] shadow-xs scale-105'
              : value === false
                ? 'bg-[var(--color-line)] border-[var(--color-ink-soft)] text-[var(--color-ink-soft)]'
                : 'bg-[var(--color-surface)] border-[var(--color-line)]'
          }`}
        >
          {value === true && <Check size={15} strokeWidth={3} />}
          {value === false && <X size={14} strokeWidth={2.5} />}
        </div>
      </div>
    </button>
  )
}
