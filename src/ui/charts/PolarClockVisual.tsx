import React, { useState } from 'react'
import { Calendar, X } from 'lucide-react'
import type { DashboardTimeOverviewVisual, TimeDayRow } from '../../core/dashboardCharts'
import { formatDateForUser } from '../../core/settings'
import {
  formatClockByPreference,
  formatDialHourLabel,
  formatMinutesToHHMM,
  normalizeDayClockSegments,
} from '../../core/timeValue'
import { useBackLayer } from '../hooks/useBackLayer'
import {
  clockMinutesToAngleRad,
  describeClockArc,
  getSeriesCssColor,
  polarPoint,
} from './chartPalette'

interface PolarClockVisualProps {
  visual: DashboardTimeOverviewVisual
  mode: 'polar_clock' | 'day_lines'
  expanded?: boolean
  onSelectDay?: (date: string) => void
}

function getBoundaryTicks(boundaryMinutes: number, timeFormat: '12h' | '24h'): string[] {
  return [0, 360, 720, 1080, 1440].map((offset) => {
    const absMin = ((boundaryMinutes + offset) % 1440 + 1440) % 1440
    return formatClockByPreference(formatMinutesToHHMM(absMin), timeFormat)
  })
}

function getHourMarks(timeFormat: '12h' | '24h') {
  const hrs = timeFormat === '24h' ? [0, 360, 720, 1080] : [0, 360, 720, 1080]
  return hrs.map((absMin) => ({
    min: absMin,
    label: formatDialHourLabel(absMin / 60, timeFormat),
  }))
}

function clipSegmentsToDay(
  startOffsetMin: number,
  endOffsetMin: number
): Array<{ startMin: number; endMin: number }> {
  if (endOffsetMin <= startOffsetMin) return []
  return normalizeDayClockSegments(startOffsetMin, endOffsetMin)
}

const DayLinesRows: React.FC<{
  rows: TimeDayRow[]
  boundaryMinutes: number
  timeFormat: '12h' | '24h'
  onSelectDay?: (date: string) => void
}> = ({ rows, boundaryMinutes, timeFormat, onSelectDay }) => {
  const ticks = getBoundaryTicks(boundaryMinutes, timeFormat)

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 text-[9px] font-bold text-[var(--color-ink-soft)] pl-11">
        <div className="flex-1 flex justify-between gap-1 overflow-hidden">
          {ticks.map((lbl, idx) => (
            <span key={`${lbl}-${idx}`} className="truncate">
              {lbl}
            </span>
          ))}
        </div>
      </div>

      <div className="space-y-1">
        {rows.map((row) => (
          <button
            key={row.date}
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onSelectDay?.(row.date)
            }}
            className="w-full flex items-center gap-2 group text-left hover:bg-[var(--color-surface)]/70 rounded-lg px-1 py-0.5 transition-colors"
            title={`Day ${row.dayNumber} (${formatDateForUser(row.date)})`}
          >
            <span className="w-9 text-[10px] font-bold text-[var(--color-ink-soft)] group-hover:text-[var(--color-accent)] shrink-0">
              D{row.dayNumber}
            </span>
            <div className="relative flex-1 h-4 rounded-md bg-[var(--color-surface)] border border-[var(--color-line)]/70 overflow-hidden">
              {[25, 50, 75].map((pct) => (
                <div
                  key={pct}
                  style={{ left: `${pct}%` }}
                  className="absolute top-0 bottom-0 w-px bg-[var(--color-line)]/60"
                />
              ))}
              {row.segments.map((seg, idx) =>
                clipSegmentsToDay(seg.startOffsetMin, seg.endOffsetMin).map((clipped, cIdx) => {
                  const leftPct = (clipped.startMin / 1440) * 100
                  const widthPct = Math.max(2, ((clipped.endMin - clipped.startMin) / 1440) * 100)
                  return (
                    <div
                      key={`${seg.qubitId}-${idx}-${cIdx}`}
                      style={{
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                        backgroundColor: getSeriesCssColor(seg.colorIndex),
                      }}
                      className="absolute top-0.5 bottom-0.5 rounded-xs opacity-90"
                    />
                  )
                })
              )}
              {row.points.map((pt, idx) => {
                const normMin = ((pt.offsetMin % 1440) + 1440) % 1440
                const leftPct = Math.max(1, Math.min(97, (normMin / 1440) * 100))
                return (
                  <div
                    key={`pt-${pt.qubitId}-${idx}`}
                    style={{
                      left: `${leftPct}%`,
                      backgroundColor: getSeriesCssColor(pt.colorIndex),
                    }}
                    className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-2 h-2 rounded-full border border-[var(--color-surface)]"
                  />
                )
              })}
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

export const PolarClockVisual: React.FC<PolarClockVisualProps> = ({
  visual,
  mode,
  expanded = false,
  onSelectDay,
}) => {
  const [hiddenQubitIds, setHiddenQubitIds] = useState<string[]>([])
  const [showAllModal, setShowAllModal] = useState(false)
  const [modalHiddenIds, setModalHiddenIds] = useState<string[]>([])
  const [expandedDayDate, setExpandedDayDate] = useState<string | null>(null)

  useBackLayer(showAllModal, () => setShowAllModal(false), { scrollLock: true })
  useBackLayer(Boolean(expandedDayDate), () => setExpandedDayDate(null), { scrollLock: true })

  const hiddenSet = new Set(hiddenQubitIds)
  const modalHiddenSet = new Set(modalHiddenIds)

  const toggleVisibility = (
    qId: string,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setter((prev) => (prev.includes(qId) ? prev.filter((id) => id !== qId) : [...prev, qId]))
  }

  const filterRows = (rows: TimeDayRow[], hide: Set<string>): TimeDayRow[] =>
    hide.size === 0
      ? rows
      : rows.map((r) => ({
          ...r,
          segments: r.segments.filter((s) => !hide.has(s.qubitId)),
          points: r.points.filter((p) => !hide.has(p.qubitId)),
        }))

  if (visual.blocks.length === 0 || visual.days.length === 0) {
    return (
      <div className="py-6 text-center text-xs text-[var(--color-ink-soft)] bg-[var(--color-bg)] rounded-2xl border border-dashed border-[var(--color-line)]">
        Log at least one time entry in this chapter to see your 24h rhythm.
      </div>
    )
  }

  const { boundaryMinutes, timeFormat, blocks, days } = visual
  const boundaryLabel = formatClockByPreference(formatMinutesToHHMM(boundaryMinutes), timeFormat)
  const hourMarks = getHourMarks(timeFormat)

  if (mode === 'day_lines') {
    const visibleRows = filterRows(expanded ? days : days.slice(-7), hiddenSet)
    const modalRows = filterRows(days, modalHiddenSet)

    return (
      <>
        <div className="space-y-2.5">
          <div className="flex flex-wrap gap-1.5">
            {blocks.map((b) => {
              const hidden = hiddenSet.has(b.qubitId)
              return (
                <button
                  key={b.qubitId}
                  type="button"
                  aria-pressed={!hidden}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleVisibility(b.qubitId, setHiddenQubitIds)
                  }}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[10px] font-semibold transition-opacity ${
                    hidden ? 'opacity-45 line-through text-[var(--color-ink-soft)]' : 'text-[var(--color-ink)]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: getSeriesCssColor(b.colorIndex) }}
                  />
                  <span>{b.label}</span>
                </button>
              )
            })}
          </div>

          <div
            onClick={(e) => {
              if (!expanded && days.length > 0) {
                e.stopPropagation()
                setModalHiddenIds([])
                setShowAllModal(true)
              }
            }}
            className="bg-[var(--color-bg)] rounded-2xl p-2.5 border border-[var(--color-line)] space-y-2 cursor-pointer hover:border-[var(--color-accent)]/60 transition-colors"
          >
            <DayLinesRows
              rows={visibleRows}
              boundaryMinutes={boundaryMinutes}
              timeFormat={timeFormat}
              onSelectDay={onSelectDay}
            />
            <div className="flex items-center justify-between text-[10px] text-[var(--color-ink-soft)] pt-1 border-t border-[var(--color-line)]/50">
              <span>
                {expanded ? `All ${days.length} days` : `Last ${visibleRows.length} days`} · starts {boundaryLabel}
              </span>
              {!expanded && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setModalHiddenIds([])
                    setShowAllModal(true)
                  }}
                  className="font-bold text-[var(--color-accent)] hover:underline"
                >
                  All chapter days ({days.length})
                </button>
              )}
            </div>
          </div>
        </div>

        {showAllModal && (
          <div
            onClick={() => setShowAllModal(false)}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              role="dialog"
              aria-modal="true"
              aria-label="All chapter day lines"
              className="w-full max-w-[440px] bg-[var(--color-surface)] border-t-2 sm:border-2 border-[var(--color-line)] rounded-t-3xl sm:rounded-3xl p-5 space-y-3 max-h-[85vh] flex flex-col shadow-2xl"
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-accent)] flex items-center gap-1">
                    <Calendar size={11} /> Current chapter
                  </span>
                  <h3 className="text-base font-extrabold text-[var(--color-ink)]">
                    All day lines ({days.length} days)
                  </h3>
                </div>
                <button
                  type="button"
                  data-icon-id="modal_close"
                  onClick={() => setShowAllModal(false)}
                  aria-label="Close all day lines"
                  className="p-1.5 rounded-full hover:bg-[var(--color-bg)] text-[var(--color-ink-soft)]"
                >
                  <X size={18} />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {blocks.map((b) => {
                  const hidden = modalHiddenSet.has(b.qubitId)
                  return (
                    <button
                      key={b.qubitId}
                      type="button"
                      aria-pressed={!hidden}
                      onClick={() => toggleVisibility(b.qubitId, setModalHiddenIds)}
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[10px] font-semibold ${
                        hidden ? 'opacity-45 line-through text-[var(--color-ink-soft)]' : 'text-[var(--color-ink)]'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: getSeriesCssColor(b.colorIndex) }}
                      />
                      <span>{b.label}</span>
                    </button>
                  )
                })}
              </div>
              <div className="flex-1 overflow-y-auto bg-[var(--color-bg)] rounded-2xl p-3 border border-[var(--color-line)]">
                <DayLinesRows
                  rows={modalRows}
                  boundaryMinutes={boundaryMinutes}
                  timeFormat={timeFormat}
                  onSelectDay={(d) => {
                    setShowAllModal(false)
                    onSelectDay?.(d)
                  }}
                />
              </div>
            </div>
          </div>
        )}
      </>
    )
  }

  // Polar clock view
  const cx = 80
  const cy = 80
  const ringRadius = 52
  const bAngle = clockMinutesToAngleRad(boundaryMinutes)
  const bIn = polarPoint(cx, cy, 40, bAngle)
  const bOut = polarPoint(cx, cy, 65, bAngle)
  const visibleMiniClocks = expanded ? days : days.slice(-12)

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 bg-[var(--color-bg)] rounded-2xl p-3 border border-[var(--color-line)]">
        <svg
          width="148"
          height="148"
          viewBox="0 0 160 160"
          role="img"
          aria-label="24-hour polar clock"
          className="shrink-0"
        >
          <circle
            cx={cx}
            cy={cy}
            r={ringRadius}
            fill="none"
            stroke="var(--color-line)"
            strokeWidth="12"
            strokeOpacity="0.6"
          />
          <circle
            cx={cx}
            cy={cy}
            r={34}
            fill="var(--color-surface)"
            stroke="var(--color-line)"
            strokeWidth="1"
          />
          <line
            x1={bIn.x}
            y1={bIn.y}
            x2={bOut.x}
            y2={bOut.y}
            stroke="var(--color-ink)"
            strokeWidth="1.5"
            strokeDasharray="3 2"
          />
          {hourMarks.map((hm) => {
            const pt = polarPoint(cx, cy, 71, clockMinutesToAngleRad(hm.min))
            return (
              <text
                key={hm.label}
                x={pt.x}
                y={pt.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="8.5"
                fontWeight="700"
                fill="var(--color-ink-soft)"
              >
                {hm.label}
              </text>
            )
          })}
          {blocks
            .filter(
              (b) =>
                !hiddenSet.has(b.qubitId) &&
                b.meanStartOffsetMin !== null &&
                b.meanEndOffsetMin !== null
            )
            .map((b) => {
              const d = describeClockArc(
                cx,
                cy,
                ringRadius,
                b.meanStartOffsetMin!,
                b.meanEndOffsetMin!,
                boundaryMinutes
              )
              if (!d) return null
              return (
                <path
                  key={b.qubitId}
                  d={d}
                  fill="none"
                  stroke={getSeriesCssColor(b.colorIndex)}
                  strokeWidth="12"
                  strokeLinecap="butt"
                  strokeOpacity="0.9"
                />
              )
            })}
          <text
            x={cx}
            y={cy - 3}
            textAnchor="middle"
            fontSize="8.5"
            fontWeight="700"
            fill="var(--color-ink)"
          >
            TYPICAL
          </text>
          <text
            x={cx}
            y={cy + 8}
            textAnchor="middle"
            fontSize="6.5"
            fontWeight="600"
            fill="var(--color-ink-soft)"
          >
            {boundaryLabel}
          </text>
        </svg>

        <div className="flex-1 min-w-0 space-y-1.5">
          {blocks.map((block) => {
            const hidden = hiddenSet.has(block.qubitId)
            const avgStart =
              block.meanStartOffsetMin !== null
                ? formatClockByPreference(
                    formatMinutesToHHMM(boundaryMinutes + block.meanStartOffsetMin),
                    timeFormat
                  )
                : null
            const avgEnd =
              block.meanEndOffsetMin !== null
                ? formatClockByPreference(
                    formatMinutesToHHMM(boundaryMinutes + block.meanEndOffsetMin),
                    timeFormat
                  )
                : null
            return (
              <button
                key={block.qubitId}
                type="button"
                aria-pressed={!hidden}
                onClick={(e) => {
                  e.stopPropagation()
                  toggleVisibility(block.qubitId, setHiddenQubitIds)
                }}
                className={`w-full text-left rounded-lg px-1 py-0.5 hover:bg-[var(--color-surface)] transition-opacity ${
                  hidden ? 'opacity-45' : ''
                }`}
              >
                <div
                  className={`flex items-start gap-1.5 text-[11px] font-bold ${
                    hidden ? 'line-through text-[var(--color-ink-soft)]' : 'text-[var(--color-ink)]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 mt-1"
                    style={{ backgroundColor: getSeriesCssColor(block.colorIndex) }}
                  />
                  <span className="break-words min-w-0">{block.label}</span>
                </div>
                <div className="text-[10px] text-[var(--color-ink-soft)] pl-4">
                  {avgStart && avgEnd ? `${avgStart} – ${avgEnd}` : 'Point logs'}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Per-day mini clocks */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[10px] font-semibold text-[var(--color-ink-soft)]">
          <span>Daily mini clocks (tap to expand)</span>
          <span>{days.length} active days</span>
        </div>
        <div className="grid grid-cols-6 gap-1.5">
          {visibleMiniClocks.map((dc) => (
            <button
              key={dc.date}
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                setExpandedDayDate(dc.date)
              }}
              aria-label={`Expand day ${dc.dayNumber} clock (${formatDateForUser(dc.date)})`}
              className="flex flex-col items-center gap-0.5 p-1 rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] transition-colors"
            >
              <svg width="34" height="34" viewBox="0 0 100 100" aria-hidden="true">
                <circle
                  cx={50}
                  cy={50}
                  r={34}
                  fill="none"
                  stroke="var(--color-line)"
                  strokeWidth="12"
                  strokeOpacity="0.6"
                />
                {dc.segments
                  .filter((s) => !hiddenSet.has(s.qubitId))
                  .map((s, idx) => {
                    const d = describeClockArc(
                      50,
                      50,
                      34,
                      s.startOffsetMin,
                      s.endOffsetMin,
                      boundaryMinutes
                    )
                    if (!d) return null
                    return (
                      <path
                        key={`${s.qubitId}-${idx}`}
                        d={d}
                        fill="none"
                        stroke={getSeriesCssColor(s.colorIndex)}
                        strokeWidth="12"
                        strokeLinecap="butt"
                      />
                    )
                  })}
                {dc.points
                  .filter((p) => !hiddenSet.has(p.qubitId))
                  .map((p, idx) => {
                    const pt = polarPoint(50, 50, 34, clockMinutesToAngleRad(boundaryMinutes + p.offsetMin))
                    return (
                      <circle
                        key={`mini-pt-${idx}`}
                        cx={pt.x}
                        cy={pt.y}
                        r="5.5"
                        fill={getSeriesCssColor(p.colorIndex)}
                      />
                    )
                  })}
              </svg>
              <span className="text-[9px] font-bold text-[var(--color-ink-soft)]">D{dc.dayNumber}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Expanded single-day polar clock sharing hiddenQubitIds toggle state */}
      {expandedDayDate &&
        (() => {
          const dc = days.find((d) => d.date === expandedDayDate)
          if (!dc) return null
          return (
            <div
              onClick={() => setExpandedDayDate(null)}
              className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
            >
              <div
                onClick={(e) => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-label={`Day ${dc.dayNumber} polar clock`}
                className="w-full max-w-[400px] bg-[var(--color-surface)] border-t-2 sm:border-2 border-[var(--color-line)] rounded-t-3xl sm:rounded-3xl p-5 space-y-3 shadow-2xl"
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-accent)]">
                      Day {dc.dayNumber}
                    </span>
                    <h3 className="text-base font-extrabold text-[var(--color-ink)]">
                      {formatDateForUser(dc.date)}
                    </h3>
                  </div>
                  <button
                    type="button"
                    data-icon-id="modal_close"
                    onClick={() => setExpandedDayDate(null)}
                    aria-label="Close day clock"
                    className="p-1.5 rounded-full hover:bg-[var(--color-bg)] text-[var(--color-ink-soft)]"
                  >
                    <X size={18} />
                  </button>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {blocks.map((b) => {
                    const hidden = hiddenSet.has(b.qubitId)
                    return (
                      <button
                        key={b.qubitId}
                        type="button"
                        aria-pressed={!hidden}
                        onClick={() => toggleVisibility(b.qubitId, setHiddenQubitIds)}
                        className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[10px] font-semibold transition-opacity ${
                          hidden
                            ? 'opacity-45 line-through text-[var(--color-ink-soft)]'
                            : 'text-[var(--color-ink)]'
                        }`}
                      >
                        <span
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: getSeriesCssColor(b.colorIndex) }}
                        />
                        <span>{b.label}</span>
                      </button>
                    )
                  })}
                </div>

                <div className="flex justify-center py-2 bg-[var(--color-bg)] rounded-2xl border border-[var(--color-line)]">
                  <svg width="210" height="210" viewBox="0 0 160 160" role="img" aria-label={`Expanded clock for ${formatDateForUser(dc.date)}`}>
                    <circle
                      cx={cx}
                      cy={cy}
                      r={ringRadius}
                      fill="none"
                      stroke="var(--color-line)"
                      strokeWidth="12"
                      strokeOpacity="0.6"
                    />
                    <circle
                      cx={cx}
                      cy={cy}
                      r={34}
                      fill="var(--color-surface)"
                      stroke="var(--color-line)"
                      strokeWidth="1"
                    />
                    <line
                      x1={bIn.x}
                      y1={bIn.y}
                      x2={bOut.x}
                      y2={bOut.y}
                      stroke="var(--color-ink)"
                      strokeWidth="1.5"
                      strokeDasharray="3 2"
                    />
                    {hourMarks.map((hm) => {
                      const pt = polarPoint(cx, cy, 71, clockMinutesToAngleRad(hm.min))
                      return (
                        <text
                          key={hm.label}
                          x={pt.x}
                          y={pt.y}
                          textAnchor="middle"
                          dominantBaseline="central"
                          fontSize="8.5"
                          fontWeight="700"
                          fill="var(--color-ink-soft)"
                        >
                          {hm.label}
                        </text>
                      )
                    })}
                    {dc.segments
                      .filter((s) => !hiddenSet.has(s.qubitId))
                      .map((s, idx) => {
                        const d = describeClockArc(
                          cx,
                          cy,
                          ringRadius,
                          s.startOffsetMin,
                          s.endOffsetMin,
                          boundaryMinutes
                        )
                        if (!d) return null
                        return (
                          <path
                            key={`${s.qubitId}-${idx}`}
                            d={d}
                            fill="none"
                            stroke={getSeriesCssColor(s.colorIndex)}
                            strokeWidth="12"
                            strokeLinecap="butt"
                            strokeOpacity="0.92"
                          />
                        )
                      })}
                    {dc.points
                      .filter((p) => !hiddenSet.has(p.qubitId))
                      .map((p, idx) => {
                        const pt = polarPoint(
                          cx,
                          cy,
                          ringRadius,
                          clockMinutesToAngleRad(boundaryMinutes + p.offsetMin)
                        )
                        return (
                          <circle
                            key={`exp-pt-${idx}`}
                            cx={pt.x}
                            cy={pt.y}
                            r="4.5"
                            fill={getSeriesCssColor(p.colorIndex)}
                            stroke="var(--color-surface)"
                            strokeWidth="1.2"
                          />
                        )
                      })}
                    <text
                      x={cx}
                      y={cy - 2}
                      textAnchor="middle"
                      fontSize="9"
                      fontWeight="700"
                      fill="var(--color-ink)"
                    >
                      D{dc.dayNumber}
                    </text>
                    <text
                      x={cx}
                      y={cy + 9}
                      textAnchor="middle"
                      fontSize="6.5"
                      fontWeight="600"
                      fill="var(--color-ink-soft)"
                    >
                      {boundaryLabel}
                    </text>
                  </svg>
                </div>

                {onSelectDay && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      onClick={() => {
                        const target = dc.date
                        setExpandedDayDate(null)
                        onSelectDay(target)
                      }}
                      className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-accent)]"
                    >
                      Inspect day entries
                    </button>
                  </div>
                )}
              </div>
            </div>
          )
        })()}
    </div>
  )
}
