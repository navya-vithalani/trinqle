import React from 'react'
import { Award, Star, Calendar } from 'lucide-react'
import type { DayRatingStats } from '../../core/metrics/types'
import { DAY_RATING_LABELS } from '../../core/colors'

interface MemorabilityCardProps {
  stats: DayRatingStats
  onNavigateToDay?: (date: string) => void
}

// STOPGAP: Card removed in Feature 9 (Dashboard redesign)
export const MemorabilityCard: React.FC<MemorabilityCardProps> = ({
  stats,
  onNavigateToDay,
}) => {
  return (
    <div className="sticker-card p-4 space-y-3">
      <div className="flex items-center justify-between">
        <div className="space-y-0.5">
          <span className="text-[10px] font-semibold tracking-wider uppercase text-[var(--color-ink-soft)]">
            Chapter Highlights
          </span>
          <h3 className="text-sm font-bold text-[var(--color-ink)] flex items-center gap-1.5">
            <Award size={16} className="text-amber-500 shrink-0" />
            Day Ratings Summary
          </h3>
        </div>
        <div className="text-right">
          <div className="text-base font-extrabold text-[var(--color-accent)]">
            {stats.avgRating > 0 ? `${stats.avgRating}/5` : '-'}
          </div>
          <div className="text-[10px] text-[var(--color-ink-soft)]">Avg rating</div>
        </div>
      </div>

      {/* 5-level rating counts */}
      <div className="grid grid-cols-5 gap-1.5 text-center">
        {([1, 2, 3, 4, 5] as const).map((r) => (
          <div key={r} className="p-2 rounded-xl bg-[var(--color-bg)]">
            <div className="text-xs font-bold text-[var(--color-ink)]">{stats.counts[r]}</div>
            <div className="text-[9px] text-[var(--color-ink-soft)]">{DAY_RATING_LABELS[r]}</div>
          </div>
        ))}
      </div>

      {/* Great Days Timeline */}
      {stats.greatDaysTimeline.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <span className="text-[10px] font-bold text-[var(--color-ink-soft)] flex items-center gap-1">
            <Star size={11} className="text-amber-500" /> Great days
          </span>
          <div className="space-y-1 max-h-36 overflow-y-auto">
            {stats.greatDaysTimeline.map((item, idx) => (
              <div
                key={idx}
                onClick={() => onNavigateToDay?.(item.date)}
                className="flex items-center justify-between p-2 rounded-lg bg-[var(--color-bg)] hover:bg-[var(--color-line)]/50 transition-colors cursor-pointer text-xs"
              >
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold text-[var(--color-accent)] flex items-center gap-1">
                    <Calendar size={10} />
                    {item.date.slice(5)}
                  </span>
                  <span className="font-medium text-[var(--color-ink)] truncate max-w-[190px]">
                    {item.title}
                  </span>
                </div>
                <span className="text-[10px] font-bold text-[var(--color-ink-soft)]">
                  {DAY_RATING_LABELS[item.dayRating]}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
