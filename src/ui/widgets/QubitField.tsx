import React from 'react'
import { Mic } from 'lucide-react'
import type {
  AnswerValue,
  Item,
  LibraryQubitConfig,
  LinkAnswerValue,
  MediaAnswerValue,
  MediaQubitConfig,
  NumberQubitConfig,
  Qubit,
  ScaleQubitConfig,
  TextQubitConfig,
  TimeQubitConfig,
} from '../../data/types'
import { deriveTimeValue, type TimeValue } from '../../core/timeValue'
import { formatTimeByPreference } from '../../core/settings'
import { useSetting } from '../hooks/useSetting'
import { YesNoWidget } from './YesNoWidget'
import { ScaleWidget } from './ScaleWidget'
import { NumberWidget } from './NumberWidget'
import { TextWidget } from './TextWidget'
import { LibraryWidget } from './LibraryWidget'
import { TimeRangeWidget } from './TimeRangeWidget'
import { LinkWidget } from './LinkWidget'
import { MediaWidget } from './MediaWidget'

interface QubitFieldProps {
  qubit: Qubit
  value: AnswerValue | undefined
  inheritedValue?: AnswerValue
  inheritedFromLabel?: string
  itemsById?: Map<string, Item>
  date?: string
  disabled?: boolean
  compact?: boolean
  isPulsing?: boolean
  onChange: (val: AnswerValue | undefined) => void
}

function formatInheritedPreview(
  qubit: Qubit,
  val: AnswerValue | undefined,
  itemsById: Map<string, Item> | undefined,
  timeFormat: '12h' | '24h'
): string | undefined {
  if (val === undefined || val === null) return undefined
  if (qubit.kind === 'yesno') return val ? 'Yes' : 'No'
  if (qubit.kind === 'number') {
    const unit = (qubit.config as NumberQubitConfig).unit
    return unit ? `${String(val)} ${unit}` : String(val)
  }
  if (qubit.kind === 'scale') return `${String(val)} / 10`
  if (qubit.kind === 'library') {
    const ids = Array.isArray(val) ? val : [String(val)]
    return ids.map((id) => itemsById?.get(String(id))?.name || String(id)).join(', ')
  }
  if (qubit.kind === 'time') {
    const derived = deriveTimeValue(val as TimeValue)
    if (derived.shape === 'point' && derived.pointClock) {
      return formatTimeByPreference(derived.pointClock, timeFormat)
    }
    const parts: string[] = []
    if (derived.start) parts.push(formatTimeByPreference(derived.start, timeFormat))
    if (derived.end) parts.push(formatTimeByPreference(derived.end, timeFormat))
    return parts.join(' - ') || undefined
  }
  if (qubit.kind === 'link') {
    const lv = val as LinkAnswerValue
    return lv.title || lv.url
  }
  return String(val)
}

export const QubitField: React.FC<QubitFieldProps> = ({
  qubit,
  value,
  inheritedValue,
  inheritedFromLabel,
  itemsById,
  date,
  disabled,
  compact,
  isPulsing,
  onChange,
}) => {
  const [timeFormat] = useSetting('timeFormat')
  const isCore = qubit.level === 'core'
  const showInherited = value === undefined && inheritedValue !== undefined
  const inheritedPreview = showInherited
    ? formatInheritedPreview(qubit, inheritedValue, itemsById, timeFormat)
    : undefined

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
        return (
          <TextWidget
            label={qubit.title}
            value={typeof value === 'string' ? value : undefined}
            multiline={cfg.multiline !== false}
            maxLength={cfg.maxLength}
            isCore={isCore}
            isPulsing={isPulsing}
            disabled={disabled}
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
            dimmedPlaceholder={inheritedPreview}
            onChange={(v) => onChange(v ?? undefined)}
          />
        )

      case 'library':
        return (
          <LibraryWidget
            label={qubit.title}
            value={Array.isArray(value) || typeof value === 'string' ? value : undefined}
            config={qubit.config as LibraryQubitConfig}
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
          />
        )

      case 'voice':
        return (
          <div className="h-full p-2.5 rounded-[var(--radius-m)] border-2 border-dashed border-[var(--color-line)] bg-[var(--color-bg)]/40 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[var(--color-ink)]">
              <Mic size={15} className="text-[var(--color-accent)] shrink-0" />
              <span
                className={`${isCore ? 'core-label-glow' : 'font-semibold'} ${
                  isPulsing ? 'core-label-nudge' : ''
                }`}
              >
                {qubit.title}
              </span>
            </div>
            <span className="text-[10px] text-[var(--color-ink-soft)] text-right">
              Placeholder until phase 2
            </span>
          </div>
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
      {showInherited && inheritedPreview && qubit.kind !== 'time' && (
        <p className="text-[10px] italic text-[var(--color-ink-soft)] px-1 break-words whitespace-normal">
          From {inheritedFromLabel}: {inheritedPreview}
        </p>
      )}
      <div className="flex-1 min-h-0">{renderControl()}</div>
    </div>
  )
}
