import React from 'react'
import { Layers, Plus, Check, X } from 'lucide-react'
import type { Part, Question } from '../../data/types'
import { isActiveOnDate } from '../../core/effectiveDating'
import { useBackLayer } from '../hooks/useBackLayer'

interface CalendarLayersModalProps {
  isOpen: boolean
  parts: Part[]
  questions: Question[]
  todayLogicalDate: string
  onTogglePart: (part: Part, nextShowInCalendar: boolean) => void
  onClose: () => void
}

const KIND_LABELS: Record<'scale' | 'yesno' | 'number', string> = {
  scale: 'Scale',
  yesno: 'Yes/No',
  number: 'Number',
}

/**
 * Compact modal triggered from the Calendar layer stack icon to add or remove
 * eligible form parts (Scale, Yes/No, Number) in the Monthly Calendar view.
 */
export const CalendarLayersModal: React.FC<CalendarLayersModalProps> = ({
  isOpen,
  parts,
  questions,
  todayLogicalDate,
  onTogglePart,
  onClose,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })
  if (!isOpen) return null

  const qMap = new Map(questions.map((q) => [q.id, q]))
  const eligibleParts = parts
    .filter(
      (p) =>
        !p.deletedAt &&
        (p.kind === 'scale' || p.kind === 'yesno' || p.kind === 'number')
    )
    .map((part) => {
      const q = qMap.get(part.questionId)
      const retired =
        !isActiveOnDate(part, todayLogicalDate) ||
        (q ? !isActiveOnDate(q, todayLogicalDate) : false)
      return {
        part,
        questionLabel: q?.label || 'Question',
        retired,
      }
    })
    .sort((a, b) => {
      if (a.retired !== b.retired) return a.retired ? 1 : -1
      return Number(Boolean(b.part.showInCalendar)) - Number(Boolean(a.part.showInCalendar))
    })

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Manage calendar parts"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-sm bg-[var(--color-surface)] border-2 border-[var(--color-line)] rounded-[var(--radius-l)] shadow-2xl p-4 space-y-3 max-h-[82vh] flex flex-col">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--color-line)]">
          <div className="flex items-center gap-2 min-w-0">
            <Layers size={16} className="text-[var(--color-accent)] shrink-0" />
            <h3 className="text-sm font-extrabold text-[var(--color-ink)] break-words">
              Calendar layers
            </h3>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label="Close calendar layers"
            className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-bg)] shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <p className="text-[11px] text-[var(--color-ink-soft)] leading-relaxed">
          Choose which Scale, Yes/No, or Number parts appear as selectable layers in your Monthly Calendar.
        </p>

        <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
          {eligibleParts.length === 0 ? (
            <div className="p-5 text-center text-xs text-[var(--color-ink-soft)] border border-dashed border-[var(--color-line)] rounded-[var(--radius-m)]">
              No Scale, Yes/No, or Number parts exist in your form yet.
            </div>
          ) : (
            eligibleParts.map(({ part, questionLabel, retired }) => {
              const shown = Boolean(part.showInCalendar)
              const kindLabel = KIND_LABELS[part.kind as 'scale' | 'yesno' | 'number']
              return (
                <button
                  key={part.id}
                  type="button"
                  aria-pressed={shown}
                  onClick={() => onTogglePart(part, !shown)}
                  className={`w-full p-2.5 rounded-[var(--radius-m)] border text-left flex items-center justify-between gap-2.5 transition-colors ${
                    shown
                      ? 'bg-[var(--color-accent)]/10 border-[var(--color-accent)]/50'
                      : 'bg-[var(--color-bg)] border-[var(--color-line)] hover:border-[var(--color-ink-soft)]'
                  } ${retired ? 'opacity-55 saturate-50' : ''}`}
                >
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-xs font-bold text-[var(--color-ink)] break-words">
                        {part.label}
                      </span>
                      <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink-soft)]">
                        {kindLabel}
                      </span>
                      {retired && (
                        <span className="text-[9px] font-bold px-1.5 py-0.5 rounded bg-[var(--color-line)]/60 text-[var(--color-ink-soft)]">
                          Retired
                        </span>
                      )}
                    </div>
                    <p className="text-[10px] text-[var(--color-ink-soft)] break-words">
                      {questionLabel}
                    </p>
                  </div>

                  <span
                    className={`w-6 h-6 rounded-full flex items-center justify-center shrink-0 border ${
                      shown
                        ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                        : 'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-ink-soft)]'
                    }`}
                  >
                    {shown ? <Check size={13} /> : <Plus size={13} />}
                  </span>
                </button>
              )
            })
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2 rounded-[var(--radius-pill)] bg-[var(--color-ink)] text-[var(--color-on-ink,white)] text-xs font-bold active:scale-95"
        >
          Done
        </button>
      </div>
    </div>
  )
}
