import React, { useState } from 'react'
import { Smile, Type, Palette, Plus, X, Check } from 'lucide-react'
import type { DayRating, Item } from '../../data/types'
import { COLOR_SWATCHES, getColorSwatch, type ColorKey } from '../../core/colors'
import { RATING_FACE_STICKERS, type StickerItem } from '../../core/stickers'
import { LIMITS } from '../../core/limits'

interface DayHeaderStepProps {
  isReadOnly: boolean
  title: string
  setTitle: (val: string) => void
  highlights: string
  setHighlights: (val: string) => void
  selectedSticker?: StickerItem
  onOpenStickerPicker: () => void
  dayRating?: DayRating
  setDayRating: (r: DayRating | undefined) => void
  showWordChip: boolean
  showColourChip: boolean
  wordItemId?: string
  setWordItemId: (id: string | undefined) => void
  wordItems: Item[]
  onCreateWord: (name: string) => Promise<Item | null>
  colorKey?: ColorKey
  setColorKey: (k: ColorKey | undefined) => void
}

export const DayHeaderStep: React.FC<DayHeaderStepProps> = ({
  isReadOnly,
  title,
  setTitle,
  highlights,
  setHighlights,
  selectedSticker,
  onOpenStickerPicker,
  dayRating,
  setDayRating,
  showWordChip,
  showColourChip,
  wordItemId,
  setWordItemId,
  wordItems,
  onCreateWord,
  colorKey,
  setColorKey,
}) => {
  const [wordOpen, setWordOpen] = useState(false)
  const [colourOpen, setColourOpen] = useState(false)
  const [wordSearch, setWordSearch] = useState('')

  const selectedWord = wordItems.find((w) => w.id === wordItemId)
  const selectedSwatch = colorKey ? getColorSwatch(colorKey) : undefined

  const filteredWords = wordItems.filter((w) =>
    w.name.toLowerCase().includes(wordSearch.trim().toLowerCase())
  )
  const exactWordMatch = wordItems.some(
    (w) => w.name.toLowerCase() === wordSearch.trim().toLowerCase()
  )

  return (
    <div className="space-y-4">
      {/* Row 1: Sticker tile (1/4 width) + Title input (3/4 width) */}
      <div className="grid grid-cols-4 gap-3 items-stretch">
        <button
          type="button"
          disabled={isReadOnly}
          aria-label="Pick sticker"
          onClick={onOpenStickerPicker}
          className="col-span-1 aspect-square flex items-center justify-center rounded-[var(--radius-m)] border-2 border-dashed border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] hover:border-[var(--color-accent)] active:scale-95 transition-all disabled:opacity-75 overflow-hidden"
        >
          {selectedSticker ? (
            <img
              src={selectedSticker.url}
              alt={selectedSticker.name}
              className="w-12 h-12 object-contain"
            />
          ) : (
            <Smile size={24} className="text-[var(--color-ink-soft)]" />
          )}
        </button>

        <div className="col-span-3 flex flex-col justify-between space-y-1">
          <div className="flex items-center justify-between">
            <label className="text-xs font-semibold text-[var(--color-ink)]">
              Day Headline
            </label>
            {title.length >= Math.floor(LIMITS.DAY_TITLE * 0.85) && (
              <span className="text-[10px] text-[var(--color-ink-soft)]">
                {title.length}/{LIMITS.DAY_TITLE}
              </span>
            )}
          </div>
          <input
            type="text"
            maxLength={LIMITS.DAY_TITLE}
            placeholder="e.g. Rainy cafe morning & deep focus"
            value={title}
            disabled={isReadOnly}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full flex-1 text-sm p-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] font-semibold text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)] disabled:opacity-75"
          />
        </div>
      </div>

      {/* Highlights journal entry box */}
      <div className="space-y-1">
        <div className="flex items-center justify-between">
          <label className="text-xs font-semibold text-[var(--color-ink)]">
            Highlights
          </label>
          {highlights.length >= Math.floor(LIMITS.DAY_HIGHLIGHTS * 0.85) && (
            <span className="text-[10px] text-[var(--color-ink-soft)]">
              {highlights.length}/{LIMITS.DAY_HIGHLIGHTS}
            </span>
          )}
        </div>
        <textarea
          rows={5}
          maxLength={LIMITS.DAY_HIGHLIGHTS}
          placeholder="Write freely about how today felt, favorite moments, or anything on your mind..."
          value={highlights}
          disabled={isReadOnly}
          onChange={(e) => setHighlights(e.target.value)}
          className="w-full text-xs p-3.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)] leading-relaxed disabled:opacity-75 shadow-inner"
        />
      </div>

      {/* 5-Face Day Rating (Awful .. Great, neutral in middle) */}
      <div className="p-3 bg-[var(--color-bg)] rounded-[var(--radius-m)] border-2 border-[var(--color-line)] space-y-2.5">
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[var(--color-ink)]">Day Rating</span>
          {dayRating !== undefined && !isReadOnly && (
            <button
              type="button"
              onClick={() => setDayRating(undefined)}
              className="text-[10px] text-[var(--color-ink-soft)] hover:underline"
            >
              Clear
            </button>
          )}
        </div>

        <div className="grid grid-cols-5 gap-1.5 items-center">
          {RATING_FACE_STICKERS.map((face) => {
            const isSelected = dayRating === face.rating
            const hasSelection = dayRating !== undefined
            return (
              <button
                key={face.id}
                type="button"
                disabled={isReadOnly}
                aria-label={`Rate day ${face.label}`}
                onClick={() => setDayRating(isSelected ? undefined : face.rating)}
                className={`flex flex-col items-center justify-center py-1.5 px-1 rounded-[var(--radius-m)] transition-all ${
                  isSelected
                    ? 'scale-110 opacity-100 bg-[var(--color-surface)] ring-2 ring-[var(--color-accent)] shadow-xs'
                    : hasSelection
                      ? 'opacity-45 hover:opacity-80 scale-95'
                      : 'opacity-90 hover:opacity-100 hover:bg-[var(--color-surface)]/50'
                }`}
              >
                <img
                  src={face.url}
                  alt={face.label}
                  className="w-9 h-9 object-contain"
                />
                <span
                  className={`text-[10px] mt-1 ${
                    isSelected
                      ? 'font-bold text-[var(--color-accent)]'
                      : 'font-medium text-[var(--color-ink-soft)]'
                  }`}
                >
                  {face.label}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Optional Word & Colour Identifiers */}
      {(showWordChip || showColourChip) && (
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            {showWordChip && (
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() => {
                  setWordOpen((prev) => !prev)
                  setColourOpen(false)
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border-2 text-xs font-semibold transition-all active:scale-95 ${
                  selectedWord
                    ? 'border-[var(--color-accent)] bg-[var(--color-surface)] text-[var(--color-accent)]'
                    : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                }`}
              >
                <Type size={13} />
                <span>{selectedWord ? selectedWord.name : 'Word of the day'}</span>
                {selectedWord && !isReadOnly && (
                  <span
                    role="button"
                    aria-label="Clear word"
                    onClick={(e) => {
                      e.stopPropagation()
                      setWordItemId(undefined)
                    }}
                    className="ml-0.5 opacity-70 hover:opacity-100"
                  >
                    <X size={12} />
                  </span>
                )}
              </button>
            )}

            {showColourChip && (
              <button
                type="button"
                disabled={isReadOnly}
                onClick={() => {
                  setColourOpen((prev) => !prev)
                  setWordOpen(false)
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border-2 text-xs font-semibold transition-all active:scale-95 ${
                  selectedSwatch
                    ? 'border-[var(--color-accent)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                    : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                }`}
              >
                {selectedSwatch ? (
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-black/15 shrink-0"
                    style={{ backgroundColor: selectedSwatch.hex }}
                  />
                ) : (
                  <Palette size={13} />
                )}
                <span>{selectedSwatch ? selectedSwatch.label : 'Day colour'}</span>
                {selectedSwatch && !isReadOnly && (
                  <span
                    role="button"
                    aria-label="Clear colour"
                    onClick={(e) => {
                      e.stopPropagation()
                      setColorKey(undefined)
                    }}
                    className="ml-0.5 opacity-70 hover:opacity-100"
                  >
                    <X size={12} />
                  </span>
                )}
              </button>
            )}
          </div>

          {/* Word Picker Panel */}
          {wordOpen && showWordChip && !isReadOnly && (
            <div className="p-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] space-y-2 shadow-md">
              <input
                type="text"
                maxLength={LIMITS.LIBRARY_ITEM_NAME}
                placeholder="Search or add a new word..."
                value={wordSearch}
                onChange={(e) => setWordSearch(e.target.value)}
                onKeyDown={async (e) => {
                  if (e.key === 'Enter' && wordSearch.trim()) {
                    e.preventDefault()
                    await onCreateWord(wordSearch.trim())
                    setWordSearch('')
                    setWordOpen(false)
                  }
                }}
                className="w-full text-xs px-3 py-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)]"
              />

              {wordSearch.trim() && !exactWordMatch && (
                <button
                  type="button"
                  onClick={async () => {
                    await onCreateWord(wordSearch.trim())
                    setWordSearch('')
                    setWordOpen(false)
                  }}
                  className="w-full flex items-center gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-s)] text-xs font-bold text-[var(--color-accent)] hover:bg-[var(--color-bg)]"
                >
                  <Plus size={13} />
                  <span>Add "{wordSearch.trim()}" to Words</span>
                </button>
              )}

              <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto">
                {filteredWords.map((w) => {
                  const active = w.id === wordItemId
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        setWordItemId(active ? undefined : w.id)
                        setWordOpen(false)
                      }}
                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs border transition-all ${
                        active
                          ? 'bg-[var(--color-accent)] text-white border-transparent font-bold'
                          : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink)]'
                      }`}
                    >
                      <span>{w.name}</span>
                      {active && <Check size={11} />}
                    </button>
                  )
                })}
                {filteredWords.length === 0 && !wordSearch.trim() && (
                  <span className="text-[11px] text-[var(--color-ink-soft)] italic">
                    Type a word above to create your first entry.
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Colour Swatches Picker Panel */}
          {colourOpen && showColourChip && !isReadOnly && (
            <div className="p-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] grid grid-cols-4 gap-2 shadow-md">
              {COLOR_SWATCHES.map((sw) => {
                const active = colorKey === sw.key
                return (
                  <button
                    key={sw.key}
                    type="button"
                    onClick={() => {
                      setColorKey(active ? undefined : sw.key)
                      setColourOpen(false)
                    }}
                    className={`flex items-center gap-1.5 p-1.5 rounded-[var(--radius-s)] border text-[11px] font-medium transition-all ${
                      active
                        ? 'border-[var(--color-accent)] bg-[var(--color-bg)] font-bold'
                        : 'border-[var(--color-line)] bg-[var(--color-surface)]'
                    }`}
                  >
                    <span
                      className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: sw.hex }}
                    />
                    <span className="truncate text-[var(--color-ink)]">{sw.label}</span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
