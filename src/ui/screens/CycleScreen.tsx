import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Calendar, Droplets, Sparkles, Trash2, X } from 'lucide-react'
import type { Answer, Cycle, Part, Question } from '../../data/types'
import { CycleRepository, DayRepository, FormRepository } from '../../data/repositories'
import {
  PHASE_BORDER_COLORS,
  PHASE_COLORS,
  buildCycleRows,
  calculateCycleDayPatterns,
  evaluateCycleTargetedInsights,
  getCycleBannerSummary,
  getPhaseForCycleDay,
  isEarlyEnd,
  type CycleRowSummary,
} from '../../core/cycle'
import { logicalDate } from '../../core/logicalDay'
import { loadAppSettings } from '../../core/settings'

interface CycleScreenProps {
  onBack: () => void
  onChanged: () => Promise<void> | void
}

const cycleRepo = new CycleRepository()
const dayRepo = new DayRepository()
const formRepo = new FormRepository()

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
  const [answers, setAnswers] = useState<Answer[]>([])
  const [parts, setParts] = useState<Part[]>([])
  const [questions, setQuestions] = useState<Question[]>([])
  const [predictionsEnabled, setPredictionsEnabled] = useState(true)
  const [formWindowStart, setFormWindowStart] = useState('21:00')
  const [formWindowEnd, setFormWindowEnd] = useState('03:00')
  const [selectedScalePartId, setSelectedScalePartId] = useState<string>('')
  const [selectedPatternPartId, setSelectedPatternPartId] = useState<string>('')
  const [detailRow, setDetailRow] = useState<CycleRowSummary | null>(null)
  const [confirmEarlyEnd, setConfirmEarlyEnd] = useState(false)
  const [loading, setLoading] = useState(true)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [settings, allCycles, allAnswers, allParts, allQuestions] = await Promise.all([
        loadAppSettings(),
        cycleRepo.getAllCycles(),
        dayRepo.getAllAnswers(),
        formRepo.getParts(),
        formRepo.getQuestions(),
      ])
      setPredictionsEnabled(Boolean(settings.cyclePredictions))
      setFormWindowStart(settings.formWindowStart)
      setFormWindowEnd(settings.formWindowEnd)
      setCycles(allCycles)
      setAnswers(allAnswers)
      setParts(allParts)
      setQuestions(allQuestions)

      const scaleParts = allParts.filter((p) => !p.deletedAt && p.kind === 'scale')
      const flagged = allParts.filter(
        (p) =>
          !p.deletedAt &&
          p.showOnCycle &&
          (p.kind === 'scale' || p.kind === 'yesno' || p.kind === 'number')
      )
      setSelectedScalePartId((prev) => {
        if (prev && scaleParts.some((p) => p.id === prev)) return prev
        const flaggedScale = scaleParts.find((p) => p.showOnCycle)
        return flaggedScale?.id || scaleParts[0]?.id || ''
      })
      setSelectedPatternPartId((prev) => {
        if (prev && flagged.some((p) => p.id === prev)) return prev
        return flagged[0]?.id || ''
      })
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const todayLogicalDate = logicalDate(new Date(), undefined, formWindowEnd, formWindowStart)

  const scaleParts = useMemo(
    () => parts.filter((p) => !p.deletedAt && p.kind === 'scale'),
    [parts]
  )

  const flaggedParts = useMemo(
    () =>
      parts.filter(
        (p) =>
          !p.deletedAt &&
          p.showOnCycle &&
          (p.kind === 'scale' || p.kind === 'yesno' || p.kind === 'number')
      ),
    [parts]
  )

  const questionMap = useMemo(
    () => new Map(questions.map((q) => [q.id, q])),
    [questions]
  )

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
        answers,
        parts,
        selectedScalePartId: selectedScalePartId || undefined,
        todayLogicalDate,
      }),
    [cycles, answers, parts, selectedScalePartId, todayLogicalDate]
  )

  const patternPoints = useMemo(() => {
    if (!selectedPatternPartId) return []
    return calculateCycleDayPatterns(rows, selectedPatternPartId, 35)
  }, [rows, selectedPatternPartId])

  const targetedInsights = useMemo(
    () =>
      evaluateCycleTargetedInsights({
        rows,
        flaggedParts,
        questions,
      }),
    [rows, flaggedParts, questions]
  )

  const handleQuickStart = async () => {
    await cycleRepo.startCycle(todayLogicalDate)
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

  const partDisplayName = (p: Part) => {
    const q = questionMap.get(p.questionId)
    return q ? `${q.label} — ${p.label}` : p.label
  }

  return (
    <div className="min-h-screen bg-[var(--color-bg)] text-[var(--color-ink)] pb-16">
      {/* Header */}
      <header className="sticky top-0 z-20 bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-line)] px-4 py-3 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <button
            type="button"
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
              onClick={() => void handleQuickStart()}
              className="px-3 py-1.5 rounded-lg bg-rose-500 hover:bg-rose-600 text-white text-xs font-bold transition-colors"
            >
              Start period
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleQuickEnd(false)}
              className="px-3 py-1.5 rounded-lg bg-[var(--color-ink)] text-[var(--color-surface)] text-xs font-bold transition-opacity hover:opacity-90"
            >
              End period
            </button>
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
          <div className="p-3 rounded-[var(--radius-m)] bg-[var(--color-surface)] border border-rose-500/40 flex items-center justify-between gap-3 text-xs">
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
                className="px-2.5 py-1 rounded bg-rose-500 text-white font-semibold"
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

        {/* Past Periods */}
        <section className="p-5 bg-[var(--color-surface)] border border-[var(--color-line)] rounded-[var(--radius-l)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--color-ink)] flex items-center gap-1.5">
                <Calendar size={15} className="text-rose-500" />
                <span>Past Periods</span>
              </h2>
              <p className="text-xs text-[var(--color-muted)]">
                Continuous cycle rows with day-curve scale overlay. Tap a period to inspect flagged parts.
              </p>
            </div>

            {scaleParts.length > 0 && (
              <label className="flex items-center gap-2 text-xs">
                <span className="text-[var(--color-muted)]">Curve:</span>
                <select
                  aria-label="Scale part curve"
                  value={selectedScalePartId}
                  onChange={(e) => setSelectedScalePartId(e.target.value)}
                  className="px-2.5 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-medium text-[var(--color-ink)]"
                >
                  {scaleParts.map((sp) => (
                    <option key={sp.id} value={sp.id}>
                      {partDisplayName(sp)}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>

          {loading ? (
            <p className="text-xs text-[var(--color-muted)] py-4">Loading cycles...</p>
          ) : rows.length === 0 ? (
            <div className="p-6 text-center rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-dashed border-[var(--color-line)] space-y-2">
              <Droplets size={22} className="mx-auto text-rose-400" />
              <p className="text-xs text-[var(--color-muted)]">
                No periods logged yet. Tap Start period when your next period begins.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {rows.map((row) => {
                const cellW = 28
                const chartH = 38
                const polyPoints = row.cells
                  .map((cell, idx) => {
                    if (cell.selectedNormalizedValue === null) return null
                    const x = idx * cellW + cellW / 2
                    const y = chartH - (cell.selectedNormalizedValue / 10) * (chartH - 6) - 3
                    return `${x},${y}`
                  })
                  .filter(Boolean)
                  .join(' ')

                return (
                  <div
                    key={row.cycle.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setDetailRow(row)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        setDetailRow(row)
                      }
                    }}
                    className="p-3 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] transition-colors cursor-pointer space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-[var(--color-ink)]">
                        {row.cycle.startDate}
                        {row.cycle.endDate ? ` to ${row.cycle.endDate}` : ' (Ongoing)'}
                      </span>
                      <span className="text-[var(--color-muted)]">
                        {row.lengthDays}d cycle · {row.bleedDays}d bleed
                      </span>
                    </div>

                    <div className="overflow-x-auto pb-1">
                      <div
                        className="relative rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] overflow-hidden"
                        style={{ width: Math.max(row.cells.length * cellW, 240) }}
                      >
                        {/* Continuous Day 1..N grid with bottom-up fill bars + polyline curve */}
                        <div className="flex relative">
                          {row.cells.map((cell) => {
                            const fillPct =
                              cell.selectedNormalizedValue !== null
                                ? Math.round((cell.selectedNormalizedValue / 10) * 100)
                                : 0
                            const dayNum = cell.date.slice(8, 10)
                            return (
                              <div
                                key={cell.date}
                                style={{ width: cellW }}
                                className={`shrink-0 flex flex-col items-center border-r border-dotted border-[var(--color-line)] last:border-r-0 ${
                                  cell.isPeriodDay ? 'bg-rose-500/8' : ''
                                }`}
                              >
                                <span className="text-[9px] font-semibold text-[var(--color-muted)] pt-0.5">
                                  {cell.dayInCycle}
                                </span>
                                <div
                                  className="w-full relative flex items-end justify-center"
                                  style={{ height: chartH }}
                                >
                                  {cell.selectedNormalizedValue !== null && (
                                    <div
                                      className="w-4 rounded-t-xs bg-[var(--color-accent)]/30"
                                      style={{ height: `${fillPct}%` }}
                                      title={`Day ${cell.dayInCycle}: ${cell.selectedNormalizedValue.toFixed(1)}/10`}
                                    />
                                  )}
                                </div>
                                <div
                                  className={`w-full text-center py-0.5 text-[9px] leading-tight border-t border-[var(--color-line)] ${
                                    cell.isPeriodDay
                                      ? 'bg-rose-500/18 text-rose-700 dark:text-rose-300 font-semibold'
                                      : 'text-[var(--color-muted)]'
                                  }`}
                                >
                                  <div>{dayNum}</div>
                                  <div className="text-[8px]">{cell.weekdayShort}</div>
                                </div>
                              </div>
                            )
                          })}

                          {polyPoints && (
                            <svg
                              width={row.cells.length * cellW}
                              height={chartH}
                              className="pointer-events-none absolute left-0 top-3.5"
                            >
                              <polyline
                                fill="none"
                                stroke="var(--color-accent)"
                                strokeWidth="1.75"
                                points={polyPoints}
                              />
                            </svg>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                )
              })}
            </div>
          )}
        </section>

        {/* Patterns by Cycle Day (showOnCycle flagged parts only) */}
        <section className="p-5 bg-[var(--color-surface)] border border-[var(--color-line)] rounded-[var(--radius-l)] space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-[var(--color-ink)]">Patterns by cycle day</h2>
              <p className="text-xs text-[var(--color-muted)]">
                Averages per cycle day across your recorded cycles (flagged parts only).
              </p>
            </div>

            {flaggedParts.length > 0 && (
              <select
                aria-label="Pattern part"
                value={selectedPatternPartId}
                onChange={(e) => setSelectedPatternPartId(e.target.value)}
                className="px-2.5 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-medium text-[var(--color-ink)]"
              >
                {flaggedParts.map((fp) => (
                  <option key={fp.id} value={fp.id}>
                    {partDisplayName(fp)}
                  </option>
                ))}
              </select>
            )}
          </div>

          {flaggedParts.length === 0 ? (
            <p className="text-xs text-[var(--color-muted)]">
              No parts are flagged with &ldquo;Show on cycle&rdquo; yet. Toggle Show on cycle on
              any scale, number, or yes/no part in the Form Editor.
            </p>
          ) : patternPoints.length === 0 ? (
            <p className="text-xs text-[var(--color-muted)]">
              No answers recorded inside logged cycles for this part yet.
            </p>
          ) : (
            <div className="overflow-x-auto pb-1">
              <div className="flex items-end gap-1.5 min-w-max pt-2 px-1 h-28 bg-[var(--color-bg)] rounded-xl border border-[var(--color-line)]">
                {patternPoints.map((pt) => (
                  <div
                    key={pt.dayInCycle}
                    className="w-5 flex flex-col items-center justify-end h-full pb-1"
                    title={`Day ${pt.dayInCycle}: avg ${pt.avgNormalized}/10 (n=${pt.sampleCount})`}
                  >
                    <div
                      className="w-3 rounded-t-xs bg-[var(--color-accent)]/70"
                      style={{ height: `${Math.max(4, (pt.avgNormalized / 10) * 72)}px` }}
                    />
                    <span className="text-[9px] text-[var(--color-muted)] mt-1">
                      {pt.dayInCycle}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Targeted Cycle Insights (k-of-n on showOnCycle parts only) */}
        <section className="p-5 bg-[var(--color-surface)] border border-[var(--color-line)] rounded-[var(--radius-l)] space-y-3">
          <div className="flex items-center gap-2">
            <Sparkles size={15} className="text-[var(--color-accent)]" />
            <h2 className="text-sm font-bold text-[var(--color-ink)]">Cycle observations</h2>
          </div>

          {flaggedParts.length === 0 ? (
            <p className="text-xs text-[var(--color-muted)]">
              Flag parts with &ldquo;Show on cycle&rdquo; to see k-of-n cycle observations here.
            </p>
          ) : (
            <div className="space-y-2">
              {targetedInsights.map((ins) => (
                <div
                  key={ins.partId}
                  className="p-3 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] flex items-start justify-between gap-2"
                >
                  <div className="space-y-0.5">
                    <p className="text-xs font-semibold text-[var(--color-ink)]">{ins.partLabel}</p>
                    <p className="text-xs text-[var(--color-muted)]">{ins.sentence}</p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>

      {/* Cycle Detail Sheet: parts as rows x cycle days as columns */}
      {detailRow && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Cycle details"
        >
          <div className="bg-[var(--color-surface)] border border-[var(--color-line)] rounded-[var(--radius-l)] shadow-xl max-w-2xl w-full p-5 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-base font-bold text-[var(--color-ink)]">
                  Cycle starting {detailRow.cycle.startDate}
                </h3>
                <p className="text-xs text-[var(--color-muted)]">
                  {detailRow.lengthDays} days total · {detailRow.bleedDays} period days
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailRow(null)}
                aria-label="Close cycle details"
                className="p-1.5 rounded-lg text-[var(--color-muted)] hover:bg-[var(--color-bg)]"
              >
                <X size={16} />
              </button>
            </div>

            {flaggedParts.length === 0 ? (
              <p className="text-xs text-[var(--color-muted)] py-4">
                No &ldquo;Show on cycle&rdquo; parts configured in your form.
              </p>
            ) : (
              <div className="overflow-auto flex-1 border border-[var(--color-line)] rounded-xl">
                <table className="min-w-full text-[11px] border-collapse">
                  <thead className="bg-[var(--color-bg)] sticky top-0">
                    <tr>
                      <th className="text-left px-3 py-2 font-semibold text-[var(--color-muted)] sticky left-0 bg-[var(--color-bg)] border-b border-r border-[var(--color-line)]">
                        Part
                      </th>
                      {detailRow.cells.map((cell) => (
                        <th
                          key={cell.date}
                          className={`px-2 py-1.5 text-center font-medium border-b border-[var(--color-line)] ${
                            cell.isPeriodDay
                              ? 'bg-rose-500/12 text-rose-600 dark:text-rose-300'
                              : 'text-[var(--color-muted)]'
                          }`}
                        >
                          D{cell.dayInCycle}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {flaggedParts.map((fp) => (
                      <tr key={fp.id} className="border-b border-[var(--color-line)] last:border-b-0">
                        <td className="px-3 py-2 font-medium text-[var(--color-ink)] whitespace-nowrap sticky left-0 bg-[var(--color-surface)] border-r border-[var(--color-line)]">
                          {fp.label}
                        </td>
                        {detailRow.cells.map((cell) => {
                          const v = cell.valuesByPartId[fp.id]
                          const display =
                            v === null || v === undefined
                              ? '—'
                              : typeof v === 'boolean'
                                ? v
                                  ? 'Y'
                                  : 'N'
                                : v.toFixed(0)
                          return (
                            <td
                              key={cell.date}
                              className={`px-2 py-2 text-center ${
                                cell.isPeriodDay ? 'bg-rose-500/5' : ''
                              }`}
                            >
                              {display}
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <div className="flex items-center justify-between pt-2 border-t border-[var(--color-line)]">
              <button
                type="button"
                onClick={() => void handleDeleteCycle(detailRow.cycle.id)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[var(--color-bad)] hover:bg-rose-500/10 transition-colors"
              >
                <Trash2 size={14} />
                <span>Delete period</span>
              </button>
              <button
                type="button"
                onClick={() => setDetailRow(null)}
                className="px-4 py-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] text-xs font-semibold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
