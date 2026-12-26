import React, { useEffect, useState } from 'react'
import {
  Bookmark,
  Check,
  ExternalLink,
  Layers,
  Link2,
  Plus,
  Sparkles,
  Star,
  Tag,
  Trash2,
  X,
} from 'lucide-react'
import {
  EntryRepository,
  LibraryRepository,
} from '../../data/repositories'
import type {
  AnswerValue,
  Entry,
  Item,
  Library,
  Qubit,
  ScaleDisplayType,
  Trinket,
} from '../../data/types'
import { getColorSwatch } from '../../core/colors'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { getEntryDisplayLabel } from '../../core/inheritance'
import { useBackLayer } from '../hooks/useBackLayer'
import { formatDateForUser } from '../../core/settings'
import {
  getAddToQubitOptions,
  getTagToEntryShortcuts,
  type AddToQubitOption,
  type TagToEntryShortcut,
} from '../../core/tagActions'
import type { TextToken } from '../../core/textTokens'
import { ScaleWidget } from '../widgets/ScaleWidget'
import type {
  OverlapLayerItem,
  RangeSelection,
  TextTagHighlight,
} from '../components/WordRangeSelector'

interface TagSelectionActionBarProps {
  selectedRange: RangeSelection
  onOpenTagPicker: (initialTab: 'tag' | 'rate') => void
  onMakeEntry?: () => void
  onLinkEntry?: () => void
  onClear: () => void
}

/**
 * Non-blocking inline action bar shown immediately below selected text while
 * allowing a second-word tap to extend the phrase cleanly.
 */
export const TagSelectionActionBar: React.FC<TagSelectionActionBarProps> = ({
  selectedRange,
  onOpenTagPicker,
  onMakeEntry,
  onLinkEntry,
  onClear,
}) => {
  return (
    <div
      className="rounded-[var(--radius-m)] border-2 border-[var(--color-accent)]/45 bg-[var(--color-surface)] p-2.5 space-y-2 shadow-sm"
      role="region"
      aria-label="Selection actions"
    >
      <div className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-semibold text-[var(--color-ink-soft)] break-words whitespace-normal min-w-0">
          Selected: <strong className="text-[var(--color-ink)]">&ldquo;{selectedRange.quote}&rdquo;</strong>
        </span>
        <button
          type="button"
          onClick={onClear}
          className="text-[11px] font-bold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] shrink-0"
        >
          Clear
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => onOpenTagPicker('tag')}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-bold"
        >
          <Tag size={12} />
          <span>Mark as tag</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenTagPicker('rate')}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
        >
          <Star size={12} />
          <span>Rate</span>
        </button>

        {onMakeEntry && (
          <button
            type="button"
            onClick={onMakeEntry}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
          >
            <Plus size={12} />
            <span>Make entry</span>
          </button>
        )}

        {onLinkEntry && (
          <button
            type="button"
            onClick={onLinkEntry}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
          >
            <Link2 size={12} />
            <span>Link entry</span>
          </button>
        )}
      </div>
    </div>
  )
}

interface TagPickerModalProps {
  isOpen: boolean
  selectedQuote: string
  entryDate?: string
  libraries: Library[]
  itemsByLibrary: Record<string, Item[]>
  tagRatingDisplay: ScaleDisplayType
  focusRatingFirst?: boolean
  onConfirm: (result: {
    item: Item
    library: Library
    rating?: number
    addAlias: boolean
  }) => Promise<void> | void
  onClose: () => void
}

/**
 * Modal for assigning a library item tag (existing or created on the spot) to selected text,
 * with optional rating and explicit opt-in "Add as alias" toggle when quote differs.
 */
export const TagPickerModal: React.FC<TagPickerModalProps> = ({
  isOpen,
  selectedQuote,
  entryDate,
  libraries,
  itemsByLibrary,
  tagRatingDisplay,
  focusRatingFirst = false,
  onConfirm,
  onClose,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })
  const [selectedLibId, setSelectedLibId] = useState('')
  const [search, setSearch] = useState('')
  const [pickedItemId, setPickedItemId] = useState<string>('')
  const [rating, setRating] = useState<number | undefined>(undefined)
  const [showRating, setShowRating] = useState(focusRatingFirst)
  const [addAlias, setAddAlias] = useState(false)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    setSelectedLibId((prev) =>
      libraries.some((l) => l.id === prev) ? prev : libraries[0]?.id ?? ''
    )
    setSearch('')
    setPickedItemId('')
    setRating(undefined)
    setShowRating(focusRatingFirst)
    setAddAlias(false)
    setSaving(false)
  }, [isOpen, libraries, focusRatingFirst])

  if (!isOpen) return null

  const activeLib = libraries.find((l) => l.id === selectedLibId) ?? libraries[0]
  const libItems = activeLib ? itemsByLibrary[activeLib.id] ?? [] : []
  const cleanQuote = selectedQuote.trim()
  const needle = search.trim().toLowerCase()

  const filteredItems = libItems.filter((it) => {
    if (!needle) return true
    return (
      it.name.toLowerCase().includes(needle) ||
      it.aliases.some((a) => a.toLowerCase().includes(needle))
    )
  })

  const pickedItem = libItems.find((i) => i.id === pickedItemId)
  const exactCreateName = search.trim() || cleanQuote
  const exactNameMatch = libItems.some(
    (it) => it.name.trim().toLowerCase() === exactCreateName.toLowerCase()
  )
  const showAliasCheckbox = Boolean(
    pickedItem &&
      cleanQuote &&
      pickedItem.name.trim().toLowerCase() !== cleanQuote.toLowerCase() &&
      !pickedItem.aliases.some((a) => a.toLowerCase() === cleanQuote.toLowerCase())
  )

  const handleSaveItem = async (item: Item, shouldAddAlias: boolean) => {
    if (!activeLib || saving) return
    setSaving(true)
    try {
      await onConfirm({
        item,
        library: activeLib,
        rating,
        addAlias: shouldAddAlias,
      })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const handleCreateAndTag = async () => {
    if (!activeLib || !exactCreateName || saving) return
    setSaving(true)
    try {
      const repo = new LibraryRepository()
      const extraAliases =
        cleanQuote &&
        cleanQuote.toLowerCase() !== exactCreateName.toLowerCase()
          ? [cleanQuote]
          : []
      const created = await repo.createItem(activeLib.id, exactCreateName, {
        aliases: addAlias ? extraAliases : [],
        source: 'entry',
        date: entryDate,
      })
      await onConfirm({
        item: created,
        library: activeLib,
        rating,
        addAlias: false,
      })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Tag selected text"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-sm rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl max-h-[85vh] flex flex-col">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--color-line)] pb-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Tag selection</h3>
            <p className="text-[11px] text-[var(--color-ink-soft)] break-words">
              &ldquo;{cleanQuote}&rdquo;
            </p>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            aria-label={getIconAriaLabel('modal_close')}
            onClick={onClose}
            className="p-1 rounded-full text-[var(--color-ink-soft)]"
          >
            <X size={15} />
          </button>
        </div>

        {libraries.length === 0 ? (
          <p className="text-xs text-[var(--color-ink-soft)] py-4 text-center">
            No active libraries yet. Create a library in Studio to tag words.
          </p>
        ) : (
          <>
            {/* Library Tabs */}
            <div className="flex flex-wrap gap-1.5">
              {libraries.map((lib) => {
                const swatch = getColorSwatch(lib.color)
                const active = lib.id === activeLib?.id
                return (
                  <button
                    key={lib.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      setSelectedLibId(lib.id)
                      setPickedItemId('')
                      setAddAlias(false)
                    }}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold transition-colors ${
                      active
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)]'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                    }`}
                  >
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ backgroundColor: swatch?.hex }}
                    />
                    <span>{lib.name}</span>
                  </button>
                )
              })}
            </div>

            <input
              type="text"
              value={search}
              placeholder={`Search or create in ${activeLib?.name ?? 'library'}...`}
              onChange={(e) => {
                setSearch(e.target.value)
                setPickedItemId('')
              }}
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-1.5 text-xs text-[var(--color-ink)]"
            />

            {/* Optional Rating toggle / control */}
            <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)]/60 p-2.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowRating((v) => !v)}
                  className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--color-ink)]"
                >
                  <Star size={12} className="text-[var(--color-accent)]" />
                  <span>{rating !== undefined ? 'Tag rating' : showRating ? 'Hide rating' : 'Add optional rating'}</span>
                </button>
                {rating !== undefined && (
                  <button
                    type="button"
                    onClick={() => setRating(undefined)}
                    className="text-[10px] font-bold text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
                  >
                    Clear rating
                  </button>
                )}
              </div>
              {(showRating || rating !== undefined) && (
                <>
                  <ScaleWidget
                    compact
                    label="Tag rating"
                    value={rating}
                    config={{ display: tagRatingDisplay }}
                    onChange={setRating}
                  />
                  {!pickedItem && !exactCreateName && (
                    <p className="text-[10px] text-[var(--color-ink-soft)]">
                      Select an existing item below or type a name to attach this rating.
                    </p>
                  )}
                  {!pickedItem && exactCreateName && !exactNameMatch && (
                    <p className="text-[10px] text-[var(--color-ink-soft)]">
                      Pick a library item below or tap &ldquo;Create item &amp; tag&rdquo; to save this rating.
                    </p>
                  )}
                </>
              )}
            </div>

            {/* Item Picker List */}
            <div className="flex-1 min-h-0 max-h-48 overflow-y-auto space-y-1">
              {exactCreateName && !exactNameMatch && (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleCreateAndTag()}
                  className="w-full text-left rounded-xl border border-[var(--color-accent)]/50 bg-[var(--color-accent)]/10 px-3 py-2 text-xs font-bold text-[var(--color-accent)] flex items-center gap-1.5"
                >
                  <Plus size={13} />
                  <span>Create item &ldquo;{exactCreateName}&rdquo; &amp; tag</span>
                </button>
              )}

              {filteredItems.map((it) => {
                const chosen = it.id === pickedItemId
                return (
                  <button
                    key={it.id}
                    type="button"
                    onClick={() => {
                      setPickedItemId(it.id)
                      setAddAlias(false)
                    }}
                    className={`w-full text-left rounded-xl border px-3 py-2 text-xs font-semibold flex items-center justify-between gap-2 transition-colors ${
                      chosen
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)] font-bold'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] hover:border-[var(--color-accent)]'
                    }`}
                  >
                    <span className="break-words min-w-0">
                      {it.name}
                      {it.aliases.length > 0 && (
                        <span className="block text-[10px] font-normal text-[var(--color-ink-soft)]">
                          Aliases: {it.aliases.join(', ')}
                        </span>
                      )}
                    </span>
                    {chosen && <Check size={14} className="text-[var(--color-accent)] shrink-0" />}
                  </button>
                )
              })}

              {filteredItems.length === 0 && !exactCreateName && (
                <p className="text-xs text-[var(--color-ink-soft)] italic text-center py-3">
                  No items yet. Type a name to create one.
                </p>
              )}
            </div>

            {showAliasCheckbox && pickedItem && (
              <label className="flex items-center gap-2 text-xs text-[var(--color-ink)] pt-1">
                <input
                  type="checkbox"
                  checked={addAlias}
                  onChange={(e) => setAddAlias(e.target.checked)}
                />
                <span className="break-words">
                  Add &ldquo;{cleanQuote}&rdquo; as alias of {pickedItem.name}
                </span>
              </label>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--color-line)]">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!pickedItem || saving}
                onClick={() => pickedItem && void handleSaveItem(pickedItem, addAlias)}
                className="px-4 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold disabled:opacity-45"
              >
                Save tag
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

interface LayerInspectorCardProps {
  layers: OverlapLayerItem[]
  activeIndex: number
  anchorToken?: TextToken
  tagRatingDisplay: ScaleDisplayType
  itemsById: Map<string, Item>
  librariesById: Map<string, Library>
  allTrinkets: Trinket[]
  qubits: Qubit[]
  answersByQubitId: Record<string, AnswerValue | undefined>
  inheritedValuesByQubitId?: Map<string, AnswerValue>
  relatedEntries?: Entry[]
  dateEntries?: Entry[]
  date: string
  isClosedChapter?: boolean
  isDraftOrUnfiled?: boolean
  onCycleLayer: () => void
  onSelectWordAsRange?: (tok: TextToken) => void
  onUpdateTagRating?: (tag: TextTagHighlight, nextRating: number | undefined) => void
  onRemoveTag?: (tag: TextTagHighlight) => void
  onAddAliasFromTag?: (tag: TextTagHighlight) => Promise<void> | void
  onAddToQubit?: (tag: TextTagHighlight, opt: AddToQubitOption) => Promise<void> | void
  onTagToEntryShortcut?: (tag: TextTagHighlight, shortcut: TagToEntryShortcut) => Promise<void> | void
  onClose: () => void
}

/**
 * Compact non-blocking inline popup for inspecting tapped Entry tints and Tag underlines,
 * with single-tap layer cycling when multiple spans overlap on the same word.
 */
export const LayerInspectorCard: React.FC<LayerInspectorCardProps> = ({
  layers,
  activeIndex,
  anchorToken,
  tagRatingDisplay,
  itemsById,
  librariesById,
  allTrinkets,
  qubits,
  answersByQubitId,
  inheritedValuesByQubitId,
  relatedEntries = [],
  dateEntries = [],
  date,
  isClosedChapter = false,
  isDraftOrUnfiled = false,
  onCycleLayer,
  onSelectWordAsRange,
  onUpdateTagRating,
  onRemoveTag,
  onAddAliasFromTag,
  onAddToQubit,
  onTagToEntryShortcut,
  onClose,
}) => {
  const [busy, setBusy] = useState(false)

  if (layers.length === 0) return null
  const safeIdx = activeIndex % layers.length
  const activeLayer = layers[safeIdx]

  return (
    <div
      className="rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-3 space-y-2.5 shadow-md"
      role="region"
      aria-label="Tag and entry inspector"
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {layers.length > 1 && (
            <button
              type="button"
              onClick={onCycleLayer}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--color-accent)]/40 bg-[var(--color-accent)]/12 text-[10px] font-bold text-[var(--color-accent)] shrink-0"
            >
              <Layers size={11} />
              <span>
                Layer {safeIdx + 1}/{layers.length} · Next
              </span>
            </button>
          )}
          <span className="text-[11px] font-bold text-[var(--color-ink-soft)] truncate">
            {activeLayer.kind === 'entry' ? 'Linked entry' : 'Tagged item'}
          </span>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {anchorToken && onSelectWordAsRange && (
            <button
              type="button"
              onClick={() => {
                onSelectWordAsRange(anchorToken)
                onClose()
              }}
              className="px-2 py-0.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-[10px] font-bold text-[var(--color-ink)]"
            >
              Select word
            </button>
          )}
          <button
            type="button"
            data-icon-id="modal_close"
            aria-label={getIconAriaLabel('modal_close')}
            onClick={onClose}
            className="p-1 rounded-full text-[var(--color-ink-soft)]"
          >
            <X size={13} />
          </button>
        </div>
      </div>

      {activeLayer.kind === 'entry' ? (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <span
              className="w-2.5 h-2.5 rounded-full shrink-0"
              style={{
                backgroundColor: activeLayer.bracket.colorHex ?? 'var(--color-accent)',
              }}
            />
            <div className="min-w-0">
              <p className="text-xs font-extrabold text-[var(--color-ink)] break-words">
                {activeLayer.bracket.label}
              </p>
              {activeLayer.bracket.subtitle && (
                <p className="text-[11px] text-[var(--color-ink-soft)] break-words">
                  {activeLayer.bracket.subtitle}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {activeLayer.bracket.onClick && (
              <button
                type="button"
                onClick={activeLayer.bracket.onClick}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-bold"
              >
                <ExternalLink size={12} />
                <span>Open entry</span>
              </button>
            )}
            {activeLayer.bracket.onUnlink && !isClosedChapter && (
              <button
                type="button"
                onClick={activeLayer.bracket.onUnlink}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-danger)]"
              >
                <Trash2 size={12} />
                <span>Unlink from text</span>
              </button>
            )}
          </div>
        </div>
      ) : (
        (() => {
          const tag = activeLayer.tag
          const item = itemsById.get(tag.itemId)
          const lib = librariesById.get(tag.libraryId)
          const canOfferAlias = Boolean(
            item &&
              tag.quote.trim() &&
              tag.quote.trim().toLowerCase() !== item.name.trim().toLowerCase() &&
              !item.aliases.some((a) => a.toLowerCase() === tag.quote.trim().toLowerCase())
          )
          const addToQubitOpts =
            item && onAddToQubit
              ? getAddToQubitOptions({
                  libraryId: tag.libraryId,
                  itemId: tag.itemId,
                  targetItemName: item.name,
                  qubits,
                  answersByQubitId,
                  inheritedValuesByQubitId,
                  itemsById,
                  date,
                  disabled: isClosedChapter || isDraftOrUnfiled,
                })
              : []
          const shortcuts =
            item && onTagToEntryShortcut && !isClosedChapter
              ? getTagToEntryShortcuts({
                  libraryId: tag.libraryId,
                  itemId: tag.itemId,
                  itemName: item.name,
                  date,
                  allTrinkets,
                  relatedEntries,
                  dateEntries,
                })
              : []

          return (
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-[10px] font-bold text-[var(--color-ink-soft)]"
                    >
                      <span
                        className="w-2 h-2 rounded-full shrink-0"
                        style={{ backgroundColor: tag.colorHex }}
                      />
                      <span>{lib?.name ?? tag.libraryName}</span>
                    </span>
                    <span className="text-xs font-extrabold text-[var(--color-ink)] break-words">
                      {item?.name ?? tag.itemName}
                    </span>
                    {tag.auto && (
                      <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--color-accent)]/12 text-[var(--color-accent)]">
                        Auto
                      </span>
                    )}
                  </div>
                  {item && tag.quote.trim().toLowerCase() !== item.name.trim().toLowerCase() && (
                    <p className="text-[10px] text-[var(--color-ink-soft)] mt-0.5">
                      Matched text: &ldquo;{tag.quote}&rdquo;
                    </p>
                  )}
                </div>

                {onRemoveTag && !isClosedChapter && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => onRemoveTag(tag)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-danger)] shrink-0"
                  >
                    <Trash2 size={11} />
                    <span>Remove tag</span>
                  </button>
                )}
              </div>

              {onUpdateTagRating && !isClosedChapter && (
                <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)]/60 p-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 text-[10px]">
                    <span className="font-bold text-[var(--color-ink-soft)]">Rate this tag</span>
                    {tag.rating !== undefined && (
                      <button
                        type="button"
                        onClick={() => onUpdateTagRating(tag, undefined)}
                        className="font-bold text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <ScaleWidget
                    compact
                    label="Tag rating"
                    value={tag.rating}
                    config={{ display: tagRatingDisplay }}
                    onChange={(v) => onUpdateTagRating(tag, v)}
                  />
                </div>
              )}

              <div className="flex flex-wrap gap-1.5">
                {canOfferAlias && onAddAliasFromTag && !isClosedChapter && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      setBusy(true)
                      try {
                        await onAddAliasFromTag(tag)
                      } finally {
                        setBusy(false)
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
                  >
                    <Sparkles size={11} />
                    <span>Add &ldquo;{tag.quote}&rdquo; as alias</span>
                  </button>
                )}

                {addToQubitOpts.map((opt) => (
                  <button
                    key={opt.qubit.id}
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if (!onAddToQubit) return
                      setBusy(true)
                      try {
                        await onAddToQubit(tag, opt)
                      } finally {
                        setBusy(false)
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-accent)]/40 bg-[var(--color-accent)]/12 text-[11px] font-bold text-[var(--color-accent)]"
                  >
                    <Check size={11} />
                    <span>{opt.buttonLabel}</span>
                  </button>
                ))}

                {shortcuts.map((sc) => (
                  <button
                    key={sc.trinket.id}
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      if (!onTagToEntryShortcut) return
                      setBusy(true)
                      try {
                        await onTagToEntryShortcut(tag, sc)
                      } finally {
                        setBusy(false)
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
                  >
                    <Bookmark size={11} />
                    <span>{sc.buttonLabel}</span>
                  </button>
                ))}
              </div>
            </div>
          )
        })()
      )}
    </div>
  )
}

interface LinkExistingEntryModalProps {
  isOpen: boolean
  defaultDate: string
  excludeEntryId?: string
  selectedQuote: string
  trinketsById: Map<string, Trinket>
  itemsById: Map<string, Item>
  onPickEntry: (entry: Entry) => Promise<void> | void
  onClose: () => void
}

/**
 * Modal for linking any existing entry to a selected text span (`Link entry`).
 */
export const LinkExistingEntryModal: React.FC<LinkExistingEntryModalProps> = ({
  isOpen,
  defaultDate,
  excludeEntryId,
  selectedQuote,
  trinketsById,
  itemsById,
  onPickEntry,
  onClose,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })
  const [pickDate, setPickDate] = useState(defaultDate)
  const [candidates, setCandidates] = useState<Entry[]>([])
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (isOpen) {
      setPickDate(defaultDate)
    }
  }, [isOpen, defaultDate])

  useEffect(() => {
    if (!isOpen || !pickDate) return
    let active = true
    setLoading(true)
    void new EntryRepository()
      .getEntriesForDate(pickDate)
      .then((rows) => {
        if (!active) return
        setCandidates(rows.filter((e) => !e.deletedAt && e.id !== excludeEntryId))
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [isOpen, pickDate, excludeEntryId])

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Link existing entry to text"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-sm rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl max-h-[82vh] flex flex-col">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--color-line)] pb-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Link entry to span</h3>
            <p className="text-[11px] text-[var(--color-ink-soft)] break-words">
              &ldquo;{selectedQuote}&rdquo;
            </p>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            aria-label={getIconAriaLabel('modal_close')}
            onClick={onClose}
            className="p-1 rounded-full text-[var(--color-ink-soft)]"
          >
            <X size={15} />
          </button>
        </div>

        <label className="text-xs font-semibold text-[var(--color-ink-soft)]">
          Date ({pickDate ? formatDateForUser(pickDate) : ''})
          <input
            type="date"
            value={pickDate}
            onChange={(e) => setPickDate(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
          />
        </label>

        <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5">
          {loading ? (
            <p className="text-xs text-[var(--color-ink-soft)] text-center py-4">Loading…</p>
          ) : candidates.length === 0 ? (
            <p className="text-xs text-[var(--color-ink-soft)] italic text-center py-4">
              No entries on this date.
            </p>
          ) : (
            candidates.map((ent) => {
              const tr = trinketsById.get(ent.trinketId)
              const label = getEntryDisplayLabel(ent, tr, itemsById)
              const suffix = tr && label !== tr.title ? ` — ${tr.title}` : ''
              return (
                <button
                  key={ent.id}
                  type="button"
                  onClick={async () => {
                    await onPickEntry(ent)
                    onClose()
                  }}
                  className="w-full text-left rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
                >
                  {label}{suffix}
                </button>
              )
            })
          )}
        </div>
      </div>
    </div>
  )
}
