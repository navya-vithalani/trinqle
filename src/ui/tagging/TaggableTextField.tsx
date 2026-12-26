import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Edit2, Tag } from 'lucide-react'
import { LibraryRepository } from '../../data/repositories'
import type {
  AnswerValue,
  DraftSpanItem,
  Entry,
  Item,
  Library,
  Qubit,
  Trinket,
} from '../../data/types'
import { generateUUIDv7 } from '../../core/ids'
import { LIMITS } from '../../core/limits'
import type { AddToQubitOption, TagToEntryShortcut } from '../../core/tagActions'
import type { TextToken } from '../../core/textTokens'
import { useSetting } from '../hooks/useSetting'
import { DictationButton } from '../voice/DictationButton'
import {
  WordRangeSelector,
  type OverlapLayerItem,
  type RangeBracket,
  type RangeSelection,
  type TextTagHighlight,
} from '../components/WordRangeSelector'
import {
  LayerInspectorCard,
  LinkExistingEntryModal,
  TagPickerModal,
  TagSelectionActionBar,
} from './TagActionPopups'
import { applyAutoTagAndReanchor, buildTagHighlights } from './tagHighlightHelper'

interface TaggableTextFieldProps {
  text: string
  onChangeText: (next: string) => void
  multiline?: boolean
  maxLength?: number
  placeholder?: string
  disabled?: boolean
  allowTagging?: boolean
  ariaLabel?: string
  inputClassName?: string
  spans: DraftSpanItem[]
  onChangeSpans?: (next: DraftSpanItem[]) => void
  brackets?: RangeBracket[]
  libraries?: Library[]
  items?: Item[]
  allTrinkets?: Trinket[]
  qubits?: Qubit[]
  answersByQubitId?: Record<string, AnswerValue | undefined>
  inheritedValuesByQubitId?: Map<string, AnswerValue>
  relatedEntries?: Entry[]
  dateEntries?: Entry[]
  date: string
  excludeEntryId?: string
  isDraftOrUnfiled?: boolean
  isClosedChapter?: boolean
  onItemMutated?: (item: Item) => void
  onMakeEntry?: (range: RangeSelection) => void
  onLinkExistingEntry?: (range: RangeSelection, entry: Entry) => Promise<void> | void
  onAddToQubit?: (tag: TextTagHighlight, opt: AddToQubitOption) => Promise<void> | void
  onTagToEntryShortcut?: (tag: TextTagHighlight, shortcut: TagToEntryShortcut) => Promise<void> | void
  onReanchorText?: (previousText: string, nextText: string) => void
  onUndoTextRestore?: (restoredText: string) => void
}

/**
 * Reusable dual-mode (Edit / Tag) text field with inline range action bar,
 * layer cycling inspector, auto-tagging on save/toggle, and quote re-anchoring.
 */
export const TaggableTextField: React.FC<TaggableTextFieldProps> = ({
  text,
  onChangeText,
  multiline = false,
  maxLength = multiline ? LIMITS.LONG_TEXT : LIMITS.SHORT_TEXT,
  placeholder = 'Write a note...',
  disabled = false,
  allowTagging = true,
  ariaLabel,
  inputClassName,
  spans,
  onChangeSpans,
  brackets = [],
  libraries = [],
  items = [],
  allTrinkets = [],
  qubits = [],
  answersByQubitId = {},
  inheritedValuesByQubitId,
  relatedEntries = [],
  dateEntries = [],
  date,
  excludeEntryId,
  isDraftOrUnfiled = false,
  isClosedChapter = false,
  onItemMutated,
  onMakeEntry,
  onLinkExistingEntry,
  onAddToQubit,
  onTagToEntryShortcut,
  onReanchorText,
  onUndoTextRestore,
}) => {
  const [tagRatingDisplay] = useSetting('tagRatingDisplay')
  const [mode, setMode] = useState<'edit' | 'tag'>(() =>
    allowTagging && (disabled || text.trim().length > 0) ? 'tag' : 'edit'
  )
  const [selectedRange, setSelectedRange] = useState<RangeSelection | null>(null)
  const [pickerState, setPickerState] = useState<{ open: boolean; focusRating: boolean }>({
    open: false,
    focusRating: false,
  })
  const [linkModalOpen, setLinkModalOpen] = useState(false)
  const [inspected, setInspected] = useState<{
    layers: OverlapLayerItem[]
    activeIndex: number
    anchorToken: TextToken
  } | null>(null)
  const [undoState, setUndoState] = useState<{
    message: string
    restoreSpans: DraftSpanItem[]
    restoreText?: string
  } | null>(null)

  const inputRef = useRef<HTMLInputElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const editSnapshotTextRef = useRef<string>(text)

  useEffect(() => {
    if (disabled && allowTagging) {
      setMode('tag')
    }
  }, [disabled, allowTagging])

  const librariesById = useMemo(() => new Map(libraries.map((l) => [l.id, l])), [libraries])
  const itemsById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const trinketsById = useMemo(() => new Map(allTrinkets.map((t) => [t.id, t])), [allTrinkets])
  const tagHighlights = useMemo(
    () => buildTagHighlights(spans, librariesById, itemsById),
    [spans, librariesById, itemsById]
  )

  const activeLibraries = useMemo(
    () => libraries.filter((l) => !l.deletedAt && !l.retired),
    [libraries]
  )
  const itemsByLibrary = useMemo(() => {
    const rec: Record<string, Item[]> = {}
    for (const it of items) {
      if (it.deletedAt || it.retired) continue
      rec[it.libraryId] = [...(rec[it.libraryId] ?? []), it]
    }
    return rec
  }, [items])

  const commitEditToTagMode = () => {
    const prevText = editSnapshotTextRef.current
    if (onChangeSpans && (prevText !== text || text.trim().length > 0)) {
      const { nextSpans, droppedSpans } = applyAutoTagAndReanchor({
        previousText: prevText,
        nextText: text,
        currentSpans: spans,
        libraries,
        items,
      })
      if (droppedSpans.length > 0) {
        setUndoState({
          message: `Removed ${droppedSpans.length} tag${droppedSpans.length === 1 ? '' : 's'} touched by edit`,
          restoreSpans: spans,
          restoreText: prevText,
        })
      }
      onChangeSpans(nextSpans)
    }
    if (prevText !== text) {
      onReanchorText?.(prevText, text)
    }
    editSnapshotTextRef.current = text
    setSelectedRange(null)
    setInspected(null)
    setMode('tag')
  }

  const switchToEditMode = () => {
    if (disabled) return
    editSnapshotTextRef.current = text
    setSelectedRange(null)
    setInspected(null)
    setMode('edit')
  }

  const showCounter = text.length >= Math.floor(maxLength * 0.85)

  return (
    <div className="space-y-2 min-w-0">
      {/* Compact Header Strip: Counter + Dictation + Edit/Tag toggle */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {showCounter && (
            <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
              {text.length}/{maxLength}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!disabled && mode === 'edit' && (
            <DictationButton
              targetRef={multiline ? textareaRef : inputRef}
              value={text}
              multiline={multiline}
              maxLength={maxLength}
              onInsertText={onChangeText}
            />
          )}

          {allowTagging && !disabled && (
            <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5">
              <button
                type="button"
                aria-pressed={mode === 'edit'}
                onClick={switchToEditMode}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold transition-colors ${
                  mode === 'edit'
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                    : 'text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                }`}
              >
                <Edit2 size={10} />
                <span>Edit</span>
              </button>
              <button
                type="button"
                aria-pressed={mode === 'tag'}
                onClick={commitEditToTagMode}
                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[10px] font-bold transition-colors ${
                  mode === 'tag'
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                    : 'text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                }`}
              >
                <Tag size={10} />
                <span>Tag</span>
              </button>
            </div>
          )}
        </div>
      </div>

      {undoState && (
        <div
          role="status"
          className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-[11px] text-[var(--color-ink)]"
        >
          <span>{undoState.message}</span>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                if (undoState.restoreText !== undefined) {
                  onChangeText(undoState.restoreText)
                  editSnapshotTextRef.current = undoState.restoreText
                  onUndoTextRestore?.(undoState.restoreText)
                }
                onChangeSpans?.(undoState.restoreSpans)
                setUndoState(null)
              }}
              className="font-bold text-[var(--color-accent)]"
            >
              Undo
            </button>
            <button
              type="button"
              onClick={() => setUndoState(null)}
              className="text-[var(--color-ink-soft)]"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {mode === 'edit' || !allowTagging ? (
        multiline ? (
          <textarea
            ref={textareaRef}
            aria-label={ariaLabel}
            rows={4}
            value={text}
            maxLength={maxLength}
            disabled={disabled}
            placeholder={placeholder}
            onChange={(e) => onChangeText(e.target.value)}
            className={
              inputClassName ??
              'w-full text-xs text-[var(--color-ink)] bg-[var(--color-surface)] rounded-[var(--radius-s)] p-2.5 border border-[var(--color-line)] resize-none focus:outline-none focus:border-[var(--color-accent)] leading-relaxed'
            }
          />
        ) : (
          <input
            ref={inputRef}
            aria-label={ariaLabel}
            type="text"
            value={text}
            maxLength={maxLength}
            disabled={disabled}
            placeholder={placeholder}
            onChange={(e) => onChangeText(e.target.value)}
            className={
              inputClassName ??
              'w-full h-9 text-xs text-[var(--color-ink)] bg-[var(--color-surface)] rounded-[var(--radius-s)] px-2.5 border border-[var(--color-line)] focus:outline-none focus:border-[var(--color-accent)]'
            }
          />
        )
      ) : (
        <div className="space-y-2">
          <WordRangeSelector
            text={text}
            selectedRange={selectedRange}
            brackets={brackets}
            tags={tagHighlights}
            disabled={disabled}
            onSelectRange={(next) => {
              setSelectedRange(next)
              if (next) setInspected(null)
            }}
            onInspectLayers={(layers, activeIndex, anchorToken) => {
              setSelectedRange(null)
              setInspected({ layers, activeIndex, anchorToken })
            }}
          />

          {selectedRange && !disabled && (
            <TagSelectionActionBar
              selectedRange={selectedRange}
              onOpenTagPicker={(tab) =>
                setPickerState({ open: true, focusRating: tab === 'rate' })
              }
              onMakeEntry={onMakeEntry ? () => onMakeEntry(selectedRange) : undefined}
              onLinkEntry={onLinkExistingEntry ? () => setLinkModalOpen(true) : undefined}
              onClear={() => setSelectedRange(null)}
            />
          )}

          {inspected && (
            <LayerInspectorCard
              layers={inspected.layers}
              activeIndex={inspected.activeIndex}
              anchorToken={inspected.anchorToken}
              tagRatingDisplay={tagRatingDisplay}
              itemsById={itemsById}
              librariesById={librariesById}
              allTrinkets={allTrinkets}
              qubits={qubits}
              answersByQubitId={answersByQubitId}
              inheritedValuesByQubitId={inheritedValuesByQubitId}
              relatedEntries={relatedEntries}
              dateEntries={dateEntries}
              date={date}
              isClosedChapter={isClosedChapter || disabled}
              isDraftOrUnfiled={isDraftOrUnfiled}
              onCycleLayer={() =>
                setInspected((prev) =>
                  prev
                    ? { ...prev, activeIndex: (prev.activeIndex + 1) % prev.layers.length }
                    : null
                )
              }
              onSelectWordAsRange={(tok) => {
                setInspected(null)
                setSelectedRange({
                  start: tok.start,
                  end: tok.end,
                  quote: text.slice(tok.start, tok.end),
                })
              }}
              onUpdateTagRating={(tag, nextRating) => {
                if (!onChangeSpans) return
                onChangeSpans(
                  spans.map((sp) => (sp.id === tag.id ? { ...sp, rating: nextRating } : sp))
                )
              }}
              onRemoveTag={(tag) => {
                if (!onChangeSpans) return
                setUndoState({
                  message: `Removed tag "${tag.itemName}"`,
                  restoreSpans: spans,
                })
                if (tag.auto) {
                  onChangeSpans(
                    spans.map((sp) => (sp.id === tag.id ? { ...sp, rejected: true } : sp))
                  )
                } else {
                  onChangeSpans(spans.filter((sp) => sp.id !== tag.id))
                }
                setInspected(null)
              }}
              onAddAliasFromTag={async (tag) => {
                const it = itemsById.get(tag.itemId)
                if (!it) return
                const trimmedQuote = tag.quote.trim()
                if (!trimmedQuote) return
                const nextAliases = Array.from(new Set([...it.aliases, trimmedQuote]))
                await new LibraryRepository().updateItemAliases(it.id, nextAliases)
                onItemMutated?.({ ...it, aliases: nextAliases, updatedAt: Date.now() })
              }}
              onAddToQubit={onAddToQubit}
              onTagToEntryShortcut={onTagToEntryShortcut}
              onClose={() => setInspected(null)}
            />
          )}
        </div>
      )}

      <TagPickerModal
        isOpen={pickerState.open}
        selectedQuote={selectedRange?.quote ?? ''}
        entryDate={date}
        libraries={activeLibraries}
        itemsByLibrary={itemsByLibrary}
        tagRatingDisplay={tagRatingDisplay}
        focusRatingFirst={pickerState.focusRating}
        onConfirm={async ({ item, rating, addAlias }) => {
          onItemMutated?.(item)
          if (addAlias && selectedRange) {
            const trimmedQuote = selectedRange.quote.trim()
            if (trimmedQuote && !item.aliases.some((a) => a.toLowerCase() === trimmedQuote.toLowerCase())) {
              const nextAliases = [...item.aliases, trimmedQuote]
              await new LibraryRepository().updateItemAliases(item.id, nextAliases)
              onItemMutated?.({ ...item, aliases: nextAliases, updatedAt: Date.now() })
            }
          }
          if (selectedRange && onChangeSpans) {
            const nextSpan: DraftSpanItem = {
              id: generateUUIDv7(),
              start: selectedRange.start,
              end: selectedRange.end,
              quote: selectedRange.quote,
              itemId: item.id,
              rating,
              auto: false,
            }
            const withoutDup = spans.filter(
              (sp) =>
                !(
                  sp.start === nextSpan.start &&
                  sp.end === nextSpan.end &&
                  sp.itemId === nextSpan.itemId
                )
            )
            onChangeSpans([...withoutDup, nextSpan].sort((a, b) => a.start - b.start))
            setSelectedRange(null)
          }
        }}
        onClose={() => setPickerState({ open: false, focusRating: false })}
      />

      {onLinkExistingEntry && (
        <LinkExistingEntryModal
          isOpen={linkModalOpen}
          defaultDate={date}
          excludeEntryId={excludeEntryId}
          selectedQuote={selectedRange?.quote ?? ''}
          trinketsById={trinketsById}
          itemsById={itemsById}
          onPickEntry={async (ent) => {
            if (!selectedRange) return
            await onLinkExistingEntry(selectedRange, ent)
            setSelectedRange(null)
          }}
          onClose={() => setLinkModalOpen(false)}
        />
      )}
    </div>
  )
}
