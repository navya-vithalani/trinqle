import React from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { AlertTriangle, GripVertical } from 'lucide-react'
import type {
  MediaQubitConfig,
  Qubit,
  ScaleQubitConfig,
  TimeQubitConfig,
} from '../../data/types'
import { getQubitBentoSpanClass } from '../../core/bentoSpans'

interface EditorQubitTileProps {
  qubit: Qubit
  trinketId: string
  selected: boolean
  hasMeaningConflict: boolean
  readOnly?: boolean
  onSelect: (qubitId: string) => void
}

function getQubitSubtitle(q: Qubit): string {
  if (q.kind === 'scale') {
    const cfg = q.config as Partial<ScaleQubitConfig> | undefined
    const disp = cfg?.display || 'slider'
    const steps = disp === 'triangles' ? 7 : disp === 'stars' ? 5 : 10
    return `scale · ${disp} (${steps})`
  }
  if (q.kind === 'time') {
    const cfg = q.config as Partial<TimeQubitConfig> | undefined
    return `time · ${cfg?.mode === 'point' ? 'point' : 'range'}`
  }
  if (q.kind === 'media') {
    const cfg = q.config as Partial<MediaQubitConfig> | undefined
    return `media · ${cfg?.allows ?? 'both'}`
  }
  return q.kind
}

export const EditorQubitTile: React.FC<EditorQubitTileProps> = ({
  qubit,
  trinketId,
  selected,
  hasMeaningConflict,
  readOnly = false,
  onSelect,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `qubit:${qubit.id}`,
    data: { type: 'qubit', qubitId: qubit.id, trinketId },
    disabled: readOnly,
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : 1,
  }

  const isCore = qubit.level === 'core'
  const spanClass = getQubitBentoSpanClass(qubit.kind)

  const content = (
    <>
      <div className="flex items-center justify-between gap-1">
        <span className="text-xs font-bold text-[var(--color-ink)] break-words whitespace-normal">
          {qubit.title || 'Untitled qubit'}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {isCore && (
            <span className="px-1 py-0.5 rounded bg-[var(--color-accent)]/15 text-[9px] font-bold text-[var(--color-accent)]">
              Core
            </span>
          )}
          {hasMeaningConflict && (
            <AlertTriangle size={12} className="text-[var(--color-warn)] shrink-0" />
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-1.5 text-[10px] text-[var(--color-ink-soft)] break-words whitespace-normal">
        <span className="break-words whitespace-normal">{getQubitSubtitle(qubit)}</span>
        {qubit.showWhen && (
          <span className="px-1 rounded bg-[var(--color-surface)] border border-[var(--color-line)] text-[9px] font-semibold">
            Conditional
          </span>
        )}
      </div>
    </>
  )

  return (
    <div
      ref={setNodeRef}
      id={`editor-qubit-tile-${qubit.id}`}
      style={style}
      className={`${spanClass} min-w-0 flex items-stretch rounded-[var(--radius-m)] ${
        readOnly
          ? `border ${
              isCore
                ? 'border-[var(--color-accent)]/45 bg-[var(--color-accent)]/6'
                : 'border-[var(--color-line)] bg-[var(--color-bg)]/55'
            }`
          : `border-2 ${
              selected
                ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 ring-2 ring-[var(--color-accent)]/30'
                : isCore
                  ? 'border-dashed border-[var(--color-accent)]/60 bg-[var(--color-accent)]/5'
                  : 'border-dashed border-[var(--color-line)] bg-[var(--color-bg)]/60'
            }`
      } transition-colors`}
    >
      {readOnly ? (
        <div className="flex-1 min-w-0 px-2.5 py-2 text-left flex flex-col justify-center gap-0.5">
          {content}
        </div>
      ) : (
        <>
          <button
            type="button"
            data-icon-id="form_drag_reorder"
            aria-label={`Drag ${qubit.title}`}
            {...attributes}
            {...listeners}
            className="px-1.5 flex items-center justify-center text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] touch-none cursor-grab active:cursor-grabbing shrink-0"
          >
            <GripVertical size={14} />
          </button>

          <button
            type="button"
            onClick={() => onSelect(qubit.id)}
            className="flex-1 min-w-0 py-2 pr-2.5 text-left flex flex-col justify-center gap-0.5"
          >
            {content}
          </button>
        </>
      )}
    </div>
  )
}
