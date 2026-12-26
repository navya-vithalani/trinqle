import React, { useMemo, useRef, useState } from 'react'
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from 'lucide-react'
import type { Cycle, Day, Entry } from '../../data/types'
import { getColorSwatch } from '../../core/colors'
import { getIconAriaLabel } from '../../core/iconRegistry'
import {
  formatDateForUser,
  type DateFormatPreset,
  type HeatmapMarkerMode,
} from '../../core/settings'
import { RATING_FACE_STICKERS, type StickerItem } from '../../core/stickers'

export type CalendarLayerMode = 'completion' | 'rating' | 'cycle'

interface BasicCalendarCardProps {
  todayLogicalDate: string
  days: Day[]
  entries: Entry[]
  cycles: Cycle[]
  weekStart: 'Monday' | 'Sunday'
  dateFormat: DateFormatPreset
  heatmapMarker: HeatmapMarkerMode
  stickersById: Map<string, StickerItem>
  onSelectDate: (date: string) => void
  onOpenDayPage?: (date: string) => void
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

const FACE_URL_BY_RATING = Object.fromEntries(
  RATING_FACE_STICKERS.map((f) => [f.rating, f.url])
) as Record<number, string>

function pad2(n: number): string {
  return String(n).padStart(2, '0')
}

export const BasicCalendarCard: React.FC<BasicCalendarCardProps> = ({
  todayLogicalDate,
  days,
  entries,
  cycles,
  weekStart,
  dateFormat,
  heatmapMarker,
  stickersById,
  onSelectDate,
  onOpenDayPage,
}) => {
  const [initY, initM] = todayLogicalDate.split('-').map(Number)
  const [year, setYear] = useState(initY || 2026)
  const [month, setMonth] = useState(initM || 1) // 1..12
  const [layer, setLayer] = useState<CalendarLayerMode>('completion')
  const [previewDate, setPreviewDate] = useState<string | null>(null)
  const touchStartRef = useRef<{ x: number; y: number } | null>(null)
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null)
  const lastSwipeAtRef = useRef<number>(0)

  const dayByDate = useMemo(() => {
    const map = new Map<string, Day>()
    for (const d of days) {
      if (!d.deletedAt) map.set(d.date, d)
    }
    return map
  }, [days])

  const entryCountByDate = useMemo(() => {
    const map = new Map<string, number>()
    for (const e of entries) {
      if (!e.deletedAt) {
        map.set(e.date, (map.get(e.date) ?? 0) + 1)
      }
    }
    return map
  }, [entries])

  const weekdayHeaders =
    weekStart === 'Sunday'
      ? ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
      : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']

  const cells = useMemo(() => {
    const daysInMonth = new Date(year, month, 0).getDate()
    const firstDow = new Date(year, month - 1, 1).getDay() // 0=Sun..6=Sat
    const leadingBlanks = weekStart === 'Sunday' ? firstDow : (firstDow + 6) % 7
    const out: Array<{ date: string; dayNum: number } | null> = []
    for (let i = 0; i < leadingBlanks; i++) out.push(null)
    for (let d = 1; d <= daysInMonth; d++) {
      out.push({
        date: `${year}-${pad2(month)}-${pad2(d)}`,
        dayNum: d,
      })
    }
    return out
  }, [year, month, weekStart])

  const stepMonth = (delta: number) => {
    const next = new Date(year, month - 1 + delta, 1)
    setYear(next.getFullYear())
    setMonth(next.getMonth() + 1)
  }

  const commitSwipe = (dx: number, dy: number) => {
    if (Math.abs(dx) < 40 || Math.abs(dx) <= Math.abs(dy) * 1.2) return
    const now = Date.now()
    if (now - lastSwipeAtRef.current < 150) return
    lastSwipeAtRef.current = now
    stepMonth(dx < 0 ? 1 : -1)
  }

  return (
    <section
      aria-label="Month Calendar"
      onTouchStart={(e) => {
        const t = e.touches[0]
        if (t) touchStartRef.current = { x: t.clientX, y: t.clientY }
      }}
      onTouchEnd={(e) => {
        const start = touchStartRef.current
        touchStartRef.current = null
        const t = e.changedTouches[0]
        if (!start || !t) return
        commitSwipe(t.clientX - start.x, t.clientY - start.y)
      }}
      onPointerDown={(e) => {
        if (e.pointerType === 'touch') return
        pointerStartRef.current = { x: e.clientX, y: e.clientY }
      }}
      onPointerUp={(e) => {
        const start = pointerStartRef.current
        pointerStartRef.current = null
        if (e.pointerType === 'touch' || !start) return
        commitSwipe(e.clientX - start.x, e.clientY - start.y)
      }}
      className="rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 touch-pan-y"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="p-1.5 rounded-xl bg-[var(--color-accent)]/12 text-[var(--color-accent)] shrink-0">
            <CalendarIcon size={15} />
          </span>
          <h3 className="text-xs font-extrabold text-[var(--color-ink)]">
            {MONTH_NAMES[month - 1]} {year}
          </h3>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-icon-id="home_prev_month"
            aria-label={getIconAriaLabel('home_prev_month')}
            onClick={() => stepMonth(-1)}
            className="p-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]"
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            data-icon-id="home_next_month"
            aria-label={getIconAriaLabel('home_next_month')}
            onClick={() => stepMonth(1)}
            className="p-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <div role="group" aria-label="Calendar layers" className="flex items-center gap-1.5">
        {(['completion', 'rating', 'cycle'] as const).map((opt) => (
          <button
            key={opt}
            type="button"
            aria-pressed={layer === opt}
            onClick={() => setLayer(opt)}
            className={`px-2.5 py-1 rounded-full text-[10px] font-bold capitalize border transition-colors ${
              layer === opt
                ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
            }`}
          >
            {opt}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1 text-center">
        {weekdayHeaders.map((w) => (
          <div key={w} className="text-[10px] font-bold text-[var(--color-ink-soft)] py-0.5">
            {w}
          </div>
        ))}

        {cells.map((cell, idx) => {
          if (!cell) {
            return <div key={`blank-${idx}`} className="aspect-square" />
          }
          const isFuture = cell.date > todayLogicalDate
          const isToday = cell.date === todayLogicalDate
          const day = dayByDate.get(cell.date)
          const count = entryCountByDate.get(cell.date) ?? 0
          const isSaved = Boolean(day?.savedAt)
          const sticker = day?.stickerId ? stickersById.get(day.stickerId) : undefined
          const swatch = day?.colorKey ? getColorSwatch(day.colorKey) : undefined
          const hasCycle = cycles.some(
            (c) => !c.deletedAt && c.startDate <= cell.date && (!c.endDate || c.endDate >= cell.date)
          )
          const isUnsavedWithData = count > 0 && !isSaved && !isFuture

          const completionStyle: React.CSSProperties | undefined =
            layer === 'completion' && !isFuture && count > 0
              ? {
                  backgroundColor:
                    count >= 4
                      ? 'color-mix(in srgb, var(--color-accent) 40%, var(--color-surface))'
                      : count >= 2
                        ? 'color-mix(in srgb, var(--color-accent) 24%, var(--color-surface))'
                        : 'color-mix(in srgb, var(--color-accent) 12%, var(--color-surface))',
                }
              : layer === 'cycle' && hasCycle && !isFuture
                ? { backgroundColor: 'color-mix(in srgb, var(--color-danger) 20%, var(--color-surface))' }
                : heatmapMarker === 'swatch' && swatch
                  ? { backgroundColor: swatch.hex }
                  : undefined

            return (
              <button
                key={cell.date}
                type="button"
                disabled={isFuture}
                onClick={() =>
                  onOpenDayPage
                    ? setPreviewDate((prev) => (prev === cell.date ? null : cell.date))
                    : onSelectDate(cell.date)
                }
                aria-label={`${formatDateForUser(cell.date, { preset: dateFormat })}${count > 0 ? `, ${count} entries` : ''}${isSaved ? ', saved' : isUnsavedWithData ? ', unsaved' : ''}${hasCycle ? ', period' : ''}`}
                style={completionStyle}
                className={`relative aspect-square rounded-xl border flex flex-col items-center justify-center p-0.5 text-[11px] font-bold transition-colors ${
                  isFuture
                    ? 'border-transparent opacity-30 cursor-default text-[var(--color-ink-soft)]'
                    : isToday
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)]'
                      : isSaved || count > 0
                        ? 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)]'
                        : 'border-[var(--color-line)]/50 bg-transparent text-[var(--color-ink-soft)]'
                }`}
              >
                <span className="leading-none text-[10px]">{cell.dayNum}</span>
                {layer === 'rating' && day?.dayRating && FACE_URL_BY_RATING[day.dayRating] ? (
                  <img src={FACE_URL_BY_RATING[day.dayRating]} alt="" className="w-3.5 h-3.5 mt-0.5" />
                ) : layer === 'completion' && heatmapMarker === 'sticker' && sticker ? (
                  <img src={sticker.url} alt="" className="w-3.5 h-3.5 mt-0.5" />
                ) : layer === 'rating' && heatmapMarker === 'face' && day?.dayRating && FACE_URL_BY_RATING[day.dayRating] ? (
                  <img src={FACE_URL_BY_RATING[day.dayRating]} alt="" className="w-3.5 h-3.5 mt-0.5" />
                ) : count > 0 ? (
                  <span className="mt-0.5 w-1.5 h-1.5 rounded-full bg-[var(--color-accent)]" />
                ) : null}
                {layer === 'completion' && isUnsavedWithData && (
                  <span
                    aria-hidden="true"
                    title="Unsaved day"
                    className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-[var(--color-warn)]"
                  />
                )}
                {(layer === 'cycle' || heatmapMarker !== 'swatch') && hasCycle && (
                  <span className="absolute bottom-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-[var(--color-danger)]" />
                )}
              </button>
            )
        })}
      </div>

      {previewDate && (
        <div
          aria-label={`Day preview for ${formatDateForUser(previewDate, { preset: dateFormat })}`}
          className="pt-2.5 border-t border-[var(--color-line)] flex items-center justify-between gap-2"
        >
          <div className="min-w-0">
            <p className="text-xs font-extrabold text-[var(--color-ink)] break-words">
              {dayByDate.get(previewDate)?.title || formatDateForUser(previewDate, { preset: dateFormat })}
            </p>
            <p className="text-[11px] text-[var(--color-ink-soft)] break-words">
              {entryCountByDate.get(previewDate) ?? 0}{' '}
              {(entryCountByDate.get(previewDate) ?? 0) === 1 ? 'entry' : 'entries'}
              {dayByDate.get(previewDate)?.savedAt ? ' · Saved' : ''}
            </p>
            {dayByDate.get(previewDate)?.highlight && (
              <p className="text-[11px] text-[var(--color-ink-soft)] break-words whitespace-normal mt-0.5">
                {dayByDate.get(previewDate)?.highlight}
              </p>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenDayPage && (
              <button
                type="button"
                onClick={() => onOpenDayPage(previewDate)}
                className="px-2.5 py-1 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-[11px] font-bold"
              >
                Day page
              </button>
            )}
            <button
              type="button"
              onClick={() => onSelectDate(previewDate)}
              className="px-2.5 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)]"
            >
              Review
            </button>
          </div>
        </div>
      )}
    </section>
  )
}
