import React, { useMemo, useState, useCallback, useEffect } from 'react'
import {
  DndContext,
  DragOverlay,
  MouseSensor,
  TouchSensor,
  KeyboardSensor,
  pointerWithin,
  closestCorners,
  useSensor,
  useSensors,
  type CollisionDetection,
  type DragStartEvent,
} from '@dnd-kit/core'
import { SortableContext, verticalListSortingStrategy, sortableKeyboardCoordinates } from '@dnd-kit/sortable'
import { Plus, Check, X, GripVertical, Undo2, Redo2 } from 'lucide-react'
import { formatDateForUser } from '../../core/settings'
import type { Part } from '../../data/types'
import { useBackLayer } from '../hooks/useBackLayer'
import { useFormEditorDraft } from './useFormEditorDraft'
import { SectionTabBar } from './SectionTabBar'
import { EditorQuestionBox } from './EditorQuestionBox'
import { PartSheet } from './PartSheet'
import { QuestionSheet } from './QuestionSheet'
import { ChangeSummaryModal, UnsavedExitModal } from './ChangeSummaryModal'
import { FormImportExportControls } from './FormImportExportControls'
import { LibraryManagerModal } from './LibraryManagerModal'

interface FormEditorScreenProps {
  isOpen: boolean
  onClose: () => void
  onSaved?: () => void
}

export const FormEditorScreen: React.FC<FormEditorScreenProps> = ({
  isOpen,
  onClose,
  onSaved,
}) => {
  const editor = useFormEditorDraft(isOpen, onClose, onSaved)
  const [libraryManagerOpen, setLibraryManagerOpen] = useState(false)
  useBackLayer(isOpen, editor.handleRequestExit, { scrollLock: true })
  useBackLayer(Boolean(editor.editingPartId), () => editor.setEditingPartId(null))
  useBackLayer(Boolean(editor.editingQuestionId), () => editor.setEditingQuestionId(null))
  useBackLayer(libraryManagerOpen, () => {
    setLibraryManagerOpen(false)
    editor.reloadLibraries()
  }, { scrollLock: true })
  useBackLayer(Boolean(editor.pendingSubConfirm), () => editor.setPendingSubConfirm(null), {
    scrollLock: true,
  })
  const [activeDragInfo, setActiveDragInfo] = useState<{
    type: 'section-tab' | 'question' | 'part'
    label: string
  } | null>(null)

  const { canUndo, canRedo, undo, redo } = editor
  useEffect(() => {
    if (!isOpen) return
    const handleKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey)) return
      const tag = (e.target as HTMLElement | null)?.tagName
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return
      const key = e.key.toLowerCase()
      if (key === 'z' && !e.shiftKey) {
        if (canUndo) {
          e.preventDefault()
          undo()
        }
      } else if ((key === 'z' && e.shiftKey) || key === 'y') {
        if (canRedo) {
          e.preventDefault()
          redo()
        }
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => window.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, canUndo, canRedo, undo, redo])

  // Separate MouseSensor (distance threshold) & TouchSensor (hold threshold) so taps fire clicks cleanly
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  // Filter collisions strictly by active dragged type so tabs, nest targets, questions, and parts never fight
  const customCollisionDetection: CollisionDetection = useCallback((args) => {
    const activeType = args.active.data.current?.type as string | undefined
    const containers = args.droppableContainers.filter((container) => {
      const targetType = container.data.current?.type as string | undefined
      if (activeType === 'section-tab') return targetType === 'section-tab'
      if (activeType === 'part') return targetType === 'part' || targetType === 'question'
      if (activeType === 'question') {
        return (
          targetType === 'section-tab' ||
          targetType === 'nest-into' ||
          targetType === 'question'
        )
      }
      return true
    })

    const filteredArgs = { ...args, droppableContainers: containers }
    const pointerHits = pointerWithin(filteredArgs)

    if (pointerHits.length > 0) {
      if (activeType === 'question') {
        const hitTab = pointerHits.find(
          (h) => h.data?.droppableContainer?.data?.current?.type === 'section-tab'
        )
        if (hitTab) return [hitTab]
        const hitNest = pointerHits.find(
          (h) => h.data?.droppableContainer?.data?.current?.type === 'nest-into'
        )
        if (hitNest) return [hitNest]
      }
      return pointerHits
    }

    return closestCorners(filteredArgs)
  }, [])

  const partsByQuestion = useMemo(() => {
    const map: Record<string, Part[]> = {}
    for (const p of editor.draft.parts) {
      if (!map[p.questionId]) map[p.questionId] = []
      map[p.questionId].push(p)
    }
    return map
  }, [editor.draft.parts])

  if (!isOpen) return null

  const activeSection =
    editor.draft.sections.find((s) => s.id === editor.activeSectionId) ||
    editor.draft.sections[0] ||
    null

  const topQuestionsInSection = activeSection
    ? editor.draft.questions
        .filter((q) => q.sectionId === activeSection.id && !q.parentId)
        .sort((a, b) => a.order - b.order)
    : []

  const editingPart = editor.editingPartId
    ? editor.draft.parts.find((p) => p.id === editor.editingPartId) || null
    : null
  const editingPartQuestion = editingPart
    ? editor.draft.questions.find((q) => q.id === editingPart.questionId) || null
    : null
  const editingPartIdx =
    editingPart && editingPartQuestion
      ? Math.max(
          0,
          (partsByQuestion[editingPartQuestion.id] || [])
            .slice()
            .sort((a, b) => a.order - b.order)
            .findIndex((p) => p.id === editingPart.id)
        ) + 1
      : 1

  const editingPartHasOtherCore = Boolean(
    editingPart &&
      editingPartQuestion &&
      editor.draft.parts.some(
        (p) =>
          p.id !== editingPart.id &&
          p.level === 'core' &&
          (p.questionId === editingPartQuestion.id ||
            editor.draft.questions.some(
              (subQ) => subQ.parentId === editingPartQuestion.id && subQ.id === p.questionId
            ))
      )
  )

  const editingQuestion = editor.editingQuestionId
    ? editor.draft.questions.find((q) => q.id === editor.editingQuestionId) || null
    : null

  const pendingSubChild = editor.pendingSubConfirm
    ? editor.draft.questions.find((q) => q.id === editor.pendingSubConfirm?.childId) || null
    : null
  const pendingSubParent = editor.pendingSubConfirm
    ? editor.draft.questions.find((q) => q.id === editor.pendingSubConfirm?.parentId) || null
    : null

  const hasTrayOpen = Boolean((editingPart && editingPartQuestion) || editingQuestion)

  const handleDragStart = (event: DragStartEvent) => {
    const data = event.active.data.current as
      | { type?: 'section-tab'; sectionId?: string }
      | { type?: 'question'; questionId?: string }
      | { type?: 'part'; partId?: string }
      | undefined
    if (!data?.type) return
    if (data.type === 'section-tab') {
      const sec = editor.draft.sections.find((s) => s.id === data.sectionId)
      if (sec) setActiveDragInfo({ type: 'section-tab', label: sec.name })
    } else if (data.type === 'question') {
      const q = editor.draft.questions.find((x) => x.id === data.questionId)
      if (q) setActiveDragInfo({ type: 'question', label: q.label })
    } else if (data.type === 'part') {
      const p = editor.draft.parts.find((x) => x.id === data.partId)
      if (p) setActiveDragInfo({ type: 'part', label: p.label })
    }
  }

  return (
    <div className="fixed inset-0 z-40 bg-[var(--color-bg)] flex justify-center">
      <div className="w-full max-w-[440px] h-full bg-[var(--color-bg)] flex flex-col relative">
        {/* Top Bar with Import / Export */}
        <header className="bg-[var(--color-surface)] border-b-2 border-[var(--color-line)] px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between gap-2 shrink-0">
          <div className="min-w-0">
            <h1 className="text-base font-bold text-[var(--color-ink)] break-words">Edit form</h1>
            <p className="text-[11px] text-[var(--color-ink-soft)] break-words">
              Changes apply from {formatDateForUser(editor.effectiveDate)}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-icon-id="form_undo"
              onClick={editor.undo}
              disabled={!editor.canUndo}
              aria-label="Undo"
              title="Undo"
              className="p-1.5 rounded-[var(--radius-s)] border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] disabled:opacity-35 active:scale-95"
            >
              <Undo2 size={14} />
            </button>
            <button
              type="button"
              data-icon-id="form_redo"
              onClick={editor.redo}
              disabled={!editor.canRedo}
              aria-label="Redo"
              title="Redo"
              className="p-1.5 rounded-[var(--radius-s)] border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] disabled:opacity-35 active:scale-95"
            >
              <Redo2 size={14} />
            </button>
            <FormImportExportControls
              effectiveDate={editor.effectiveDate}
              onNotice={editor.setNotice}
              onImported={(msg) => {
                editor.setNotice(msg)
                editor.loadDraftFromDb()
              }}
            />
          </div>
        </header>

        {/* Inline Notice Banner */}
        {editor.notice && (
          <div className="px-4 py-2 bg-[var(--color-accent)]/12 border-b border-[var(--color-accent)]/30 flex items-center justify-between gap-2 text-xs font-medium text-[var(--color-accent)] shrink-0">
            <span>{editor.notice}</span>
            <button
              type="button"
              data-icon-id="dismiss_banner"
              onClick={() => editor.setNotice(null)}
              className="p-0.5 shrink-0"
              aria-label="Dismiss notice"
            >
              <X size={14} />
            </button>
          </div>
        )}

        <DndContext
          sensors={sensors}
          collisionDetection={customCollisionDetection}
          onDragStart={handleDragStart}
          onDragOver={editor.handleDragOver}
          onDragEnd={(ev) => {
            setActiveDragInfo(null)
            editor.handleDragEnd(ev)
          }}
          onDragCancel={() => setActiveDragInfo(null)}
        >
          {/* Horizontally Scrollable Section Tabs */}
          <SectionTabBar
            sections={editor.draft.sections}
            activeSectionId={activeSection?.id || ''}
            highlightedSectionId={editor.hoveredSectionId}
            effectiveDate={editor.effectiveDate}
            onSelectSection={editor.setActiveSectionId}
            onAddSection={editor.addSection}
            onRenameSection={editor.renameSection}
            onDeleteSection={editor.deleteSection}
          />

          {/* Scrollable Active Section Canvas (extra bottom clearance while tray is open) */}
          <main
            className={`flex-1 overflow-y-auto p-3.5 space-y-3 ${
              hasTrayOpen ? 'pb-[42vh]' : 'pb-6'
            }`}
          >
            {editor.loading ? (
              <div className="py-16 text-center text-xs text-[var(--color-ink-soft)]">
                Loading form...
              </div>
            ) : !activeSection ? (
              <div className="p-6 text-center text-xs text-[var(--color-ink-soft)]">
                Add a section tab above to begin building your form.
              </div>
            ) : (
              <>
                <SortableContext
                  items={topQuestionsInSection.map((q) => `q:${q.id}`)}
                  strategy={verticalListSortingStrategy}
                >
                  <div className="space-y-3">
                    {topQuestionsInSection.map((q) => {
                      const subQs = editor.draft.questions
                        .filter((sq) => sq.parentId === q.id)
                        .sort((a, b) => a.order - b.order)
                      return (
                        <EditorQuestionBox
                          key={q.id}
                          question={q}
                          allSections={editor.draft.sections}
                          sectionQuestions={topQuestionsInSection}
                          subQuestions={subQs}
                          partsByQuestion={partsByQuestion}
                          highlightNestId={editor.hoveredNestId}
                          onEditQuestion={editor.setEditingQuestionId}
                          onEditPart={editor.setEditingPartId}
                          onAddPart={editor.addPart}
                          onAddSubQuestion={editor.addSubQuestion}
                          onMoveQuestionToSection={editor.moveQuestionToSection}
                          onRequestMakeSubQuestion={editor.requestMakeSubQuestion}
                          onLiftSubQuestionOut={editor.liftSubQuestionOut}
                        />
                      )
                    })}
                  </div>
                </SortableContext>

                <button
                  type="button"
                  onClick={() => editor.addQuestion(activeSection.id)}
                  className="w-full py-3 rounded-[var(--radius-m)] border-2 border-dashed border-[var(--color-line)] hover:border-[var(--color-accent)] text-xs font-bold text-[var(--color-accent)] flex items-center justify-center gap-1.5 active:scale-[0.99]"
                >
                  <Plus size={15} />
                  <span>Add question</span>
                </button>
              </>
            )}
          </main>

          <DragOverlay>
            {activeDragInfo && (
              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold shadow-lg opacity-95 pointer-events-none">
                <GripVertical size={13} />
                <span className="truncate max-w-[200px]">{activeDragInfo.label}</span>
              </div>
            )}
          </DragOverlay>
        </DndContext>

        {/* Bottom Bar: Only Save & Exit */}
        <footer className="px-3 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] bg-[var(--color-surface)] border-t-2 border-[var(--color-line)] flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={editor.handleRequestExit}
            className="flex-1 py-2.5 rounded-[var(--radius-pill)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-ink)] active:scale-95"
          >
            Exit
          </button>

          <button
            type="button"
            onClick={editor.handleRequestSave}
            className={`flex-1 py-2.5 rounded-[var(--radius-pill)] text-xs font-bold flex items-center justify-center gap-1 active:scale-95 ${
              editor.diff.hasChanges
                ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] sticker-button'
                : 'bg-[var(--color-line)] text-[var(--color-ink-soft)]'
            }`}
          >
            <Check size={15} />
            <span>Save</span>
          </button>
        </footer>

        {/* Unobtrusive 1/3-height Part Settings Tray */}
        <PartSheet
          isOpen={Boolean(editingPart && editingPartQuestion)}
          part={editingPart}
          partNumberInQuestion={editingPartIdx}
          question={editingPartQuestion}
          hasOtherCorePartsInQuestion={editingPartHasOtherCore}
          candidateShowWhenParts={editor.draft.parts.filter((p) => p.id !== editingPart?.id)}
          libraries={editor.libraries}
          itemsByLibrary={editor.itemsByLibrary}
          cycleModuleEnabled={editor.cycleModuleEnabled}
          trackingExtrasEnabled={editor.trackingExtrasEnabled}
          onOpenLibraryManager={() => setLibraryManagerOpen(true)}
          onCreateLibrary={editor.createLibrary}
          onChange={editor.updatePartLive}
          onDelete={editor.deletePartFromDraft}
          onClose={() => editor.setEditingPartId(null)}
        />

        {/* Unobtrusive 1/3-height Question Settings Tray */}
        <QuestionSheet
          isOpen={Boolean(editingQuestion)}
          question={editingQuestion}
          candidateShowWhenParts={editor.draft.parts.filter(
            (p) => p.questionId !== editingQuestion?.id
          )}
          libraries={editor.libraries}
          itemsByLibrary={editor.itemsByLibrary}
          cycleModuleEnabled={editor.cycleModuleEnabled}
          onChange={editor.updateQuestionLive}
          onBulkUpdateParts={editor.bulkUpdateQuestionParts}
          onDelete={editor.deleteQuestionFromDraft}
          onClose={() => editor.setEditingQuestionId(null)}
        />

        {/* Library Manager Shortcut */}
        <LibraryManagerModal
          isOpen={libraryManagerOpen}
          onClose={() => {
            setLibraryManagerOpen(false)
            editor.reloadLibraries()
          }}
          onUpdated={editor.reloadLibraries}
        />

        {/* Make Sub-Question Confirmation */}
        {editor.pendingSubConfirm && pendingSubChild && pendingSubParent && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
            <div className="w-full max-w-xs bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] p-4 space-y-3 shadow-xl">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">
                Make it a sub-question?
              </h3>
              <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
                Move <strong className="text-[var(--color-ink)]">"{pendingSubChild.label}"</strong> inside{' '}
                <strong className="text-[var(--color-ink)]">"{pendingSubParent.label}"</strong>? It will appear as a nested box and follow its parent's visibility and gate.
              </p>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => editor.setPendingSubConfirm(null)}
                  className="flex-1 py-2 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={editor.confirmMakeSubQuestion}
                  className="flex-1 py-2 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
                >
                  Make sub-question
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Save Diff Summary */}
        <ChangeSummaryModal
          isOpen={editor.saveSummaryOpen}
          diff={editor.diff}
          isSaving={editor.isSaving}
          onConfirmSave={editor.handleConfirmSave}
          onCancel={() => editor.setSaveSummaryOpen(false)}
        />

        {/* Unsaved Changes Exit Guard */}
        <UnsavedExitModal
          isOpen={editor.exitGuardOpen}
          onDiscardExit={() => {
            editor.setExitGuardOpen(false)
            onClose()
          }}
          onKeepEditing={() => editor.setExitGuardOpen(false)}
        />
      </div>
    </div>
  )
}
