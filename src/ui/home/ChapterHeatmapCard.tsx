import React, { useMemo } from 'react'
import { Calendar, Flame } from 'lucide-react'
import type { Chapter, Cycle, Day, Entry } from '../../data/types'
import { getColorSwatch } from '../../core/colors'
import { buildV3HeatmapTiles, type HeatmapIntensityStep } from '../../core/heatmap'
import { formatDateForUser, type DateFormatPreset, type HeatmapMarkerMode } from '../../core/settings'
import { RATING_FACE_STICKERS, type StickerItem } from '../../core/stickers'

interface ChapterHeatmapCardProps {
  chapter: Chapter
  todayLogicalDate: string
  days: Day[]
  entries: Entry[]
  cycles: Cycle[]
  dateFormat: DateFormatPreset
  heatmapMarker: HeatmapMarkerMode
  stickersById: Map<string, StickerItem>
  isPracticeMode?: boolean
  onSelectDate: (date: string) => void
}

const FACE_URL_BY_RATING = Object.fromEntries(
  RATING_FACE_STICKERS.map((f) => [f.rating, f.url])
) as Record<number, string>

function tileSurfaceStyle(step: HeatmapIntensityStep, customHex?: string): React.CSSProperties {
  if (customHex) {
    return { backgroundColor: customHex }
  }
  switch (step) {
    case 4:
      return { backgroundColor: 'color-mix(in srgb, var(--color-accent) 42%, var(--color-surface))' }
    case 3:
      return { backgroundColor: 'color-mix(in srgb, var(--color-accent) 28%, var(--color-surface))' }
    case 2:
      return { backgroundColor: 'color-mix(in srgb, var(--color-accent) 18%, var(--color-surface))' }
    case 1:
      return { backgroundColor: 'color-mix(in srgb, var(--color-accent) 9%, var(--color-surface))' }
    default:
      return { backgroundColor: 'var(--color-bg)' }
  }
}

export const ChapterHeatmapCard: React.FC<ChapterHeatmapCardProps> = ({
  chapter,
  todayLogicalDate,
  days,
  entries,
  cycles,
  dateFormat,
  heatmapMarker,
  stickersById,
  isPracticeMode = false,
  onSelectDate,
}) => {
  const tiles = useMemo(
    () =>
      buildV3HeatmapTiles({
        chapter,
        todayLogicalDate,
        days,
        entries,
        cycles,
        isPracticeMode,
      }),
    [chapter, todayLogicalDate, days, entries, cycles, isPracticeMode]
  )

  const totalEntriesInTiles = useMemo(
    () => tiles.reduce((sum, t) => sum + t.entryCount, 0),
    [tiles]
  )

  return (
    <section
      aria-label="Chapter Heatmap"
      className="rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="p-1.5 rounded-xl bg-[var(--color-accent)]/12 text-[var(--color-accent)] shrink-0">
            <Flame size={15} />
          </span>
          <div className="min-w-0">
            <h3 className="text-xs font-extrabold text-[var(--color-ink)]">
              {isPracticeMode ? 'Practice Today' : 'Chapter Heatmap'}
            </h3>
            <p className="text-[11px] text-[var(--color-ink-soft)] break-words whitespace-normal">
              {isPracticeMode
                ? `${totalEntriesInTiles} practice ${totalEntriesInTiles === 1 ? 'entry' : 'entries'} today`
                : `${tiles.length} ${tiles.length === 1 ? 'day' : 'days'} · ${totalEntriesInTiles} total ${totalEntriesInTiles === 1 ? 'entry' : 'entries'}`}
            </p>
          </div>
        </div>

        {/* Quantile Legend */}
        <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
          <span className="text-[10px] text-[var(--color-ink-soft)]">Less</span>
          {([0, 1, 2, 3, 4] as const).map((step) => (
            <span
              key={step}
              className="w-3 h-3 rounded-sm border border-[var(--color-line)]"
              style={tileSurfaceStyle(step)}
            />
          ))}
          <span className="text-[10px] text-[var(--color-ink-soft)]">More</span>
        </div>
      </div>

      <div className="grid grid-cols-7 gap-1.5">
        {tiles.map((tile) => {
          const dayRating = tile.day?.dayRating
          const sticker = tile.day?.stickerId ? stickersById.get(tile.day.stickerId) : undefined
          const daySwatch = tile.day?.colorKey ? getColorSwatch(tile.day.colorKey) : undefined
          const customHex = heatmapMarker === 'swatch' && daySwatch ? daySwatch.hex : undefined
          const style = tileSurfaceStyle(tile.intensityStep, customHex)

          return (
            <button
              key={tile.date}
              type="button"
              onClick={() => onSelectDate(tile.date)}
              aria-label={`${formatDateForUser(tile.date, { preset: dateFormat })}, Day ${tile.dayNumber}, ${tile.entryCount} ${tile.entryCount === 1 ? 'entry' : 'entries'}${tile.isUnsavedPast ? ', unsaved' : ''}`}
              style={style}
              className={`relative aspect-square rounded-xl border flex flex-col items-center justify-center p-1 transition-transform active:scale-95 ${
                tile.isToday
                  ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/35'
                  : 'border-[var(--color-line)]'
              }`}
            >
              <span className="text-[9px] font-bold leading-none text-[var(--color-ink-soft)]">
                {tile.dayNumber}
              </span>

              {heatmapMarker === 'face' && dayRating && FACE_URL_BY_RATING[dayRating] ? (
                <img
                  src={FACE_URL_BY_RATING[dayRating]}
                  alt=""
                  className="w-3.5 h-3.5 mt-0.5"
                />
              ) : heatmapMarker === 'sticker' && sticker ? (
                <img src={sticker.url} alt="" className="w-3.5 h-3.5 mt-0.5" />
              ) : (
                <span className="text-[10px] font-extrabold text-[var(--color-ink)] leading-none mt-0.5">
                  {tile.entryCount > 0 ? tile.entryCount : '·'}
                </span>
              )}

              {tile.isUnsavedPast && (
                <span
                  title="Day Review not saved yet"
                  className="absolute top-0.5 right-0.5 w-1.5 h-1.5 rounded-full bg-[var(--color-warn)]"
                />
              )}
              {tile.hasCycleFlow && (
                <span
                  title="Period logged"
                  className="absolute bottom-0.5 left-0.5 w-1.5 h-1.5 rounded-full bg-[var(--color-danger)]"
                />
              )}
            </button>
          )
        })}
      </div>

      {!isPracticeMode && tiles.some((t) => t.isUnsavedPast) && (
        <p className="text-[10px] text-[var(--color-ink-soft)] flex items-center gap-1.5">
          <Calendar size={11} className="text-[var(--color-warn)] shrink-0" />
          <span>Amber dot marks past chapter days awaiting Day Review save.</span>
        </p>
      )}
    </section>
  )
}
