import React from 'react'
import type {
  AnswerValue,
  ChoiceQubitConfig,
  LibraryQubitConfig,
  LinkAnswerValue,
  MediaAnswerValue,
  MediaQubitConfig,
  NumberQubitConfig,
  Qubit,
  ScaleQubitConfig,
  TextQubitConfig,
  TimeQubitConfig,
  VoiceQubitConfig,
} from '../../data/types'
import type { TimeValue } from '../../core/timeValue'
import { YesNoQubit } from './YesNoQubit'
import { ChoiceQubit } from './ChoiceQubit'
import { ScaleQubit } from './ScaleQubit'
import { NumberQubit } from './NumberQubit'
import { TextQubit, type TextFieldTaggingProps } from './TextQubit'
import { LibraryQubit } from './LibraryQubit'
import { TimeRangeQubit } from './TimeRangeQubit'
import { LinkQubit } from './LinkQubit'
import { MediaQubit } from './MediaQubit'
import { VoiceQubit } from './VoiceQubit'

interface QubitFieldProps {
  qubit: Qubit
  value: AnswerValue | undefined
  date?: string
  disabled?: boolean
  compact?: boolean
  isPulsing?: boolean
  textTagging?: Omit<TextFieldTaggingProps, 'allowTagging'> & { allowTagging?: boolean }
  onChange: (val: AnswerValue | undefined) => void
}

export const QubitField: React.FC<QubitFieldProps> = ({
  qubit,
  value,
  date,
  disabled,
  compact,
  isPulsing,
  textTagging,
  onChange,
}) => {
  const isCore = qubit.level === 'core'

  const renderControl = () => {
    switch (qubit.kind) {
      case 'yesno':
        return (
          <YesNoQubit
            label={qubit.title}
            value={typeof value === 'boolean' ? value : undefined}
            isCore={isCore}
            isPulsing={isPulsing}
            disabled={disabled}
            onChange={(v) => onChange(v)}
          />
        )

      case 'choice':
        return (
          <ChoiceQubit
            label={qubit.title}
            config={qubit.config as ChoiceQubitConfig}
            value={Array.isArray(value) ? value : undefined}
            isCore={isCore}
            isPulsing={isPulsing}
            compact={compact}
            disabled={disabled}
            onChange={(v) => onChange(v)}
          />
        )

      case 'scale':
        return (
          <ScaleQubit
            label={qubit.title}
            compact={compact}
            value={typeof value === 'number' ? value : undefined}
            config={qubit.config as ScaleQubitConfig}
            isCore={isCore}
            isPulsing={isPulsing}
            disabled={disabled}
            onChange={(v) => onChange(v)}
          />
        )

      case 'number':
        return (
          <NumberQubit
            label={qubit.title}
            value={typeof value === 'number' ? value : undefined}
            config={qubit.config as NumberQubitConfig}
            isCore={isCore}
            isPulsing={isPulsing}
            compact={compact}
            disabled={disabled}
            onChange={(v) => onChange(v)}
          />
        )

      case 'text': {
        const cfg = qubit.config as TextQubitConfig
        const allowTagging = cfg.tags !== false && (textTagging?.allowTagging ?? Boolean(textTagging))
        return (
          <TextQubit
            label={qubit.title}
            value={typeof value === 'string' ? value : undefined}
            multiline={cfg.multiline !== false}
            maxLength={cfg.maxLength}
            isCore={isCore}
            isPulsing={isPulsing}
            compact={compact}
            disabled={disabled}
            tagging={
              textTagging
                ? {
                    ...textTagging,
                    allowTagging,
                  }
                : undefined
            }
            onChange={(v) => onChange(v.trim().length > 0 ? v : undefined)}
          />
        )
      }

      case 'time':
        return (
          <TimeRangeQubit
            label={qubit.title}
            value={(value as TimeValue | undefined) ?? undefined}
            config={qubit.config as TimeQubitConfig}
            date={date}
            isCore={isCore}
            isPulsing={isPulsing}
            disabled={disabled}
            onChange={(v) => onChange(v ?? undefined)}
          />
        )

      case 'library':
        return (
          <LibraryQubit
            label={qubit.title}
            value={Array.isArray(value) || typeof value === 'string' ? value : undefined}
            config={qubit.config as LibraryQubitConfig}
            entryDate={date}
            isCore={isCore}
            isPulsing={isPulsing}
            disabled={disabled}
            onChange={(ids) => onChange(ids.length > 0 ? ids : undefined)}
          />
        )

      case 'media':
        return (
          <MediaQubit
            label={qubit.title}
            value={(value as MediaAnswerValue | undefined) ?? undefined}
            config={qubit.config as MediaQubitConfig}
            isCore={isCore}
            isPulsing={isPulsing}
            disabled={disabled}
            onChange={(v) => onChange(v)}
          />
        )

      case 'voice':
        return (
          <VoiceQubit
            label={qubit.title}
            value={(value as MediaAnswerValue | undefined) ?? undefined}
            config={qubit.config as VoiceQubitConfig}
            isCore={isCore}
            isPulsing={isPulsing}
            disabled={disabled}
            onChange={(v) => onChange(v)}
          />
        )

      case 'link':
        return (
          <LinkQubit
            label={qubit.title}
            value={(value as LinkAnswerValue | undefined) ?? undefined}
            isCore={isCore}
            isPulsing={isPulsing}
            compact={compact}
            disabled={disabled}
            onChange={(v) => onChange(v)}
          />
        )
    }
  }

  return (
    <div className="h-full flex flex-col gap-1 min-w-0">
      <div className="flex-1 min-h-0">{renderControl()}</div>
    </div>
  )
}
