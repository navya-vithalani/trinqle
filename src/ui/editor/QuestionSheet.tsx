import React from 'react'
import { Trash2, Repeat } from 'lucide-react'
import type { Question, Part, ShowWhenRule, Library, Item, PartLevel } from '../../data/types'
import { LIMITS } from '../../core/limits'
import { OverlayBottomSheet } from './OverlayBottomSheet'
import { ShowWhenControl } from './ShowWhenControl'

const QUESTION_ICONS = ['Sparkles', 'Heart', 'Moon', 'Sun', 'Activity', 'BookOpen', 'Coffee', 'Check']

interface QuestionSheetProps {
  isOpen: boolean
  question: Question | null
  candidateShowWhenParts: Part[]
  libraries: Library[]
  itemsByLibrary: Record<string, Item[]>
  cycleModuleEnabled: boolean
  onChange: (updated: Question) => void
  onBulkUpdateParts: (
    questionId: string,
    patch: Partial<{ level: PartLevel; showOnCycle: boolean; showInCalendar: boolean }>
  ) => void
  onDelete: (questionId: string) => void
  onClose: () => void
}

export const QuestionSheet: React.FC<QuestionSheetProps> = ({
  isOpen,
  question,
  candidateShowWhenParts,
  libraries,
  itemsByLibrary,
  cycleModuleEnabled,
  onChange,
  onBulkUpdateParts,
  onDelete,
  onClose,
}) => {
  if (!question) return null

  const patchQuestion = (patch: Partial<Question>) => {
    onChange({ ...question, ...patch })
  }

  const headerActions = (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        onClick={() => patchQuestion({ repeats: !question.repeats })}
        title="Allow multiple sessions per night"
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-[var(--radius-pill)] text-[11px] font-bold transition-colors ${
          question.repeats
            ? 'bg-[var(--color-accent)] text-white'
            : 'bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink-soft)]'
        }`}
      >
        <Repeat size={11} />
        <span>{question.repeats ? 'Repeats' : 'Single'}</span>
      </button>

      <button
        type="button"
        data-icon-id="form_delete_item"
        onClick={() => onDelete(question.id)}
        aria-label="Delete question"
        title="Delete question"
        className="p-1 rounded-full text-rose-600 hover:bg-rose-50 active:scale-95"
      >
        <Trash2 size={14} />
      </button>
    </div>
  )

  return (
    <OverlayBottomSheet
      isOpen={isOpen}
      title={question.parentId ? 'Sub-question settings' : 'Question settings'}
      headerActions={headerActions}
      scrollTargetId={`editor-question-box-${question.id}`}
      onClose={onClose}
    >
      <div className="space-y-2">
        {/* Row 1: Label + Compact Icon Dropdown */}
        <div className="flex items-center gap-2">
          <input
            type="text"
            aria-label="Question label"
            value={question.label}
            maxLength={LIMITS.QUESTION_LABEL}
            onChange={(e) => patchQuestion({ label: e.target.value })}
            placeholder="Question title..."
            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-medium rounded-[var(--radius-s)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)]"
          />

          <select
            aria-label="Question icon"
            value={question.icon || 'Sparkles'}
            onChange={(e) => patchQuestion({ icon: e.target.value })}
            className="px-2 py-1.5 text-xs font-medium rounded-[var(--radius-s)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink)] shrink-0"
          >
            {QUESTION_ICONS.map((ic) => (
              <option key={ic} value={ic}>
                {ic}
              </option>
            ))}
          </select>
        </div>

        {/* Row 2: Compact ShowWhen */}
        <ShowWhenControl
          value={question.showWhen}
          candidateParts={candidateShowWhenParts}
          libraries={libraries}
          itemsByLibrary={itemsByLibrary}
          showCycleOption={cycleModuleEnabled}
          onChange={(showWhen: ShowWhenRule | undefined) => patchQuestion({ showWhen })}
        />

        {/* Row 3: Concise bulk pills for parts inside */}
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] font-semibold text-[var(--color-ink-soft)] mr-0.5">
            Parts:
          </span>
          <button
            type="button"
            onClick={() => onBulkUpdateParts(question.id, { level: 'core' })}
            className="px-2 py-0.5 rounded-[var(--radius-pill)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[11px] font-semibold"
          >
            All Core
          </button>
          <button
            type="button"
            onClick={() => onBulkUpdateParts(question.id, { level: 'extra' })}
            className="px-2 py-0.5 rounded-[var(--radius-pill)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[11px] font-semibold"
          >
            All Extra
          </button>
          <button
            type="button"
            onClick={() => onBulkUpdateParts(question.id, { showInCalendar: true })}
            className="px-2 py-0.5 rounded-[var(--radius-pill)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[11px] font-semibold"
          >
            Cal On
          </button>
          <button
            type="button"
            onClick={() => onBulkUpdateParts(question.id, { showInCalendar: false })}
            className="px-2 py-0.5 rounded-[var(--radius-pill)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[11px] font-semibold"
          >
            Cal Off
          </button>
          {cycleModuleEnabled && (
            <>
              <button
                type="button"
                onClick={() => onBulkUpdateParts(question.id, { showOnCycle: true })}
                className="px-2 py-0.5 rounded-[var(--radius-pill)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[11px] font-semibold"
              >
                Cycle On
              </button>
              <button
                type="button"
                onClick={() => onBulkUpdateParts(question.id, { showOnCycle: false })}
                className="px-2 py-0.5 rounded-[var(--radius-pill)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[11px] font-semibold"
              >
                Cycle Off
              </button>
            </>
          )}
        </div>
      </div>
    </OverlayBottomSheet>
  )
}
