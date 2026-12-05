import React from 'react'
import { X, Calendar, Activity, ExternalLink } from 'lucide-react'
import type { CompiledChartModel } from '../../core/charts/compiler'
import { ChartRenderer } from '../charts/ChartRenderer'
import { formatDurationMinutes, minutesSinceBoundaryToClock } from '../../core/sessions'
import { formatDateForUser } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'

interface MetricDetailModalProps {
  isOpen: boolean
  model: CompiledChartModel | null
  onClose: () => void
  onNavigateToDay?: (date: string) => void
  onSelectMiniClockDay?: (date: string) => void
  onSelectLibraryItem?: (itemId: string) => void
}

function getDailyRows(model: CompiledChartModel): Array<{
  date: string
  valueLabel: string
  muted?: boolean
}> {
  if (model.kind === 'yesno_heatmap') {
    return [...model.cells]
      .reverse()
      .filter((c) => c.status !== 'unreachable')
      .map((c) => ({
        date: c.date,
        valueLabel: c.status === 'yes' ? 'Yes' : c.status === 'no' ? 'No' : 'Not logged',
        muted: c.status === 'missing',
      }))
  }
  if (model.kind === 'scale_number_series') {
    return [...model.points]
      .reverse()
      .filter((p) => !p.isUnreachable)
      .map((p) => ({
        date: p.date,
        valueLabel:
          p.value !== null
            ? `${p.value}${model.unit ? ` ${model.unit}` : ''}`
            : 'Not logged',
        muted: p.value === null,
      }))
  }
  if (model.kind === 'text_heatmap') {
    return [...model.cells]
      .reverse()
      .filter((c) => c.charCount > 0)
      .map((c) => ({
        date: c.date,
        valueLabel: c.text.length > 65 ? `${c.text.slice(0, 65)}…` : c.text,
      }))
  }
  if (model.kind === 'timerange_part') {
    return [...model.points]
      .reverse()
      .filter((p) => p.sessionCount > 0 && p.startMinutes !== null && p.endMinutes !== null)
      .map((p) => ({
        date: p.date,
        valueLabel: `${minutesSinceBoundaryToClock(p.startMinutes!, model.boundaryMinutes, model.timeFormat)} – ${minutesSinceBoundaryToClock(p.endMinutes!, model.boundaryMinutes, model.timeFormat)} (${formatDurationMinutes(p.totalMinutes)})`,
      }))
  }
  if (model.kind === 'polar_clock' || model.kind === 'day_lines') {
    return [...model.dayClocks].reverse().map((dc) => ({
      date: dc.date,
      valueLabel: `${dc.sessions.length} session${dc.sessions.length === 1 ? '' : 's'}`,
    }))
  }
  if (model.kind === 'custom_xy') {
    return [...model.points].reverse().map((p) => ({
      date: p.date,
      valueLabel: `${p.y}`,
    }))
  }
  return []
}

export const MetricDetailModal: React.FC<MetricDetailModalProps> = ({
  isOpen,
  model,
  onClose,
  onNavigateToDay,
  onSelectMiniClockDay,
  onSelectLibraryItem,
}) => {
  useBackLayer(Boolean(isOpen && model), onClose, { scrollLock: true })
  if (!isOpen || !model) return null

  const rows = getDailyRows(model)

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={model.title}
        className="w-full max-w-[440px] bg-[var(--color-surface)] border-t-2 sm:border-2 border-[var(--color-line)] rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[88vh] flex flex-col shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-0.5 min-w-0">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-accent)]">
              {model.subtitle}
            </span>
            <h3 className="text-base font-extrabold text-[var(--color-ink)] flex items-start gap-1.5">
              <Activity size={17} className="text-[var(--color-accent)] shrink-0 mt-0.5" />
              <span className="break-words">{model.title}</span>
            </h3>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label="Close chart detail"
            className="p-1.5 rounded-full hover:bg-[var(--color-bg)] text-[var(--color-ink-soft)] transition-colors"
          >
            <X size={18} />
          </button>
        </div>

        {/* Scrollable body: expanded chart + history rows */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1">
          <ChartRenderer
            model={model}
            expanded
            onSelectMiniClockDay={onSelectMiniClockDay}
            onSelectLibraryItem={onSelectLibraryItem}
            onSelectDate={
              onNavigateToDay
                ? (d) => {
                    onNavigateToDay(d)
                    onClose()
                  }
                : undefined
            }
          />

          {rows.length > 0 && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold text-[var(--color-ink-soft)]">
                <span className="flex items-center gap-1">
                  <Calendar size={13} />
                  Chapter log ({rows.length})
                </span>
                <span>Value</span>
              </div>

              {rows.map((row) => (
                <div
                  key={row.date}
                  onClick={() => {
                    if (onNavigateToDay) {
                      onNavigateToDay(row.date)
                      onClose()
                    }
                  }}
                  className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[var(--color-bg)] border border-transparent hover:border-[var(--color-accent)] cursor-pointer text-xs"
                >
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-semibold text-[var(--color-accent)]">{formatDateForUser(row.date)}</span>
                  </div>
                  <div className="flex items-center gap-2 min-w-0">
                    <span
                      className={`break-words text-right ${
                        row.muted
                          ? 'text-[11px] text-[var(--color-ink-soft)]'
                          : 'font-bold text-[var(--color-ink)]'
                      }`}
                    >
                      {row.valueLabel}
                    </span>
                    {onNavigateToDay && (
                      <ExternalLink size={12} className="text-[var(--color-ink-soft)] shrink-0" />
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <button
          type="button"
          onClick={onClose}
          className="w-full py-2.5 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-line)] transition-colors"
        >
          Close
        </button>
      </div>
    </div>
  )
}
