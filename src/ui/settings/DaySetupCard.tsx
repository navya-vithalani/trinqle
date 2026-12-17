import React, { useState } from 'react'
import { Sparkles, ChevronRight, X } from 'lucide-react'
import {
  BUILTIN_STICKERS,
  loadCustomStickerItems,
  type StickerItem,
} from '../../core/stickers'
import { COLOR_SWATCHES } from '../../core/colors'
import { LibraryRepository } from '../../data/repositories'
import { WORDS_LIBRARY_ID, type Item } from '../../data/types'
import { type HeatmapMarkerMode } from '../../core/settings'
import { useSetting } from '../hooks/useSetting'
import { useBackLayer } from '../hooks/useBackLayer'

interface DaySetupCardProps {
  onSettingsChanged?: () => void
  showToast: (msg: string) => void
}

export const DaySetupCard: React.FC<DaySetupCardProps> = ({
  onSettingsChanged,
  showToast,
}) => {
  const [dayIdentifiers, setDayIdentifiers] = useSetting('dayIdentifiers')
  const [heatmapMarker, setHeatmapMarker] = useSetting('heatmapMarker')
  const [previewKind, setPreviewKind] = useState<'sticker' | 'word' | 'colour' | null>(null)
  useBackLayer(previewKind !== null, () => setPreviewKind(null), { scrollLock: true })
  const [stickerItems, setStickerItems] = useState<StickerItem[]>(BUILTIN_STICKERS)
  const [words, setWords] = useState<Item[]>([])

  const toggleIdentifier = async (key: 'sticker' | 'word' | 'colour', label: string) => {
    let isNowOn = false
    await setDayIdentifiers((prev) => {
      isNowOn = !prev[key]
      return { ...prev, [key]: isNowOn }
    })
    onSettingsChanged?.()
    showToast(`${label} ${isNowOn ? 'shown' : 'hidden'} in nightly header`)
  }

  const openPreviewPopup = async (kind: 'sticker' | 'word' | 'colour') => {
    if (kind === 'sticker') {
      const custom = await loadCustomStickerItems().catch(() => [])
      setStickerItems([...BUILTIN_STICKERS, ...custom])
    } else if (kind === 'word') {
      const libRepo = new LibraryRepository()
      const items = await libRepo.getItems(WORDS_LIBRARY_ID).catch(() => [])
      setWords(items)
    }
    setPreviewKind(kind)
  }

  return (
    <>
      <div className="sticker-card p-4 space-y-3.5">
        <div className="pb-1 border-b border-[var(--color-line)] flex items-center gap-2">
          <Sparkles size={16} className="text-[var(--color-accent)]" />
          <h2 className="text-sm font-bold text-[var(--color-ink)]">Day setup</h2>
        </div>
        <p className="text-[11px] text-[var(--color-ink-soft)]">
          Tap any item to preview options, or switch it on for your nightly journal header.
        </p>

        {/* Sticker, Word & Colour rows: row tap opens preview popup, switch toggles */}
        <div className="space-y-2">
          {([
            { key: 'sticker', label: 'Day Sticker', desc: 'Tap to see all available stickers' },
            { key: 'word', label: 'Word of the Day', desc: 'Tap to see words in your library' },
            { key: 'colour', label: 'Day Colour', desc: 'Tap to see all 12 day swatches' },
          ] as const).map((item) => {
            const active = dayIdentifiers[item.key]
            return (
              <div key={item.key} className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => openPreviewPopup(item.key)}
                  className="flex-1 min-w-0 text-left py-1 px-1.5 -mx-1.5 rounded-[var(--radius-s)] hover:bg-[var(--color-bg)] transition-colors flex items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="text-xs font-bold text-[var(--color-ink)] block break-words whitespace-normal">
                      {item.label}
                    </span>
                    <span className="text-[10px] text-[var(--color-ink-soft)] block break-words whitespace-normal">
                      {item.desc}
                    </span>
                  </div>
                  <ChevronRight size={14} className="text-[var(--color-ink-soft)] shrink-0" />
                </button>

                <button
                  type="button"
                  role="switch"
                  aria-checked={active}
                  aria-label={item.label}
                  onClick={() => toggleIdentifier(item.key, item.label)}
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    active ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                      active ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )
          })}
        </div>

        {/* Heatmap Tile Marker selector */}
        <div className="pt-2.5 border-t border-[var(--color-line)] space-y-2">
          <div>
            <span className="text-xs font-bold text-[var(--color-ink)] block">
              Heatmap tile marker
            </span>
            <span className="text-[10px] text-[var(--color-ink-soft)]">
              Small corner cue shown on filled chapter heatmap tiles.
            </span>
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {([
              { id: 'face', label: 'Rating face' },
              { id: 'sticker', label: 'Sticker' },
              { id: 'swatch', label: 'Day colour' },
            ] as const).map((opt) => {
              const selected = heatmapMarker === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={selected}
                  onClick={async () => {
                    await setHeatmapMarker(opt.id as HeatmapMarkerMode)
                    onSettingsChanged?.()
                    showToast(`Heatmap marker set to ${opt.label}`)
                  }}
                  className={`py-1.5 px-2 rounded-[var(--radius-s)] border text-[11px] font-bold transition-colors ${
                    selected
                      ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                      : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Preview Popup for Stickers / Words / Colours */}
      {previewKind && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col max-h-[78vh] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)]">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">
                {previewKind === 'sticker'
                  ? 'Available Day Stickers'
                  : previewKind === 'word'
                    ? 'Words Library'
                    : 'Day Colours (12)'}
              </h3>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label="Close preview"
                onClick={() => setPreviewKind(null)}
                className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-surface)]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 overflow-y-auto">
              {previewKind === 'sticker' && (
                <div className="grid grid-cols-4 gap-2.5">
                  {stickerItems.map((st) => (
                    <div
                      key={st.id}
                      title={st.name}
                      className="aspect-square flex items-center justify-center p-2 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)]/60"
                    >
                      <img src={st.url} alt={st.name} className="w-10 h-10 object-contain" />
                    </div>
                  ))}
                </div>
              )}

              {previewKind === 'word' && (
                words.length === 0 ? (
                  <p className="text-xs text-[var(--color-ink-soft)] text-center py-6 leading-relaxed">
                    No words saved yet. Any word you create while filling tonight's journal will appear here.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {words.map((w) => (
                      <span
                        key={w.id}
                        className="px-3 py-1 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
                      >
                        {w.name}
                      </span>
                    ))}
                  </div>
                )
              )}

              {previewKind === 'colour' && (
                <div className="grid grid-cols-3 gap-2.5">
                  {COLOR_SWATCHES.map((swatch) => (
                    <div
                      key={swatch.key}
                      className="flex items-center gap-2 p-2.5 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)]/60"
                    >
                      <span
                        className="w-5 h-5 rounded-full shrink-0 border border-black/15"
                        style={{ backgroundColor: swatch.hex }}
                        aria-hidden="true"
                      />
                      <span className="text-xs font-medium text-[var(--color-ink)] break-words whitespace-normal">
                        {swatch.label}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="p-3 border-t border-[var(--color-line)] bg-[var(--color-bg)]">
              <button
                type="button"
                onClick={() => setPreviewKind(null)}
                className="w-full py-2 rounded-[var(--radius-pill)] bg-[var(--color-ink)] text-[var(--color-on-ink,white)] text-xs font-bold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
