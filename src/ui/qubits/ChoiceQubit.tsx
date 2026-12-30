import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, X } from 'lucide-react'
import type { ChoiceOption, ChoiceQubitConfig } from '../../data/types'
import { getActiveChoiceOptions } from '../../core/choice'
import { triggerHapticIfEnabled } from '../../core/settings'
import { computeAnchoredPanelPos, type AnchoredPanelPos } from '../components/anchoredPanelPos'
import { useBackLayer } from '../hooks/useBackLayer'
import { QubitCardShell } from './QubitCardShell'

interface ChoiceQubitProps {
  label: string
  config?: ChoiceQubitConfig
  value: string[] | undefined
  onChange: (next: string[] | undefined) => void
  disabled?: boolean
  isCore?: boolean
  isPulsing?: boolean
  compact?: boolean
}

export const ChoiceQubit: React.FC<ChoiceQubitProps> = ({
  label,
  config,
  value,
  onChange,
  disabled = false,
  isCore = false,
  isPulsing = false,
  compact = false,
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
  const [menuPos, setMenuPos] = useState<AnchoredPanelPos | null>(null)
  const triggerRef = useRef<HTMLDivElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  const closeMenu = useCallback(() => setDropdownOpen(false), [])
  useBackLayer(dropdownOpen && !disabled, closeMenu, { scrollLock: false })

  const updateMenuPos = useCallback(() => {
    setMenuPos(
      computeAnchoredPanelPos(triggerRef.current, {
        minWidth: 180,
        estimatedHeight: 200,
      })
    )
  }, [])

  useEffect(() => {
    if (!dropdownOpen) return
    updateMenuPos()
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setDropdownOpen(false)
      }
    }
    const handleReposition = (e: Event) => {
      if (e.type === 'scroll' && menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return
      }
      updateMenuPos()
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [dropdownOpen, updateMenuPos])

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

  const selectedRetired = selectedIds
    .map((id) => allOptionsById.get(id))
    .filter((o): o is ChoiceOption => Boolean(o && o.retired))

  const headerRight =
    mode === 'multi' ? (
      <span className="text-[10px] font-semibold text-[var(--color-ink-soft)] shrink-0">
        Multi
      </span>
    ) : undefined

  if (display === 'dropdown') {
    const selectedItems = selectedIds
      .map((id) => allOptionsById.get(id))
      .filter((o): o is ChoiceOption => Boolean(o))

    const showInput = !disabled && (mode === 'multi' || selectedItems.length === 0)

    const dropdownBody =
      dropdownOpen && showInput ? (
        <div
          ref={menuRef}
          role="listbox"
          aria-multiselectable={mode === 'multi'}
          style={
            menuPos
              ? {
                  position: 'fixed',
                  top: `${menuPos.top}px`,
                  left: `${menuPos.left}px`,
                  width: `${menuPos.width}px`,
                  transform: menuPos.openUpward ? 'translateY(-100%)' : undefined,
                }
              : undefined
          }
          className="z-[90] max-h-52 overflow-y-auto rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] shadow-xl p-1 space-y-0.5"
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
                  <span className="break-words min-w-0">{opt.title}</span>
                  {checked && <Check size={13} className="shrink-0" />}
                </button>
              )
            })
          )}
        </div>
      ) : null

    return (
      <QubitCardShell
        label={label}
        isCore={isCore}
        isPulsing={isPulsing}
        compact={compact}
        headerRight={headerRight}
      >
        {selectedItems.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {selectedItems.map((opt) => (
              <span
                key={opt.id}
                className="inline-flex items-center gap-1 py-1 px-2.5 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-semibold shadow-xs max-w-full"
              >
                <span className="break-words">
                  {opt.retired ? `${opt.title} (retired)` : opt.title}
                </span>
                {!disabled && (
                  <button
                    type="button"
                    data-icon-id="entry_unlink"
                    aria-label={`Remove ${opt.title}`}
                    onClick={() => handleToggle(opt.id)}
                    className="hover:opacity-80 shrink-0"
                  >
                    <X size={11} />
                  </button>
                )}
              </span>
            ))}
          </div>
        )}

        {showInput && (
          <div className="relative min-w-0">
            <div
              ref={triggerRef}
              onClick={() => {
                updateMenuPos()
                setDropdownOpen(true)
              }}
              className="flex items-center rounded-[var(--radius-pill)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 gap-1.5 focus-within:border-[var(--color-accent)] cursor-pointer min-w-0"
            >
              <input
                type="text"
                aria-label={label}
                value={query}
                onFocus={() => {
                  updateMenuPos()
                  setDropdownOpen(true)
                }}
                onChange={(e) => {
                  setQuery(e.target.value)
                  updateMenuPos()
                  setDropdownOpen(true)
                }}
                placeholder={selectedItems.length === 0 ? 'Search options...' : 'Add more...'}
                className="flex-1 min-w-0 bg-transparent text-xs text-[var(--color-ink)] outline-none placeholder:text-[var(--color-ink-soft)]"
              />
              <button
                type="button"
                data-icon-id="choice_dropdown_toggle"
                aria-label={`Toggle ${label} options`}
                onMouseDown={(e) => e.preventDefault()}
                onClick={(e) => {
                  e.stopPropagation()
                  if (!dropdownOpen) updateMenuPos()
                  setDropdownOpen((o) => !o)
                }}
                className="text-[var(--color-ink-soft)] shrink-0"
              >
                <ChevronDown
                  size={14}
                  className={dropdownOpen ? 'rotate-180 transition-transform' : 'transition-transform'}
                />
              </button>
            </div>
          </div>
        )}

        {dropdownBody && typeof document !== 'undefined'
          ? createPortal(dropdownBody, document.body)
          : dropdownBody}
      </QubitCardShell>
    )
  }

  return (
    <QubitCardShell
      label={label}
      isCore={isCore}
      isPulsing={isPulsing}
      compact={compact}
      headerRight={headerRight}
    >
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
    </QubitCardShell>
  )
}
