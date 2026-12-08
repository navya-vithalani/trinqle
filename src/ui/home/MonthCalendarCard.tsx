import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  ChevronUp,
  Layers,
} from 'lucide-react'
import type { Answer, Chapter, Cycle, Day, Item, Part, Question } from '../../data/types'
import { CycleRepository, DayRepository, FormRepository } from '../../data/repositories'
import {
  buildMonthLayerCells,
  formatMonthYearFromDate,
  getMonthBounds,
  getMonthLabel,
  listCalendarLayers,
  shiftMonth,
  type CalendarLayerOption,
  type MonthCalendarCell,
} from '../../core/calendar'
import { addDays } from '../../core/logicalDay'
import { formatDateForUser } from '../../core/settings'
import { getStickerById, type StickerItem } from '../../core/stickers'
import type { CalendarLayerMode, DayIdentifierToggles } from '../../core/settings'
import { saveAppSetting } from '../../core/settings'
import { CalendarLayersModal } from './CalendarLayersModal'
import { CalendarLayerDayPreview } from './CalendarLayerDayPreview'

const REMEMBERED_LAYER_KEY = 'trinqle_calendar_layer_id'

interface MonthCalendarCardProps {
  todayLogicalDate: string
  weekStart?: 'Monday' | 'Sunday'
  timeFormat?: '12h' | '24h'
  chapters: Chapter[]
  parts: Part[]
  questions: Question[]
  items?: Item[]
  dayIdentifiers: DayIdentifierToggles
  cycleEnabled: boolean
  defaultLayerMode?: CalendarLayerMode
  customStickers: StickerItem[]
  wordNameMap: Map<string, string>
  refreshToken?: number
  onOpenReadingView: (date: string, isClosed: boolean) => void
  onPartsChanged?: () => void
}

const RATING_CELL_BG: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'bg-[var(--color-danger)]/80 text-[var(--color-on-accent,white)] border-[var(--color-danger)]',
  2: 'bg-[var(--color-warn)]/75 text-[var(--color-on-accent,white)] border-[var(--color-warn)]',
  3: 'bg-[var(--color-accent)]/25 text-[var(--color-ink)] border-[var(--color-accent)]/40',
  4: 'bg-[var(--color-accent)]/55 text-[var(--color-ink)] border-[var(--color-accent)]',
  5: 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]',
}

const RATING_GLYPH: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: '1·!',
  2: '2·~',
  3: '3·•',
  4: '4·+',
  5: '5·++',
}

const CYCLE_STYLE = {
  menstrual_period: {
    bg: 'color-mix(in srgb, var(--color-danger) 85%, transparent)',
    text: 'var(--color-on-accent)',
    badge: 'P',
    label: 'Period',
  },
  follicular: {
    bg: 'color-mix(in srgb, var(--color-accent3) 26%, transparent)',
    text: 'var(--color-ink)',
    badge: 'F',
    label: 'Follicular',
  },
  ovulatory: {
    bg: 'color-mix(in srgb, var(--color-accent2) 28%, transparent)',
    text: 'var(--color-ink)',
    badge: 'O',
    label: 'Ovulatory',
  },
  luteal: {
    bg: 'color-mix(in srgb, var(--color-warn) 28%, transparent)',
    text: 'var(--color-ink)',
    badge: 'L',
    label: 'Luteal',
  },
} as const

export const MonthCalendarCard: React.FC<MonthCalendarCardProps> = ({
  todayLogicalDate,
  weekStart = 'Monday',
  timeFormat = '12h',
  chapters,
  parts,
  questions,
  items = [],
  dayIdentifiers,
  cycleEnabled,
  defaultLayerMode = 'rating',
  customStickers,
  wordNameMap,
  refreshToken = 0,
  onOpenReadingView,
  onPartsChanged,
}) => {
  const [isOpen, setIsOpen] = useState(false)
  const [isManageLayersOpen, setIsManageLayersOpen] = useState(false)
  const [layerToast, setLayerToast] = useState<{ message: string; undoPart?: Part } | null>(null)
  const [localShowOverrides, setLocalShowOverrides] = useState<Record<string, boolean>>({})
  const [visibleMonth, setVisibleMonth] = useState<string>(() =>
    formatMonthYearFromDate(todayLogicalDate)
  )
  const [selectedLayerId, setSelectedLayerId] = useState<string>(() => {
    try {
      const saved = window.localStorage.getItem(REMEMBERED_LAYER_KEY)
      if (saved) return saved
    } catch {
      // Ignore storage failures
    }
    return defaultLayerMode === 'cycle' ? 'cycle' : 'rating'
  })
  const [selectedDate, setSelectedDate] = useState<string | null>(null)

  const [monthDays, setMonthDays] = useState<Day[]>([])
  const [monthAnswers, setMonthAnswers] = useState<Answer[]>([])
  const [allPartAnswers, setAllPartAnswers] = useState<Answer[] | undefined>(undefined)
  const [cycles, setCycles] = useState<Cycle[]>([])

  const swipeState = useRef<{
    source: 'touch' | 'pointer'
    startX: number
    startY: number
    lastX: number
    lastY: number
  } | null>(null)
  const suppressNextClick = useRef(false)
  const chipLongPressTimer = useRef<number | null>(null)
  const chipLongPressStart = useRef<{ x: number; y: number } | null>(null)
  const suppressChipClick = useRef(false)
  const toastTimerRef = useRef<number | null>(null)

  const dayRepo = useMemo(() => new DayRepository(), [])
  const cycleRepo = useMemo(() => new CycleRepository(), [])
  const formRepo = useMemo(() => new FormRepository(), [])

  useEffect(() => {
    setLocalShowOverrides({})
  }, [parts])

  useEffect(() => {
    return () => {
      if (chipLongPressTimer.current !== null) window.clearTimeout(chipLongPressTimer.current)
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  const effectiveParts = useMemo(
    () =>
      parts.map((p) =>
        p.id in localShowOverrides ? { ...p, showInCalendar: localShowOverrides[p.id] } : p
      ),
    [parts, localShowOverrides]
  )

  const availableLayers = useMemo(
    () =>
      listCalendarLayers({
        dayIdentifiers,
        cycleEnabled,
        parts: effectiveParts,
        questions,
        referenceDate: todayLogicalDate,
      }),
    [dayIdentifiers, cycleEnabled, effectiveParts, questions, todayLogicalDate]
  )

  const activeLayer: CalendarLayerOption = useMemo(() => {
    return (
      availableLayers.find((l) => l.id === selectedLayerId) ||
      availableLayers[0] || { id: 'rating', label: 'Day rating', kind: 'rating' }
    )
  }, [availableLayers, selectedLayerId])

  const handleSelectLayer = (layer: CalendarLayerOption) => {
    setSelectedLayerId(layer.id)
    try {
      window.localStorage.setItem(REMEMBERED_LAYER_KEY, layer.id)
    } catch {
      // Ignore storage errors
    }
    const mode: CalendarLayerMode =
      layer.kind === 'cycle' ? 'cycle' : layer.kind === 'rating' ? 'rating' : 'custom'
    saveAppSetting('calendarLayer', mode).catch(() => {})
  }

  const updatePartCalendarVisibility = async (
    part: Part,
    nextShowInCalendar: boolean,
    withUndoToast = false
  ) => {
    setLocalShowOverrides((prev) => ({ ...prev, [part.id]: nextShowInCalendar }))
    if (!nextShowInCalendar && activeLayer.id === `part:${part.id}`) {
      setSelectedLayerId('rating')
      try {
        window.localStorage.setItem(REMEMBERED_LAYER_KEY, 'rating')
      } catch {
        // Ignore storage errors
      }
    }
    await formRepo.savePart({
      ...part,
      showInCalendar: nextShowInCalendar,
      updatedAt: Date.now(),
    })
    onPartsChanged?.()

    if (withUndoToast) {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
      setLayerToast({
        message: `Removed "${part.label}" from Calendar`,
        undoPart: part,
      })
      toastTimerRef.current = window.setTimeout(() => setLayerToast(null), 4000)
    }
  }

  const cancelChipLongPress = () => {
    if (chipLongPressTimer.current !== null) {
      window.clearTimeout(chipLongPressTimer.current)
      chipLongPressTimer.current = null
    }
    chipLongPressStart.current = null
  }

  // Load ONLY days, answers, and cycles needed for the visible month (+ all answers of chosen number part for global quantiles)
  useEffect(() => {
    let cancelled = false
    const { startDate, endDate } = getMonthBounds(visibleMonth)
    const rangeStart = addDays(startDate, -7)
    const rangeEnd = addDays(endDate, 7)

    const loadMonth = async () => {
      try {
        const [daysInMonth, answersInMonth, allCycles] = await Promise.all([
          dayRepo.getDaysInDateRange(rangeStart, rangeEnd),
          dayRepo.getAnswersInDateRange(rangeStart, rangeEnd),
          cycleRepo.getAllCycles(),
        ])

        let globalNumAnswers: Answer[] | undefined
        if (activeLayer.kind === 'part' && activeLayer.part?.kind === 'number') {
          globalNumAnswers = await dayRepo.getAnswersForPart(activeLayer.part.id)
        }

        if (!cancelled) {
          setMonthDays(daysInMonth)
          setMonthAnswers(answersInMonth)
          setAllPartAnswers(globalNumAnswers)
          setCycles(allCycles)
        }
      } catch (err) {
        console.error('Failed to load calendar month data:', err)
      }
    }

    void loadMonth()
    return () => {
      cancelled = true
    }
  }, [visibleMonth, activeLayer.id, activeLayer.kind, activeLayer.part, refreshToken, dayRepo, cycleRepo])

  const weekdayHeaders =
    weekStart === 'Monday'
      ? ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
      : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

  const cells = useMemo(
    () =>
      buildMonthLayerCells({
        yearMonth: visibleMonth,
        todayLogicalDate,
        days: monthDays,
        monthAnswers,
        allPartAnswersForQuantiles: allPartAnswers,
        chapters,
        cycles,
        activeLayer,
        weekStart,
      }),
    [visibleMonth, todayLogicalDate, monthDays, monthAnswers, allPartAnswers, chapters, cycles, activeLayer, weekStart]
  )

  const itemsById = useMemo(
    () => new Map(items.map((item) => [item.id, item])),
    [items]
  )

  const selectedCell: MonthCalendarCell | undefined = useMemo(
    () => cells.find((c) => c.date === selectedDate),
    [cells, selectedDate]
  )

  const selectedCellAnswers = useMemo(() => {
    if (!selectedCell) return []
    return monthAnswers.filter((a) => a.date === selectedCell.date && !a.deletedAt)
  }, [monthAnswers, selectedCell])

  const pointerCleanupRef = useRef<(() => void) | null>(null)

  const detachPointerSwipe = () => {
    pointerCleanupRef.current?.()
    pointerCleanupRef.current = null
  }

  useEffect(() => detachPointerSwipe, [])

  const finishSwipe = (source: 'touch' | 'pointer', endX?: number, endY?: number) => {
    if (source === 'pointer') {
      detachPointerSwipe()
    }
    const curr = swipeState.current
    if (!curr || curr.source !== source) return
    const fx = endX ?? curr.lastX
    const fy = endY ?? curr.lastY
    const dx = fx - curr.startX
    const dy = fy - curr.startY
    swipeState.current = null

    if (Math.abs(dx) >= 40 && Math.abs(dx) > Math.abs(dy)) {
      suppressNextClick.current = true
      window.setTimeout(() => {
        suppressNextClick.current = false
      }, 250)
      // Finger right-to-left (dx < 0) -> next month; left-to-right (dx > 0) -> previous month
      setVisibleMonth((m) => shiftMonth(m, dx < 0 ? 1 : -1))
      setSelectedDate(null)
    }
  }

  const moveSwipe = (source: 'touch' | 'pointer', x: number, y: number) => {
    const curr = swipeState.current
    if (!curr || curr.source !== source) return
    curr.lastX = x
    curr.lastY = y
  }

  const beginSwipe = (source: 'touch' | 'pointer', x: number, y: number) => {
    if (source === 'pointer') {
      detachPointerSwipe()
      const onWinMove = (ev: PointerEvent) => {
        if (ev.pointerType === 'touch') return
        moveSwipe('pointer', ev.clientX, ev.clientY)
      }
      const onWinUp = (ev: PointerEvent) => {
        if (ev.pointerType === 'touch') return
        finishSwipe('pointer', ev.clientX, ev.clientY)
      }
      const onWinCancel = (ev: PointerEvent) => {
        if (ev.pointerType === 'touch') return
        finishSwipe('pointer')
      }
      window.addEventListener('pointermove', onWinMove)
      window.addEventListener('pointerup', onWinUp)
      window.addEventListener('pointercancel', onWinCancel)
      pointerCleanupRef.current = () => {
        window.removeEventListener('pointermove', onWinMove)
        window.removeEventListener('pointerup', onWinUp)
        window.removeEventListener('pointercancel', onWinCancel)
      }
    }
    swipeState.current = { source, startX: x, startY: y, lastX: x, lastY: y }
    suppressNextClick.current = false
  }

  const monthLabel = getMonthLabel(visibleMonth)

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-expanded={false}
        aria-label="Expand Monthly calendar"
        className="w-full sticker-card px-4 py-3 flex items-center justify-between gap-2 text-left hover:border-[var(--color-accent)] transition-colors"
      >
        <div className="min-w-0 flex items-center gap-2">
          <CalendarIcon size={15} className="text-[var(--color-accent)] shrink-0" />
          <span className="text-sm font-bold text-[var(--color-ink)] break-words">
            Monthly calendar
          </span>
          <span className="text-[11px] text-[var(--color-ink-soft)] shrink-0">
            · {monthLabel}
          </span>
        </div>
        <ChevronDown size={15} className="text-[var(--color-ink-soft)] shrink-0" />
      </button>
    )
  }

  return (
    <div
      className="sticker-card p-3.5 space-y-3"
      aria-label="Monthly calendar"
      style={{ touchAction: 'pan-y' }}
      onPointerDown={(e) => {
        if (e.pointerType === 'touch') return
        beginSwipe('pointer', e.clientX, e.clientY)
      }}
      onPointerMove={(e) => {
        if (e.pointerType === 'touch') return
        moveSwipe('pointer', e.clientX, e.clientY)
      }}
      onPointerUp={(e) => {
        if (e.pointerType === 'touch') return
        finishSwipe('pointer', e.clientX, e.clientY)
      }}
      onPointerCancel={(e) => {
        if (e.pointerType === 'touch') return
        finishSwipe('pointer')
      }}
      onTouchStart={(e) => {
        const t = e.touches[0]
        if (t) beginSwipe('touch', t.clientX, t.clientY)
      }}
      onTouchMove={(e) => {
        const t = e.touches[0]
        if (t) moveSwipe('touch', t.clientX, t.clientY)
      }}
      onTouchEnd={(e) => {
        const t = e.changedTouches[0]
        finishSwipe('touch', t?.clientX, t?.clientY)
      }}
      onTouchCancel={() => {
        finishSwipe('touch')
      }}
    >
      {/* Card Header: Title + Collapse toggle + Month Switcher */}
      <div className="space-y-2 border-b border-[var(--color-line)] pb-2.5">
        <button
          type="button"
          onClick={() => setIsOpen(false)}
          aria-expanded={true}
          aria-label="Collapse Monthly calendar"
          className="w-full flex items-center justify-between gap-2 text-left"
        >
          <div className="flex items-center gap-1.5">
            <CalendarIcon size={15} className="text-[var(--color-accent)]" />
            <h3 className="text-xs font-extrabold text-[var(--color-ink)]">Monthly calendar</h3>
          </div>
          <ChevronUp size={15} className="text-[var(--color-ink-soft)] shrink-0" />
        </button>

        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[var(--color-accent)]">{monthLabel}</span>
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-icon-id="home_prev_month"
              onClick={() => {
                setVisibleMonth((m) => shiftMonth(m, -1))
                setSelectedDate(null)
              }}
              aria-label="Previous month"
              className="p-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink)] hover:border-[var(--color-accent)]"
            >
              <ChevronLeft size={14} />
            </button>
            <button
              type="button"
              data-icon-id="home_next_month"
              onClick={() => {
                setVisibleMonth((m) => shiftMonth(m, 1))
                setSelectedDate(null)
              }}
              aria-label="Next month"
              className="p-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink)] hover:border-[var(--color-accent)]"
            >
              <ChevronRight size={14} />
            </button>
          </div>
        </div>
      </div>

      {/* Layer Chips Row */}
      <div
        className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5"
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          data-icon-id="calendar_manage_layers"
          aria-label="Manage calendar parts"
          title="Add or remove calendar parts"
          onClick={() => setIsManageLayersOpen(true)}
          className="p-1.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-accent)] hover:border-[var(--color-accent)] shrink-0 transition-colors"
        >
          <Layers size={12} />
        </button>
        {availableLayers.map((layer) => {
          const active = activeLayer.id === layer.id
          const isPartLayer = layer.kind === 'part' && Boolean(layer.part)
          return (
            <button
              key={layer.id}
              type="button"
              aria-label={layer.retired ? `${layer.label} (retired)` : layer.label}
              title={
                isPartLayer
                  ? `${layer.retired ? 'Retired part · ' : ''}Tap to select, hold to remove from Calendar`
                  : layer.label
              }
              onClick={() => {
                if (suppressChipClick.current) {
                  suppressChipClick.current = false
                  return
                }
                handleSelectLayer(layer)
              }}
              onPointerDown={(e) => {
                if (!isPartLayer || !layer.part) return
                const targetPart = layer.part
                suppressChipClick.current = false
                chipLongPressStart.current = { x: e.clientX, y: e.clientY }
                cancelChipLongPress()
                chipLongPressStart.current = { x: e.clientX, y: e.clientY }
                chipLongPressTimer.current = window.setTimeout(() => {
                  suppressChipClick.current = true
                  chipLongPressTimer.current = null
                  void updatePartCalendarVisibility(targetPart, false, true)
                }, 500)
              }}
              onPointerMove={(e) => {
                if (!chipLongPressStart.current) return
                const dx = e.clientX - chipLongPressStart.current.x
                const dy = e.clientY - chipLongPressStart.current.y
                if (dx * dx + dy * dy > 64) {
                  cancelChipLongPress()
                }
              }}
              onPointerUp={cancelChipLongPress}
              onPointerCancel={cancelChipLongPress}
              onPointerLeave={cancelChipLongPress}
              onContextMenu={(e) => {
                if (isPartLayer) e.preventDefault()
              }}
              aria-pressed={active}
              className={`px-2.5 py-1 rounded-full text-[11px] font-bold whitespace-nowrap border transition-colors select-none ${
                active
                  ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                  : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
              } ${layer.retired ? 'opacity-55 saturate-50 italic' : ''}`}
            >
              {layer.label}
              {layer.retired ? ' · retired' : ''}
            </button>
          )
        })}
      </div>

      {layerToast && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)] text-[11px] text-[var(--color-ink)]"
        >
          <span className="break-words min-w-0">{layerToast.message}</span>
          {layerToast.undoPart && (
            <button
              type="button"
              onClick={() => {
                const restoreTarget = layerToast.undoPart
                setLayerToast(null)
                if (restoreTarget) {
                  void updatePartCalendarVisibility(restoreTarget, true, false)
                }
              }}
              className="font-bold text-[var(--color-accent)] hover:underline shrink-0"
            >
              Undo
            </button>
          )}
        </div>
      )}

      {/* Weekday Header */}
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-bold text-[var(--color-ink-soft)]">
        {weekdayHeaders.map((wd) => (
          <div key={wd} className="py-0.5">
            {wd}
          </div>
        ))}
      </div>

      {/* Month Grid (swipeable left/right across months) */}
      <div
        data-testid="month-calendar-grid"
        style={{ touchAction: 'pan-y' }}
        className="grid grid-cols-7 gap-1 select-none"
      >
        {cells.map((cell) => {
          const isSelected = selectedDate === cell.date
          const disp = cell.layerDisplay

          let extraClass =
            'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-ink)]'
          let customStyle: React.CSSProperties | undefined
          let subSymbol: React.ReactNode = null

          if (disp.kind === 'rating') {
            extraClass = RATING_CELL_BG[disp.rating]
            subSymbol = <span className="text-[8px] font-bold leading-none">{RATING_GLYPH[disp.rating]}</span>
          } else if (disp.kind === 'colour') {
            customStyle = { backgroundColor: disp.hex, borderColor: disp.hex, color: 'var(--color-on-accent)' }
            extraClass = ''
          } else if (disp.kind === 'sticker') {
            const st = getStickerById(disp.stickerId, customStickers)
            if (st) {
              subSymbol = <img src={st.url} alt="" className="w-4 h-4 object-contain" />
            }
          } else if (disp.kind === 'cycle') {
            const st = disp.isPeriodDay
              ? CYCLE_STYLE.menstrual_period
              : disp.phase === 'ovulatory'
                ? CYCLE_STYLE.ovulatory
                : disp.phase === 'luteal'
                  ? CYCLE_STYLE.luteal
                  : CYCLE_STYLE.follicular
            customStyle = { backgroundColor: st.bg, color: st.text }
            extraClass = 'border-[var(--color-line)]'
            subSymbol = <span className="text-[8px] font-extrabold leading-none">{st.badge}</span>
          } else if (disp.kind === 'scale') {
            const opacity = [0.2, 0.38, 0.56, 0.78, 1][disp.step - 1]
            const scalePct = Math.round((Math.min(10, Math.max(0, disp.value)) / 10) * 100)
            customStyle = { backgroundColor: 'var(--color-accent)', opacity }
            extraClass = disp.step >= 3 ? 'text-[var(--color-on-accent,white)] border-[var(--color-accent)]' : 'text-[var(--color-ink)] border-[var(--color-accent)]/40'
            subSymbol = <span className="text-[7.5px] font-bold leading-none">{scalePct}%</span>
          } else if (disp.kind === 'yesno') {
            extraClass = disp.done
              ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
              : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border-[var(--color-line)]'
            subSymbol = <span className="text-[9px] font-bold leading-none">{disp.done ? '✓' : '–'}</span>
          } else if (disp.kind === 'number') {
            const opacity = [0.2, 0.38, 0.56, 0.78, 1][disp.bucket - 1]
            customStyle = { backgroundColor: 'var(--color-accent)', opacity }
            extraClass = disp.bucket >= 3 ? 'text-[var(--color-on-accent,white)] border-[var(--color-accent)]' : 'text-[var(--color-ink)] border-[var(--color-accent)]/40'
            subSymbol = <span className="text-[8px] font-bold leading-none">{disp.value}</span>
          }

          // Faint chapter boundary brackets
          const edgeClass =
            cell.chapterEdge === 'start'
              ? 'border-l-[3px] border-l-[var(--color-accent)]'
              : cell.chapterEdge === 'end'
                ? 'border-r-[3px] border-r-[var(--color-accent)]'
                : cell.chapterEdge === 'both'
                  ? 'border-x-[3px] border-x-[var(--color-accent)]'
                  : ''

          return (
            <button
              key={cell.date}
              type="button"
              draggable={false}
              data-cal-date={cell.date}
              data-adjacent-month={cell.isAdjacentMonth ? 'true' : undefined}
              aria-label={`${formatDateForUser(cell.date)}${cell.isAdjacentMonth ? ' (outside month)' : cell.day ? ', entry present' : ''}`}
              aria-pressed={isSelected}
              onClick={() => {
                if (suppressNextClick.current) return
                if (cell.isAdjacentMonth) {
                  setVisibleMonth(formatMonthYearFromDate(cell.date))
                  setSelectedDate(cell.date)
                  return
                }
                setSelectedDate((curr) => (curr === cell.date ? null : cell.date))
              }}
              style={{ ...customStyle, touchAction: 'pan-y' }}
              className={`aspect-square rounded-[var(--radius-s)] border flex flex-col items-center justify-center p-0.5 text-[10px] font-bold transition-all active:scale-95 ${extraClass} ${edgeClass} ${
                isSelected
                  ? 'ring-2 ring-[var(--color-accent)] ring-offset-1'
                  : cell.isToday
                    ? 'ring-2 ring-[var(--color-ink)] ring-offset-1'
                    : ''
              } ${
                cell.isAdjacentMonth
                  ? 'opacity-35 saturate-50'
                  : cell.isFuture && disp.kind === 'empty'
                    ? 'opacity-45'
                    : ''
              }`}
            >
              <span className="leading-none">{cell.dayOfMonth}</span>
              {subSymbol && <div className="mt-0.5">{subSymbol}</div>}
            </button>
          )
        })}
      </div>

      {/* Matching Legend */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--color-ink-soft)] pt-1 border-t border-[var(--color-line)]/50">
        {activeLayer.kind === 'rating' && (
          <div className="flex items-center gap-2">
            <span>Awful (1·!) → Great (5·++)</span>
          </div>
        )}
        {activeLayer.kind === 'cycle' && (
          <div className="flex flex-wrap items-center gap-2.5">
            {Object.values(CYCLE_STYLE).map((st) => (
              <span key={st.label} className="inline-flex items-center gap-1">
                <span
                  className="w-3 h-3 rounded-xs inline-flex items-center justify-center text-[8px] font-extrabold"
                  style={{ backgroundColor: st.bg, color: st.text }}
                >
                  {st.badge}
                </span>
                {st.label}
              </span>
            ))}
          </div>
        )}
        {activeLayer.kind === 'part' && activeLayer.part?.kind === 'number' && (
          <span>5 global quantile buckets (all chapters)</span>
        )}
        {activeLayer.kind === 'part' && activeLayer.part?.kind === 'scale' && (
          <span>0–100% heat ramp</span>
        )}
        {activeLayer.kind === 'part' && activeLayer.part?.kind === 'yesno' && (
          <span>✓ Yes · – No</span>
        )}
        {(activeLayer.kind === 'colour' || activeLayer.kind === 'sticker') && (
          <span>Showing {activeLayer.label.toLowerCase()} per day</span>
        )}
        <span className="ml-auto">Swipe month</span>
      </div>

      {/* Layer-aware Day Detail Panel (quiet future notice or layer-tailored preview) */}
      {selectedCell &&
        (selectedCell.isFuture ? (
          <div
            role="status"
            className="mt-2.5 p-3 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] space-y-0.5"
          >
            <p className="text-[11px] font-bold text-[var(--color-accent)]">
              {formatDateForUser(selectedCell.date)}
            </p>
            <p className="text-xs text-[var(--color-ink-soft)]">This day opens on the day.</p>
          </div>
        ) : (
          <CalendarLayerDayPreview
            cell={selectedCell}
            activeLayer={activeLayer}
            questions={questions}
            parts={effectiveParts}
            dayAnswers={selectedCellAnswers}
            itemsById={itemsById}
            timeFormat={timeFormat}
            dayIdentifiers={dayIdentifiers}
            customStickers={customStickers}
            wordNameMap={wordNameMap}
            onOpenReadingView={onOpenReadingView}
          />
        ))}

      <CalendarLayersModal
        isOpen={isManageLayersOpen}
        parts={effectiveParts}
        questions={questions}
        todayLogicalDate={todayLogicalDate}
        onTogglePart={(part, next) => void updatePartCalendarVisibility(part, next, false)}
        onClose={() => setIsManageLayersOpen(false)}
      />
    </div>
  )
}
