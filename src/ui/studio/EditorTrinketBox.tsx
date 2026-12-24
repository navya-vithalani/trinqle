import React from 'react'
import { SortableContext, rectSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Pin, Plus, Repeat } from 'lucide-react'
import type { Qubit, Trinket } from '../../data/types'
import type { ColorKey } from '../../core/colors'
import { buildDisplayQubitItems } from '../../core/choiceGroup'
import { TrinketShapeTile } from '../components/TrinketShapeTile'
import { EditorQubitTile } from './EditorQubitTile'
import { EditorChoiceGroupTile } from './EditorChoiceGroupTile'

interface EditorTrinketBoxProps {
  trinket: Trinket
  jarColor?: ColorKey
  qubits: Qubit[]
  selectedTrinketId: string | null
  selectedQubitId: string | null
  meaningConflictIds: Set<string>
  readOnly?: boolean
  onSelectTrinket: (trinketId: string) => void
  onSelectQubit: (qubitId: string) => void
  onAddQubit: (trinketId: string) => void
}

export const EditorTrinketBox: React.FC<EditorTrinketBoxProps> = ({
  trinket,
  jarColor,
  qubits,
  selectedTrinketId,
  selectedQubitId,
  meaningConflictIds,
  readOnly = false,
  onSelectTrinket,
  onSelectQubit,
  onAddQubit,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `trinket:${trinket.id}`,
    data: { type: 'trinket', trinketId: trinket.id, jarId: trinket.jarId },
    disabled: readOnly,
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  const isSelected = selectedTrinketId === trinket.id

  return (
    <div
      ref={setNodeRef}
      id={`editor-trinket-box-${trinket.id}`}
      style={style}
      className={`rounded-[var(--radius-l)] border-2 bg-[var(--color-surface)] p-3 space-y-2.5 shadow-xs transition-colors ${
        isSelected
          ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/25'
          : 'border-[var(--color-line)]'
      }`}
    >
      {/* Trinket Title + Drag Handle + Controls */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          {!readOnly && (
            <button
              type="button"
              data-icon-id="form_drag_reorder"
              aria-label={`Drag ${trinket.title}`}
              {...attributes}
              {...listeners}
              className="p-1 text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] touch-none cursor-grab active:cursor-grabbing shrink-0"
            >
              <GripVertical size={15} />
            </button>
          )}

          <div
            role={readOnly ? undefined : 'button'}
            tabIndex={readOnly ? undefined : 0}
            onClick={readOnly ? undefined : () => onSelectTrinket(trinket.id)}
            onKeyDown={
              readOnly
                ? undefined
                : (e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onSelectTrinket(trinket.id)
                    }
                  }
            }
            className={`flex items-center gap-2 min-w-0 flex-1 text-left ${
              readOnly ? '' : 'cursor-pointer'
            }`}
          >
            <TrinketShapeTile
              shape={trinket.shape}
              trinketId={trinket.id}
              color={jarColor ?? 'amber'}
              icon={trinket.icon}
              size="sm"
            />
            <div className="min-w-0">
              <p className="text-xs font-bold text-[var(--color-ink)] break-words whitespace-normal">
                {trinket.title}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--color-ink-soft)]">
                {trinket.repeats && (
                  <span className="inline-flex items-center gap-0.5">
                    <Repeat size={9} />
                    <span>Repeats</span>
                  </span>
                )}
                {trinket.label.mode !== 'none' && (
                  <span>· Label ({trinket.label.mode})</span>
                )}
                {trinket.pinToCapture && (
                  <span className="inline-flex items-center gap-0.5 text-[var(--color-accent)]">
                    <Pin size={9} />
                    <span>Pinned</span>
                  </span>
                )}
                {trinket.rating.mode === 'scale' && (
                  <span>· Rating ({trinket.rating.display})</span>
                )}
                {trinket.showWhen && <span>· Conditional</span>}
                {trinket.children.length > 0 && <span>· Sub-entries ({trinket.children.length})</span>}
              </div>
            </div>
          </div>
        </div>

        {!readOnly && (
          <div className="flex items-center gap-1 shrink-0">
            <button
              type="button"
              data-icon-id="form_add_section"
              aria-label={`Add qubit to ${trinket.title}`}
              onClick={() => onAddQubit(trinket.id)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
            >
              <Plus size={12} />
              <span>Qubit</span>
            </button>
          </div>
        )}
      </div>

      {/* Bento 6-column Qubit Grid */}
      {qubits.length === 0 ? (
        readOnly ? (
          <p className="text-[11px] text-[var(--color-ink-soft)] py-1">No qubits yet.</p>
        ) : (
          <button
            type="button"
            onClick={() => onAddQubit(trinket.id)}
            className="w-full py-3 rounded-xl border-2 border-dashed border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)] hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
          >
            + Add first qubit to {trinket.title}
          </button>
        )
      ) : (
        (() => {
          const displayItems = buildDisplayQubitItems(qubits)
          const sortableIds = displayItems.map((it) =>
            it.type === 'choiceGroup' ? `choice:${it.groupId}` : `qubit:${it.qubit.id}`
          )
          return (
            <SortableContext items={sortableIds} strategy={rectSortingStrategy}>
              <div className="grid grid-cols-6 gap-2 items-stretch">
                {displayItems.map((it) => {
                  if (it.type === 'choiceGroup') {
                    const groupSelected =
                      !readOnly && it.options.some((o) => o.id === selectedQubitId)
                    const groupConflict = it.options.some((o) => meaningConflictIds.has(o.id))
                    return (
                      <EditorChoiceGroupTile
                        key={`choice-${it.groupId}`}
                        groupId={it.groupId}
                        meta={it.meta}
                        options={it.options}
                        trinketId={trinket.id}
                        selected={groupSelected}
                        hasMeaningConflict={groupConflict}
                        readOnly={readOnly}
                        onSelect={onSelectQubit}
                      />
                    )
                  }
                  const q = it.qubit
                  return (
                    <EditorQubitTile
                      key={q.id}
                      qubit={q}
                      trinketId={trinket.id}
                      selected={!readOnly && selectedQubitId === q.id}
                      hasMeaningConflict={meaningConflictIds.has(q.id)}
                      readOnly={readOnly}
                      onSelect={onSelectQubit}
                    />
                  )
                })}
              </div>
            </SortableContext>
          )
        })()
      )}
    </div>
  )
}
