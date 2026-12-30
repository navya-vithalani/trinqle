import type { Answer, Capture, Entry, Item, Qubit, Trinket } from '../data/types'
import { getEntryDisplayLabel } from './entryDisplay'
import {
  deriveTimeValue,
  getDateTimeLogicalOffsetMinutes,
  toLogicalDayOffsetMinutes,
  type TimeValue,
} from './timeValue'

interface HighlightCandidate {
  text: string
  sortKey: number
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
  answers?: Answer[]
  qubits?: Qubit[]
  dayStartsAt?: string
}): string[] {
  const { entries, captures, trinketsById, itemsById, answers = [], qubits = [], dayStartsAt = '03:00' } = params
  const candidates: HighlightCandidate[] = []

  const [bh, bm] = dayStartsAt.split(':')
  const boundaryMin = Number(bh || 3) * 60 + Number(bm || 0)
  const timeQubitIds = new Set(qubits.filter((q) => !q.deletedAt && q.kind === 'time').map((q) => q.id))
  const answersByEntry = new Map<string, Answer[]>()
  for (const a of answers) {
    if (a.deletedAt) continue
    answersByEntry.set(a.entryId, [...(answersByEntry.get(a.entryId) ?? []), a])
  }

  // Compute comparable chronological keys (entries with time values sort within the logical day before untimed records)
  const baseDayMs =
    entries[0]?.createdAt ?? captures[0]?.at ?? captures[0]?.createdAt ?? 0

  const getEntrySortKey = (e: Entry): number => {
    const entAnswers = answersByEntry.get(e.id) ?? []
    for (const ans of entAnswers) {
      if (!timeQubitIds.has(ans.qubitId) || typeof ans.value !== 'object' || ans.value === null) continue
      const derived = deriveTimeValue(ans.value as TimeValue)
      if (derived.start) {
        const off = getDateTimeLogicalOffsetMinutes(derived.start, e.date, boundaryMin)
        if (off !== null) return off * 60_000 + (e.createdAt % 60_000)
      }
    }
    return baseDayMs + e.createdAt
  }

  for (const e of entries) {
    if (e.deletedAt || !e.starred) continue
    const label = getEntryDisplayLabel(e, trinketsById.get(e.trinketId), itemsById).trim()
    if (label) {
      candidates.push({ text: label, sortKey: getEntrySortKey(e) })
    }
  }

  for (const c of captures) {
    if (c.deletedAt || c.labelAuto) continue
    const label = c.label.trim()
    if (label) {
      const d = new Date(c.at || c.createdAt)
      const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
      const off = toLogicalDayOffsetMinutes(hhmm, boundaryMin)
      candidates.push({
        text: label,
        sortKey:
          timeQubitIds.size > 0 && off !== null
            ? off * 60_000 + ((c.at || c.createdAt) % 60_000)
            : baseDayMs + (c.at || c.createdAt),
      })
    }
  }

  candidates.sort((a, b) => a.sortKey - b.sortKey)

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
  answers?: Answer[]
  qubits?: Qubit[]
  dayStartsAt?: string
}): string | null {
  const items = collectDayHighlightItems(params)
  if (items.length === 0) return null
  const joined = joinListNaturally(items)
  const idx = (stableDateHash(params.date) + items.length) % LEAD_PHRASES.length
  return LEAD_PHRASES[idx](joined)
}
