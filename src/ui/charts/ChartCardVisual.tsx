import React, { useState } from 'react'
import type { DashboardChartCard } from '../../core/dashboardCharts'
import { formatDateForUser } from '../../core/settings'
import { formatClockByPreference, formatDuration, formatMinutesToHHMM } from '../../core/timeValue'
import { PolarClockVisual } from './PolarClockVisual'
import { getSeriesCssColor } from './chartPalette'

interface ChartCardVisualProps {
  card: DashboardChartCard
  compact?: boolean
  onSelectDate?: (date: string) => void
  onSelectPoint?: (date: string, qubitId?: string) => void
  onSelectLibraryItem?: (itemId: string, itemName: string) => void
}

function formatPointValue(
  val: number,
  opts: { unit?: string; isTimeOfDay?: boolean; dayStartsAtMinutes?: number; timeFormat?: '12h' | '24h' }
): string {
  if (opts.isTimeOfDay) {
    const abs = ((Math.round((opts.dayStartsAtMinutes ?? 180) + val) % 1440) + 1440) % 1440
    return formatClockByPreference(formatMinutesToHHMM(abs), opts.timeFormat ?? '12h')
  }
  if (opts.unit === 'min' || opts.unit === 'minutes') {
    return formatDuration(val)
  }
  const num = Number.isInteger(val) ? String(val) : val.toFixed(1)
  return opts.unit ? `${num} ${opts.unit}` : num
}

export const ChartCardVisual: React.FC<ChartCardVisualProps> = ({
  card,
  compact = false,
  onSelectDate,
  onSelectPoint,
  onSelectLibraryItem,
}) => {
  const [selectedIdx, setSelectedIdx] = useState<number | null>(null)
  const [hoverIdx, setHoverIdx] = useState<number | null>(null)
  const handlePointClick = (date: string, qubitId?: string) => {
    if (onSelectPoint) onSelectPoint(date, qubitId)
    else onSelectDate?.(date)
  }
  const v = card.visual

  if (v.kind === 'time_overview') {
    return (
      <PolarClockVisual
        visual={v}
        mode={card.timeUseMode ?? 'polar_clock'}
        expanded={!compact}
        onSelectDay={(d) => handlePointClick(d)}
      />
    )
  }

  if (v.kind === 'yesno') {
    const activeDots = compact ? v.dots.slice(-21) : v.dots
    return (
      <div className="space-y-2.5">
        <div className="flex flex-wrap gap-1 items-center" role="list" aria-label={`${card.title} daily strip`}>
          {activeDots.map((d) => (
            <button
              key={d.date}
              type="button"
              onClick={() => handlePointClick(d.date)}
              title={`${formatDateForUser(d.date)}: ${
                d.state === 'yes' ? 'Yes' : d.state === 'no' ? 'No' : 'Unlogged'
              }`}
              className={`w-3.5 h-3.5 rounded-full border transition-transform hover:scale-110 ${
                d.state === 'yes'
                  ? 'bg-[var(--color-accent)] border-[var(--color-accent)]'
                  : d.state === 'no'
                    ? 'bg-[var(--color-danger)]/20 border-[var(--color-danger)]/50'
                    : 'bg-[var(--color-bg)] border-[var(--color-line)]'
              }`}
              aria-label={`${formatDateForUser(d.date)}: ${d.state}`}
            />
          ))}
        </div>

        {(v.currentStreak !== undefined || !compact) && v.weeklyBars.length > 0 && (
          <div className="flex items-end gap-1.5 pt-1 border-t border-[var(--color-line)]/60">
            {v.weeklyBars.map((w) => (
              <div key={w.weekLabel} className="flex-1 flex flex-col items-center gap-0.5 min-w-0">
                <div className="w-full h-9 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)]/70 flex items-end overflow-hidden p-0.5">
                  <div
                    style={{ height: `${Math.max(w.pct > 0 ? 12 : 0, w.pct)}%` }}
                    className="w-full rounded-sm bg-[var(--color-accent)]"
                  />
                </div>
                <span className="text-[9px] font-bold text-[var(--color-ink-soft)] truncate">
                  {w.weekLabel} ({w.pct}%)
                </span>
              </div>
            ))}
          </div>
        )}

        {v.currentStreak !== undefined && (
          <div className="flex items-center gap-3 text-[10px] font-bold text-[var(--color-ink-soft)]">
            <span>Current streak: {v.currentStreak}d</span>
            <span>Longest: {v.longestStreak}d</span>
          </div>
        )}
      </div>
    )
  }

  if (v.kind === 'choice_group') {
    return (
      <div className="space-y-2.5">
        {v.options.map((opt, idx) => {
          const dots = compact ? opt.dots.slice(-14) : opt.dots
          const pct =
            opt.evaluatedCount > 0 ? Math.round((opt.yesCount / opt.evaluatedCount) * 100) : 0
          return (
            <div key={opt.qubitId} className="space-y-1">
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-[var(--color-ink)] truncate">{opt.title}</span>
                <span className="text-[10px] font-semibold text-[var(--color-ink-soft)] shrink-0 tabular-nums">
                  {opt.yesCount}/{opt.evaluatedCount} ({pct}%)
                </span>
              </div>
              <div className="flex items-center gap-1 flex-wrap">
                {dots.map((d) => (
                  <button
                    key={d.date}
                    type="button"
                    onClick={() => handlePointClick(d.date, opt.qubitId)}
                    title={`${opt.title} · ${formatDateForUser(d.date)}: ${d.state}`}
                    aria-label={`${opt.title} on ${formatDateForUser(d.date)}: ${d.state}`}
                    style={
                      d.state === 'yes'
                        ? {
                            backgroundColor: getSeriesCssColor(idx),
                            borderColor: getSeriesCssColor(idx),
                          }
                        : undefined
                    }
                    className={`w-3 h-3 rounded-full border transition-transform hover:scale-110 ${
                      d.state === 'yes'
                        ? ''
                        : d.state === 'no'
                          ? 'bg-[var(--color-line)]/50 border-[var(--color-line)]'
                          : 'bg-[var(--color-bg)] border-[var(--color-line)]/60'
                    }`}
                  />
                ))}
              </div>
            </div>
          )
        })}
      </div>
    )
  }

  if (v.kind === 'text_strip') {
    const dots = compact ? v.dots.slice(-21) : v.dots
    return (
      <div className="space-y-1.5">
        <div className="flex flex-wrap gap-1 items-center" role="list" aria-label={`${card.title} written days`}>
          {dots.map((d) => (
            <button
              key={d.date}
              type="button"
              onClick={() => handlePointClick(d.date)}
              title={`${formatDateForUser(d.date)}: ${d.written ? 'Written' : 'Blank'}`}
              className={`w-3.5 h-3.5 rounded-md border transition-transform hover:scale-110 ${
                d.written
                  ? 'bg-[var(--color-accent)] border-[var(--color-accent)]'
                  : 'bg-[var(--color-bg)] border-[var(--color-line)]'
              }`}
              aria-label={`${formatDateForUser(d.date)}: ${d.written ? 'Written' : 'Blank'}`}
            />
          ))}
        </div>
        <p className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
          Written on {v.writtenCount} of {v.totalDays} days
        </p>
      </div>
    )
  }

  if (v.kind === 'library_bars') {
    const visibleBars = compact ? v.bars.slice(0, 6) : v.bars
    return (
      <div role="list" aria-label={`${card.title} items`} className="space-y-1.5">
        {visibleBars.map((bar, idx) => {
          const pct = Math.max(8, Math.min(100, Math.round((bar.count / Math.max(1, v.maxCount)) * 100)))
          return (
            <button
              key={bar.itemId}
              type="button"
              onClick={() => onSelectLibraryItem?.(bar.itemId, bar.name)}
              className="w-full text-left space-y-0.5 group rounded-lg px-1 py-0.5 hover:bg-[var(--color-bg)] transition-colors"
            >
              <div className="flex items-center justify-between gap-2 text-[11px]">
                <span className="font-bold text-[var(--color-ink)] group-hover:text-[var(--color-accent)] truncate">
                  {bar.name}
                </span>
                <span className="font-bold tabular-nums text-[var(--color-ink-soft)] shrink-0">
                  {bar.count}d
                </span>
              </div>
              <div className="h-2 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)]/70 overflow-hidden">
                <div
                  style={{
                    width: `${pct}%`,
                    backgroundColor: getSeriesCssColor(idx),
                  }}
                  className="h-full rounded-full"
                />
              </div>
            </button>
          )
        })}
      </div>
    )
  }

  if (v.kind === 'explore_series') {
    const W = 280
    const H = compact ? 110 : 145
    const PAD_L = 24
    const PAD_R = 10
    const PAD_T = 12
    const PAD_B = 18

    if (v.chartType === 'scatter' && v.scatterPoints.length > 0) {
      const xs = v.scatterPoints.map((p) => p.x)
      const ys = v.scatterPoints.map((p) => p.y)
      const minX = Math.min(...xs)
      const maxX = Math.max(...xs, minX + 1)
      const minY = Math.min(...ys)
      const maxY = Math.max(...ys, minY + 1)
      return (
        <div className="space-y-1.5">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)]/70"
            role="img"
            aria-label={`${v.outcomeLabel} vs ${v.factorLabel ?? 'factor'} scatter plot`}
          >
            <line
              x1={PAD_L}
              y1={H - PAD_B}
              x2={W - PAD_R}
              y2={H - PAD_B}
              stroke="var(--color-line)"
              strokeWidth="1"
            />
            <line
              x1={PAD_L}
              y1={PAD_T}
              x2={PAD_L}
              y2={H - PAD_B}
              stroke="var(--color-line)"
              strokeWidth="1"
            />
            {v.scatterPoints.map((pt, idx) => {
              const cx = PAD_L + ((pt.x - minX) / (maxX - minX)) * (W - PAD_L - PAD_R)
              const cy = H - PAD_B - ((pt.y - minY) / (maxY - minY)) * (H - PAD_T - PAD_B)
              return (
                <circle
                  key={`${pt.date}-${idx}`}
                  cx={cx}
                  cy={cy}
                  r="4"
                  fill="var(--color-accent)"
                  fillOpacity="0.82"
                >
                  <title>{`${formatDateForUser(pt.date)}: x=${pt.x}, y=${pt.y}`}</title>
                </circle>
              )
            })}
          </svg>
          {v.statSummary && (
            <p className="text-[10px] font-semibold text-[var(--color-ink-soft)]">{v.statSummary}</p>
          )}
        </div>
      )
    }

    const pts = v.linePoints.slice(compact ? -14 : 0)
    const vals = pts.map((p) => p.y).filter((x): x is number => x !== null)
    const factorVals = pts.map((p) => p.x).filter((x): x is number => x !== null)
    const hasFactorLine = Boolean(v.factorLabel) && factorVals.length > 0
    if (vals.length === 0) {
      return (
        <p className="text-[11px] text-[var(--color-ink-soft)] italic py-2">
          No logged points in this window yet.
        </p>
      )
    }
    const minY = Math.min(...vals, 0)
    const maxY = Math.max(...vals, minY + 1)
    const minX = hasFactorLine ? Math.min(...factorVals, 0) : 0
    const maxX = hasFactorLine ? Math.max(...factorVals, minX + 1) : 1
    const stepX = pts.length > 1 ? (W - PAD_L - PAD_R) / (pts.length - 1) : 0

    // Split gaps seamlessly cleanly across null values
    const buildSegmentedPaths = (
      getter: (pt: (typeof pts)[number]) => number | null,
      lo: number,
      hi: number
    ): string[] => {
      const span = Math.max(1e-6, hi - lo)
      const out: string[] = []
      let curPath = ''
      pts.forEach((pt, idx) => {
        const val = getter(pt)
        if (val === null) {
          if (curPath) {
            out.push(curPath)
            curPath = ''
          }
          return
        }
        const x = PAD_L + idx * stepX
        const y = H - PAD_B - ((val - lo) / span) * (H - PAD_T - PAD_B)
        curPath += curPath ? ` L ${x.toFixed(1)} ${y.toFixed(1)}` : `M ${x.toFixed(1)} ${y.toFixed(1)}`
      })
      if (curPath) out.push(curPath)
      return out
    }
    const segments = buildSegmentedPaths((pt) => pt.y, minY, maxY)
    const factorSegments = hasFactorLine ? buildSegmentedPaths((pt) => pt.x, minX, maxX) : []

    return (
      <div className="space-y-1.5 relative">
        {hoverIdx !== null && pts[hoverIdx] && pts[hoverIdx].y !== null && (
          <div className="pointer-events-none absolute -top-2 right-2 z-10 px-2 py-0.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] shadow-sm text-[10px] font-bold text-[var(--color-ink)] tabular-nums">
            {formatDateForUser(pts[hoverIdx].date, { includeYear: false })}: {pts[hoverIdx].y}
            {hasFactorLine && pts[hoverIdx].x !== null ? ` / ${pts[hoverIdx].x}` : ''}
          </div>
        )}
        <svg
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)]/70 touch-pan-y"
          role="img"
          aria-label={`${v.outcomeLabel} line chart`}
          onPointerMove={(e) => {
            if (e.buttons === 0 && e.pointerType === 'touch') return
            const rect = e.currentTarget.getBoundingClientRect()
            if (rect.width <= 0 || pts.length === 0) return
            const relX = ((e.clientX - rect.left) / rect.width) * W
            const clamped = Math.max(0, Math.min(1, (relX - PAD_L) / Math.max(1, W - PAD_L - PAD_R)))
            setHoverIdx(Math.round(clamped * (pts.length - 1)))
          }}
          onPointerLeave={() => setHoverIdx(null)}
          onPointerUp={() => setHoverIdx(null)}
        >
          {[0, 0.5, 1].map((r) => {
            const y = H - PAD_B - r * (H - PAD_T - PAD_B)
            const tickVal = minY + r * (maxY - minY)
            return (
              <g key={r}>
                <line
                  x1={PAD_L}
                  x2={W - PAD_R}
                  y1={y}
                  y2={y}
                  stroke="var(--color-line)"
                  strokeWidth="0.7"
                  strokeDasharray={r === 0 ? undefined : '2 3'}
                  opacity="0.75"
                />
                <text
                  x={PAD_L - 3}
                  y={y}
                  textAnchor="end"
                  dominantBaseline="central"
                  fontSize="6.5"
                  fontWeight="600"
                  fill="var(--color-ink-soft)"
                >
                  {Number.isInteger(tickVal) ? String(tickVal) : tickVal.toFixed(1)}
                </text>
              </g>
            )
          })}
          {factorSegments.map((d, idx) => (
            <path
              key={`f-${idx}`}
              d={d}
              fill="none"
              stroke="var(--color-accent2)"
              strokeWidth="1.8"
              strokeDasharray="4 3"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.85"
            />
          ))}
          {segments.map((d, idx) => (
            <path
              key={idx}
              d={d}
              fill="none"
              stroke="var(--color-accent)"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          ))}
          {hasFactorLine &&
            pts.map((pt, idx) => {
              if (pt.x === null) return null
              const x = PAD_L + idx * stepX
              const y = H - PAD_B - ((pt.x - minX) / Math.max(1e-6, maxX - minX)) * (H - PAD_T - PAD_B)
              return <circle key={`fx-${pt.date}`} cx={x} cy={y} r="2.2" fill="var(--color-accent2)" />
            })}
          {pts.map((pt, idx) => {
            if (pt.y === null) return null
            const x = PAD_L + idx * stepX
            const y = H - PAD_B - ((pt.y - minY) / (maxY - minY)) * (H - PAD_T - PAD_B)
            return (
              <circle
                key={pt.date}
                cx={x}
                cy={y}
                r={hoverIdx === idx ? '4.5' : '3'}
                fill={hoverIdx === idx ? 'var(--color-warn)' : 'var(--color-accent)'}
                className="cursor-pointer"
                onClick={() => handlePointClick(pt.date)}
              />
            )
          })}
        </svg>
        {hasFactorLine && (
          <div className="flex flex-wrap items-center gap-3 text-[10px] font-semibold text-[var(--color-ink-soft)]">
            <span className="inline-flex items-center gap-1">
              <span className="w-3 h-0.5 bg-[var(--color-accent)] inline-block" />
              {v.outcomeLabel}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-3 h-0.5 border-t-2 border-dashed border-[var(--color-accent2)] inline-block" />
              {v.factorLabel} (scaled{v.lag > 0 ? `, lag +${v.lag}d` : ''})
            </span>
          </div>
        )}
        {v.statSummary && (
          <p className="text-[10px] font-semibold text-[var(--color-ink-soft)]">{v.statSummary}</p>
        )}
      </div>
    )
  }

  // Standard `series` card (Scale / Number / Day Rating / Duration / Start Time / Entries)
  const pts = compact ? v.points.slice(-14) : v.points
  const rangeMin = v.minVal
  const rangeSpan = Math.max(1, v.maxVal - v.minVal)
  const W = 280
  const H = compact ? 104 : 132
  const PAD_L = 30
  const PAD_R = 10
  const PAD_T = 12
  const PAD_B = 16
  const plotW = W - PAD_L - PAD_R
  const plotH = H - PAD_T - PAD_B
  const gridRatios = [0, 0.5, 1]

  const formatOpts = {
    unit: v.unit,
    isTimeOfDay: v.isTimeOfDay,
    dayStartsAtMinutes: v.dayStartsAtMinutes,
    timeFormat: v.timeFormat,
  }
  const activeIdx = hoverIdx ?? selectedIdx
  const activePoint = activeIdx !== null ? pts[activeIdx] : null

  const indexFromPointer = (clientX: number, el: Element): number | null => {
    const rect = el.getBoundingClientRect()
    if (rect.width <= 0 || pts.length === 0) return null
    const relX = ((clientX - rect.left) / rect.width) * W
    const clamped = Math.max(0, Math.min(1, (relX - PAD_L) / Math.max(1, plotW)))
    return Math.round(clamped * (pts.length - 1))
  }

  return (
    <div className="space-y-2 relative">
      {card.displayMode === 'line' ? (
        <div className="relative space-y-1">
          {activePoint && activePoint.value !== null && (
            <div className="pointer-events-none absolute -top-2 right-2 z-10 px-2 py-0.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] shadow-sm text-[10px] font-bold text-[var(--color-ink)] tabular-nums">
              {activePoint.label}: {formatPointValue(activePoint.value, formatOpts)}
            </div>
          )}
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="w-full h-auto rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)]/70 touch-pan-y"
            role="img"
            aria-label={`${card.title} line chart`}
            onPointerMove={(e) => {
              if (e.buttons === 0 && e.pointerType === 'touch') return
              const idx = indexFromPointer(e.clientX, e.currentTarget)
              if (idx !== null) setHoverIdx(idx)
            }}
            onPointerDown={(e) => {
              const idx = indexFromPointer(e.clientX, e.currentTarget)
              if (idx !== null) setHoverIdx(idx)
            }}
            onPointerUp={() => setHoverIdx(null)}
            onPointerLeave={() => setHoverIdx(null)}
            onPointerCancel={() => setHoverIdx(null)}
          >
            {/* Horizontal gridlines + Y-axis labels */}
            {gridRatios.map((r) => {
              const y = PAD_T + plotH - r * plotH
              const tickVal = rangeMin + r * rangeSpan
              const labelTxt = v.isTimeOfDay
                ? formatPointValue(tickVal, formatOpts)
                : Number.isInteger(tickVal)
                  ? String(tickVal)
                  : tickVal.toFixed(1)
              return (
                <g key={r}>
                  <line
                    x1={PAD_L}
                    x2={W - PAD_R}
                    y1={y}
                    y2={y}
                    stroke="var(--color-line)"
                    strokeWidth="0.7"
                    strokeDasharray={r === 0 ? undefined : '2 3'}
                    opacity="0.75"
                  />
                  <text
                    x={PAD_L - 4}
                    y={y}
                    textAnchor="end"
                    dominantBaseline="central"
                    fontSize="7"
                    fontWeight="600"
                    fill="var(--color-ink-soft)"
                  >
                    {labelTxt}
                  </text>
                </g>
              )
            })}
            {/* Active crosshair */}
            {activeIdx !== null && pts[activeIdx] && (() => {
              const stepX = pts.length > 1 ? plotW / (pts.length - 1) : 0
              const cx = pts.length === 1 ? PAD_L + plotW / 2 : PAD_L + activeIdx * stepX
              return (
                <line
                  x1={cx}
                  x2={cx}
                  y1={PAD_T}
                  y2={PAD_T + plotH}
                  stroke="var(--color-accent)"
                  strokeWidth="1"
                  strokeDasharray="2 2"
                  opacity="0.65"
                />
              )
            })()}
            {v.targetLine !== undefined && v.targetLine >= rangeMin && v.targetLine <= v.maxVal && (
              <line
                x1={PAD_L}
                x2={W - PAD_R}
                y1={PAD_T + plotH - ((v.targetLine - rangeMin) / rangeSpan) * plotH}
                y2={PAD_T + plotH - ((v.targetLine - rangeMin) / rangeSpan) * plotH}
                stroke="var(--color-warn)"
                strokeWidth="1.2"
                strokeDasharray="4 3"
              />
            )}
            {(() => {
              const stepX = pts.length > 1 ? plotW / (pts.length - 1) : 0
              const paths: string[] = []
              let cur = ''
              pts.forEach((pt, idx) => {
                if (pt.value === null) {
                  if (cur) {
                    paths.push(cur)
                    cur = ''
                  }
                  return
                }
                const x = pts.length === 1 ? PAD_L + plotW / 2 : PAD_L + idx * stepX
                const y = PAD_T + plotH - ((pt.value - rangeMin) / rangeSpan) * plotH
                cur += cur ? ` L ${x.toFixed(1)} ${y.toFixed(1)}` : `M ${x.toFixed(1)} ${y.toFixed(1)}`
              })
              if (cur) paths.push(cur)
              return paths.map((d, i) => (
                <path
                  key={i}
                  d={d}
                  fill="none"
                  stroke="var(--color-accent)"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))
            })()}
            {pts.map((pt, idx) => {
              if (pt.value === null) return null
              const stepX = pts.length > 1 ? plotW / (pts.length - 1) : 0
              const x = pts.length === 1 ? PAD_L + plotW / 2 : PAD_L + idx * stepX
              const y = PAD_T + plotH - ((pt.value - rangeMin) / rangeSpan) * plotH
              const isSelected = activeIdx === idx
              return (
                <circle
                  key={pt.date}
                  cx={x}
                  cy={y}
                  r={isSelected ? '5' : '3.2'}
                  fill={isSelected ? 'var(--color-warn)' : 'var(--color-accent)'}
                  className="cursor-pointer"
                  onClick={() => {
                    setSelectedIdx(idx)
                    handlePointClick(pt.date)
                  }}
                >
                  <title>{`${pt.label}: ${formatPointValue(pt.value, formatOpts)}`}</title>
                </circle>
              )
            })}
          </svg>
        </div>
      ) : (
        <div role="img" aria-label={`${card.title} bar chart`} className="relative space-y-1">
          {activePoint && activePoint.value !== null && (
            <div className="pointer-events-none absolute -top-2 right-2 z-10 px-2 py-0.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] shadow-sm text-[10px] font-bold text-[var(--color-ink)] tabular-nums">
              {activePoint.label}: {formatPointValue(activePoint.value, formatOpts)}
            </div>
          )}
          <div className="relative h-24 px-1.5 pt-2 pb-1 rounded-xl border border-[var(--color-line)]/80 bg-[var(--color-bg)]/60 flex items-end gap-1">
            {[25, 50, 75].map((pct) => (
              <div
                key={pct}
                style={{ bottom: `${pct}%` }}
                className="pointer-events-none absolute left-0 right-0 border-t border-dashed border-[var(--color-line)]/60"
              />
            ))}
            {pts.map((pt, idx) => {
              const pct =
                pt.value === null
                  ? 0
                  : Math.max(10, Math.min(100, Math.round(((pt.value - rangeMin) / rangeSpan) * 100)))
              const hitTarget =
                v.targetLine !== undefined && pt.value !== null && pt.value >= v.targetLine
              return (
                <button
                  key={pt.date}
                  type="button"
                  onPointerEnter={() => setHoverIdx(idx)}
                  onPointerLeave={() => setHoverIdx(null)}
                  onClick={() => {
                    setSelectedIdx(idx)
                    if (pt.value !== null) handlePointClick(pt.date)
                  }}
                  title={`${pt.label}: ${
                    pt.value === null ? 'No log' : formatPointValue(pt.value, formatOpts)
                  }`}
                  className="relative z-[1] flex-1 h-full flex items-end min-w-0"
                  aria-label={`${pt.label}: ${pt.value === null ? 'No log' : pt.value}`}
                >
                  <div
                    style={{ height: pt.value === null ? '4%' : `${pct}%` }}
                    className={`w-full rounded-t-sm transition-opacity ${
                      pt.value === null
                        ? 'bg-[var(--color-line)]/40'
                        : hitTarget
                          ? 'bg-[var(--color-success)]'
                          : 'bg-[var(--color-accent)]'
                    } ${activeIdx === idx ? 'ring-1 ring-[var(--color-ink)]' : ''}`}
                  />
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--color-ink-soft)] px-0.5">
        <span>{pts[0]?.label}</span>
        {activePoint && activePoint.value !== null ? (
          <span className="font-bold text-[var(--color-ink)]">
            {activePoint.label}: {formatPointValue(activePoint.value, formatOpts)}
          </span>
        ) : (
          !compact &&
          v.stats.min !== null &&
          v.stats.max !== null && (
            <span>
              Min {formatPointValue(v.stats.min, formatOpts)} · Max{' '}
              {formatPointValue(v.stats.max, formatOpts)}
            </span>
          )
        )}
        {pts.length > 1 && <span>{pts[pts.length - 1]?.label}</span>}
      </div>
    </div>
  )
}
