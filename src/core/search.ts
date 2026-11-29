import type {
  Day,
  DayRating,
  Answer,
  AnswerLink,
  Question,
  Part,
  Library,
  Item,
  Chapter,
  QotdEntry,
} from '../data/types'

export type SearchSourceKind = 'all' | 'text' | 'library' | 'day_header' | 'reflections'

export interface SearchFilterOptions {
  query: string
  sourceKind?: SearchSourceKind
  sectionId?: string
  questionId?: string
  chapterId?: string
  startDate?: string
  endDate?: string
  exactPhrase?: boolean
  sortBy?: 'newest' | 'bestMatch'
}

export interface SearchHit {
  id: string
  date?: string
  chapterId?: string
  sourceKind: 'text' | 'library' | 'day_header' | 'reflections'
  sourceLabel: string // e.g. "Dream story", "Fitness: Workout", "Day Title"
  snippet: string
  highlightedSnippet: string
  score: number // Higher = better match
  dayTitle?: string
  dayRating?: DayRating
}

export interface DaySearchResult {
  date: string
  chapterId?: string
  dayTitle?: string
  dayRating?: DayRating
  hits: SearchHit[]
  maxScore: number
}

/**
 * Computes Levenshtein distance between two strings.
 */
export function levenshteinDistance(s1: string, s2: string): number {
  const m = s1.length
  const n = s2.length
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array(n + 1).fill(0))

  for (let i = 0; i <= m; i++) dp[i][0] = i
  for (let j = 0; j <= n; j++) dp[0][j] = j

  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      if (s1[i - 1] === s2[j - 1]) {
        dp[i][j] = dp[i - 1][j - 1]
      } else {
        dp[i][j] = 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1])
      }
    }
  }

  return dp[m][n]
}

/**
 * Checks if a word fuzzy matches a target term.
 * Allows prefix match or edit distance <= 2 for words >= 4 characters.
 */
function fuzzyMatchWord(word: string, queryWord: string): boolean {
  if (word.startsWith(queryWord)) return true
  if (queryWord.length < 3) return word === queryWord

  const maxDist = queryWord.length >= 6 ? 2 : 1
  return levenshteinDistance(word, queryWord) <= maxDist
}

const MARK_OPEN = '<mark class="bg-amber-200 dark:bg-amber-900/60 font-semibold px-0.5 rounded">'
const MARK_CLOSE = '</mark>'

function escapeRegex(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

/**
 * Highlights matches in text safely by HTML-escaping content and escaping RegExp tokens.
 */
function highlightText(text: string, queryWords: string[]): { highlighted: string; score: number } {
  let score = 0
  const lower = text.toLowerCase()
  const matchedTerms: string[] = []

  for (const qw of queryWords) {
    if (!qw) continue
    const safeQw = escapeRegex(qw)
    const regex = new RegExp(safeQw, 'i')
    if (regex.test(text)) {
      score += 10
      matchedTerms.push(qw)
    } else {
      const words = lower.split(/[\s,.;:!?]+/)
      for (const w of words) {
        if (w && fuzzyMatchWord(w, qw)) {
          score += 5
          matchedTerms.push(w)
          break
        }
      }
    }
  }

  let highlighted = escapeHtml(text)
  if (matchedTerms.length > 0) {
    const uniqueEscaped = Array.from(new Set(matchedTerms.map((t) => escapeRegex(escapeHtml(t)))))
    const combinedRegex = new RegExp(`(${uniqueEscaped.join('|')})`, 'gi')
    highlighted = highlighted.replace(combinedRegex, `${MARK_OPEN}$1${MARK_CLOSE}`)
  }

  return { highlighted, score }
}

function highlightExactPhrase(text: string, cleanQuery: string): string {
  const safeEscapedText = escapeHtml(text)
  const safeEscapedQuery = escapeRegex(escapeHtml(cleanQuery))
  if (!safeEscapedQuery) return safeEscapedText
  return safeEscapedText.replace(new RegExp(`(${safeEscapedQuery})`, 'gi'), `${MARK_OPEN}$1${MARK_CLOSE}`)
}

export interface SearchIndexData {
  days: Day[]
  answers: Answer[]
  answerLinks: AnswerLink[]
  questions: Question[]
  parts: Part[]
  libraries: Library[]
  items: Item[]
  chapters: Chapter[]
  qotdEntries?: QotdEntry[]
}

/**
 * Executes a full-text fuzzy and exact search across all journal data.
 */
export function searchArchive(
  data: SearchIndexData,
  options: SearchFilterOptions
): DaySearchResult[] {
  const {
    days,
    answers,
    answerLinks,
    questions,
    parts,
    items,
    chapters,
    qotdEntries = [],
  } = data

  const qMap = new Map<string, Question>()
  questions.forEach((q) => qMap.set(q.id, q))

  const pMap = new Map<string, Part>()
  parts.forEach((p) => pMap.set(p.id, p))

  const itemMap = new Map<string, Item>()
  items.forEach((i) => itemMap.set(i.id, i))

  const dayMap = new Map<string, Day>()
  days.forEach((d) => dayMap.set(d.date, d))

  const queryRaw = options.query.trim()
  if (!queryRaw) return []

  // Check if quoted phrase
  const isQuoted =
    options.exactPhrase ||
    (queryRaw.startsWith('"') && queryRaw.endsWith('"') && queryRaw.length >= 2)
  const cleanQuery = isQuoted
    ? queryRaw.replace(/^"|"$/g, '').toLowerCase().trim()
    : queryRaw.toLowerCase()

  const queryWords = cleanQuery.split(/\s+/).filter(Boolean)
  const hits: SearchHit[] = []

  // 1. Search Text Answers
  if (!options.sourceKind || options.sourceKind === 'all' || options.sourceKind === 'text') {
    for (const ans of answers) {
      if (typeof ans.value !== 'string') continue
      const textVal = ans.value.trim()
      if (!textVal) continue

      const part = pMap.get(ans.partId)
      const question = qMap.get(ans.questionId)

      // Apply section / question / chapter filters
      if (options.sectionId && question?.sectionId !== options.sectionId) continue
      if (options.questionId && ans.questionId !== options.questionId) continue
      if (options.startDate && ans.date < options.startDate) continue
      if (options.endDate && ans.date > options.endDate) continue

      const day = dayMap.get(ans.date)
      if (options.chapterId && day?.chapterId !== options.chapterId) continue

      const lowerText = textVal.toLowerCase()
      let matched = false
      let hitScore = 0
      let highlighted = textVal

      if (isQuoted) {
        if (lowerText.includes(cleanQuery)) {
          matched = true
          hitScore = 20
          highlighted = highlightExactPhrase(textVal, cleanQuery)
        }
      } else {
        const hRes = highlightText(textVal, queryWords)
        if (hRes.score > 0) {
          matched = true
          hitScore = hRes.score
          highlighted = hRes.highlighted
        }
      }

      if (matched) {
        hits.push({
          id: ans.id,
          date: ans.date,
          chapterId: day?.chapterId,
          sourceKind: 'text',
          sourceLabel: `${question?.label || 'Question'} • ${part?.label || 'Text'}`,
          snippet: textVal.length > 220 ? `${textVal.slice(0, 220)}...` : textVal,
          highlightedSnippet: highlighted,
          score: hitScore,
          dayTitle: day?.title,
          dayRating: day?.dayRating,
        })
      }
    }
  }

  // 2. Search Library Items via AnswerLink
  if (!options.sourceKind || options.sourceKind === 'all' || options.sourceKind === 'library') {
    for (const link of answerLinks) {
      const item = itemMap.get(link.itemId)
      if (!item) continue

      const day = dayMap.get(link.date)
      if (options.chapterId && day?.chapterId !== options.chapterId) continue
      if (options.startDate && link.date < options.startDate) continue
      if (options.endDate && link.date > options.endDate) continue

      const itemName = item.name
      const lowerName = itemName.toLowerCase()
      let matched = false
      let hitScore = 0

      if (isQuoted) {
        matched = lowerName.includes(cleanQuery)
        hitScore = 15
      } else {
        matched = queryWords.some((qw) => fuzzyMatchWord(lowerName, qw))
        hitScore = 10
      }

      if (matched) {
        const safeItemName = escapeHtml(itemName)
        hits.push({
          id: link.id,
          date: link.date,
          chapterId: day?.chapterId,
          sourceKind: 'library',
          sourceLabel: `Tag: ${itemName}`,
          snippet: itemName,
          highlightedSnippet: `${MARK_OPEN}${safeItemName}${MARK_CLOSE}`,
          score: hitScore,
          dayTitle: day?.title,
          dayRating: day?.dayRating,
        })
      }
    }
  }

  // 3. Search Day Headers (Title & One-liner)
  if (!options.sourceKind || options.sourceKind === 'all' || options.sourceKind === 'day_header') {
    for (const day of days) {
      if (options.chapterId && day.chapterId !== options.chapterId) continue
      if (options.startDate && day.date < options.startDate) continue
      if (options.endDate && day.date > options.endDate) continue

      const combinedHeader = `${day.title || ''} ${day.highlights || ''}`.trim()
      if (!combinedHeader) continue

      const lowerHeader = combinedHeader.toLowerCase()
      let matched = false
      let hitScore = 0
      let highlighted = combinedHeader

      if (isQuoted) {
        if (lowerHeader.includes(cleanQuery)) {
          matched = true
          hitScore = 25
          highlighted = highlightExactPhrase(combinedHeader, cleanQuery)
        }
      } else {
        const hRes = highlightText(combinedHeader, queryWords)
        if (hRes.score > 0) {
          matched = true
          hitScore = hRes.score + 5
          highlighted = hRes.highlighted
        }
      }

      if (matched) {
        hits.push({
          id: `day_${day.date}`,
          date: day.date,
          chapterId: day.chapterId,
          sourceKind: 'day_header',
          sourceLabel: 'Day Title & Summary',
          snippet: combinedHeader,
          highlightedSnippet: highlighted,
          score: hitScore,
          dayTitle: day.title,
          dayRating: day.dayRating,
        })
      }
    }
  }

  // 4. Search Chapter Reflections & QOTD entries
  if (!options.sourceKind || options.sourceKind === 'all' || options.sourceKind === 'reflections') {
    for (const ch of chapters) {
      if (options.chapterId && ch.id !== options.chapterId) continue
      for (const block of ch.reflections?.blocks || []) {
        const textVal = `${block.title} ${block.text}`.trim()
        if (!textVal) continue

        const lowerVal = textVal.toLowerCase()
        let matched = false
        let hitScore = 0
        let highlighted = textVal

        if (isQuoted) {
          if (lowerVal.includes(cleanQuery)) {
            matched = true
            hitScore = 15
            highlighted = highlightExactPhrase(textVal, cleanQuery)
          }
        } else {
          const hRes = highlightText(textVal, queryWords)
          if (hRes.score > 0) {
            matched = true
            hitScore = hRes.score
            highlighted = hRes.highlighted
          }
        }

        if (matched) {
          hits.push({
            id: block.id,
            chapterId: ch.id,
            sourceKind: 'reflections',
            sourceLabel: block.title || 'Chapter Reflection',
            snippet: block.text.length > 220 ? `${block.text.slice(0, 220)}...` : block.text,
            highlightedSnippet: highlighted,
            score: hitScore,
          })
        }
      }
    }

    for (const qotd of qotdEntries) {
      const answerVal = (qotd.answer || '').trim()
      if (!answerVal) continue
      const day = dayMap.get(qotd.date)
      if (options.chapterId && day?.chapterId !== options.chapterId) continue
      if (options.startDate && qotd.date < options.startDate) continue
      if (options.endDate && qotd.date > options.endDate) continue

      const lowerVal = answerVal.toLowerCase()
      let matched = false
      let hitScore = 0
      let highlighted = answerVal

      if (isQuoted) {
        if (lowerVal.includes(cleanQuery)) {
          matched = true
          hitScore = 15
          highlighted = highlightExactPhrase(answerVal, cleanQuery)
        }
      } else {
        const hRes = highlightText(answerVal, queryWords)
        if (hRes.score > 0) {
          matched = true
          hitScore = hRes.score
          highlighted = hRes.highlighted
        }
      }

      if (matched) {
        hits.push({
          id: qotd.id,
          date: qotd.date,
          chapterId: day?.chapterId,
          sourceKind: 'reflections',
          sourceLabel: `QOTD: ${qotd.promptText}`,
          snippet: answerVal.length > 220 ? `${answerVal.slice(0, 220)}...` : answerVal,
          highlightedSnippet: highlighted,
          score: hitScore,
          dayTitle: day?.title,
          dayRating: day?.dayRating,
        })
      }
    }
  }

  // Group hits by Day (or chapter if reflections without date)
  const groupedByDay = new Map<string, DaySearchResult>()

  for (const hit of hits) {
    const key = hit.date || `chapter_${hit.chapterId || 'unknown'}`
    const existing = groupedByDay.get(key)
    if (existing) {
      existing.hits.push(hit)
      existing.maxScore = Math.max(existing.maxScore, hit.score)
    } else {
      const day = hit.date ? dayMap.get(hit.date) : undefined
      groupedByDay.set(key, {
        date: hit.date || '',
        chapterId: hit.chapterId,
        dayTitle: day?.title || hit.dayTitle,
        dayRating: day?.dayRating || hit.dayRating,
        hits: [hit],
        maxScore: hit.score,
      })
    }
  }

  const results = Array.from(groupedByDay.values())

  // Sort
  if (options.sortBy === 'bestMatch') {
    results.sort((a, b) => b.maxScore - a.maxScore)
  } else {
    // Newest first by default
    results.sort((a, b) => (b.date || '').localeCompare(a.date || ''))
  }

  return results
}
