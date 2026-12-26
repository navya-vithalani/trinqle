export interface TextToken {
  index: number
  text: string
  kind: 'word' | 'whitespace' | 'punctuation'
  start: number
  end: number
}

export interface TextRangeSelection {
  start: number
  end: number
  quote: string
}

const WHITESPACE_ONLY_RE = /^\s+$/
const WORD_CHAR_START_RE = /^(?:[\p{L}\p{M}\p{N}_]|\p{Extended_Pictographic})/u

/**
 * Splits plain text into lossless word, whitespace, and punctuation tokens with exact
 * UTF-16 character offsets. Separating punctuation ensures trailing commas, periods,
 * or quotes are never glued onto word tokens or saved in tag quotes/aliases, while
 * standalone emojis/pictographs remain tappable and taggable word tokens.
 */
export function tokenizeTextWithOffsets(text: string): TextToken[] {
  if (!text) return []
  const tokens: TextToken[] = []
  const re =
    /\s+|(?:\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic})*)|(?:[\p{L}\p{M}\p{N}_]+(?:['’`-][\p{L}\p{M}\p{N}_]+)*)|[^\s\p{L}\p{M}\p{N}_]/gu
  let match: RegExpExecArray | null
  let idx = 0
  while ((match = re.exec(text)) !== null) {
    const chunk = match[0]
    const kind: TextToken['kind'] = WHITESPACE_ONLY_RE.test(chunk)
      ? 'whitespace'
      : WORD_CHAR_START_RE.test(chunk)
        ? 'word'
        : 'punctuation'
    tokens.push({
      index: idx++,
      text: chunk,
      kind,
      start: match.index,
      end: match.index + chunk.length,
    })
  }
  return tokens
}

/**
 * Computes an inclusive character-offset selection spanning from `anchorWord`
 * through `targetWord` while automatically excluding outer whitespace/punctuation.
 */
export function computeWordRangeSelection(
  fullText: string,
  anchorWord: TextToken,
  targetWord: TextToken
): TextRangeSelection {
  const start = Math.min(anchorWord.start, targetWord.start)
  const end = Math.max(anchorWord.end, targetWord.end)
  return {
    start,
    end,
    quote: fullText.slice(start, end),
  }
}

/**
 * Trims leading/trailing whitespace and punctuation from a raw character selection
 * so phrases map cleanly to library items without trailing punctuation.
 */
export function trimSelectionToWordBounds(
  fullText: string,
  start: number,
  end: number
): TextRangeSelection | null {
  const tokens = tokenizeTextWithOffsets(fullText)
  const coveredWords = tokens.filter(
    (t) => t.kind === 'word' && t.start < end && t.end > start
  )
  if (coveredWords.length === 0) return null
  const first = coveredWords[0]
  const last = coveredWords[coveredWords.length - 1]
  return {
    start: first.start,
    end: last.end,
    quote: fullText.slice(first.start, last.end),
  }
}
