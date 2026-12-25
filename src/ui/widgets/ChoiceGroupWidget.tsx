import React from 'react'
import { Check } from 'lucide-react'
import type { AnswerValue, ChoiceGroupMeta, Qubit } from '../../data/types'
import { splitChoiceOptionRows } from '../../core/choiceGroup'
import { triggerHapticIfEnabled } from '../../core/settings'

interface ChoiceGroupWidgetProps {
  meta: ChoiceGroupMeta
  options: Qubit[]
  answers: Record<string, AnswerValue>
  inheritedValues?: Map<string, { value: AnswerValue; label?: string }>
  disabled?: boolean
  isPulsing?: boolean
  onBatchChange: (updates: Record<string, boolean | undefined>) => void
}

export const ChoiceGroupWidget: React.FC<ChoiceGroupWidgetProps> = ({
  meta,
  options,
  answers,
  inheritedValues,
  disabled,
  isPulsing,
  onBatchChange,
}) => {
  const isCore = options.some((o) => o.level === 'core')
  const isSingle = meta.mode === 'single'

  const getEffectiveVal = (optId: string): boolean | undefined => {
    const own = answers[optId]
    if (typeof own === 'boolean') return own
    const inh = inheritedValues?.get(optId)?.value
    return typeof inh === 'boolean' ? inh : undefined
  }

  const handleToggle = (opt: Qubit) => {
    if (disabled) return
    triggerHapticIfEnabled(12, 'tick')
    const currentSelected = getEffectiveVal(opt.id) === true

    if (isSingle) {
      if (currentSelected) {
        // Re-tapping selected chip clears entire group to unanswered (undefined)
        const cleared: Record<string, boolean | undefined> = {}
        for (const o of options) {
          cleared[o.id] = undefined
        }
        onBatchChange(cleared)
        return
      }
      const next: Record<string, boolean | undefined> = {}
      for (const o of options) {
        next[o.id] = o.id === opt.id
      }
      onBatchChange(next)
      return
    }

    // Multi mode: independent checkboxes; deselecting clears to undefined
    onBatchChange({
      [opt.id]: currentSelected ? undefined : true,
    })
  }

  const labelClass = `${isCore ? 'core-label-glow' : 'font-semibold text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  const rows = splitChoiceOptionRows(options)
  const inheritedFromLabel = options
    .map((o) =>
      typeof answers[o.id] !== 'boolean' && typeof inheritedValues?.get(o.id)?.value === 'boolean'
        ? inheritedValues?.get(o.id)?.label
        : undefined
    )
    .find(Boolean)

  return (
    <div className="p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-2 min-w-0">
      <div className="flex items-center justify-between gap-2">
        <span className={`text-xs leading-tight break-words whitespace-normal ${labelClass}`}>
          {meta.groupTitle}
        </span>
        <span className="text-[10px] font-semibold text-[var(--color-ink-soft)] shrink-0">
          {inheritedFromLabel ? `from ${inheritedFromLabel} · ` : ''}
          {isSingle ? 'Pick one' : 'Pick several'}
        </span>
      </div>

      <div
        role={isSingle ? 'radiogroup' : 'group'}
        aria-label={meta.groupTitle}
        className="rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-surface)] overflow-hidden divide-y divide-[var(--color-line)]"
      >
        {rows.map((rowOpts, rowIdx) => (
          <div
            key={rowIdx}
            data-choice-row={rowIdx}
            className="flex items-stretch divide-x divide-[var(--color-line)]"
          >
            {rowOpts.map((opt) => {
              const selected = getEffectiveVal(opt.id) === true
              return (
                <button
                  key={opt.id}
                  type="button"
                  role={isSingle ? 'radio' : 'checkbox'}
                  aria-checked={selected}
                  disabled={disabled}
                  onClick={() => handleToggle(opt)}
                  className={`flex-1 min-w-0 min-h-[38px] inline-flex items-center justify-center gap-1.5 ${
                    rowOpts.length >= 4 ? 'px-1.5 py-2 text-[11px]' : 'px-2.5 py-2 text-xs'
                  } font-semibold text-center transition-colors disabled:opacity-65 ${
                    selected
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                      : 'bg-[var(--color-surface)] text-[var(--color-ink)] hover:bg-[var(--color-accent)]/8'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className={`w-3.5 h-3.5 ${isSingle ? 'rounded-full' : 'rounded-[4px]'} border flex items-center justify-center shrink-0 ${
                      selected
                        ? 'border-[var(--color-on-accent,var(--color-surface))] bg-[var(--color-on-accent,var(--color-surface))]/20'
                        : 'border-[var(--color-ink-soft)]/50 bg-[var(--color-bg)]'
                    }`}
                  >
                    {selected && <Check size={10} strokeWidth={3} />}
                  </span>
                  <span className="break-words whitespace-normal leading-tight text-center">
                    {opt.title}
                  </span>
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}
