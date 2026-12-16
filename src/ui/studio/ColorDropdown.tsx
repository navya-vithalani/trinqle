import React, { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { COLOR_SWATCHES, getColorSwatch, type ColorKey } from '../../core/colors'
import { useBackLayer } from '../hooks/useBackLayer'

interface ColorDropdownProps {
  value: ColorKey
  onChange: (color: ColorKey) => void
  label?: string
  compact?: boolean
}

/**
 * Compact V2-style color dropdown displaying the active swatch dot + label,
 * opening a clean grid of the 12 app color swatches on click.
 */
export const ColorDropdown: React.FC<ColorDropdownProps> = ({
  value,
  onChange,
  label = 'Color',
  compact = false,
}) => {
  const [open, setOpen] = useState(false)
  useBackLayer(open, () => setOpen(false), { scrollLock: true })

  const activeSwatch = getColorSwatch(value) ?? COLOR_SWATCHES[0]

  return (
    <div className="relative">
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
          <span className="truncate">{activeSwatch.label}</span>
        </span>
        <ChevronDown size={13} className="text-[var(--color-ink-soft)] shrink-0" />
      </button>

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
            className="absolute left-0 right-0 mt-1 z-[66] rounded-2xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-2 shadow-xl grid grid-cols-3 gap-1"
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
                  className={`inline-flex items-center gap-1.5 px-2 py-1.5 rounded-xl border text-[11px] font-semibold truncate ${
                    selected
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)]'
                      : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full shrink-0 border border-[var(--color-line)]"
                    style={{ backgroundColor: sw.hex }}
                  />
                  <span className="truncate">{sw.label}</span>
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
