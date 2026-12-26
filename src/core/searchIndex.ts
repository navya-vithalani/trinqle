import type { TrinqleDB } from '../data/db'
import type {
  Answer,
  Capture,
  Day,
  DayRating,
  Entry,
  Item,
  Jar,
  LinkAnswerValue,
  MediaAnswerValue,
  Qubit,
  SearchIndexDoc,
  Span,
  Trinket,
} from '../data/types'
import { buildDisplayQubitItems, getChoiceMeta, resolveChoiceGroupSelection } from './choiceGroup'
import { resolveCanonicalItemId } from './effectiveDating'
import { getEntryDisplayLabel } from './inheritance'

export const SEARCH_INDEX_VERSION = 2

export type SearchSourceFilter = 'all' | 'entry' | 'capture' | 'day'

export interface SearchQueryOptions {
  query: string
  sourceKind?: SearchSourceFilter
  tagOrItemId?: string
  trinketId?: string
  jarId?: string
  dateFrom?: string
  dateTo?: string
  exactPhrase?: boolean
  sortBy?: 'newest' | 'bestMatch'
  includePractice?: boolean
  legacyFilter?: 'all' | 'exclude_legacy' | 'only_legacy'
}

export interface SearchHitResult {
  id: string
  date: string
  kind: 'entry' | 'capture' | 'day'
  entryId?: string
  captureId?: string
  trinketId?: string
  trinketTitle?: string
  jarId?: string
  jarTitle?: string
  jarColor?: string
  sourceLabel: string
  snippet: string
  score: number
  dayTitle?: string
  dayRating?: DayRating
}

export interface SearchDayGroup {
  date: string
  dayTitle?: string
  dayRating?: DayRating
  maxScore: number
  hits: SearchHitResult[]
}

/**
 * Unicode-normalised tokeniser:
 * - NFKC + combining diacritic folding so accented and non-Latin scripts normalize cleanly.
 * - Strictly zero English-only word lists or stemmers.
 */
export function normalizeUnicodeForSearch(raw: string): string {
  return raw
    .normalize('NFKC')
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .normalize('NFKC')
    .toLocaleLowerCase()
    .trim()
}

export function tokenizeUnicodeText(raw: string): string[] {
  const norm = normalizeUnicodeForSearch(raw)
  if (!norm) return []
  const matches = norm.match(/[\p{L}\p{N}]+/gu)
  return matches ? matches.filter((t) => t.length >= 1) : []
}

/**
 * Bounded Damerau/OSA edit distance <= 1 check (substitution, insertion, deletion, or adjacent swap).
 */
export function isWithinEditDistanceOne(a: string, b: string): boolean {
  if (a === b) return true
  const la = a.length
  const lb = b.length
  if (Math.abs(la - lb) > 1) return false

  let i = 0
  while (i < la && i < lb && a[i] === b[i]) i++
  if (la === lb) {
    // Adjacent transposition: a[i] === b[i+1] && a[i+1] === b[i]
    if (
      i + 1 < la &&
      a[i] === b[i + 1] &&
      a[i + 1] === b[i] &&
      a.slice(i + 2) === b.slice(i + 2)
    ) {
      return true
    }
    // Single substitution
    return a.slice(i + 1) === b.slice(i + 1)
  }
  if (la > lb) {
    return a.slice(i + 1) === b.slice(i)
  }
  return a.slice(i) === b.slice(i + 1)
}

/**
 * Language-agnostic single-token match strength:
 * exact (1.0), prefix (0.85), light shared-stem suffix delta <= 2 (0.7), edit distance <= 1 (0.55).
 */
export function scoreTokenMatch(docToken: string, queryToken: string): number {
  if (!docToken || !queryToken) return 0
  if (docToken === queryToken) return 1.0
  if (queryToken.length >= 2 && docToken.startsWith(queryToken)) return 0.85
  // Light suffix matching (no language-specific word list: shared prefix >= 4 and suffix length diff <= 2)
  const minLen = Math.min(docToken.length, queryToken.length)
  if (minLen >= 4 && Math.abs(docToken.length - queryToken.length) <= 2) {
    let common = 0
    while (common < minLen && docToken[common] === queryToken[common]) common++
    if (common >= Math.max(4, minLen - 1) && common / Math.max(docToken.length, queryToken.length) >= 0.72) {
      return 0.7
    }
  }
  if (queryToken.length >= 4 && isWithinEditDistanceOne(docToken, queryToken)) {
    return 0.55
  }
  return 0
}

function scoreSingleFieldTokens(
  fieldText: string,
  queryRaw: string,
  queryTokens: string[],
  exactPhrase: boolean,
  weight: number
): {
  fullScore: number
  perTokenScores: number[]
} {
  const empty = { fullScore: 0, perTokenScores: queryTokens.map(() => 0) }
  if (!fieldText.trim()) return empty
  const normField = normalizeUnicodeForSearch(fieldText)
  const normQuery = normalizeUnicodeForSearch(queryRaw)
  if (!normQuery) return empty

  if (exactPhrase) {
    const idx = normField.indexOf(normQuery)
    if (idx < 0) return empty
    return {
      fullScore: (idx === 0 ? 110 : 85) * weight,
      perTokenScores: queryTokens.map(() => 85 * weight),
    }
  }

  if (normField === normQuery) {
    return {
      fullScore: 120 * weight,
      perTokenScores: queryTokens.map(() => 120 * weight),
    }
  }
  if (normQuery.includes(' ') && normField.includes(normQuery)) {
    return {
      fullScore: (normField.startsWith(normQuery) ? 105 : 92) * weight,
      perTokenScores: queryTokens.map(() => 92 * weight),
    }
  }

  if (queryTokens.length === 0) return empty
  const fieldTokens = tokenizeUnicodeText(fieldText)
  if (fieldTokens.length === 0) return empty

  let sum = 0
  let allMatched = true
  const perTokenScores = queryTokens.map((qt) => {
    let bestTokScore = 0
    for (const ft of fieldTokens) {
      const m = scoreTokenMatch(ft, qt)
      if (m > bestTokScore) bestTokScore = m
      if (bestTokScore === 1) break
    }
    if (bestTokScore === 0) {
      allMatched = false
      return 0
    }
    const weighted = bestTokScore * 60
    sum += weighted
    return weighted * weight
  })

  return {
    fullScore: allMatched ? (sum / queryTokens.length) * weight : 0,
    perTokenScores,
  }
}

interface WeightedSearchField {
  text: string
  weight: number
  snippetText?: string
}

function scoreFieldsAcrossDocument(
  fields: WeightedSearchField[],
  queryRaw: string,
  queryTokens: string[],
  exactPhrase: boolean
): { score: number; bestSnippet?: string } {
  let maxSingleScore = 0
  let bestSingleSnippet: string | undefined
  const bestPerToken = new Array<number>(queryTokens.length).fill(0)
  const bestFieldForToken = new Array<WeightedSearchField | null>(queryTokens.length).fill(null)

  for (const field of fields) {
    if (!field.text.trim()) continue
    const res = scoreSingleFieldTokens(field.text, queryRaw, queryTokens, exactPhrase, field.weight)
    if (res.fullScore > maxSingleScore) {
      maxSingleScore = res.fullScore
      bestSingleSnippet = field.snippetText ?? field.text
    }
    for (let i = 0; i < queryTokens.length; i++) {
      if (res.perTokenScores[i] > bestPerToken[i]) {
        bestPerToken[i] = res.perTokenScores[i]
        bestFieldForToken[i] = field
      }
    }
  }

  if (maxSingleScore > 0) {
    return { score: maxSingleScore, bestSnippet: bestSingleSnippet }
  }
  if (exactPhrase || queryTokens.length <= 1) {
    return { score: 0 }
  }

  if (bestPerToken.some((s) => s <= 0)) {
    return { score: 0 }
  }
  const combinedScore = bestPerToken.reduce((a, b) => a + b, 0) / queryTokens.length
  let topTokIdx = 0
  for (let i = 1; i < bestPerToken.length; i++) {
    if (bestPerToken[i] > bestPerToken[topTokIdx]) topTokIdx = i
  }
  const chosenField = bestFieldForToken[topTokIdx]
  return {
    score: combinedScore,
    bestSnippet: chosenField ? chosenField.snippetText ?? chosenField.text : undefined,
  }
}

function findOrigSnippetRange(clean: string, query: string): { idx: number } {
  const normChars: string[] = []
  const origIndices: number[] = []
  let origOffset = 0
  for (const ch of clean) {
    const folded = normalizeUnicodeForSearch(ch)
    for (const fc of folded) {
      normChars.push(fc)
      origIndices.push(origOffset)
    }
    origOffset += ch.length
  }
  const normHay = normChars.join('')
  const normQ = normalizeUnicodeForSearch(query)
  if (normQ) {
    const direct = normHay.indexOf(normQ)
    if (direct >= 0 && direct < origIndices.length) {
      return { idx: origIndices[direct] }
    }
  }
  for (const qt of tokenizeUnicodeText(query)) {
    const tokIdx = normHay.indexOf(qt)
    if (tokIdx >= 0 && tokIdx < origIndices.length) {
      return { idx: origIndices[tokIdx] }
    }
  }
  return { idx: -1 }
}

function makeSnippet(text: string, query: string): string {
  const clean = text.replace(/\s+/g, ' ').trim()
  if (clean.length <= 140) return clean
  const { idx } = findOrigSnippetRange(clean, query)
  if (idx < 0) return `${clean.slice(0, 137)}…`
  const start = Math.max(0, idx - 36)
  const end = Math.min(clean.length, start + 140)
  return `${start > 0 ? '…' : ''}${clean.slice(start, end)}${end < clean.length ? '…' : ''}`
}

export interface SearchBuildContext {
  jarsById: Map<string, Jar>
  trinketsById: Map<string, Trinket>
  qubitsById: Map<string, Qubit>
  itemsById: Map<string, Item>
  mediaCaptionsById?: Map<string, string>
}

export async function loadSearchBuildContext(db: TrinqleDB): Promise<SearchBuildContext> {
  const [jars, trinkets, qubits, items, media] = await Promise.all([
    db.jars.filter((j) => !j.deletedAt).toArray(),
    db.trinkets.filter((t) => !t.deletedAt).toArray(),
    db.qubits.filter((q) => !q.deletedAt).toArray(),
    db.items.filter((i) => !i.deletedAt).toArray(),
    db.media.filter((m) => !m.deletedAt && Boolean(m.caption)).toArray(),
  ])
  const mediaCaptionsById = new Map<string, string>()
  for (const m of media) {
    if (m.caption?.trim()) mediaCaptionsById.set(m.id, m.caption.trim())
  }
  return {
    jarsById: new Map(jars.map((j) => [j.id, j])),
    trinketsById: new Map(trinkets.map((t) => [t.id, t])),
    qubitsById: new Map(qubits.map((q) => [q.id, q])),
    itemsById: new Map(items.map((i) => [i.id, i])),
    mediaCaptionsById,
  }
}

function collectItemTokens(itemId: string, itemsById: Map<string, Item>): string[] {
  const canonical = resolveCanonicalItemId(itemId, itemsById)
  const item = itemsById.get(canonical)
  if (!item) return []
  const tokens: string[] = [...tokenizeUnicodeText(item.name)]
  for (const alias of item.aliases ?? []) {
    tokens.push(...tokenizeUnicodeText(alias))
  }
  // Include source merged items' names if raw differed
  const rawItem = itemsById.get(itemId)
  if (rawItem && rawItem.id !== canonical) {
    tokens.push(...tokenizeUnicodeText(rawItem.name))
  }
  return tokens
}

export function buildSearchIndexDocsForDate(params: {
  date: string
  day?: Day
  entries: Entry[]
  answers: Answer[]
  captures: Capture[]
  spans: Span[]
  ctx: SearchBuildContext
  now?: number
}): SearchIndexDoc[] {
  const { date, day, entries, answers, captures, spans, ctx, now = Date.now() } = params
  const docs: SearchIndexDoc[] = []

  const liveEntries = entries.filter((e) => !e.deletedAt)
  const liveCaptures = captures.filter((c) => !c.deletedAt)
  const entryIds = new Set(liveEntries.map((e) => e.id))
  const answersByEntryId = new Map<string, Answer[]>()
  for (const a of answers) {
    if (a.deletedAt || !entryIds.has(a.entryId)) continue
    const arr = answersByEntryId.get(a.entryId) ?? []
    arr.push(a)
    answersByEntryId.set(a.entryId, arr)
  }

  const spansBySource = new Map<string, Span[]>()
  for (const sp of spans) {
    if (sp.deletedAt || sp.rejected) continue
    const k = `${sp.sourceType}:${sp.sourceId}`
    const arr = spansBySource.get(k) ?? []
    arr.push(sp)
    spansBySource.set(k, arr)
  }

  if (day && !day.deletedAt) {
    const tokens = new Set<string>()
    if (day.title) tokenizeUnicodeText(day.title).forEach((t) => tokens.add(t))
    if (day.highlight) tokenizeUnicodeText(day.highlight).forEach((t) => tokens.add(t))
    if (day.wordItemId) {
      collectItemTokens(day.wordItemId, ctx.itemsById).forEach((t) => tokens.add(t))
    }
    if (tokens.size > 0) {
      docs.push({
        id: `day:${date}`,
        kind: 'day',
        date,
        refId: date,
        tokens: Array.from(tokens),
        updatedAt: now,
      })
    }
  }

  for (const entry of liveEntries) {
    const tokens = new Set<string>()
    const tr = ctx.trinketsById.get(entry.trinketId)
    const jar = tr ? ctx.jarsById.get(tr.jarId) : undefined
    if (tr?.title) tokenizeUnicodeText(tr.title).forEach((t) => tokens.add(t))
    if (jar?.title) tokenizeUnicodeText(jar.title).forEach((t) => tokens.add(t))

    if (entry.label) {
      if ('text' in entry.label && entry.label.text) {
        tokenizeUnicodeText(entry.label.text).forEach((t) => tokens.add(t))
      } else if ('itemId' in entry.label && entry.label.itemId) {
        collectItemTokens(entry.label.itemId, ctx.itemsById).forEach((t) => tokens.add(t))
      }
    }

    for (const sp of spansBySource.get(`entryLabel:${entry.id}`) ?? []) {
      tokenizeUnicodeText(sp.quote).forEach((t) => tokens.add(t))
      collectItemTokens(sp.itemId, ctx.itemsById).forEach((t) => tokens.add(t))
    }

    for (const ans of answersByEntryId.get(entry.id) ?? []) {
      const q = ctx.qubitsById.get(ans.qubitId)
      if (q?.kind === 'text' && typeof ans.value === 'string') {
        tokenizeUnicodeText(ans.value).forEach((t) => tokens.add(t))
      } else if (q?.kind === 'yesno' && ans.value === true) {
        const choice = getChoiceMeta(q)
        if (choice) {
          tokenizeUnicodeText(choice.groupTitle).forEach((t) => tokens.add(t))
        }
        tokenizeUnicodeText(q.title).forEach((t) => tokens.add(t))
      } else if (q?.kind === 'library') {
        const ids = Array.isArray(ans.value)
          ? ans.value
          : typeof ans.value === 'string' && ans.value
            ? [ans.value]
            : []
        for (const id of ids) {
          collectItemTokens(String(id), ctx.itemsById).forEach((t) => tokens.add(t))
        }
      } else if (q?.kind === 'link' && typeof ans.value === 'object' && ans.value && 'url' in ans.value) {
        const link = ans.value as LinkAnswerValue
        tokenizeUnicodeText(`${link.title || ''} ${link.url}`).forEach((t) => tokens.add(t))
      } else if (
        (q?.kind === 'media' || q?.kind === 'voice') &&
        ans.value &&
        typeof ans.value === 'object' &&
        'mediaIds' in ans.value
      ) {
        const mIds = (ans.value as MediaAnswerValue).mediaIds ?? []
        for (const mId of mIds) {
          const capText = ctx.mediaCaptionsById?.get(mId)
          if (capText) tokenizeUnicodeText(capText).forEach((t) => tokens.add(t))
        }
      }
      for (const sp of spansBySource.get(`answer:${ans.id}`) ?? []) {
        tokenizeUnicodeText(sp.quote).forEach((t) => tokens.add(t))
        collectItemTokens(sp.itemId, ctx.itemsById).forEach((t) => tokens.add(t))
      }
    }

    if (tokens.size > 0) {
      docs.push({
        id: `entry:${entry.id}`,
        kind: 'entry',
        date,
        refId: entry.id,
        tokens: Array.from(tokens),
        updatedAt: now,
      })
    }
  }

  for (const cap of liveCaptures) {
    const tokens = new Set<string>()
    tokenizeUnicodeText(cap.label).forEach((t) => tokens.add(t))
    if (cap.text) tokenizeUnicodeText(cap.text).forEach((t) => tokens.add(t))
    if (cap.transcript) tokenizeUnicodeText(cap.transcript).forEach((t) => tokens.add(t))
    if (cap.mediaId) {
      const capCaption = ctx.mediaCaptionsById?.get(cap.mediaId)
      if (capCaption) tokenizeUnicodeText(capCaption).forEach((t) => tokens.add(t))
    }
    for (const sp of [
      ...(spansBySource.get(`capture:${cap.id}`) ?? []),
      ...(spansBySource.get(`captureTranscript:${cap.id}`) ?? []),
    ]) {
      tokenizeUnicodeText(sp.quote).forEach((t) => tokens.add(t))
      collectItemTokens(sp.itemId, ctx.itemsById).forEach((t) => tokens.add(t))
    }

    if (tokens.size > 0) {
      docs.push({
        id: `capture:${cap.id}`,
        kind: 'capture',
        date,
        refId: cap.id,
        tokens: Array.from(tokens),
        updatedAt: now,
      })
    }
  }

  return docs
}

function docMatchesQueryTokens(docTokens: string[], queryTokens: string[]): boolean {
  if (queryTokens.length === 0) return true
  for (const qt of queryTokens) {
    if (!docTokens.some((dt) => scoreTokenMatch(dt, qt) > 0)) {
      return false
    }
  }
  return true
}

/**
 * Executes weighted multi-field search over persisted `db.searchIndex`, returning day-grouped hits.
 */
export async function searchJournalWithIndex(
  options: SearchQueryOptions,
  db: TrinqleDB
): Promise<SearchDayGroup[]> {
  const query = options.query.trim()
  const queryTokens = tokenizeUnicodeText(query)
  const hasFilter = Boolean(
    options.tagOrItemId ||
      options.trinketId ||
      options.jarId ||
      options.dateFrom ||
      options.dateTo ||
      (options.sourceKind && options.sourceKind !== 'all')
  )
  if (!query && !hasFilter) return []

  const allDocs = await db.searchIndex.toArray()
  const candidateDocs = allDocs.filter((doc) => {
    if (options.sourceKind && options.sourceKind !== 'all' && doc.kind !== options.sourceKind) {
      return false
    }
    if (options.dateFrom && doc.date < options.dateFrom) return false
    if (options.dateTo && doc.date > options.dateTo) return false
    if (query && !docMatchesQueryTokens(doc.tokens, queryTokens)) return false
    return true
  })

  if (candidateDocs.length === 0) return []

  const ctx = await loadSearchBuildContext(db)
  const candidateDates = Array.from(new Set(candidateDocs.map((d) => d.date)))
  const [daysList, entriesList, capturesList, answersList, spansList, archivedChapters] = await Promise.all([
    db.days.where('date').anyOf(candidateDates).toArray(),
    db.entries.where('date').anyOf(candidateDates).toArray(),
    db.captures.where('date').anyOf(candidateDates).toArray(),
    db.answers.where('date').anyOf(candidateDates).toArray(),
    db.spans.where('date').anyOf(candidateDates).toArray(),
    db.chapters.filter((c) => !c.deletedAt && (Boolean(c.legacy) || Boolean(c.imported))).toArray(),
  ])

  const includePractice = Boolean(options.includePractice)
  const legacyFilter = options.legacyFilter ?? 'all'
  const legacyRanges = archivedChapters.map((c) => ({
    start: c.startDate,
    end: c.endDate || c.plannedEndDate,
  }))
  const legacyChapterIds = new Set(archivedChapters.map((c) => c.id))
  const isImportedOrLegacyDate = (dateStr: string, day?: Day) =>
    (day?.chapterId ? legacyChapterIds.has(day.chapterId) : false) ||
    legacyRanges.some((r) => dateStr >= r.start && dateStr <= r.end)
  const matchesLegacyFilter = (dateStr: string, day?: Day) => {
    if (legacyFilter === 'all') return true
    const inArchived = isImportedOrLegacyDate(dateStr, day)
    return legacyFilter === 'only_legacy' ? inArchived : !inArchived
  }
  const dayByDate = new Map(
    daysList
      .filter((d) => !d.deletedAt && matchesLegacyFilter(d.date, d) && Boolean(d.practice) === includePractice)
      .map((d) => [d.date, d])
  )
  const entriesById = new Map(
    entriesList
      .filter((e) => !e.deletedAt && matchesLegacyFilter(e.date, dayByDate.get(e.date)) && Boolean(e.practice) === includePractice)
      .map((e) => [e.id, e])
  )
  const capturesById = new Map(
    capturesList
      .filter((c) => !c.deletedAt && matchesLegacyFilter(c.date, dayByDate.get(c.date)) && Boolean(c.practice) === includePractice)
      .map((c) => [c.id, c])
  )

  const answersByEntry = new Map<string, Answer[]>()
  for (const a of answersList) {
    if (a.deletedAt || Boolean(a.practice) !== includePractice) continue
    const arr = answersByEntry.get(a.entryId) ?? []
    arr.push(a)
    answersByEntry.set(a.entryId, arr)
  }

  const spansBySource = new Map<string, Span[]>()
  for (const sp of spansList) {
    if (sp.deletedAt || sp.rejected || Boolean(sp.practice) !== includePractice) continue
    const k = `${sp.sourceType}:${sp.sourceId}`
    const arr = spansBySource.get(k) ?? []
    arr.push(sp)
    spansBySource.set(k, arr)
  }

  const groupsMap = new Map<string, SearchDayGroup>()
  const addHit = (hit: SearchHitResult) => {
    const existing = groupsMap.get(hit.date)
    if (existing) {
      existing.hits.push(hit)
      if (hit.score > existing.maxScore) existing.maxScore = hit.score
    } else {
      groupsMap.set(hit.date, {
        date: hit.date,
        dayTitle: hit.dayTitle,
        dayRating: hit.dayRating,
        maxScore: hit.score,
        hits: [hit],
      })
    }
  }

  const targetTagId = options.tagOrItemId
    ? resolveCanonicalItemId(options.tagOrItemId, ctx.itemsById)
    : undefined

  const rawDayByDate = new Map(daysList.filter((d) => !d.deletedAt).map((d) => [d.date, d]))
  for (const doc of candidateDocs) {
    if (!matchesLegacyFilter(doc.date, rawDayByDate.get(doc.date))) continue
    const day = dayByDate.get(doc.date)

    if (doc.kind === 'day') {
      if (!day || options.trinketId || options.jarId) continue
      const wordCanon = day.wordItemId
        ? resolveCanonicalItemId(day.wordItemId, ctx.itemsById)
        : undefined
      if (targetTagId && wordCanon !== targetTagId) continue
      const wordText = wordCanon ? ctx.itemsById.get(wordCanon)?.name ?? '' : ''

      let bestScore = query ? 0 : 50
      let bestSnippet = day.highlight || day.title || wordText
      if (query) {
        const res = scoreFieldsAcrossDocument(
          [
            ...(day.title ? [{ text: day.title, weight: 3.0 }] : []),
            ...(wordText ? [{ text: wordText, weight: 2.8 }] : []),
            ...(day.highlight
              ? [{ text: day.highlight, weight: 2.0, snippetText: makeSnippet(day.highlight, query) }]
              : []),
          ],
          query,
          queryTokens,
          Boolean(options.exactPhrase)
        )
        if (res.score <= 0) continue
        bestScore = res.score
        bestSnippet = res.bestSnippet || bestSnippet
      }
      addHit({
        id: doc.id,
        date: doc.date,
        kind: 'day',
        sourceLabel: 'Day header',
        snippet: bestSnippet,
        score: bestScore,
        dayTitle: day.title,
        dayRating: day.dayRating,
      })
      continue
    }

    if (doc.kind === 'entry') {
      const entry = entriesById.get(doc.refId)
      if (!entry) continue
      const tr = ctx.trinketsById.get(entry.trinketId)
      const jar = tr ? ctx.jarsById.get(tr.jarId) : undefined
      if (options.trinketId && entry.trinketId !== options.trinketId) continue
      if (options.jarId && jar?.id !== options.jarId) continue

      const entryAnswers = answersByEntry.get(entry.id) ?? []
      const entryItemSet = new Set<string>()
      const entryTagNames: string[] = []
      if (entry.label && 'itemId' in entry.label && entry.label.itemId) {
        const c = resolveCanonicalItemId(entry.label.itemId, ctx.itemsById)
        entryItemSet.add(c)
      }
      for (const sp of spansBySource.get(`entryLabel:${entry.id}`) ?? []) {
        entryItemSet.add(resolveCanonicalItemId(sp.itemId, ctx.itemsById))
      }
      for (const a of entryAnswers) {
        const q = ctx.qubitsById.get(a.qubitId)
        if (q?.kind === 'library') {
          const ids = Array.isArray(a.value) ? a.value : typeof a.value === 'string' && a.value ? [a.value] : []
          for (const id of ids) entryItemSet.add(resolveCanonicalItemId(String(id), ctx.itemsById))
        }
        for (const sp of spansBySource.get(`answer:${a.id}`) ?? []) {
          entryItemSet.add(resolveCanonicalItemId(sp.itemId, ctx.itemsById))
        }
      }
      if (targetTagId && !entryItemSet.has(targetTagId)) continue

      for (const cid of entryItemSet) {
        const it = ctx.itemsById.get(cid)
        if (it) entryTagNames.push(it.name, ...(it.aliases ?? []))
      }

      const labelText = getEntryDisplayLabel(entry, tr, ctx.itemsById)
      const mediaCaptionTexts: string[] = []
      const ansByQubitId = new Map(entryAnswers.map((a) => [a.qubitId, a]))
      const answeredQubits = entryAnswers
        .map((a) => ctx.qubitsById.get(a.qubitId))
        .filter((q): q is Qubit => Boolean(q))
      const yesNoTexts: string[] = []
      for (const item of buildDisplayQubitItems(answeredQubits)) {
        if (item.type === 'choiceGroup') {
          const sel = resolveChoiceGroupSelection(item.options, (id) => ansByQubitId.get(id)?.value)
          if (sel) yesNoTexts.push(`${item.meta.groupTitle}: ${sel.text}`)
        } else if (item.qubit.kind === 'yesno' && ansByQubitId.get(item.qubit.id)?.value === true) {
          yesNoTexts.push(item.qubit.title)
        }
      }
      const answerTexts = [
        ...entryAnswers
          .map((a) => {
            const q = ctx.qubitsById.get(a.qubitId)
            if (q?.kind === 'text' && typeof a.value === 'string') return a.value
            if (q?.kind === 'link' && typeof a.value === 'object' && a.value && 'url' in a.value) {
              const lk = a.value as LinkAnswerValue
              return `${lk.title || ''} ${lk.url}`.trim()
            }
            if (
              (q?.kind === 'media' || q?.kind === 'voice') &&
              a.value &&
              typeof a.value === 'object' &&
              'mediaIds' in a.value
            ) {
              const mIds = (a.value as MediaAnswerValue).mediaIds ?? []
              for (const mId of mIds) {
                const cTxt = ctx.mediaCaptionsById?.get(mId)
                if (cTxt) mediaCaptionTexts.push(cTxt)
              }
            }
            return ''
          })
          .filter(Boolean),
        ...yesNoTexts,
      ]

      let bestScore = query ? 0 : 60
      let snippet = answerTexts[0] || mediaCaptionTexts[0] || labelText

      if (query) {
        const res = scoreFieldsAcrossDocument(
          [
            { text: labelText, weight: 3.0 },
            ...(entryTagNames.length > 0
              ? [{ text: entryTagNames.join(' '), weight: 2.8, snippetText: entryTagNames.join(', ') }]
              : []),
            ...answerTexts.map((txt) => ({
              text: txt,
              weight: 2.0,
              snippetText: makeSnippet(txt, query),
            })),
            ...mediaCaptionTexts.map((capTxt) => ({
              text: capTxt,
              weight: 1.8,
              snippetText: makeSnippet(capTxt, query),
            })),
            { text: `${jar?.title ?? ''} ${tr?.title ?? ''}`.trim(), weight: 1.2 },
          ],
          query,
          queryTokens,
          Boolean(options.exactPhrase)
        )
        if (res.score <= 0) continue
        bestScore = res.score
        snippet = res.bestSnippet || snippet
      }

      addHit({
        id: doc.id,
        date: doc.date,
        kind: 'entry',
        entryId: entry.id,
        trinketId: entry.trinketId,
        trinketTitle: tr?.title,
        jarId: jar?.id,
        jarTitle: jar?.title,
        jarColor: jar?.color,
        sourceLabel: tr?.title ?? 'Entry',
        snippet,
        score: bestScore,
        dayTitle: day?.title,
        dayRating: day?.dayRating,
      })
      continue
    }

    if (doc.kind === 'capture') {
      const cap = capturesById.get(doc.refId)
      if (!cap || options.trinketId || options.jarId) continue
      const capItemSet = new Set<string>()
      for (const sp of [
        ...(spansBySource.get(`capture:${cap.id}`) ?? []),
        ...(spansBySource.get(`captureTranscript:${cap.id}`) ?? []),
      ]) {
        capItemSet.add(resolveCanonicalItemId(sp.itemId, ctx.itemsById))
      }
      if (targetTagId && !capItemSet.has(targetTagId)) continue

      const capMediaCaption = cap.mediaId ? ctx.mediaCaptionsById?.get(cap.mediaId) : undefined
      let bestScore = query ? 0 : 55
      let snippet = cap.text || cap.transcript || capMediaCaption || cap.label
      if (query) {
        const res = scoreFieldsAcrossDocument(
          [
            { text: cap.label, weight: 2.6 },
            ...(cap.text
              ? [{ text: cap.text, weight: 1.9, snippetText: makeSnippet(cap.text, query) }]
              : []),
            ...(cap.transcript
              ? [{ text: cap.transcript, weight: 1.4, snippetText: makeSnippet(cap.transcript, query) }]
              : []),
            ...(capMediaCaption
              ? [{ text: capMediaCaption, weight: 1.7, snippetText: makeSnippet(capMediaCaption, query) }]
              : []),
          ],
          query,
          queryTokens,
          Boolean(options.exactPhrase)
        )
        if (res.score <= 0) continue
        bestScore = res.score
        snippet = res.bestSnippet || snippet
      }

      addHit({
        id: doc.id,
        date: doc.date,
        kind: 'capture',
        captureId: cap.id,
        sourceLabel: cap.status === 'filed' ? 'Capture · Filed' : 'Capture · Inbox',
        snippet,
        score: bestScore,
        dayTitle: day?.title,
        dayRating: day?.dayRating,
      })
    }
  }

  const groups = Array.from(groupsMap.values())
  for (const g of groups) {
    g.hits.sort((a, b) => b.score - a.score)
  }

  if (options.sortBy === 'bestMatch') {
    groups.sort((a, b) => b.maxScore - a.maxScore || b.date.localeCompare(a.date))
  } else {
    groups.sort((a, b) => b.date.localeCompare(a.date))
  }

  return groups
}
