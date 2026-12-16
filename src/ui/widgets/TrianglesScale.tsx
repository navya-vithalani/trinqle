import React, { useRef } from 'react'
import {
  TRIANGLE_STEPS,
  scoreToTriangleLevel,
  triangleLevelToScore,
} from '../../core/triangles'
import { triggerHapticIfEnabled } from '../../core/settings'

interface TrianglesScaleProps {
  label?: string
  value: number | undefined
  onChange: (val: number | undefined) => void
  disabled?: boolean
  compact?: boolean
}

function StepSymbol({ level, color }: { level: number; color: string }) {
  // SVG 32x32 viewBox; solid triangles ~16/32 units wide to match chevron visual weight
  if (level === 1) {
    return (
      <svg viewBox="0 0 32 32" className="w-5 h-5" aria-hidden="true">
        <polygon points="8,7 24,7 16,15" fill={color} />
        <polygon points="8,17 24,17 16,25" fill={color} />
      </svg>
    )
  }
  if (level === 2) {
    return (
      <svg viewBox="0 0 32 32" className="w-5 h-5" aria-hidden="true">
        <polygon points="8,11 24,11 16,23" fill={color} />
      </svg>
    )
  }
  if (level === 3) {
    return (
      <svg viewBox="0 0 32 32" className="w-5 h-5" aria-hidden="true">
        <polyline
          points="9,12 16,20 23,12"
          fill="none"
          stroke={color}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (level === 4) {
    return (
      <svg viewBox="0 0 32 32" className="w-5 h-5" aria-hidden="true">
        <circle cx="16" cy="16" r="3.2" fill={color} />
      </svg>
    )
  }
  if (level === 5) {
    return (
      <svg viewBox="0 0 32 32" className="w-5 h-5" aria-hidden="true">
        <polyline
          points="9,20 16,12 23,20"
          fill="none"
          stroke={color}
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    )
  }
  if (level === 6) {
    return (
      <svg viewBox="0 0 32 32" className="w-5 h-5" aria-hidden="true">
        <polygon points="8,21 24,21 16,9" fill={color} />
      </svg>
    )
  }
  return (
    <svg viewBox="0 0 32 32" className="w-5 h-5" aria-hidden="true">
      <polygon points="8,15 24,15 16,7" fill={color} />
      <polygon points="8,25 24,25 16,17" fill={color} />
    </svg>
  )
}

function isStepLit(stepLevel: number, selectedLevel: number | undefined): boolean {
  if (selectedLevel === undefined) return false
  if (selectedLevel === 4) return stepLevel === 4
  if (selectedLevel < 4) return stepLevel >= selectedLevel && stepLevel <= 4
  return stepLevel >= 4 && stepLevel <= selectedLevel
}

export const TrianglesScale: React.FC<TrianglesScaleProps> = ({
  label = 'Rating',
  value,
  onChange,
  disabled = false,
  compact = false,
}) => {
  const pillRef = useRef<HTMLDivElement>(null)
  const dragMovedRef = useRef(false)
  const lastDragLevelRef = useRef<number | undefined>(undefined)
  const pointerHandledClickRef = useRef(false)

  const selectedLevel = scoreToTriangleLevel(value)
  const isDarkTheme =
    typeof document !== 'undefined' &&
    ['cutesy-dark', 'clay-dark', 'cyberpunk', 'midnight'].includes(
      document.documentElement.dataset.theme || ''
    )

  const levelFromClientX = (clientX: number): number | undefined => {
    const el = pillRef.current
    if (!el) return undefined
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0) return undefined
    const ratio = Math.max(0, Math.min(0.9999, (clientX - rect.left) / rect.width))
    return Math.floor(ratio * 7) + 1
  }

  const selectLevel = (lvl: number, allowClearOnSame = true) => {
    if (disabled) return
    if (allowClearOnSame && selectedLevel === lvl) {
      triggerHapticIfEnabled(10, 'tick')
      onChange(undefined)
      return
    }
    if (selectedLevel !== lvl) {
      triggerHapticIfEnabled(12, 'tick', 25)
      onChange(triangleLevelToScore(lvl))
    }
  }

  return (
    <div
      ref={pillRef}
      role="radiogroup"
      aria-label={label}
      className={`flex items-stretch w-full rounded-[var(--radius-pill)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] overflow-hidden touch-none select-none ${
        compact ? 'h-9' : 'h-10'
      }`}
      onPointerDown={(e) => {
        if (disabled) return
        e.currentTarget.setPointerCapture?.(e.pointerId)
        dragMovedRef.current = false
        lastDragLevelRef.current = selectedLevel
      }}
      onPointerMove={(e) => {
        if (disabled) return
        if (e.buttons === 0 && e.pointerType !== 'touch') return
        const lvl = levelFromClientX(e.clientX)
        if (!lvl) return
        if (lastDragLevelRef.current !== lvl) {
          dragMovedRef.current = true
          lastDragLevelRef.current = lvl
          selectLevel(lvl, false)
        }
      }}
      onPointerUp={(e) => {
        if (disabled) return
        if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId)
        }
        if (!dragMovedRef.current) {
          const lvl = levelFromClientX(e.clientX)
          if (lvl) {
            pointerHandledClickRef.current = true
            selectLevel(lvl, true)
            window.setTimeout(() => {
              pointerHandledClickRef.current = false
            }, 0)
          }
        }
        dragMovedRef.current = false
      }}
    >
      {TRIANGLE_STEPS.map((step, idx) => {
        const lit = isStepLit(step.level, selectedLevel)
        const isSelected = selectedLevel === step.level
        const fill = isDarkTheme ? step.fillDark : step.fill
        const ink = isDarkTheme ? step.inkDark : step.ink

        return (
          <button
            key={step.level}
            type="button"
            role="radio"
            aria-checked={isSelected}
            aria-label={`${label}: ${step.label}`}
            disabled={disabled}
            onClick={() => {
              if (pointerHandledClickRef.current) {
                pointerHandledClickRef.current = false
                return
              }
              if (!dragMovedRef.current) selectLevel(step.level, true)
            }}
            onKeyDown={(e) => {
              if (e.key === ' ' || e.key === 'Enter') {
                e.preventDefault()
                selectLevel(step.level, true)
              }
            }}
            style={{
              backgroundColor: lit ? fill : undefined,
            }}
            className={`flex-1 min-w-0 flex items-center justify-center transition-colors focus:outline-none ${
              idx > 0 ? 'border-l border-[var(--color-line)]/50' : ''
            }`}
          >
            <span
              className={
                isSelected
                  ? 'opacity-100 scale-105 transition-transform'
                  : lit
                    ? 'opacity-50'
                    : 'opacity-55 text-[var(--color-ink-soft)]'
              }
              style={lit ? { color: ink } : undefined}
            >
              <StepSymbol level={step.level} color={lit ? ink : 'currentColor'} />
            </span>
          </button>
        )
      })}
    </div>
  )
}
