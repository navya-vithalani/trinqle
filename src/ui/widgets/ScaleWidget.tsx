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
  required?: boolean
}

// STOPGAP: blocks & faces displays will be refined in Feature 1
export const ScaleWidget: React.FC<ScaleWidgetProps> = ({
  label,
  value,
  config,
  onChange,
  disabled,
}) => {
  const divisions = Math.max(2, Math.min(10, config?.divisions ?? 10))
  const display = config?.display ?? 'slider'
  const iconName = config?.icon || 'Sparkles'
  const IconComponent = SCALE_ICONS[iconName] || Sparkles

  const currentVal = value ?? 0
  const pct = Math.max(0, Math.min(100, (currentVal / 10) * 100))

  // Dynamic icon size scaling linearly from 14px at 0% to 32px at 100%
  const dynamicIconSize = Math.round(14 + (pct / 100) * 18)

  if (display === 'stars' || display === 'blocks' || display === 'faces') {
    const count = display === 'faces' ? 5 : divisions
    return (
      <div className="py-2.5 space-y-1.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <span className="text-sm font-semibold text-[var(--color-ink)]">{label}</span>
            <div className="w-8 h-8 flex items-center justify-center">
              <IconComponent
                size={dynamicIconSize}
                className="text-[var(--color-accent)] transition-all duration-150"
              />
            </div>
          </div>
          <span className="text-xs font-bold text-[var(--color-accent)]">
            {value !== undefined ? `${value.toFixed(1)} / 10` : 'Not rated'}
          </span>
        </div>
        <div className="flex items-center space-x-1 pt-1">
          {Array.from({ length: count }).map((_, idx) => {
            const levelNum = idx + 1
            const storedScore = Number((((levelNum - 1) / (count - 1)) * 10).toFixed(2))
            const isFilled = value !== undefined && value >= storedScore - 0.01
            return (
              <button
                key={idx}
                type="button"
                disabled={disabled}
                onClick={() => onChange(storedScore)}
                className="p-1 transition-transform active:scale-125 focus:outline-none"
                aria-label={`Rate ${levelNum} of ${count}`}
              >
                <Star
                  size={26}
                  className={
                    isFilled
                      ? 'fill-[var(--color-star)] text-[var(--color-star)] drop-shadow-sm'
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

  // Slider display with flowing gradient fill from left to pointer & scaling icon
  return (
    <div className="py-2.5 space-y-2">
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-2">
          <span className="text-sm font-semibold text-[var(--color-ink)]">{label}</span>
          <div className="w-8 h-8 flex items-center justify-center">
            <IconComponent
              size={dynamicIconSize}
              className="text-[var(--color-accent)] transition-all duration-150 drop-shadow-xs"
            />
          </div>
        </div>
        <span className="text-xs font-bold px-2.5 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-accent)]">
          {value !== undefined ? value.toFixed(1) : '0.0'}
        </span>
      </div>
      <div className="flex items-center space-x-3 pt-1">
        <span className="text-xs font-bold text-[var(--color-ink-soft)]">0</span>
        <div className="relative flex-1 flex items-center">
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
            className="w-full h-3 rounded-full appearance-none cursor-pointer accent-[var(--color-accent)] border border-[var(--color-line)]"
          />
        </div>
        <span className="text-xs font-bold text-[var(--color-ink-soft)]">10</span>
      </div>
    </div>
  )
}
