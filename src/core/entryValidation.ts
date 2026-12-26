import type {
  Answer,
  AnswerValue,
  DraftSpanItem,
  Entry,
  EntryLabelMeta,
  EntryLabelValue,
  Item,
  MediaAnswerValue,
  Qubit,
  Trinket,
} from '../data/types'
import { resolveEffectiveAnswersForEntry } from './inheritance'
import { isQubitVisible, type ShowWhenContext } from './showWhen'
import { deriveTimeValue, type TimeValue } from './timeValue'
import { getChoiceMeta, isCoreChoiceGroupFilled } from './choiceGroup'

export interface EntryDraftNode {
  localId: string
  entryId?: string
  trinketId: string
  starred: boolean
  labelText: string
  labelItemId: string
  labelMeta?: EntryLabelMeta
  rating?: number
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

export function buildInheritedMapForNodeChain(params: {
  chain: EntryDraftNode[]
  date: string
  parentEntryId?: string
  entriesById: Map<string, Entry>
  answersByEntryId: Map<string, Answer[]>
  currentQubits: Qubit[]
  qubitsById: Map<string, Qubit>
  trinketsById: Map<string, Trinket>
  itemsById: Map<string, Item>
}) {
  const {
    chain,
    date,
    parentEntryId,
    entriesById,
    answersByEntryId,
    currentQubits,
    qubitsById,
    trinketsById,
    itemsById,
  } = params
  if (chain.length === 0) return new Map()

  const mergedEntries = new Map(entriesById)
  const mergedAnswers = new Map(answersByEntryId)
  let prevEntryId: string | undefined = parentEntryId

  for (const walked of chain) {
    const nodeId = walked.entryId ?? `__draft_${walked.localId}`
    mergedEntries.set(nodeId, {
      id: nodeId,
      date,
      trinketId: walked.trinketId,
      instance: 1,
      parentEntryId: prevEntryId,
      rating: walked.rating,
      starred: walked.starred,
      createdAt: 0,
      updatedAt: 0,
    })
    const nodeAnswers: Answer[] = Object.entries(walked.answers).map(([qId, val]) => ({
      id: `${nodeId}_${qId}`,
      entryId: nodeId,
      trinketId: walked.trinketId,
      qubitId: qId,
      date,
      value: val,
      createdAt: 0,
      updatedAt: 0,
    }))
    mergedAnswers.set(nodeId, nodeAnswers)
    prevEntryId = nodeId
  }

  const targetNode = chain[chain.length - 1]
  const activeVirtualId = targetNode.entryId ?? `__draft_${targetNode.localId}`
  const activeVirtualEntry = mergedEntries.get(activeVirtualId)!

  return resolveEffectiveAnswersForEntry({
    entry: activeVirtualEntry,
    qubits: currentQubits,
    entriesById: mergedEntries,
    answersByEntryId: mergedAnswers,
    qubitsById,
    trinketsById,
    itemsById,
  })
}

export function getVisibleQubitsForNode(params: {
  node: EntryDraftNode
  currentQubits: Qubit[]
  inheritedMap: ReturnType<typeof resolveEffectiveAnswersForEntry>
  showWhenCtx: ShowWhenContext
  date: string
}): Qubit[] {
  const { node, currentQubits, inheritedMap, showWhenCtx, date } = params
  const virtualAnswers: Answer[] = currentQubits
    .map((q) => {
      const val = node.answers[q.id] ?? inheritedMap.get(q.id)?.value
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
  fieldKind: 'label' | 'rating' | 'qubit'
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
  rating?: number
  answers: Record<string, AnswerValue>
  inheritedValues?: Map<string, AnswerValue>
}): EntryValidationIssue | null {
  const { trinket, visibleQubits, label, rating, answers, inheritedValues } = params

  if (isEntryLabelMissing(trinket, label)) {
    return {
      fieldKind: 'label',
      message: `Please fill in the label for "${trinket.title}".`,
    }
  }

  if (trinket.rating.mode === 'scale' && (typeof rating !== 'number' || Number.isNaN(rating))) {
    return {
      fieldKind: 'rating',
      message: `Please add a rating for "${trinket.title}".`,
    }
  }

  const checkedChoiceGroups = new Set<string>()
  const visibleChoiceByGroup = new Map<string, Qubit[]>()
  for (const q of visibleQubits) {
    const meta = getChoiceMeta(q)
    if (meta) {
      visibleChoiceByGroup.set(meta.groupId, [...(visibleChoiceByGroup.get(meta.groupId) ?? []), q])
    }
  }

  for (const q of visibleQubits) {
    if (q.level !== 'core') continue

    const choiceMeta = getChoiceMeta(q)
    if (choiceMeta) {
      if (checkedChoiceGroups.has(choiceMeta.groupId)) continue
      checkedChoiceGroups.add(choiceMeta.groupId)
      const groupOpts = visibleChoiceByGroup.get(choiceMeta.groupId) ?? [q]
      if (!isCoreChoiceGroupFilled(groupOpts, answers, inheritedValues)) {
        return {
          fieldKind: 'qubit',
          qubitId: groupOpts[0].id,
          message: `Please select an option for "${choiceMeta.groupTitle}" in "${trinket.title}".`,
        }
      }
      continue
    }

    const ownVal = answers[q.id]
    const effectiveVal = !isAnswerMissingForQubit(q, ownVal) ? ownVal : inheritedValues?.get(q.id)
    if (isAnswerMissingForQubit(q, effectiveVal)) {
      return {
        fieldKind: 'qubit',
        qubitId: q.id,
        message: `Please fill core field "${q.title}" in "${trinket.title}".`,
      }
    }
  }

  return null
}
