import React from 'react'
import { Clock, Sparkles, Pencil, AlertCircle, FileText, Sliders } from 'lucide-react'
import type { Day } from '../../data/types'
import { formatTimeByPreference } from '../../core/settings'
import { DAY_RATING_LABELS } from '../../core/colors'
import type { StickerItem } from '../../core/stickers'

interface TonightFormCardProps {
  isInitialLoading?: boolean
  hasFormSections: boolean
  isCompletelyEmpty: boolean
  isSeedingDemo: boolean
  todayDay: Day | null
  todaySticker?: StickerItem
  todayStr: string
  yesterdayDate?: string
  yesterdayDay?: Day | null
  canFillYesterday?: boolean
  draftProgress?: { answered: number; total: number } | null
  windowOpen: boolean
  windowStartStr: string
  timeFormat: '12h' | '24h'
  missingDays: string[]
  isDayOne: boolean
  onOpenFormForDate: (date: string) => void
  onOpenImport: () => void
  onOpenFormEditor: () => void
  onUseStarterPack: () => void
  onSeeAppScopeDemo: () => void
}

export const TonightFormCard: React.FC<TonightFormCardProps> = ({
  isInitialLoading = false,
  hasFormSections,
  isCompletelyEmpty,
  isSeedingDemo,
  todayDay,
  todaySticker,
  todayStr,
  yesterdayDate,
  yesterdayDay,
  canFillYesterday = false,
  draftProgress,
  windowOpen,
  windowStartStr,
  timeFormat,
  missingDays,
  isDayOne,
  onOpenFormForDate,
  onOpenImport,
  onOpenFormEditor,
  onUseStarterPack,
  onSeeAppScopeDemo,
}) => {
  if (isInitialLoading) {
    return (
      <div className="sticker-card p-4 space-y-3" aria-busy="true">
        <div className="flex items-center justify-between">
          <div className="flex items-center space-x-2">
            <Clock size={18} className="text-[var(--color-accent)]" />
            <h3 className="font-semibold text-sm text-[var(--color-ink)]">Tonight&apos;s journal</h3>
          </div>
          <span className="h-5 w-20 rounded-full bg-[var(--color-line)]/60 animate-pulse" />
        </div>
        <div className="h-10 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] animate-pulse" />
      </div>
    )
  }

  if (!hasFormSections) {
    return (
      <div className="sticker-card p-5 space-y-4">
        <div>
          <h2 className="text-base font-bold text-[var(--color-ink)]">Set up your form</h2>
          <p className="text-xs text-[var(--color-ink-soft)] mt-1">
            Build your personalized nightly journal or import a form pack JSON.
          </p>
        </div>

        <div className="space-y-2">
          <button
            type="button"
            onClick={onOpenImport}
            className="w-full flex items-center justify-center space-x-2 py-3 px-4 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] font-semibold text-sm sticker-button"
          >
            <FileText size={16} />
            <span>Import a form</span>
          </button>

          <button
            type="button"
            onClick={onOpenFormEditor}
            className="w-full flex items-center justify-center space-x-2 py-2.5 px-4 rounded-[var(--radius-pill)] bg-[var(--color-surface)] border-2 border-[var(--color-line)] text-[var(--color-ink)] font-medium text-sm active:scale-95"
          >
            <Sliders size={16} className="text-[var(--color-accent)]" />
            <span>Build one</span>
          </button>

          <button
            type="button"
            onClick={onUseStarterPack}
            className="w-full text-center py-1.5 text-xs font-semibold text-[var(--color-accent)] hover:underline"
          >
            Use sample starter pack
          </button>

          {isCompletelyEmpty && (
            <div className="pt-2 border-t border-[var(--color-line)]">
              <button
                type="button"
                disabled={isSeedingDemo}
                onClick={onSeeAppScopeDemo}
                className="w-full flex items-center justify-center space-x-2 py-2.5 px-4 rounded-[var(--radius-pill)] bg-[var(--color-accent2)]/20 border-2 border-[var(--color-accent2)] text-[var(--color-ink)] font-bold text-xs active:scale-95 disabled:opacity-50"
              >
                <Sparkles size={14} className="text-[var(--color-accent)] shrink-0" />
                <span>
                  {isSeedingDemo
                    ? 'Preparing demo journal...'
                    : 'See the scope of the app using fresh demo data'}
                </span>
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  const openTimeLabel = formatTimeByPreference(windowStartStr, timeFormat)
  const hasDraftProgress = Boolean(draftProgress && draftProgress.answered > 0)
  const showYesterdayRow = Boolean(!todayDay && !windowOpen && yesterdayDate && canFillYesterday)
  const bannerMissingDays = showYesterdayRow
    ? missingDays.filter((d) => d !== yesterdayDate)
    : missingDays

  return (
    <div className="space-y-2.5">
      <div className="sticker-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2 min-w-0">
            <Clock size={18} className="text-[var(--color-accent)] shrink-0" />
            <h3 className="font-semibold text-sm text-[var(--color-ink)] break-words">
              Tonight&apos;s journal
            </h3>
          </div>
          <span
            className={`text-xs px-2.5 py-0.5 rounded-full border shrink-0 ${
              todayDay
                ? 'bg-[var(--color-success)]/15 text-[var(--color-success)] border-[var(--color-success)]/40 font-bold'
                : windowOpen
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-transparent font-bold'
                  : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border-[var(--color-line)]'
            }`}
          >
            {todayDay
              ? 'Tonight logged'
              : windowOpen
                ? 'Open now'
                : `Opens at ${openTimeLabel}`}
          </span>
        </div>

        {todayDay ? (
          <div className="flex items-center justify-between gap-3 p-2.5 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)]">
            <div className="flex items-center space-x-2.5 min-w-0">
              {todaySticker ? (
                <img
                  src={todaySticker.url}
                  alt={todaySticker.name}
                  className="w-8 h-8 object-contain shrink-0"
                />
              ) : (
                <div className="w-8 h-8 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] flex items-center justify-center text-[var(--color-accent)] shrink-0">
                  <Sparkles size={15} />
                </div>
              )}
              <div className="min-w-0">
                <p className="text-xs font-bold text-[var(--color-ink)] break-words">
                  {todayDay.title || todayDay.highlights || 'Tonight logged'}
                </p>
                <div className="flex items-center space-x-1.5 text-[10px] text-[var(--color-ink-soft)]">
                  <span className="font-semibold">Tonight logged</span>
                  {todayDay.dayRating !== undefined && (
                    <span>· {DAY_RATING_LABELS[todayDay.dayRating]}</span>
                  )}
                  {todayDay.editedAt && <span>· Edited</span>}
                </div>
              </div>
            </div>
            <button
              type="button"
              onClick={() => onOpenFormForDate(todayStr)}
              className="px-3 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-surface)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-accent)] hover:border-[var(--color-accent)] flex items-center space-x-1 shrink-0 active:scale-95"
            >
              <Pencil size={12} />
              <span>Edit</span>
            </button>
          </div>
        ) : windowOpen ? (
          <>
            <p className="text-xs text-[var(--color-ink-soft)]">
              {isDayOne
                ? 'Day 1 of your chapter is open — log your first quiet check-in tonight.'
                : 'Form is open for tonight!'}
            </p>

            <div className="flex items-center space-x-2 pt-0.5">
              <button
                type="button"
                onClick={() => onOpenFormForDate(todayStr)}
                className="flex-1 py-2.5 px-4 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] font-bold text-xs sticker-button flex items-center justify-center space-x-1.5 active:scale-95 shadow-md"
              >
                <Sparkles size={14} />
                <span>
                  {hasDraftProgress
                    ? `Continue (${draftProgress!.answered} of ${draftProgress!.total})`
                    : "Fill tonight's form"}
                </span>
              </button>
            </div>
          </>
        ) : (
          <div className="space-y-2.5">
            <p className="text-xs text-[var(--color-ink-soft)]">
              {isDayOne
                ? `Day 1 of your chapter opens at ${openTimeLabel}.`
                : `Tonight's form opens at ${openTimeLabel}.`}
            </p>

            {showYesterdayRow && yesterdayDate && (
              <div className="flex items-center justify-between gap-2 p-2.5 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)]">
                <span className="text-xs text-[var(--color-ink)] break-words min-w-0">
                  {yesterdayDay ? (
                    <>
                      <span className="font-semibold">{yesterdayDay.title || 'Yesterday'}</span>
                      {yesterdayDay.dayRating !== undefined && (
                        <span className="text-[var(--color-ink-soft)]">
                          {' '}
                          · {DAY_RATING_LABELS[yesterdayDay.dayRating]}
                        </span>
                      )}
                    </>
                  ) : (
                    <span className="text-[var(--color-ink-soft)]">Yesterday not filled.</span>
                  )}
                </span>
                <button
                  type="button"
                  onClick={() => onOpenFormForDate(yesterdayDate)}
                  className="px-3 py-1 rounded-[var(--radius-pill)] bg-[var(--color-surface)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-accent)] hover:border-[var(--color-accent)] shrink-0 active:scale-95"
                >
                  {yesterdayDay ? 'Edit' : 'Fill now'}
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Backfill Banner for older missing days */}
      {bannerMissingDays.length > 0 && (
        <div className="p-3 bg-[var(--color-warn)]/15 rounded-[var(--radius-m)] border border-[var(--color-warn)]/50 flex items-center justify-between text-xs text-[var(--color-ink)] shadow-xs">
          <div className="flex items-center space-x-2">
            <AlertCircle size={16} className="text-[var(--color-warn)] shrink-0" />
            <span>
              <strong>{bannerMissingDays[0]}</strong> was not filled.
            </span>
          </div>
          <button
            type="button"
            onClick={() => onOpenFormForDate(bannerMissingDays[0])}
            className="px-3 py-1 rounded-full bg-[var(--color-warn)] text-[var(--color-on-accent,white)] font-bold text-[11px] shrink-0 active:scale-95"
          >
            Backfill
          </button>
        </div>
      )}
    </div>
  )
}
