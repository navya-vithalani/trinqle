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
import type { ScaleConfig } from '../../data/types'
import { RATING_FACE_STICKERS } from '../../core/stickers'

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
  label: string
  value: number | undefined
  config?: ScaleConfig
  onChange: (val: number) => void
  disabled?: boolean
  isCore?: boolean
  isPulsing?: boolean
}

export const ScaleWidget: React.FC<ScaleWidgetProps> = ({
  label,
  value,
  config,
  onChange,
  disabled,
  isCore,
  isPulsing,
}) => {
  const display = config?.display ?? 'slider'
  const divisions = display === 'faces' ? 5 : Math.max(2, Math.min(10, config?.divisions ?? 10))
  const iconName = config?.icon || 'Sparkles'
  const IconComponent = SCALE_ICONS[iconName] || Sparkles

  const currentVal = value ?? 0
  const pct = Math.max(0, Math.min(100, (currentVal / 10) * 100))
  const dynamicIconSize = Math.round(14 + (pct / 100) * 12)

  const labelClass = `${isCore ? 'core-label-glow' : 'font-semibold text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  if (display === 'faces') {
    const selectedIndex =
      value !== undefined ? Math.round((value / 10) * 4) : -1

    return (
      <div className="p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-2 h-full flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <span className={`text-xs leading-tight ${labelClass}`}>{label}</span>
          <span className="text-[11px] font-bold text-[var(--color-accent)] shrink-0">
            {value !== undefined ? `${value.toFixed(1)}/10` : '—'}
          </span>
        </div>

        <div className="grid grid-cols-5 gap-1 items-center pt-0.5">
          {RATING_FACE_STICKERS.map((face, idx) => {
            const levelNum = idx + 1
            const storedScore = idx * 2.5
            const isSelected = selectedIndex === idx
            const hasSelection = selectedIndex >= 0
            return (
              <button
                key={face.id}
                type="button"
                disabled={disabled}
                onClick={() => onChange(storedScore)}
                aria-label={`Rate ${levelNum} of 5 (${face.label})`}
                className={`flex flex-col items-center justify-center p-1 rounded-[var(--radius-s)] transition-all focus:outline-none ${
                  isSelected
                    ? 'scale-115 opacity-100 bg-[var(--color-surface)] ring-2 ring-[var(--color-accent)] shadow-xs'
                    : hasSelection
                      ? 'opacity-45 hover:opacity-80 scale-95'
                      : 'opacity-85 hover:opacity-100'
                }`}
              >
                <img
                  src={face.url}
                  alt={face.label}
                  className="w-7 h-7 object-contain"
                />
              </button>
            )
          })}
        </div>
      </div>
    )
  }

  if (display === 'blocks') {
    return (
      <div className="p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-2 h-full flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <span className={`text-xs leading-tight ${labelClass}`}>{label}</span>
          <span className="text-[11px] font-bold text-[var(--color-accent)] shrink-0">
            {value !== undefined ? `${value.toFixed(1)}/10` : '—'}
          </span>
        </div>

        <div className="flex items-center gap-1 pt-0.5">
          {Array.from({ length: divisions }).map((_, idx) => {
            const levelNum = idx + 1
            const storedScore = Number((((levelNum - 1) / (divisions - 1)) * 10).toFixed(2))
            const isFilled = value !== undefined && value >= storedScore - 0.01
            return (
              <button
                key={idx}
                type="button"
                disabled={disabled}
                onClick={() => onChange(storedScore)}
                aria-label={`Rate ${levelNum} of ${divisions}`}
                className={`flex-1 h-6 rounded-[var(--radius-s)] border transition-all active:scale-95 ${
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
      <div className="p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-1.5 h-full flex flex-col justify-between">
        <div className="flex items-center justify-between gap-2">
          <span className={`text-xs leading-tight ${labelClass}`}>{label}</span>
          <span className="text-[11px] font-bold text-[var(--color-accent)] shrink-0">
            {value !== undefined ? `${value.toFixed(1)}/10` : '—'}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-0.5 pt-0.5">
          {Array.from({ length: divisions }).map((_, idx) => {
            const levelNum = idx + 1
            const storedScore = Number((((levelNum - 1) / (divisions - 1)) * 10).toFixed(2))
            const isFilled = value !== undefined && value >= storedScore - 0.01
            return (
              <button
                key={idx}
                type="button"
                disabled={disabled}
                onClick={() => onChange(storedScore)}
                className="p-0.5 transition-transform active:scale-125 focus:outline-none"
                aria-label={`Rate ${levelNum} of ${divisions}`}
              >
                <Star
                  size={divisions > 6 ? 18 : 22}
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
    <div className="p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-2 h-full flex flex-col justify-between">
      <div className="flex items-center justify-between gap-1.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className={`text-xs leading-tight truncate ${labelClass}`}>{label}</span>
          <IconComponent
            size={dynamicIconSize}
            className="text-[var(--color-accent)] transition-all duration-150 shrink-0"
          />
        </div>
        <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-accent)] shrink-0">
          {value !== undefined ? value.toFixed(1) : '—'}
        </span>
      </div>

      <div className="flex items-center space-x-2">
        <span className="text-[10px] font-bold text-[var(--color-ink-soft)]">0</span>
        <input
          type="range"
          min={0}
          max={10}
          step={sliderStep}
          value={currentVal}
          disabled={disabled}
          onChange={(e) => onChange(parseFloat(e.target.value))}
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
