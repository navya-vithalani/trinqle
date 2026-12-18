import React from 'react'
import type { BasicChartPoint } from '../../core/basicDashboard'

interface BasicChartVisualProps {
  title: string
  points: BasicChartPoint[]
  maxVal: number
  isBinary?: boolean
  horizontal?: boolean
}

/**
 * Shared compact visual bar chart for basic Dashboard cards and Home pinned charts.
 * Placeholder visual until Phase 5's full Canvas/SVG ChartRenderer ships.
 */
export const BasicChartVisual: React.FC<BasicChartVisualProps> = ({
  title,
  points,
  maxVal,
  isBinary = false,
  horizontal = false,
}) => {
  if (points.length === 0) {
    return (
      <p className="text-[11px] text-[var(--color-ink-soft)] italic py-2">
        No points logged in this window yet.
      </p>
    )
  }

  const safeMax = Math.max(1, maxVal)

  if (horizontal) {
    return (
      <div role="img" aria-label={`${title} breakdown`} className="space-y-1.5">
        {points.map((pt, idx) => {
          const pct = Math.max(8, Math.min(100, Math.round((pt.value / safeMax) * 100)))
          return (
            <div key={`${pt.label}-${idx}`} className="space-y-0.5">
              <div className="flex items-center justify-between gap-2 text-[10px]">
                <span className="font-semibold text-[var(--color-ink)] break-words min-w-0">
                  {pt.label}
                </span>
                <span className="font-bold tabular-nums text-[var(--color-ink-soft)] shrink-0">
                  {pt.value}
                </span>
              </div>
              <div className="h-2 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)]/70 overflow-hidden">
                <div
                  style={{ width: `${pct}%` }}
                  className="h-full rounded-full bg-[var(--color-accent)]"
                />
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  return (
    <div role="img" aria-label={`${title} bar chart`} className="space-y-1">
      <div className="h-16 px-1.5 pt-2 pb-1 rounded-xl border border-[var(--color-line)]/80 bg-[var(--color-bg)]/60 flex items-end gap-1">
        {points.map((pt, idx) => {
          const pct = isBinary
            ? pt.value > 0
              ? 100
              : 20
            : Math.max(12, Math.min(100, Math.round((pt.value / safeMax) * 100)))
          const filled = !isBinary || pt.value > 0
          return (
            <div
              key={`${pt.date ?? pt.label}-${idx}`}
              title={`${pt.label}: ${isBinary ? (pt.value > 0 ? 'Yes' : 'No') : pt.value}`}
              className="flex-1 h-full flex items-end"
            >
              <div
                style={{ height: `${pct}%` }}
                className={`w-full rounded-t-md ${
                  filled ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
                }`}
              />
            </div>
          )
        })}
      </div>
      <div className="flex items-center justify-between text-[10px] text-[var(--color-ink-soft)] px-0.5">
        <span>{points[0]?.label}</span>
        {points.length > 1 && <span>{points[points.length - 1]?.label}</span>}
      </div>
    </div>
  )
}
