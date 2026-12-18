import type { Capture, Entry, Item, Trinket } from '../data/types'
import { getEntryDisplayLabel } from './inheritance'

interface HighlightCandidate {
  text: string
  at: number
}

function stableDateHash(date: string): number {
  let h = 2166136261
  for (let i = 0; i < date.length; i++) {
    h ^= date.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

function joinListNaturally(items: string[]): string {
  if (items.length === 0) return ''
  if (items.length === 1) return items[0]
  if (items.length === 2) return `${items[0]} and ${items[1]}`
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

const LEAD_PHRASES = [
  (joined: string) => `What stood out today: ${joined}.`,
  (joined: string) => `Highlights from today: ${joined}.`,
  (joined: string) => `Moments you marked today: ${joined}.`,
  (joined: string) => `Looking back at today, you noted ${joined}.`,
  (joined: string) => `A quick snapshot of today: ${joined}.`,
]

/**
 * Extracts up to 5 chronological, case-insensitively deduplicated highlight items
 * from starred entries and user-labeled captures (auto-generated capture labels never count).
 */
export function collectDayHighlightItems(params: {
  entries: Entry[]
  captures: Capture[]
  trinketsById: Map<string, Trinket>
  itemsById: Map<string, Item>
}): string[] {
  const { entries, captures, trinketsById, itemsById } = params
  const candidates: HighlightCandidate[] = []

  for (const e of entries) {
    if (e.deletedAt || !e.starred) continue
    const label = getEntryDisplayLabel(e, trinketsById.get(e.trinketId), itemsById).trim()
    if (label) {
      candidates.push({ text: label, at: e.createdAt })
    }
  }

  for (const c of captures) {
    if (c.deletedAt || c.labelAuto) continue
    const label = c.label.trim()
    if (label) {
      candidates.push({ text: label, at: c.at || c.createdAt })
    }
  }

  candidates.sort((a, b) => a.at - b.at)

  const seenLower = new Set<string>()
  const unique: string[] = []
  for (const cand of candidates) {
    const key = cand.text.toLowerCase()
    if (seenLower.has(key)) continue
    seenLower.add(key)
    unique.push(cand.text)
    if (unique.length >= 5) break
  }

  return unique
}

/**
 * Builds the second-person highlight sentence for a date (architecture 14.3).
 * Returns null when there are no starred entries or user-labeled captures.
 */
export function buildDayHighlightSentence(params: {
  date: string
  entries: Entry[]
  captures: Capture[]
  trinketsById: Map<string, Trinket>
  itemsById: Map<string, Item>
}): string | null {
  const items = collectDayHighlightItems(params)
  if (items.length === 0) return null
  const joined = joinListNaturally(items)
  const idx = (stableDateHash(params.date) + items.length) % LEAD_PHRASES.length
  return LEAD_PHRASES[idx](joined)
}
