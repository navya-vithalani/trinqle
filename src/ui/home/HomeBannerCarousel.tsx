import React, { useRef, useState } from 'react'
import { ShieldAlert, Sparkles, Sliders, X } from 'lucide-react'
import type { Chapter } from '../../data/types'
import { getChapterProgress } from '../../core/chapters'

interface HomeBannerCarouselProps {
  activeChapter: Chapter
  allChaptersCount: number
  todayLogicalDate: string
  isPreCloseDismissed: boolean
  onDismissPreClose: () => void
  onOpenChapterDetails: () => void
  onOpenReflections: () => void
}

export const HomeBannerCarousel: React.FC<HomeBannerCarouselProps> = ({
  activeChapter,
  allChaptersCount,
  todayLogicalDate,
  isPreCloseDismissed,
  onDismissPreClose,
  onOpenChapterDetails,
  onOpenReflections,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [activeSlide, setActiveSlide] = useState(0)

  const progress = getChapterProgress(activeChapter, todayLogicalDate)
  const isFinalTwoDays = progress.daysRemaining <= 2
  const chapterWorkingName = activeChapter.title || `Chapter ${allChaptersCount}`

  // Pre-close 2-day alert stays prominent outside the thin swipe container
  if (isFinalTwoDays && !isPreCloseDismissed) {
    return (
      <div className="p-4 bg-[var(--color-warn)] text-white rounded-[var(--radius-m)] shadow-md border-2 border-[var(--color-warn)] space-y-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center space-x-2.5">
            <ShieldAlert size={20} className="text-white shrink-0" />
            <div>
              <h4 className="font-extrabold text-sm leading-tight">
                {chapterWorkingName} wraps up{' '}
                {progress.daysRemaining === 0
                  ? 'today'
                  : `in ${progress.daysRemaining} day${progress.daysRemaining === 1 ? '' : 's'}`}
                !
              </h4>
              <p className="text-xs text-white/90 mt-0.5">
                Prepare your closing ceremony: finish reflections, pick up to 10 photos, and review
                your title.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onDismissPreClose()
            }}
            className="p-1 hover:bg-black/10 rounded text-white/80 hover:text-white transition-colors shrink-0"
            title="Dismiss countdown card"
          >
            <X size={16} />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-white/30">
          <button
            type="button"
            onClick={onOpenReflections}
            className="px-3 py-1.5 bg-[var(--color-surface)] text-[var(--color-ink)] rounded-lg text-xs font-bold shadow-xs transition-colors flex items-center gap-1.5"
          >
            <Sparkles size={13} className="text-[var(--color-warn)]" />
            <span>Finish reflections</span>
          </button>
          <button
            type="button"
            onClick={onOpenChapterDetails}
            className="px-3 py-1.5 bg-black/20 hover:bg-black/30 text-white rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5"
          >
            <Sliders size={13} />
            <span>Review chapter details</span>
          </button>
        </div>
      </div>
    )
  }

  // Feature 14 appends Banner 2 (Cycle banner) into this container
  const slidesCount = 1

  const handleScroll = () => {
    const el = scrollRef.current
    if (!el || el.clientWidth <= 0) return
    setActiveSlide(Math.round(el.scrollLeft / el.clientWidth))
  }

  return (
    <div className="space-y-1.5">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex overflow-x-auto snap-x snap-mandatory scrollbar-none"
      >
        <div
          role="button"
          tabIndex={0}
          onClick={onOpenChapterDetails}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onOpenChapterDetails()
            }
          }}
          className={`w-full shrink-0 snap-center cursor-pointer transition-all select-none active:scale-[0.99] px-4 py-2.5 rounded-[var(--radius-m)] border-2 shadow-xs hover:border-[var(--color-accent)] ${
            isFinalTwoDays
              ? 'bg-[var(--color-warn)]/15 border-[var(--color-warn)]'
              : 'bg-[var(--color-surface)] border-[var(--color-line)]'
          }`}
        >
          <div className="flex items-center justify-between text-xs">
            <span className="text-[11px] font-bold text-[var(--color-ink-soft)] uppercase tracking-wider flex items-center gap-1">
              {isFinalTwoDays && <ShieldAlert size={12} className="text-[var(--color-warn)]" />}
              Day {progress.currentDayNumber}/{progress.totalDays}
            </span>

            <span className="font-extrabold text-sm text-[var(--color-ink)] text-center px-2 truncate">
              {chapterWorkingName}
            </span>

            <span
              className={`text-xs font-bold shrink-0 ${
                isFinalTwoDays ? 'text-[var(--color-warn)]' : 'text-[var(--color-accent)]'
              }`}
            >
              {progress.daysRemaining} days to go
            </span>
          </div>
        </div>
      </div>

      {slidesCount > 1 && (
        <div className="flex justify-center gap-1.5">
          {Array.from({ length: slidesCount }).map((_, idx) => (
            <span
              key={idx}
              className={`w-1.5 h-1.5 rounded-full transition-colors ${
                activeSlide === idx ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  )
}
