import React, { useEffect, useRef, useState } from 'react'
import { Clock, Play, Square, X } from 'lucide-react'
import type { TimeQubitConfig } from '../../data/types'
import {
  DEFAULT_TIME_ANCHOR,
  DIAL_SNAP_MINUTES,
  addMinutesToLocalDateTime,
  applyDayToTimeValue,
  applyDurationToTimeValue,
  applyNowToTimeValue,
  clockwiseMinutes,
  deriveTimeValue,
  diffLocalDateTimeMinutes,
  formatClockByPreference,
  formatDialHourLabel,
  formatDuration,
  formatLocalDateTimeDisplay,
  formatMinutesToHHMM,
  formatTimeValueDisplay,
  getAllowedTimeDates,
  getWeekdayAbbrevForDate,
  parseDuration,
  parseHHMMToMinutes,
  parseLocalDateTime,
  resolvePicks,
  snapClockMinutes,
  updateRangeEnd,
  updateRangeStart,
  type TimeAnchor,
  type TimeValue,
} from '../../core/timeValue'
import { logicalDateFromBoundary } from '../../core/logicalDay'
import { triggerHapticIfEnabled } from '../../core/settings'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'

interface TimeRangeWidgetProps {
  label: string
  value?: TimeValue | null
  config?: TimeQubitConfig
  date?: string
  onChange: (val: TimeValue | null) => void
  disabled?: boolean
  isCore?: boolean
  isPulsing?: boolean
  dimmedPlaceholder?: string
}

const DIAL_SIZE = 260
const DIAL_CENTER = 130
const DIAL_RADIUS = 92
const DIAL_STROKE = 22
const HOUR_MARKS = Array.from({ length: 24 }, (_, i) => i)

function minutesToPoint(minute: number, radius: number): { x: number; y: number } {
  const norm = ((minute % 1440) + 1440) % 1440
  const theta = (norm / 1440) * Math.PI * 2
  return {
    x: DIAL_CENTER + radius * Math.sin(theta),
    y: DIAL_CENTER - radius * Math.cos(theta),
  }
}

function buildClockwiseArcPath(startMin: number, endMin: number, radius: number): string {
  const span = clockwiseMinutes(startMin, endMin)
  if (span <= 0) return ''
  if (span >= 1439) {
    const p1 = minutesToPoint(startMin, radius)
    const pMid = minutesToPoint(startMin + 720, radius)
    const p2 = minutesToPoint(endMin, radius)
    return `M ${p1.x} ${p1.y} A ${radius} ${radius} 0 0 1 ${pMid.x} ${pMid.y} A ${radius} ${radius} 0 0 1 ${p2.x} ${p2.y}`
  }
  const p1 = minutesToPoint(startMin, radius)
  const p2 = minutesToPoint(endMin, radius)
  const largeArc = span > 720 ? 1 : 0
  return `M ${p1.x} ${p1.y} A ${radius} ${radius} 0 ${largeArc} 1 ${p2.x} ${p2.y}`
}

function angularDistanceMin(a: number, b: number): number {
  const diff = Math.abs((((a - b) % 1440) + 1440) % 1440)
  return Math.min(diff, 1440 - diff)
}

function formatHourLabel(hour: number, timeFormat: '12h' | '24h'): string {
  return formatDialHourLabel(hour, timeFormat)
}

interface TimeDialModalProps {
  isOpen: boolean
  label: string
  entryDate: string
  dayStartMin: number
  anchor: TimeAnchor
  timeFormat: '12h' | '24h'
  canUseNow: boolean
  initialValue: TimeValue | null | undefined
  onCommit: (val: TimeValue | null) => void
  onClose: () => void
}

const TimeDialModal: React.FC<TimeDialModalProps> = ({
  isOpen,
  label,
  entryDate,
  dayStartMin,
  anchor,
  timeFormat,
  canUseNow,
  initialValue,
  onCommit,
  onClose,
}) => {
  const [draft, setDraft] = useState<TimeValue | null>(() => {
    const d = deriveTimeValue(initialValue)
    if (d.shape === 'empty') return null
    if (d.shape === 'point') return { start: d.start }
    if (d.shape === 'range') return { start: d.start, end: d.end }
    return { durationMin: d.durationMin }
  })
  const [durText, setDurText] = useState<string>(() => {
    const d = deriveTimeValue(initialValue)
    return d.durationMin ? formatDuration(d.durationMin) : ''
  })
  const [durInvalid, setDurInvalid] = useState(false)
  const [editingClock, setEditingClock] = useState<'start' | 'end' | null>(null)
  const [exactInput, setExactInput] = useState('')
  const [showExactRow, setShowExactRow] = useState(false)
  const draggingHandleRef = useRef<'start' | 'end' | null>(null)
  const svgRef = useRef<SVGSVGElement | null>(null)

  const commitDraftAndClose = () => {
    let nextDraft = draft
    if (durText.trim()) {
      const parsedDur = parseDuration(durText)
      const currentDerived = deriveTimeValue(nextDraft)
      if (parsedDur !== null && currentDerived.durationMin !== parsedDur) {
        nextDraft = applyDurationToTimeValue(nextDraft, parsedDur)
      }
    }
    onCommit(nextDraft)
    onClose()
  }

  useBackLayer(isOpen, commitDraftAndClose, { scrollLock: true })

  if (!isOpen) return null

  const derived = deriveTimeValue(draft)
  const startParsed = parseLocalDateTime(derived.start)
  const endParsed = parseLocalDateTime(derived.end)
  const startMin = startParsed?.clockMin ?? null
  const endMin = endParsed?.clockMin ?? null

  const syncDraft = (next: TimeValue | null) => {
    setDraft(next)
    const nextDerived = deriveTimeValue(next)
    setDurText(nextDerived.durationMin ? formatDuration(nextDerived.durationMin) : '')
    setDurInvalid(false)
  }

  const pointerToSnappedMin = (clientX: number, clientY: number): number => {
    const svg = svgRef.current
    if (!svg) return 0
    const rect = svg.getBoundingClientRect()
    if (rect.width <= 0 || rect.height <= 0) return 0
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    const dx = clientX - cx
    const dy = clientY - cy
    let theta = Math.atan2(dx, -dy)
    if (theta < 0) theta += Math.PI * 2
    const rawMin = Math.round((theta / (Math.PI * 2)) * 1440)
    return snapClockMinutes(rawMin, DIAL_SNAP_MINUTES)
  }

  const applyHandlePick = (target: 'start' | 'end', pickedMin: number) => {
    if (target === 'start') {
      if (derived.shape === 'range' && derived.end) {
        syncDraft(updateRangeStart(pickedMin, derived.end))
      } else if (derived.shape === 'duration' && derived.durationMin !== undefined) {
        const pt = resolvePicks(entryDate, dayStartMin, { start: pickedMin }, anchor)
        syncDraft({
          start: pt.start!,
          end: addMinutesToLocalDateTime(pt.start!, derived.durationMin),
        })
      } else {
        syncDraft(resolvePicks(entryDate, dayStartMin, { start: pickedMin }, anchor))
      }
      return
    }
    if (derived.start) {
      if (derived.shape === 'range') {
        syncDraft(updateRangeEnd(derived.start, pickedMin))
      } else {
        syncDraft(
          resolvePicks(
            entryDate,
            dayStartMin,
            { start: startParsed!.clockMin, end: pickedMin },
            anchor
          )
        )
      }
    }
  }

  const handleDialPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    const picked = pointerToSnappedMin(e.clientX, e.clientY)
    try {
      e.currentTarget.setPointerCapture(e.pointerId)
    } catch {
      // ignore in synthetic environments
    }

    if (startMin !== null && endMin !== null) {
      const ds = angularDistanceMin(picked, startMin)
      const de = angularDistanceMin(picked, endMin)
      if (ds <= 40 || de <= 40) {
        const which: 'start' | 'end' = ds <= de ? 'start' : 'end'
        draggingHandleRef.current = which
        applyHandlePick(which, picked)
      }
      return
    }

    if (startMin !== null) {
      const ds = angularDistanceMin(picked, startMin)
      if (ds <= 35) {
        draggingHandleRef.current = 'start'
        applyHandlePick('start', picked)
      } else {
        draggingHandleRef.current = 'end'
        applyHandlePick('end', picked)
      }
      return
    }

    draggingHandleRef.current = 'start'
    applyHandlePick('start', picked)
  }

  const handleDialPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const active = draggingHandleRef.current
    if (!active) return
    const picked = pointerToSnappedMin(e.clientX, e.clientY)
    applyHandlePick(active, picked)
  }

  const handleDialPointerUp = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingHandleRef.current) return
    try {
      e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // ignore
    }
    draggingHandleRef.current = null
  }

  const nudgeHandle = (target: 'start' | 'end', delta: number) => {
    if (target === 'start' && startMin !== null) {
      applyHandlePick('start', (startMin + delta + 1440) % 1440)
    } else if (target === 'end' && endMin !== null) {
      applyHandlePick('end', (endMin + delta + 1440) % 1440)
    }
  }

  const handleNow = () => {
    if (!canUseNow) return
    triggerHapticIfEnabled(15, 'medium')
    const next = applyNowToTimeValue(draft, entryDate, anchor, new Date(), dayStartMin)
    if (next) syncDraft(next)
  }

  const handleDurationChange = (text: string) => {
    setDurText(text)
    if (!text.trim()) {
      setDurInvalid(false)
      return
    }
    setDurInvalid(parseDuration(text) === null)
  }

  const commitDurationInput = () => {
    const trimmed = durText.trim()
    if (!trimmed) {
      setDurInvalid(false)
      if (derived.shape === 'duration') {
        syncDraft(null)
      }
      return
    }
    const mins = parseDuration(trimmed)
    if (mins === null) {
      setDurInvalid(true)
      return
    }
    const next = applyDurationToTimeValue(draft, mins)
    setDraft(next)
    setDurText(formatDuration(mins))
    setDurInvalid(false)
  }

  const openExactEditor = (which: 'start' | 'end') => {
    setEditingClock(which)
    setShowExactRow(true)
    const fallback = which === 'start' ? startParsed?.hhmm : endParsed?.hhmm
    setExactInput(fallback || '09:00')
  }

  const allowedDates = getAllowedTimeDates(entryDate)
  const allowedDateSet = new Set(allowedDates)

  const applyExactClock = (which: 'start' | 'end', hhmmVal: string) => {
    const mins = parseHHMMToMinutes(hhmmVal)
    if (mins === null) return
    const hhmm = formatMinutesToHHMM(mins)
    if (which === 'end') {
      if (derived.start) {
        syncDraft(updateRangeEnd(derived.start, mins))
        return
      }
      applyHandlePick('start', mins)
      return
    }
    if (derived.shape === 'point' && startParsed) {
      syncDraft({ start: `${startParsed.date}T${hhmm}` })
      return
    }
    if (derived.shape === 'range' && derived.end) {
      const candidate = updateRangeStart(mins, derived.end)
      const candStart = parseLocalDateTime(candidate.start)
      if (candStart && allowedDateSet.has(candStart.date)) {
        syncDraft(candidate)
        return
      }
      if (startParsed) {
        const directStart = `${startParsed.date}T${hhmm}`
        const directDiff = diffLocalDateTimeMinutes(directStart, derived.end)
        if (directDiff !== null && directDiff >= 1 && directDiff <= 1439) {
          syncDraft({ start: directStart, end: derived.end })
          return
        }
        syncDraft(updateRangeEnd(directStart, endParsed?.clockMin ?? mins))
        return
      }
    }
    applyHandlePick('start', mins)
  }

  const previewParsedDur = durText.trim() ? parseDuration(durText) : null
  const arcPath =
    startMin !== null && endMin !== null
      ? buildClockwiseArcPath(startMin, endMin, DIAL_RADIUS)
      : ''
  const startPt = startMin !== null ? minutesToPoint(startMin, DIAL_RADIUS) : null
  const endPt = endMin !== null ? minutesToPoint(endMin, DIAL_RADIUS) : null

    return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-ink)]/50 backdrop-blur-sm p-3"
      role="dialog"
      aria-modal="true"
      aria-label={`${label} dial`}
      onClick={(e) => {
        if (e.target === e.currentTarget) commitDraftAndClose()
      }}
    >
      <div className="w-full max-w-sm rounded-[var(--radius-l)] bg-[var(--color-surface)] border border-[var(--color-line)] shadow-2xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-sm font-bold text-[var(--color-ink)] break-words whitespace-normal">
            {label}
          </h4>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={commitDraftAndClose}
            aria-label="Close time dial"
            className="p-1.5 rounded-lg text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
          >
            <X size={16} />
          </button>
        </div>

        <div className="relative mx-auto w-[260px] h-[260px] select-none touch-none">
          <svg
            ref={svgRef}
            width={DIAL_SIZE}
            height={DIAL_SIZE}
            viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}
            onPointerDown={handleDialPointerDown}
            onPointerMove={handleDialPointerMove}
            onPointerUp={handleDialPointerUp}
            onPointerCancel={handleDialPointerUp}
            className="w-full h-full cursor-pointer"
            aria-label="24-hour time dial"
          >
            {/* Base ring */}
            <circle
              cx={DIAL_CENTER}
              cy={DIAL_CENTER}
              r={DIAL_RADIUS}
              fill="none"
              stroke="var(--color-line)"
              strokeWidth={DIAL_STROKE}
              opacity={0.45}
            />

            {/* Hour ticks */}
            {HOUR_MARKS.map((h) => {
              const inner = minutesToPoint(h * 60, DIAL_RADIUS - DIAL_STROKE / 2 - 2)
              const outer = minutesToPoint(h * 60, DIAL_RADIUS + DIAL_STROKE / 2 + 2)
              const isMajor = h % 3 === 0
              const lblPos = minutesToPoint(h * 60, DIAL_RADIUS + DIAL_STROKE / 2 + 16)
              return (
                <g key={h}>
                  <line
                    x1={inner.x}
                    y1={inner.y}
                    x2={outer.x}
                    y2={outer.y}
                    stroke="var(--color-ink-soft)"
                    strokeWidth={isMajor ? 1.8 : 0.9}
                    opacity={isMajor ? 0.7 : 0.35}
                  />
                  {isMajor && (
                    <text
                      x={lblPos.x}
                      y={lblPos.y}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={h % 6 === 0 ? 10 : 8.5}
                      fontWeight={h % 6 === 0 ? 700 : 500}
                      fill="var(--color-ink-soft)"
                    >
                      {formatHourLabel(h, timeFormat)}
                    </text>
                  )}
                </g>
              )
            })}

            {/* Clockwise range band */}
            {arcPath && (
              <path
                d={arcPath}
                fill="none"
                stroke="var(--color-accent)"
                strokeWidth={DIAL_STROKE}
                strokeLinecap="round"
                opacity={0.85}
              />
            )}

            {/* Start handle: filled with start icon */}
            {startPt && (
              <g
                role="slider"
                tabIndex={0}
                aria-label="Start handle"
                aria-valuemin={0}
                aria-valuemax={1439}
                aria-valuenow={startMin ?? 0}
                aria-valuetext={derived.start ? formatLocalDateTimeDisplay(derived.start, timeFormat, true) : undefined}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                    e.preventDefault()
                    nudgeHandle('start', DIAL_SNAP_MINUTES)
                  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                    e.preventDefault()
                    nudgeHandle('start', -DIAL_SNAP_MINUTES)
                  }
                }}
                className="cursor-grab active:cursor-grabbing focus:outline-none"
              >
                <circle
                  cx={startPt.x}
                  cy={startPt.y}
                  r={12}
                  fill="var(--color-accent)"
                  stroke="var(--color-surface)"
                  strokeWidth={2}
                />
                <polygon
                  points={`${startPt.x - 2.5},${startPt.y - 4} ${startPt.x + 4},${startPt.y} ${startPt.x - 2.5},${startPt.y + 4}`}
                  fill="var(--color-on-accent, var(--color-surface))"
                />
              </g>
            )}

            {/* End handle: outlined with end icon */}
            {endPt && (
              <g
                role="slider"
                tabIndex={0}
                aria-label="End handle"
                aria-valuemin={0}
                aria-valuemax={1439}
                aria-valuenow={endMin ?? 0}
                aria-valuetext={derived.end ? formatLocalDateTimeDisplay(derived.end, timeFormat, true) : undefined}
                onKeyDown={(e) => {
                  if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
                    e.preventDefault()
                    nudgeHandle('end', DIAL_SNAP_MINUTES)
                  } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
                    e.preventDefault()
                    nudgeHandle('end', -DIAL_SNAP_MINUTES)
                  }
                }}
                className="cursor-grab active:cursor-grabbing focus:outline-none"
              >
                <circle
                  cx={endPt.x}
                  cy={endPt.y}
                  r={12}
                  fill="var(--color-surface)"
                  stroke="var(--color-accent)"
                  strokeWidth={3}
                />
                <rect
                  x={endPt.x - 3.5}
                  y={endPt.y - 3.5}
                  width={7}
                  height={7}
                  rx={1}
                  fill="var(--color-accent)"
                />
              </g>
            )}
          </svg>

          {/* Centre readouts */}
          <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-12 text-center">
            <button
              type="button"
              onClick={() => openExactEditor('start')}
              aria-label="Edit exact start time"
              className="pointer-events-auto flex items-center justify-center gap-1 rounded-lg px-2 py-0.5 text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-bg)]/80"
            >
              <Play size={10} className="fill-current text-[var(--color-accent)] shrink-0" />
              <span>
                {derived.start
                  ? formatLocalDateTimeDisplay(derived.start, timeFormat, true)
                  : '--'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => openExactEditor('end')}
              aria-label="Edit exact end time"
              className="pointer-events-auto flex items-center justify-center gap-1 rounded-lg px-2 py-0.5 text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-bg)]/80"
            >
              <Square size={10} className="text-[var(--color-accent)] shrink-0" />
              <span>
                {derived.end ? formatLocalDateTimeDisplay(derived.end, timeFormat, true) : '--'}
              </span>
            </button>
          </div>
        </div>

        {/* Exact HH:mm & day toggle/inputs */}
        <div className="space-y-2 text-[11px]">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                if (!showExactRow) {
                  openExactEditor(editingClock ?? 'start')
                } else {
                  setShowExactRow(false)
                }
              }}
              className="font-semibold text-[var(--color-accent)] hover:underline"
            >
              {showExactRow ? 'Hide exact time' : 'Type exact time'}
            </button>
            {showExactRow && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => openExactEditor('start')}
                  className={`px-2 py-0.5 rounded border text-[10px] font-bold ${
                    editingClock === 'start'
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 text-[var(--color-ink)]'
                      : 'border-[var(--color-line)] text-[var(--color-ink-soft)]'
                  }`}
                >
                  Start
                </button>
                <button
                  type="button"
                  onClick={() => openExactEditor('end')}
                  disabled={startMin === null}
                  className={`px-2 py-0.5 rounded border text-[10px] font-bold disabled:opacity-40 ${
                    editingClock === 'end'
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 text-[var(--color-ink)]'
                      : 'border-[var(--color-line)] text-[var(--color-ink-soft)]'
                  }`}
                >
                  End
                </button>
                <input
                  type="time"
                  aria-label={editingClock === 'end' ? 'Exact end time' : 'Exact start time'}
                  value={exactInput}
                  onChange={(e) => {
                    setExactInput(e.target.value)
                    applyExactClock(editingClock ?? 'start', e.target.value)
                  }}
                  className="rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-0.5 text-xs font-semibold text-[var(--color-ink)]"
                />
              </div>
            )}
          </div>
          {showExactRow && (
            <div className="flex items-center justify-between gap-2">
              <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                Day ({editingClock === 'end' ? 'End' : 'Start'})
              </span>
              <div
                className="flex items-center gap-1"
                role="group"
                aria-label={`Select ${editingClock === 'end' ? 'end' : 'start'} day`}
              >
                {allowedDates.map((d) => {
                  const target = editingClock ?? 'start'
                  const nextVal = applyDayToTimeValue(draft, target, d, allowedDates, exactInput)
                  const activeDate = target === 'end' ? derived.endDate : derived.startDate
                  const isActive = activeDate === d
                  const weekday = getWeekdayAbbrevForDate(d)
                  return (
                    <button
                      key={d}
                      type="button"
                      disabled={!nextVal}
                      aria-pressed={isActive}
                      aria-label={`${target === 'end' ? 'End' : 'Start'} day ${weekday}${d === entryDate ? ' (entry day)' : ''}`}
                      onClick={() => {
                        if (!nextVal) return
                        syncDraft(nextVal)
                        if (target === 'start' && !derived.start) {
                          const parsedStart = parseLocalDateTime(nextVal.start)
                          if (parsedStart) setExactInput(parsedStart.hhmm)
                        }
                      }}
                      className={`px-2 py-0.5 rounded border text-[10px] font-bold transition-colors disabled:opacity-35 ${
                        isActive
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                          : d === entryDate
                            ? 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] hover:border-[var(--color-accent)]'
                            : 'border-[var(--color-line)] text-[var(--color-ink-soft)] hover:border-[var(--color-accent)]'
                      }`}
                    >
                      {weekday}
                    </button>
                  )
                })}
              </div>
            </div>
          )}
        </div>

        {/* Duration box */}
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <label
              htmlFor={`dur-input-${label}`}
              className="text-xs font-semibold text-[var(--color-ink-soft)] shrink-0"
            >
              Duration
            </label>
            <input
              id={`dur-input-${label}`}
              type="text"
              aria-label="Duration"
              aria-invalid={durInvalid ? 'true' : undefined}
              placeholder="e.g. 90, 2:10, 1.5"
              value={durText}
              onChange={(e) => handleDurationChange(e.target.value)}
              onBlur={commitDurationInput}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault()
                  commitDurationInput()
                }
              }}
              className={`w-full rounded-[var(--radius-m)] border bg-[var(--color-bg)] px-3 py-1.5 text-xs font-semibold text-[var(--color-ink)] ${
                durInvalid ? 'border-[var(--color-danger)]' : 'border-[var(--color-line)]'
              }`}
            />
          </div>
          {durText.trim() && (
            <p
              className={`text-[11px] font-semibold ${
                previewParsedDur !== null ? 'text-[var(--color-accent)]' : 'text-[var(--color-danger)]'
              }`}
            >
              {previewParsedDur !== null
                ? `= ${formatDuration(previewParsedDur)}`
                : 'Not understood'}
            </p>
          )}
        </div>

        {/* Action row */}
        <div className="space-y-1.5 pt-1">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={!canUseNow}
              onClick={handleNow}
              className={`px-3 py-2 rounded-[var(--radius-m)] text-xs font-bold border transition-colors ${
                canUseNow
                  ? 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] hover:border-[var(--color-accent)]'
                  : 'border-[var(--color-line)] bg-[var(--color-bg)]/40 text-[var(--color-ink-soft)] opacity-50 cursor-not-allowed'
              }`}
            >
              Now
            </button>
            <button
              type="button"
              disabled={derived.shape !== 'range'}
              onClick={() => {
                if (derived.start) syncDraft({ start: derived.start })
              }}
              className="px-3 py-2 rounded-[var(--radius-m)] text-xs font-semibold border border-[var(--color-line)] text-[var(--color-ink)] disabled:opacity-40"
            >
              Remove end
            </button>
            <button
              type="button"
              onClick={() => syncDraft(null)}
              className="px-3 py-2 rounded-[var(--radius-m)] text-xs font-semibold border border-[var(--color-line)] text-[var(--color-ink-soft)]"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={commitDraftAndClose}
              className="ml-auto px-4 py-2 rounded-[var(--radius-m)] text-xs font-bold bg-[var(--color-accent)] text-[var(--color-on-accent,white)]"
            >
              Done
            </button>
          </div>
          {!canUseNow && (
            <p className="text-[11px] text-[var(--color-ink-soft)]">Now is only for today</p>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * Unified Time Qubit Widget opening a single 24-hour clockwise dial.
 */
export const TimeRangeWidget: React.FC<TimeRangeWidgetProps> = ({
  label,
  value,
  config,
  date,
  onChange,
  disabled,
  isCore,
  isPulsing,
  dimmedPlaceholder,
}) => {
  const [timeFormat] = useSetting('timeFormat')
  const [dayStartsAt] = useSetting('dayStartsAt')

  const todayLogicalDate = logicalDateFromBoundary(new Date(), dayStartsAt || '03:00')
  const entryDate = date || todayLogicalDate
  const dayStartMin = parseHHMMToMinutes(dayStartsAt || '03:00') ?? 180
  const anchor: TimeAnchor = config?.anchor ?? DEFAULT_TIME_ANCHOR
  const canUseNow = !disabled && (!date || date === todayLogicalDate)

  const derived = deriveTimeValue(value)
  const hasValue = derived.shape !== 'empty'
  const isPoint = derived.shape === 'point'
  const isDurationOnly = derived.shape === 'duration'

  const [isModalOpen, setIsModalOpen] = useState(false)
  const longPressRef = useRef<number | null>(null)
  const longPressTriggeredRef = useRef(false)

  const triggerLongPressNow = () => {
    if (!canUseNow) return
    longPressTriggeredRef.current = false
    if (longPressRef.current !== null) window.clearTimeout(longPressRef.current)
    longPressRef.current = window.setTimeout(() => {
      longPressRef.current = null
      longPressTriggeredRef.current = true
      triggerHapticIfEnabled(15, 'medium')
      const next = applyNowToTimeValue(value, entryDate, anchor, new Date(), dayStartMin)
      if (next) onChange(next)
    }, 450)
  }

  const cancelLongPress = () => {
    if (longPressRef.current !== null) {
      window.clearTimeout(longPressRef.current)
      longPressRef.current = null
    }
  }

  useEffect(() => () => cancelLongPress(), [])

  const startParsed = parseLocalDateTime(derived.start)
  const startClockMin = startParsed?.clockMin ?? 16 * 60
  let axisStartMin = dayStartMin
  if (hasValue && startParsed && startClockMin < dayStartMin) {
    axisStartMin = Math.floor(startClockMin / 60) * 60
  }
  let normStartMin = startClockMin - axisStartMin
  if (normStartMin < 0) normStartMin += 1440
  const topPct = (normStartMin / 1440) * 100
  const heightPct = isPoint
    ? 6
    : Math.min(100 - topPct, ((derived.durationMin ?? 0) / 1440) * 100)

  const labelClass = `${isCore ? 'core-label-glow' : 'font-semibold text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  const diffDates =
    derived.shape === 'range' && Boolean(derived.startDate && derived.endDate && derived.startDate !== derived.endDate)
  const headlineText = hasValue
    ? isPoint && derived.startClock
      ? formatClockByPreference(derived.startClock, timeFormat)
      : derived.durationMin
        ? formatDuration(derived.durationMin)
        : ''
    : ''

  const triggerAria = hasValue
    ? `Time: ${formatTimeValueDisplay(value, timeFormat, { includeWeekdays: 'differentDates' })}. Click to change.`
    : `Set time for ${label}`

  return (
    <div className="h-full p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 flex flex-col justify-between gap-1.5 min-w-0">
      <div className="flex items-start justify-between gap-1 min-w-0">
        <div className="min-w-0 space-y-0.5">
          <span className={`text-xs leading-tight block break-words ${labelClass}`}>{label}</span>
          {hasValue && headlineText && (
            <span className="text-[10px] font-bold text-[var(--color-accent)] block">
              {headlineText}
            </span>
          )}
        </div>
        {hasValue && !disabled && (
          <button
            type="button"
            data-icon-id="time_clear"
            aria-label={getIconAriaLabel('time_clear')}
            onClick={() => onChange(null)}
            className="p-0.5 rounded text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] shrink-0"
          >
            <X size={12} />
          </button>
        )}
      </div>

      {!hasValue ? (
        <button
          type="button"
          disabled={disabled}
          aria-label={triggerAria}
          onPointerDown={triggerLongPressNow}
          onPointerUp={cancelLongPress}
          onPointerCancel={cancelLongPress}
          onPointerLeave={cancelLongPress}
          onClick={() => {
            if (longPressTriggeredRef.current || disabled) return
            setIsModalOpen(true)
          }}
          className="flex-1 min-h-[7rem] flex items-center justify-center gap-2 p-2 rounded-[var(--radius-s)] bg-[var(--color-surface)]/70 border border-dashed border-[var(--color-line)] hover:border-[var(--color-accent)]/60 transition-all active:scale-[0.98]"
        >
          <div className="relative w-3.5 h-24 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] shrink-0">
            <div className="absolute top-[25%] left-0 right-0 h-[1px] bg-[var(--color-line)]" />
            <div className="absolute top-[50%] left-0 right-0 h-[1px] bg-[var(--color-line)]" />
            <div className="absolute top-[75%] left-0 right-0 h-[1px] bg-[var(--color-line)]" />
          </div>
          <div className="text-left space-y-1">
            <Clock size={13} className="text-[var(--color-accent)]" />
            <span className="text-[10px] font-semibold text-[var(--color-ink-soft)] block leading-tight">
              {dimmedPlaceholder
                ? `Inherited: ${dimmedPlaceholder}`
                : canUseNow
                  ? 'Tap (hold = Now)'
                  : 'Tap to set'}
            </span>
          </div>
        </button>
      ) : (
        <button
          type="button"
          disabled={disabled}
          aria-label={triggerAria}
          onPointerDown={triggerLongPressNow}
          onPointerUp={cancelLongPress}
          onPointerCancel={cancelLongPress}
          onPointerLeave={cancelLongPress}
          onClick={() => {
            if (longPressTriggeredRef.current || disabled) return
            setIsModalOpen(true)
          }}
          className="flex-1 min-h-[7rem] flex items-center gap-2 p-2 rounded-[var(--radius-s)] bg-[var(--color-surface)] border border-[var(--color-line)] hover:border-[var(--color-accent)]/60 transition-all active:scale-[0.98] text-left"
        >
          <div className="relative w-3.5 h-24 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] shrink-0 overflow-hidden">
            <div className="absolute top-[25%] left-0 right-0 h-[1px] bg-[var(--color-line)]/70" />
            <div className="absolute top-[50%] left-0 right-0 h-[1px] bg-[var(--color-line)]" />
            <div className="absolute top-[75%] left-0 right-0 h-[1px] bg-[var(--color-line)]/70" />
            <div
              className="absolute left-0.5 right-0.5 rounded-full bg-gradient-to-b from-[var(--color-accent)] to-[var(--color-accent2)]"
              style={{
                top: `${Math.max(2, topPct)}%`,
                height: `${Math.max(8, heightPct)}%`,
              }}
            />
          </div>

          <div className="flex-1 h-24 flex flex-col justify-between min-w-0 text-[10px] leading-tight">
            {isDurationOnly ? (
              <div className="my-auto">
                <span className="text-[var(--color-ink-soft)] block">Duration</span>
                <span className="font-bold text-xs text-[var(--color-ink)] block break-words whitespace-normal">
                  {derived.durationMin ? formatDuration(derived.durationMin) : ''}
                </span>
              </div>
            ) : (
              <>
                <div>
                  <span className="text-[var(--color-ink-soft)] block">
                    {derived.shape === 'range' && !diffDates && derived.startDate
                      ? getWeekdayAbbrevForDate(derived.startDate)
                      : formatMinutesToHHMM(axisStartMin)}
                  </span>
                  <span className="font-bold text-[var(--color-ink)] block break-words whitespace-normal">
                    {derived.start
                      ? formatLocalDateTimeDisplay(derived.start, timeFormat, diffDates)
                      : ''}
                  </span>
                </div>
                {!isPoint && derived.end && (
                  <div>
                    <span className="font-bold text-[var(--color-ink)] block break-words whitespace-normal">
                      {formatLocalDateTimeDisplay(derived.end, timeFormat, diffDates)}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
        </button>
      )}

      {isModalOpen && (
        <TimeDialModal
          isOpen={isModalOpen}
          label={label}
          entryDate={entryDate}
          dayStartMin={dayStartMin}
          anchor={anchor}
          timeFormat={timeFormat}
          canUseNow={canUseNow}
          initialValue={value}
          onCommit={(nextVal) => onChange(nextVal)}
          onClose={() => setIsModalOpen(false)}
        />
      )}
    </div>
  )
}
