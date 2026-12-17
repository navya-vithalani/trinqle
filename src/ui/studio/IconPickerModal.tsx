import React, { useState } from 'react'
import { ChevronDown, X } from 'lucide-react'
import { QUESTION_ICON_OPTIONS, resolveStudioIconComponent } from '../../core/questionIcons'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'

interface IconPickerButtonProps {
  value: string
  onChange: (iconId: string) => void
  compact?: boolean
  iconOnly?: boolean
}

/**
 * Compact "Select Icon" trigger button (or icon-only header button) opening a clean
 * visual-only icon modal (icons displayed without text labels next to them).
 */
export const IconPickerButton: React.FC<IconPickerButtonProps> = ({
  value,
  onChange,
  compact = false,
  iconOnly = false,
}) => {
  const [open, setOpen] = useState(false)
  useBackLayer(open, () => setOpen(false), { scrollLock: true })

  const CurrentIcon = resolveStudioIconComponent(value)

  return (
    <>
      {iconOnly ? (
        <button
          type="button"
          data-icon-id="form_question_icon"
          aria-label="Select icon"
          title="Select icon"
          onClick={() => setOpen(true)}
          className="w-7 h-7 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] flex items-center justify-center text-[var(--color-ink)] hover:border-[var(--color-accent)] shrink-0"
        >
          <CurrentIcon size={14} className="text-[var(--color-accent)]" />
        </button>
      ) : (
        <button
          type="button"
          data-icon-id="form_question_icon"
          aria-label="Select icon"
          onClick={() => setOpen(true)}
          className={`inline-flex items-center gap-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-accent)] shrink-0 ${
            compact ? 'px-2.5 py-1.5' : 'px-3 py-2'
          }`}
        >
          <CurrentIcon size={14} className="text-[var(--color-accent)] shrink-0" />
          <span>Select Icon</span>
          <ChevronDown size={12} className="text-[var(--color-ink-soft)] shrink-0" />
        </button>
      )}

      {open && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[var(--color-ink)]/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Select icon"
          onClick={(e) => {
            if (e.target === e.currentTarget) setOpen(false)
          }}
        >
          <div className="w-full max-w-xs rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--color-line)] pb-2">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">Select Icon</h3>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close')}
                onClick={() => setOpen(false)}
                className="p-1 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)]"
              >
                <X size={15} />
              </button>
            </div>

            <div className="grid grid-cols-6 gap-2 max-h-64 overflow-y-auto p-0.5">
              {QUESTION_ICON_OPTIONS.map((opt) => {
                const Comp = opt.Component
                const active = opt.id === value
                return (
                  <button
                    key={opt.id}
                    type="button"
                    data-icon-id="form_question_icon"
                    aria-label={opt.label}
                    aria-pressed={active}
                    onClick={() => {
                      onChange(opt.id)
                      setOpen(false)
                    }}
                    className={`aspect-square rounded-xl border flex items-center justify-center transition-all active:scale-95 ${
                      active
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] hover:border-[var(--color-accent)]'
                    }`}
                  >
                    <Comp size={18} />
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </>
  )
}
