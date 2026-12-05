import React, { useState } from 'react'
import { X, Calendar } from 'lucide-react'
import type { CompiledDayClock } from '../../core/charts/compiler'
import {
  formatBoundaryAxisTick,
  minutesSinceBoundaryToClock,
  clipIntervalToBoundaryDay,
  type SessionRecord,
  type TypicalPartClockBlock,
} from '../../core/sessions'
import {
  clockMinutesToAngleRad,
  describeClockArc,
  getSeriesStyle,
  polarPoint,
} from './palette'
import { formatDateForUser } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'

interface PolarClockVisualProps {
  mode: 'polar_clock' | 'day_lines'
  boundaryMinutes: number
  timeFormat: '12h' | '24h'
  blocks: TypicalPartClockBlock[]
  dayClocks: CompiledDayClock[]
  expanded?: boolean
  onSelectDay?: (date: string) => void
}

function getHourMarks(timeFormat: '12h' | '24h' = '12h') {
  return timeFormat === '24h'
    ? [
        { min: 0, label: '00' },
        { min: 360, label: '06' },
        { min: 720, label: '12' },
        { min: 1080, label: '18' },
      ]
    : [
        { min: 0, label: '12a' },
        { min: 360, label: '6a' },
        { min: 720, label: '12p' },
        { min: 1080, label: '6p' },
      ]
}

function arcWithMinVisibility(
  cx: number,
  cy: number,
  radius: number,
  startMin: number,
  endMin: number,
  boundaryMinutes: number
): string {
  const adjustedEnd = endMin - startMin < 10 ? startMin + 10 : endMin
  return describeClockArc(cx, cy, radius, startMin, adjustedEnd, boundaryMinutes)
}

export const SingleDayPolarClock: React.FC<{
  sessions: SessionRecord[]
  partColorMap: Map<string, number>
  boundaryMinutes: number
  timeFormat?: '12h' | '24h'
  size?: number
  label?: string
}> = ({ sessions, partColorMap, boundaryMinutes, timeFormat = '12h', size = 140, label }) => {
  const hourMarks = getHourMarks(timeFormat)
  const cx = 50
  const cy = 50
  const ringRadius = 34
  const boundaryAngle = clockMinutesToAngleRad(boundaryMinutes)
  const bOuter = polarPoint(cx, cy, 42, boundaryAngle)
  const bInner = polarPoint(cx, cy, 24, boundaryAngle)

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      role="img"
      aria-label={label ? `Sessions clock for ${label}` : '24-hour clock'}
      className="shrink-0"
    >
      <circle
        cx={cx}
        cy={cy}
        r={ringRadius}
        fill="none"
        stroke="var(--color-line)"
        strokeWidth="8"
      />
      <line
        x1={bInner.x}
        y1={bInner.y}
        x2={bOuter.x}
        y2={bOuter.y}
        stroke="var(--color-ink-soft)"
        strokeWidth="1.2"
        strokeDasharray="2 2"
      />
      {hourMarks.map((hm) => {
        const ang = clockMinutesToAngleRad(hm.min)
        const p = polarPoint(cx, cy, 45.5, ang)
        return (
          <text
            key={hm.label}
            x={p.x}
            y={p.y}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize="6.5"
            fontWeight="700"
            fill="var(--color-ink-soft)"
          >
            {hm.label}
          </text>
        )
      })}
      {sessions.map((s) => {
        const cIdx = partColorMap.get(s.partId) ?? 0
        const style = getSeriesStyle(cIdx)
        const arcs = clipIntervalToBoundaryDay(s.startMinutes, s.endMinutes)
        return arcs.map((arc, idx) => {
          const d = arcWithMinVisibility(
            cx,
            cy,
            ringRadius,
            arc.startMin,
            arc.endMin,
            boundaryMinutes
          )
          if (!d) return null
          return (
            <path
              key={`${s.id}-${idx}`}
              d={d}
              fill="none"
              stroke={style.color}
              strokeWidth="8"
              strokeLinecap="butt"
              strokeOpacity="0.9"
            />
          )
        })
      })}
    </svg>
  )
}

const DayLinesRows: React.FC<{
  rows: CompiledDayClock[]
  partColorMap: Map<string, number>
  boundaryMinutes: number
  timeFormat: '12h' | '24h'
  onSelectDay?: (date: string) => void
}> = ({ rows, partColorMap, boundaryMinutes, timeFormat, onSelectDay }) => {
  const ticks = [0, 360, 720, 1080, 1440]

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2 text-[9px] font-bold text-[var(--color-ink-soft)] pl-11">
        <div className="flex-1 flex justify-between">
          {ticks.map((t, i) => (
            <span key={`${t}-${i}`}>
              {formatBoundaryAxisTick(t, boundaryMinutes, timeFormat)}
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
            title={`Day ${row.dayNumber} (${formatDateForUser(row.date)}) — tap to inspect`}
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
              {row.sessions.map((s) => {
                const cIdx = partColorMap.get(s.partId) ?? 0
                const st = getSeriesStyle(cIdx)
                const clipped = clipIntervalToBoundaryDay(s.startMinutes, s.endMinutes)
                return clipped.map((seg, idx) => {
                  const leftPct = (seg.startMin / 1440) * 100
                  const widthPct = Math.max(2, ((seg.endMin - seg.startMin) / 1440) * 100)
                  return (
                    <div
                      key={`${s.id}-${idx}`}
                      style={{
                        left: `${leftPct}%`,
                        width: `${widthPct}%`,
                        backgroundColor: st.color,
                      }}
                      className="absolute top-0.5 bottom-0.5 rounded-xs opacity-90"
                    />
                  )
                })
              })}
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

export const PolarClockVisual: React.FC<PolarClockVisualProps> = ({
  mode,
  boundaryMinutes,
  timeFormat,
  blocks,
  dayClocks,
  expanded = false,
  onSelectDay,
}) => {
  const [showAllDayLinesModal, setShowAllDayLinesModal] = useState(false)
  const [hiddenPartIds, setHiddenPartIds] = useState<string[]>([])
  const [modalHiddenPartIds, setModalHiddenPartIds] = useState<string[]>([])
  useBackLayer(showAllDayLinesModal, () => setShowAllDayLinesModal(false), {
    scrollLock: true,
  })

  const hiddenSet = new Set(hiddenPartIds)
  const modalHiddenSet = new Set(modalHiddenPartIds)

  const toggleVisibility = (
    partId: string,
    setter: React.Dispatch<React.SetStateAction<string[]>>
  ) => {
    setter((prev) =>
      prev.includes(partId) ? prev.filter((id) => id !== partId) : [...prev, partId]
    )
  }

  const filterRowsByHidden = (
    rows: CompiledDayClock[],
    hidden: Set<string>
  ): CompiledDayClock[] =>
    hidden.size === 0
      ? rows
      : rows.map((row) => ({
          ...row,
          sessions: row.sessions.filter((s) => !hidden.has(s.partId)),
        }))

  const closeAllDayLinesModal = () => {
    setShowAllDayLinesModal(false)
    setModalHiddenPartIds([])
  }

  const partColorMap = new Map<string, number>()
  blocks.forEach((b) => partColorMap.set(b.partId, b.colorIndex))

  if (blocks.length === 0 || dayClocks.length === 0) {
    return (
      <div className="py-8 text-center text-xs text-[var(--color-ink-soft)] bg-[var(--color-bg)] rounded-2xl border border-dashed border-[var(--color-line)]">
        Log at least one time-range session in this chapter to see your 24h rhythm.
      </div>
    )
  }

  const hourMarks = getHourMarks(timeFormat)
  const boundaryTickLabel = minutesSinceBoundaryToClock(0, boundaryMinutes, timeFormat)

  if (mode === 'day_lines') {
    const visibleRows = filterRowsByHidden(expanded ? dayClocks : dayClocks.slice(-7), hiddenSet)
    const modalVisibleRows = filterRowsByHidden(dayClocks, modalHiddenSet)

    return (
      <>
        <div className="space-y-3">
          {/* Interactive Temporary Legend */}
          <div className="flex flex-wrap gap-2">
            {blocks.map((b) => {
              const st = getSeriesStyle(b.colorIndex)
              const isHidden = hiddenSet.has(b.partId)
              return (
                <button
                  key={b.partId}
                  type="button"
                  aria-pressed={!isHidden}
                  onClick={(e) => {
                    e.stopPropagation()
                    toggleVisibility(b.partId, setHiddenPartIds)
                  }}
                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[10px] font-semibold transition-opacity ${
                    isHidden ? 'opacity-45 line-through text-[var(--color-ink-soft)]' : 'text-[var(--color-ink)]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: st.color }}
                  />
                  <span>{b.questionLabel}</span>
                </button>
              )
            })}
          </div>

          {/* 24h Day-lines grid showing last 7 active days */}
          <div
            onClick={(e) => {
              if (!expanded && dayClocks.length > 0) {
                e.stopPropagation()
                setModalHiddenPartIds([])
                setShowAllDayLinesModal(true)
              }
            }}
            className={`bg-[var(--color-bg)] rounded-2xl p-2.5 border border-[var(--color-line)] space-y-2 ${
              !expanded ? 'cursor-pointer hover:border-[var(--color-accent)]/60 transition-colors' : ''
            }`}
          >
            <DayLinesRows
              rows={visibleRows}
              partColorMap={partColorMap}
              boundaryMinutes={boundaryMinutes}
              timeFormat={timeFormat}
              onSelectDay={onSelectDay}
            />

            <div className="flex items-center justify-between text-[10px] text-[var(--color-ink-soft)] pt-1 border-t border-[var(--color-line)]/50">
              <span>
                {expanded ? `All ${dayClocks.length} days` : `Last ${visibleRows.length} days`} •{' '}
                start {boundaryTickLabel}
              </span>
              {!expanded && (
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    setModalHiddenPartIds([])
                    setShowAllDayLinesModal(true)
                  }}
                  className="font-bold text-[var(--color-accent)] hover:underline"
                >
                  All chapter days ({dayClocks.length})
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Scrollable popup with ALL days of the chapter */}
        {showAllDayLinesModal && (
          <div
            onClick={(e) => {
              e.stopPropagation()
              closeAllDayLinesModal()
            }}
            className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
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
                    All day lines ({dayClocks.length} days)
                  </h3>
                </div>
                <button
                  type="button"
                  data-icon-id="modal_close"
                  onClick={closeAllDayLinesModal}
                  aria-label="Close all day lines"
                  className="p-1.5 rounded-full hover:bg-[var(--color-bg)] text-[var(--color-ink-soft)]"
                >
                  <X size={18} />
                </button>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {blocks.map((b) => {
                  const st = getSeriesStyle(b.colorIndex)
                  const isHidden = modalHiddenSet.has(b.partId)
                  return (
                    <button
                      key={b.partId}
                      type="button"
                      aria-pressed={!isHidden}
                      onClick={() => toggleVisibility(b.partId, setModalHiddenPartIds)}
                      className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[10px] font-semibold transition-opacity ${
                        isHidden ? 'opacity-45 line-through text-[var(--color-ink-soft)]' : 'text-[var(--color-ink)]'
                      }`}
                    >
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: st.color }}
                      />
                      <span>{b.questionLabel}</span>
                    </button>
                  )
                })}
              </div>

              <div className="flex-1 overflow-y-auto bg-[var(--color-bg)] rounded-2xl p-3 border border-[var(--color-line)]">
                <DayLinesRows
                  rows={modalVisibleRows}
                  partColorMap={partColorMap}
                  boundaryMinutes={boundaryMinutes}
                  timeFormat={timeFormat}
                  onSelectDay={(d) => {
                    onSelectDay?.(d)
                  }}
                />
              </div>

              <button
                type="button"
                onClick={closeAllDayLinesModal}
                className="w-full py-2.5 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)]"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    )
  }

  // Polar clock view: ONE segmented circular ring (non-overlapping colored arcs) + mini clocks grid
  const cx = 80
  const cy = 80
  const ringRadius = 56
  const boundaryAngle = clockMinutesToAngleRad(boundaryMinutes)
  const bIn = polarPoint(cx, cy, 44, boundaryAngle)
  const bOut = polarPoint(cx, cy, 67, boundaryAngle)
  const visibleMiniClocks = expanded ? dayClocks : dayClocks.slice(-12)

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-3 bg-[var(--color-bg)] rounded-2xl p-3 border border-[var(--color-line)]">
        {/* Typical day single-ring 24h polar clock */}
        <svg
          width="136"
          height="136"
          viewBox="0 0 160 160"
          role="img"
          aria-label="Typical day 24-hour polar clock"
          className="shrink-0"
        >
          {/* Base unfilled 24h ring */}
          <circle
            cx={cx}
            cy={cy}
            r={ringRadius}
            fill="none"
            stroke="var(--color-line)"
            strokeWidth="12"
            strokeOpacity="0.65"
          />
          {/* Subtle inner guide circle */}
          <circle
            cx={cx}
            cy={cy}
            r={44}
            fill="var(--color-surface)"
            stroke="var(--color-line)"
            strokeWidth="1"
          />
          {/* Day boundary marker */}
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
            const ang = clockMinutesToAngleRad(hm.min)
            const pt = polarPoint(cx, cy, 72.5, ang)
            return (
              <text
                key={hm.label}
                x={pt.x}
                y={pt.y}
                textAnchor="middle"
                dominantBaseline="central"
                fontSize="9.5"
                fontWeight="700"
                fill="var(--color-ink)"
              >
                {hm.label}
              </text>
            )
          })}

          {/* All visible part segments share the exact same single circle ring */}
          {blocks
            .filter((block) => !hiddenSet.has(block.partId))
            .map((block) => {
              const st = getSeriesStyle(block.colorIndex)
              return block.typicalArcs.map((arc, aIdx) => {
              const d = arcWithMinVisibility(
                cx,
                cy,
                ringRadius,
                arc.startMin,
                arc.endMin,
                boundaryMinutes
              )
              if (!d) return null
              return (
                <path
                  key={`${block.partId}-${aIdx}`}
                  d={d}
                  fill="none"
                  stroke={st.color}
                  strokeWidth="12"
                  strokeLinecap="butt"
                  strokeOpacity="0.9"
                />
              )
            })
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
            fontSize="7"
            fontWeight="600"
            fill="var(--color-ink-soft)"
          >
            start {boundaryTickLabel}
          </text>
        </svg>

        {/* Interactive Temporary Legend with average windows */}
        <div className="flex-1 min-w-0 space-y-1.5">
          {blocks.map((block) => {
            const st = getSeriesStyle(block.colorIndex)
            const isHidden = hiddenSet.has(block.partId)
            const avgStart = minutesSinceBoundaryToClock(
              block.meanStartMinutes,
              boundaryMinutes,
              timeFormat
            )
            const avgEnd = minutesSinceBoundaryToClock(
              block.meanEndMinutes,
              boundaryMinutes,
              timeFormat
            )
            return (
              <button
                key={block.partId}
                type="button"
                aria-pressed={!isHidden}
                onClick={(e) => {
                  e.stopPropagation()
                  toggleVisibility(block.partId, setHiddenPartIds)
                }}
                className={`w-full text-left space-y-0.5 rounded-lg px-1 py-0.5 hover:bg-[var(--color-surface)] transition-opacity ${
                  isHidden ? 'opacity-45' : ''
                }`}
              >
                <div
                  className={`flex items-start gap-1.5 text-[11px] font-bold ${
                    isHidden ? 'line-through text-[var(--color-ink-soft)]' : 'text-[var(--color-ink)]'
                  }`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0 mt-1"
                    style={{ backgroundColor: st.color }}
                  />
                  <span className="break-words min-w-0">{block.questionLabel}</span>
                </div>
                <div className="text-[10px] text-[var(--color-ink-soft)] pl-4 break-words">
                  {avgStart} – {avgEnd}
                </div>
              </button>
            )
          })}
        </div>
      </div>

      {/* Per-day mini clocks grid (single ring per mini clock) */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[10px] font-semibold text-[var(--color-ink-soft)]">
          <span>Daily mini clocks (tap to inspect)</span>
          <span>{dayClocks.length} active days</span>
        </div>
        <div className="grid grid-cols-6 gap-1.5">
          {visibleMiniClocks.map((dc) => (
            <button
              key={dc.date}
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                onSelectDay?.(dc.date)
              }}
              aria-label={`Inspect day ${dc.dayNumber} (${formatDateForUser(dc.date)}) sessions`}
              className="flex flex-col items-center gap-0.5 p-1 rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] transition-colors"
            >
              <svg width="36" height="36" viewBox="0 0 100 100" aria-hidden="true">
                <circle
                  cx={50}
                  cy={50}
                  r={34}
                  fill="none"
                  stroke="var(--color-line)"
                  strokeWidth="12"
                  strokeOpacity="0.6"
                />
                {dc.sessions
                  .filter((s) => !hiddenSet.has(s.partId))
                  .map((s) => {
                  const cIdx = partColorMap.get(s.partId) ?? 0
                  const st = getSeriesStyle(cIdx)
                  const arcs = clipIntervalToBoundaryDay(s.startMinutes, s.endMinutes)
                  return arcs.map((arc, idx) => {
                    const d = arcWithMinVisibility(
                      50,
                      50,
                      34,
                      arc.startMin,
                      arc.endMin,
                      boundaryMinutes
                    )
                    if (!d) return null
                    return (
                      <path
                        key={`${s.id}-${idx}`}
                        d={d}
                        fill="none"
                        stroke={st.color}
                        strokeWidth="12"
                        strokeLinecap="butt"
                        strokeOpacity="0.92"
                      />
                    )
                  })
                })}
              </svg>
              <span className="text-[9px] font-bold text-[var(--color-ink-soft)]">
                D{dc.dayNumber}
              </span>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
