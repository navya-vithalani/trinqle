import React, { useState } from 'react'
import { BookmarkCheck, BookmarkPlus } from 'lucide-react'
import type {
  Part,
  AnswerValue,
  ScaleConfig,
  NumberConfig,
  TextConfig,
  TimeRangeConfig,
  LibraryConfig,
  TimeRangeValue,
} from '../../data/types'
import { LIMITS } from '../../core/limits'
import { addAnswerToReflections } from '../../core/book'
import { YesNoWidget } from '../widgets/YesNoWidget'
import { ScaleWidget } from '../widgets/ScaleWidget'
import { NumberWidget } from '../widgets/NumberWidget'
import { TextWidget } from '../widgets/TextWidget'
import { TimeRangeWidget } from '../widgets/TimeRangeWidget'
import { LibraryWidget } from '../widgets/LibraryWidget'

/**
 * Returns Tailwind 6-column Bento grid span classes for each part kind:
 * - timerange: tall (1/3 width, 2 rows)
 * - yesno, number: small (1/3 width)
 * - scale: medium (2/3 width)
 * - library: half (1/2 width)
 * - text: wide (full width)
 */
function getBentoSpanClass(kind: Part['kind']): string {
  switch (kind) {
    case 'timerange':
      return 'col-span-2 row-span-2'
    case 'yesno':
    case 'number':
      return 'col-span-2'
    case 'scale':
      return 'col-span-4'
    case 'library':
      return 'col-span-3'
    case 'text':
      return 'col-span-6'
  }
}

interface FormPartTileProps {
  part: Part
  value: AnswerValue | undefined
  date: string
  chapterId?: string
  questionLabel?: string
  timeFormat: '12h' | '24h'
  isReadOnly: boolean
  isPulsing: boolean
  onChange: (val: AnswerValue) => void
}

export const FormPartTile: React.FC<FormPartTileProps> = ({
  part,
  value,
  date,
  chapterId,
  questionLabel,
  timeFormat,
  isReadOnly,
  isPulsing,
  onChange,
}) => {
  const [addedToRefl, setAddedToRefl] = useState(false)
  const isCore = part.level === 'core'
  const spanClass = getBentoSpanClass(part.kind)

  return (
    <div id={`part-tile-${part.id}`} className={`${spanClass} min-w-0`}>
      {part.kind === 'yesno' && (
        <YesNoWidget
          label={part.label}
          value={typeof value === 'boolean' ? value : undefined}
          isCore={isCore}
          isPulsing={isPulsing}
          disabled={isReadOnly}
          onChange={(v) => onChange(v ?? false)}
        />
      )}
      {part.kind === 'scale' && (
        <ScaleWidget
          label={part.label}
          value={typeof value === 'number' ? value : undefined}
          isCore={isCore}
          isPulsing={isPulsing}
          disabled={isReadOnly}
          config={part.config as ScaleConfig | undefined}
          onChange={onChange}
        />
      )}
      {part.kind === 'number' && (
        <NumberWidget
          label={part.label}
          value={typeof value === 'number' ? value : undefined}
          isCore={isCore}
          isPulsing={isPulsing}
          disabled={isReadOnly}
          config={part.config as NumberConfig | undefined}
          onChange={onChange}
        />
      )}
      {part.kind === 'text' && (() => {
        const isLong = Boolean((part.config as Partial<TextConfig> | undefined)?.multiline)
        const textStr = typeof value === 'string' ? value : ''
        return (
          <div className="space-y-1">
            <TextWidget
              label={part.label}
              value={textStr}
              isCore={isCore}
              isPulsing={isPulsing}
              multiline={isLong}
              maxLength={isLong ? LIMITS.LONG_TEXT : LIMITS.SHORT_TEXT}
              disabled={isReadOnly}
              onChange={(nextVal) => {
                setAddedToRefl(false)
                onChange(nextVal)
              }}
            />
            {!isReadOnly && chapterId && textStr.trim().length > 0 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  data-icon-id="form_add_to_reflections"
                  aria-label={addedToRefl ? 'Added to reflections' : 'Add to reflections'}
                  title={addedToRefl ? 'Added to reflections' : 'Add to reflections'}
                  aria-pressed={addedToRefl}
                  onClick={async () => {
                    await addAnswerToReflections({
                      chapterId,
                      date,
                      partId: part.id,
                      questionLabel: questionLabel || part.label,
                      answerText: textStr,
                    })
                    setAddedToRefl(true)
                  }}
                  className={`p-1.5 rounded-xl border transition-colors ${
                    addedToRefl
                      ? 'bg-[var(--color-accent)]/15 border-[var(--color-accent)] text-[var(--color-accent)]'
                      : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  {addedToRefl ? <BookmarkCheck size={12} /> : <BookmarkPlus size={12} />}
                </button>
              </div>
            )}
          </div>
        )
      })()}
      {part.kind === 'timerange' && (
        <TimeRangeWidget
          label={part.label}
          value={value as TimeRangeValue | undefined}
          date={date}
          timeFormat={timeFormat}
          isCore={isCore}
          isPulsing={isPulsing}
          snapMinutes={(part.config as Partial<TimeRangeConfig> | undefined)?.snapMinutes ?? 5}
          disabled={isReadOnly}
          onChange={onChange}
        />
      )}
      {part.kind === 'library' && (
        <LibraryWidget
          label={part.label}
          value={value as string | string[] | undefined}
          isCore={isCore}
          isPulsing={isPulsing}
          disabled={isReadOnly}
          config={part.config as LibraryConfig | undefined}
          onChange={onChange}
        />
      )}
    </div>
  )
}
