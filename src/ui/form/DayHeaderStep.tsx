import React, { useEffect, useRef, useState } from 'react'
import { Smile, Type, Palette, Plus, X, Check } from 'lucide-react'
import type { DayRating, Item } from '../../data/types'
import { COLOR_SWATCHES, getColorSwatch, type ColorKey } from '../../core/colors'
import { RATING_FACE_STICKERS, type StickerItem } from '../../core/stickers'
import { LIMITS } from '../../core/limits'
import { triggerHapticIfEnabled } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'
import { DictationButton } from '../voice/DictationButton'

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
  showValidation?: boolean
  showStickerTile?: boolean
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
  showValidation = false,
  showStickerTile = true,
  showWordChip,
  showColourChip,
  wordItemId,
  setWordItemId,
  wordItems,
  onCreateWord,
  colorKey,
  setColorKey,
}) => {
  const titleMissing = showValidation && !title.trim()
  const ratingMissing = showValidation && dayRating === undefined
  const [wordModalOpen, setWordModalOpen] = useState(false)
  const [colourModalOpen, setColourModalOpen] = useState(false)
  const [wordSearch, setWordSearch] = useState('')
  const highlightsRef = useRef<HTMLTextAreaElement | null>(null)
  useBackLayer(wordModalOpen, () => setWordModalOpen(false), { scrollLock: true })
  useBackLayer(colourModalOpen, () => setColourModalOpen(false), { scrollLock: true })

  useEffect(() => {
    if (!wordModalOpen && !colourModalOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setWordModalOpen(false)
        setColourModalOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [wordModalOpen, colourModalOpen])

  const selectedWord = wordItems.find((w) => w.id === wordItemId)
  const selectedSwatch = colorKey ? getColorSwatch(colorKey) : undefined

  const filteredWords = wordItems.filter((w) =>
    w.name.toLowerCase().includes(wordSearch.trim().toLowerCase())
  )
  const exactWordMatch = wordItems.some(
    (w) => w.name.toLowerCase() === wordSearch.trim().toLowerCase()
  )

  const enabledIdentifiers = [
    ...(showStickerTile ? ['sticker' as const] : []),
    ...(showWordChip ? ['word' as const] : []),
    ...(showColourChip ? ['colour' as const] : []),
  ]
  const isSingleBesideTitle = enabledIdentifiers.length === 1
  const isRowAboveTitle = enabledIdentifiers.length >= 2

  const renderTile = (kind: 'sticker' | 'word' | 'colour', compactRow: boolean) => {
    const baseBoxClass = compactRow
      ? 'h-16 px-2.5 flex items-center justify-center gap-2 rounded-[var(--radius-m)] border-2 transition-all active:scale-95 disabled:opacity-75 overflow-hidden'
      : 'aspect-square w-full p-1.5 flex flex-col items-center justify-center gap-1 rounded-[var(--radius-m)] border-2 transition-all active:scale-95 disabled:opacity-75 overflow-hidden'

    if (kind === 'sticker') {
      return (
        <button
          key="sticker"
          type="button"
          disabled={isReadOnly}
          aria-label="Pick sticker"
          onClick={onOpenStickerPicker}
          className={`${baseBoxClass} border-dashed border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] hover:border-[var(--color-accent)]`}
        >
          {selectedSticker ? (
            <img
              src={selectedSticker.url}
              alt={selectedSticker.name}
              className={compactRow ? 'w-10 h-10 object-contain shrink-0' : 'w-12 h-12 object-contain'}
            />
          ) : (
            <>
              <Smile size={compactRow ? 20 : 24} className="text-[var(--color-ink-soft)] shrink-0" />
              {compactRow && (
                <span className="text-xs font-semibold text-[var(--color-ink-soft)] truncate">
                  Sticker
                </span>
              )}
            </>
          )}
        </button>
      )
    }

    if (kind === 'word') {
      return (
        <button
          key="word"
          type="button"
          disabled={isReadOnly}
          aria-label="Word of the day"
          onClick={() => {
            setWordSearch('')
            setWordModalOpen(true)
          }}
          className={`${baseBoxClass} ${
            selectedWord
              ? 'border-solid border-[var(--color-accent)] bg-[var(--color-surface)] text-[var(--color-accent)]'
              : 'border-dashed border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] hover:border-[var(--color-accent)]'
          }`}
        >
          <Type size={compactRow ? 16 : 20} className="shrink-0" />
          <span
            className={`${
              compactRow ? 'text-xs' : 'text-[10px]'
            } font-bold truncate max-w-full text-center`}
          >
            {selectedWord ? selectedWord.name : 'Word'}
          </span>
        </button>
      )
    }

    return (
      <button
        key="colour"
        type="button"
        disabled={isReadOnly}
        aria-label="Day colour"
        onClick={() => setColourModalOpen(true)}
        className={`${baseBoxClass} ${
          selectedSwatch
            ? 'border-solid border-[var(--color-accent)] bg-[var(--color-surface)] text-[var(--color-ink)]'
            : 'border-dashed border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] hover:border-[var(--color-accent)]'
        }`}
      >
        {selectedSwatch ? (
          <span
            className={`${
              compactRow ? 'w-5 h-5' : 'w-6 h-6'
            } rounded-full border border-black/15 shrink-0`}
            style={{ backgroundColor: selectedSwatch.hex }}
          />
        ) : (
          <Palette size={compactRow ? 17 : 20} className="shrink-0" />
        )}
        <span
          className={`${
            compactRow ? 'text-xs' : 'text-[10px]'
          } font-bold truncate max-w-full text-center`}
        >
          {selectedSwatch ? selectedSwatch.label : 'Colour'}
        </span>
      </button>
    )
  }

  const headlineBlock = (
    <div className="flex flex-col justify-between space-y-1">
      <div className="flex items-center justify-between">
        <label htmlFor="day-headline-input" className="text-xs font-semibold text-[var(--color-ink)]">
          Day Headline <span className="text-[var(--color-accent)]">*</span>
        </label>
        {title.length >= Math.floor(LIMITS.DAY_TITLE * 0.85) && (
          <span className="text-[10px] text-[var(--color-ink-soft)]">
            {title.length}/{LIMITS.DAY_TITLE}
          </span>
        )}
      </div>
      <input
        id="day-headline-input"
        type="text"
        maxLength={LIMITS.DAY_TITLE}
        placeholder="e.g. Rainy cafe morning & deep focus"
        value={title}
        disabled={isReadOnly}
        aria-required="true"
        aria-invalid={titleMissing}
        onChange={(e) => setTitle(e.target.value)}
        className={`w-full p-2.5 rounded-[var(--radius-m)] border-2 bg-[var(--color-bg)] font-semibold text-xs text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)] disabled:opacity-75 ${
          titleMissing ? 'border-[var(--color-danger)]' : 'border-[var(--color-line)]'
        }`}
      />
      {titleMissing && (
        <p className="text-[10px] font-semibold text-[var(--color-danger)]">
          A short day headline is required to save.
        </p>
      )}
    </div>
  )

  return (
    <div className="space-y-4">
      {/* Row 1: Sticker / Word / Colour equal hierarchy */}
      {isRowAboveTitle && (
        <div className="space-y-3">
          <div
            className={`grid gap-2.5 ${
              enabledIdentifiers.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
            }`}
          >
            {enabledIdentifiers.map((kind) => renderTile(kind, true))}
          </div>
          {headlineBlock}
        </div>
      )}

      {isSingleBesideTitle && (
        <div className="grid grid-cols-4 gap-3 items-stretch">
          <div className="col-span-1">{renderTile(enabledIdentifiers[0], false)}</div>
          <div className="col-span-3 flex flex-col justify-between">{headlineBlock}</div>
        </div>
      )}

      {enabledIdentifiers.length === 0 && headlineBlock}

      {/* Row 2: 5-row Highlights textarea */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="day-highlights-textarea" className="text-xs font-semibold text-[var(--color-ink)]">
            Highlights
          </label>
          <div className="flex items-center gap-2 shrink-0">
            {highlights.length >= Math.floor(LIMITS.DAY_HIGHLIGHTS * 0.85) && (
              <span className="text-[10px] text-[var(--color-ink-soft)]">
                {highlights.length}/{LIMITS.DAY_HIGHLIGHTS}
              </span>
            )}
            {!isReadOnly && (
              <DictationButton
                targetRef={highlightsRef}
                value={highlights}
                multiline={true}
                maxLength={LIMITS.DAY_HIGHLIGHTS}
                onInsertText={setHighlights}
              />
            )}
          </div>
        </div>
        <textarea
          id="day-highlights-textarea"
          ref={highlightsRef}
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
      <div
        className={`p-3 bg-[var(--color-bg)] rounded-[var(--radius-m)] border-2 space-y-2.5 ${
          ratingMissing ? 'border-[var(--color-danger)]' : 'border-[var(--color-line)]'
        }`}
      >
        <div className="flex items-center justify-between">
          <span className="text-xs font-semibold text-[var(--color-ink)]">
            Day Rating <span className="text-[var(--color-accent)]">*</span>
          </span>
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
        {ratingMissing && (
          <p className="text-[10px] font-semibold text-[var(--color-danger)]">
            Choose one of the five faces to rate your day.
          </p>
        )}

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
                onClick={() => {
                  triggerHapticIfEnabled(14, 'tick')
                  setDayRating(isSelected ? undefined : face.rating)
                }}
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

      {/* Word of the Day Picker Modal */}
      {wordModalOpen && showWordChip && !isReadOnly && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Word of the day picker"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col max-h-[75vh] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)]">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">Word of the day</h3>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label="Close word picker"
                onClick={() => setWordModalOpen(false)}
                className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-surface)]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 space-y-3 overflow-y-auto">
              <input
                type="text"
                autoFocus
                maxLength={LIMITS.LIBRARY_ITEM_NAME}
                placeholder="Search or add a new word..."
                value={wordSearch}
                onChange={(e) => setWordSearch(e.target.value)}
                onKeyDown={async (e) => {
                  if (e.key === 'Enter' && wordSearch.trim()) {
                    e.preventDefault()
                    await onCreateWord(wordSearch.trim())
                    setWordSearch('')
                    setWordModalOpen(false)
                  }
                }}
                className="w-full text-xs px-3 py-2 rounded-full border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)]"
              />

              {wordSearch.trim() && !exactWordMatch && (
                <button
                  type="button"
                  onClick={async () => {
                    await onCreateWord(wordSearch.trim())
                    setWordSearch('')
                    setWordModalOpen(false)
                  }}
                  className="w-full flex items-center gap-1.5 px-3 py-2 rounded-[var(--radius-m)] bg-[var(--color-accent)]/10 border border-[var(--color-accent)]/35 text-xs font-bold text-[var(--color-accent)]"
                >
                  <Plus size={14} />
                  <span>Add "{wordSearch.trim()}" to Words</span>
                </button>
              )}

              <div className="flex flex-wrap gap-2">
                {filteredWords.map((w) => {
                  const active = w.id === wordItemId
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        setWordItemId(active ? undefined : w.id)
                        setWordModalOpen(false)
                      }}
                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs border-2 transition-all ${
                        active
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-transparent font-bold'
                          : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink)]'
                      }`}
                    >
                      <span>{w.name}</span>
                      {active && <Check size={12} />}
                    </button>
                  )
                })}
                {filteredWords.length === 0 && !wordSearch.trim() && (
                  <p className="text-xs text-[var(--color-ink-soft)] italic py-2">
                    Type a word above to create your first entry.
                  </p>
                )}
              </div>
            </div>

            {selectedWord && (
              <div className="p-3 border-t border-[var(--color-line)] bg-[var(--color-bg)] flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setWordItemId(undefined)
                    setWordModalOpen(false)
                  }}
                  className="px-4 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
                >
                  Clear selection
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Day Colour Swatches Picker Modal */}
      {colourModalOpen && showColourChip && !isReadOnly && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Day colour picker"
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
        >
          <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col max-h-[75vh] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)]">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">Day colour</h3>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label="Close colour picker"
                onClick={() => setColourModalOpen(false)}
                className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-surface)]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 grid grid-cols-3 gap-2.5 overflow-y-auto">
              {COLOR_SWATCHES.map((sw) => {
                const active = colorKey === sw.key
                return (
                  <button
                    key={sw.key}
                    type="button"
                    onClick={() => {
                      setColorKey(active ? undefined : sw.key)
                      setColourModalOpen(false)
                    }}
                    className={`flex items-center gap-2 p-2.5 rounded-[var(--radius-m)] border-2 text-xs font-medium transition-all ${
                      active
                        ? 'border-[var(--color-accent)] bg-[var(--color-bg)] font-bold'
                        : 'border-[var(--color-line)] bg-[var(--color-surface)]'
                    }`}
                  >
                    <span
                      className="w-5 h-5 rounded-full border border-black/15 shrink-0"
                      style={{ backgroundColor: sw.hex }}
                    />
                    <span className="truncate text-[var(--color-ink)]">{sw.label}</span>
                  </button>
                )
              })}
            </div>

            {selectedSwatch && (
              <div className="p-3 border-t border-[var(--color-line)] bg-[var(--color-bg)] flex justify-end">
                <button
                  type="button"
                  onClick={() => {
                    setColorKey(undefined)
                    setColourModalOpen(false)
                  }}
                  className="px-4 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
                >
                  Clear selection
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
