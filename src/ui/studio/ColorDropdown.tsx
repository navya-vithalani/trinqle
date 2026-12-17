import React, { useState } from 'react'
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
 * Compact V2-style color dropdown displaying the active swatch dot (+ optional label),
 * opening a clean grid of the 12 app color swatches on click.
 */
export const ColorDropdown: React.FC<ColorDropdownProps> = ({
  value,
  onChange,
  label = 'Color',
  compact = false,
  iconOnly = false,
}) => {
  const [open, setOpen] = useState(false)
  useBackLayer(open, () => setOpen(false), { scrollLock: true })

  const activeSwatch = getColorSwatch(value) ?? COLOR_SWATCHES[0]

  return (
    <div className="relative shrink-0">
      {iconOnly ? (
        <button
          type="button"
          aria-label={`${label}: ${activeSwatch.label}`}
          aria-expanded={open}
          title={`${label}: ${activeSwatch.label}`}
          onClick={() => setOpen((p) => !p)}
          className="w-7 h-7 rounded-full border-2 border-[var(--color-line)] flex items-center justify-center hover:border-[var(--color-accent)] transition-colors"
          style={{ backgroundColor: activeSwatch.hex }}
        />
      ) : (
        <button
          type="button"
          aria-label={label}
          aria-expanded={open}
          onClick={() => setOpen((p) => !p)}
          className={`inline-flex items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-accent)] ${
            compact ? 'px-2.5 py-1.5 w-full' : 'px-3 py-2 w-full'
          }`}
        >
          <span className="inline-flex items-center gap-2 min-w-0">
            <span
              className="w-3.5 h-3.5 rounded-full border border-[var(--color-line)] shrink-0"
              style={{ backgroundColor: activeSwatch.hex }}
            />
            <span className="break-words">{activeSwatch.label}</span>
          </span>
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
            className={`mt-1 z-[66] rounded-2xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-2 shadow-xl grid grid-cols-3 gap-1 ${
              iconOnly ? 'fixed right-4 w-64' : 'absolute left-0 right-0'
            }`}
          >
            {COLOR_SWATCHES.map((sw) => {
              const selected = sw.key === value
              return (
                <button
                  key={sw.key}
                  type="button"
                  role="option"
                  aria-selected={selected}
                  onClick={() => {
                    onChange(sw.key)
                    setOpen(false)
                  }}
                  className={`inline-flex items-center gap-1.5 px-2 py-1.5 rounded-xl border text-[11px] font-semibold text-left ${
                    selected
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)]'
                      : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full shrink-0 border border-[var(--color-line)]"
                    style={{ backgroundColor: sw.hex }}
                  />
                  <span className="break-words">{sw.label}</span>
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
