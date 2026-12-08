import React, { useMemo } from 'react'
import { ExternalLink, Lock } from 'lucide-react'
import type { Answer, Item, Part, Question } from '../../data/types'
import type { CalendarLayerOption, MonthCalendarCell } from '../../core/calendar'
import { DAY_RATING_LABELS, getColorSwatch } from '../../core/colors'
import type { CyclePhaseName } from '../../core/cycle'
import type { DayIdentifierToggles } from '../../core/settings'
import { formatDateForUser } from '../../core/settings'
import { getStickerById, type StickerItem } from '../../core/stickers'
import { ReadingPartValue } from '../reading/ReadingPartValue'

interface CalendarLayerDayPreviewProps {
  cell: MonthCalendarCell
  activeLayer: CalendarLayerOption
  questions: Question[]
  parts: Part[]
  dayAnswers: Answer[]
  itemsById: Map<string, Item>
  timeFormat: '12h' | '24h'
  dayIdentifiers: DayIdentifierToggles
  customStickers: StickerItem[]
  wordNameMap: Map<string, string>
  onOpenReadingView: (date: string, isClosed: boolean) => void
}

function getPhasePlainSummary(phase: CyclePhaseName): string {
  switch (phase) {
    case 'menstrual':
      return 'Period days when bleeding takes place and energy may be gentler.'
    case 'follicular':
      return 'Follicular phase after menstruation as estrogen gradually rises.'
    case 'ovulatory':
      return 'Ovulatory window around mid-cycle when ovulation typically occurs.'
    case 'luteal':
      return 'Luteal phase after ovulation leading up to the next cycle.'
    default:
      return ''
  }
}

export const CalendarLayerDayPreview: React.FC<CalendarLayerDayPreviewProps> = ({
  cell,
  activeLayer,
  questions,
  parts,
  dayAnswers,
  itemsById,
  timeFormat,
  dayIdentifiers,
  customStickers,
  wordNameMap,
  onOpenReadingView,
}) => {
  const { date, day, isClosedChapter } = cell

  const activeAnswers = useMemo(
    () =>
      dayAnswers.filter(
        (a) =>
          !a.deletedAt &&
          a.date === date &&
          a.value !== null &&
          a.value !== undefined &&
          (!Array.isArray(a.value) || a.value.length > 0) &&
          a.value !== ''
      ),
    [dayAnswers, date]
  )

  const questionById = useMemo(
    () => new Map(questions.map((q) => [q.id, q])),
    [questions]
  )

  // Identifier chips shared across identifier layers (Rating, Colour, Sticker)
  const sticker =
    dayIdentifiers.sticker && day?.stickerId
      ? getStickerById(day.stickerId, customStickers)
      : undefined
  const wordLabel =
    dayIdentifiers.word && day?.wordItemId ? wordNameMap.get(day.wordItemId) : undefined
  const colour =
    dayIdentifiers.colour && day?.colorKey ? getColorSwatch(day.colorKey) : undefined
  const ratingLabel = day?.dayRating ? DAY_RATING_LABELS[day.dayRating] : undefined

  // 1. Part layer: parent question + ALL answered parts & repeating sessions for that question
  const partLayerData = useMemo(() => {
    if (activeLayer.kind !== 'part' || !activeLayer.part) return null
    const parentQuestion = questionById.get(activeLayer.part.questionId)
    const questionId = parentQuestion?.id ?? activeLayer.part.questionId
    const questionParts = parts
      .filter((p) => !p.deletedAt && p.questionId === questionId)
      .sort((a, b) => a.order - b.order)
    const partIdSet = new Set(questionParts.map((p) => p.id))
    const matchingAnswers = activeAnswers.filter(
      (a) => a.questionId === questionId || partIdSet.has(a.partId)
    )

    const instances = Array.from(new Set(matchingAnswers.map((a) => a.instance ?? 0))).sort(
      (a, b) => a - b
    )

    const sessionBlocks = instances.map((inst) => {
      const itemsForInstance = questionParts
        .map((p) => {
          const ans = matchingAnswers.find((a) => a.partId === p.id && (a.instance ?? 0) === inst)
          return ans ? { part: p, value: ans.value } : null
        })
        .filter((x): x is { part: Part; value: Answer['value'] } => x !== null)
      return { instance: inst, items: itemsForInstance }
    }).filter((b) => b.items.length > 0)

    return {
      questionLabel: parentQuestion?.label ?? activeLayer.questionLabel ?? activeLayer.label,
      repeats: Boolean(parentQuestion?.repeats),
      sessionBlocks,
    }
  }, [activeLayer, questionById, parts, activeAnswers])

  // 2. Cycle phases layer: phase description + period-conditional (`cycleActive`) / `showOnCycle` answers
  const cycleLayerData = useMemo(() => {
    if (activeLayer.kind !== 'cycle') return null
    const cycleDisplay =
      cell.layerDisplay.kind === 'cycle' ? cell.layerDisplay : null
    const isPeriodDay = Boolean(cycleDisplay?.isPeriodDay)

    const partsById = new Map(parts.filter((p) => !p.deletedAt).map((p) => [p.id, p]))
    const cycleAnswers: Array<{ part: Part; value: Answer['value']; key: string }> = []

    for (const ans of activeAnswers) {
      const part = partsById.get(ans.partId)
      if (!part) continue
      const parentQ = questionById.get(part.questionId)
      const isPeriodConditional = Boolean(parentQ?.showWhen?.cycleActive)
      const isShowOnCycle = Boolean(part.showOnCycle)

      if (isPeriodDay ? isPeriodConditional || isShowOnCycle : isShowOnCycle) {
        cycleAnswers.push({
          part,
          value: ans.value,
          key: `${ans.id}_${ans.instance ?? 0}`,
        })
      }
    }

    return {
      cycleDisplay,
      isPeriodDay,
      cycleAnswers,
    }
  }, [activeLayer.kind, cell.layerDisplay, parts, activeAnswers, questionById])

  return (
    <div
      data-testid="calendar-layer-day-preview"
      data-preview-layer={activeLayer.kind}
      className="mt-2.5 p-3 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] space-y-2.5 animate-fadeIn"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center flex-wrap gap-1.5">
            <span className="text-[11px] font-extrabold text-[var(--color-accent)]">
              {formatDateForUser(date)}
            </span>
            {isClosedChapter && (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--color-ink-soft)]">
                <Lock size={10} /> Closed chapter
              </span>
            )}
          </div>
          {day?.title && (
            <p className="text-xs font-bold text-[var(--color-ink)] break-words">{day.title}</p>
          )}
        </div>

        <button
          type="button"
          onClick={() => onOpenReadingView(date, isClosedChapter)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-bold shrink-0 active:scale-95"
        >
          <span>Open</span>
          <ExternalLink size={12} />
        </button>
      </div>

      {/* Mode A: Identifier Layers (Day rating / Day colour / Sticker) */}
      {(activeLayer.kind === 'rating' ||
        activeLayer.kind === 'colour' ||
        activeLayer.kind === 'sticker') && (
        <div className="space-y-1.5">
          <div className="flex items-center flex-wrap gap-1.5">
            {sticker && (
              <img
                src={sticker.url}
                alt={sticker.name}
                className="w-8 h-8 object-contain rounded-lg bg-[var(--color-surface)] p-1 border border-[var(--color-line)]"
              />
            )}
            {ratingLabel && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)]">
                {day?.dayRating}/5 · {ratingLabel}
              </span>
            )}
            {colour && (
              <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)]">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: colour.hex }}
                />
                {colour.label}
              </span>
            )}
            {wordLabel && (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-accent)]/12 text-[var(--color-accent)]">
                {wordLabel}
              </span>
            )}
          </div>
          {!day && (
            <p className="text-xs text-[var(--color-ink-soft)]">No entry logged on this date.</p>
          )}
        </div>
      )}

      {/* Mode B: Specific Part Layer */}
      {partLayerData && (
        <div className="pt-1 border-t border-[var(--color-line)]/60 space-y-2">
          <p className="text-xs font-bold text-[var(--color-ink)]">{partLayerData.questionLabel}</p>
          {partLayerData.sessionBlocks.length === 0 ? (
            <p className="text-xs text-[var(--color-ink-soft)]">
              No answers recorded for this question on this date.
            </p>
          ) : (
            <div className="space-y-2">
              {partLayerData.sessionBlocks.map((block, idx) => (
                <div
                  key={block.instance}
                  className="rounded-[var(--radius-s)] bg-[var(--color-surface)] border border-[var(--color-line)] px-2.5 py-1.5 divide-y divide-[var(--color-line)]/50"
                >
                  {(partLayerData.repeats || partLayerData.sessionBlocks.length > 1) && (
                    <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] pb-1">
                      Session {idx + 1}
                    </p>
                  )}
                  {block.items.map(({ part, value }) => (
                    <ReadingPartValue
                      key={`${part.id}_${block.instance}`}
                      part={part}
                      value={value}
                      itemsById={itemsById}
                      timeFormat={timeFormat}
                    />
                  ))}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Mode C: Cycle Phases Layer */}
      {cycleLayerData && (
        <div className="pt-1 border-t border-[var(--color-line)]/60 space-y-2">
          {cycleLayerData.cycleDisplay ? (
            <div className="space-y-1">
              <div className="flex items-center flex-wrap gap-1.5">
                <span className="text-[11px] font-extrabold px-2 py-0.5 rounded-full bg-[var(--color-accent)]/15 text-[var(--color-accent)]">
                  {cycleLayerData.cycleDisplay.label}
                </span>
                <span className="text-[11px] font-bold text-[var(--color-ink)]">
                  Cycle day {cycleLayerData.cycleDisplay.cycleDay}
                </span>
              </div>
              <p className="text-[11px] text-[var(--color-ink-soft)] leading-snug">
                {getPhasePlainSummary(cycleLayerData.cycleDisplay.phase)}
              </p>
            </div>
          ) : (
            <p className="text-xs text-[var(--color-ink-soft)]">
              No cycle data recorded for this date yet.
            </p>
          )}

          {cycleLayerData.cycleAnswers.length > 0 && (
            <div className="rounded-[var(--radius-s)] bg-[var(--color-surface)] border border-[var(--color-line)] px-2.5 py-1.5 divide-y divide-[var(--color-line)]/50">
              {cycleLayerData.cycleAnswers.map(({ part, value, key }) => (
                <ReadingPartValue
                  key={key}
                  part={part}
                  value={value}
                  itemsById={itemsById}
                  timeFormat={timeFormat}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
