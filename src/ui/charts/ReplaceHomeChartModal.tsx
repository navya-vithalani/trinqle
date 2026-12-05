import React from 'react'
import { X, AlertCircle, Trash2, Home } from 'lucide-react'
import type { SavedChart } from '../../data/types'
import { MAX_HOME_CHARTS } from '../../core/limits'
import { getSpecCategory, DASHBOARD_CATEGORIES } from '../../core/charts/spec'
import { useBackLayer } from '../hooks/useBackLayer'

interface ReplaceHomeChartModalProps {
  isOpen: boolean
  incomingTitle: string
  currentHomeCharts: SavedChart[]
  onRemoveChart: (chartId: string) => void
  onPinIncoming: () => void
  onCancel: () => void
}

export const ReplaceHomeChartModal: React.FC<ReplaceHomeChartModalProps> = ({
  isOpen,
  incomingTitle,
  currentHomeCharts,
  onRemoveChart,
  onPinIncoming,
  onCancel,
}) => {
  useBackLayer(isOpen, onCancel, { scrollLock: true })
  if (!isOpen) return null

  const hasRoom = currentHomeCharts.length < MAX_HOME_CHARTS

  return (
    <div
      onClick={onCancel}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-label={`Home limit reached (max ${MAX_HOME_CHARTS})`}
        className="w-full max-w-[440px] bg-[var(--color-surface)] border-t-2 sm:border-2 border-[var(--color-danger)]/60 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[85vh] flex flex-col shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-danger)] flex items-center gap-1">
              <AlertCircle size={12} /> Home Limit Reached ({currentHomeCharts.length} / {MAX_HOME_CHARTS})
            </span>
            <h3 className="text-base font-extrabold text-[var(--color-ink)]">
              Too many charts on Home
            </h3>
            <p className="text-xs text-[var(--color-ink-soft)]">
              {hasRoom ? (
                <>
                  Space cleared! You can now add{' '}
                  <span className="font-bold text-[var(--color-ink)]">{incomingTitle}</span> to Home.
                </>
              ) : (
                <>
                  Up to {MAX_HOME_CHARTS} charts can sit on Home at once. Remove one or more charts
                  below to make room for{' '}
                  <span className="font-bold text-[var(--color-ink)]">{incomingTitle}</span>.
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onCancel}
            aria-label="Close Home limit popup"
            className="p-1.5 rounded-full hover:bg-[var(--color-bg)] text-[var(--color-ink-soft)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {currentHomeCharts.map((chart) => {
            const cat = getSpecCategory(chart.spec)
            const catLabel = DASHBOARD_CATEGORIES.find((c) => c.id === cat)?.label || chart.kind
            return (
              <div
                key={chart.id}
                className="w-full p-3 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-line)] flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[var(--color-ink)] break-words">
                    {chart.title || catLabel}
                  </div>
                  <div className="text-[10px] text-[var(--color-ink-soft)]">
                    {chart.kind === 'custom' ? 'Saved custom chart' : catLabel}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => onRemoveChart(chart.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--color-danger)]/12 text-[var(--color-danger)] hover:bg-[var(--color-danger)]/20 text-[11px] font-bold shrink-0 transition-colors"
                >
                  <Trash2 size={12} /> Remove
                </button>
              </div>
            )
          })}
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="flex-1 py-2.5 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!hasRoom}
            onClick={onPinIncoming}
            className="flex-1 py-2.5 rounded-2xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <Home size={13} />
            <span>Add to Home</span>
          </button>
        </div>
      </div>
    </div>
  )
}
