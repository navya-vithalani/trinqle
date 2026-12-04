import React, { useMemo, useState } from 'react'
import type { Answer, Chapter, Cycle, Day, Part, Question } from '../../data/types'
import { buildHeatmapTiles, type HeatmapTileData } from '../../core/heatmap'
import { getStickerById, type StickerItem } from '../../core/stickers'
import { getColorSwatch } from '../../core/colors'
import { formatDateForUser } from '../../core/settings'
import type { DayIdentifierToggles, HeatmapMarkerMode } from '../../core/settings'
import { DayPreviewStrip } from '../home/DayPreviewStrip'

interface HeatmapCalendarProps {
  chapter: Chapter
  days: Day[]
  allUserDays: Day[]
  answers: Answer[]
  questions: Question[]
  parts: Part[]
  cycles: Cycle[]
  todayLogicalDate: string
  weekStart?: 'Monday' | 'Sunday'
  windowStart?: string
  windowEnd?: string
  heatmapMarker?: HeatmapMarkerMode
  addedLaterEnabled?: boolean
  dayIdentifiers: DayIdentifierToggles
  customStickers: StickerItem[]
  wordNameMap: Map<string, string>
  onOpenReadingView: (date: string, isClosed: boolean) => void
  onFillDate: (date: string, partId?: string) => void
}

const STEP_OPACITY: Record<0 | 1 | 2 | 3 | 4 | 5, number> = {
  0: 0,
  1: 0.22,
  2: 0.4,
  3: 0.58,
  4: 0.78,
  5: 1,
}

export const HeatmapCalendar: React.FC<HeatmapCalendarProps> = ({
  chapter,
  days,
  allUserDays,
  answers,
  questions,
  parts,
  cycles,
  todayLogicalDate,
  weekStart = 'Monday',
  windowStart,
  windowEnd,
  heatmapMarker = 'face',
  addedLaterEnabled = false,
  dayIdentifiers,
  customStickers,
  wordNameMap,
  onOpenReadingView,
  onFillDate,
}) => {
  const tiles = useMemo(
    () =>
      buildHeatmapTiles({
        chapter,
        todayLogicalDate,
        days,
        allUserDays,
        answers,
        questions,
        parts,
        cycles,
        windowStart,
        windowEnd,
      }),
    [chapter, todayLogicalDate, days, allUserDays, answers, questions, parts, cycles, windowStart, windowEnd]
  )

  const [selectedDate, setSelectedDate] = useState<string | null>(null)
  const selectedTile: HeatmapTileData | undefined = useMemo(
    () => tiles.find((t) => t.date === selectedDate),
    [tiles, selectedDate]
  )

  const [sy, sm, sd] = chapter.startDate.split('-').map(Number)
  const startWeekday = new Date(sy, sm - 1, sd).getDay()
  const leadingBlanks = weekStart === 'Monday' ? (startWeekday + 6) % 7 : startWeekday
  const weekdayHeaders =
    weekStart === 'Monday'
      ? ['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su']
      : ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

  const isBrandNewEmpty = tiles.length <= 1 && tiles.every((t) => !t.isFilled)

  return (
    <div className="space-y-3">
      {/* 5-Step Intensity Legend (+ Added-later hue/hatch when active) */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--color-ink-soft)] px-0.5">
        <div className="flex items-center gap-1.5">
          <span>Less</span>
          {([0, 1, 2, 3, 4, 5] as const).map((step) => (
            <span
              key={step}
              style={
                step === 0
                  ? { backgroundColor: 'var(--color-bg)' }
                  : { backgroundColor: 'var(--color-accent)', opacity: STEP_OPACITY[step] }
              }
              className="w-3 h-3 rounded-xs border border-[var(--color-line)] inline-block"
              title={step === 0 ? 'Unfilled' : `Step ${step}`}
            />
          ))}
          <span>More</span>
        </div>

        {addedLaterEnabled && (
          <div className="flex items-center gap-1">
            <span
              className="w-3 h-3 rounded-xs border border-[var(--color-warn)] inline-block"
              style={{
                backgroundColor: 'color-mix(in srgb, var(--color-warn) 45%, transparent)',
                backgroundImage:
                  'repeating-linear-gradient(45deg, transparent, transparent 2px, rgba(0,0,0,0.22) 2px, rgba(0,0,0,0.22) 3px)',
              }}
            />
            <span>Added later</span>
          </div>
        )}
      </div>

      {/* Weekday Headers */}
      <div className="grid grid-cols-7 gap-1.5 text-center text-[10px] font-bold text-[var(--color-ink-soft)]">
        {weekdayHeaders.map((wd) => (
          <div key={wd} className="py-0.5">
            {wd}
          </div>
        ))}
      </div>

      {/* Chapter Day 1 to Today Grid */}
      <div className="grid grid-cols-7 gap-1.5">
        {Array.from({ length: leadingBlanks }).map((_, i) => (
          <div key={`blank-${i}`} className="aspect-square" />
        ))}
        {tiles.map((tile) => {
          const isSelected = selectedDate === tile.date
          const useLaterStyle = addedLaterEnabled && tile.isFilled && tile.addedLater

          const tileStyle: React.CSSProperties = !tile.isFilled
            ? { backgroundColor: 'var(--color-bg)' }
            : useLaterStyle
              ? {
                  backgroundColor: `rgba(217, 119, 6, ${STEP_OPACITY[tile.intensityStep]})`,
                  backgroundImage:
                    'repeating-linear-gradient(45deg, transparent, transparent 3px, rgba(255,255,255,0.22) 3px, rgba(255,255,255,0.22) 5px)',
                }
              : {
                  backgroundColor: 'var(--color-accent)',
                  opacity: STEP_OPACITY[tile.intensityStep],
                }

          const sticker =
            heatmapMarker === 'sticker' && tile.day?.stickerId
              ? getStickerById(tile.day.stickerId, customStickers)
              : undefined
          const swatch =
            heatmapMarker === 'swatch' && tile.day?.colorKey
              ? getColorSwatch(tile.day.colorKey)
              : undefined
          const rating = heatmapMarker === 'face' ? tile.day?.dayRating : undefined
          const lightText = tile.isFilled && tile.intensityStep >= 3 && !useLaterStyle

          return (
            <button
              key={tile.date}
              type="button"
              data-date={tile.date}
              aria-label={`Day ${tile.dayNumber}, ${formatDateForUser(tile.date)}${tile.isFilled ? ', logged' : ''}`}
              aria-pressed={isSelected}
              onClick={() => setSelectedDate((curr) => (curr === tile.date ? null : tile.date))}
              style={tileStyle}
              className={`aspect-square rounded-[var(--radius-s)] flex flex-col items-center justify-center relative text-xs p-0.5 border transition-all active:scale-95 ${
                tile.isFilled
                  ? 'border-[var(--color-accent)]/40 font-bold'
                  : 'border-[var(--color-line)] font-semibold'
              } ${
                isSelected
                  ? 'ring-2 ring-[var(--color-accent)] ring-offset-1'
                  : tile.isToday
                    ? 'ring-2 ring-[var(--color-ink)] ring-offset-1'
                    : ''
              }`}
            >
              <span
                className={`text-[10px] leading-none ${
                  lightText ? 'text-[var(--color-on-accent,white)]' : 'text-[var(--color-ink)]'
                }`}
              >
                {tile.dayNumber}
              </span>

              {/* Marker slot (face | sticker | swatch; word never on tile) */}
              {tile.isFilled && (
                <div className="mt-0.5 flex items-center justify-center h-3">
                  {sticker ? (
                    <img src={sticker.url} alt="" className="w-3 h-3 object-contain" />
                  ) : swatch ? (
                    <span
                      className="w-2.5 h-2.5 rounded-full border border-[var(--color-surface)]"
                      style={{ backgroundColor: swatch.hex }}
                    />
                  ) : rating !== undefined ? (
                    <span
                      className={`text-[8px] font-extrabold leading-none ${
                        lightText ? 'text-[var(--color-on-accent,white)]' : 'text-[var(--color-ink)]'
                      }`}
                    >
                      {rating}/5
                    </span>
                  ) : null}
                </div>
              )}
            </button>
          )
        })}
      </div>

      {isBrandNewEmpty && (
        <p className="text-[11px] text-center text-[var(--color-ink-soft)] pt-1">
          Day 1 of your chapter — your heatmap tiles fill in as you log each night.
        </p>
      )}

      {selectedTile &&
        (selectedTile.date > todayLogicalDate ? (
          <div
            role="status"
            className="mt-2.5 p-3 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] space-y-0.5"
          >
            <p className="text-[11px] font-bold text-[var(--color-accent)]">
              {formatDateForUser(selectedTile.date)}
            </p>
            <p className="text-xs text-[var(--color-ink-soft)]">This day opens on the day.</p>
          </div>
        ) : (
          <DayPreviewStrip
            date={selectedTile.date}
            day={selectedTile.day}
            dayIdentifiers={dayIdentifiers}
            customStickers={customStickers}
            wordNameMap={wordNameMap}
            isClosedChapter={chapter.status === 'closed'}
            canBackfill={selectedTile.canBackfill}
            showUnansweredParts={chapter.status === 'open'}
            unansweredParts={selectedTile.unansweredParts}
            onOpenReadingView={onOpenReadingView}
            onFillDate={onFillDate}
          />
        ))}
    </div>
  )
}
