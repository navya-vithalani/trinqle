import React, { useState } from 'react'
import {
  Star,
  Home,
  Check,
  X,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Clock,
  BarChart2,
  TrendingUp,
  BookMarked,
} from 'lucide-react'
import type { CompiledChartModel, TextHeatmapCell } from '../../core/charts/compiler'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { formatDateForUser } from '../../core/settings'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { ChartRenderer } from './ChartRenderer'

interface ChartCardProps {
  model: CompiledChartModel
  starred: boolean
  onHome: boolean
  onBook?: boolean
  timeUseMode?: 'polar_clock' | 'day_lines'
  onChangeTimeUseMode?: (mode: 'polar_clock' | 'day_lines') => void
  onToggleStar: () => void
  onToggleHome: () => void
  onToggleBook?: () => void
  onExpand: () => void
  onSelectMiniClockDay?: (date: string) => void
  onSelectLibraryItem?: (itemId: string) => void
  onNavigateToDay?: (date: string) => void
}

export const ChartCard: React.FC<ChartCardProps> = ({
  model,
  starred,
  onHome,
  onBook = false,
  timeUseMode,
  onChangeTimeUseMode,
  onToggleStar,
  onToggleHome,
  onToggleBook,
  onExpand,
  onSelectMiniClockDay,
  onSelectLibraryItem,
  onNavigateToDay,
}) => {
  const [selectedTextCell, setSelectedTextCell] = useState<TextHeatmapCell | null>(null)
  const [timeOverviewOpen, setTimeOverviewOpen] = useState(false)

  const initialDisplayMode: 'line' | 'bar' =
    model.kind === 'scale_number_series' ? model.displayStyle : 'line'
  const [displayMode, setDisplayMode] = useState<'line' | 'bar'>(initialDisplayMode)

  const isTimeOverview = model.kind === 'polar_clock' || model.kind === 'day_lines'
  const supportsLineBarToggle =
    model.kind === 'scale_number_series' ||
    model.kind === 'timerange_part' ||
    (model.kind === 'custom_xy' && model.mode === 'line')

  if (isTimeOverview && !timeOverviewOpen) {
    return (
      <div
        onClick={() => setTimeOverviewOpen(true)}
        role="button"
        tabIndex={0}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            setTimeOverviewOpen(true)
          }
        }}
        aria-expanded={false}
        aria-label={`Expand ${model.title}`}
        className="sticker-card px-4 py-3 flex items-center justify-between gap-2 cursor-pointer hover:border-[var(--color-accent)] transition-colors"
      >
        <div className="min-w-0 flex items-center gap-2 flex-1">
          <Clock size={15} className="text-[var(--color-accent)] shrink-0" />
          <span className="text-sm font-bold text-[var(--color-ink)] break-words">
            {model.title}
          </span>
          <span className="text-[11px] text-[var(--color-ink-soft)] shrink-0">
            · {model.totalSessions} sessions
          </span>
          <ChevronDown size={15} className="text-[var(--color-ink-soft)] shrink-0 ml-auto" />
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {onToggleBook && (
            <button
              type="button"
              data-icon-id="chart_add_to_book"
              onClick={(e) => {
                e.stopPropagation()
                onToggleBook()
              }}
              aria-label={onBook ? `Remove ${model.title} from book` : `Add ${model.title} to book`}
              aria-pressed={onBook}
              title={onBook ? 'Added to book' : 'Add to book'}
              className={`p-1.5 rounded-xl border transition-colors ${
                onBook
                  ? 'bg-[var(--color-accent)]/15 border-[var(--color-accent)] text-[var(--color-accent)]'
                  : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
              }`}
            >
              <BookMarked size={14} />
            </button>
          )}

          <button
            type="button"
            data-icon-id="chart_star"
            onClick={(e) => {
              e.stopPropagation()
              onToggleStar()
            }}
            aria-label={starred ? `Unstar ${model.title}` : `Star ${model.title}`}
            aria-pressed={starred}
            className={`p-1.5 rounded-xl border transition-colors ${
              starred
                ? 'bg-[var(--color-star)]/15 border-[var(--color-star)]/40 text-[var(--color-star)]'
                : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
            }`}
          >
            <Star size={14} fill={starred ? 'currentColor' : 'none'} />
          </button>

          <button
            type="button"
            data-icon-id="chart_pin_home"
            onClick={(e) => {
              e.stopPropagation()
              onToggleHome()
            }}
            aria-label={onHome ? `Remove ${model.title} from Home` : `Add ${model.title} to Home`}
            aria-pressed={onHome}
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border text-[10px] font-bold transition-colors ${
              onHome
                ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
            }`}
          >
            {onHome ? <Check size={12} /> : <Home size={12} />}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div
      onClick={() => {
        if (isTimeOverview) {
          setTimeOverviewOpen(false)
        } else {
          onExpand()
        }
      }}
      className="sticker-card p-4 space-y-2.5 cursor-pointer hover:border-[var(--color-accent)] transition-colors"
    >
      {/* Card Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1 space-y-0.5">
          <div className="flex items-center gap-1.5">
            {isTimeOverview && <Clock size={14} className="text-[var(--color-accent)] shrink-0" />}
            <h3 className="text-sm font-bold text-[var(--color-ink)] break-words">{model.title}</h3>
            {isTimeOverview && (
              <ChevronUp size={14} className="text-[var(--color-ink-soft)] shrink-0" />
            )}
          </div>
          <p className="text-[11px] text-[var(--color-ink-soft)] break-words">{model.subtitle}</p>
          {(model.kind === 'yesno_heatmap' ||
            model.kind === 'scale_number_series' ||
            model.kind === 'timerange_part') &&
            (model.showStreaks || model.showTargets) &&
            model.tracking && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10px] text-[var(--color-ink-soft)]">
                {model.showStreaks && model.trackingStats && (
                  <>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] font-semibold text-[var(--color-ink)]">
                      {model.trackingStats.currentStreak}d streak
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)]">
                      Hit on {model.trackingStats.chapterHits} of{' '}
                      {model.trackingStats.chapterTotalDays} days
                    </span>
                    {model.trackingStats.avgWindowDeviationMinutes !== null && (
                      <span className="px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)]">
                        On average {model.trackingStats.avgWindowDeviationMinutes} min from your window
                      </span>
                    )}
                  </>
                )}
                {model.showTargets && model.trackingTargetLabel && (
                  <span className="px-2 py-0.5 rounded-full bg-[var(--color-accent2)]/12 border border-[var(--color-accent2)]/35 font-semibold text-[var(--color-accent2)]">
                    {model.trackingTargetLabel}
                  </span>
                )}
              </div>
            )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {isTimeOverview && onChangeTimeUseMode && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center p-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] mr-1"
            >
              <button
                type="button"
                onClick={() => onChangeTimeUseMode('polar_clock')}
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-colors ${
                  (timeUseMode ?? model.kind) === 'polar_clock'
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                    : 'text-[var(--color-ink-soft)]'
                }`}
              >
                Clock
              </button>
              <button
                type="button"
                onClick={() => onChangeTimeUseMode('day_lines')}
                className={`px-2 py-0.5 rounded-full text-[10px] font-bold transition-colors ${
                  (timeUseMode ?? model.kind) === 'day_lines'
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                    : 'text-[var(--color-ink-soft)]'
                }`}
              >
                Day lines
              </button>
            </div>
          )}

          {supportsLineBarToggle && (
            <div
              onClick={(e) => e.stopPropagation()}
              className="flex items-center p-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] mr-0.5"
            >
              <button
                type="button"
                data-icon-id="chart_line_mode"
                onClick={() => setDisplayMode('line')}
                aria-label={`Line view for ${model.title}`}
                aria-pressed={displayMode === 'line'}
                title="Line view"
                className={`p-1 rounded-full transition-colors ${
                  displayMode === 'line'
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                    : 'text-[var(--color-ink-soft)]'
                }`}
              >
                <TrendingUp size={12} />
              </button>
              <button
                type="button"
                data-icon-id="chart_bar_mode"
                onClick={() => setDisplayMode('bar')}
                aria-label={`Bar view for ${model.title}`}
                aria-pressed={displayMode === 'bar'}
                title="Bar view"
                className={`p-1 rounded-full transition-colors ${
                  displayMode === 'bar'
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                    : 'text-[var(--color-ink-soft)]'
                }`}
              >
                <BarChart2 size={12} />
              </button>
            </div>
          )}

          {onToggleBook && (
            <button
              type="button"
              data-icon-id="chart_add_to_book"
              onClick={(e) => {
                e.stopPropagation()
                onToggleBook()
              }}
              aria-label={onBook ? `Remove ${model.title} from book` : `Add ${model.title} to book`}
              aria-pressed={onBook}
              title={onBook ? 'Added to book' : 'Add to book'}
              className={`p-1.5 rounded-xl border transition-colors ${
                onBook
                  ? 'bg-[var(--color-accent)]/15 border-[var(--color-accent)] text-[var(--color-accent)]'
                  : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
              }`}
            >
              <BookMarked size={14} />
            </button>
          )}

          <button
            type="button"
            data-icon-id="chart_star"
            onClick={(e) => {
              e.stopPropagation()
              onToggleStar()
            }}
            aria-label={starred ? `Unstar ${model.title}` : `Star ${model.title}`}
            aria-pressed={starred}
            title={starred ? 'Starred' : 'Star chart'}
            className={`p-1.5 rounded-xl border transition-colors ${
              starred
                ? 'bg-[var(--color-star)]/15 border-[var(--color-star)]/40 text-[var(--color-star)]'
                : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
            }`}
          >
            <Star size={14} fill={starred ? 'currentColor' : 'none'} />
          </button>

          <button
            type="button"
            data-icon-id="chart_pin_home"
            onClick={(e) => {
              e.stopPropagation()
              onToggleHome()
            }}
            aria-label={onHome ? `Remove ${model.title} from Home` : `Add ${model.title} to Home`}
            aria-pressed={onHome}
            title={onHome ? 'Pinned to Home' : 'Add to Home'}
            className={`inline-flex items-center gap-1 px-2 py-1.5 rounded-xl border text-[10px] font-bold transition-colors ${
              onHome
                ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
            }`}
          >
            {onHome ? <Check size={12} /> : <Home size={12} />}
          </button>
        </div>
      </div>

      {/* Shared Chart Body */}
      <ErrorBoundary compact fallbackLabel="Chart failed to render">
        <ChartRenderer
          model={model}
          displayModeOverride={supportsLineBarToggle ? displayMode : undefined}
          selectedTextDate={selectedTextCell?.date}
          onSelectTextCell={(cell) =>
            setSelectedTextCell((curr) => (curr?.date === cell.date ? null : cell))
          }
          onSelectMiniClockDay={onSelectMiniClockDay}
          onSelectLibraryItem={onSelectLibraryItem}
        />
      </ErrorBoundary>

      {/* Inline Text Preview when tapping a cell in a Text heatmap */}
      {model.kind === 'text_heatmap' && selectedTextCell && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="p-3 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-accent)]/40 space-y-1.5 animate-fadeIn"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[var(--color-accent)]">
              {formatDateForUser(selectedTextCell.date)}
              {selectedTextCell.wordCount > 0 ? ` • ${selectedTextCell.wordCount} words` : ''}
            </span>
            <div className="flex items-center gap-2">
              {onNavigateToDay && (
                <button
                  type="button"
                  onClick={() => onNavigateToDay(selectedTextCell.date)}
                  className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--color-accent)] hover:underline"
                >
                  <ExternalLink size={11} />
                  Open day
                </button>
              )}
              <button
                type="button"
                data-icon-id="modal_close"
                onClick={() => setSelectedTextCell(null)}
                aria-label={getIconAriaLabel('modal_close', { subject: 'entry preview' })}
                className="p-0.5 text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
              >
                <X size={13} />
              </button>
            </div>
          </div>
          {selectedTextCell.dayTitle && (
            <div className="text-xs font-bold text-[var(--color-ink)]">
              {selectedTextCell.dayTitle}
            </div>
          )}
          <p className="text-xs text-[var(--color-ink)] whitespace-pre-wrap leading-relaxed">
            {selectedTextCell.text || 'Nothing written on this day.'}
          </p>
        </div>
      )}
    </div>
  )
}
