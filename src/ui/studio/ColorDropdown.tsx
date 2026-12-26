import React, { useEffect, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { COLOR_SWATCHES, getColorSwatch, type ColorKey } from '../../core/colors'
import { useBackLayer } from '../hooks/useBackLayer'

interface ColorDropdownProps {
  value: ColorKey
  onChange: (color: ColorKey) => void
  label?: string
  compact?: boolean
  iconOnly?: boolean
}

/**
 * Compact visual-only Color swatch picker opening a small dropdown panel
 * directly below the trigger without displaying color names or blocking the screen.
 */
export const ColorDropdown: React.FC<ColorDropdownProps> = ({
  value,
  onChange,
  label = 'Color',
  compact = false,
  iconOnly = false,
}) => {
  const [open, setOpen] = useState(false)
  const [panelPos, setPanelPos] = useState<{ top: number; right: number } | null>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useBackLayer(open, () => setOpen(false), { scrollLock: false })

  useEffect(() => {
    if (!open) return
    const close = () => setOpen(false)
    window.addEventListener('scroll', close, true)
    return () => window.removeEventListener('scroll', close, true)
  }, [open])

  const activeSwatch = getColorSwatch(value) ?? COLOR_SWATCHES[0]

  const toggleOpen = () => {
    if (!open && triggerRef.current) {
      const rect = triggerRef.current.getBoundingClientRect()
      const panelHeight = 196
      const fitsBelow = rect.bottom + 6 + panelHeight <= window.innerHeight - 12
      const top = fitsBelow
        ? Math.round(rect.bottom + 6)
        : Math.max(12, Math.round(rect.top - panelHeight - 6))
      const right = Math.max(12, Math.round(window.innerWidth - rect.right))
      setPanelPos({ top, right })
    }
    setOpen((p) => !p)
  }

  return (
    <div className="relative shrink-0">
      {iconOnly ? (
        <button
          ref={triggerRef}
          type="button"
          data-icon-id="studio_color_picker"
          aria-label={`${label}: ${activeSwatch.label}`}
          aria-expanded={open}
          title={`${label}: ${activeSwatch.label}`}
          onClick={toggleOpen}
          className="w-7 h-7 rounded-full border-2 border-[var(--color-line)] flex items-center justify-center hover:border-[var(--color-accent)] transition-colors"
          style={{ backgroundColor: activeSwatch.hex }}
        >
          <span className="sr-only">{activeSwatch.label}</span>
        </button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          data-icon-id="studio_color_picker"
          aria-label={`${label}: ${activeSwatch.label}`}
          aria-expanded={open}
          onClick={toggleOpen}
          className={`inline-flex items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-accent)] ${
            compact ? 'px-2.5 py-1.5 w-full' : 'px-3 py-2 w-full'
          }`}
        >
          <span
            className="w-4 h-4 rounded-full border border-[var(--color-line)] shrink-0"
            style={{ backgroundColor: activeSwatch.hex }}
          />
          <ChevronDown size={13} className="text-[var(--color-ink-soft)] shrink-0" />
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
            aria-label={label}
            style={iconOnly && panelPos ? { top: `${panelPos.top}px`, right: `${panelPos.right}px` } : undefined}
            className={`z-[66] rounded-2xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-2.5 shadow-xl grid grid-cols-4 gap-2 max-h-48 overflow-y-auto ${
              iconOnly ? 'fixed w-44' : 'absolute left-0 mt-1 w-44'
            }`}
          >
            {COLOR_SWATCHES.map((sw) => {
              const selected = sw.key === value
              return (
                <button
                  key={sw.key}
                  type="button"
                  role="option"
                  aria-label={sw.label}
                  aria-selected={selected}
                  onClick={() => {
                    onChange(sw.key)
                    setOpen(false)
                  }}
                  className={`w-8 h-8 rounded-full border-2 mx-auto transition-transform active:scale-95 ${
                    selected
                      ? 'border-[var(--color-ink)] ring-2 ring-[var(--color-accent)] scale-105'
                      : 'border-[var(--color-line)] hover:scale-105'
                  }`}
                  style={{ backgroundColor: sw.hex }}
                />
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
