import React, { useEffect, useState } from 'react'
import { ExternalLink, Lock, Sparkles, CircleDashed, BookMarked } from 'lucide-react'
import type { Day } from '../../data/types'
import { isBookPickSelected, toggleBookPick } from '../../core/book'
import { ReplaceBookPickModal } from '../book/ReplaceBookPickModal'
import type { UnansweredReachablePart } from '../../core/heatmap'
import { DAY_RATING_LABELS, getColorSwatch } from '../../core/colors'
import { getStickerById, type StickerItem } from '../../core/stickers'
import type { DayIdentifierToggles } from '../../core/settings'
import { formatDateForUser } from '../../core/settings'

interface DayPreviewStripProps {
  date: string
  day?: Day
  dayIdentifiers: DayIdentifierToggles
  customStickers: StickerItem[]
  wordNameMap: Map<string, string>
  isClosedChapter?: boolean
  canBackfill?: boolean
  showUnansweredParts?: boolean
  unansweredParts?: UnansweredReachablePart[]
  onOpenReadingView: (date: string, isClosed: boolean) => void
  onFillDate?: (date: string, partId?: string) => void
}

export const DayPreviewStrip: React.FC<DayPreviewStripProps> = ({
  date,
  day,
  dayIdentifiers,
  customStickers,
  wordNameMap,
  isClosedChapter = false,
  canBackfill = false,
  showUnansweredParts = false,
  unansweredParts = [],
  onOpenReadingView,
  onFillDate,
}) => {
  const sticker =
    dayIdentifiers.sticker && day?.stickerId
      ? getStickerById(day.stickerId, customStickers)
      : undefined
  const wordLabel =
    dayIdentifiers.word && day?.wordItemId ? wordNameMap.get(day.wordItemId) : undefined
  const colour =
    dayIdentifiers.colour && day?.colorKey ? getColorSwatch(day.colorKey) : undefined

  const hasEntry = Boolean(day)
  const ratingLabel = day?.dayRating ? DAY_RATING_LABELS[day.dayRating] : undefined
  const [hlInBook, setHlInBook] = useState(false)
  const [limitPromptOpen, setLimitPromptOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    if (!day?.chapterId || !day.highlights?.trim()) {
      setHlInBook(false)
      return
    }
    void isBookPickSelected({
      chapterId: day.chapterId,
      type: 'highlight',
      ref: date,
    }).then((res) => {
      if (!cancelled) setHlInBook(res)
    })
    return () => {
      cancelled = true
    }
  }, [day?.chapterId, day?.highlights, date])

  return (
    <div className="mt-2.5 p-3 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] space-y-2.5 animate-fadeIn">
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start gap-2.5 min-w-0 flex-1">
          {sticker && (
            <img
              src={sticker.url}
              alt={sticker.name}
              className="w-9 h-9 object-contain shrink-0 rounded-lg bg-[var(--color-surface)] p-1 border border-[var(--color-line)]"
            />
          )}

          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex items-center flex-wrap gap-1.5">
              <span className="text-[11px] font-extrabold text-[var(--color-accent)]">
                {formatDateForUser(date)}
              </span>
              {ratingLabel && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)]">
                  {day?.dayRating}/5 · {ratingLabel}
                </span>
              )}
              {colour && (
                <span
                  className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)]"
                  title={`Day colour: ${colour.label}`}
                >
                  <span
                    className="w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: colour.hex }}
                  />
                  {colour.label}
                </span>
              )}
              {wordLabel && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-accent)]/12 text-[var(--color-accent)]">
                  {wordLabel}
                </span>
              )}
              {isClosedChapter && (
                <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--color-ink-soft)]">
                  <Lock size={10} /> Closed chapter
                </span>
              )}
            </div>

            {day?.title ? (
              <p className="text-xs font-bold text-[var(--color-ink)] break-words">{day.title}</p>
            ) : !hasEntry ? (
              <p className="text-xs text-[var(--color-ink-soft)]">No entry logged on this date.</p>
            ) : null}

            {day?.highlights && (
              <div className="flex items-start justify-between gap-2">
                <p className="text-[11px] text-[var(--color-ink-soft)] whitespace-pre-wrap break-words flex-1">
                  {day.highlights}
                </p>
                {!isClosedChapter && day.chapterId && (
                  <button
                    type="button"
                    data-icon-id="day_highlight_to_book"
                    aria-label={hlInBook ? 'Added to book' : 'Add highlight to book'}
                    title={hlInBook ? 'Added to book' : 'Add to book'}
                    aria-pressed={hlInBook}
                    onClick={async () => {
                      const res = await toggleBookPick({
                        chapterId: day.chapterId,
                        type: 'highlight',
                        ref: date,
                      })
                      if (res.limitReached) {
                        setLimitPromptOpen(true)
                        return
                      }
                      setHlInBook(res.added)
                    }}
                    className={`p-1.5 rounded-lg border shrink-0 transition-colors ${
                      hlInBook
                        ? 'bg-[var(--color-accent)]/15 border-[var(--color-accent)] text-[var(--color-accent)]'
                        : 'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                    }`}
                  >
                    <BookMarked size={12} />
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        {(hasEntry || !showUnansweredParts) && (
          <button
            type="button"
            onClick={() => onOpenReadingView(date, isClosedChapter)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-bold shrink-0 active:scale-95"
          >
            <span>Open</span>
            <ExternalLink size={12} />
          </button>
        )}
      </div>

      {/* Heatmap-only: Unanswered reachable parts & within-3-days backfill action */}
      {showUnansweredParts && !isClosedChapter && (
        <>
          {!hasEntry && canBackfill && onFillDate && (
            <button
              type="button"
              onClick={() => onFillDate(date)}
              className="w-full py-1.5 px-3 rounded-[var(--radius-s)] bg-[var(--color-warn)] text-[var(--color-on-accent,white)] text-[11px] font-bold flex items-center justify-center gap-1.5"
            >
              <Sparkles size={12} />
              <span>Backfill this day</span>
            </button>
          )}

          {unansweredParts.length > 0 && onFillDate && (hasEntry || canBackfill) && (
            <div className="pt-1.5 border-t border-[var(--color-line)]/70 space-y-1.5">
              <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] flex items-center gap-1">
                <CircleDashed size={11} />
                Left unanswered ({unansweredParts.length}) — tap to fill
              </div>
              <div className="flex flex-wrap gap-1.5">
                {unansweredParts.slice(0, 8).map((u) => (
                  <button
                    key={u.part.id}
                    type="button"
                    onClick={() => onFillDate(date, u.part.id)}
                    className="px-2.5 py-1 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] hover:border-[var(--color-accent)] text-[10px] font-semibold text-[var(--color-ink)] transition-colors"
                  >
                    {u.questionLabel} · {u.part.label}
                  </button>
                ))}
                {unansweredParts.length > 8 && (
                  <button
                    type="button"
                    onClick={() => onFillDate(date, unansweredParts[8].part.id)}
                    className="px-2.5 py-1 rounded-full bg-[var(--color-surface)] border border-dashed border-[var(--color-line)] text-[10px] font-semibold text-[var(--color-ink-soft)]"
                  >
                    +{unansweredParts.length - 8} more
                  </button>
                )}
              </div>
            </div>
          )}
        </>
      )}

      {day?.chapterId && (
        <ReplaceBookPickModal
          isOpen={limitPromptOpen}
          chapterId={day.chapterId}
          pickType="highlight"
          incomingLabel={day.title || formatDateForUser(date)}
          onAddIncoming={async () => {
            const res = await toggleBookPick({
              chapterId: day.chapterId,
              type: 'highlight',
              ref: date,
            })
            setHlInBook(res.added)
          }}
          onClose={() => setLimitPromptOpen(false)}
        />
      )}
    </div>
  )
}
