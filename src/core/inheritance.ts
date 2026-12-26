import type {
  Answer,
  AnswerValue,
  Entry,
  Item,
  LibraryQubitConfig,
  Qubit,
  Trinket,
} from '../data/types'
import { resolveCanonicalItemId } from './effectiveDating'

export interface InheritedSourceInfo {
  entryId: string
  label: string
}

export interface EffectiveQubitValue {
  value: AnswerValue | undefined
  inheritedFrom?: InheritedSourceInfo
}

export function isNonEmptyAnswer(val: AnswerValue | undefined): boolean {
  if (val === null || val === undefined) return false
  if (typeof val === 'string') return val.trim().length > 0
  if (Array.isArray(val)) return val.length > 0
  if (typeof val === 'object') {
    if ('mediaIds' in val) return val.mediaIds.length > 0
    if ('url' in val) return val.url.trim().length > 0
    return Boolean(
      val.start || val.end || val.durationMin !== undefined
    )
  }
  return true
}

export function getEntryDisplayLabel(
  entry: Entry,
  trinket: Trinket | undefined,
  itemsById: Map<string, Item>
): string {
  if (entry.label) {
    if ('text' in entry.label && entry.label.text.trim()) {
      return entry.label.text.trim()
    }
    if ('itemId' in entry.label && entry.label.itemId) {
      const canonId = resolveCanonicalItemId(entry.label.itemId, itemsById)
      const item = itemsById.get(canonId) || itemsById.get(entry.label.itemId)
      if (item) return item.name
    }
  }
  return trinket?.title || 'Entry'
}

/**
 * Resolves effective values (own answer or read-time ancestor inheritance) for all qubits of `entry`.
 * Never copies or mutates stored answers.
 */
export function resolveEffectiveAnswersForEntry(params: {
  entry: Entry
  qubits: Qubit[]
  entriesById: Map<string, Entry>
  answersByEntryId: Map<string, Answer[]>
  qubitsById: Map<string, Qubit>
  trinketsById: Map<string, Trinket>
  itemsById: Map<string, Item>
}): Map<string, EffectiveQubitValue> {
  const {
    entry,
    qubits,
    entriesById,
    answersByEntryId,
    qubitsById,
    trinketsById,
    itemsById,
  } = params

  const result = new Map<string, EffectiveQubitValue>()
  const ownAnswers = answersByEntryId.get(entry.id) ?? []
  const ownByQubitId = new Map(ownAnswers.map((a) => [a.qubitId, a]))

  // Build ancestor chain (nearest -> farthest), cycle-safe
  const ancestors: Entry[] = []
  const visited = new Set<string>([entry.id])
  let curParentId = entry.parentEntryId
  while (curParentId && !visited.has(curParentId)) {
    visited.add(curParentId)
    const parent = entriesById.get(curParentId)
    if (!parent || parent.deletedAt) break
    ancestors.push(parent)
    curParentId = parent.parentEntryId
  }

  for (const qubit of qubits) {
    const own = ownByQubitId.get(qubit.id)
    if (own && isNonEmptyAnswer(own.value)) {
      result.set(qubit.id, { value: own.value })
      continue
    }

    if (qubit.inherit === false || ancestors.length === 0) {
      result.set(qubit.id, { value: undefined })
      continue
    }

    if (qubit.kind === 'library') {
      const childCfg = qubit.config as LibraryQubitConfig
      const targetLibId = childCfg.libraryId
      let resolved: EffectiveQubitValue = { value: undefined }

      for (const anc of ancestors) {
        const ancAnswers = (answersByEntryId.get(anc.id) ?? []).filter((a) => {
          if (!isNonEmptyAnswer(a.value)) return false
          const aq = qubitsById.get(a.qubitId)
          if (!aq || aq.kind !== 'library') return false
          return (aq.config as LibraryQubitConfig).libraryId === targetLibId
        })

        if (ancAnswers.length === 0) continue

        // Nearest ancestor with multiple answers for the same library is ambiguous -> inherit nothing
        if (ancAnswers.length > 1) {
          resolved = { value: undefined }
          break
        }

        const chosenVal = ancAnswers[0].value
        const normalizedItems = Array.isArray(chosenVal)
          ? chosenVal
          : typeof chosenVal === 'string' && chosenVal
            ? [chosenVal]
            : []

        if (!childCfg.multi && normalizedItems.length > 1) {
          // Single-select child cannot safely pick from multi-item parent
          resolved = { value: undefined }
          break
        }

        resolved = {
          value: normalizedItems,
          inheritedFrom: {
            entryId: anc.id,
            label: getEntryDisplayLabel(anc, trinketsById.get(anc.trinketId), itemsById),
          },
        }
        break
      }

      result.set(qubit.id, resolved)
    } else if (qubit.kind === 'time') {
      let resolved: EffectiveQubitValue = { value: undefined }

      for (const anc of ancestors) {
        const ancAnswers = (answersByEntryId.get(anc.id) ?? []).filter((a) => {
          if (!isNonEmptyAnswer(a.value)) return false
          const aq = qubitsById.get(a.qubitId)
          return aq?.kind === 'time'
        })

        if (ancAnswers.length === 0) continue
        if (ancAnswers.length > 1) {
          resolved = { value: undefined }
          break
        }

        resolved = {
          value: ancAnswers[0].value,
          inheritedFrom: {
            entryId: anc.id,
            label: getEntryDisplayLabel(anc, trinketsById.get(anc.trinketId), itemsById),
          },
        }
        break
      }

      result.set(qubit.id, resolved)
    } else {
      result.set(qubit.id, { value: undefined })
    }
  }

  return result
}
