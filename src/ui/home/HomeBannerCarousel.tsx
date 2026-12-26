import React, { useRef, useState } from 'react'
import { Droplets, ShieldAlert, BookMarked, Sliders, Sparkles, X } from 'lucide-react'
import type { Chapter } from '../../data/types'
import { getChapterProgress } from '../../core/chapters'
import { formatDateForUser, formatTimeByPreference, type ScheduledChapterStart } from '../../core/settings'
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion'

interface CycleBannerData {
  dayLabel: string
  phaseLabel: string
  countdownLabel: string | null
}

interface HomeBannerCarouselProps {
  activeChapter: Chapter
  todayLogicalDate: string
  ceremonyTimeLabel?: string
  ceremonyDue?: boolean
  previewsRemaining?: number
  isPreCloseDismissed: boolean
  isPracticeMode?: boolean
  scheduledChapterStart?: ScheduledChapterStart | null
  cycleBanner?: CycleBannerData | null
  onDismissPreClose: () => void
  onOpenChapterDetails: () => void
  onOpenPracticeDetails?: () => void
  onOpenBuilder: () => void
  onOpenPreview?: () => void
  onOpenCyclePopup?: () => void
}

/**
 * V2-identical Home Chapter Strip & Cycle Banner carousel.
 * Supports chapter overview tap, 2-day pre-close Storybook Builder card, and swipeable cycle card.
 */
export const HomeBannerCarousel: React.FC<HomeBannerCarouselProps> = ({
  activeChapter,
  todayLogicalDate,
  ceremonyTimeLabel = formatTimeByPreference('09:00', '12h'),
  ceremonyDue = false,
  previewsRemaining = 3,
  isPreCloseDismissed,
  isPracticeMode = false,
  scheduledChapterStart = null,
  cycleBanner,
  onDismissPreClose,
  onOpenChapterDetails,
  onOpenPracticeDetails,
  onOpenBuilder,
  onOpenPreview,
  onOpenCyclePopup,
}) => {
  const scrollRef = useRef<HTMLDivElement>(null)
  const [activeSlide, setActiveSlide] = useState(0)
  const prefersReducedMotion = usePrefersReducedMotion()

  const progress = getChapterProgress(activeChapter, todayLogicalDate)
  const isPastPlannedEnd = !isPracticeMode && todayLogicalDate > activeChapter.plannedEndDate
  const isFinalTwoDays = !isPracticeMode && !isPastPlannedEnd && progress.daysRemaining <= 2
  const chapterWorkingName = activeChapter.title || 'New Chapter'

  const renderCycleBannerCard = (standalone = false) => {
    if (!cycleBanner) return null
    return (
      <div
        role="button"
        tabIndex={0}
        aria-label="Cycle status banner"
        onClick={() => onOpenCyclePopup?.()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onOpenCyclePopup?.()
          }
        }}
        className={`${standalone ? 'w-full' : 'w-full shrink-0 snap-center'} cursor-pointer transition-all select-none active:scale-[0.99] px-4 py-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-danger)]/25 bg-[var(--color-surface)] shadow-xs hover:border-[var(--color-danger)]/60`}
      >
        <div className="flex items-center justify-between text-xs gap-2">
          <span className="text-[11px] font-bold text-[var(--color-danger)] uppercase tracking-wider flex items-center gap-1 shrink-0">
            <Droplets size={12} />
            <span>{cycleBanner.dayLabel}</span>
          </span>

          <span className="font-extrabold text-sm text-[var(--color-ink)] text-center px-2 min-w-0 flex-1 break-words whitespace-normal leading-snug">
            {cycleBanner.phaseLabel}
          </span>

          <span className="text-xs font-semibold text-[var(--color-muted)] shrink-0">
            {cycleBanner.countdownLabel || 'Cycle check-in'}
          </span>
        </div>
      </div>
    )
  }

  if (isFinalTwoDays && !isPreCloseDismissed) {
    return (
      <div className="space-y-2">
        <div className="p-4 bg-[var(--color-warn)] text-[var(--color-on-warn,var(--color-surface))] rounded-[var(--radius-m)] shadow-md border-2 border-[var(--color-warn)] space-y-3">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center space-x-2.5 min-w-0">
              <ShieldAlert size={20} className="shrink-0" />
              <div className="min-w-0">
                <h4 className="font-extrabold text-sm leading-tight break-words">
                  {chapterWorkingName} wraps up{' '}
                  {progress.daysRemaining === 0
                    ? 'today'
                    : `in ${progress.daysRemaining} day${progress.daysRemaining === 1 ? '' : 's'}`}
                  !
                </h4>
                <p className="text-xs opacity-90 mt-0.5 break-words">
                  Preview is open now — build your storybook before the closing ceremony locks at{' '}
                  {ceremonyTimeLabel}.
                </p>
              </div>
            </div>
            <button
              type="button"
              data-icon-id="dismiss_banner"
              aria-label="Dismiss countdown card"
              onClick={(e) => {
                e.stopPropagation()
                onDismissPreClose()
              }}
              className="p-1 hover:bg-[var(--color-ink)]/10 rounded opacity-85 hover:opacity-100 transition-opacity shrink-0"
              title="Dismiss countdown card"
            >
              <X size={16} />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-[var(--color-on-accent,var(--color-surface))]/30">
            <button
              type="button"
              onClick={onOpenBuilder}
              className="px-3 py-1.5 bg-[var(--color-surface)] text-[var(--color-ink)] rounded-lg text-xs font-bold shadow-xs transition-colors flex items-center gap-1.5"
            >
              <BookMarked size={13} className="text-[var(--color-accent)]" />
              <span>Build your storybook</span>
            </button>
            {onOpenPreview && (
              <button
                type="button"
                disabled={previewsRemaining <= 0}
                onClick={onOpenPreview}
                className="px-3 py-1.5 bg-[var(--color-surface)]/20 hover:bg-[var(--color-surface)]/30 border border-current/25 disabled:opacity-50 text-[var(--color-on-warn,var(--color-on-accent,var(--color-surface)))] rounded-lg text-xs font-semibold transition-colors"
              >
                Preview ({previewsRemaining} left)
              </button>
            )}
            <button
              type="button"
              onClick={onOpenChapterDetails}
              className="px-3 py-1.5 bg-[var(--color-surface)]/20 hover:bg-[var(--color-surface)]/30 text-[var(--color-on-accent,var(--color-surface))] rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5"
            >
              <Sliders size={13} />
              <span>Chapter details</span>
            </button>
          </div>
        </div>
        {renderCycleBannerCard(true)}
      </div>
    )
  }

  const slidesCount = cycleBanner ? 2 : 1

  const handleScroll = () => {
    const el = scrollRef.current
    if (!el || el.clientWidth <= 0) return
    setActiveSlide(Math.round(el.scrollLeft / el.clientWidth))
  }

  const jumpToSlide = (idx: number) => {
    setActiveSlide(idx)
    const el = scrollRef.current
    if (el && typeof el.scrollTo === 'function' && el.clientWidth > 0) {
      el.scrollTo({
        left: idx * el.clientWidth,
        behavior: prefersReducedMotion ? 'auto' : 'smooth',
      })
    }
  }

  return (
    <div className="space-y-1.5">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="flex overflow-x-auto snap-x snap-mandatory scrollbar-none"
      >
        {isPracticeMode ? (
          <div
            role="button"
            tabIndex={0}
            aria-label="Practice Mode"
            onClick={() => (onOpenPracticeDetails ? onOpenPracticeDetails() : onOpenChapterDetails())}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                if (onOpenPracticeDetails) onOpenPracticeDetails()
                else onOpenChapterDetails()
              }
            }}
            className="w-full shrink-0 snap-center cursor-pointer transition-all select-none active:scale-[0.99] px-4 py-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-warn)]/60 bg-[var(--color-warn)]/10 shadow-xs hover:border-[var(--color-warn)]"
          >
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[11px] font-bold text-[var(--color-warn)] uppercase tracking-wider flex items-center gap-1 shrink-0">
                <Sparkles size={12} />
                <span>Practice</span>
              </span>

              <span className="font-extrabold text-sm text-[var(--color-ink)] text-center px-2 min-w-0 flex-1 break-words whitespace-normal leading-snug">
                Practice Mode
              </span>

              <span className="text-xs font-bold text-[var(--color-accent)] shrink-0">
                {scheduledChapterStart
                  ? `Starts ${formatDateForUser(scheduledChapterStart.startDate)}`
                  : 'Schedule chapter'}
              </span>
            </div>
          </div>
        ) : (
          <div
            role="button"
            tabIndex={0}
            aria-label={`Chapter strip: ${chapterWorkingName}`}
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
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="text-[11px] font-bold text-[var(--color-ink-soft)] uppercase tracking-wider flex items-center gap-1 shrink-0">
                {isFinalTwoDays && <ShieldAlert size={12} className="text-[var(--color-warn)]" />}
                {isPastPlannedEnd ? 'Closing today' : `Day ${progress.currentDayNumber}/${progress.totalDays}`}
              </span>

              <span className="font-extrabold text-sm text-[var(--color-ink)] text-center px-2 min-w-0 flex-1 break-words whitespace-normal leading-snug">
                {chapterWorkingName}
              </span>

              <span
                className={`text-xs font-bold shrink-0 ${
                  isFinalTwoDays ? 'text-[var(--color-warn)]' : 'text-[var(--color-accent)]'
                }`}
              >
                {isPastPlannedEnd
                  ? ceremonyDue
                    ? 'Ready to wrap up'
                    : `at ${ceremonyTimeLabel}`
                  : `${progress.daysRemaining} days to go`}
              </span>
            </div>
          </div>
        )}

        {renderCycleBannerCard(false)}
      </div>

      {slidesCount > 1 && (
        <div className="flex justify-center gap-1.5">
          {Array.from({ length: slidesCount }).map((_, idx) => (
            <button
              key={idx}
              type="button"
              aria-label={idx === 0 ? 'Show chapter banner' : 'Show cycle banner'}
              onClick={() => jumpToSlide(idx)}
              className={`w-2 h-2 rounded-full transition-colors ${
                activeSlide === idx ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
              }`}
            />
          ))}
        </div>
      )}
    </div>
  )
}
