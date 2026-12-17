import React, { useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { QUESTION_ICON_OPTIONS, resolveStudioIconComponent } from '../../core/questionIcons'
import { useBackLayer } from '../hooks/useBackLayer'

interface IconPickerButtonProps {
  value: string
  onChange: (iconId: string) => void
  compact?: boolean
  iconOnly?: boolean
}

/**
 * Compact header/field Icon picker opening a small scrollable dropdown grid of visual-only
 * icons directly below the trigger (matching Color & Shape pickers).
 */
export const IconPickerButton: React.FC<IconPickerButtonProps> = ({
  value,
  onChange,
  compact = false,
  iconOnly = false,
}) => {
  const [open, setOpen] = useState(false)
  const [panelTop, setPanelTop] = useState<number | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useBackLayer(open, () => setOpen(false), { scrollLock: false })

  const CurrentIcon = resolveStudioIconComponent(value)

  const toggleOpen = () => {
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect()
      if (rect.bottom > 0) setPanelTop(Math.round(rect.bottom + 6))
      else setPanelTop(null)
    }
    setOpen((p) => !p)
  }

  return (
    <div className="relative shrink-0">
      {iconOnly ? (
        <button
          ref={triggerRef}
          type="button"
          data-icon-id="form_question_icon"
          aria-label="Select icon"
          aria-expanded={open}
          title="Select icon"
          onClick={toggleOpen}
          className="w-7 h-7 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] flex items-center justify-center text-[var(--color-ink)] hover:border-[var(--color-accent)] shrink-0"
        >
          <CurrentIcon size={14} className="text-[var(--color-accent)]" />
        </button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          data-icon-id="form_question_icon"
          aria-label="Select icon"
          aria-expanded={open}
          onClick={toggleOpen}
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
        <>
          <div
            className="fixed inset-0 z-[65]"
            onClick={() => setOpen(false)}
            aria-hidden="true"
          />
          <div
            role="listbox"
            aria-label="Select icon"
            style={iconOnly && panelTop !== null ? { top: `${panelTop}px` } : undefined}
            className={`z-[66] rounded-2xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-2.5 shadow-xl grid grid-cols-6 gap-1.5 max-h-52 overflow-y-auto ${
              iconOnly ? 'fixed right-4 w-64' : 'absolute left-0 mt-1 w-64'
            }`}
          >
            {QUESTION_ICON_OPTIONS.map((opt) => {
              const Comp = opt.Component
              const active = opt.id === value
              return (
                <button
                  key={opt.id}
                  type="button"
                  role="option"
                  data-icon-id="form_question_icon"
                  aria-label={opt.label}
                  aria-selected={active}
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
                  <Comp size={16} />
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
