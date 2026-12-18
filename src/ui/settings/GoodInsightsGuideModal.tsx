import React from 'react'
import { Sparkles, X } from 'lucide-react'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'

interface GoodInsightsGuideModalProps {
  isOpen: boolean
  onClose: () => void
}

export const GoodInsightsGuideModal: React.FC<GoodInsightsGuideModalProps> = ({
  isOpen,
  onClose,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Getting good insights"
    >
      <div className="w-full max-w-md rounded-3xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
        <header className="px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Sparkles size={16} className="text-[var(--color-accent)] shrink-0" />
            <h2 className="text-sm font-extrabold text-[var(--color-ink)]">
              Getting good insights
            </h2>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            aria-label={getIconAriaLabel('modal_close')}
            onClick={onClose}
            className="p-1.5 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)] shrink-0"
          >
            <X size={15} />
          </button>
        </header>

        <div className="p-4 space-y-3 overflow-y-auto text-xs text-[var(--color-ink-soft)] leading-relaxed">
          <p className="text-[var(--color-ink)] font-semibold">
            Trinqle computes patterns strictly on your device — small habits in how you shape your Studio make insights sharper and more honest:
          </p>
          <ul className="space-y-2">
            <li>
              <strong className="text-[var(--color-ink)]">Keep field kinds steady over time:</strong>{' '}
              Retire an old qubit and create a new one instead of repurposing existing metrics so historical charts stay comparable.
            </li>
            <li>
              <strong className="text-[var(--color-ink)]">Use Yes/No &ldquo;Unanswered becomes No&rdquo; for daily routines:</strong>{' '}
              For things you already opened that entry for, leaving an optional check unchecked records cleanly as No rather than missing.
            </li>
            <li>
              <strong className="text-[var(--color-ink)]">Keep 1–2 steady numeric or scale anchors:</strong>{' '}
              Metrics like Mood, Energy, or Sleep duration give correlations reliable anchors across chapters.
            </li>
            <li>
              <strong className="text-[var(--color-ink)]">Missing is not zero:</strong>{' '}
              Never force zeros on days you skipped an entire trinket — unlogged trinkets stay out of averages cleanly.
            </li>
            <li>
              <strong className="text-[var(--color-ink)]">Save Day Review regularly:</strong>{' '}
              Reviewing &amp; saving days helps keep backfill dates and day ratings aligned.
            </li>
          </ul>
        </div>
      </div>
    </div>
  )
}
