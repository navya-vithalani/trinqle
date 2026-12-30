import React from 'react'
import {
  Star,
  Flame,
  Zap,
  Heart,
  Smile,
  Battery,
  Activity,
  Sparkles,
  Sun,
  Award,
} from 'lucide-react'
import { getFixedScaleDivisions, type ScaleQubitConfig } from '../../data/types'
import { normalizeScaleDisplay } from '../../core/triangles'
import { triggerHapticIfEnabled } from '../../core/settings'
import { TrianglesScale } from './TrianglesScale'

const SCALE_ICONS: Record<
  string,
  React.ComponentType<{ size?: number; className?: string }>
> = {
  Star,
  Flame,
  Zap,
  Heart,
  Smile,
  Battery,
  Activity,
  Sparkles,
  Sun,
  Award,
}

interface ScaleWidgetProps {
  label?: string
  value: number | undefined
  config?: ScaleQubitConfig
  onChange: (val: number | undefined) => void
  disabled?: boolean
  isCore?: boolean
  isPulsing?: boolean
  compact?: boolean
}

export const ScaleWidget: React.FC<ScaleWidgetProps> = ({
  label = 'Scale',
  value,
  config,
  onChange,
  disabled,
  isCore,
  isPulsing,
  compact = false,
}) => {
  const display = normalizeScaleDisplay(config?.display)
  const divisions = getFixedScaleDivisions(display)
  const iconName = (config as { icon?: string } | undefined)?.icon || 'Sparkles'
  const IconComponent = SCALE_ICONS[iconName] || Sparkles

  const currentVal = value ?? 0
  const pct = Math.max(0, Math.min(100, (currentVal / 10) * 100))
  const dynamicIconSize = Math.round(14 + (pct / 100) * 12)

  const emitValue = (nextVal: number | undefined, minIntervalMs = 0) => {
    if (value !== nextVal) {
      triggerHapticIfEnabled(12, 'tick', minIntervalMs)
    }
    onChange(nextVal)
  }

  const labelClass = `${isCore ? 'core-label-glow' : 'font-semibold text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  if (display === 'triangles') {
    if (compact) {
      return (
        <div className="w-fit max-w-[260px] space-y-1">
          <div className="flex items-center justify-between gap-2">
            <span className={`text-xs leading-tight ${labelClass}`}>{label}</span>
          </div>
          <TrianglesScale
            label={label}
            value={value}
            disabled={disabled}
            compact={true}
            onChange={(v) => onChange(v)}
          />
        </div>
      )
    }
    return (
      <div className="p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-2 h-full flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <span className={`text-xs leading-tight ${labelClass}`}>{label}</span>
        </div>
        <div className="w-full max-w-[260px]">
          <TrianglesScale
            label={label}
            value={value}
            disabled={disabled}
            onChange={(v) => onChange(v)}
          />
        </div>
      </div>
    )
  }

  if (display === 'blocks') {
    return (
      <div
        className={`${compact ? 'w-fit px-2 py-1' : 'p-2.5 h-full'} rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-1.5 flex flex-col justify-between`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className={`text-xs leading-tight ${labelClass}`}>{label}</span>
        </div>

        <div className="inline-flex items-center gap-1 pt-0.5 w-fit">
          {Array.from({ length: divisions }).map((_, idx) => {
            const levelNum = idx + 1
            const storedScore = Number((((levelNum - 1) / (divisions - 1)) * 10).toFixed(2))
            const isFilled = value !== undefined && value >= storedScore - 0.01
            return (
              <button
                key={idx}
                type="button"
                disabled={disabled}
                onClick={() => emitValue(value !== undefined && Math.abs(value - storedScore) < 0.02 ? undefined : storedScore)}
                aria-label={`Rate ${levelNum} of ${divisions}`}
                className={`${compact ? 'w-4 h-4' : 'w-5 h-6'} rounded-[var(--radius-s)] border transition-all active:scale-95 shrink-0 ${
                  isFilled
                    ? 'bg-[var(--color-accent)] border-[var(--color-accent)] shadow-xs'
                    : 'bg-[var(--color-surface)] border-[var(--color-line)]'
                }`}
              />
            )
          })}
        </div>
      </div>
    )
  }

  if (display === 'stars') {
    return (
      <div
        className={`${compact ? 'w-fit px-2 py-1' : 'p-2.5 h-full'} rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-1.5 flex flex-col justify-between`}
      >
        <div className="flex items-center justify-between gap-2">
          <span className={`text-xs leading-tight ${labelClass}`}>{label}</span>
        </div>

        <div className="inline-flex items-center gap-1 pt-0.5 w-fit">
          {Array.from({ length: divisions }).map((_, idx) => {
            const levelNum = idx + 1
            const storedScore = Number((((levelNum - 1) / (divisions - 1)) * 10).toFixed(2))
            const isFilled = value !== undefined && value >= storedScore - 0.01
            return (
              <button
                key={idx}
                type="button"
                disabled={disabled}
                onClick={() => emitValue(value !== undefined && Math.abs(value - storedScore) < 0.02 ? undefined : storedScore)}
                className="p-0.5 transition-transform active:scale-125 focus:outline-none"
                aria-label={`Rate ${levelNum} of ${divisions}`}
              >
                <Star
                  size={compact ? 17 : 22}
                  className={
                    isFilled
                      ? 'fill-[var(--color-star)] text-[var(--color-star)] drop-shadow-xs'
                      : 'text-[var(--color-line)]'
                  }
                />
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  const sliderStep = divisions <= 5 ? 2.5 : 0.5

  return (
      <div
        className={`${compact ? 'px-2.5 py-1.5' : 'p-2.5 h-full'} rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-1.5 flex flex-col justify-between`}
      >
        <div className="flex items-center justify-between gap-1.5">
          <div className="flex items-start gap-1.5 min-w-0">
            <span className={`text-xs leading-tight break-words ${labelClass}`}>{label}</span>
            {!compact && (
              <IconComponent
                size={dynamicIconSize}
                className="text-[var(--color-accent)] transition-all duration-150 shrink-0"
              />
            )}
          </div>
          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-accent)] shrink-0">
            {value !== undefined ? value.toFixed(1) : '—'}
          </span>
        </div>

      <div className="flex items-center space-x-2">
        <span className="text-[10px] font-bold text-[var(--color-ink-soft)]">0</span>
        <input
          type="range"
          aria-label={label}
          min={0}
          max={10}
          step={sliderStep}
          value={currentVal}
          disabled={disabled}
          onChange={(e) => emitValue(parseFloat(e.target.value), 25)}
          style={{
            background: `linear-gradient(to right, var(--color-accent2) 0%, var(--color-accent) ${pct}%, var(--color-line) ${pct}%, var(--color-line) 100%)`,
          }}
          className="w-full h-2.5 rounded-full appearance-none cursor-pointer accent-[var(--color-accent)] border border-[var(--color-line)]"
        />
        <span className="text-[10px] font-bold text-[var(--color-ink-soft)]">10</span>
      </div>
    </div>
  )
}
