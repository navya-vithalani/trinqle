import type {
  Answer,
  AnswerValue,
  DraftSpanItem,
  EntryLabelMeta,
  EntryLabelValue,
  MediaAnswerValue,
  Qubit,
  Trinket,
} from '../data/types'
import { isQubitVisible, type ShowWhenContext } from './showWhen'
import { deriveTimeValue, type TimeValue } from './timeValue'
import { isChoiceAnswerFilled } from './choice'

export interface EntryDraftNode {
  localId: string
  entryId?: string
  trinketId: string
  starred: boolean
  labelText: string
  labelItemId: string
  labelMeta?: EntryLabelMeta
  answers: Record<string, AnswerValue>
  stagedSpansBySource?: Record<string, DraftSpanItem[]>
  linksToAdd: Array<{
    targetEntryId: string
    label?: string
    sourceType?: 'answer' | 'entryLabel'
    sourceId?: string
    range?: { start: number; end: number }
    quote?: string
  }>
  linksToRemove?: string[]
  deleted?: boolean
  children: EntryDraftNode[]
}

export function getVisibleQubitsForNode(params: {
  node: EntryDraftNode
  currentQubits: Qubit[]
  showWhenCtx: ShowWhenContext
  date: string
}): Qubit[] {
  const { node, currentQubits, showWhenCtx, date } = params
  const virtualAnswers: Answer[] = currentQubits
    .map((q) => {
      const val = node.answers[q.id]
      if (val === undefined) return null
      return {
        id: q.id,
        entryId: node.entryId ?? node.localId,
        trinketId: node.trinketId,
        qubitId: q.id,
        date,
        value: val,
        createdAt: 0,
        updatedAt: 0,
      }
    })
    .filter((a): a is Answer => a !== null)

  return currentQubits.filter((q) =>
    isQubitVisible(q, {
      ...showWhenCtx,
      answers: virtualAnswers,
    })
  )
}

export interface EntryValidationIssue {
  fieldKind: 'label' | 'qubit'
  qubitId?: string
  message: string
}

/**
 * Returns true when an answer value is considered empty/unanswered for a Qubit.
 * Missing is never coerced to zero; boolean `false` counts as answered for yes/no.
 */
export function isAnswerMissingForQubit(
  qubit: Qubit,
  value: AnswerValue | undefined
): boolean {
  if (value === undefined || value === null) return true

  switch (qubit.kind) {
    case 'yesno':
      return typeof value !== 'boolean'
    case 'choice':
      return !isChoiceAnswerFilled(value)
    case 'scale':
    case 'number':
      return typeof value !== 'number' || Number.isNaN(value)
    case 'text':
      return typeof value !== 'string' || value.trim().length === 0
    case 'library':
      return Array.isArray(value)
        ? value.length === 0
        : typeof value !== 'string' || value.trim().length === 0
    case 'time':
      return deriveTimeValue(value as TimeValue).shape === 'empty'
    case 'media':
    case 'voice': {
      if (typeof value === 'string') return value.trim().length === 0
      const mv = value as MediaAnswerValue
      return typeof mv !== 'object' || !Array.isArray(mv.mediaIds) || mv.mediaIds.length === 0
    }
    case 'link': {
      if (typeof value !== 'object' || !('url' in value)) return true
      return !String(value.url ?? '').trim()
    }
    default:
      return false
  }
}

export function isEntryLabelMissing(
  trinket: Trinket,
  label: EntryLabelValue | undefined
): boolean {
  if (trinket.label.mode === 'text') {
    return !(label && 'text' in label && label.text.trim().length > 0)
  }
  if (trinket.label.mode === 'library') {
    return !(label && 'itemId' in label && label.itemId.trim().length > 0)
  }
  return false
}

export function validateEntryFields(params: {
  trinket: Trinket
  visibleQubits: Qubit[]
  label?: EntryLabelValue
  answers: Record<string, AnswerValue>
}): EntryValidationIssue | null {
  const { trinket, visibleQubits, label, answers } = params

  if (isEntryLabelMissing(trinket, label)) {
    return {
      fieldKind: 'label',
      message: `Please fill in the label for "${trinket.title}".`,
    }
  }

  for (const q of visibleQubits) {
    if (q.level !== 'core') continue

    if (q.kind === 'choice') {
      if (!isChoiceAnswerFilled(answers[q.id])) {
        return {
          fieldKind: 'qubit',
          qubitId: q.id,
          message: `Please select an option for "${q.title}" in "${trinket.title}".`,
        }
      }
      continue
    }

    if (isAnswerMissingForQubit(q, answers[q.id])) {
      return {
        fieldKind: 'qubit',
        qubitId: q.id,
        message: `Please fill core field "${q.title}" in "${trinket.title}".`,
      }
    }
  }

  return null
}
