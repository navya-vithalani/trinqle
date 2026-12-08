export interface InsertTranscriptParams {
  currentValue: string
  transcript: string
  multiline: boolean
  selectionStart?: number | null
  selectionEnd?: number | null
  maxLength?: number
}

export interface InsertTranscriptResult {
  nextValue: string
  nextCursor: number
}

/**
 * Inserts transcribed text into an input or textarea:
 * - Multiline: inserts at the cursor/selection with smart spacing around adjacent words.
 * - Single-line: appends with a space when existing text is non-empty.
 */
export function insertTranscriptIntoText(
  params: InsertTranscriptParams
): InsertTranscriptResult {
  const cleanTranscript = params.transcript.trim()
  if (!cleanTranscript) {
    const pos = params.selectionEnd ?? params.currentValue.length
    return { nextValue: params.currentValue, nextCursor: pos }
  }

  let nextValue: string
  let nextCursor: number

  if (!params.multiline) {
    const base = params.currentValue.trimEnd()
    nextValue = base ? `${base} ${cleanTranscript}` : cleanTranscript
    nextCursor = nextValue.length
  } else {
    const len = params.currentValue.length
    const rawStart =
      typeof params.selectionStart === 'number'
        ? Math.max(0, Math.min(len, params.selectionStart))
        : len
    const rawEnd =
      typeof params.selectionEnd === 'number'
        ? Math.max(rawStart, Math.min(len, params.selectionEnd))
        : rawStart

    const before = params.currentValue.slice(0, rawStart)
    const after = params.currentValue.slice(rawEnd)

    const needsLeadingSpace = before.length > 0 && !/\s$/.test(before)
    const needsTrailingSpace = after.length > 0 && !/^\s/.test(after)

    const inserted = `${needsLeadingSpace ? ' ' : ''}${cleanTranscript}${needsTrailingSpace ? ' ' : ''}`
    nextValue = `${before}${inserted}${after}`
    nextCursor = before.length + inserted.length
  }

  if (typeof params.maxLength === 'number' && params.maxLength > 0 && nextValue.length > params.maxLength) {
    nextValue = nextValue.slice(0, params.maxLength)
    nextCursor = Math.min(nextCursor, nextValue.length)
  }

  return { nextValue, nextCursor }
}
