import React from 'react'
import { Droplets } from 'lucide-react'
import type { Section, Question, Part, Answer, AnswerValue } from '../../data/types'
import type { ChapterBounds } from '../../core/formEngine'
import { QuestionBox } from './QuestionBox'

export interface VisibleSectionGroup {
  id: string
  name: string
  questions: Question[]
}

interface FormBentoGridProps {
  sections: Section[]
  questions: Question[]
  parts: Part[]
  visibleSectionGroups: VisibleSectionGroup[]
  activeSectionId: string | null
  onSelectSection: (sectionId: string) => void
  currentAnswerArray: Answer[]
  answersMap: Record<string, Record<number, AnswerValue>>
  repeatingSessions: Record<string, number[]>
  activeSessionIndex: Record<string, number>
  setActiveSessionIndex: React.Dispatch<React.SetStateAction<Record<string, number>>>
  date: string
  cycleActive: boolean
  chapterBounds?: ChapterBounds
  timeFormat: '12h' | '24h'
  isReadOnly: boolean
  showCycleChip: boolean
  overlappingQuestionIds: Set<string>
  pulsingPartId: string | null
  onAnswerChange: (partId: string, instance: number, val: AnswerValue) => void
  onAddSession: (qId: string) => void
  onRemoveSession: (qId: string, inst: number) => void
  onStartCycle: () => Promise<void>
}

export const FormBentoGrid: React.FC<FormBentoGridProps> = ({
  sections,
  questions,
  parts,
  visibleSectionGroups,
  activeSectionId,
  onSelectSection,
  currentAnswerArray,
  answersMap,
  repeatingSessions,
  activeSessionIndex,
  setActiveSessionIndex,
  date,
  cycleActive,
  chapterBounds,
  timeFormat,
  isReadOnly,
  showCycleChip,
  overlappingQuestionIds,
  pulsingPartId,
  onAnswerChange,
  onAddSession,
  onRemoveSession,
  onStartCycle,
}) => {
  const snapshot = { sections, questions, parts }
  const activeGroup =
    visibleSectionGroups.find((g) => g.id === activeSectionId) || visibleSectionGroups[0] || null

  const renderQuestion = (q: Question) => (
    <QuestionBox
      key={q.id}
      question={q}
      snapshot={snapshot}
      currentAnswerArray={currentAnswerArray}
      answersMap={answersMap}
      sessions={q.repeats ? repeatingSessions[q.id] || [0] : [0]}
      activeSessionDot={activeSessionIndex[q.id] ?? 0}
      onSessionDotChange={(idx) =>
        setActiveSessionIndex((prev) => (prev[q.id] === idx ? prev : { ...prev, [q.id]: idx }))
      }
      date={date}
      cycleActive={cycleActive}
      chapterBounds={chapterBounds}
      timeFormat={timeFormat}
      isReadOnly={isReadOnly}
      hasOverlap={overlappingQuestionIds.has(q.id)}
      pulsingPartId={pulsingPartId}
      onAnswerChange={onAnswerChange}
      onAddSession={onAddSession}
      onRemoveSession={onRemoveSession}
    />
  )

  return (
    <div className="space-y-3">
      {/* Tappable Section Tabs */}
      {visibleSectionGroups.length > 0 && (
        <div
          role="tablist"
          aria-label="Form sections"
          className="flex items-center gap-1.5 overflow-x-auto pb-1 -mx-0.5 px-0.5"
        >
          {visibleSectionGroups.map((group) => {
            const isActive = group.id === activeGroup?.id
            return (
              <button
                key={group.id}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onSelectSection(group.id)}
                className={`px-3 py-1.5 rounded-[var(--radius-pill)] text-xs font-semibold whitespace-nowrap shrink-0 transition-all active:scale-95 ${
                  isActive
                    ? 'bg-[var(--color-accent)] text-white shadow-xs'
                    : 'bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                }`}
              >
                {group.name}
              </button>
            )
          })}
        </div>
      )}

      {/* Active Section Questions */}
      {activeGroup ? (
        <div className="space-y-2.5">{activeGroup.questions.map(renderQuestion)}</div>
      ) : (
        <div className="p-6 text-center text-xs text-[var(--color-ink-soft)] rounded-[var(--radius-m)] border border-dashed border-[var(--color-line)]">
          No questions scheduled for this day.
        </div>
      )}

      {showCycleChip && !cycleActive && !isReadOnly && (
        <div className="flex justify-end pt-1">
          <button
            type="button"
            onClick={onStartCycle}
            className="flex items-center space-x-1 px-3 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[11px] font-semibold active:scale-95 shadow-xs"
          >
            <Droplets size={12} className="text-rose-500" />
            <span>Forgot to log period start?</span>
          </button>
        </div>
      )}
    </div>
  )
}
