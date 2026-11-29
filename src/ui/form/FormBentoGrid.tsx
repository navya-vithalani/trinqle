import React from 'react'
import { Droplets } from 'lucide-react'
import type { Section, Question, Part, Answer, AnswerValue } from '../../data/types'
import { isQuestionVisible, type ChapterBounds } from '../../core/formEngine'
import { QuestionBox } from './QuestionBox'

interface FormBentoGridProps {
  sections: Section[]
  questions: Question[]
  parts: Part[]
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
  const sortedSections = [...sections].sort((a, b) => a.order - b.order)

  const visibleTopQuestions = questions
    .filter(
      (q) =>
        !q.parentId &&
        isQuestionVisible(q, snapshot, currentAnswerArray, date, cycleActive, 0, new Set(), chapterBounds)
    )
    .sort((a, b) => a.order - b.order)

  const sectionOrder = new Map(sortedSections.map((s) => [s.id, s]))
  const grouped = sortedSections
    .map((sec) => ({
      section: sec,
      qs: visibleTopQuestions.filter((q) => q.sectionId === sec.id),
    }))
    .filter((g) => g.qs.length > 0)

  const orphanQs = visibleTopQuestions.filter((q) => !sectionOrder.has(q.sectionId))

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
      {grouped.map(({ section, qs }) => (
        <div key={section.id} className="space-y-2">
          <div className="flex items-center gap-2 px-1">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)]">
              {section.name}
            </span>
            <div className="h-[1px] flex-1 bg-[var(--color-line)]" />
          </div>
          <div className="space-y-2.5">{qs.map(renderQuestion)}</div>
        </div>
      ))}

      {orphanQs.length > 0 && <div className="space-y-2.5">{orphanQs.map(renderQuestion)}</div>}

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
