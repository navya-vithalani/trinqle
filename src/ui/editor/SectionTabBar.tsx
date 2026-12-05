import React, { useState } from 'react'
import { SortableContext, horizontalListSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Plus, Pencil, Trash2, Check, X } from 'lucide-react'
import type { Section } from '../../data/types'
import { formatDateForUser } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'

interface SortableTabProps {
  section: Section
  isActive: boolean
  isDropTarget: boolean
  onTap: () => void
}

const SortableSectionTab: React.FC<SortableTabProps> = ({
  section,
  isActive,
  isDropTarget,
  onTap,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `sec:${section.id}`,
    data: { type: 'section-tab', sectionId: section.id },
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.6 : 1,
  }

  return (
    <button
      ref={setNodeRef}
      style={style}
      type="button"
      aria-selected={isActive}
      onClick={onTap}
      {...attributes}
      {...listeners}
      role="tab"
      className={`touch-manipulation inline-flex items-center gap-1 px-3 py-1.5 rounded-[var(--radius-pill)] text-xs font-semibold whitespace-nowrap shrink-0 transition-colors active:scale-95 ${
        isDropTarget
          ? 'bg-[var(--color-success)] text-[var(--color-on-accent,white)] ring-2 ring-[var(--color-success)]/45'
          : isActive
            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] shadow-xs'
            : 'bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
      }`}
    >
      <span>{section.name}</span>
      {isActive && <Pencil size={10} className="opacity-80 shrink-0" />}
    </button>
  )
}

interface SectionTabBarProps {
  sections: Section[]
  activeSectionId: string
  highlightedSectionId: string | null
  effectiveDate: string
  onSelectSection: (sectionId: string) => void
  onAddSection: (name: string) => void
  onRenameSection: (sectionId: string, name: string) => void
  onDeleteSection: (sectionId: string) => void
}

export const SectionTabBar: React.FC<SectionTabBarProps> = ({
  sections,
  activeSectionId,
  highlightedSectionId,
  effectiveDate,
  onSelectSection,
  onAddSection,
  onRenameSection,
  onDeleteSection,
}) => {
  const [sectionSheetOpen, setSectionSheetOpen] = useState(false)
  const [renameDraft, setRenameDraft] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [isAdding, setIsAdding] = useState(false)
  const [newSectionName, setNewSectionName] = useState('')
  useBackLayer(sectionSheetOpen, () => setSectionSheetOpen(false), { scrollLock: true })

  const activeSection = sections.find((s) => s.id === activeSectionId) || null

  const handleTabTap = (sec: Section) => {
    if (sec.id === activeSectionId) {
      setRenameDraft(sec.name)
      setConfirmDelete(false)
      setSectionSheetOpen(true)
    } else {
      onSelectSection(sec.id)
    }
  }

  const submitAddSection = () => {
    const trimmed = newSectionName.trim()
    if (!trimmed) return
    onAddSection(trimmed)
    setNewSectionName('')
    setIsAdding(false)
  }

  return (
    <div className="border-b border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 shrink-0">
      <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5" role="tablist">
        <SortableContext
          items={sections.map((s) => `sec:${s.id}`)}
          strategy={horizontalListSortingStrategy}
        >
          {sections.map((sec) => (
            <SortableSectionTab
              key={sec.id}
              section={sec}
              isActive={sec.id === activeSectionId}
              isDropTarget={highlightedSectionId === sec.id}
              onTap={() => handleTabTap(sec)}
            />
          ))}
        </SortableContext>

        {isAdding ? (
          <div className="flex items-center gap-1 shrink-0">
            <input
              type="text"
              value={newSectionName}
              onChange={(e) => setNewSectionName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') submitAddSection()
                if (e.key === 'Escape') setIsAdding(false)
              }}
              placeholder="Section name"
              autoFocus
              className="w-28 px-2.5 py-1 text-xs rounded-[var(--radius-pill)] bg-[var(--color-bg)] border border-[var(--color-accent)] text-[var(--color-ink)] focus:outline-none"
            />
            <button
              type="button"
              data-icon-id="form_add_section"
              onClick={submitAddSection}
              aria-label="Create section"
              className="p-1.5 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)]"
            >
              <Check size={12} />
            </button>
            <button
              type="button"
              data-icon-id="form_cancel_action"
              onClick={() => setIsAdding(false)}
              aria-label="Cancel add section"
              className="p-1.5 rounded-full text-[var(--color-ink-soft)]"
            >
              <X size={12} />
            </button>
          </div>
        ) : (
          <button
            type="button"
            data-icon-id="form_add_section"
            onClick={() => setIsAdding(true)}
            aria-label="Add section"
            className="p-1.5 rounded-full border border-dashed border-[var(--color-line)] text-[var(--color-accent)] hover:border-[var(--color-accent)] shrink-0 active:scale-95"
          >
            <Plus size={14} />
          </button>
        )}
      </div>

      {/* Inline rename / delete sheet when tapping the active tab */}
      {sectionSheetOpen && activeSection && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs">
          <div className="w-full max-w-xs bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] p-4 space-y-3 shadow-xl">
            <div className="flex items-center justify-between">
              <span className="text-xs font-bold text-[var(--color-ink)]">
                Section: {activeSection.name}
              </span>
              <button
                type="button"
                data-icon-id="modal_close"
                onClick={() => setSectionSheetOpen(false)}
                aria-label="Close section options"
                className="p-1 text-[var(--color-ink-soft)]"
              >
                <X size={16} />
              </button>
            </div>

            {confirmDelete ? (
              <div className="space-y-2.5">
                <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
                  Delete <strong className="text-[var(--color-ink)]">{activeSection.name}</strong> and all questions and parts inside it from {formatDateForUser(effectiveDate)} onward? Past logged days keep their answers.
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="flex-1 py-2 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onDeleteSection(activeSection.id)
                      setSectionSheetOpen(false)
                    }}
                    className="flex-1 py-2 rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-accent,white)] text-xs font-bold"
                  >
                    Delete section
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="space-y-1">
                  <label className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
                    Rename section
                  </label>
                  <input
                    type="text"
                    value={renameDraft}
                    onChange={(e) => setRenameDraft(e.target.value)}
                    className="w-full px-3 py-2 text-xs rounded-[var(--radius-s)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink)]"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    disabled={sections.length <= 1}
                    onClick={() => setConfirmDelete(true)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-[var(--radius-pill)] border border-[var(--color-danger)]/45 text-[var(--color-danger)] text-xs font-semibold disabled:opacity-40"
                  >
                    <Trash2 size={13} />
                    <span>Delete</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const trimmed = renameDraft.trim()
                      if (trimmed) onRenameSection(activeSection.id, trimmed)
                      setSectionSheetOpen(false)
                    }}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
                  >
                    <Check size={12} />
                    <span>Apply</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
