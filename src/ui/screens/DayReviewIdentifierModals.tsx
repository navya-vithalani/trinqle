import React from 'react'
import { Check, Plus, X } from 'lucide-react'
import { COLOR_SWATCHES } from '../../core/colors'
import { LIMITS } from '../../core/limits'
import { WORDS_LIBRARY_ID, type Day, type Item } from '../../data/types'
import { LibraryRepository } from '../../data/repositories'

interface WordOfDayPickerModalProps {
  open: boolean
  date: string
  wordsItems: Item[]
  wordItemId: string
  activeWord?: Item
  wordSearch: string
  onSearchChange: (val: string) => void
  onSelectWord: (id: string) => void
  onItemCreated: (item: Item) => void
  onClose: () => void
}

export const WordOfDayPickerModal: React.FC<WordOfDayPickerModalProps> = ({
  open,
  date,
  wordsItems,
  wordItemId,
  activeWord,
  wordSearch,
  onSearchChange,
  onSelectWord,
  onItemCreated,
  onClose,
}) => {
  if (!open) return null
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Word of the day picker"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
    >
      <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col max-h-[80vh] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)]">
          <h3 className="text-sm font-bold text-[var(--color-ink)]">Word of the day</h3>
          <button
            type="button"
            data-icon-id="modal_close"
            aria-label="Close word picker"
            onClick={onClose}
            className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-surface)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="p-4 space-y-3 overflow-y-auto">
          <div className="flex items-center gap-2">
            <input
              type="text"
              maxLength={LIMITS.LIBRARY_ITEM_NAME}
              placeholder="Search or create a word..."
              value={wordSearch}
              onChange={(e) => onSearchChange(e.target.value)}
              className="flex-1 p-2 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs text-[var(--color-ink)]"
            />
            {wordSearch.trim() &&
              !wordsItems.some(
                (w) => w.name.toLowerCase() === wordSearch.trim().toLowerCase()
              ) && (
                <button
                  type="button"
                  onClick={async () => {
                    const created = await new LibraryRepository().createItem(
                      WORDS_LIBRARY_ID,
                      wordSearch.trim(),
                      { source: 'entry', date }
                    )
                    onItemCreated(created)
                    onSelectWord(created.id)
                    onClose()
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold shrink-0"
                >
                  <Plus size={12} />
                  <span>Add</span>
                </button>
              )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {wordsItems
              .filter((w) => w.name.toLowerCase().includes(wordSearch.trim().toLowerCase()))
              .map((w) => {
                const active = w.id === wordItemId
                return (
                  <button
                    key={w.id}
                    type="button"
                    onClick={() => {
                      onSelectWord(active ? '' : w.id)
                      onClose()
                    }}
                    className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs border-2 transition-all ${
                      active
                        ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] border-transparent font-bold'
                        : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink)]'
                    }`}
                  >
                    <span>{w.name}</span>
                    {active && <Check size={12} />}
                  </button>
                )
              })}
            {wordsItems.length === 0 && !wordSearch.trim() && (
              <p className="text-xs text-[var(--color-ink-soft)] italic py-2">
                Type a word above to create your first entry.
              </p>
            )}
          </div>
        </div>

        {activeWord && (
          <div className="p-3 border-t border-[var(--color-line)] bg-[var(--color-bg)] flex justify-end">
            <button
              type="button"
              onClick={() => {
                onSelectWord('')
                onClose()
              }}
              className="px-4 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
            >
              Clear selection
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

interface DayColourPickerModalProps {
  open: boolean
  colorKey?: Day['colorKey']
  hasSelection: boolean
  onSelectColor: (key: Day['colorKey'] | undefined) => void
  onClose: () => void
}

export const DayColourPickerModal: React.FC<DayColourPickerModalProps> = ({
  open,
  colorKey,
  hasSelection,
  onSelectColor,
  onClose,
}) => {
  if (!open) return null
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Day colour picker"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
    >
      <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col max-h-[75vh] overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)]">
          <h3 className="text-sm font-bold text-[var(--color-ink)]">Day colour</h3>
          <button
            type="button"
            data-icon-id="modal_close"
            aria-label="Close colour picker"
            onClick={onClose}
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
                  onSelectColor(active ? undefined : sw.key)
                  onClose()
                }}
                className={`flex items-center gap-2 p-2.5 rounded-[var(--radius-m)] border-2 text-xs font-medium transition-all ${
                  active
                    ? 'border-[var(--color-accent)] bg-[var(--color-bg)] font-bold'
                    : 'border-[var(--color-line)] bg-[var(--color-surface)]'
                }`}
              >
                <span
                  className="w-5 h-5 rounded-full border border-[var(--color-ink)]/20 shrink-0"
                  style={{ backgroundColor: sw.hex }}
                />
                <span className="text-[var(--color-ink)] break-words whitespace-normal">
                  {sw.label}
                </span>
              </button>
            )
          })}
        </div>

        {hasSelection && (
          <div className="p-3 border-t border-[var(--color-line)] bg-[var(--color-bg)] flex justify-end">
            <button
              type="button"
              onClick={() => {
                onSelectColor(undefined)
                onClose()
              }}
              className="px-4 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
            >
              Clear selection
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

interface UnsavedDayReviewDialogProps {
  open: boolean
  onSaveDraftAndClose: () => void
  onDiscardChanges: () => void
  onKeepEditing: () => void
}

export const UnsavedDayReviewDialog: React.FC<UnsavedDayReviewDialogProps> = ({
  open,
  onSaveDraftAndClose,
  onDiscardChanges,
  onKeepEditing,
}) => {
  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Unsaved day review edits"
    >
      <div className="w-full max-w-xs rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
        <h3 className="text-sm font-bold text-[var(--color-ink)]">Unsaved Day Review edits</h3>
        <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
          You have unsaved changes to today&apos;s header or highlight. Save as draft before closing?
        </p>
        <div className="flex flex-col gap-1.5">
          <button
            type="button"
            onClick={onSaveDraftAndClose}
            className="w-full py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
          >
            Save draft &amp; close
          </button>
          <button
            type="button"
            onClick={onDiscardChanges}
            className="w-full py-2 rounded-xl border border-[var(--color-danger)]/50 text-[var(--color-danger)] text-xs font-bold"
          >
            Discard changes
          </button>
          <button
            type="button"
            onClick={onKeepEditing}
            className="w-full py-1.5 rounded-xl border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
          >
            Keep editing
          </button>
        </div>
      </div>
    </div>
  )
}
