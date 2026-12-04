import React from 'react'
import { Plus, Trash2, AlertTriangle } from 'lucide-react'
import type { Question, Answer, AnswerValue } from '../../data/types'
import {
  isQuestionVisible,
  isPartReachable,
  type FormSnapshot,
  type ChapterBounds,
} from '../../core/formEngine'
import { YesNoWidget } from '../widgets/YesNoWidget'
import { FormPartTile } from './FormPartTile'
import { getQuestionIconComponent } from '../../core/questionIcons'

interface QuestionBoxProps {
  question: Question
  snapshot: FormSnapshot
  currentAnswerArray: Answer[]
  answersMap: Record<string, Record<number, AnswerValue>>
  sessions: number[]
  activeSessionDot: number
  onSessionDotChange: (idx: number) => void
  date: string
  chapterId?: string
  cycleActive: boolean
  chapterBounds?: ChapterBounds
  timeFormat: '12h' | '24h'
  isReadOnly: boolean
  hasOverlap: boolean
  pulsingPartId: string | null
  onAnswerChange: (partId: string, instance: number, val: AnswerValue) => void
  onAddSession: (qId: string) => void
  onRemoveSession: (qId: string, inst: number) => void
}

export const QuestionBox: React.FC<QuestionBoxProps> = ({
  question,
  snapshot,
  currentAnswerArray,
  answersMap,
  sessions,
  activeSessionDot,
  onSessionDotChange,
  date,
  chapterId,
  cycleActive,
  chapterBounds,
  timeFormat,
  isReadOnly,
  hasOverlap,
  pulsingPartId,
  onAnswerChange,
  onAddSession,
  onRemoveSession,
}) => {
  const qParts = snapshot.parts
    .filter((p) => p.questionId === question.id)
    .sort((a, b) => a.order - b.order)
  const gatePart = qParts.find((p) => p.gate)
  const gateValue = answersMap[gatePart?.id || '']?.[0]
  const isGateOn = gateValue === true

  const subQuestions = snapshot.questions
    .filter((sq) => sq.parentId === question.id)
    .sort((a, b) => a.order - b.order)
  const QuestionIcon = getQuestionIconComponent(question.icon)

  return (
    <div
      id={`question-${question.id}`}
      className="sticker-card p-3 space-y-2.5 min-w-0 overflow-hidden"
    >
      {/* Compact question header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          {QuestionIcon && (
            <QuestionIcon size={14} className="text-[var(--color-accent)] shrink-0" />
          )}
          <h4 className="font-bold text-xs text-[var(--color-ink)] break-words">{question.label}</h4>
        </div>

        {question.repeats && (!gatePart || isGateOn) && !isReadOnly && (
          <button
            type="button"
            onClick={() => onAddSession(question.id)}
            className="flex items-center space-x-1 px-2.5 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[11px] font-bold text-[var(--color-accent)] hover:border-[var(--color-accent)] active:scale-95 shrink-0"
          >
            <Plus size={11} />
            <span>Add Session</span>
          </button>
        )}
      </div>

      {hasOverlap && (
        <div className="flex items-center space-x-1.5 p-2 rounded-lg bg-[var(--color-warn)]/15 border border-[var(--color-warn)] text-[var(--color-ink)] text-[11px]">
          <AlertTriangle size={13} className="text-[var(--color-warn)] shrink-0" />
          <span>Note: Time ranges for this question overlap.</span>
        </div>
      )}

      {/* Gate part if present */}
      {gatePart && (
        <div id={`part-tile-${gatePart.id}`}>
          <YesNoWidget
            isGate
            label={gatePart.label}
            value={typeof gateValue === 'boolean' ? gateValue : undefined}
            isCore={gatePart.level === 'core'}
            isPulsing={pulsingPartId === gatePart.id}
            disabled={isReadOnly}
            onChange={(val) => onAnswerChange(gatePart.id, 0, val ?? false)}
          />
        </div>
      )}

      {/* Bento grid sessions */}
      {(!gatePart || isGateOn) && (
        <div className="space-y-1.5 min-w-0">
          <div
            onScroll={(e) => {
              if (!question.repeats || sessions.length <= 1) return
              const el = e.currentTarget
              const width = el.clientWidth || 1
              const idx = Math.min(
                sessions.length - 1,
                Math.max(0, Math.round(el.scrollLeft / width))
              )
              if (activeSessionDot !== idx) onSessionDotChange(idx)
            }}
            className="flex flex-row w-full overflow-x-auto snap-x snap-mandatory gap-3 pb-1 scrollbar-thin"
          >
            {sessions.map((instance, sIdx) => {
              const reachableParts = qParts.filter(
                (p) =>
                  !p.gate &&
                  isPartReachable(p, snapshot, currentAnswerArray, date, cycleActive, instance, chapterBounds)
              )

              const visibleSubs = subQuestions.filter((sq) =>
                isQuestionVisible(
                  sq,
                  snapshot,
                  currentAnswerArray,
                  date,
                  cycleActive,
                  instance,
                  new Set(),
                  chapterBounds
                )
              )

              return (
                <div
                  key={instance}
                  className={
                    question.repeats && sessions.length > 1
                      ? 'w-full flex-none min-w-0 snap-center overflow-hidden p-2.5 bg-[var(--color-bg)]/60 rounded-[var(--radius-m)] border border-[var(--color-line)] space-y-2.5'
                      : 'w-full min-w-0 space-y-2.5'
                  }
                >
                  {question.repeats && sessions.length > 1 && (
                    <div className="flex items-center justify-between pb-1 border-b border-[var(--color-line)]">
                      <span className="w-5 h-5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[10px] font-extrabold text-[var(--color-accent)] flex items-center justify-center">
                        {sIdx + 1}
                      </span>
                      <span className="text-[10px] text-[var(--color-ink-soft)] font-medium">
                        Session {sIdx + 1} of {sessions.length}
                      </span>
                      {!isReadOnly && (
                        <button
                          type="button"
                          data-icon-id="form_delete_item"
                          aria-label="Remove session"
                          onClick={() => onRemoveSession(question.id, instance)}
                          className="text-[var(--color-danger)] opacity-80 hover:opacity-100 p-0.5 active:scale-90"
                          title="Remove session"
                        >
                          <Trash2 size={12} />
                        </button>
                      )}
                    </div>
                  )}

                  {reachableParts.length > 0 && (
                    <div className="grid grid-cols-6 grid-flow-dense gap-2">
                      {reachableParts.map((p) => (
                        <FormPartTile
                          key={p.id}
                          part={p}
                          value={answersMap[p.id]?.[instance]}
                          date={date}
                          chapterId={chapterId}
                          questionLabel={question.label}
                          timeFormat={timeFormat}
                          isReadOnly={isReadOnly}
                          isPulsing={pulsingPartId === p.id}
                          onChange={(val) => onAnswerChange(p.id, instance, val)}
                        />
                      ))}
                    </div>
                  )}

                  {/* Nested sub-question boxes */}
                  {visibleSubs.map((sq) => {
                    const sqParts = snapshot.parts
                      .filter((p) => p.questionId === sq.id)
                      .sort((a, b) => a.order - b.order)
                    const sqGate = sqParts.find((p) => p.gate)
                    const sqGateVal = answersMap[sqGate?.id || '']?.[instance]
                    const sqGateOn = sqGateVal === true
                    const sqReachable = sqParts.filter(
                      (p) =>
                        !p.gate &&
                        isPartReachable(
                          p,
                          snapshot,
                          currentAnswerArray,
                          date,
                          cycleActive,
                          instance,
                          chapterBounds
                        )
                    )

                    return (
                      <div
                        key={sq.id}
                        className="mt-1.5 p-2.5 rounded-[var(--radius-m)] border border-dashed border-[var(--color-line)] bg-[var(--color-bg)]/50 space-y-2"
                      >
                        <span className="text-[11px] font-bold text-[var(--color-ink)] block">
                          {sq.label}
                        </span>

                        {sqGate && (
                          <div id={`part-tile-${sqGate.id}`}>
                            <YesNoWidget
                              isGate
                              label={sqGate.label}
                              value={typeof sqGateVal === 'boolean' ? sqGateVal : undefined}
                              isCore={sqGate.level === 'core'}
                              isPulsing={pulsingPartId === sqGate.id}
                              disabled={isReadOnly}
                              onChange={(val) => onAnswerChange(sqGate.id, instance, val ?? false)}
                            />
                          </div>
                        )}

                        {(!sqGate || sqGateOn) && sqReachable.length > 0 && (
                          <div className="grid grid-cols-6 grid-flow-dense gap-2">
                            {sqReachable.map((sp) => (
                              <FormPartTile
                                key={sp.id}
                                part={sp}
                                value={answersMap[sp.id]?.[instance]}
                                date={date}
                                chapterId={chapterId}
                                questionLabel={sq.label}
                                timeFormat={timeFormat}
                                isReadOnly={isReadOnly}
                                isPulsing={pulsingPartId === sp.id}
                                onChange={(val) => onAnswerChange(sp.id, instance, val)}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    )
                  })}
                </div>
              )
            })}
          </div>

          {question.repeats && sessions.length > 1 && (
            <div className="flex items-center justify-center space-x-1.5 pt-0.5">
              {sessions.map((_, dotIdx) => (
                <span
                  key={dotIdx}
                  className={`h-1.5 rounded-full transition-all ${
                    activeSessionDot === dotIdx
                      ? 'w-4 bg-[var(--color-accent)]'
                      : 'w-1.5 bg-[var(--color-accent)]/35'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
