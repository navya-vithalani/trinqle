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
import { QubitCardShell } from './QubitCardShell'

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

interface TextQubitProps {
  label: string
  value: string | undefined
  onChange: (val: string) => void
  placeholder?: string
  disabled?: boolean
  multiline?: boolean
  maxLength?: number
  isCore?: boolean
  isPulsing?: boolean
  compact?: boolean
  tagging?: TextFieldTaggingProps
}

export const TextQubit: React.FC<TextQubitProps> = ({
  label,
  value = '',
  onChange,
  placeholder = 'Write a note...',
  disabled,
  multiline = false,
  maxLength = multiline ? LIMITS.LONG_TEXT : LIMITS.SHORT_TEXT,
  isCore,
  isPulsing,
  compact = false,
  tagging,
}) => {
  const inputRef = useRef<HTMLInputElement | null>(null)
  const textareaRef = useRef<HTMLTextAreaElement | null>(null)
  const showCounter = value.length >= Math.floor(maxLength * 0.85)

  if (tagging && tagging.allowTagging) {
    return (
      <QubitCardShell label={label} isCore={isCore} isPulsing={isPulsing} compact={compact}>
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
      </QubitCardShell>
    )
  }

  return (
    <QubitCardShell
      label={label}
      isCore={isCore}
      isPulsing={isPulsing}
      compact={compact}
      headerRight={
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
      }
    >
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
    </QubitCardShell>
  )
}
