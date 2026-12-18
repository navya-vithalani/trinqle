import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import type {
  Answer,
  Capture,
  Day,
  DayRating,
  Entry,
  Item,
  Jar,
  LinkAnswerValue,
  Qubit,
  Trinket,
} from '../data/types'
import { getEntryDisplayLabel } from './inheritance'

export type ArchiveSearchSourceKind = 'all' | 'text' | 'library' | 'day_header' | 'reflections'

export interface ArchiveSearchHit {
  id: string
  date: string
  kind: 'entry' | 'capture' | 'day'
  entryId?: string
  captureId?: string
  trinketId?: string
  sourceKind: Exclude<ArchiveSearchSourceKind, 'all'>
  sourceLabel: string
  snippet: string
  score: number
  dayTitle?: string
  dayRating?: DayRating
}

export interface ArchiveDaySearchGroup {
  date: string
  dayTitle?: string
  dayRating?: DayRating
  maxScore: number
  hits: ArchiveSearchHit[]
}

function boundedLevenshtein1(a: string, b: string): boolean {
  if (a === b) return true
  const la = a.length
  const lb = b.length
  if (Math.abs(la - lb) > 1) return false
  let i = 0
  let j = 0
  let edits = 0
  while (i < la && j < lb) {
    if (a[i] === b[j]) {
      i++
      j++
    } else {
      edits++
      if (edits > 1) return false
      if (la > lb) i++
      else if (lb > la) j++
      else {
        i++
        j++
      }
    }
  }
  if (i < la || j < lb) edits++
  return edits <= 1
}

function scoreMatch(text: string, query: string, exactPhrase: boolean): number {
  const hay = text.toLowerCase()
  const q = query.trim().toLowerCase()
  if (!hay || !q) return 0

  if (exactPhrase) {
    const idx = hay.indexOf(q)
    if (idx < 0) return 0
    return idx === 0 ? 100 : 80
  }

  if (hay === q) return 110
  if (hay.includes(q)) {
    return hay.startsWith(q) ? 95 : 85
  }

  const queryTerms = q.split(/\s+/).filter(Boolean)
  if (queryTerms.length === 0) return 0

  const hayWords = hay.split(/\s+/).filter(Boolean)
  let totalScore = 0
  for (const term of queryTerms) {
    if (hay.includes(term)) {
      totalScore += 45
      continue
    }
    if (term.length >= 4 && hayWords.some((w) => boundedLevenshtein1(w, term))) {
      totalScore += 25
      continue
    }
    return 0
  }
  return totalScore
}

function makeSnippet(text: string, query: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= 140) return clean
  const qLower = query.trim().toLowerCase()
  const idx = clean.toLowerCase().indexOf(qLower)
  if (idx < 0) return clean.slice(0, 137) + '…'
  const start = Math.max(0, idx - 45)
  const end = Math.min(clean.length, start + 140)
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`
}

export function searchArchiveV3(params: {
  query: string
  sourceKind?: ArchiveSearchSourceKind
  exactPhrase?: boolean
  sortBy?: 'newest' | 'bestMatch'
  days: Day[]
  entries: Entry[]
  answers: Answer[]
  captures: Capture[]
  jars: Jar[]
  trinkets: Trinket[]
  qubits: Qubit[]
  items: Item[]
}): ArchiveDaySearchGroup[] {
  const {
    query,
    sourceKind = 'all',
    exactPhrase = false,
    sortBy = 'newest',
    days,
    entries,
    answers,
    captures,
    jars,
    trinkets,
    qubits,
    items,
  } = params

  const trimmed = query.trim()
  if (!trimmed) return []

  const dayMap = new Map(days.filter((d) => !d.deletedAt).map((d) => [d.date, d]))
  const jarById = new Map(jars.map((j) => [j.id, j]))
  const trinketById = new Map(trinkets.map((t) => [t.id, t]))
  const qubitById = new Map(qubits.map((q) => [q.id, q]))
  const itemById = new Map(items.map((i) => [i.id, i]))

  const answersByEntry = new Map<string, Answer[]>()
  for (const a of answers) {
    if (a.deletedAt) continue
    answersByEntry.set(a.entryId, [...(answersByEntry.get(a.entryId) ?? []), a])
  }

  const hitsByDate = new Map<string, ArchiveSearchHit[]>()
  const pushHit = (hit: ArchiveSearchHit) => {
    if (sourceKind !== 'all' && hit.sourceKind !== sourceKind) return
    const arr = hitsByDate.get(hit.date) ?? []
    arr.push(hit)
    hitsByDate.set(hit.date, arr)
  }

  // 1. Search Days (title, highlight, word identifier)
  for (const day of dayMap.values()) {
    const wordName = day.wordItemId ? itemById.get(day.wordItemId)?.name ?? '' : ''
    const candidates: Array<{ label: string; text: string }> = []
    if (day.title) candidates.push({ label: 'Day title', text: day.title })
    if (day.highlight) candidates.push({ label: 'Day highlight', text: day.highlight })
    if (wordName) candidates.push({ label: 'Word of the day', text: wordName })

    for (const c of candidates) {
      const score = scoreMatch(c.text, trimmed, exactPhrase)
      if (score > 0) {
        pushHit({
          id: `day:${day.date}:${c.label}`,
          date: day.date,
          kind: 'day',
          sourceKind: 'day_header',
          sourceLabel: c.label,
          snippet: makeSnippet(c.text, trimmed),
          score,
          dayTitle: day.title,
          dayRating: day.dayRating,
        })
      }
    }
  }

  // 2. Search Entries & Answers
  for (const entry of entries) {
    if (entry.deletedAt) continue
    const trinket = trinketById.get(entry.trinketId)
    const jar = trinket ? jarById.get(trinket.jarId) : undefined
    const contextPrefix = jar ? `${jar.title} · ${trinket?.title ?? 'Entry'}` : trinket?.title ?? 'Entry'
    const day = dayMap.get(entry.date)
    const isQotd = trinket?.label.mode === 'auto' && trinket.label.source === 'qotd'

    const labelText = getEntryDisplayLabel(entry, trinket, itemById)
    if (labelText) {
      const labelKind: Exclude<ArchiveSearchSourceKind, 'all'> = isQotd
        ? 'reflections'
        : entry.label && 'itemId' in entry.label
          ? 'library'
          : 'text'
      const labelScore = scoreMatch(labelText, trimmed, exactPhrase)
      if (labelScore > 0) {
        pushHit({
          id: `entry-label:${entry.id}`,
          date: entry.date,
          kind: 'entry',
          entryId: entry.id,
          trinketId: entry.trinketId,
          sourceKind: labelKind,
          sourceLabel: contextPrefix,
          snippet: makeSnippet(labelText, trimmed),
          score: labelScore + 5,
          dayTitle: day?.title,
          dayRating: day?.dayRating,
        })
      }
    }

    const entryAnswers = answersByEntry.get(entry.id) ?? []
    for (const ans of entryAnswers) {
      const qubit = qubitById.get(ans.qubitId)
      if (!qubit || qubit.deletedAt) continue

      if (typeof ans.value === 'string' && ans.value.trim()) {
        const s = scoreMatch(ans.value, trimmed, exactPhrase)
        if (s > 0) {
          pushHit({
            id: `ans:${ans.id}`,
            date: entry.date,
            kind: 'entry',
            entryId: entry.id,
            trinketId: entry.trinketId,
            sourceKind: isQotd ? 'reflections' : 'text',
            sourceLabel: `${contextPrefix} — ${qubit.title}`,
            snippet: makeSnippet(ans.value, trimmed),
            score: s,
            dayTitle: day?.title,
            dayRating: day?.dayRating,
          })
        }
      } else if (qubit.kind === 'library') {
        const ids = Array.isArray(ans.value)
          ? ans.value
          : typeof ans.value === 'string'
            ? [ans.value]
            : []
        const names: string[] = []
        for (const id of ids) {
          const it = itemById.get(String(id))
          if (it) names.push(it.name, ...it.aliases)
        }
        const joined = names.join(', ')
        const s = scoreMatch(joined, trimmed, exactPhrase)
        if (s > 0) {
          pushHit({
            id: `ans-lib:${ans.id}`,
            date: entry.date,
            kind: 'entry',
            entryId: entry.id,
            trinketId: entry.trinketId,
            sourceKind: 'library',
            sourceLabel: `${contextPrefix} — ${qubit.title}`,
            snippet: makeSnippet(
              ids
                .map((id) => itemById.get(String(id))?.name)
                .filter(Boolean)
                .join(', '),
              trimmed
            ),
            score: s,
            dayTitle: day?.title,
            dayRating: day?.dayRating,
          })
        }
      } else if (
        ans.value &&
        typeof ans.value === 'object' &&
        'url' in ans.value
      ) {
        const lv = ans.value as LinkAnswerValue
        const combined = [lv.title, lv.url].filter(Boolean).join(' — ')
        const s = scoreMatch(combined, trimmed, exactPhrase)
        if (s > 0) {
          pushHit({
            id: `ans-link:${ans.id}`,
            date: entry.date,
            kind: 'entry',
            entryId: entry.id,
            trinketId: entry.trinketId,
            sourceKind: 'text',
            sourceLabel: `${contextPrefix} — ${qubit.title}`,
            snippet: makeSnippet(combined, trimmed),
            score: s,
            dayTitle: day?.title,
            dayRating: day?.dayRating,
          })
        }
      }
    }
  }

  // 3. Search Captures
  for (const cap of captures) {
    if (cap.deletedAt) continue
    const day = dayMap.get(cap.date)
    const parts = [cap.label, cap.text, cap.transcript].filter(
      (v): v is string => typeof v === 'string' && v.trim().length > 0
    )
    if (parts.length === 0) continue
    const combined = parts.join(' — ')
    const s = scoreMatch(combined, trimmed, exactPhrase)
    if (s > 0) {
      pushHit({
        id: `cap:${cap.id}`,
        date: cap.date,
        kind: 'capture',
        captureId: cap.id,
        sourceKind: 'reflections',
        sourceLabel: `Capture (${cap.type})`,
        snippet: makeSnippet(combined, trimmed),
        score: s,
        dayTitle: day?.title,
        dayRating: day?.dayRating,
      })
    }
  }

  const groups: ArchiveDaySearchGroup[] = []
  for (const [date, hits] of hitsByDate.entries()) {
    const day = dayMap.get(date)
    const sortedHits = [...hits].sort((a, b) => b.score - a.score)
    groups.push({
      date,
      dayTitle: day?.title,
      dayRating: day?.dayRating,
      maxScore: sortedHits[0]?.score ?? 0,
      hits: sortedHits,
    })
  }

  groups.sort((a, b) => {
    if (sortBy === 'bestMatch' && b.maxScore !== a.maxScore) {
      return b.maxScore - a.maxScore
    }
    return b.date.localeCompare(a.date)
  })

  return groups
}

export async function loadAndSearchArchiveV3(
  options: {
    query: string
    sourceKind?: ArchiveSearchSourceKind
    exactPhrase?: boolean
    sortBy?: 'newest' | 'bestMatch'
  },
  db: TrinqleDB = defaultDb
): Promise<ArchiveDaySearchGroup[]> {
  if (!options.query.trim()) return []
  const [days, entries, answers, captures, jars, trinkets, qubits, items] = await Promise.all([
    db.days.filter((d) => !d.deletedAt).toArray(),
    db.entries.filter((e) => !e.deletedAt).toArray(),
    db.answers.filter((a) => !a.deletedAt).toArray(),
    db.captures.filter((c) => !c.deletedAt).toArray(),
    db.jars.filter((j) => !j.deletedAt).toArray(),
    db.trinkets.filter((t) => !t.deletedAt).toArray(),
    db.qubits.filter((q) => !q.deletedAt).toArray(),
    db.items.filter((i) => !i.deletedAt).toArray(),
  ])

  return searchArchiveV3({
    ...options,
    days,
    entries,
    answers,
    captures,
    jars,
    trinkets,
    qubits,
    items,
  })
}
