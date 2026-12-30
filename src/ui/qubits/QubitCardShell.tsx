import React from 'react'

interface QubitCardShellProps {
  label: string
  isCore?: boolean
  isPulsing?: boolean
  compact?: boolean
  headerLeft?: React.ReactNode
  headerRight?: React.ReactNode
  className?: string
  children: React.ReactNode
}

/**
 * Shared visual frame for every live qubit control in Jars and Entries.
 * Guarantees uniform border, padding, background, and core-required glow/pulse.
 */
export const QubitCardShell: React.FC<QubitCardShellProps> = ({
  label,
  isCore = false,
  isPulsing = false,
  compact = false,
  headerLeft,
  headerRight,
  className = '',
  children,
}) => {
  const labelClass = `${isCore ? 'core-label-glow' : 'font-semibold text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  return (
    <div
      className={`${
        compact ? 'px-2.5 py-2' : 'p-2.5'
      } h-full rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 flex flex-col justify-between gap-1.5 min-w-0 ${className}`}
    >
      <div className="flex items-start justify-between gap-1.5 min-w-0">
        <div className="flex items-center gap-1.5 min-w-0">
          {headerLeft}
          <span className={`text-xs leading-tight break-words whitespace-normal ${labelClass}`}>
            {label}
          </span>
        </div>
        {headerRight}
      </div>
      {children}
    </div>
  )
}
