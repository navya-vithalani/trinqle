import type { TrinqleDB } from '../data/db'
import {
  AnswerRepository,
  CaptureRepository,
  EntryLinkRepository,
  EntryRepository,
} from '../data/repositories'
import type {
  AnswerValue,
  Entry,
  Item,
  LibraryQubitConfig,
  Qubit,
  Trinket,
} from '../data/types'
import { isActiveOnDate } from './effectiveDating'

export interface AddToQubitOption {
  qubit: Qubit
  mode: 'add' | 'replace'
  currentItemId?: string
  buttonLabel: string
}

function normalizeAnswerItemIds(val: AnswerValue | undefined): string[] {
  if (Array.isArray(val)) return val.filter((v): v is string => typeof v === 'string' && v.length > 0)
  if (typeof val === 'string' && val.length > 0) return [val]
  return []
}

/**
 * Computes eligible "Add to [qubit]" / "Replace [current] with [tag]" actions (Phase 4.5b).
 */
export function getAddToQubitOptions(params: {
  libraryId: string
  itemId: string
  targetItemName: string
  qubits: Qubit[]
  answersByQubitId: Record<string, AnswerValue | undefined>
  inheritedValuesByQubitId?: Map<string, AnswerValue>
  itemsById: Map<string, Item>
  date: string
  disabled?: boolean
}): AddToQubitOption[] {
  const {
    libraryId,
    itemId,
    targetItemName,
    qubits,
    answersByQubitId,
    inheritedValuesByQubitId,
    itemsById,
    date,
    disabled,
  } = params

  if (disabled) return []

  const options: AddToQubitOption[] = []
  for (const q of qubits) {
    if (q.deletedAt || q.kind !== 'library' || !isActiveOnDate(q, date)) continue
    const cfg = q.config as LibraryQubitConfig
    if (cfg.libraryId !== libraryId) continue

    const ownIds = normalizeAnswerItemIds(answersByQubitId[q.id])
    const inheritedIds = normalizeAnswerItemIds(inheritedValuesByQubitId?.get(q.id))
    const effectiveIds = ownIds.length > 0 ? ownIds : inheritedIds

    if (cfg.multi) {
      if (ownIds.includes(itemId)) continue
      if (typeof cfg.max === 'number' && cfg.max > 0 && ownIds.length >= cfg.max) continue
      options.push({
        qubit: q,
        mode: 'add',
        buttonLabel: `Add to ${q.title}`,
      })
    } else {
      if (ownIds.includes(itemId)) continue
      if (effectiveIds.length === 0) {
        options.push({
          qubit: q,
          mode: 'add',
          buttonLabel: `Add to ${q.title}`,
        })
      } else {
        const currentId = effectiveIds[0]
        if (currentId === itemId && inheritedIds.length > 0 && ownIds.length === 0) {
          options.push({
            qubit: q,
            mode: 'add',
            buttonLabel: `Add to ${q.title}`,
          })
          continue
        }
        const currentName = itemsById.get(currentId)?.name ?? 'current'
        options.push({
          qubit: q,
          mode: 'replace',
          currentItemId: currentId,
          buttonLabel: `Replace ${currentName} with ${targetItemName}`,
        })
      }
    }
  }

  return options
}

/**
 * Applies a tagged item to a library qubit on an already-saved entry.
 */
export async function applyTagToEntryQubit(params: {
  entryId: string
  qubit: Qubit
  itemId: string
  currentAnswers: Record<string, AnswerValue | undefined>
  db?: TrinqleDB
}): Promise<string[]> {
  const cfg = params.qubit.config as LibraryQubitConfig
  const ownIds = normalizeAnswerItemIds(params.currentAnswers[params.qubit.id])
  let nextIds: string[]
  if (cfg.multi) {
    nextIds = Array.from(new Set([...ownIds, params.itemId]))
    if (typeof cfg.max === 'number' && cfg.max > 0 && nextIds.length > cfg.max) {
      throw new Error(`Limit reached (max ${cfg.max}) for ${params.qubit.title}`)
    }
  } else {
    nextIds = [params.itemId]
  }
  await new AnswerRepository(params.db).setAnswer(params.entryId, params.qubit.id, nextIds)
  return nextIds
}

export interface TagToEntryShortcut {
  trinket: Trinket
  buttonLabel: string
}

/**
 * Returns eligible `Add [Trinket]: [Item]` shortcuts (Phase 4.5).
 * Suppresses a shortcut when a related nested or span-linked entry already uses that item label.
 */
export function getTagToEntryShortcuts(params: {
  libraryId: string
  itemId: string
  itemName: string
  date: string
  allTrinkets: Trinket[]
  relatedEntries?: Entry[]
  dateEntries?: Entry[]
}): TagToEntryShortcut[] {
  const {
    libraryId,
    itemId,
    itemName,
    date,
    allTrinkets,
    relatedEntries = [],
    dateEntries = [],
  } = params

  const alreadyLabeledOnRelated = relatedEntries.some(
    (e) => !e.deletedAt && e.label && 'itemId' in e.label && e.label.itemId === itemId
  )
  if (alreadyLabeledOnRelated) return []

  const usedNonRepeating = new Set(
    dateEntries.filter((e) => !e.deletedAt).map((e) => e.trinketId)
  )

  return allTrinkets
    .filter((t) => {
      if (t.deletedAt || !isActiveOnDate(t, date)) return false
      if (t.label.mode !== 'library' || t.label.libraryId !== libraryId) return false
      if (t.suggestOnTag === false) return false
      if (!t.repeats && usedNonRepeating.has(t.id)) return false
      return true
    })
    .map((trinket) => ({
      trinket,
      buttonLabel: `Add ${trinket.title}: ${itemName}`,
    }))
}

/**
 * Executes a tag-to-entry shortcut cleanly:
 * - On a Capture (primary filed -> child of primary; unfiled -> top-level) with CaptureLink.range.
 * - On an Entry's text (`entryLabel` or `answer`) -> top-level Entry with text-span EntryLink.range.
 */
export async function executeTagToEntryShortcut(params: {
  date: string
  trinketId: string
  itemId: string
  range: { start: number; end: number }
  quote: string
  captureContext?: { captureId: string; primaryEntryId?: string }
  entryContext?: { fromEntryId: string; sourceType: 'answer' | 'entryLabel'; sourceId: string }
  db?: TrinqleDB
}): Promise<Entry> {
  const entryRepo = new EntryRepository(params.db)
  let parentEntryId: string | undefined
  if (params.captureContext?.primaryEntryId) {
    const depth = await entryRepo.getEntryDepth(params.captureContext.primaryEntryId).catch(() => 3)
    if (depth < 3) {
      parentEntryId = params.captureContext.primaryEntryId
    }
  }

  const created = await entryRepo.createEntry({
    date: params.date,
    trinketId: params.trinketId,
    parentEntryId,
    label: { itemId: params.itemId },
  })

  if (params.captureContext) {
    await new CaptureRepository(params.db).attachToEntry({
      captureId: params.captureContext.captureId,
      entryId: created.id,
      range: params.range,
      markFiled: Boolean(params.captureContext.primaryEntryId),
    })
  } else if (params.entryContext) {
    await new EntryLinkRepository(params.db).linkEntries({
      fromEntryId: params.entryContext.fromEntryId,
      toEntryId: created.id,
      sourceType: params.entryContext.sourceType,
      sourceId: params.entryContext.sourceId,
      range: params.range,
      quote: params.quote,
    })
  }

  return created
}
