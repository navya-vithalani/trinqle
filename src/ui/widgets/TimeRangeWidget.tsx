import React, { useRef, useState, useEffect } from 'react'
import { Clock, Check, X } from 'lucide-react'
import type { TimeQubitConfig } from '../../data/types'
import { deriveTimeValue, fillNow, type TimeValue } from '../../core/timeValue'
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

interface DualClockModalProps {
  isOpen: boolean
  label: string
  mode: 'range' | 'point'
  date?: string
  timeFormat: '12h' | '24h'
  snapMinutes: number
  initialStart: string
  initialEnd: string
  onConfirm: (start: string, end: string) => void
  onClose: () => void
}

const DualClockModal: React.FC<DualClockModalProps> = ({
  isOpen,
  label,
  mode,
  date,
  timeFormat,
  snapMinutes,
  initialStart,
  initialEnd,
  onConfirm,
  onClose,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })
  const [start, setStart] = useState(initialStart)
  const [end, setEnd] = useState(initialEnd)
  const [startPhase, setStartPhase] = useState<'prev_pm' | 'today_am' | 'today_pm'>(() =>
    timeToMinutes(initialStart) >= 720 ? 'today_pm' : 'today_am'
  )
  const [endPhase, setEndPhase] = useState<'today_am' | 'today_pm' | 'next_am'>(() =>
    timeToMinutes(initialEnd) >= 720 ? 'today_pm' : 'today_am'
  )

  useEffect(() => {
    setStart(initialStart)
    setEnd(mode === 'point' ? initialStart : initialEnd)
    setStartPhase(timeToMinutes(initialStart) >= 720 ? 'today_pm' : 'today_am')
    setEndPhase(timeToMinutes(initialEnd) >= 720 ? 'today_pm' : 'today_am')
  }, [initialStart, initialEnd, mode, isOpen])

  const startClockRef = useRef<SVGSVGElement>(null)
  const endClockRef = useRef<SVGSVGElement>(null)
  const prevAngleRef = useRef<{ start: number | null; end: number | null }>({
    start: null,
    end: null,
  })
  const lpTimerRef = useRef<number | null>(null)

  const startOffset = startPhase === 'prev_pm' ? -1 : 0
  const { durationMinutes } =
    mode === 'point'
      ? { durationMinutes: 0 }
      : calculateTimeRangeDuration(start, end, startOffset)

  const getAngleFromEvent = (
    e: React.PointerEvent<SVGSVGElement>,
    svgEl: SVGSVGElement
  ): number => {
    const rect = svgEl.getBoundingClientRect()
    const cx = rect.left + rect.width / 2
    const cy = rect.top + rect.height / 2
    let deg = (Math.atan2(e.clientY - cy, e.clientX - cx) * 180) / Math.PI + 90
    if (deg < 0) deg += 360
    return deg
  }

  const handleStartPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!startClockRef.current) return
    const angle = getAngleFromEvent(e, startClockRef.current)
    const stepDeg = (Math.max(1, snapMinutes) / 720) * 360
    const snappedAngle = Math.round(angle / stepDeg) * stepDeg
    const total12hMin = Math.round((snappedAngle / 360) * 720) % 720
    const rawH = Math.floor(total12hMin / 60)
    const rawM = total12hMin % 60

    const prevA = prevAngleRef.current.start
    let currentPhase = startPhase
    if (mode === 'range' && prevA !== null) {
      if (prevA > 300 && angle < 60) {
        if (currentPhase === 'prev_pm') currentPhase = 'today_am'
        else if (currentPhase === 'today_am') currentPhase = 'today_pm'
      } else if (prevA < 60 && angle > 300) {
        if (currentPhase === 'today_pm') currentPhase = 'today_am'
        else if (currentPhase === 'today_am') currentPhase = 'prev_pm'
      }
    }
    prevAngleRef.current.start = angle

    let finalH: number
    if (currentPhase === 'prev_pm') {
      finalH = (rawH === 0 ? 12 : rawH) + 12
      if (finalH * 60 + rawM < 1200) finalH = 20
    } else if (currentPhase === 'today_pm') {
      finalH = rawH === 0 ? 12 : rawH + 12
    } else {
      finalH = rawH % 12
    }

    const newStart = `${String(finalH).padStart(2, '0')}:${String(rawM).padStart(2, '0')}`
    if (newStart !== start || currentPhase !== startPhase) {
      triggerHapticIfEnabled(10, 'tick', 25)
    }
    setStart(newStart)
    if (mode === 'point') setEnd(newStart)
    setStartPhase(currentPhase)
  }

  const handleEndPointer = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!endClockRef.current) return
    const angle = getAngleFromEvent(e, endClockRef.current)
    const stepDeg = (Math.max(1, snapMinutes) / 720) * 360
    const snappedAngle = Math.round(angle / stepDeg) * stepDeg
    const total12hMin = Math.round((snappedAngle / 360) * 720) % 720
    const rawH = Math.floor(total12hMin / 60)
    const rawM = total12hMin % 60

    const prevA = prevAngleRef.current.end
    let currentPhase = endPhase
    if (prevA !== null) {
      if (prevA > 300 && angle < 60) {
        if (currentPhase === 'today_am') currentPhase = 'today_pm'
        else if (currentPhase === 'today_pm') currentPhase = 'next_am'
      } else if (prevA < 60 && angle > 300) {
        if (currentPhase === 'next_am') currentPhase = 'today_pm'
        else if (currentPhase === 'today_pm') currentPhase = 'today_am'
      }
    }
    prevAngleRef.current.end = angle

    const finalH = currentPhase === 'today_pm' ? (rawH === 0 ? 12 : rawH + 12) : rawH % 12
    const newEnd = `${String(finalH).padStart(2, '0')}:${String(rawM).padStart(2, '0')}`
    if (newEnd !== end || currentPhase !== endPhase) {
      triggerHapticIfEnabled(10, 'tick', 25)
    }
    setEnd(newEnd)
    setEndPhase(currentPhase)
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
        setStartPhase(m >= 720 ? 'today_pm' : 'today_am')
        if (mode === 'point') setEnd(nowStr)
      } else {
        setEnd(nowStr)
        setEndPhase(m >= 720 ? 'today_pm' : 'today_am')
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
              {mode === 'point' ? 'Time (hold = Now)' : startDayLabel}
            </span>
            <input
              type="time"
              aria-label={mode === 'point' ? 'Point time' : 'Start time'}
              value={start}
              onChange={(e) => {
                if (!e.target.value) return
                setStart(e.target.value)
                if (mode === 'point') setEnd(e.target.value)
                const m = timeToMinutes(e.target.value)
                setStartPhase(m >= 720 ? 'today_pm' : 'today_am')
              }}
              className="bg-transparent text-xs font-bold text-center text-[var(--color-ink)] focus:outline-none"
            />
            <span className="text-[10px] text-[var(--color-ink-soft)]">
              {formatTimeByPreference(start, timeFormat)}
            </span>
          </div>

          {mode === 'range' && (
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
                    setEndPhase(
                      m >= 720 ? 'today_pm' : endPhase === 'next_am' ? 'next_am' : 'today_am'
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
        <div className={mode === 'point' ? 'flex justify-center pt-1' : 'grid grid-cols-2 gap-3 pt-1'}>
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
                  setStartPhase(timeToMinutes(nowStr) >= 720 ? 'today_pm' : 'today_am')
                }}
                className="text-[10px] font-bold text-[var(--color-accent)] px-1.5 py-0.5 rounded border border-[var(--color-line)] bg-[var(--color-bg)]"
              >
                Now
              </button>
            </div>
            <svg
              ref={startClockRef}
              viewBox="0 0 140 140"
              className="w-32 h-32 touch-none cursor-pointer drop-shadow-sm select-none"
              onPointerDown={(e) => {
                e.currentTarget.setPointerCapture?.(e.pointerId)
                prevAngleRef.current.start = null
                handleStartPointer(e)
              }}
              onPointerMove={(e) => {
                if (e.buttons > 0 || e.pointerType === 'touch') handleStartPointer(e)
              }}
              onPointerUp={(e) => {
                if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                  e.currentTarget.releasePointerCapture(e.pointerId)
                }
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
                  <text
                    key={hr}
                    x={tx}
                    y={ty + 4}
                    textAnchor="middle"
                    className="text-[10px] font-bold fill-[var(--color-ink-soft)] select-none pointer-events-none"
                  >
                    {hr}
                  </text>
                )
              })}
              <line
                x1="70"
                y1="70"
                x2={70 + Math.sin((startHandAngle * Math.PI) / 180) * 42}
                y2={70 - Math.cos((startHandAngle * Math.PI) / 180) * 42}
                className="stroke-[var(--color-accent)] stroke-[3px] stroke-linecap-round"
              />
              <circle
                cx={70 + Math.sin((startHandAngle * Math.PI) / 180) * 42}
                cy={70 - Math.cos((startHandAngle * Math.PI) / 180) * 42}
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
                    setStartPhase('prev_pm')
                    const [h, m] = start.split(':')
                    const newH = (parseInt(h, 10) % 12 || 12) + 12
                    setStart(`${String(newH).padStart(2, '0')}:${m}`)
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
                  setStartPhase('today_am')
                  const [h, m] = start.split(':')
                  const newH = parseInt(h, 10) % 12
                  const next = `${String(newH).padStart(2, '0')}:${m}`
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
                  setStartPhase('today_pm')
                  const [h, m] = start.split(':')
                  const newH = (parseInt(h, 10) % 12 || 12) + 12
                  const next = `${String(newH).padStart(2, '0')}:${m}`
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

          {mode === 'range' && (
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
                    setEndPhase(timeToMinutes(nowStr) >= 720 ? 'today_pm' : 'today_am')
                  }}
                  className="text-[10px] font-bold text-[var(--color-accent2)] px-1.5 py-0.5 rounded border border-[var(--color-line)] bg-[var(--color-bg)]"
                >
                  Now
                </button>
              </div>
              <svg
                ref={endClockRef}
                viewBox="0 0 140 140"
                className="w-32 h-32 touch-none cursor-pointer drop-shadow-sm select-none"
                onPointerDown={(e) => {
                  e.currentTarget.setPointerCapture?.(e.pointerId)
                  prevAngleRef.current.end = null
                  handleEndPointer(e)
                }}
                onPointerMove={(e) => {
                  if (e.buttons > 0 || e.pointerType === 'touch') handleEndPointer(e)
                }}
                onPointerUp={(e) => {
                  if (e.currentTarget.hasPointerCapture?.(e.pointerId)) {
                    e.currentTarget.releasePointerCapture(e.pointerId)
                  }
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
                    <text
                      key={hr}
                      x={tx}
                      y={ty + 4}
                      textAnchor="middle"
                      className="text-[10px] font-bold fill-[var(--color-ink-soft)] select-none pointer-events-none"
                    >
                      {hr}
                    </text>
                  )
                })}
                <line
                  x1="70"
                  y1="70"
                  x2={70 + Math.sin((endHandAngle * Math.PI) / 180) * 42}
                  y2={70 - Math.cos((endHandAngle * Math.PI) / 180) * 42}
                  className="stroke-[var(--color-accent2)] stroke-[3px] stroke-linecap-round"
                />
                <circle
                  cx={70 + Math.sin((endHandAngle * Math.PI) / 180) * 42}
                  cy={70 - Math.cos((endHandAngle * Math.PI) / 180) * 42}
                  r="6"
                  className="fill-[var(--color-accent2)] stroke-[var(--color-surface)] stroke-2 shadow-sm"
                />
                <circle cx="70" cy="70" r="3.5" className="fill-[var(--color-ink)]" />
              </svg>
              <div className="flex items-center space-x-1 pt-0.5">
                <button
                  type="button"
                  onClick={() => {
                    setEndPhase('today_am')
                    const [h, m] = end.split(':')
                    setEnd(`${String(parseInt(h, 10) % 12).padStart(2, '0')}:${m}`)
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
                    setEndPhase('today_pm')
                    const [h, m] = end.split(':')
                    setEnd(`${String((parseInt(h, 10) % 12 || 12) + 12).padStart(2, '0')}:${m}`)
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
                    setEndPhase('next_am')
                    const [h, m] = end.split(':')
                    setEnd(`${String(parseInt(h, 10) % 12).padStart(2, '0')}:${m}`)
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

        {/* Footer */}
        <div className="flex items-center justify-between pt-2 border-t border-[var(--color-line)]">
          <div className="space-y-0.5">
            <span className="text-[10px] text-[var(--color-ink-soft)] block">
              {mode === 'point' ? 'Selected time' : 'Total Duration'}
            </span>
            <span className="text-sm font-extrabold text-[var(--color-accent)]">
              {mode === 'point'
                ? formatTimeByPreference(start, timeFormat)
                : formatMinutesToHours(durationMinutes)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => {
              triggerHapticIfEnabled(15, 'medium')
              onConfirm(start, mode === 'point' ? start : end)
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
  const mode: 'range' | 'point' = config?.mode === 'point' ? 'point' : 'range'
  const snapMinutes = config?.snapMinutes ?? 5

  const derived = deriveTimeValue(value)
  const hasValue = derived.shape !== 'empty'
  const start = derived.start || derived.pointClock || '16:00'
  const end = derived.end || derived.start || derived.pointClock || '18:00'
  const isPoint = mode === 'point' || derived.shape === 'point'

  const [isModalOpen, setIsModalOpen] = useState(false)
  const longPressRef = useRef<number | null>(null)
  const longPressTriggeredRef = useRef(false)

  const durationMinutes = isPoint
    ? 0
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
  let axisStartMin = 180
  if (hasValue && sMin < 180) axisStartMin = Math.floor(sMin / 60) * 60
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
            <div>
              <span className="text-[var(--color-ink-soft)] block">
                {String(Math.floor(axisStartMin / 60)).padStart(2, '0')}:00
              </span>
              <span className="font-bold text-[var(--color-ink)] block truncate">
                {formatTimeByPreference(start, timeFormat)}
              </span>
            </div>
            {!isPoint && (
              <div>
                <span className="font-bold text-[var(--color-ink)] block truncate">
                  {formatTimeByPreference(end, timeFormat)}
                </span>
              </div>
            )}
          </div>
        </button>
      )}

      {isModalOpen && (
        <DualClockModal
          isOpen={isModalOpen}
          label={label}
          mode={mode}
          date={date}
          timeFormat={timeFormat}
          snapMinutes={snapMinutes}
          initialStart={start}
          initialEnd={end}
          onConfirm={(newStart, newEnd) => {
            onChange({
              start: newStart,
              end: mode === 'point' ? newStart : newEnd,
              editOrder: ['start', 'end'],
            })
          }}
          onClose={() => setIsModalOpen(false)}
        />
      )}
    </div>
  )
}
