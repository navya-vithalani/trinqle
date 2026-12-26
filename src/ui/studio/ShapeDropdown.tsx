import React, { useEffect, useRef, useState } from 'react'
import { DEFAULT_TRINKET_SHAPE, TRINKET_SHAPES, type TrinketShape } from '../../data/types'
import { TRINKET_SHAPE_LABELS } from '../../core/appIconShape'
import type { ColorKey } from '../../core/colors'
import { useBackLayer } from '../hooks/useBackLayer'
import { TrinketShapeTile } from '../components/TrinketShapeTile'

interface ShapeDropdownProps {
  value?: TrinketShape
  color: ColorKey
  onChange: (shape: TrinketShape) => void
  label?: string
}

/**
 * Compact Trinket Shape trigger placed beside Color & Icon in the header,
 * opening a small scrollable shape grid directly below without full-screen blur.
 */
export const ShapeDropdown: React.FC<ShapeDropdownProps> = ({
  value,
  color,
  onChange,
  label = 'Trinket shape',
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

  const activeShape = value ?? DEFAULT_TRINKET_SHAPE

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
      <button
        ref={triggerRef}
        type="button"
        data-icon-id="trinket_shape"
        aria-label={`${label}: ${TRINKET_SHAPE_LABELS[activeShape]}`}
        aria-expanded={open}
        title={`${label}: ${TRINKET_SHAPE_LABELS[activeShape]}`}
        onClick={toggleOpen}
        className="w-7 h-7 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] flex items-center justify-center hover:border-[var(--color-accent)] transition-colors"
      >
        <TrinketShapeTile shape={activeShape} color={color} size="xs" previewOnly />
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
            style={panelPos ? { top: `${panelPos.top}px`, right: `${panelPos.right}px` } : undefined}
            className="fixed z-[66] w-48 rounded-2xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-2.5 shadow-xl grid grid-cols-4 gap-2 max-h-48 overflow-y-auto"
          >
            {TRINKET_SHAPES.map((shapeKey) => {
              const selected = shapeKey === activeShape
              return (
                <button
                  key={shapeKey}
                  type="button"
                  role="option"
                  data-icon-id="trinket_shape"
                  aria-label={`Shape: ${TRINKET_SHAPE_LABELS[shapeKey]}`}
                  aria-selected={selected}
                  onClick={() => {
                    onChange(shapeKey)
                    setOpen(false)
                  }}
                  className={`p-1.5 rounded-xl border flex items-center justify-center transition-all active:scale-95 ${
                    selected
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 ring-1 ring-[var(--color-accent)]'
                      : 'border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)]/60'
                  }`}
                >
                  <TrinketShapeTile shape={shapeKey} color={color} size="xs" previewOnly />
                </button>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
