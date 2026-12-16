import React from 'react'
import { SortableContext, rectSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Edit2, GripVertical, Pin, Plus, Repeat } from 'lucide-react'
import type { Qubit, Trinket } from '../../data/types'
import { resolveStudioIconComponent } from '../../core/questionIcons'
import { getColorSwatch } from '../../core/colors'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { EditorQubitTile } from './EditorQubitTile'

interface EditorTrinketBoxProps {
  trinket: Trinket
  jarColorKey: Trinket['color']
  qubits: Qubit[]
  selectedTrinketId: string | null
  selectedQubitId: string | null
  meaningConflictIds: Set<string>
  onSelectTrinket: (trinketId: string) => void
  onSelectQubit: (qubitId: string) => void
  onAddQubit: (trinketId: string) => void
}

export const EditorTrinketBox: React.FC<EditorTrinketBoxProps> = ({
  trinket,
  jarColorKey,
  qubits,
  selectedTrinketId,
  selectedQubitId,
  meaningConflictIds,
  onSelectTrinket,
  onSelectQubit,
  onAddQubit,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `trinket:${trinket.id}`,
    data: { type: 'trinket', trinketId: trinket.id, jarId: trinket.jarId },
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  const TIcon = resolveStudioIconComponent(trinket.icon)
  const swatch = getColorSwatch(trinket.color ?? jarColorKey)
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

          <button
            type="button"
            onClick={() => onSelectTrinket(trinket.id)}
            className="flex items-center gap-2 min-w-0 flex-1 text-left"
          >
            <span
              className="w-7 h-7 rounded-xl border border-[var(--color-line)] flex items-center justify-center shrink-0"
              style={{ backgroundColor: swatch?.hex }}
            >
              <TIcon size={14} className="text-[var(--color-ink)]" />
            </span>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[var(--color-ink)] truncate">
                {trinket.title}
              </p>
              <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--color-ink-soft)]">
                {trinket.repeats && (
                  <span className="inline-flex items-center gap-0.5">
                    <Repeat size={9} />
                    <span>Repeats</span>
                  </span>
                )}
                {trinket.gated && <span>· Gated</span>}
                {trinket.pinToCapture && (
                  <span className="inline-flex items-center gap-0.5 text-[var(--color-accent)]">
                    <Pin size={9} />
                    <span>Pinned</span>
                  </span>
                )}
                {trinket.rating.mode === 'scale' && (
                  <span>· {trinket.rating.display}</span>
                )}
              </div>
            </div>
          </button>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            data-icon-id="form_question_options"
            aria-label={getIconAriaLabel('form_question_options')}
            onClick={() => onSelectTrinket(trinket.id)}
            className="p-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
          >
            <Edit2 size={12} />
          </button>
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
      </div>

      {/* Bento 6-column Qubit Grid */}
      {qubits.length === 0 ? (
        <button
          type="button"
          onClick={() => onAddQubit(trinket.id)}
          className="w-full py-3 rounded-xl border-2 border-dashed border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)] hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]"
        >
          + Add first qubit to {trinket.title}
        </button>
      ) : (
        <SortableContext
          items={qubits.map((q) => `qubit:${q.id}`)}
          strategy={rectSortingStrategy}
        >
          <div className="grid grid-cols-6 gap-2 items-stretch">
            {qubits.map((q) => (
              <EditorQubitTile
                key={q.id}
                qubit={q}
                trinketId={trinket.id}
                selected={selectedQubitId === q.id}
                hasMeaningConflict={meaningConflictIds.has(q.id)}
                onSelect={onSelectQubit}
              />
            ))}
          </div>
        </SortableContext>
      )}
    </div>
  )
}
