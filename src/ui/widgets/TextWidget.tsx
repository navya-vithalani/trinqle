import React, { useRef } from 'react'
import type {
  AnswerValue,
  DraftSpanItem,
  Entry,
  Item,
  Library,
  Qubit,
  Trinket,
} from '../../data/types'
import { LIMITS } from '../../core/limits'
import type { AddToQubitOption, TagToEntryShortcut } from '../../core/tagActions'
import type { RangeBracket, RangeSelection, TextTagHighlight } from '../components/WordRangeSelector'
import { TaggableTextField } from '../tagging/TaggableTextField'
import { DictationButton } from '../voice/DictationButton'

export interface TextFieldTaggingProps {
  allowTagging: boolean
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

interface TextWidgetProps {
  label: string
  value: string | undefined
  onChange: (val: string) => void
  placeholder?: string
  disabled?: boolean
  multiline?: boolean
  maxLength?: number
  isCore?: boolean
  isPulsing?: boolean
  tagging?: TextFieldTaggingProps
}

export const TextWidget: React.FC<TextWidgetProps> = ({
  label,
  value = '',
  onChange,
  placeholder = 'Write a note...',
  disabled,
  multiline = false,
  maxLength = multiline ? LIMITS.LONG_TEXT : LIMITS.SHORT_TEXT,
  isCore,
  isPulsing,
  tagging,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const showCounter = value.length >= Math.floor(maxLength * 0.85)
  const labelClass = `${isCore ? 'core-label-glow' : 'font-medium text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  if (tagging && tagging.allowTagging) {
    return (
      <div className="p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-1.5">
        <span className={`text-xs block ${labelClass}`}>{label}</span>
        <TaggableTextField
          text={value}
          onChangeText={onChange}
          multiline={multiline}
          maxLength={maxLength}
          placeholder={placeholder}
          disabled={disabled}
          allowTagging={tagging.allowTagging}
          spans={tagging.spans}
          onChangeSpans={tagging.onChangeSpans}
          brackets={tagging.brackets}
          libraries={tagging.libraries}
          items={tagging.items}
          allTrinkets={tagging.allTrinkets}
          qubits={tagging.qubits}
          answersByQubitId={tagging.answersByQubitId}
          inheritedValuesByQubitId={tagging.inheritedValuesByQubitId}
          relatedEntries={tagging.relatedEntries}
          dateEntries={tagging.dateEntries}
          date={tagging.date}
          excludeEntryId={tagging.excludeEntryId}
          isDraftOrUnfiled={tagging.isDraftOrUnfiled}
          isClosedChapter={tagging.isClosedChapter}
          onItemMutated={tagging.onItemMutated}
          onMakeEntry={tagging.onMakeEntry}
          onLinkExistingEntry={tagging.onLinkExistingEntry}
          onAddToQubit={tagging.onAddToQubit}
          onTagToEntryShortcut={tagging.onTagToEntryShortcut}
          onReanchorText={tagging.onReanchorText}
        />
      </div>
    )
  }

  return (
    <div className="p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-1.5">
      <div className="flex items-start justify-between gap-2">
        <span className={`text-xs ${labelClass}`}>{label}</span>
        <div className="flex items-center gap-2 shrink-0">
          {showCounter && (
            <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
              {value.length}/{maxLength}
            </span>
          )}
          {!disabled && (
            <DictationButton
              targetRef={multiline ? textareaRef : inputRef}
              value={value}
              multiline={multiline}
              maxLength={maxLength}
              onInsertText={onChange}
            />
          )}
        </div>
      </div>
      {multiline ? (
        <textarea
          ref={textareaRef}
          rows={4}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className="w-full text-xs text-[var(--color-ink)] bg-[var(--color-surface)] rounded-[var(--radius-s)] p-2.5 border border-[var(--color-line)] resize-none focus:outline-none focus:border-[var(--color-accent)] leading-relaxed"
        />
      ) : (
        <input
          ref={inputRef}
          type="text"
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(e) => onChange(e.target.value)}
          className="w-full h-9 text-xs text-[var(--color-ink)] bg-[var(--color-surface)] rounded-[var(--radius-s)] px-2.5 border border-[var(--color-line)] focus:outline-none focus:border-[var(--color-accent)]"
        />
      )}
    </div>
  )
}
