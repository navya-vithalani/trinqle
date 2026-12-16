import React from 'react'
import { ArrowLeft, Sparkles } from 'lucide-react'
import { getIconAriaLabel } from '../../core/iconRegistry'

interface PlaceholderScreenProps {
  title: string
  phase: number
  description: string
  onBack?: () => void
}

export const PlaceholderScreen: React.FC<PlaceholderScreenProps> = ({
  title,
  phase,
  description,
  onBack,
}) => (
  <div className="space-y-4 pb-8">
    {onBack && (
      <button
        type="button"
        data-icon-id="back_arrow"
        onClick={onBack}
        aria-label={getIconAriaLabel('back_arrow')}
        className="p-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]"
      >
        <ArrowLeft size={16} />
      </button>
    )}
    <div className="rounded-3xl border-2 border-dashed border-[var(--color-line)] bg-[var(--color-surface)] p-6 text-center space-y-2">
      <div className="w-10 h-10 rounded-full mx-auto flex items-center justify-center bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-accent)]">
        <Sparkles size={18} />
      </div>
      <h1 className="text-lg font-bold text-[var(--color-ink)]">{title}</h1>
      <p className="text-xs font-semibold text-[var(--color-accent)]">
        Placeholder until phase {phase}
      </p>
      <p className="text-xs text-[var(--color-ink-soft)] max-w-xs mx-auto leading-relaxed">
        {description}
      </p>
    </div>
  </div>
)
