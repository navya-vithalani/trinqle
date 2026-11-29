import React from 'react'
import { X, Home, RefreshCw } from 'lucide-react'
import type { SavedChart } from '../../data/types'
import { getSpecCategory, DASHBOARD_CATEGORIES } from '../../core/charts/spec'

interface ReplaceHomeChartModalProps {
  isOpen: boolean
  incomingTitle: string
  currentHomeCharts: SavedChart[]
  onReplace: (replaceChartId: string) => void
  onCancel: () => void
}

export const ReplaceHomeChartModal: React.FC<ReplaceHomeChartModalProps> = ({
  isOpen,
  incomingTitle,
  currentHomeCharts,
  onReplace,
  onCancel,
}) => {
  if (!isOpen) return null

  return (
    <div
      onClick={onCancel}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label="Replace a Home chart"
        className="w-full max-w-[440px] bg-[var(--color-surface)] border-t-2 sm:border-2 border-[var(--color-line)] rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[85vh] flex flex-col shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-accent)] flex items-center gap-1">
              <Home size={11} /> Home Carousel Limit (5)
            </span>
            <h3 className="text-base font-extrabold text-[var(--color-ink)]">
              Choose a chart to replace
            </h3>
            <p className="text-xs text-[var(--color-ink-soft)]">
              Up to 5 charts can sit on Home. Pick one below to swap out for{' '}
              <span className="font-bold text-[var(--color-ink)]">{incomingTitle}</span>.
            </p>
          </div>
          <button
            type="button"
            onClick={onCancel}
            aria-label="Cancel replacing Home chart"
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
              <button
                key={chart.id}
                type="button"
                onClick={() => onReplace(chart.id)}
                className="w-full p-3 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] text-left flex items-center justify-between gap-3 transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-[var(--color-ink)] truncate">
                    {chart.title || catLabel}
                  </div>
                  <div className="text-[10px] text-[var(--color-ink-soft)]">
                    {chart.kind === 'custom' ? 'Saved custom chart' : catLabel}
                  </div>
                </div>
                <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[var(--color-accent)]/10 text-[var(--color-accent)] text-[11px] font-bold shrink-0">
                  <RefreshCw size={12} /> Replace
                </span>
              </button>
            )
          })}
        </div>

        <button
          type="button"
          onClick={onCancel}
          className="w-full py-2.5 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)]"
        >
          Cancel
        </button>
      </div>
    </div>
  )
}
