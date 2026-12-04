import React, { useEffect, useState } from 'react'
import { BookMarked } from 'lucide-react'
import type { Day, Item } from '../../data/types'
import { getStickerById, RATING_FACE_STICKERS, type StickerItem } from '../../core/stickers'
import { DAY_RATING_LABELS, getColorSwatch } from '../../core/colors'
import { isBookPickSelected, toggleBookPick } from '../../core/book'
import { formatDateForUser } from '../../core/settings'
import { ReplaceBookPickModal } from '../book/ReplaceBookPickModal'

interface ReadingHeaderProps {
  day: Day | null
  itemsById: Map<string, Item>
  customStickers: StickerItem[]
  canPickForBook?: boolean
}

export const ReadingHeader: React.FC<ReadingHeaderProps> = ({
  day,
  itemsById,
  customStickers,
  canPickForBook = false,
}) => {
  const [hlInBook, setHlInBook] = useState(false)
  const [limitPromptOpen, setLimitPromptOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    if (!day?.chapterId || !day.highlights?.trim() || !canPickForBook) {
      setHlInBook(false)
      return
    }
    void isBookPickSelected({
      chapterId: day.chapterId,
      type: 'highlight',
      ref: day.date,
    }).then((res) => {
      if (!cancelled) setHlInBook(res)
    })
    return () => {
      cancelled = true
    }
  }, [day?.chapterId, day?.date, day?.highlights, canPickForBook])

  if (!day) return null

  const sticker = day.stickerId ? getStickerById(day.stickerId, customStickers) : undefined
  const ratingFace = day.dayRating ? RATING_FACE_STICKERS[day.dayRating - 1] : undefined
  const wordItem = day.wordItemId ? itemsById.get(day.wordItemId) : undefined
  const swatch = getColorSwatch(day.colorKey)

  const hasAnyHeaderDetail = Boolean(
    sticker ||
      day.title?.trim() ||
      day.highlights?.trim() ||
      ratingFace ||
      wordItem ||
      swatch ||
      day.backfilled ||
      day.editedAt
  )

  if (!hasAnyHeaderDetail) return null

  return (
    <header className="space-y-4 pb-5 border-b border-[var(--color-line)]">
      <div className="flex items-start gap-3.5">
        {sticker && (
          <div className="w-16 h-16 rounded-[var(--radius-m)] bg-[var(--color-surface)] border-2 border-[var(--color-line)] flex items-center justify-center p-2 shrink-0 shadow-xs">
            <img src={sticker.url} alt={sticker.name} className="w-12 h-12 object-contain" />
          </div>
        )}

        <div className="min-w-0 flex-1 space-y-1.5">
          {day.title?.trim() ? (
            <h1 className="text-2xl font-bold tracking-tight text-[var(--color-ink)] leading-snug break-words">
              {day.title}
            </h1>
          ) : (
            <h1 className="text-xl font-semibold text-[var(--color-ink-soft)] leading-snug">
              Journal entry
            </h1>
          )}

          {/* Meta badges row: rating face, word, colour swatch, status tags */}
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            {ratingFace && day.dayRating && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]">
                <img
                  src={ratingFace.url}
                  alt={DAY_RATING_LABELS[day.dayRating]}
                  className="w-4 h-4 object-contain"
                />
                <span>{DAY_RATING_LABELS[day.dayRating]}</span>
              </span>
            )}

            {wordItem && (
              <span className="inline-flex items-center px-2.5 py-1 rounded-full bg-[var(--color-accent)]/12 border border-[var(--color-accent)]/30 text-xs font-semibold text-[var(--color-accent)]">
                {wordItem.name}
              </span>
            )}

            {swatch && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-xs font-medium text-[var(--color-ink)]">
                <span
                  className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                  style={{ backgroundColor: swatch.hex }}
                  aria-hidden="true"
                />
                <span>{swatch.label}</span>
              </span>
            )}

            {day.backfilled && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--color-warn)]/15 text-[var(--color-warn)] font-semibold border border-[var(--color-warn)]/40">
                Backfilled
              </span>
            )}

            {day.editedAt && (
              <span className="text-[11px] px-2 py-0.5 rounded-full bg-[var(--color-surface)] text-[var(--color-ink-soft)] font-medium border border-[var(--color-line)]">
                Edited
              </span>
            )}
          </div>
        </div>
      </div>

      {day.highlights?.trim() && (
        <div className="rounded-[var(--radius-m)] bg-[var(--color-surface)] border border-[var(--color-line)] p-4 space-y-2.5">
          <p className="text-[15px] leading-relaxed text-[var(--color-ink)] whitespace-pre-wrap break-words">
            {day.highlights}
          </p>
          {canPickForBook && day.chapterId && (
            <div className="flex justify-end pt-1">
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
                    ref: day.date,
                  })
                  if (res.limitReached) {
                    setLimitPromptOpen(true)
                    return
                  }
                  setHlInBook(res.added)
                }}
                className={`p-1.5 rounded-xl border transition-colors ${
                  hlInBook
                    ? 'bg-[var(--color-accent)]/15 border-[var(--color-accent)] text-[var(--color-accent)]'
                    : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                }`}
              >
                <BookMarked size={13} />
              </button>
            </div>
          )}
        </div>
      )}

      {day.chapterId && (
        <ReplaceBookPickModal
          isOpen={limitPromptOpen}
          chapterId={day.chapterId}
          pickType="highlight"
          incomingLabel={day.title || formatDateForUser(day.date)}
          onAddIncoming={async () => {
            const res = await toggleBookPick({
              chapterId: day.chapterId,
              type: 'highlight',
              ref: day.date,
            })
            setHlInBook(res.added)
          }}
          onClose={() => setLimitPromptOpen(false)}
        />
      )}
    </header>
  )
}
