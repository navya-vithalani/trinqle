import React, { useEffect, useRef, useState } from 'react'
import { useDroppable, useDndContext } from '@dnd-kit/core'
import { SortableContext, rectSortingStrategy, useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { GripVertical, Plus, MoreVertical, Repeat, CornerDownRight, ArrowUpRight } from 'lucide-react'
import type { Section, Question, Part } from '../../data/types'
import { EditorPartTile } from './EditorPartTile'

interface EditorQuestionBoxProps {
  question: Question
  isSubQuestion?: boolean
  allSections: Section[]
  sectionQuestions: Question[]
  subQuestions: Question[]
  partsByQuestion: Record<string, Part[]>
  highlightNestId: string | null
  onEditQuestion: (questionId: string) => void
  onEditPart: (partId: string) => void
  onAddPart: (questionId: string) => void
  onAddSubQuestion: (parentQuestionId: string) => void
  onMoveQuestionToSection: (questionId: string, targetSectionId: string) => void
  onRequestMakeSubQuestion: (childId: string, parentId: string) => void
  onLiftSubQuestionOut: (subQuestionId: string) => void
}

export const EditorQuestionBox: React.FC<EditorQuestionBoxProps> = ({
  question,
  isSubQuestion = false,
  allSections,
  sectionQuestions,
  subQuestions,
  partsByQuestion,
  highlightNestId,
  onEditQuestion,
  onEditPart,
  onAddPart,
  onAddSubQuestion,
  onMoveQuestionToSection,
  onRequestMakeSubQuestion,
  onLiftSubQuestionOut,
}) => {
  const [addMenuOpen, setAddMenuOpen] = useState(false)
  const [moreMenuOpen, setMoreMenuOpen] = useState(false)
  const menuContainerRef = useRef<HTMLDivElement>(null)
  const { active } = useDndContext()

  useEffect(() => {
    if (!addMenuOpen && !moreMenuOpen) return
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (menuContainerRef.current && !menuContainerRef.current.contains(e.target as Node)) {
        setAddMenuOpen(false)
        setMoreMenuOpen(false)
      }
    }
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setAddMenuOpen(false)
        setMoreMenuOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    document.addEventListener('touchstart', handleOutside)
    window.addEventListener('keydown', handleKey)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      document.removeEventListener('touchstart', handleOutside)
      window.removeEventListener('keydown', handleKey)
    }
  }, [addMenuOpen, moreMenuOpen])

  const activeData = active?.data.current as
    | { type?: string; questionId?: string; isSub?: boolean }
    | undefined
  const isDraggingOtherTopQuestion =
    !isSubQuestion &&
    activeData?.type === 'question' &&
    !activeData?.isSub &&
    activeData?.questionId !== question.id

  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `q:${question.id}`,
    data: {
      type: 'question',
      questionId: question.id,
      sectionId: question.sectionId,
      isSub: isSubQuestion,
    },
  })

  // Dedicated droppable target so dropping another question into a top-level question prompts "Make it a sub-question?"
  const { setNodeRef: setNestRef } = useDroppable({
    id: `nest:${question.id}`,
    disabled: isSubQuestion,
    data: { type: 'nest-into', questionId: question.id },
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
  }

  const qParts = (partsByQuestion[question.id] || []).slice().sort((a, b) => a.order - b.order)
  const canAcceptSubQuestion = !isSubQuestion
  const otherTopLevelTargets = sectionQuestions.filter(
    (other) => other.id !== question.id && !other.parentId
  )
  const isNestHighlighted = highlightNestId === question.id

  return (
    <div
      ref={setNodeRef}
      id={`editor-question-box-${question.id}`}
      style={style}
      className={
        isSubQuestion
          ? 'mt-2 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)]/75 p-2.5 space-y-2'
          : `sticker-card p-3 space-y-2.5 ${
              isNestHighlighted ? 'ring-2 ring-[var(--color-accent)]' : ''
            }`
      }
    >
      {/* Question Header */}
      <div ref={menuContainerRef} className="flex items-center justify-between gap-2 relative">
        <div className="flex items-center gap-1.5 min-w-0 flex-1">
          <button
            type="button"
            data-icon-id="form_drag_reorder"
            aria-label={`Drag question ${question.label}`}
            {...attributes}
            {...listeners}
            className="p-1 text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] touch-none cursor-grab active:cursor-grabbing shrink-0"
          >
            <GripVertical size={15} />
          </button>

          <button
            type="button"
            onClick={() => onEditQuestion(question.id)}
            className="text-left min-w-0 flex-1 group touch-manipulation"
          >
            <div className="flex items-center gap-1.5">
              {isSubQuestion && (
                <CornerDownRight size={12} className="text-[var(--color-accent)] shrink-0" />
              )}
              <span className="text-xs font-bold text-[var(--color-ink)] group-hover:text-[var(--color-accent)] break-words min-w-0">
                {question.label}
              </span>
              {question.repeats && (
                <span
                  title="Repeating sessions"
                  className="inline-flex items-center gap-0.5 text-[10px] px-1.5 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)] shrink-0"
                >
                  <Repeat size={10} />
                </span>
              )}
              {question.showWhen && (
                <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)] shrink-0">
                  Cond
                </span>
              )}
            </div>
          </button>
        </div>

        {/* Small "+" menu ("Add a part" / "Add a sub-question") & "..." Move menu */}
        <div className="flex items-center gap-1 shrink-0">
          {canAcceptSubQuestion ? (
            <button
              type="button"
              data-icon-id="form_add_section"
              onClick={() => {
                setMoreMenuOpen(false)
                setAddMenuOpen((v) => !v)
              }}
              aria-label={`Add to ${question.label}`}
              className="p-1 rounded-full text-[var(--color-accent)] hover:bg-[var(--color-bg)] active:scale-95"
            >
              <Plus size={15} />
            </button>
          ) : (
            <button
              type="button"
              data-icon-id="form_add_section"
              onClick={() => onAddPart(question.id)}
              aria-label={`Add part to ${question.label}`}
              className="p-1 rounded-full text-[var(--color-accent)] hover:bg-[var(--color-bg)] active:scale-95"
            >
              <Plus size={14} />
            </button>
          )}

          <button
            type="button"
            data-icon-id="form_question_options"
            onClick={() => {
              setAddMenuOpen(false)
              setMoreMenuOpen((v) => !v)
            }}
            aria-label={`Options for ${question.label}`}
            className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-bg)] active:scale-95"
          >
            <MoreVertical size={15} />
          </button>
        </div>

        {addMenuOpen && (
          <div className="absolute right-7 top-8 z-30 w-44 rounded-[var(--radius-m)] bg-[var(--color-surface)] border-2 border-[var(--color-line)] shadow-lg py-1 text-xs">
            <button
              type="button"
              onClick={() => {
                setAddMenuOpen(false)
                onAddPart(question.id)
              }}
              className="w-full text-left px-3 py-2 hover:bg-[var(--color-bg)] font-medium text-[var(--color-ink)]"
            >
              Add a part
            </button>
            <button
              type="button"
              onClick={() => {
                setAddMenuOpen(false)
                onAddSubQuestion(question.id)
              }}
              className="w-full text-left px-3 py-2 hover:bg-[var(--color-bg)] font-medium text-[var(--color-ink)]"
            >
              Add a sub-question
            </button>
          </div>
        )}

        {moreMenuOpen && (
          <div className="absolute right-0 top-8 z-30 w-52 rounded-[var(--radius-m)] bg-[var(--color-surface)] border-2 border-[var(--color-line)] shadow-lg py-1 text-xs max-h-64 overflow-y-auto">
            <button
              type="button"
              onClick={() => {
                setMoreMenuOpen(false)
                onEditQuestion(question.id)
              }}
              className="w-full text-left px-3 py-2 hover:bg-[var(--color-bg)] font-semibold text-[var(--color-accent)]"
            >
              Edit question settings
            </button>

            {isSubQuestion && (
              <button
                type="button"
                onClick={() => {
                  setMoreMenuOpen(false)
                  onLiftSubQuestionOut(question.id)
                }}
                className="w-full text-left px-3 py-2 hover:bg-[var(--color-bg)] text-[var(--color-ink)] flex items-center gap-1.5"
              >
                <ArrowUpRight size={12} />
                <span>Lift to standalone question</span>
              </button>
            )}

            {!isSubQuestion && allSections.filter((s) => s.id !== question.sectionId).length > 0 && (
              <div className="border-t border-[var(--color-line)]/60 mt-1 pt-1">
                <div className="px-3 py-1 text-[10px] font-bold uppercase text-[var(--color-ink-soft)]">
                  Move to section...
                </div>
                {allSections
                  .filter((s) => s.id !== question.sectionId)
                  .map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setMoreMenuOpen(false)
                        onMoveQuestionToSection(question.id, s.id)
                      }}
                      className="w-full text-left px-3 py-1.5 hover:bg-[var(--color-bg)] text-[var(--color-ink)] truncate"
                    >
                      {s.name}
                    </button>
                  ))}
              </div>
            )}

            {!isSubQuestion && subQuestions.length === 0 && otherTopLevelTargets.length > 0 && (
              <div className="border-t border-[var(--color-line)]/60 mt-1 pt-1">
                <div className="px-3 py-1 text-[10px] font-bold uppercase text-[var(--color-ink-soft)]">
                  Nest inside question...
                </div>
                {otherTopLevelTargets.map((targetQ) => (
                  <button
                    key={targetQ.id}
                    type="button"
                    onClick={() => {
                      setMoreMenuOpen(false)
                      onRequestMakeSubQuestion(question.id, targetQ.id)
                    }}
                    className="w-full text-left px-3 py-1.5 hover:bg-[var(--color-bg)] text-[var(--color-ink)] truncate"
                  >
                    {targetQ.label}
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Clear drop-into-question banner shown only while dragging another top-level question */}
      {isDraggingOtherTopQuestion && (
        <div
          ref={setNestRef}
          className={`rounded-[var(--radius-s)] border-2 border-dashed px-3 py-2 text-center text-[11px] font-semibold transition-colors ${
            isNestHighlighted
              ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 text-[var(--color-accent)]'
              : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
          }`}
        >
          Drop here to nest as sub-question
        </div>
      )}

      {/* Parts in 6-column Bento Grid */}
      <div className="grid grid-cols-6 gap-2 grid-flow-dense">
        <SortableContext
          items={qParts.map((p) => `part:${p.id}`)}
          strategy={rectSortingStrategy}
        >
          {qParts.map((p) => (
            <EditorPartTile
              key={p.id}
              part={p}
              questionId={question.id}
              onSelect={onEditPart}
            />
          ))}
        </SortableContext>

        <button
          type="button"
          onClick={() => onAddPart(question.id)}
          className="col-span-2 min-h-[48px] rounded-[var(--radius-m)] border-2 border-dashed border-[var(--color-line)] hover:border-[var(--color-accent)] text-[11px] font-semibold text-[var(--color-accent)] flex items-center justify-center gap-1 px-2 active:scale-95"
        >
          <Plus size={13} />
          <span>Add part</span>
        </button>
      </div>

      {/* Nested Sub-Questions */}
      {subQuestions.length > 0 && (
        <div className="space-y-2 pt-1">
          {subQuestions.map((subQ) => (
            <EditorQuestionBox
              key={subQ.id}
              question={subQ}
              isSubQuestion={true}
              allSections={allSections}
              sectionQuestions={sectionQuestions}
              subQuestions={[]}
              partsByQuestion={partsByQuestion}
              highlightNestId={null}
              onEditQuestion={onEditQuestion}
              onEditPart={onEditPart}
              onAddPart={onAddPart}
              onAddSubQuestion={onAddSubQuestion}
              onMoveQuestionToSection={onMoveQuestionToSection}
              onRequestMakeSubQuestion={onRequestMakeSubQuestion}
              onLiftSubQuestionOut={onLiftSubQuestionOut}
            />
          ))}
        </div>
      )}
    </div>
  )
}
