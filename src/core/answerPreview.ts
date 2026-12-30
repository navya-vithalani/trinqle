import type { AnswerValue, Item, MediaAnswerValue, Qubit } from '../data/types'
import { resolveYesNoDefaultBoolean } from '../data/types'
import { resolveChoiceSelection } from './choice'
import { formatTimeByPreference } from './settings'
import { formatTimeValueDisplay, type TimeValue } from './timeValue'

export interface FormatAnswerPreviewOptions {
  qubit: Qubit
  value: AnswerValue | undefined
  itemsById: Map<string, Item>
  timeFormat: '12h' | '24h'
  isSaved?: boolean
  includeUnit?: boolean
  scaleDelimiter?: string
  emptyText?: string
}

export interface FormattedAnswerPreview {
  text: string
  isDefaultValue?: boolean
  isDefaultNo?: boolean
  isDefaultYes?: boolean
}

function isMediaAnswerValue(value: unknown): value is MediaAnswerValue {
  return (
    typeof value === 'object' &&
    value !== null &&
    'mediaIds' in value &&
    Array.isArray((value as MediaAnswerValue).mediaIds)
  )
}

/**
 * Shared human-readable preview formatter for saved/draft qubit answers across
 * Day Review, Entries Viewer, and Trinket History (handling voice, media, link,
 * time, library, and default unanswered Yes/No states without `[object Object]`).
 */
export function formatAnswerPreview(opts: FormatAnswerPreviewOptions): FormattedAnswerPreview {
  const {
    qubit,
    value,
    itemsById,
    timeFormat,
    isSaved = false,
    includeUnit = true,
    scaleDelimiter = ' / ',
    emptyText = '',
  } = opts

  if (value === undefined || value === null) {
    if (isSaved && qubit.kind === 'yesno') {
      const defBool = resolveYesNoDefaultBoolean(qubit.config)
      if (defBool === false) {
        return { text: 'No (unanswered)', isDefaultValue: true, isDefaultNo: true }
      }
      if (defBool === true) {
        return { text: 'Yes (unanswered)', isDefaultValue: true, isDefaultYes: true }
      }
    }
    return { text: emptyText }
  }

  if (qubit.kind === 'yesno') {
    return { text: value ? 'Yes' : 'No' }
  }

  if (qubit.kind === 'choice') {
    const sel = resolveChoiceSelection(qubit, value)
    return { text: sel ? sel.text : emptyText }
  }

  if (qubit.kind === 'scale') {
    return { text: `${String(value)}${scaleDelimiter}10` }
  }

  if (qubit.kind === 'number') {
    const unit = includeUnit ? (qubit.config as { unit?: string }).unit : undefined
    return { text: unit ? `${String(value)} ${unit}` : String(value) }
  }

  if (qubit.kind === 'library') {
    const ids = Array.isArray(value) ? value : [String(value)]
    const resolved = ids
      .map((id) => {
        const item = itemsById.get(String(id))
        if (!item) return String(id)
        return item.retired ? `${item.name} (retired)` : item.name
      })
      .join(', ')
    return { text: resolved || emptyText }
  }

  if (qubit.kind === 'time') {
    const formatted = formatTimeValueDisplay(value as TimeValue, timeFormat)
    return { text: formatted || emptyText }
  }

  if (qubit.kind === 'voice') {
    const count = isMediaAnswerValue(value) ? value.mediaIds.length : 0
    if (count === 0) return { text: emptyText }
    return { text: `${count} voice clip${count === 1 ? '' : 's'}` }
  }

  if (qubit.kind === 'media') {
    const count = isMediaAnswerValue(value) ? value.mediaIds.length : 0
    if (count === 0) return { text: emptyText }
    return { text: `${count} media item${count === 1 ? '' : 's'}` }
  }

  if (qubit.kind === 'link' && typeof value === 'object' && 'url' in value) {
    const link = value as { url: string; title?: string }
    return { text: link.title || link.url || emptyText }
  }

  if (typeof value === 'object') {
    if (isMediaAnswerValue(value)) {
      const count = value.mediaIds.length
      return { text: count > 0 ? `${count} attachment${count === 1 ? '' : 's'}` : emptyText }
    }
    return { text: emptyText }
  }

  return { text: String(value) }
}

/**
 * Formats an epoch timestamp to the user's preferred 12h/24h clock string.
 */
export function formatEpochClockTime(epochMs: number, timeFormat: '12h' | '24h'): string {
  const d = new Date(epochMs)
  const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  return formatTimeByPreference(hhmm, timeFormat)
}
