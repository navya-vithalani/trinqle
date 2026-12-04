import React, { useMemo, useRef, useState } from 'react'
import { Flame, ChevronDown, ChevronUp } from 'lucide-react'
import type {
  Answer,
  AnswerLink,
  Chapter,
  Cycle,
  Day,
  Item,
  Library,
  Part,
  Question,
  SavedChart,
  Section,
} from '../../data/types'
import type { DayIdentifierToggles, HeatmapMarkerMode } from '../../core/settings'
import type { StickerItem } from '../../core/stickers'
import {
  compileChartSpec,
  isChartModelEmpty,
  type ChartDatasetInput,
} from '../../core/charts/compiler'
import { MAX_HOME_CHARTS } from '../../core/limits'
import { ChartRenderer } from '../charts/ChartRenderer'
import { HeatmapCalendar } from '../components/HeatmapCalendar'

interface HomeCarouselProps {
  chapter: Chapter
  chapterDays: Day[]
  allUserDays: Day[]
  answers: Answer[]
  answerLinks: AnswerLink[]
  sections: Section[]
  questions: Question[]
  parts: Part[]
  libraries: Library[]
  items: Item[]
  cycles: Cycle[]
  homeCharts: SavedChart[]
  todayLogicalDate: string
  weekStart?: 'Monday' | 'Sunday'
  windowStart?: string
  windowEnd?: string
  dayBoundaryMinutes: number
  timeFormat: '12h' | '24h'
  heatmapMarker: HeatmapMarkerMode
  addedLaterEnabled: boolean
  trackingExtras?: { streaks?: boolean; targets?: boolean; addedLater?: boolean }
  allUserAnswers?: Answer[]
  dayIdentifiers: DayIdentifierToggles
  customStickers: StickerItem[]
  wordNameMap: Map<string, string>
  onOpenReadingView: (date: string, isClosed: boolean) => void
  onFillDate: (date: string, partId?: string) => void
}

export const HomeCarousel: React.FC<HomeCarouselProps> = ({
  chapter,
  chapterDays,
  allUserDays,
  answers,
  answerLinks,
  sections,
  questions,
  parts,
  libraries,
  items,
  cycles,
  homeCharts,
  todayLogicalDate,
  weekStart = 'Monday',
  windowStart,
  windowEnd,
  dayBoundaryMinutes,
  timeFormat,
  heatmapMarker,
  addedLaterEnabled,
  trackingExtras,
  allUserAnswers,
  dayIdentifiers,
  customStickers,
  wordNameMap,
  onOpenReadingView,
  onFillDate,
}) => {
  const trackRef = useRef<HTMLDivElement>(null)
  const [isOpen, setIsOpen] = useState(false)
  const [activeSlide, setActiveSlide] = useState(0)

  const dataset: ChartDatasetInput = useMemo(
    () => ({
      chapterStartDate: chapter.startDate,
      chapterEndDate: todayLogicalDate < chapter.startDate ? chapter.startDate : todayLogicalDate,
      days: chapterDays,
      answers,
      answerLinks,
      sections,
      questions,
      parts,
      libraries,
      items,
      dayBoundaryMinutes,
      timeFormat,
      allUserDays,
      allUserAnswers,
      trackingExtras,
    }),
    [
      chapter.startDate,
      todayLogicalDate,
      chapterDays,
      answers,
      answerLinks,
      sections,
      questions,
      parts,
      libraries,
      items,
      dayBoundaryMinutes,
      timeFormat,
      allUserDays,
      allUserAnswers,
      trackingExtras,
    ]
  )

  const compiledPinnedCharts = useMemo(
    () =>
      homeCharts
        .slice(0, MAX_HOME_CHARTS)
        .map((saved) => ({
          id: saved.id,
          model: compileChartSpec(saved.spec, dataset),
        }))
        .filter(
          (x): x is { id: string; model: NonNullable<typeof x.model> } =>
            x.model !== null && !isChartModelEmpty(x.model)
        ),
    [homeCharts, dataset]
  )

  const totalSlides = 1 + compiledPinnedCharts.length

  const goToSlide = (idx: number) => {
    const clamped = Math.max(0, Math.min(totalSlides - 1, idx))
    setActiveSlide(clamped)
    const el = trackRef.current
    if (el && el.clientWidth > 0) {
      el.scrollTo({ left: clamped * el.clientWidth, behavior: 'smooth' })
    }
  }

  const handleScroll = () => {
    const el = trackRef.current
    if (!el || el.clientWidth <= 0) return
    const next = Math.round(el.scrollLeft / el.clientWidth)
    if (next !== activeSlide) setActiveSlide(next)
  }

  const summaryBadge =
    compiledPinnedCharts.length > 0
      ? `· Heatmap + ${compiledPinnedCharts.length} pinned`
      : '· Heatmap'

  if (!isOpen) {
    return (
      <button
        type="button"
        onClick={() => setIsOpen(true)}
        aria-expanded={false}
        aria-label="Expand Chapter heatmap and pinned charts"
        className="w-full sticker-card px-4 py-3 flex items-center justify-between gap-2 text-left hover:border-[var(--color-accent)] transition-colors"
      >
        <div className="min-w-0 flex items-center gap-2">
          <Flame size={15} className="text-[var(--color-accent)] shrink-0" />
          <span className="text-sm font-bold text-[var(--color-ink)] break-words">
            Chapter heatmap &amp; charts
          </span>
          <span className="text-[11px] text-[var(--color-ink-soft)] shrink-0">
            {summaryBadge}
          </span>
        </div>
        <ChevronDown size={15} className="text-[var(--color-ink-soft)] shrink-0" />
      </button>
    )
  }

  return (
    <div className="space-y-2" aria-label="Chapter heatmap and pinned charts carousel">
      <button
        type="button"
        onClick={() => setIsOpen(false)}
        aria-expanded={true}
        aria-label="Collapse Chapter heatmap and pinned charts"
        className="w-full sticker-card px-4 py-2.5 flex items-center justify-between gap-2 text-left hover:border-[var(--color-accent)] transition-colors"
      >
        <div className="min-w-0 flex items-center gap-2">
          <Flame size={15} className="text-[var(--color-accent)] shrink-0" />
          <span className="text-xs font-extrabold text-[var(--color-ink)] break-words">
            Chapter heatmap &amp; charts
          </span>
          <span className="text-[11px] text-[var(--color-ink-soft)] shrink-0">
            {summaryBadge}
          </span>
        </div>
        <ChevronUp size={15} className="text-[var(--color-ink-soft)] shrink-0" />
      </button>

      <div
        ref={trackRef}
        onScroll={handleScroll}
        className="flex overflow-x-auto snap-x snap-mandatory scrollbar-none gap-0"
      >
        {/* Slide 0: Chapter Heatmap */}
        <div className="w-full shrink-0 snap-center">
          <div className="sticker-card p-3.5 min-h-[270px] flex flex-col justify-between space-y-2">
            <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-2">
              <div className="flex items-center gap-1.5">
                <Flame size={15} className="text-[var(--color-accent)]" />
                <h3 className="text-xs font-extrabold text-[var(--color-ink)]">
                  Chapter activity heatmap
                </h3>
              </div>
              <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                Day 1 to today
              </span>
            </div>

            <div className="flex-1">
              <HeatmapCalendar
                chapter={chapter}
                days={chapterDays}
                allUserDays={allUserDays}
                answers={allUserAnswers && allUserAnswers.length > 0 ? allUserAnswers : answers}
                questions={questions}
                parts={parts}
                cycles={cycles}
                todayLogicalDate={todayLogicalDate}
                weekStart={weekStart}
                windowStart={windowStart}
                windowEnd={windowEnd}
                heatmapMarker={heatmapMarker}
                addedLaterEnabled={addedLaterEnabled}
                dayIdentifiers={dayIdentifiers}
                customStickers={customStickers}
                wordNameMap={wordNameMap}
                onOpenReadingView={onOpenReadingView}
                onFillDate={onFillDate}
              />
            </div>
          </div>
        </div>

        {/* Slides 1..5: Pinned Saved Charts */}
        {compiledPinnedCharts.map(({ id, model }) => (
          <div key={id} className="w-full shrink-0 snap-center">
            <div className="sticker-card p-3.5 min-h-[270px] flex flex-col justify-between space-y-2">
              <div className="border-b border-[var(--color-line)] pb-2">
                <h3 className="text-xs font-extrabold text-[var(--color-ink)] break-words">
                  {model.title}
                </h3>
                <p className="text-[10px] text-[var(--color-ink-soft)] break-words">
                  {model.subtitle}
                </p>
              </div>
              <div className="flex-1 overflow-y-auto max-h-[260px]">
                <ChartRenderer model={model} />
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Pagination dots below carousel */}
      {totalSlides > 1 && (
        <div className="flex items-center justify-center gap-1.5">
          {Array.from({ length: totalSlides }).map((_, idx) => (
            <button
              key={idx}
              type="button"
              aria-label={`Carousel slide ${idx + 1}`}
              aria-current={activeSlide === idx ? 'true' : undefined}
              onClick={() => goToSlide(idx)}
              className={`h-1.5 rounded-full transition-all ${
                activeSlide === idx
                  ? 'w-4 bg-[var(--color-accent)]'
                  : 'w-1.5 bg-[var(--color-line)]'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  )
}
