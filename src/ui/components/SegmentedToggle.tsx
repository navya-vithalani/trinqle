import React from 'react'

export interface SegmentedToggleOption<T extends string> {
  value: T
  label: string
  disabled?: boolean
}

export interface SegmentedToggleProps<T extends string> {
  options: readonly SegmentedToggleOption<T>[]
  value: T
  onChange: (value: T) => void
  ariaLabel?: string
  size?: 'sm' | 'md'
  className?: string
}

/**
 * Compact segmented control for up to 3 fixed static options.
 * Uses semantic `aria-pressed` state and wraps labels rather than truncating.
 */
export function SegmentedToggle<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
  size = 'sm',
  className = '',
}: SegmentedToggleProps<T>): React.ReactElement {
  const padClass = size === 'md' ? 'py-2 px-3 text-xs' : 'py-1.5 px-2.5 text-[11px]'
  const colsClass =
    options.length === 2 ? 'grid-cols-2' : options.length === 3 ? 'grid-cols-3' : 'flex flex-wrap'

  return (
    <div
      role="group"
      aria-label={ariaLabel}
      className={`grid ${colsClass} gap-1 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] p-1 ${className}`}
    >
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            type="button"
            disabled={opt.disabled}
            aria-pressed={active}
            onClick={() => onChange(opt.value)}
            className={`${padClass} rounded-[var(--radius-s)] font-bold break-words whitespace-normal min-w-0 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] disabled:opacity-45 ${
              active
                ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] shadow-xs'
                : 'text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:bg-[var(--color-surface)]'
            }`}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
