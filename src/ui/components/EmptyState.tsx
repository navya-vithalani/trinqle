import React from 'react'

export interface EmptyStateProps {
  icon?: React.ReactNode
  title: string
  description?: string
  action?: React.ReactNode
  compact?: boolean
  className?: string
}

/**
 * Standardized empty-state card with calm typography and optional action slot.
 */
export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  compact = false,
  className = '',
}) => (
  <div
    className={`rounded-[var(--radius-l)] border border-[var(--color-line)] bg-[var(--color-bg)] text-center flex flex-col items-center justify-center ${
      compact ? 'px-4 py-5 space-y-1.5' : 'px-5 py-8 space-y-2'
    } ${className}`}
  >
    {icon && (
      <div className="text-[var(--color-muted)] opacity-80" aria-hidden="true">
        {icon}
      </div>
    )}
    <p className="text-xs font-bold text-[var(--color-ink)] break-words whitespace-normal">
      {title}
    </p>
    {description && (
      <p className="max-w-xs text-[11px] text-[var(--color-ink-soft)] leading-relaxed break-words whitespace-normal">
        {description}
      </p>
    )}
    {action && <div className="pt-1">{action}</div>}
  </div>
)
