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
import { YesNoWidget } from './YesNoWidget'
import { ChoiceWidget } from './ChoiceWidget'
import { ScaleWidget } from './ScaleWidget'
import { NumberWidget } from './NumberWidget'
import { TextWidget, type TextFieldTaggingProps } from './TextWidget'
import { LibraryWidget } from './LibraryWidget'
import { TimeRangeWidget } from './TimeRangeWidget'
import { LinkWidget } from './LinkWidget'
import { MediaWidget } from './MediaWidget'
import { VoiceWidget } from './VoiceWidget'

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
          <YesNoWidget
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
          <ChoiceWidget
            label={qubit.title}
            config={qubit.config as ChoiceQubitConfig}
            value={Array.isArray(value) ? value : undefined}
            isCore={isCore}
            isPulsing={isPulsing}
            disabled={disabled}
            onChange={(v) => onChange(v)}
          />
        )

      case 'scale':
        return (
          <ScaleWidget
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
          <NumberWidget
            label={qubit.title}
            value={typeof value === 'number' ? value : undefined}
            config={qubit.config as NumberQubitConfig}
            isCore={isCore}
            isPulsing={isPulsing}
            disabled={disabled}
            onChange={(v) => onChange(v)}
          />
        )

      case 'text': {
        const cfg = qubit.config as TextQubitConfig
        const allowTagging = cfg.tags !== false && (textTagging?.allowTagging ?? Boolean(textTagging))
        return (
          <TextWidget
            label={qubit.title}
            value={typeof value === 'string' ? value : undefined}
            multiline={cfg.multiline !== false}
            maxLength={cfg.maxLength}
            isCore={isCore}
            isPulsing={isPulsing}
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
          <TimeRangeWidget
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
          <LibraryWidget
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
          <MediaWidget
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
          <VoiceWidget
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
          <LinkWidget
            label={qubit.title}
            value={(value as LinkAnswerValue | undefined) ?? undefined}
            isCore={isCore}
            isPulsing={isPulsing}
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
