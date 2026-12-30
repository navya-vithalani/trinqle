import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown } from 'lucide-react'
import { useBackLayer } from '../hooks/useBackLayer'
import { computeAnchoredPanelPos, type AnchoredPanelPos } from './anchoredPanelPos'

export interface InlineDropdownOption {
  value: string
  label: string
  sublabel?: string
  disabled?: boolean
}

interface InlineDropdownProps {
  value: string
  options: readonly InlineDropdownOption[]
  onChange: (value: string) => void
  ariaLabel?: string
  placeholder?: string
  disabled?: boolean
  className?: string
  menuClassName?: string
  align?: 'left' | 'right'
  minMenuWidth?: number
  dataIconId?: string
  id?: string
}

/**
 * Portaled, viewport-aware inline dropdown matching Studio's Color/Shape popovers.
 * Replaces native `<select>` popups consistently across mobile and desktop.
 */
export const InlineDropdown: React.FC<InlineDropdownProps> = ({
  value,
  options,
  onChange,
  ariaLabel,
  placeholder = 'Select...',
  disabled = false,
  className = '',
  menuClassName = '',
  align = 'left',
  minMenuWidth = 148,
  dataIconId,
  id,
}) => {
  const [open, setOpen] = useState(false)
  const [panelPos, setPanelPos] = useState<AnchoredPanelPos | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

  const closeMenu = useCallback(() => setOpen(false), [])
  useBackLayer(open && !disabled, closeMenu, { scrollLock: false })

  const updatePos = useCallback(() => {
    const pos = computeAnchoredPanelPos(triggerRef.current, {
      minWidth: minMenuWidth,
      align,
      estimatedHeight: Math.min(260, options.length * 36 + 16),
    })
    setPanelPos(pos)
  }, [minMenuWidth, align, options.length])

  useEffect(() => {
    if (!open) return
    updatePos()

    const handleOutside = (e: MouseEvent | TouchEvent) => {
      const target = e.target as Node
      if (!triggerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setOpen(false)
      }
    }
    const handleScrollOrResize = (e: Event) => {
      if (e.type === 'scroll' && menuRef.current && e.target instanceof Node && menuRef.current.contains(e.target)) {
        return
      }
      updatePos()
    }
    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('resize', handleScrollOrResize)
    window.addEventListener('scroll', handleScrollOrResize, true)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('resize', handleScrollOrResize)
      window.removeEventListener('scroll', handleScrollOrResize, true)
    }
  }, [open, updatePos])

  const selectedOption = options.find((opt) => opt.value === value)
  const displayLabel = selectedOption ? selectedOption.label : placeholder

  const handleToggle = () => {
    if (disabled) return
    if (!open) {
      updatePos()
    }
    setOpen((prev) => !prev)
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (disabled) return
    if (e.key === 'Escape' && open) {
      e.preventDefault()
      setOpen(false)
      return
    }
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault()
      const enabled = options.filter((o) => !o.disabled)
      if (enabled.length === 0) return
      const curIdx = enabled.findIndex((o) => o.value === value)
      const nextIdx =
        e.key === 'ArrowDown'
          ? (curIdx + 1) % enabled.length
          : (curIdx - 1 + enabled.length) % enabled.length
      onChange(enabled[nextIdx].value)
      if (!open) setOpen(true)
    }
  }

  const menu = open ? (
    <div
      ref={menuRef}
      role="listbox"
      aria-label={ariaLabel}
      style={
        panelPos
          ? {
              position: 'fixed',
              top: `${panelPos.top}px`,
              left: `${panelPos.left}px`,
              width: `${panelPos.width}px`,
              transform: panelPos.openUpward ? 'translateY(-100%)' : undefined,
            }
          : undefined
      }
      className={`z-[95] rounded-2xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] shadow-xl p-1 max-h-60 overflow-y-auto space-y-0.5 ${menuClassName}`}
    >
      {options.length === 0 ? (
        <div className="px-2.5 py-2 text-[11px] text-[var(--color-ink-soft)] italic text-center">
          No options
        </div>
      ) : (
        options.map((opt) => {
          const isSelected = opt.value === value
          return (
            <button
              key={opt.value}
              type="button"
              role="option"
              aria-selected={isSelected}
              disabled={opt.disabled}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => {
                if (opt.disabled) return
                onChange(opt.value)
                setOpen(false)
              }}
              className={`w-full text-left px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                opt.disabled
                  ? 'opacity-40 cursor-not-allowed'
                  : isSelected
                    ? 'bg-[var(--color-accent)]/14 text-[var(--color-accent)]'
                    : 'text-[var(--color-ink)] hover:bg-[var(--color-bg)]'
              }`}
            >
              <span className="min-w-0 flex-1">
                <span className="block break-words whitespace-normal leading-snug">{opt.label}</span>
                {opt.sublabel && (
                  <span className="block text-[10px] font-medium text-[var(--color-ink-soft)] leading-tight">
                    {opt.sublabel}
                  </span>
                )}
              </span>
              {isSelected && <Check size={13} className="shrink-0" />}
            </button>
          )
        })
      )}
    </div>
  ) : null

  return (
    <>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        role="combobox"
        aria-expanded={open}
        aria-haspopup="listbox"
        aria-label={ariaLabel}
        data-icon-id={dataIconId}
        disabled={disabled}
        onClick={handleToggle}
        onKeyDown={handleKeyDown}
        className={`inline-flex items-center justify-between gap-1.5 text-left transition-colors focus:outline-none focus:border-[var(--color-accent)] disabled:opacity-50 ${
          className ||
          'rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)]'
        }`}
      >
        <span
          className={`min-w-0 truncate ${
            selectedOption ? '' : 'text-[var(--color-ink-soft)]'
          }`}
        >
          {displayLabel}
        </span>
        <ChevronDown
          size={13}
          className={`shrink-0 text-[var(--color-ink-soft)] transition-transform ${
            open ? 'rotate-180' : ''
          }`}
        />
      </button>
      {menu && typeof document !== 'undefined' ? createPortal(menu, document.body) : menu}
    </>
  )
}
