import React from 'react'
import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, ShieldAlert } from 'lucide-react'
import type { Part, PartKind, ScaleConfig } from '../../data/types'

interface EditorPartTileProps {
  part: Part
  questionId: string
  onSelect: (partId: string) => void
}

function getBentoTileSpanClass(kind: PartKind): string {
  switch (kind) {
    case 'timerange':
      return 'col-span-2 row-span-2'
    case 'yesno':
    case 'number':
      return 'col-span-2'
    case 'library':
      return 'col-span-3'
    case 'scale':
      return 'col-span-4'
    case 'text':
      return 'col-span-6'
    default:
      return 'col-span-6'
  }
}

function getPartSubtitle(part: Part): string {
  if (part.kind === 'scale') {
    const cfg = part.config as Partial<ScaleConfig> | undefined
    const disp = cfg?.display || 'slider'
    const div = disp === 'faces' ? 5 : cfg?.divisions ?? 10
    return `scale · ${disp} (${div})`
  }
  return part.kind
}

export const EditorPartTile: React.FC<EditorPartTileProps> = ({
  part,
  questionId,
  onSelect,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `part:${part.id}`,
    data: { type: 'part', partId: part.id, questionId },
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : 1,
  }

  const isCore = part.level === 'core'
  const spanClass = getBentoTileSpanClass(part.kind)

  return (
    <div
      ref={setNodeRef}
      id={`editor-part-tile-${part.id}`}
      style={style}
      className={`${spanClass} min-w-0 flex items-stretch rounded-[var(--radius-m)] border-2 border-dashed ${
        isCore
          ? 'border-[var(--color-accent)]/55 bg-[var(--color-accent)]/5'
          : 'border-[var(--color-line)] bg-[var(--color-bg)]/55'
      } transition-colors`}
    >
      {/* 6-dot drag handle */}
      <button
        type="button"
        data-icon-id="form_drag_reorder"
        aria-label={`Drag ${part.label}`}
        {...attributes}
        {...listeners}
        className="px-1.5 flex items-center justify-center text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] touch-none cursor-grab active:cursor-grabbing shrink-0"
      >
        <GripVertical size={14} />
      </button>

      {/* Tappable body to open Part Sheet */}
      <button
        type="button"
        onClick={() => onSelect(part.id)}
        className="flex-1 min-w-0 py-2 pr-2.5 text-left flex flex-col justify-between gap-1 active:scale-[0.98]"
      >
        <div className="flex items-start justify-between gap-1">
          <span
            className={`text-xs leading-tight break-words ${
              isCore
                ? 'font-semibold text-[var(--color-accent)]'
                : 'font-medium text-[var(--color-ink)]'
            }`}
          >
            {part.label}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-1">
          <span className="text-[10px] text-[var(--color-ink-soft)]">
            {getPartSubtitle(part)}
          </span>
          {part.gate && (
            <span className="inline-flex items-center gap-0.5 text-[9px] px-1.5 py-0.5 rounded-full bg-[var(--color-accent2)]/20 text-[var(--color-ink)] font-bold">
              <ShieldAlert size={9} />
              Gate
            </span>
          )}
          {part.showWhen && (
            <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink-soft)]">
              Cond
            </span>
          )}
        </div>
      </button>
    </div>
  )
}
