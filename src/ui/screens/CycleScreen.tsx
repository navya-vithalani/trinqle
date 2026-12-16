import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Pencil, Sparkles } from 'lucide-react'
import type { Cycle } from '../../data/types'
import { CycleRepository } from '../../data/repositories'
import {
  PHASE_BORDER_COLORS,
  PHASE_COLORS,
  buildCycleRows,
  getCycleBannerSummary,
  getPhaseForCycleDay,
  isEarlyEnd,
  isEarlyPeriodStart,
  type CycleRowSummary,
} from '../../core/cycle'
import { useBackLayer } from '../hooks/useBackLayer'
import { CyclePastPeriodsCard } from '../cycle/CyclePastPeriodsCard'
import { CycleDetailModal, CycleEditDatesModal } from '../cycle/CycleModals'
import { logicalDateFromBoundary } from '../../core/logicalDay'
import { loadAppSettings } from '../../core/settings'

interface CycleScreenProps {
  onBack: () => void
  onChanged: () => Promise<void> | void
}

const cycleRepo = new CycleRepository()

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  }
}

function describeArc(cx: number, cy: number, r: number, startAngle: number, endAngle: number) {
  const start = polarToCartesian(cx, cy, r, endAngle)
  const end = polarToCartesian(cx, cy, r, startAngle)
  const largeArc = endAngle - startAngle <= 180 ? '0' : '1'
  return `M ${start.x} ${start.y} A ${r} ${r} 0 ${largeArc} 0 ${end.x} ${end.y}`
}

export const CycleScreen: React.FC<CycleScreenProps> = ({ onBack, onChanged }) => {
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const showToast = (msg: string) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage((cur) => (cur === msg ? null : cur)), 2400)
  }
  const [cycles, setCycles] = useState<Cycle[]>([])
  const [predictionsEnabled, setPredictionsEnabled] = useState(true)
  const [dayStartsAt, setDayStartsAt] = useState('03:00')
  const [periodViewMode, setPeriodViewMode] = useState<'whole' | 'period'>('whole')
  const [detailRow, setDetailRow] = useState<CycleRowSummary | null>(null)
  const [confirmEarlyEnd, setConfirmEarlyEnd] = useState(false)
  const [confirmEarlyStartDays, setConfirmEarlyStartDays] = useState<number | null>(null)
  useBackLayer(confirmEarlyStartDays !== null, () => setConfirmEarlyStartDays(null), {
    scrollLock: true,
  })
  useBackLayer(confirmEarlyEnd, () => setConfirmEarlyEnd(false), { scrollLock: true })
  const [isEditCurrentCycleOpen, setIsEditCurrentCycleOpen] = useState(false)
  const [editedStartDate, setEditedStartDate] = useState('')
  const [editedEndDate, setEditedEndDate] = useState('')
  const [loading, setLoading] = useState(true)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [settings, allCycles] = await Promise.all([
        loadAppSettings(),
        cycleRepo.getAllCycles(),
      ])
      setPredictionsEnabled(Boolean(settings.cyclePredictions))
      setDayStartsAt(settings.dayStartsAt)
      setCycles(allCycles)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const todayLogicalDate = logicalDateFromBoundary(new Date(), dayStartsAt)

  const summary = useMemo(
    () =>
      getCycleBannerSummary({
        cycles,
        todayLogicalDate,
        predictionsEnabled,
      }),
    [cycles, todayLogicalDate, predictionsEnabled]
  )

  const rows = useMemo(
    () =>
      buildCycleRows({
        cycles,
        answers: [],
        parts: [],
        todayLogicalDate,
      }),
    [cycles, todayLogicalDate]
  )

  const earlyStartCheck = !summary.activeCycle
    ? isEarlyPeriodStart(cycles, todayLogicalDate)
    : { early: false, daysSinceEnded: null }

  const handleQuickStart = async (force = false) => {
    if (!force && earlyStartCheck.early && earlyStartCheck.daysSinceEnded !== null) {
      setConfirmEarlyStartDays(earlyStartCheck.daysSinceEnded)
      return
    }
    await cycleRepo.startCycle(todayLogicalDate)
    setConfirmEarlyStartDays(null)
    await loadData()
    await onChanged()
    showToast('Period started today')
  }

  const handleQuickEnd = async (force = false) => {
    const active = summary.activeCycle
    if (!active) return
    if (!force && isEarlyEnd(active.startDate, todayLogicalDate)) {
      setConfirmEarlyEnd(true)
      return
    }
    await cycleRepo.endCycle(active.id, todayLogicalDate)
    setConfirmEarlyEnd(false)
    await loadData()
    await onChanged()
    showToast('Period ended today')
  }

  const openCurrentCycleDateEditor = () => {
    const active = summary.activeCycle
    if (!active) return
    setEditedStartDate(active.startDate)
    setEditedEndDate(active.endDate || '')
    setIsEditCurrentCycleOpen(true)
  }

  const handleSaveCurrentCycleDates = async () => {
    const active = summary.activeCycle
    if (!active || !editedStartDate) return
    if (editedStartDate > todayLogicalDate || (editedEndDate && editedEndDate > todayLogicalDate)) {
      showToast('Cycle dates cannot be in the future')
      return
    }
    if (editedEndDate && editedEndDate < editedStartDate) {
      showToast('End date must be on or after the start date')
      return
    }
    await cycleRepo.updateCycle({
      ...active,
      startDate: editedStartDate,
      endDate: editedEndDate || undefined,
    })
    setIsEditCurrentCycleOpen(false)
    await loadData()
    await onChanged()
  }

  const handleDeleteCycle = async (cycleId: string) => {
    await cycleRepo.deleteCycle(cycleId)
    setDetailRow(null)
    await loadData()
    await onChanged()
    showToast('Period deleted')
  }

  const showPhasesOnRing =
    predictionsEnabled &&
    summary.stats.hasEnoughData &&
    summary.stats.isRegular &&
    summary.stats.averageLengthDays !== null

  const ringLength = showPhasesOnRing
    ? Math.max(15, Math.round(summary.stats.averageLengthDays || 28))
    : 28
  const bleedDays = Math.max(1, Math.min(10, Math.round(summary.stats.averageBleedDays || 5)))
  const currentDay = summary.cycleDay ? Math.min(ringLength, Math.max(1, summary.cycleDay)) : null

  const phaseArcs = useMemo(() => {
    if (!showPhasesOnRing) return []
    const items: Array<{ start: number; end: number; stroke: string; label: string }> = []
    let cursor = 1
    while (cursor <= ringLength) {
      const p = getPhaseForCycleDay(cursor, ringLength, bleedDays).phase
      let end = cursor
      while (
        end + 1 <= ringLength &&
        getPhaseForCycleDay(end + 1, ringLength, bleedDays).phase === p
      ) {
        end++
      }
      const startDeg = ((cursor - 1) / ringLength) * 360
      const endDeg = Math.min(359.5, (end / ringLength) * 360 - 1.5)
      if (endDeg > startDeg) {
        items.push({
          start: startDeg,
          end: endDeg,
          stroke: PHASE_BORDER_COLORS[p],
          label: p,
        })
      }
      cursor = end + 1
    }
    return items
  }, [showPhasesOnRing, ringLength, bleedDays])

  const markerPos = useMemo(() => {
    if (!currentDay) return null
    const deg = ((currentDay - 0.5) / ringLength) * 360
    return polarToCartesian(80, 80, 58, deg)
  }, [currentDay, ringLength])

  return (
    <div className="min-h-screen bg-[var(--color-bg)] text-[var(--color-ink)] pb-16">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-line)] px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
            data-icon-id="back_arrow"
            onClick={onBack}
            aria-label="Back"
            className="p-2 rounded-lg hover:bg-[var(--color-bg)] text-[var(--color-ink)] transition-colors"
          >
            <ArrowLeft size={18} />
          </button>
          <div>
            <h1 className="text-base font-bold leading-tight">Cycle</h1>
            <p className="text-[11px] text-[var(--color-muted)]">Personal observational rhythm</p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!summary.activeCycle ? (
            <button
              type="button"
              onClick={() => void handleQuickStart(false)}
              className={
                earlyStartCheck.early
                  ? 'px-2.5 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] text-xs font-medium transition-colors'
                  : 'px-3 py-1.5 rounded-lg bg-[var(--color-danger)] hover:opacity-90 text-[var(--color-on-accent,white)] text-xs font-bold transition-opacity'
              }
            >
              Start period
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={openCurrentCycleDateEditor}
                aria-label="Edit current cycle dates"
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-semibold"
              >
                <Pencil size={12} />
                Edit dates
              </button>
              <button
                type="button"
                onClick={() => void handleQuickEnd(false)}
                className="px-3 py-1.5 rounded-lg bg-[var(--color-ink)] text-[var(--color-surface)] text-xs font-bold transition-opacity hover:opacity-90"
              >
                End period
              </button>
            </>
          )}
        </div>
      </header>

      <main className="max-w-2xl mx-auto px-4 py-5 space-y-5">
        {toastMessage && (
          <div
            role="status"
            className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-[var(--color-ink)] text-[var(--color-surface)] text-xs font-semibold py-1.5 px-4 rounded-full shadow-lg"
          >
            {toastMessage}
          </div>
        )}
        {confirmEarlyEnd && summary.activeCycle && (
          <div className="p-3 rounded-[var(--radius-m)] bg-[var(--color-surface)] border border-[var(--color-danger)]/40 flex items-center justify-between gap-3 text-xs">
            <span>This period is under 3 days. End period today anyway?</span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setConfirmEarlyEnd(false)}
                className="px-2.5 py-1 rounded border border-[var(--color-line)] text-[var(--color-muted)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleQuickEnd(true)}
                className="px-2.5 py-1 rounded bg-[var(--color-danger)] text-[var(--color-on-accent,white)] font-semibold"
              >
                End today
              </button>
            </div>
          </div>
        )}

        {/* Top narrative card + Pastel Cycle Ring */}
        <section className="p-5 bg-[var(--color-surface)] border border-[var(--color-line)] rounded-[var(--radius-l)] space-y-4">
          <div className="flex flex-col sm:flex-row items-center gap-5">
            {/* Cycle Ring SVG */}
            <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
              <svg viewBox="0 0 160 160" className="w-40 h-40" aria-label="Cycle ring">
                <circle
                  cx="80"
                  cy="80"
                  r="58"
                  fill="none"
                  stroke="var(--color-line)"
                  strokeWidth="12"
                />
                {showPhasesOnRing ? (
                  phaseArcs.map((arc, idx) => (
                    <path
                      key={idx}
                      d={describeArc(80, 80, 58, arc.start, arc.end)}
                      fill="none"
                      stroke={arc.stroke}
                      strokeWidth="12"
                      strokeLinecap="round"
                    />
                  ))
                ) : (
                  <circle
                    cx="80"
                    cy="80"
                    r="58"
                    fill="none"
                    stroke="rgba(244, 63, 94, 0.25)"
                    strokeWidth="12"
                    strokeDasharray="4 4"
                  />
                )}
                {markerPos && (
                  <circle
                    cx={markerPos.x}
                    cy={markerPos.y}
                    r="6"
                    fill="var(--color-ink)"
                    stroke="var(--color-surface)"
                    strokeWidth="2"
                  />
                )}
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-3">
                <span className="text-lg font-extrabold text-[var(--color-ink)]">
                  {summary.dayLabel}
                </span>
                <span className="text-[11px] font-medium text-[var(--color-muted)] leading-tight">
                  {summary.phaseLabel}
                </span>
              </div>
            </div>

            {/* Where you are sentence & quiet facts */}
            <div className="flex-1 space-y-3 text-center sm:text-left">
              <p className="text-sm font-medium text-[var(--color-ink)] leading-relaxed">
                {summary.narrativeSummary}
              </p>

              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 text-[11px]">
                <span className="px-2.5 py-1 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] font-semibold">
                  {summary.stats.cycleCount} cycle{summary.stats.cycleCount === 1 ? '' : 's'} logged
                </span>
                {summary.stats.averageLengthDays !== null && (
                  <span className="px-2.5 py-1 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)]">
                    Avg {summary.stats.averageLengthDays}d
                  </span>
                )}
                {summary.stats.lengthRange && (
                  <span className="px-2.5 py-1 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)]">
                    Range {summary.stats.lengthRange[0]}–{summary.stats.lengthRange[1]}d
                  </span>
                )}
                <span className="px-2.5 py-1 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)]">
                  {summary.stats.regularity === 'regular'
                    ? 'Steady rhythm'
                    : summary.stats.regularity === 'variable'
                      ? 'Variable rhythm'
                      : 'Observing'}
                </span>
              </div>

              {!showPhasesOnRing && (
                <p className="text-[11px] text-[var(--color-muted)]">
                  {!predictionsEnabled
                    ? 'Predictions are turned off in Settings — showing your logged rhythm only.'
                    : summary.stats.regularity === 'variable'
                      ? 'Recorded cycle lengths vary widely, so phase predictions are hidden.'
                      : 'Phase ranges appear once 3 completed cycles show a steady pattern.'}
                </p>
              )}
            </div>
          </div>

          {showPhasesOnRing && (
            <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-[var(--color-line)] text-[11px] text-[var(--color-muted)]">
              {(
                [
                  ['menstrual', 'Period'],
                  ['follicular', 'Follicular'],
                  ['ovulatory', 'Ovulatory'],
                  ['luteal', 'Luteal'],
                ] as const
              ).map(([key, label]) => (
                <span key={key} className="inline-flex items-center gap-1.5">
                  <span
                    className="w-2.5 h-2.5 rounded-full border"
                    style={{
                      backgroundColor: PHASE_COLORS[key],
                      borderColor: PHASE_BORDER_COLORS[key],
                    }}
                  />
                  <span>{label}</span>
                </span>
              ))}
            </div>
          )}
        </section>

        <CyclePastPeriodsCard
          loading={loading}
          rows={rows}
          periodViewMode={periodViewMode}
          setPeriodViewMode={setPeriodViewMode}
          scaleParts={[]}
          selectedScalePartId=""
          selectedScaleRetired={false}
          setSelectedScalePartId={() => {}}
          partDisplayName={() => ''}
          onSelectRow={setDetailRow}
        />

        <section className="p-5 bg-[var(--color-surface)] border-2 border-dashed border-[var(--color-line)] rounded-[var(--radius-l)] space-y-2">
          <div className="flex items-center gap-2">
            <Sparkles size={15} className="text-[var(--color-accent)]" />
            <h2 className="text-sm font-bold text-[var(--color-ink)]">Cycle trends &amp; observations</h2>
          </div>
          <p className="text-xs font-semibold text-[var(--color-accent)]">
            Placeholder until phase 5
          </p>
          <p className="text-xs text-[var(--color-ink-soft)]">
            Period-conditional trends, cycle-day pattern charts, and k-of-n observations will connect to your Studio qubits in Phase 5.
          </p>
        </section>
      </main>

      <CycleEditDatesModal
        isOpen={Boolean(isEditCurrentCycleOpen && summary.activeCycle)}
        todayLogicalDate={todayLogicalDate}
        editedStartDate={editedStartDate}
        editedEndDate={editedEndDate}
        setEditedStartDate={setEditedStartDate}
        setEditedEndDate={setEditedEndDate}
        onClose={() => setIsEditCurrentCycleOpen(false)}
        onSave={() => void handleSaveCurrentCycleDates()}
      />

      <CycleDetailModal
        detailRow={detailRow}
        flaggedParts={[]}
        onClose={() => setDetailRow(null)}
        onDeleteCycle={(id) => void handleDeleteCycle(id)}
      />

      {confirmEarlyStartDays !== null && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Start a new period?"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmEarlyStartDays(null)
          }}
        >
          <div className="w-full max-w-xs bg-[var(--color-surface)] border-2 border-[var(--color-line)] rounded-[var(--radius-l)] p-4 space-y-3 shadow-xl">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Start a new period?</h3>
            <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
              Your last period ended {confirmEarlyStartDays}{' '}
              {confirmEarlyStartDays === 1 ? 'day' : 'days'} ago, which is earlier than usual. Start
              a new period anyway?
            </p>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setConfirmEarlyStartDays(null)}
                className="flex-1 py-2 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleQuickStart(true)}
                className="flex-1 py-2 rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-accent,white)] text-xs font-bold"
              >
                Start period
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
