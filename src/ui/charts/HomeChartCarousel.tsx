import React, { useRef, useState } from 'react'
import { BarChart2, ChevronLeft, ChevronRight, PinOff } from 'lucide-react'
import type { Cycle, Day, Entry } from '../../data/types'
import type { DashboardChartCard } from '../../core/dashboardCharts'
import type { DateFormatPreset, HeatmapMarkerMode } from '../../core/settings'
import type { StickerItem } from '../../core/stickers'
import type { Chapter } from '../../data/types'
import { ChapterHeatmapCard } from '../home/ChapterHeatmapCard'
import { ChartCardVisual } from './ChartCardVisual'
import {
  ChartPointDetailModal,
  type ChartPointDetailRequest,
} from './ChartPointDetailModal'

interface HomeChartCarouselProps {
  chapter: Chapter
  todayLogicalDate: string
  days: Day[]
  entries: Entry[]
  cycles: Cycle[]
  dateFormat: DateFormatPreset
  heatmapMarker: HeatmapMarkerMode
  stickersById: Map<string, StickerItem>
  isPracticeMode: boolean
  pinnedCharts: DashboardChartCard[]
  onSelectDate: (date: string) => void
  onUnpinChart: (savedId: string) => void
  onOpenDashboard?: () => void
}

export const HomeChartCarousel: React.FC<HomeChartCarouselProps> = ({
  chapter,
  todayLogicalDate,
  days,
  entries,
  cycles,
  dateFormat,
  heatmapMarker,
  stickersById,
  isPracticeMode,
  pinnedCharts,
  onSelectDate,
  onUnpinChart,
  onOpenDashboard,
}) => {
  const scrollerRef = useRef<HTMLDivElement>(null)
  const [activeSlide, setActiveSlide] = useState(0)
  const [pointDetail, setPointDetail] = useState<ChartPointDetailRequest | null>(null)

  const totalSlides = 1 + pinnedCharts.length

  const scrollToSlide = (idx: number) => {
    const clamped = Math.max(0, Math.min(totalSlides - 1, idx))
    setActiveSlide(clamped)
    const el = scrollerRef.current
    if (el && el.clientWidth > 0) {
      el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' })
    }
  }

  const handleScroll = () => {
    const el = scrollerRef.current
    if (!el || el.clientWidth <= 0) return
    const nextIdx = Math.round(el.scrollLeft / el.clientWidth)
    if (nextIdx !== activeSlide && nextIdx >= 0 && nextIdx < totalSlides) {
      setActiveSlide(nextIdx)
    }
  }

  return (
    <section aria-label="Chapter heatmap and pinned charts" className="space-y-2 w-full min-w-0">
      <div
        ref={scrollerRef}
        onScroll={handleScroll}
        className="w-full flex overflow-x-auto snap-x snap-mandatory scroll-smooth scrollbar-none rounded-2xl"
      >
        {/* Slide 0: Chapter Heatmap */}
        <div className="w-full shrink-0 snap-center min-w-0">
          <ChapterHeatmapCard
            chapter={chapter}
            todayLogicalDate={todayLogicalDate}
            days={days}
            entries={entries}
            cycles={cycles}
            dateFormat={dateFormat}
            heatmapMarker={heatmapMarker}
            stickersById={stickersById}
            isPracticeMode={isPracticeMode}
            onSelectDate={onSelectDate}
          />
        </div>

        {/* Slides 1..5: Pinned Dashboard / Explore Charts */}
        {pinnedCharts.map((card) => (
          <div key={card.chartKey} className="w-full shrink-0 snap-center min-w-0">
            <article
              aria-label={`Pinned chart: ${card.title}`}
              className="sticker-card p-3.5 space-y-2.5 h-full flex flex-col justify-between"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <BarChart2 size={14} className="text-[var(--color-accent)] shrink-0" />
                    <h3 className="text-xs font-extrabold text-[var(--color-ink)] truncate">
                      {card.title}
                    </h3>
                  </div>
                  <p className="text-[11px] text-[var(--color-ink-soft)] truncate">
                    {card.subtitle} · {card.summaryText}
                  </p>
                </div>

                {card.savedId && (
                  <button
                    type="button"
                    data-icon-id="chart_pin_home"
                    onClick={() => onUnpinChart(card.savedId!)}
                    aria-label={`Unpin ${card.title} from Home`}
                    title="Unpin from Home"
                    className="p-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-accent)] shrink-0"
                  >
                    <PinOff size={13} />
                  </button>
                )}
              </div>

              <ChartCardVisual
                card={card}
                compact
                onSelectPoint={(d, qId) => setPointDetail({ card, date: d, qubitId: qId })}
              />

              {onOpenDashboard && (
                <div className="pt-1 border-t border-[var(--color-line)]/60 flex justify-end">
                  <button
                    type="button"
                    onClick={onOpenDashboard}
                    className="text-[11px] font-bold text-[var(--color-accent)]"
                  >
                    Open Dashboard
                  </button>
                </div>
              )}
            </article>
          </div>
        ))}
      </div>

      {totalSlides > 1 && (
        <div className="flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            data-icon-id="back_arrow"
            onClick={() => scrollToSlide(activeSlide - 1)}
            disabled={activeSlide === 0}
            aria-label="Previous chart slide"
            className="p-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] disabled:opacity-35"
          >
            <ChevronLeft size={14} />
          </button>

          <div className="flex items-center gap-1.5" role="tablist" aria-label="Home chart slides">
            {Array.from({ length: totalSlides }).map((_, idx) => (
              <button
                key={idx}
                type="button"
                role="tab"
                aria-selected={activeSlide === idx}
                aria-label={idx === 0 ? 'Heatmap slide' : `Pinned chart ${idx}`}
                onClick={() => scrollToSlide(idx)}
                className={`h-1.5 rounded-full transition-all ${
                  activeSlide === idx
                    ? 'w-5 bg-[var(--color-accent)]'
                    : 'w-1.5 bg-[var(--color-line)]'
                }`}
              />
            ))}
          </div>

          <button
            type="button"
            data-icon-id="companion_restore"
            onClick={() => scrollToSlide(activeSlide + 1)}
            disabled={activeSlide >= totalSlides - 1}
            aria-label="Next chart slide"
            className="p-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] disabled:opacity-35"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      )}
      <ChartPointDetailModal
        request={pointDetail}
        onClose={() => setPointDetail(null)}
        onOpenDay={onSelectDate}
      />
    </section>
  )
}
