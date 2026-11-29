import React from 'react'
import type { CompiledChartModel, TextHeatmapCell } from '../../core/charts/compiler'
import {
  clockToMinutesSinceBoundary,
  formatDurationMinutes,
  minutesSinceBoundaryToClock,
  parseClockMinutes,
  type PartTimeDayPoint,
} from '../../core/sessions'
import { calculateTimeRangeMinutes } from '../../core/metrics/calculator'
import { PolarClockVisual } from './PolarClockVisual'
import { getSeriesStyle } from './palette'

interface ChartRendererProps {
  model: CompiledChartModel
  expanded?: boolean
  displayModeOverride?: 'line' | 'bar'
  selectedTextDate?: string | null
  onSelectTextCell?: (cell: TextHeatmapCell) => void
  onSelectMiniClockDay?: (date: string) => void
  onSelectLibraryItem?: (itemId: string) => void
  onSelectDate?: (date: string) => void
}

function shortDate(d: string): string {
  return d.length >= 10 ? d.slice(5) : d
}

export const ChartRenderer: React.FC<ChartRendererProps> = ({
  model,
  expanded = false,
  displayModeOverride,
  selectedTextDate,
  onSelectTextCell,
  onSelectMiniClockDay,
  onSelectLibraryItem,
  onSelectDate,
}) => {
  if (model.kind === 'polar_clock' || model.kind === 'day_lines') {
    return (
      <PolarClockVisual
        mode={model.kind}
        boundaryMinutes={model.boundaryMinutes}
        timeFormat={model.timeFormat}
        blocks={model.blocks}
        dayClocks={model.dayClocks}
        expanded={expanded}
        onSelectDay={onSelectMiniClockDay}
      />
    )
  }

  if (model.kind === 'yesno_heatmap') {
    const startLabel = model.chapterDates[0] ? shortDate(model.chapterDates[0]) : ''
    const endLabel =
      model.chapterDates.length > 0
        ? shortDate(model.chapterDates[model.chapterDates.length - 1])
        : ''

    return (
      <div className="space-y-2.5">
        <div className="bg-[var(--color-bg)] rounded-2xl p-2.5 border border-[var(--color-line)] space-y-2">
          <div className="flex items-center justify-between text-[10px] font-semibold text-[var(--color-ink-soft)]">
            <span>{startLabel}</span>
            <span>{model.answeredCount} / {model.cells.length} days logged</span>
            <span>{endLabel}</span>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {model.cells.map((cell, idx) => {
              const baseTitle = `${cell.date}: ${
                cell.status === 'yes'
                  ? 'Yes'
                  : cell.status === 'no'
                    ? 'No'
                    : cell.status === 'unreachable'
                      ? 'Inactive on form'
                      : 'Not logged'
              }`

              return (
                <button
                  key={cell.date}
                  type="button"
                  title={baseTitle}
                  aria-label={baseTitle}
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelectDate?.(cell.date)
                  }}
                  className={`h-6 rounded-md flex items-center justify-center text-[10px] font-bold transition-colors ${
                    cell.status === 'yes'
                      ? 'bg-[var(--color-accent)] text-white'
                      : cell.status === 'no'
                        ? 'bg-[var(--color-surface)] border border-[var(--color-ink-soft)]/50 text-[var(--color-ink)]'
                        : cell.status === 'unreachable'
                          ? 'bg-transparent border border-dotted border-[var(--color-line)]/60 text-[var(--color-ink-soft)]/40'
                          : 'bg-[var(--color-surface)]/50 border border-dashed border-[var(--color-line)] text-[var(--color-ink-soft)]/60'
                  }`}
                >
                  {cell.status === 'yes'
                    ? '✓'
                    : cell.status === 'no'
                      ? '–'
                      : expanded
                        ? idx + 1
                        : ''}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex items-center justify-between text-[10px] text-[var(--color-ink-soft)] px-0.5">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex w-3.5 h-3.5 rounded-xs bg-[var(--color-accent)] text-white items-center justify-center text-[8px] font-bold">
                ✓
              </span>
              Yes ({model.yesCount})
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="inline-flex w-3.5 h-3.5 rounded-xs bg-[var(--color-surface)] border border-[var(--color-ink-soft)]/50 text-[var(--color-ink)] items-center justify-center text-[8px] font-bold">
                –
              </span>
              No ({model.noCount})
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-3.5 h-3.5 rounded-xs border border-dashed border-[var(--color-line)]" />
              Unfilled
            </span>
          </div>
        </div>
      </div>
    )
  }

  if (model.kind === 'scale_number_series') {
    const displayStyle = displayModeOverride ?? model.displayStyle
    const validPoints = model.points.filter((p) => !p.isMissing && !p.isUnreachable && p.value !== null)
    const width = 320
    const height = 114
    const padL = 28
    const padR = 10
    const padT = 10
    const padB = 18
    const plotW = width - padL - padR
    const plotH = height - padT - padB
    const total = Math.max(model.points.length, 1)
    const targetVal =
      model.showTargets && model.tracking?.mode === 'compare'
        ? model.tracking.value
        : null
    const effYMin = targetVal !== null ? Math.min(model.yMin, targetVal) : model.yMin
    const effYMax = targetVal !== null ? Math.max(model.yMax, targetVal) : model.yMax
    const range = effYMax - effYMin || 1

    const getX = (idx: number) =>
      total === 1 ? padL + plotW / 2 : padL + (idx / (total - 1)) * plotW
    const getY = (val: number) => padT + (1 - (val - effYMin) / range) * plotH

    let linePath = ''
    let rollingPath = ''
    model.points.forEach((pt, idx) => {
      if (pt.value !== null) {
        const x = getX(idx)
        const y = getY(pt.value)
        linePath += linePath === '' ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`
      }
      if (pt.rollingAvg !== null) {
        const x = getX(idx)
        const y = getY(pt.rollingAvg)
        rollingPath +=
          rollingPath === '' ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`
      }
    })

    const midYVal = Math.round(((effYMin + effYMax) / 2) * 10) / 10
    const firstDate = model.points[0]?.date ? shortDate(model.points[0].date) : ''
    const lastDate =
      model.points.length > 0 ? shortDate(model.points[model.points.length - 1].date) : ''

    return (
      <div className="space-y-2">
        <div className="bg-[var(--color-bg)] rounded-2xl p-2 border border-[var(--color-line)]">
          {validPoints.length === 0 ? (
            <div className="h-[114px] flex items-center justify-center text-xs text-[var(--color-ink-soft)]">
              No values logged yet in this chapter
            </div>
          ) : (
            <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-32 overflow-visible">
              {/* Grid lines & Y-axis ticks */}
              {[effYMax, midYVal, effYMin].map((tickVal, idx) => {
                const y = getY(tickVal)
                return (
                  <g key={`${tickVal}-${idx}`}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={width - padR}
                      y2={y}
                      stroke="var(--color-line)"
                      strokeWidth="1"
                      strokeDasharray={idx === 2 ? undefined : '3 3'}
                    />
                    <text
                      x={padL - 4}
                      y={y + 3}
                      textAnchor="end"
                      fontSize="8.5"
                      fontWeight="600"
                      fill="var(--color-ink-soft)"
                    >
                      {tickVal}
                    </text>
                  </g>
                )
              })}

              {targetVal !== null && (
                <g>
                  <line
                    x1={padL}
                    y1={getY(targetVal)}
                    x2={width - padR}
                    y2={getY(targetVal)}
                    stroke="#0D9488"
                    strokeWidth="1.5"
                    strokeDasharray="4 3"
                  />
                  <text
                    x={width - padR}
                    y={Math.max(padT + 7, getY(targetVal) - 3)}
                    textAnchor="end"
                    fontSize="7.5"
                    fontWeight="700"
                    fill="#0D9488"
                  >
                    Target ({targetVal})
                  </text>
                </g>
              )}

              {displayStyle === 'bar' ? (
                model.points.map((pt, idx) => {
                  if (pt.value === null) return null
                  const barW = Math.max(3, Math.min(16, (plotW / total) * 0.65))
                  const x = getX(idx) - barW / 2
                  const yTop = getY(pt.value)
                  const yBase = getY(effYMin)
                  const barH = Math.max(2, yBase - yTop)
                  return (
                    <rect
                      key={pt.date}
                      x={x}
                      y={yTop}
                      width={barW}
                      height={barH}
                      rx="2"
                      fill="var(--color-accent)"
                      fillOpacity="0.82"
                    />
                  )
                })
              ) : (
                <>
                  {linePath && (
                    <path
                      d={linePath}
                      fill="none"
                      stroke="var(--color-accent)"
                      strokeWidth="2.25"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}
                  {model.points.map((pt, idx) =>
                    pt.value !== null ? (
                      <circle
                        key={pt.date}
                        cx={getX(idx)}
                        cy={getY(pt.value)}
                        r="2.8"
                        fill="var(--color-surface)"
                        stroke="var(--color-accent)"
                        strokeWidth="1.75"
                      />
                    ) : null
                  )}
                </>
              )}

              {rollingPath && validPoints.length > 1 && (
                <path
                  d={rollingPath}
                  fill="none"
                  stroke="var(--color-ink-soft)"
                  strokeWidth="1.5"
                  strokeDasharray="4 3"
                />
              )}

              {/* X-axis start/end labels */}
              <text x={padL} y={height - 3} fontSize="8" fill="var(--color-ink-soft)">
                {firstDate}
              </text>
              <text
                x={width - padR}
                y={height - 3}
                textAnchor="end"
                fontSize="8"
                fill="var(--color-ink-soft)"
              >
                {lastDate}
              </text>
            </svg>
          )}
        </div>

        <div className="flex items-center justify-between text-[10px] text-[var(--color-ink-soft)] px-0.5">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1">
              <span className="w-2.5 h-2.5 rounded-full bg-[var(--color-accent)]" />
              {displayStyle === 'bar' ? 'Daily bar' : 'Daily ●'}
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-3 border-t-2 border-dashed border-[var(--color-ink-soft)]" />
              7d avg
            </span>
          </div>
          <span>
            {model.mean !== null
              ? `Avg ${model.mean}${model.unit ? ` ${model.unit}` : ''} • Latest ${model.latest ?? '-'}`
              : 'No data'}
          </span>
        </div>
      </div>
    )
  }

  if (model.kind === 'timerange_part') {
    const activePoints = model.points.filter((p) => p.startMinutes !== null)
    const width = 320
    const height = 114
    const padL = 34
    const padR = 10
    const padT = 10
    const padB = 18
    const plotW = width - padL - padR
    const plotH = height - padT - padB
    const total = Math.max(model.points.length, 1)

    let targetWindowBand: { startMin: number; endMin: number } | null = null
    if (model.showTargets && model.tracking?.mode === 'window') {
      const sClock = parseClockMinutes(model.tracking.start)
      const eClock = parseClockMinutes(model.tracking.end)
      if (sClock !== null && eClock !== null) {
        const tStart = clockToMinutesSinceBoundary(sClock, model.boundaryMinutes)
        const tDur = calculateTimeRangeMinutes({
          start: model.tracking.start,
          end: model.tracking.end,
          crossesMidnight: sClock > eClock,
        })
        targetWindowBand = { startMin: tStart, endMin: tStart + tDur }
      }
    }

    const allMins = [
      ...activePoints.flatMap((p) =>
        [p.startMinutes, p.midpointMinutes, p.endMinutes].filter((v): v is number => v !== null)
      ),
      ...(targetWindowBand ? [targetWindowBand.startMin, targetWindowBand.endMin] : []),
    ]
    const minM = allMins.length > 0 ? Math.min(...allMins) : 0
    const maxM = allMins.length > 0 ? Math.max(...allMins) : 1440
    const yRange = Math.max(60, maxM - minM)

    const getX = (idx: number) =>
      total === 1 ? padL + plotW / 2 : padL + (idx / (total - 1)) * plotW
    const getY = (val: number) => padT + (1 - (val - minM) / yRange) * plotH

    const buildSeries = (getter: (p: PartTimeDayPoint) => number | null) => {
      let path = ''
      const coords: Array<{ x: number; y: number; key: string }> = []
      model.points.forEach((pt, idx) => {
        const val = getter(pt)
        if (val === null) return
        const x = getX(idx)
        const y = getY(val)
        path += path === '' ? `M ${x.toFixed(1)} ${y.toFixed(1)}` : ` L ${x.toFixed(1)} ${y.toFixed(1)}`
        coords.push({ x, y, key: pt.date })
      })
      return { path, coords }
    }

    const startSeries = buildSeries((p) => p.startMinutes)
    const midSeries = buildSeries((p) => p.midpointMinutes)
    const endSeries = buildSeries((p) => p.endMinutes)

    const sStyle = getSeriesStyle(0)
    const eStyle = getSeriesStyle(2)

    const firstDate = model.points[0]?.date ? shortDate(model.points[0].date) : ''
    const lastDate =
      model.points.length > 0 ? shortDate(model.points[model.points.length - 1].date) : ''

    return (
      <div className="space-y-2">
        <div className="bg-[var(--color-bg)] rounded-2xl p-2 border border-[var(--color-line)]">
          {activePoints.length === 0 ? (
            <div className="h-[114px] flex items-center justify-center text-xs text-[var(--color-ink-soft)]">
              No sessions recorded yet in this chapter
            </div>
          ) : (
            <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-32 overflow-visible">
              {[maxM, Math.round((minM + maxM) / 2), minM].map((mVal, idx) => {
                const y = getY(mVal)
                return (
                  <g key={`${mVal}-${idx}`}>
                    <line
                      x1={padL}
                      y1={y}
                      x2={width - padR}
                      y2={y}
                      stroke="var(--color-line)"
                      strokeWidth="1"
                      strokeDasharray={idx === 2 ? undefined : '3 3'}
                    />
                    <text
                      x={padL - 4}
                      y={y + 3}
                      textAnchor="end"
                      fontSize="7.5"
                      fontWeight="600"
                      fill="var(--color-ink-soft)"
                    >
                      {minutesSinceBoundaryToClock(mVal, model.boundaryMinutes, model.timeFormat)}
                    </text>
                  </g>
                )
              })}

              {targetWindowBand && (
                <g>
                  <rect
                    x={padL}
                    y={Math.min(getY(targetWindowBand.startMin), getY(targetWindowBand.endMin))}
                    width={plotW}
                    height={Math.max(
                      4,
                      Math.abs(getY(targetWindowBand.startMin) - getY(targetWindowBand.endMin))
                    )}
                    fill="#0D9488"
                    fillOpacity="0.12"
                  />
                  <line
                    x1={padL}
                    y1={getY(targetWindowBand.startMin)}
                    x2={width - padR}
                    y2={getY(targetWindowBand.startMin)}
                    stroke="#0D9488"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                  <line
                    x1={padL}
                    y1={getY(targetWindowBand.endMin)}
                    x2={width - padR}
                    y2={getY(targetWindowBand.endMin)}
                    stroke="#0D9488"
                    strokeWidth="1"
                    strokeDasharray="3 3"
                  />
                </g>
              )}

              {displayModeOverride === 'bar' ? (
                model.points.map((pt, idx) => {
                  if (pt.startMinutes === null || pt.endMinutes === null || pt.midpointMinutes === null) {
                    return null
                  }
                  const barW = Math.max(4, Math.min(16, (plotW / total) * 0.6))
                  const x = getX(idx)
                  const yTop = getY(pt.endMinutes)
                  const yBot = getY(pt.startMinutes)
                  const barH = Math.max(4, Math.abs(yBot - yTop))
                  const yMinRect = Math.min(yTop, yBot)
                  const yMid = getY(pt.midpointMinutes)
                  return (
                    <g key={`bar-${pt.date}`}>
                      <rect
                        x={x - barW / 2}
                        y={yMinRect}
                        width={barW}
                        height={barH}
                        rx="2"
                        fill={sStyle.color}
                        fillOpacity="0.32"
                        stroke={sStyle.color}
                        strokeWidth="1"
                      />
                      <rect
                        x={x - 2.4}
                        y={yMid - 2.4}
                        width="4.8"
                        height="4.8"
                        transform={`rotate(45 ${x} ${yMid})`}
                        fill="var(--color-accent)"
                      />
                    </g>
                  )
                })
              ) : (
                <>
                  {startSeries.path && (
                    <path
                      d={startSeries.path}
                      fill="none"
                      stroke={sStyle.color}
                      strokeWidth="1.5"
                      strokeDasharray="2 3"
                    />
                  )}
                  {endSeries.path && (
                    <path
                      d={endSeries.path}
                      fill="none"
                      stroke={eStyle.color}
                      strokeWidth="1.5"
                      strokeDasharray="2 3"
                    />
                  )}
                  {midSeries.path && (
                    <path
                      d={midSeries.path}
                      fill="none"
                      stroke="var(--color-accent)"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  )}

                  {startSeries.coords.map((c) => (
                    <circle key={`s-${c.key}`} cx={c.x} cy={c.y} r="2.2" fill={sStyle.color} />
                  ))}
                  {endSeries.coords.map((c) => (
                    <rect
                      key={`e-${c.key}`}
                      x={c.x - 2}
                      y={c.y - 2}
                      width="4"
                      height="4"
                      fill={eStyle.color}
                    />
                  ))}
                  {midSeries.coords.map((c) => (
                    <rect
                      key={`m-${c.key}`}
                      x={c.x - 2.6}
                      y={c.y - 2.6}
                      width="5.2"
                      height="5.2"
                      transform={`rotate(45 ${c.x} ${c.y})`}
                      fill="var(--color-accent)"
                    />
                  ))}
                </>
              )}

              <text x={padL} y={height - 3} fontSize="8" fill="var(--color-ink-soft)">
                {firstDate}
              </text>
              <text
                x={width - padR}
                y={height - 3}
                textAnchor="end"
                fontSize="8"
                fill="var(--color-ink-soft)"
              >
                {lastDate}
              </text>
            </svg>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--color-ink-soft)] px-0.5">
          <div className="flex items-center gap-2.5">
            <span className="inline-flex items-center gap-1">
              <span className="w-3 border-t-2 border-dotted" style={{ borderColor: sStyle.color }} />
              Start
            </span>
            <span className="inline-flex items-center gap-1 font-bold text-[var(--color-ink)]">
              <span className="w-3 border-t-[3px] border-[var(--color-accent)]" />
              Mid
            </span>
            <span className="inline-flex items-center gap-1">
              <span className="w-3 border-t-2 border-dotted" style={{ borderColor: eStyle.color }} />
              End
            </span>
          </div>
          <span className="font-semibold text-[var(--color-ink)]">
            {model.sessionCount} sessions • Avg {formatDurationMinutes(model.avgSessionMinutes)}
            {model.startSpreadMinutes !== null ? ` • ±${model.startSpreadMinutes}m (${model.regularityLabel})` : ''}
          </span>
        </div>
      </div>
    )
  }

  if (model.kind === 'text_heatmap') {
    const intensityGlyph = (intensity: 0 | 1 | 2 | 3 | 4) => {
      if (intensity === 0) return ''
      if (intensity === 1) return '·'
      if (intensity === 2) return '••'
      if (intensity === 3) return '•••'
      return '■'
    }

    const intensityStyle = (intensity: 0 | 1 | 2 | 3 | 4): React.CSSProperties => {
      if (intensity === 0) return {}
      const opacities = [0, 0.25, 0.5, 0.75, 1]
      return {
        backgroundColor: 'var(--color-accent)',
        opacity: opacities[intensity],
      }
    }

    return (
      <div className="space-y-2">
        <div className="bg-[var(--color-bg)] rounded-2xl p-2.5 border border-[var(--color-line)] space-y-2">
          <div className="flex items-center justify-between text-[10px] font-semibold text-[var(--color-ink-soft)]">
            <span>{model.filledDays} / {model.cells.length} days written</span>
            <span>{model.totalWords} words</span>
          </div>

          <div className="grid grid-cols-7 gap-1">
            {model.cells.map((cell) => {
              const selected = selectedTextDate === cell.date
              return (
                <button
                  key={cell.date}
                  type="button"
                  title={`${cell.date}: ${cell.charCount} chars`}
                  aria-label={`${cell.date}: ${cell.charCount > 0 ? `${cell.wordCount} words` : 'empty'}`}
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelectTextCell?.(cell)
                  }}
                  style={cell.isUnreachable ? undefined : intensityStyle(cell.intensity)}
                  className={`h-6 rounded-md flex items-center justify-center text-[9px] font-bold transition-all ${
                    selected ? 'ring-2 ring-[var(--color-ink)] ring-offset-1' : ''
                  } ${
                    cell.intensity > 0
                      ? cell.intensity >= 3
                        ? 'text-white'
                        : 'text-[var(--color-ink)]'
                      : cell.isUnreachable
                        ? 'border border-dotted border-[var(--color-line)]/50 text-transparent'
                        : 'bg-[var(--color-surface)]/50 border border-dashed border-[var(--color-line)] text-transparent'
                  }`}
                >
                  {intensityGlyph(cell.intensity)}
                </button>
              )
            })}
          </div>
        </div>

        <div className="flex items-center justify-between text-[10px] text-[var(--color-ink-soft)] px-0.5">
          <span>Tap a tile to read</span>
          <span>Short ·  →  Long ■</span>
        </div>
      </div>
    )
  }

  if (model.kind === 'library_part') {
    const visible = expanded ? model.items : model.items.slice(0, 5)
    const maxCount = visible[0]?.count || 1
    const dateSetIndex = new Map(model.chapterDates.map((d, i) => [d, i]))
    const totalDays = Math.max(model.chapterDates.length, 1)

    return (
      <div className="space-y-2">
        {visible.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--color-ink-soft)] bg-[var(--color-bg)] rounded-2xl border border-dashed border-[var(--color-line)]">
            No items logged for this part yet.
          </div>
        ) : (
          <div className="bg-[var(--color-bg)] rounded-2xl p-2.5 border border-[var(--color-line)] space-y-2">
            {visible.map((item) => {
              const pct = Math.max(8, Math.round((item.count / maxCount) * 100))
              return (
                <button
                  key={item.itemId}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    onSelectLibraryItem?.(item.itemId)
                  }}
                  className="w-full text-left space-y-1 p-1 rounded-lg hover:bg-[var(--color-surface)] transition-colors"
                >
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-[var(--color-ink)] truncate pr-2">
                      {item.name}
                    </span>
                    <span className="font-semibold text-[var(--color-ink-soft)] shrink-0">
                      {item.count}× • {item.dates.map(shortDate).slice(-3).join(', ')}
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--color-surface)] overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className="h-full rounded-full bg-[var(--color-accent)]"
                    />
                  </div>
                  {/* Day-positions track showing which chapter days used this item */}
                  <div className="relative h-1.5 w-full rounded-full bg-[var(--color-line)]/40">
                    {item.dates.map((d) => {
                      const idx = dateSetIndex.get(d)
                      if (idx === undefined) return null
                      const leftPct = totalDays === 1 ? 50 : (idx / (totalDays - 1)) * 96
                      return (
                        <span
                          key={d}
                          title={d}
                          style={{ left: `${leftPct}%` }}
                          className="absolute top-0 w-1.5 h-1.5 rounded-full bg-[var(--color-ink)]"
                        />
                      )
                    })}
                  </div>
                </button>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  if (model.kind === 'library_item') {
    const visible = expanded ? model.parts : model.parts.slice(0, 5)
    const maxCount = visible[0]?.count || 1

    return (
      <div className="space-y-2">
        {visible.length === 0 ? (
          <div className="py-8 text-center text-xs text-[var(--color-ink-soft)] bg-[var(--color-bg)] rounded-2xl border border-dashed border-[var(--color-line)]">
            No part usages found in this chapter.
          </div>
        ) : (
          <div className="bg-[var(--color-bg)] rounded-2xl p-2.5 border border-[var(--color-line)] space-y-2">
            {visible.map((p) => {
              const pct = Math.max(8, Math.round((p.count / maxCount) * 100))
              return (
                <div key={p.partId} className="space-y-1">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="font-bold text-[var(--color-ink)] truncate pr-2">
                      {p.questionLabel} &gt; {p.partLabel}
                    </span>
                    <span className="font-semibold text-[var(--color-ink-soft)] shrink-0">
                      {p.count}×
                    </span>
                  </div>
                  <div className="h-2 w-full rounded-full bg-[var(--color-surface)] overflow-hidden">
                    <div
                      style={{ width: `${pct}%` }}
                      className="h-full rounded-full bg-[var(--color-accent)]"
                    />
                  </div>
                </div>
              )
            })}
            <div className="text-[10px] text-[var(--color-ink-soft)] pt-1">
              Used {model.totalUses} time{model.totalUses === 1 ? '' : 's'} across {model.dates.length} day{model.dates.length === 1 ? '' : 's'}
            </div>
          </div>
        )}
      </div>
    )
  }

  // custom_xy (line / scatter)
  const pts = model.points
  const width = 320
  const height = 114
  const padL = 28
  const padR = 10
  const padT = 10
  const padB = 18
  const plotW = width - padL - padR
  const plotH = height - padT - padB
  const xs = pts.map((p) => p.x)
  const ys = pts.map((p) => p.y)
  const xMin = xs.length > 0 ? Math.min(...xs) : 0
  const xMax = xs.length > 0 ? Math.max(...xs) : 1
  const yMin = ys.length > 0 ? Math.min(0, ...ys) : 0
  const yMax = ys.length > 0 ? Math.max(1, ...ys) : 10
  const xRange = xMax - xMin || 1
  const yRange = yMax - yMin || 1
  const getX = (x: number) => padL + ((x - xMin) / xRange) * plotW
  const getY = (y: number) => padT + (1 - (y - yMin) / yRange) * plotH

  let linePath = ''
  if (model.mode === 'line') {
    pts.forEach((p, idx) => {
      const px = getX(p.x)
      const py = getY(p.y)
      linePath += idx === 0 ? `M ${px.toFixed(1)} ${py.toFixed(1)}` : ` L ${px.toFixed(1)} ${py.toFixed(1)}`
    })
  }

  return (
    <div className="bg-[var(--color-bg)] rounded-2xl p-2 border border-[var(--color-line)]">
      {pts.length === 0 ? (
        <div className="h-[114px] flex items-center justify-center text-xs text-[var(--color-ink-soft)]">
          Not enough points to plot
        </div>
      ) : (
        <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-32 overflow-visible">
          {[yMax, yMin].map((v, i) => (
            <g key={`${v}-${i}`}>
              <line
                x1={padL}
                y1={getY(v)}
                x2={width - padR}
                y2={getY(v)}
                stroke="var(--color-line)"
                strokeWidth="1"
              />
              <text x={padL - 4} y={getY(v) + 3} textAnchor="end" fontSize="8" fill="var(--color-ink-soft)">
                {Math.round(v * 10) / 10}
              </text>
            </g>
          ))}
          {model.mode === 'line' && displayModeOverride === 'bar' ? (
            pts.map((p, idx) => {
              const barW = Math.max(3, Math.min(16, (plotW / Math.max(pts.length, 1)) * 0.65))
              const x = getX(p.x) - barW / 2
              const yTop = getY(p.y)
              const yBase = getY(yMin)
              return (
                <rect
                  key={`${p.date}-${idx}`}
                  x={x}
                  y={yTop}
                  width={barW}
                  height={Math.max(2, yBase - yTop)}
                  rx="2"
                  fill="var(--color-accent)"
                  fillOpacity="0.82"
                />
              )
            })
          ) : (
            <>
              {model.mode === 'line' && linePath && (
                <path d={linePath} fill="none" stroke="var(--color-accent)" strokeWidth="2.2" />
              )}
              {pts.map((p, idx) => (
                <circle
                  key={`${p.date}-${idx}`}
                  cx={getX(p.x)}
                  cy={getY(p.y)}
                  r={model.mode === 'scatter' ? 3.5 : 2.5}
                  fill="var(--color-accent)"
                  fillOpacity={model.mode === 'scatter' ? 0.75 : 1}
                />
              ))}
            </>
          )}
        </svg>
      )}
    </div>
  )
}
