import React from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, ListChecks } from 'lucide-react'
import type { ChoiceGroupMeta, Qubit } from '../../data/types'
import { splitChoiceOptionRows } from '../../core/choiceGroup'

interface EditorChoiceGroupTileProps {
  groupId: string
  meta: ChoiceGroupMeta
  options: Qubit[]
  trinketId: string
  selected: boolean
  hasMeaningConflict: boolean
  readOnly?: boolean
  onSelect: (firstQubitId: string) => void
}

export const EditorChoiceGroupTile: React.FC<EditorChoiceGroupTileProps> = ({
  groupId,
  meta,
  options,
  trinketId,
  selected,
  hasMeaningConflict,
  readOnly = false,
  onSelect,
}) => {
  const firstQubit = options[0]
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `choice:${groupId}`,
    data: {
      type: 'qubit',
      choiceGroupId: groupId,
      qubitId: firstQubit.id,
      trinketId,
    },
    disabled: readOnly,
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  const isCore = options.some((o) => o.level === 'core')

  return (
    <div
      ref={setNodeRef}
      style={style}
      onClick={readOnly ? undefined : () => onSelect(firstQubit.id)}
      role={readOnly ? undefined : 'button'}
      tabIndex={readOnly ? undefined : 0}
      onKeyDown={
        readOnly
          ? undefined
          : (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onSelect(firstQubit.id)
              }
            }
      }
      className={`col-span-6 relative rounded-[var(--radius-m)] p-2.5 flex items-start justify-between gap-2 transition-colors ${
        readOnly
          ? `border ${
              isCore
                ? 'border-[var(--color-accent)]/45 bg-[var(--color-accent)]/6'
                : 'border-[var(--color-line)] bg-[var(--color-bg)]/55'
            }`
          : `cursor-pointer border-2 ${
              hasMeaningConflict
                ? 'border-[var(--color-warn)] bg-[var(--color-warn)]/10 ring-1 ring-[var(--color-warn)]/40'
                : selected
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 ring-2 ring-[var(--color-accent)]/30'
                  : isCore
                    ? 'border-dashed border-[var(--color-accent)]/60 bg-[var(--color-accent)]/5'
                    : 'border-dashed border-[var(--color-line)] bg-[var(--color-bg)]/60'
            }`
      }`}
    >
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <ListChecks size={12} className="text-[var(--color-accent)] shrink-0" />
          <p className="text-xs font-bold leading-snug break-words whitespace-normal text-[var(--color-ink)]">
            {meta.groupTitle}
          </p>
          <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
            choice · {meta.mode === 'single' ? 'pick one' : 'pick several'} ({options.length})
          </span>
        </div>
        <div className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] overflow-hidden divide-y divide-[var(--color-line)]">
          {splitChoiceOptionRows(options).map((rowOpts, rowIdx) => (
            <div key={rowIdx} className="flex items-stretch divide-x divide-[var(--color-line)]">
              {rowOpts.map((opt) => (
                <span
                  key={opt.id}
                  className="flex-1 min-w-0 px-1.5 py-1 text-[10px] font-semibold text-[var(--color-ink-soft)] break-words whitespace-normal flex items-center justify-center text-center"
                >
                  {opt.title}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      {!readOnly && (
        <button
          type="button"
          data-icon-id="form_drag_reorder"
          aria-label={`Drag ${meta.groupTitle}`}
          onClick={(e) => e.stopPropagation()}
          {...attributes}
          {...listeners}
          className="p-0.5 text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] touch-none cursor-grab shrink-0"
        >
          <GripVertical size={12} />
        </button>
      )}
    </div>
  )
}
