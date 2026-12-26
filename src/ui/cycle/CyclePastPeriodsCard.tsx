import React from 'react'
import { Calendar, Droplets } from 'lucide-react'
import type { Part } from '../../legacy/types'
import {
  calculateCompletedCycleDayAverages,
  type CycleRowSummary,
} from '../../core/cycle'
import { formatDateForUser } from '../../core/settings'

export interface CycleScaleOption {
  id: string
  label?: string
  validTo?: string | null
  retired?: boolean
}

interface CyclePastPeriodsCardProps {
  loading: boolean
  rows: CycleRowSummary[]
  periodViewMode: 'whole' | 'period'
  setPeriodViewMode: (mode: 'whole' | 'period') => void
  scaleParts: Array<Part | CycleScaleOption>
  selectedScalePartId: string
  selectedScaleRetired?: boolean
  setSelectedScalePartId: (partId: string) => void
  partDisplayName: (p: Part | CycleScaleOption) => string
  onSelectRow: (row: CycleRowSummary) => void
}

export const CyclePastPeriodsCard: React.FC<CyclePastPeriodsCardProps> = ({
  loading,
  rows,
  periodViewMode,
  setPeriodViewMode,
  scaleParts,
  selectedScalePartId,
  selectedScaleRetired = false,
  setSelectedScalePartId,
  partDisplayName,
  onSelectRow,
}) => (
  <section className="p-4 sm:p-5 bg-[var(--color-surface)] border border-[var(--color-line)] rounded-[var(--radius-l)] space-y-4 overflow-hidden">
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-bold text-[var(--color-ink)] flex items-center gap-1.5">
            <Calendar size={15} className="text-[var(--color-danger)] shrink-0" />
            <span>Past Periods</span>
          </h2>
          <p className="text-xs text-[var(--color-muted)]">
            Aligned Day 1 to end curves — scroll together or tap any period for details.
          </p>
        </div>

        <div
          className="inline-flex rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 text-[11px] font-semibold shrink-0"
          role="group"
          aria-label="Past periods range view"
        >
          <button
            type="button"
            onClick={() => setPeriodViewMode('whole')}
            className={`px-2.5 py-1 rounded-md transition-colors ${
              periodViewMode === 'whole'
                ? 'bg-[var(--color-surface)] text-[var(--color-ink)] shadow-xs'
                : 'text-[var(--color-muted)]'
            }`}
          >
            Whole cycle
          </button>
          <button
            type="button"
            onClick={() => setPeriodViewMode('period')}
            className={`px-2.5 py-1 rounded-md transition-colors ${
              periodViewMode === 'period'
                ? 'bg-[var(--color-danger)] text-[var(--color-on-danger,white)] shadow-xs'
                : 'text-[var(--color-muted)]'
            }`}
          >
            Period days
          </button>
        </div>
      </div>

      {scaleParts.length > 0 && (
        <div className="w-full min-w-0 flex items-center gap-2">
          <label className="flex items-center gap-2 text-xs flex-1 min-w-0">
            <span className="text-[var(--color-muted)] shrink-0">Curve:</span>
            <select
              aria-label="Scale part curve"
              value={selectedScalePartId}
              onChange={(e) => setSelectedScalePartId(e.target.value)}
              className={`flex-1 min-w-0 w-full max-w-full break-words whitespace-normal px-2.5 py-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-medium text-[var(--color-ink)] ${
                selectedScaleRetired ? 'opacity-60 saturate-50' : ''
              }`}
            >
              {scaleParts.map((sp) => (
                <option key={sp.id} value={sp.id}>
                  {partDisplayName(sp)}
                </option>
              ))}
            </select>
          </label>
          {selectedScaleRetired && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)] shrink-0">
              Retired
            </span>
          )}
        </div>
      )}
    </div>

    {loading ? (
      <p className="text-xs text-[var(--color-muted)] py-4">Loading cycles...</p>
    ) : rows.length === 0 ? (
      <div className="p-6 text-center rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-dashed border-[var(--color-line)] space-y-2">
        <Droplets size={22} className="mx-auto text-[var(--color-danger)] opacity-80" />
        <p className="text-xs text-[var(--color-muted)]">
          No periods logged yet. Tap Start period when your next period begins.
        </p>
      </div>
    ) : (() => {
      const cellW = 28
      const chartH = 38
      const displayedByRow = rows.map((row) => ({
        row,
        cells:
          periodViewMode === 'period'
            ? row.cells.filter((c) => c.isPeriodDay)
            : row.cells,
      }))
      const maxDaysVisible = Math.max(1, ...displayedByRow.map((d) => d.cells.length))
      const sharedTrackWidth = maxDaysVisible * cellW

      return (
        <div className="flex items-stretch gap-2 min-w-0">
          <div className="w-[88px] shrink-0 flex flex-col gap-2.5 pt-6">
            {displayedByRow.map(({ row }) => (
              <button
                key={`meta-${row.cycle.id}`}
                type="button"
                onClick={() => onSelectRow(row)}
                className="h-[74px] w-full px-2 py-1.5 rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] transition-colors text-left flex flex-col justify-center gap-0.5"
              >
                <span className="text-[11px] font-bold text-[var(--color-ink)] break-words whitespace-normal">
                  {formatDateForUser(row.cycle.startDate, { includeYear: false })}
                </span>
                <span className="text-[10px] text-[var(--color-muted)] leading-tight">
                  {row.lengthDays}d cycle
                </span>
                <span className="text-[10px] text-[var(--color-danger)] font-semibold leading-tight">
                  {row.bleedDays}d {!row.cycle.endDate ? '· Open' : 'bleed'}
                </span>
              </button>
            ))}
          </div>

          <div className="flex-1 min-w-0 overflow-x-auto pb-1">
            <div
              className="flex flex-col gap-2.5"
              style={{ width: Math.max(sharedTrackWidth, 180) }}
            >
              <div className="flex h-3.5 items-center text-[9px] font-semibold text-[var(--color-muted)]">
                {Array.from({ length: maxDaysVisible }).map((_, idx) => (
                  <div key={idx} style={{ width: cellW }} className="shrink-0 text-center">
                    D{idx + 1}
                  </div>
                ))}
              </div>

              {displayedByRow.map(({ row, cells }, rowIdx) => {
                const rowWidth = cells.length * cellW
                const polyPoints = cells
                  .map((cell, idx) => {
                    if (cell.selectedNormalizedValue === null) return null
                    const x = idx * cellW + cellW / 2
                    const y = chartH - (cell.selectedNormalizedValue / 10) * (chartH - 6) - 3
                    return `${x},${y}`
                  })
                  .filter(Boolean)
                  .join(' ')
                const averagePoints = rowIdx === 0
                  ? calculateCompletedCycleDayAverages(rows, row.cycle.id)
                  : []
                const averageByDay = new Map(
                  averagePoints.map((point) => [point.dayInCycle, point.avgNormalized])
                )
                const avgPolyPoints = cells
                  .map((cell, idx) => {
                    const value = averageByDay.get(cell.dayInCycle)
                    if (value === undefined) return null
                    const x = idx * cellW + cellW / 2
                    const y = chartH - (value / 10) * (chartH - 6) - 3
                    return `${x},${y}`
                  })
                  .filter((point): point is string => point !== null)
                  .join(' ')

                return (
                  <div
                    key={row.cycle.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => onSelectRow(row)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        onSelectRow(row)
                      }
                    }}
                    style={{ width: rowWidth }}
                    className="h-[74px] relative rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] transition-colors cursor-pointer overflow-hidden flex shrink-0"
                  >
                    {cells.map((cell) => {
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
                            cell.isPeriodDay ? 'bg-[var(--color-danger)]/8' : ''
                          }`}
                        >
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
                            className={`w-full flex-1 flex flex-col justify-center text-center text-[9px] leading-tight border-t border-[var(--color-line)] ${
                              cell.isPeriodDay
                                ? 'bg-[var(--color-danger)]/18 text-[var(--color-danger)] font-semibold'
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
                        width={rowWidth}
                        height={chartH}
                        className="pointer-events-none absolute left-0 top-0"
                      >
                        {avgPolyPoints && (
                          <polyline
                            fill="none"
                            stroke="var(--color-ink-soft)"
                            strokeWidth="1.5"
                            strokeDasharray="4 3"
                            points={avgPolyPoints}
                          />
                        )}
                        <polyline
                          fill="none"
                          stroke="var(--color-accent)"
                          strokeWidth="1.75"
                          points={polyPoints}
                        />
                      </svg>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        </div>
      )
    })()}
  </section>
)
