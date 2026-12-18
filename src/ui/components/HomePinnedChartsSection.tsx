import React, { useState } from 'react'
import { ChevronLeft, ChevronRight, Home, Star } from 'lucide-react'
import type { BasicDashboardCard } from '../../core/basicDashboard'
import { BasicChartVisual } from './BasicChartVisual'

interface HomePinnedChartsSectionProps {
  cards: BasicDashboardCard[]
  onUnpin: (savedChartId: string) => void
  onOpenDashboard?: () => void
}

/**
 * Displays charts pinned to Home from Dashboard (max 5).
 * Placeholder layout until Phase 5's chart compiler expands here.
 */
export const HomePinnedChartsSection: React.FC<HomePinnedChartsSectionProps> = ({
  cards,
  onUnpin,
  onOpenDashboard,
}) => {
  const [index, setIndex] = useState(0)

  if (cards.length === 0) return null

  const safeIndex = Math.min(index, cards.length - 1)
  const card = cards[safeIndex]
  const isLib = card.viewFocus === 'libraries'
  const isBinary = card.categories.includes('habits') && card.maxVal === 1

  return (
    <section
      aria-label="Pinned charts on Home"
      className="rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-2.5"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 flex-wrap">
            <h3 className="text-xs font-extrabold text-[var(--color-ink)] break-words">
              Pinned Charts ({safeIndex + 1}/{cards.length})
            </h3>
            <span className="px-2 py-0.5 rounded-full border border-dashed border-[var(--color-accent)]/50 text-[10px] font-bold text-[var(--color-accent)]">
              Phase 5 preview
            </span>
          </div>
          <p className="text-[11px] font-bold text-[var(--color-ink)] mt-0.5 break-words">
            {card.title}
            <span className="font-normal text-[var(--color-ink-soft)]"> · {card.summaryText}</span>
          </p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {cards.length > 1 && (
            <>
              <button
                type="button"
                data-icon-id="jar_prev"
                aria-label="Previous pinned chart"
                onClick={() => setIndex((i) => (i - 1 + cards.length) % cards.length)}
                className="p-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]"
              >
                <ChevronLeft size={14} />
              </button>
              <button
                type="button"
                data-icon-id="jar_next"
                aria-label="Next pinned chart"
                onClick={() => setIndex((i) => (i + 1) % cards.length)}
                className="p-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]"
              >
                <ChevronRight size={14} />
              </button>
            </>
          )}
          {card.starred && (
            <Star size={13} className="text-[var(--color-warn)] mx-0.5" fill="currentColor" />
          )}
          {card.savedChartId && (
            <button
              type="button"
              data-icon-id="chart_pin_home"
              aria-label={`Remove ${card.title} from Home`}
              title="Remove from Home"
              onClick={() => onUnpin(card.savedChartId!)}
              className="p-1.5 rounded-xl border border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-accent)]"
            >
              <Home size={13} />
            </button>
          )}
        </div>
      </div>

      <BasicChartVisual
        title={card.title}
        points={card.points}
        maxVal={card.maxVal}
        isBinary={isBinary}
        horizontal={isLib}
      />

      {onOpenDashboard && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={onOpenDashboard}
            className="text-[11px] font-bold text-[var(--color-accent)]"
          >
            Open Dashboard
          </button>
        </div>
      )}
    </section>
  )
}
