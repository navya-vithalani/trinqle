import React from 'react'
import { formatDateForUser } from '../../core/settings'
import { Check, AlertTriangle, X } from 'lucide-react'
import type { DraftDiffResult } from './draftEngine'
import { useBackLayer } from '../hooks/useBackLayer'

interface ChangeSummaryModalProps {
  isOpen: boolean
  diff: DraftDiffResult | null
  isSaving: boolean
  onConfirmSave: () => void
  onCancel: () => void
}

export const ChangeSummaryModal: React.FC<ChangeSummaryModalProps> = ({
  isOpen,
  diff,
  isSaving,
  onConfirmSave,
  onCancel,
}) => {
  useBackLayer(Boolean(isOpen && diff), onCancel, { scrollLock: true })
  if (!isOpen || !diff) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] p-4 space-y-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-[var(--color-ink)]">Save form changes</h3>
          <button
            type="button"
            data-icon-id="form_cancel_action"
            onClick={onCancel}
            className="p-1 text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
            aria-label="Cancel"
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-xs text-[var(--color-ink-soft)]">
          Applies cleanly from <strong className="text-[var(--color-ink)]">{formatDateForUser(diff.effectiveDate)}</strong>. Past logged days keep their original form.
        </p>

        {diff.typeChangeWarnings.length > 0 && (
          <div className="rounded-[var(--radius-m)] bg-[var(--color-warn)]/12 border-2 border-[var(--color-warn)]/50 p-3 space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-warn)]">
              <AlertTriangle size={14} className="shrink-0" />
              <span>Part type changes</span>
            </div>
            <ul className="space-y-1">
              {diff.typeChangeWarnings.map((warning, i) => (
                <li key={i} className="text-xs text-[var(--color-ink)] leading-snug">
                  {warning}
                </li>
              ))}
            </ul>
          </div>
        )}

        {diff.summaryLines.length > 0 ? (
          <ul className="max-h-56 overflow-y-auto space-y-1.5 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] p-3">
            {diff.summaryLines.map((line, i) => (
              <li key={i} className="text-xs text-[var(--color-ink)] leading-snug flex items-start gap-2">
                <span className="text-[var(--color-accent)] font-bold shrink-0">•</span>
                <span>{line}</span>
              </li>
            ))}
          </ul>
        ) : diff.typeChangeWarnings.length === 0 ? (
          <p className="text-xs text-[var(--color-ink-soft)] rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] p-3">
            Order updated within existing sections and questions.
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
            className="flex-1 py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold flex items-center justify-center gap-1 disabled:opacity-50"
          >
            <Check size={14} />
            <span>{isSaving ? 'Saving...' : 'Save changes'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}

interface UnsavedExitModalProps {
  isOpen: boolean
  onDiscardExit: () => void
  onKeepEditing: () => void
}

export const UnsavedExitModal: React.FC<UnsavedExitModalProps> = ({
  isOpen,
  onDiscardExit,
  onKeepEditing,
}) => {
  useBackLayer(isOpen, onKeepEditing, { scrollLock: true })
  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
      <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] p-4 space-y-3.5 shadow-xl">
        <div className="flex items-center gap-2 text-[var(--color-warn)] font-bold text-sm">
          <AlertTriangle size={18} />
          <span>Discard unsaved changes?</span>
        </div>
        <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
          You have unpublished changes to your form. Discard them or keep editing so you can save.
        </p>
        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onKeepEditing}
            className="flex-1 py-2.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
          >
            Keep editing
          </button>
          <button
            type="button"
            onClick={onDiscardExit}
            className="flex-1 py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-accent,white)] text-xs font-bold"
          >
            Discard & exit
          </button>
        </div>
      </div>
    </div>
  )
}
