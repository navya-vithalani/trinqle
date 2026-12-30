import React, { useMemo, useRef, useState } from 'react'
import { Check, ChevronDown, X } from 'lucide-react'
import type { ChoiceOption, ChoiceQubitConfig } from '../../data/types'
import { getActiveChoiceOptions } from '../../core/choice'
import { triggerHapticIfEnabled } from '../../core/settings'

interface ChoiceWidgetProps {
  label: string
  config?: ChoiceQubitConfig
  value: string[] | undefined
  onChange: (next: string[] | undefined) => void
  disabled?: boolean
  isCore?: boolean
  isPulsing?: boolean
}

export const ChoiceWidget: React.FC<ChoiceWidgetProps> = ({
  label,
  config,
  value,
  onChange,
  disabled = false,
  isCore = false,
  isPulsing = false,
}) => {
  const mode = config?.mode === 'multi' ? 'multi' : 'single'
  const display = config?.display === 'dropdown' ? 'dropdown' : 'buttons'
  const activeOptions = useMemo(() => getActiveChoiceOptions(config), [config])
  const allOptionsById = useMemo(() => {
    const map = new Map<string, ChoiceOption>()
    for (const opt of config?.options ?? []) {
      map.set(opt.id, opt)
    }
    return map
  }, [config])

  const selectedIds = useMemo(() => (Array.isArray(value) ? value : []), [value])
  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds])

  const [query, setQuery] = useState('')
  const [dropdownOpen, setDropdownOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement | null>(null)

  const filteredOptions = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return activeOptions
    return activeOptions.filter((opt) => opt.title.toLowerCase().includes(needle))
  }, [activeOptions, query])

  const emitSelection = (nextIds: string[]) => {
    triggerHapticIfEnabled(10, 'tick')
    onChange(nextIds.length > 0 ? nextIds : undefined)
  }

  const handleToggle = (optionId: string) => {
    if (disabled) return
    if (mode === 'single') {
      emitSelection(selectedSet.has(optionId) ? [] : [optionId])
      setDropdownOpen(false)
      setQuery('')
    } else {
      const next = selectedSet.has(optionId)
        ? selectedIds.filter((id) => id !== optionId)
        : [...selectedIds, optionId]
      emitSelection(next)
    }
  }

  const labelClass = `${isCore ? 'core-label-glow' : 'font-semibold text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  const selectedRetired = selectedIds
    .map((id) => allOptionsById.get(id))
    .filter((o): o is ChoiceOption => Boolean(o && o.retired))

  if (display === 'dropdown') {
    const selectedItems = selectedIds
      .map((id) => allOptionsById.get(id))
      .filter((o): o is ChoiceOption => Boolean(o))

    return (
      <div
        ref={containerRef}
        className="p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-1.5 h-full flex flex-col justify-between relative"
      >
        <div className="flex items-center justify-between gap-2">
          <span className={`text-xs leading-tight break-words ${labelClass}`}>{label}</span>
          {mode === 'multi' && (
            <span className="text-[10px] font-semibold text-[var(--color-ink-soft)] shrink-0">
              Multi
            </span>
          )}
        </div>

        {selectedItems.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {selectedItems.map((opt) => (
              <span
                key={opt.id}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-semibold"
              >
                <span className="break-words">{opt.retired ? `${opt.title} (retired)` : opt.title}</span>
                {!disabled && (
                  <button
                    type="button"
                    data-icon-id="entry_unlink"
                    aria-label={`Remove ${opt.title}`}
                    onClick={() => handleToggle(opt.id)}
                    className="opacity-85 hover:opacity-100"
                  >
                    <X size={10} />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}

        {!disabled && (
          <div className="relative">
            <div className="flex items-center rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 gap-1.5">
              <input
                type="text"
                aria-label={label}
                value={query}
                onFocus={() => setDropdownOpen(true)}
                onBlur={() => {
                  // Delay so clicks on menu options register before closing
                  window.setTimeout(() => setDropdownOpen(false), 160)
                }}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setDropdownOpen(true)
                }}
                placeholder={
                  mode === 'single' && selectedItems.length === 1
                    ? selectedItems[0].title
                    : 'Search options...'
                }
                className="flex-1 min-w-0 bg-transparent text-xs text-[var(--color-ink)] outline-none placeholder:text-[var(--color-ink-soft)]"
              />
              <button
                type="button"
                data-icon-id="studio_color_picker"
                aria-label={`Toggle ${label} options`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => setDropdownOpen((o) => !o)}
                className="text-[var(--color-ink-soft)] shrink-0"
              >
                <ChevronDown size={14} className={dropdownOpen ? 'rotate-180 transition-transform' : 'transition-transform'} />
              </button>
            </div>

            {dropdownOpen && (
              <div
                role="listbox"
                aria-multiselectable={mode === 'multi'}
                className="absolute z-30 mt-1 inset-x-0 max-h-48 overflow-y-auto rounded-xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] shadow-lg p-1 space-y-0.5"
              >
                {filteredOptions.length === 0 ? (
                  <p className="px-2.5 py-2 text-[11px] text-[var(--color-ink-soft)]">
                    No matching options
                  </p>
                ) : (
                  filteredOptions.map((opt) => {
                    const checked = selectedSet.has(opt.id)
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        role="option"
                        aria-selected={checked}
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => handleToggle(opt.id)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-semibold flex items-center justify-between gap-2 ${
                          checked
                            ? 'bg-[var(--color-accent)]/12 text-[var(--color-accent)]'
                            : 'text-[var(--color-ink)] hover:bg-[var(--color-bg)]'
                        }`}
                      >
                        <span className="break-words">{opt.title}</span>
                        {checked && <Check size={13} className="shrink-0" />}
                      </button>
                    )
                  })
                )}
              </div>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-2 h-full flex flex-col justify-between">
      <div className="flex items-center justify-between gap-2">
        <span className={`text-xs leading-tight break-words ${labelClass}`}>{label}</span>
        {mode === 'multi' && (
          <span className="text-[10px] font-semibold text-[var(--color-ink-soft)] shrink-0">
            Multi
          </span>
        )}
      </div>

      <div
        role={mode === 'single' ? 'radiogroup' : 'group'}
        aria-label={label}
        className="flex flex-wrap gap-1.5"
      >
        {activeOptions.map((opt) => {
          const active = selectedSet.has(opt.id)
          return (
            <button
              key={opt.id}
              type="button"
              role={mode === 'single' ? 'radio' : 'checkbox'}
              aria-checked={active}
              disabled={disabled}
              onClick={() => handleToggle(opt.id)}
              className={`px-3 py-1.5 rounded-[var(--radius-pill)] border text-xs font-semibold transition-all break-words max-w-full ${
                active
                  ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)] shadow-xs'
                  : 'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-ink)] hover:border-[var(--color-accent)]'
              } disabled:opacity-60`}
            >
              {opt.title}
            </button>
          )
        })}
        {selectedRetired.map((opt) => (
          <button
            key={opt.id}
            type="button"
            disabled={disabled}
            onClick={() => handleToggle(opt.id)}
            className="px-3 py-1.5 rounded-[var(--radius-pill)] border border-dashed border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-xs font-semibold text-[var(--color-accent)] break-words max-w-full"
          >
            {opt.title} (retired)
          </button>
        ))}
      </div>
    </div>
  )
}
