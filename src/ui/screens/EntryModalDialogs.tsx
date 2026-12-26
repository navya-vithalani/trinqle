import React from 'react'
import { X } from 'lucide-react'
import { MediaRepository } from '../../data/repositories'
import type { AnswerValue, Entry, Qubit, Trinket } from '../../data/types'
import { isActiveOnDate } from '../../core/effectiveDating'
import type { EntryDraftNode } from '../../core/entryValidation'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { deleteMedia } from '../../core/media'
import { formatDateForUser } from '../../core/settings'
import type { RangeSelection } from '../components/WordRangeSelector'
import { collectDraftNodeMediaIds } from './entryDraftHelpers'

interface UnsavedEntryChangesDialogProps {
  open: boolean
  trinketTitle: string
  hasChildren: boolean
  rootDraft: EntryDraftNode | null
  initialMediaIds: Set<string>
  sessionMediaIds?: Set<string>
  onSave: () => void
  onSaveDraft: () => void
  onDiscardClose: () => void
  onKeepEditing: () => void
}

export const UnsavedEntryChangesDialog: React.FC<UnsavedEntryChangesDialogProps> = ({
  open,
  trinketTitle,
  hasChildren,
  rootDraft,
  initialMediaIds,
  sessionMediaIds,
  onSave,
  onSaveDraft,
  onDiscardClose,
  onKeepEditing,
}) => {
  if (!open) return null
  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[var(--color-ink)]/45"
      role="dialog"
      aria-modal="true"
      aria-label="Unsaved entry changes"
    >
      <div className="w-full max-w-xs rounded-3xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
        <h3 className="text-sm font-bold text-[var(--color-ink)]">Save changes?</h3>
        <p className="text-xs text-[var(--color-ink-soft)]">
          You have unsaved edits in {trinketTitle}
          {hasChildren ? ' (including nested sub-entries)' : ''}.
        </p>
        <div className="flex flex-col gap-1.5 pt-1">
          <button
            type="button"
            onClick={onSave}
            className="w-full py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
          >
            Save changes
          </button>
          <button
            type="button"
            onClick={onSaveDraft}
            className="w-full py-2 rounded-xl border border-[var(--color-accent)]/50 bg-[var(--color-bg)] text-[var(--color-accent)] text-xs font-bold"
          >
            Save as draft
          </button>
          <button
            type="button"
            onClick={() => {
              const candidateIds = new Set<string>(sessionMediaIds ?? [])
              if (rootDraft) {
                for (const id of collectDraftNodeMediaIds(rootDraft)) {
                  candidateIds.add(id)
                }
              }
              if (candidateIds.size > 0) {
                const mediaRepo = new MediaRepository()
                for (const addedId of candidateIds) {
                  if (!initialMediaIds.has(addedId)) {
                    void mediaRepo
                      .isMediaReferenced(addedId)
                      .then((ref) => {
                        if (!ref) return deleteMedia(addedId)
                      })
                      .catch(() => {})
                  }
                }
              }
              onDiscardClose()
            }}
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

export interface MakeEntrySpanReq {
  path: number[]
  sourceType: 'answer' | 'entryLabel'
  sourceKey: string
  range: RangeSelection
}

interface MakeEntryFromSpanDialogProps {
  req: MakeEntrySpanReq | null
  date: string
  allTrinkets: Trinket[]
  entriesOnDate: Entry[]
  qubitsByTrinket: Map<string, Qubit[]>
  selectedTrinketId: string
  selectedTextQubitId: string
  labelText: string
  onChangeTrinketId: (id: string) => void
  onChangeTextQubitId: (id: string) => void
  onChangeLabelText: (val: string) => void
  onClose: () => void
  onConfirmOpenEntry: (params: {
    trinketId: string
    initialLabelText?: string
    initialAnswers?: Record<string, AnswerValue>
  }) => void
}

export const MakeEntryFromSpanDialog: React.FC<MakeEntryFromSpanDialogProps> = ({
  req,
  date,
  allTrinkets,
  entriesOnDate,
  qubitsByTrinket,
  selectedTrinketId,
  selectedTextQubitId,
  labelText,
  onChangeTrinketId,
  onChangeTextQubitId,
  onChangeLabelText,
  onClose,
  onConfirmOpenEntry,
}) => {
  if (!req) return null
  const eligibleTrinkets = allTrinkets.filter(
    (t) =>
      !t.deletedAt &&
      isActiveOnDate(t, date) &&
      (t.repeats || !entriesOnDate.some((e) => !e.deletedAt && e.trinketId === t.id))
  )
  const chosenTr =
    eligibleTrinkets.find((t) => t.id === selectedTrinketId) ?? eligibleTrinkets[0]
  const chosenTextQubits = chosenTr
    ? (qubitsByTrinket.get(chosenTr.id) ?? []).filter(
        (q) => !q.deletedAt && q.kind === 'text' && isActiveOnDate(q, date)
      )
    : []
  const resolvedTextQubitId = chosenTextQubits.some((q) => q.id === selectedTextQubitId)
    ? selectedTextQubitId
    : chosenTextQubits[0]?.id ?? ''

  return (
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Make entry from text span"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
    >
      <div className="w-full max-w-sm rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-[var(--color-line)] pb-2">
          <div className="min-w-0">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">
              Make entry from selection
            </h3>
            <p className="text-[11px] text-[var(--color-ink-soft)] break-words">
              &ldquo;{req.range.quote}&rdquo;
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

        {eligibleTrinkets.length === 0 ? (
          <p className="text-xs text-[var(--color-ink-soft)] py-3">
            No eligible trinkets available for {formatDateForUser(date)}.
          </p>
        ) : (
          <div className="space-y-2.5 text-xs">
            <label className="block font-semibold text-[var(--color-ink-soft)]">
              Choose trinket
              <select
                value={chosenTr?.id ?? ''}
                onChange={(e) => {
                  onChangeTrinketId(e.target.value)
                  onChangeTextQubitId('')
                }}
                className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-2 text-xs font-semibold text-[var(--color-ink)]"
              >
                {eligibleTrinkets.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.title}
                  </option>
                ))}
              </select>
            </label>

            {chosenTr?.label.mode === 'text' && (
              <label className="block font-semibold text-[var(--color-ink-soft)]">
                Prefill entry label
                <input
                  type="text"
                  value={labelText}
                  onChange={(e) => onChangeLabelText(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                />
              </label>
            )}

            {chosenTextQubits.length > 0 && (
              <label className="block font-semibold text-[var(--color-ink-soft)]">
                Attach quote to field
                <select
                  value={resolvedTextQubitId}
                  onChange={(e) => onChangeTextQubitId(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                >
                  {chosenTextQubits.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title}
                    </option>
                  ))}
                  <option value="">Don&apos;t prefill field</option>
                </select>
              </label>
            )}

            <p className="text-[11px] text-[var(--color-ink-soft)] leading-snug">
              Opens {chosenTr?.title} so you can complete required fields or save as draft before linking.
            </p>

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
                disabled={!chosenTr}
                onClick={() => {
                  if (!chosenTr) return
                  const nextInitialAnswers: Record<string, AnswerValue> = {}
                  if (resolvedTextQubitId && req.range.quote) {
                    nextInitialAnswers[resolvedTextQubitId] = req.range.quote
                  }
                  const prefillLabel =
                    chosenTr.label.mode === 'text'
                      ? (labelText.trim() || req.range.quote.slice(0, 80))
                      : undefined
                  onConfirmOpenEntry({
                    trinketId: chosenTr.id,
                    initialLabelText: prefillLabel,
                    initialAnswers:
                      Object.keys(nextInitialAnswers).length > 0 ? nextInitialAnswers : undefined,
                  })
                }}
                className="px-4 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
              >
                Open {chosenTr?.title}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
