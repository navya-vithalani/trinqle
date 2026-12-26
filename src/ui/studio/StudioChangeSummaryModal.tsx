import React from 'react'
import { AlertTriangle, Check, X } from 'lucide-react'
import { formatDateForUser } from '../../core/settings'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import type { StudioDiffResult } from './studioDraftEngine'

interface StudioChangeSummaryModalProps {
  isOpen: boolean
  title?: string
  diff: StudioDiffResult | null
  isSaving: boolean
  onConfirmSave: () => void
  onCancel: () => void
}

export const StudioChangeSummaryModal: React.FC<StudioChangeSummaryModalProps> = ({
  isOpen,
  title = 'Save studio changes',
  diff,
  isSaving,
  onConfirmSave,
  onCancel,
}) => {
  const [dateFormat] = useSetting('dateFormat')
  useBackLayer(Boolean(isOpen && diff), onCancel, { scrollLock: true })

  if (!isOpen || !diff) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/50 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] p-4 space-y-4 shadow-xl"
      >
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-[var(--color-ink)]">{title}</h3>
          <button
            type="button"
            data-icon-id="modal_close"
            aria-label={getIconAriaLabel('modal_close')}
            onClick={onCancel}
            className="p-1 text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
          >
            <X size={17} />
          </button>
        </div>

        <p className="text-xs text-[var(--color-ink-soft)]">
          Applies from{' '}
          <strong className="text-[var(--color-ink)]">
            {formatDateForUser(diff.effectiveDate, { preset: dateFormat })}
          </strong>
          . Past logged days keep their historical structure.
        </p>

        {/* Dedicated Orange Alert Banner strictly above/apart for Qubit Type/Kind/Unit changes */}
        {diff.meaningChangeWarnings.length > 0 && (
          <div
            role="alert"
            className="rounded-[var(--radius-m)] bg-[var(--color-warn)]/15 border-2 border-[var(--color-warn)] p-3 space-y-1.5"
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-warn)]">
              <AlertTriangle size={14} className="shrink-0" />
              <span>Qubit type change — retires old &amp; creates new</span>
            </div>
            <ul className="space-y-1">
              {diff.meaningChangeWarnings.map((warning, i) => (
                <li key={i} className="text-xs text-[var(--color-ink)] leading-snug">
                  {warning}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Dedicated Orange Alert Banner for Jar layout switches (Moments <-> Check-in) */}
        {(diff.jarLayoutWarnings?.length ?? 0) > 0 && (
          <div
            role="alert"
            className="rounded-[var(--radius-m)] bg-[var(--color-warn)]/15 border-2 border-[var(--color-warn)] p-3 space-y-1.5"
          >
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-warn)]">
              <AlertTriangle size={14} className="shrink-0" />
              <span>Jar type change — saved entries stay untouched</span>
            </div>
            <ul className="space-y-1">
              {diff.jarLayoutWarnings!.map((warning, i) => (
                <li key={i} className="text-xs text-[var(--color-ink)] leading-snug">
                  {warning}
                </li>
              ))}
            </ul>
          </div>
        )}

        {/* Itemized General Changes */}
        {diff.summaryLines.length > 0 ? (
          <ul className="max-h-56 overflow-y-auto space-y-1.5 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] p-3">
            {diff.summaryLines.map((line, i) => (
              <li
                key={i}
                className="text-xs text-[var(--color-ink)] leading-snug flex items-start gap-2"
              >
                <span className="text-[var(--color-accent)] font-bold shrink-0">•</span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        ) : diff.meaningChangeWarnings.length === 0 && (diff.jarLayoutWarnings?.length ?? 0) === 0 ? (
          <p className="text-xs text-[var(--color-ink-soft)] rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] p-3">
            No pending changes to save.
          </p>
        ) : null}

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onCancel}
            disabled={isSaving}
            className="flex-1 py-2.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
          >
            Keep editing
          </button>
          <button
            type="button"
            onClick={onConfirmSave}
            disabled={isSaving}
            className="flex-1 py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50"
          >
            <Check size={14} />
            <span>{isSaving ? 'Saving...' : 'Save changes'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
