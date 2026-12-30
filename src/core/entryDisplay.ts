import type { AnswerValue, Entry, Item, Trinket } from '../data/types'
import { resolveCanonicalItemId } from './effectiveDating'

export function isNonEmptyAnswer(val: AnswerValue | undefined): boolean {
  if (val === null || val === undefined) return false
  if (typeof val === 'string') return val.trim().length > 0
  if (Array.isArray(val)) return val.length > 0
  if (typeof val === 'object') {
    if ('mediaIds' in val) return val.mediaIds.length > 0
    if ('url' in val) return val.url.trim().length > 0
    return Boolean(val.start || val.end || val.durationMin !== undefined)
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
