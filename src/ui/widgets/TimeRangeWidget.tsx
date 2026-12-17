import React, { useRef, useState, useEffect } from 'react'
import { Clock, Check, X } from 'lucide-react'
import type { TimeAcceptField, TimeQubitConfig } from '../../data/types'
import { deriveTimeValue, fillNow, type TimeAnchor, type TimeValue } from '../../core/timeValue'
import { formatTimeByPreference, triggerHapticIfEnabled } from '../../core/settings'
import {
  timeToMinutes,
  calculateTimeRangeDuration,
  formatMinutesToHours,
} from '../../core/timeRange'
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

const DAY_ABBREVS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function getDayAbbrev(dateStr?: string, offsetDays: number = 0): string {
  if (!dateStr) return offsetDays < 0 ? 'Prev' : 'Today'
  const [y, m, d] = dateStr.split('-').map(Number)
  const dt = new Date(Date.UTC(y, m - 1, d + offsetDays))
  return DAY_ABBREVS[dt.getUTCDay()]
}

function getCurrentHHMM(snapMinutes = 5): string {
  const filled = fillNow(null, 'start', new Date(), snapMinutes)
  return filled?.start || '12:00'
}

type ModalInputMode = 'range' | 'point' | 'duration' | 'at'

interface DualClockModalProps {
  isOpen: boolean
  label: string
  mode: 'range' | 'point'
  accepts?: TimeAcceptField[]
  anchor?: TimeAnchor
  date?: string
  timeFormat: '12h' | '24h'
  snapMinutes: number
  initialStart: string
  initialEnd: string
  initialDurationMin?: number
  initialValueShape?: 'empty' | 'point' | 'duration' | 'range'
  initialHasAt?: boolean
  onConfirmValue: (val: TimeValue) => void
  onClose: () => void
}

function getPhaseForClockHour(
  hhmm: string,
  target: 'start' | 'end',
  mode: 'range' | 'point',
  otherClock?: string,
  anchor?: TimeAnchor
): 'prev_pm' | 'today_am' | 'today_pm' | 'next_am' {
  const mins = timeToMinutes(hhmm)
  if (target === 'start') {
    if (
      mode === 'range' &&
      anchor === 'endsOnDay' &&
      mins >= 720 &&
      otherClock &&
      timeToMinutes(otherClock) < 720
    ) {
      return 'prev_pm'
    }
    return mins >= 720 ? 'today_pm' : 'today_am'
  }
  if (mins >= 720) return 'today_pm'
  if (mode === 'range' && otherClock && mins <= timeToMinutes(otherClock)) {
    return anchor === 'endsOnDay' ? 'today_am' : 'next_am'
  }
  return 'today_am'
}

function applyPeriodToHHMM(hhmm: string, period: 'am' | 'pm'): string {
  const [hStr, mStr = '00'] = hhmm.split(':')
  const h12 = (parseInt(hStr, 10) || 0) % 12
  const h24 = period === 'pm' ? h12 + 12 : h12
  return `${String(h24).padStart(2, '0')}:${mStr}`
}

const DualClockModal: React.FC<DualClockModalProps> = ({
  isOpen,
  label,
  mode,
  accepts,
  anchor,
  date,
  timeFormat,
  snapMinutes,
  initialStart,
  initialEnd,
  initialDurationMin,
  initialValueShape,
  initialHasAt,
  onConfirmValue,
  onClose,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })
  const supportedModes: ModalInputMode[] = (() => {
    if (!accepts || accepts.length === 0) return [mode]
    const list: ModalInputMode[] = []
    if (accepts.includes('start') || accepts.includes('end')) {
      list.push(mode === 'point' ? 'point' : 'range')
    }
    if (accepts.includes('duration')) list.push('duration')
    if (accepts.includes('at') && !list.includes('point')) list.push('at')
    return list.length > 0 ? list : [mode]
  })()

  const resolveInitialInputMode = (): ModalInputMode => {
    if (initialHasAt && supportedModes.includes('at')) return 'at'
    if (initialValueShape === 'duration' && supportedModes.includes('duration')) return 'duration'
    if (initialValueShape === 'point' && supportedModes.includes('at')) return 'at'
    return supportedModes[0]
  }

  const [inputMode, setInputMode] = useState<ModalInputMode>(resolveInitialInputMode)
  const effectiveClockMode: 'range' | 'point' =
    inputMode === 'point' || inputMode === 'at' ? 'point' : 'range'

  const [start, setStart] = useState(initialStart)
  const [end, setEnd] = useState(initialEnd)
  const [durationHours, setDurationHours] = useState(() =>
    Math.floor((initialDurationMin ?? 60) / 60)
  )
  const [durationMins, setDurationMins] = useState(() => (initialDurationMin ?? 60) % 60)
  const [startPhase, setStartPhase] = useState<'prev_pm' | 'today_am' | 'today_pm'>(() =>
    getPhaseForClockHour(
      initialStart,
      'start',
      mode,
      initialEnd,
      anchor
    ) as 'prev_pm' | 'today_am' | 'today_pm'
  )
  const [endPhase, setEndPhase] = useState<'today_am' | 'today_pm' | 'next_am'>(() =>
    getPhaseForClockHour(
      initialEnd,
      'end',
      mode,
      initialStart,
      anchor
    ) as 'today_am' | 'today_pm' | 'next_am'
  )

  const startClockRef = useRef<SVGSVGElement>(null)
  const endClockRef = useRef<SVGSVGElement>(null)
  const startPhaseRef = useRef(startPhase)
  const endPhaseRef = useRef(endPhase)
  const draggingRef = useRef<'start' | 'end' | null>(null)
  const prevHandMinRef = useRef<{ start: number | null; end: number | null }>({
    start: null,
    end: null,
  })
  const lpTimerRef = useRef<number | null>(null)

  const updateStartPhase = (next: 'prev_pm' | 'today_am' | 'today_pm') => {
    startPhaseRef.current = next
    setStartPhase(next)
  }

  const updateEndPhase = (next: 'today_am' | 'today_pm' | 'next_am') => {
    endPhaseRef.current = next
    setEndPhase(next)
  }

  useEffect(() => {
    const nextStart = initialStart
    const nextEnd = mode === 'point' ? initialStart : initialEnd
    const initStartPhase = getPhaseForClockHour(nextStart, 'start', mode, nextEnd, anchor) as
      | 'prev_pm'
      | 'today_am'
      | 'today_pm'
    const initEndPhase = getPhaseForClockHour(nextEnd, 'end', mode, nextStart, anchor) as
      | 'today_am'
      | 'today_pm'
      | 'next_am'
    setStart(nextStart)
    setEnd(nextEnd)
    setInputMode(resolveInitialInputMode())
    setDurationHours(Math.floor((initialDurationMin ?? 60) / 60))
    setDurationMins((initialDurationMin ?? 60) % 60)
    startPhaseRef.current = initStartPhase
    endPhaseRef.current = initEndPhase
    setStartPhase(initStartPhase)
    setEndPhase(initEndPhase)
    prevHandMinRef.current = { start: null, end: null }
    draggingRef.current = null
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialStart, initialEnd, mode, anchor, initialDurationMin, initialValueShape, initialHasAt, isOpen])

  const startOffset = startPhase === 'prev_pm' ? -1 : 0
  const totalDurationInputMin = Math.max(0, Math.min(1440, durationHours * 60 + durationMins))
  const { durationMinutes } =
    inputMode === 'duration'
      ? { durationMinutes: totalDurationInputMin }
      : effectiveClockMode === 'point'
        ? { durationMinutes: 0 }
        : calculateTimeRangeDuration(start, end, startOffset)

  const getDialPointer = (
    e: React.PointerEvent<SVGSVGElement>,
    svgEl: SVGSVGElement
  ): { snappedMin: number; distFromCenter: number } => {
    const rect = svgEl.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    const dx = e.clientX - cx
    const dy = e.clientY - cy
    const distFromCenter = Math.hypot(dx, dy)
    let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90
    if (deg < 0) deg += 360
    const step = Math.max(1, Math.min(60, snapMinutes))
    const rawMin = (deg / 360) * 720
    const snappedMin = ((Math.round(rawMin / step) * step) % 720 + 720) % 720
    return { snappedMin, distFromCenter }
  }

  const handleStartPointer = (
    e: React.PointerEvent<SVGSVGElement>,
    isInitialDown = false
  ) => {
    if (!startClockRef.current) return
    const { snappedMin, distFromCenter } = getDialPointer(e, startClockRef.current)
    // Ignore jitter near the center pivot while dragging
    if (!isInitialDown && distFromCenter < 6) return

    const prevMin = prevHandMinRef.current.start
    let currentPhase = startPhaseRef.current
    if (prevMin !== null) {
      if (prevMin > 540 && snappedMin < 180) {
        if (mode === 'range' && currentPhase === 'prev_pm') currentPhase = 'today_am'
        else if (currentPhase === 'today_am') currentPhase = 'today_pm'
      } else if (prevMin < 180 && snappedMin > 540) {
        if (currentPhase === 'today_pm') currentPhase = 'today_am'
        else if (mode === 'range' && currentPhase === 'today_am') currentPhase = 'prev_pm'
      }
    }
    prevHandMinRef.current.start = snappedMin

    const rawH = Math.floor(snappedMin / 60)
    const rawM = snappedMin % 60
    const isPm = currentPhase === 'prev_pm' || currentPhase === 'today_pm'
    const finalH = isPm ? (rawH % 12) + 12 : rawH % 12

    const newStart = `${String(finalH).padStart(2, '0')}:${String(rawM).padStart(2, '0')}`
    if (newStart !== start || currentPhase !== startPhaseRef.current) {
      triggerHapticIfEnabled(10, 'tick', 25)
    }
    setStart(newStart)
    if (mode === 'point') setEnd(newStart)
    updateStartPhase(currentPhase)
  }

  const handleEndPointer = (
    e: React.PointerEvent<SVGSVGElement>,
    isInitialDown = false
  ) => {
    if (!endClockRef.current) return
    const { snappedMin, distFromCenter } = getDialPointer(e, endClockRef.current)
    if (!isInitialDown && distFromCenter < 6) return

    const prevMin = prevHandMinRef.current.end
    let currentPhase = endPhaseRef.current
    if (prevMin !== null) {
      if (prevMin > 540 && snappedMin < 180) {
        if (currentPhase === 'today_am') currentPhase = 'today_pm'
        else if (currentPhase === 'today_pm') currentPhase = 'next_am'
      } else if (prevMin < 180 && snappedMin > 540) {
        if (currentPhase === 'next_am') currentPhase = 'today_pm'
        else if (currentPhase === 'today_pm') currentPhase = 'today_am'
      }
    }
    prevHandMinRef.current.end = snappedMin

    const rawH = Math.floor(snappedMin / 60)
    const rawM = snappedMin % 60
    const finalH = currentPhase === 'today_pm' ? (rawH % 12) + 12 : rawH % 12
    const newEnd = `${String(finalH).padStart(2, '0')}:${String(rawM).padStart(2, '0')}`
    if (newEnd !== end || currentPhase !== endPhaseRef.current) {
      triggerHapticIfEnabled(10, 'tick', 25)
    }
    setEnd(newEnd)
    updateEndPhase(currentPhase)
  }

  const startLongPressNow = (target: 'start' | 'end') => {
    if (lpTimerRef.current !== null) window.clearTimeout(lpTimerRef.current)
    lpTimerRef.current = window.setTimeout(() => {
      lpTimerRef.current = null
      const nowStr = getCurrentHHMM(snapMinutes)
      triggerHapticIfEnabled(14, 'medium')
      const m = timeToMinutes(nowStr)
      if (target === 'start') {
        setStart(nowStr)
        updateStartPhase(m >= 720 ? 'today_pm' : 'today_am')
        if (mode === 'point') setEnd(nowStr)
      } else {
        setEnd(nowStr)
        updateEndPhase(m >= 720 ? 'today_pm' : 'today_am')
      }
    }, 420)
  }

  const cancelLongPressNow = () => {
    if (lpTimerRef.current !== null) {
      window.clearTimeout(lpTimerRef.current)
      lpTimerRef.current = null
    }
  }

  if (!isOpen) return null

  const getHandAngle = (timeStr: string) => ((timeToMinutes(timeStr) % 720) / 60) * 30
  const startHandAngle = getHandAngle(start)
  const endHandAngle = getHandAngle(end)
  const startDayLabel = getDayAbbrev(date, startOffset)
  const endDayLabel = getDayAbbrev(date, endPhase === 'next_am' ? 1 : 0)

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 bg-[var(--color-ink)]/60 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${label} time picker`}
        className="bg-[var(--color-surface)] w-full max-w-sm rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl p-4 space-y-4"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-2.5">
          <div className="flex items-center space-x-2">
            <Clock size={16} className="text-[var(--color-accent)]" />
            <h3 className="font-bold text-sm text-[var(--color-ink)]">{label}</h3>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            aria-label={getIconAriaLabel('modal_close', { subject: 'time picker' })}
            onClick={onClose}
            className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-line)]/50 active:scale-90"
          >
            <X size={16} />
          </button>
        </div>

        {/* Optional Input Mode Switch when qubit accepts multiple representations */}
        {supportedModes.length > 1 && (
          <div className="flex items-center justify-center rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 gap-0.5">
            {supportedModes.map((m) => {
              const active = inputMode === m
              const text =
                m === 'range'
                  ? 'Start – End'
                  : m === 'duration'
                    ? 'Duration only'
                    : m === 'at'
                      ? 'Exact time'
                      : 'Point'
              return (
                <button
                  key={m}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setInputMode(m)}
                  className={`flex-1 px-2 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                    active
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                      : 'text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  {text}
                </button>
              )
            })}
          </div>
        )}

        {inputMode === 'duration' ? (
          <div className="rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] p-4 space-y-3">
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="font-semibold text-[var(--color-ink-soft)]">
                Hours
                <input
                  type="number"
                  min={0}
                  max={24}
                  aria-label="Duration hours"
                  value={durationHours}
                  onChange={(e) =>
                    setDurationHours(Math.max(0, Math.min(24, Number(e.target.value || 0))))
                  }
                  className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2 text-sm font-bold text-center text-[var(--color-ink)]"
                />
              </label>
              <label className="font-semibold text-[var(--color-ink-soft)]">
                Minutes
                <input
                  type="number"
                  min={0}
                  max={59}
                  step={Math.max(1, snapMinutes)}
                  aria-label="Duration minutes"
                  value={durationMins}
                  onChange={(e) =>
                    setDurationMins(Math.max(0, Math.min(59, Number(e.target.value || 0))))
                  }
                  className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2 text-sm font-bold text-center text-[var(--color-ink)]"
                />
              </label>
            </div>
            <div className="flex flex-wrap gap-1.5 justify-center">
              {[15, 30, 45, 60, 120, 480].map((preset) => (
                <button
                  key={preset}
                  type="button"
                  onClick={() => {
                    setDurationHours(Math.floor(preset / 60))
                    setDurationMins(preset % 60)
                  }}
                  className="px-2.5 py-1 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
                >
                  {formatMinutesToHours(preset)}
                </button>
              ))}
            </div>
          </div>
        ) : (
        <>
        {/* Timestamp Readout */}
        <div className="flex items-center justify-around px-3 py-2 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)]">
          <div
            className="flex flex-col items-center space-y-0.5"
            onPointerDown={() => startLongPressNow('start')}
            onPointerUp={cancelLongPressNow}
            onPointerCancel={cancelLongPressNow}
            onPointerLeave={cancelLongPressNow}
          >
            <span className="text-[10px] text-[var(--color-accent)] uppercase">
              {effectiveClockMode === 'point' ? 'Time (hold = Now)' : startDayLabel}
            </span>
            <input
              type="time"
              aria-label={effectiveClockMode === 'point' ? 'Point time' : 'Start time'}
              value={start}
              onChange={(e) => {
                if (!e.target.value) return
                setStart(e.target.value)
                if (effectiveClockMode === 'point') setEnd(e.target.value)
                const m = timeToMinutes(e.target.value)
                updateStartPhase(m >= 720 ? 'today_pm' : 'today_am')
              }}
              className="bg-transparent text-xs font-bold text-center text-[var(--color-ink)] focus:outline-none"
            />
            <span className="text-[10px] text-[var(--color-ink-soft)]">
              {formatTimeByPreference(start, timeFormat)}
            </span>
          </div>

          {effectiveClockMode === 'range' && (
            <>
              <div className="text-[11px] font-semibold text-[var(--color-ink-soft)]">to</div>
              <div
                className="flex flex-col items-center space-y-0.5"
                onPointerDown={() => startLongPressNow('end')}
                onPointerUp={cancelLongPressNow}
                onPointerCancel={cancelLongPressNow}
                onPointerLeave={cancelLongPressNow}
              >
                <span className="text-[10px] text-[var(--color-accent2)] uppercase">
                  {endDayLabel}
                </span>
                <input
                  type="time"
                  aria-label="End time"
                  value={end}
                  onChange={(e) => {
                    if (!e.target.value) return
                    setEnd(e.target.value)
                    const m = timeToMinutes(e.target.value)
                    updateEndPhase(
                      m >= 720 ? 'today_pm' : endPhaseRef.current === 'next_am' ? 'next_am' : 'today_am'
                    )
                  }}
                  className="bg-transparent text-xs font-bold text-center text-[var(--color-ink)] focus:outline-none"
                />
                <span className="text-[10px] text-[var(--color-ink-soft)]">
                  {formatTimeByPreference(end, timeFormat)}
                </span>
              </div>
            </>
          )}
        </div>

        {/* Clock Dial(s) */}
        <div className={effectiveClockMode === 'point' ? 'flex justify-center pt-1' : 'grid grid-cols-2 gap-3 pt-1'}>
          {/* Start / Point Clock */}
          <div className="flex flex-col items-center space-y-1.5">
            <div className="flex items-center gap-1.5">
              <span className="text-[11px] font-bold text-[var(--color-ink-soft)] uppercase tracking-wider">
                {mode === 'point' ? 'Time' : 'Start'}
              </span>
              <button
                type="button"
                onClick={() => {
                  const nowStr = getCurrentHHMM(snapMinutes)
                  setStart(nowStr)
                  if (mode === 'point') setEnd(nowStr)
                  updateStartPhase(timeToMinutes(nowStr) >= 720 ? 'today_pm' : 'today_am')
                }}
                className="text-[10px] font-bold text-[var(--color-accent)] px-1.5 py-0.5 rounded border border-[var(--color-line)] bg-[var(--color-bg)]"
              >
                Now
              </button>
            </div>
            <svg
              ref={startClockRef}
              viewBox="0 0 140 140"
              className="w-36 h-36 touch-none cursor-pointer drop-shadow-sm select-none"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId)
                draggingRef.current = 'start'
                prevHandMinRef.current.start = null
                handleStartPointer(e, true)
              }}
              onPointerMove={(e) => {
                if (draggingRef.current === 'start' || e.buttons > 0) handleStartPointer(e, false)
              }}
              onPointerUp={(e) => {
                draggingRef.current = null
                if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId)
                }
              }}
              onPointerCancel={() => {
                draggingRef.current = null
              }}
              onLostPointerCapture={() => {
                draggingRef.current = null
              }}
            >
              <circle
                cx="70"
                cy="70"
                r="64"
                className="fill-[var(--color-bg)] stroke-[var(--color-line)] stroke-2"
              />
              {[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((hr, idx) => {
                const a = (idx * 30 * Math.PI) / 180
                const tx = 70 + Math.sin(a) * 48
                const ty = 70 - Math.cos(a) * 48
                return (
                  <g key={hr} className="pointer-events-none">
                    <line
                      x1={70 + Math.sin(a) * 58}
                      y1={70 - Math.cos(a) * 58}
                      x2={70 + Math.sin(a) * 62}
                      y2={70 - Math.cos(a) * 62}
                      className="stroke-[var(--color-line)] stroke-[1.5px]"
                    />
                    <text
                      x={tx}
                      y={ty + 4}
                      textAnchor="middle"
                      className="text-[10px] font-bold fill-[var(--color-ink-soft)] select-none"
                    >
                      {hr}
                    </text>
                  </g>
                )
              })}
              <line
                x1="70"
                y1="70"
                x2={70 + Math.sin((startHandAngle * Math.PI) / 180) * 40}
                y2={70 - Math.cos((startHandAngle * Math.PI) / 180) * 40}
                strokeLinecap="round"
                className="stroke-[var(--color-accent)] stroke-[3px]"
              />
              <circle
                cx={70 + Math.sin((startHandAngle * Math.PI) / 180) * 40}
                cy={70 - Math.cos((startHandAngle * Math.PI) / 180) * 40}
                r="6"
                className="fill-[var(--color-accent)] stroke-[var(--color-surface)] stroke-2 shadow-sm"
              />
              <circle cx="70" cy="70" r="3.5" className="fill-[var(--color-ink)]" />
            </svg>
            <div className="flex items-center space-x-1 pt-0.5">
              {mode === 'range' && (
                <button
                  type="button"
                  onClick={() => {
                    updateStartPhase('prev_pm')
                    setStart(applyPeriodToHHMM(start, 'pm'))
                  }}
                  className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                    startPhase === 'prev_pm'
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                      : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border border-[var(--color-line)]'
                  }`}
                >
                  {timeFormat === '24h' ? 'Prev' : 'Prev PM'}
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  updateStartPhase('today_am')
                  const next = applyPeriodToHHMM(start, 'am')
                  setStart(next)
                  if (mode === 'point') setEnd(next)
                }}
                className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                  startPhase === 'today_am'
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                    : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border border-[var(--color-line)]'
                }`}
              >
                {timeFormat === '24h' ? '00–11' : 'AM'}
              </button>
              <button
                type="button"
                onClick={() => {
                  updateStartPhase('today_pm')
                  const next = applyPeriodToHHMM(start, 'pm')
                  setStart(next)
                  if (mode === 'point') setEnd(next)
                }}
                className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                  startPhase === 'today_pm'
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                    : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border border-[var(--color-line)]'
                }`}
              >
                {timeFormat === '24h' ? '12–23' : 'PM'}
              </button>
            </div>
          </div>

          {effectiveClockMode === 'range' && (
            <div className="flex flex-col items-center space-y-1.5">
              <div className="flex items-center gap-1.5">
                <span className="text-[11px] font-bold text-[var(--color-ink-soft)] uppercase tracking-wider">
                  End
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const nowStr = getCurrentHHMM(snapMinutes)
                    setEnd(nowStr)
                    updateEndPhase(timeToMinutes(nowStr) >= 720 ? 'today_pm' : 'today_am')
                  }}
                  className="text-[10px] font-bold text-[var(--color-accent2)] px-1.5 py-0.5 rounded border border-[var(--color-line)] bg-[var(--color-bg)]"
                >
                  Now
                </button>
              </div>
              <svg
                ref={endClockRef}
                viewBox="0 0 140 140"
                className="w-36 h-36 touch-none cursor-pointer drop-shadow-sm select-none"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId)
                  draggingRef.current = 'end'
                  prevHandMinRef.current.end = null
                  handleEndPointer(e, true)
                }}
                onPointerMove={(e) => {
                  if (draggingRef.current === 'end' || e.buttons > 0) handleEndPointer(e, false)
                }}
                onPointerUp={(e) => {
                  draggingRef.current = null
                  if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId)
                  }
                }}
                onPointerCancel={() => {
                  draggingRef.current = null
                }}
                onLostPointerCapture={() => {
                  draggingRef.current = null
                }}
              >
                <circle
                  cx="70"
                  cy="70"
                  r="64"
                  className="fill-[var(--color-bg)] stroke-[var(--color-line)] stroke-2"
                />
                {[12, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((hr, idx) => {
                  const a = (idx * 30 * Math.PI) / 180
                  const tx = 70 + Math.sin(a) * 48
                  const ty = 70 - Math.cos(a) * 48
                  return (
                    <g key={hr} className="pointer-events-none">
                      <line
                        x1={70 + Math.sin(a) * 58}
                        y1={70 - Math.cos(a) * 58}
                        x2={70 + Math.sin(a) * 62}
                        y2={70 - Math.cos(a) * 62}
                        className="stroke-[var(--color-line)] stroke-[1.5px]"
                      />
                      <text
                        x={tx}
                        y={ty + 4}
                        textAnchor="middle"
                        className="text-[10px] font-bold fill-[var(--color-ink-soft)] select-none"
                      >
                        {hr}
                      </text>
                    </g>
                  )
                })}
                <line
                  x1="70"
                  y1="70"
                  x2={70 + Math.sin((endHandAngle * Math.PI) / 180) * 40}
                  y2={70 - Math.cos((endHandAngle * Math.PI) / 180) * 40}
                  strokeLinecap="round"
                  className="stroke-[var(--color-accent2)] stroke-[3px]"
                />
                <circle
                  cx={70 + Math.sin((endHandAngle * Math.PI) / 180) * 40}
                  cy={70 - Math.cos((endHandAngle * Math.PI) / 180) * 40}
                  r="6"
                  className="fill-[var(--color-accent2)] stroke-[var(--color-surface)] stroke-2 shadow-sm"
                />
                <circle cx="70" cy="70" r="3.5" className="fill-[var(--color-ink)]" />
              </svg>
              <div className="flex items-center space-x-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    updateEndPhase('today_am')
                    setEnd(applyPeriodToHHMM(end, 'am'))
                  }}
                  className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                    endPhase === 'today_am'
                      ? 'bg-[var(--color-accent2)] text-[var(--color-on-accent,white)]'
                      : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border border-[var(--color-line)]'
                  }`}
                >
                  {timeFormat === '24h' ? '00–11' : 'AM'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateEndPhase('today_pm')
                    setEnd(applyPeriodToHHMM(end, 'pm'))
                  }}
                  className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                    endPhase === 'today_pm'
                      ? 'bg-[var(--color-accent2)] text-[var(--color-on-accent,white)]'
                      : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border border-[var(--color-line)]'
                  }`}
                >
                  {timeFormat === '24h' ? '12–23' : 'PM'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    updateEndPhase('next_am')
                    setEnd(applyPeriodToHHMM(end, 'am'))
                  }}
                  className={`text-[9px] px-1.5 py-0.5 rounded font-bold ${
                    endPhase === 'next_am'
                      ? 'bg-[var(--color-accent2)] text-[var(--color-on-accent,white)]'
                      : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border border-[var(--color-line)]'
                  }`}
                >
                  {timeFormat === '24h' ? 'Next' : 'Next AM'}
                </button>
              </div>
            </div>
          )}
        </div>
        </>
        )}

        {/* Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-[var(--color-line)]">
          <div className="space-y-0.5">
            <span className="text-[10px] text-[var(--color-ink-soft)] block">
              {effectiveClockMode === 'point' && inputMode !== 'duration' ? 'Selected time' : 'Total Duration'}
            </span>
            <span className="text-sm font-extrabold text-[var(--color-accent)]">
              {effectiveClockMode === 'point' && inputMode !== 'duration'
                ? formatTimeByPreference(start, timeFormat)
                : formatMinutesToHours(durationMinutes)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHapticIfEnabled(15, 'medium')
              if (inputMode === 'duration') {
                onConfirmValue({
                  durationMin: totalDurationInputMin,
                  editOrder: ['durationMin'],
                })
              } else if (inputMode === 'at') {
                onConfirmValue({ at: start })
              } else if (mode === 'point') {
                onConfirmValue({ start, end: start, editOrder: ['start', 'end'] })
              } else {
                onConfirmValue({ start, end, editOrder: ['start', 'end'] })
              }
              onClose()
            }}
            className="py-2 px-6 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] font-bold text-xs sticker-button flex items-center space-x-1.5 active:scale-95"
          >
            <Check size={14} />
            <span>OK</span>
          </button>
        </div>
      </div>
    </div>
  )
}

/**
 * V2-styled Time Qubit Widget supporting Range (dual clock) and Point (stored as start=end)
 * plus long-press-to-fill-Now shortcut.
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
  const mode: 'range' | 'point' = config?.mode === 'point' ? 'point' : 'range'
  const snapMinutes = config?.snapMinutes ?? 5

  const derived = deriveTimeValue(value)
  const hasValue = derived.shape !== 'empty'
  const start = derived.start || derived.pointClock || '16:00'
  const end = derived.end || derived.start || derived.pointClock || '18:00'
  const isPoint = mode === 'point' || derived.shape === 'point'
  const isDurationOnly = derived.shape === 'duration'

  const [isModalOpen, setIsModalOpen] = useState(false)
  const longPressRef = useRef<number | null>(null)
  const longPressTriggeredRef = useRef(false)

  const durationMinutes = isPoint
    ? 0
    : isDurationOnly
      ? derived.durationMin ?? 0
      : calculateTimeRangeDuration(start, end, 0).durationMinutes

  const triggerLongPressNow = () => {
    if (disabled) return
    longPressTriggeredRef.current = false
    if (longPressRef.current !== null) window.clearTimeout(longPressRef.current)
    longPressRef.current = window.setTimeout(() => {
      longPressRef.current = null
      longPressTriggeredRef.current = true
      triggerHapticIfEnabled(15, 'medium')
      const nowStr = getCurrentHHMM(snapMinutes)
      onChange({
        start: nowStr,
        end: nowStr,
        editOrder: ['start', 'end'],
      })
    }, 450)
  }

  const cancelLongPress = () => {
    if (longPressRef.current !== null) {
      window.clearTimeout(longPressRef.current)
      longPressRef.current = null
    }
  }

  const sMin = timeToMinutes(start)
  const dayStartMin = timeToMinutes(dayStartsAt || '03:00')
  let axisStartMin = dayStartMin
  if (hasValue && sMin < dayStartMin) axisStartMin = Math.floor(sMin / 60) * 60
  let normStartMin = sMin - axisStartMin
  if (normStartMin < 0) normStartMin += 1440
  const topPct = (normStartMin / 1440) * 100
  const heightPct = isPoint ? 6 : Math.min(100 - topPct, (durationMinutes / 1440) * 100)

  const labelClass = `${isCore ? 'core-label-glow' : 'font-semibold text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  return (
    <div className="h-full p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 flex flex-col justify-between gap-1.5 min-w-0">
      <div className="flex items-start justify-between gap-1 min-w-0">
        <div className="min-w-0 space-y-0.5">
          <span className={`text-xs leading-tight block break-words ${labelClass}`}>{label}</span>
          {hasValue && (
            <span className="text-[10px] font-bold text-[var(--color-accent)] block">
              {isPoint ? formatTimeByPreference(start, timeFormat) : formatMinutesToHours(durationMinutes)}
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
          aria-label={`Set ${mode} for ${label}`}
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
              {dimmedPlaceholder ? `Inherited: ${dimmedPlaceholder}` : 'Tap (hold = Now)'}
            </span>
          </div>
        </button>
      ) : (
        <button
          type="button"
          disabled={disabled}
          aria-label={`Time: ${formatTimeByPreference(start, timeFormat)}${!isPoint ? ` to ${formatTimeByPreference(end, timeFormat)}` : ''}. Click to change.`}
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
                  {formatMinutesToHours(durationMinutes)}
                </span>
              </div>
            ) : (
              <>
                <div>
                  <span className="text-[var(--color-ink-soft)] block">
                    {String(Math.floor(axisStartMin / 60)).padStart(2, '0')}:00
                  </span>
                  <span className="font-bold text-[var(--color-ink)] block break-words whitespace-normal">
                    {formatTimeByPreference(start, timeFormat)}
                  </span>
                </div>
                {!isPoint && (
                  <div>
                    <span className="font-bold text-[var(--color-ink)] block break-words whitespace-normal">
                      {formatTimeByPreference(end, timeFormat)}
                    </span>
                  </div>
                )}
              </>
            )}
          </div>
        </button>
      )}

      {isModalOpen && (
        <DualClockModal
          isOpen={isModalOpen}
          label={label}
          mode={mode}
          accepts={config?.accepts}
          anchor={config?.anchor}
          date={date}
          timeFormat={timeFormat}
          snapMinutes={snapMinutes}
          initialStart={start}
          initialEnd={end}
          initialDurationMin={derived.durationMin}
          initialValueShape={derived.shape}
          initialHasAt={Boolean(value?.at)}
          onConfirmValue={(nextVal) => onChange(nextVal)}
          onClose={() => setIsModalOpen(false)}
        />
      )}
    </div>
  )
}
