import type { Item, Library, Span } from '../data/types'
import { tokenizeTextWithOffsets } from './textTokens'

export interface AutoTagCandidate {
  start: number
  end: number
  quote: string
  itemId: string
  libraryId: string
}

interface IndexedTerm {
  item: Item
  libraryId: string
  normalized: string
  wordCount: number
}

/**
 * Finds whole-word, case-insensitive auto-tag matches for all active auto-tag
 * libraries in `text`. Longest match wins; ambiguous terms spanning >= 2
 * libraries are left untagged; no minimum word length or pronoun blocklist.
 */
export function findAutoTagMatches(params: {
  text: string
  libraries: Library[]
  items: Item[]
  existingSpans?: Array<Pick<Span, 'start' | 'end' | 'itemId' | 'rejected' | 'deletedAt'>>
}): AutoTagCandidate[] {
  const { text, libraries, items, existingSpans = [] } = params
  if (!text.trim()) return []

  const eligibleLibs = new Set(
    libraries
      .filter((l) => !l.deletedAt && !l.retired && l.autoTag !== false)
      .map((l) => l.id)
  )
  if (eligibleLibs.size === 0) return []

  const termsByNorm = new Map<string, IndexedTerm[]>()
  for (const item of items) {
    if (item.deletedAt || item.retired || !eligibleLibs.has(item.libraryId)) continue
    const surfaces = Array.from(
      new Set([item.name, ...(item.aliases || [])].map((s) => s.trim()).filter(Boolean))
    )
    for (const surface of surfaces) {
      const normalized = surface.replace(/\s+/g, ' ').trim().toLowerCase()
      if (!normalized) continue
      const surfaceWordCount = tokenizeTextWithOffsets(normalized).filter(
        (t) => t.kind === 'word'
      ).length
      const list = termsByNorm.get(normalized) ?? []
      list.push({
        item,
        libraryId: item.libraryId,
        normalized,
        wordCount: Math.max(1, surfaceWordCount),
      })
      termsByNorm.set(normalized, list)
    }
  }

  if (termsByNorm.size === 0) return []

  // Disambiguate: drop any normalized surface appearing in >= 2 distinct libraries
  const uniqueMatchByNorm = new Map<string, IndexedTerm>()
  let maxWords = 1
  for (const [norm, matches] of termsByNorm.entries()) {
    const distinctLibs = new Set(matches.map((m) => m.libraryId))
    if (distinctLibs.size !== 1) continue
    // If multiple items in the same library share a surface, prefer exact item.name match
    const preferred =
      matches.find((m) => m.item.name.trim().toLowerCase() === norm) ?? matches[0]
    uniqueMatchByNorm.set(norm, preferred)
    if (preferred.wordCount > maxWords) {
      maxWords = preferred.wordCount
    }
  }

  if (uniqueMatchByNorm.size === 0) return []

  const tokens = tokenizeTextWithOffsets(text)
  const wordTokenIndices: number[] = []
  for (let i = 0; i < tokens.length; i++) {
    if (tokens[i].kind === 'word') wordTokenIndices.push(i)
  }

  const rawCandidates: AutoTagCandidate[] = []

  for (let wIdx = 0; wIdx < wordTokenIndices.length; wIdx++) {
    const startTok = tokens[wordTokenIndices[wIdx]]
    const limitEnd = Math.min(wordTokenIndices.length, wIdx + maxWords)

    for (let endWIdx = limitEnd - 1; endWIdx >= wIdx; endWIdx--) {
      const endTok = tokens[wordTokenIndices[endWIdx]]
      const slice = text.slice(startTok.start, endTok.end)
      const norm = slice.replace(/\s+/g, ' ').trim().toLowerCase()
      const matched = uniqueMatchByNorm.get(norm)
      if (!matched) continue

      rawCandidates.push({
        start: startTok.start,
        end: endTok.end,
        quote: slice,
        itemId: matched.item.id,
        libraryId: matched.libraryId,
      })
    }
  }

  // Sort longest match first, then left-to-right
  rawCandidates.sort((a, b) => b.end - b.start - (a.end - a.start) || a.start - b.start)

  const liveExisting = existingSpans.filter((s) => !s.deletedAt && !s.rejected)
  const rejectedExisting = existingSpans.filter((s) => !s.deletedAt && Boolean(s.rejected))

  const chosen: AutoTagCandidate[] = []
  const overlaps = (aStart: number, aEnd: number, bStart: number, bEnd: number) =>
    aStart < bEnd && aEnd > bStart

  for (const cand of rawCandidates) {
    const touchesExistingLive = liveExisting.some((s) =>
      overlaps(cand.start, cand.end, s.start, s.end)
    )
    if (touchesExistingLive) continue

    const touchesChosen = chosen.some((s) => overlaps(cand.start, cand.end, s.start, s.end))
    if (touchesChosen) continue

    const isRejected = rejectedExisting.some(
      (s) =>
        s.itemId === cand.itemId &&
        ((s.start === cand.start && s.end === cand.end) ||
          overlaps(cand.start, cand.end, s.start, s.end))
    )
    if (isRejected) continue

    chosen.push(cand)
  }

  return chosen.sort((a, b) => a.start - b.start)
}
