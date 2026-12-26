export interface ReanchorTarget {
  id: string
  start: number
  end: number
  quote: string
}

export interface ReanchorResult<T extends ReanchorTarget> {
  kept: T[]
  shifted: T[]
  dropped: T[]
}

/**
 * Computes the minimal single edit window between `oldText` and `newText` and re-anchors
 * existing text spans (or text-linked entry excerpts) by quote and offset. Any range
 * touching the edited region is returned in `dropped` so callers can offer undo.
 */
export function reanchorRangesOnTextEdit<T extends ReanchorTarget>(
  oldText: string,
  newText: string,
  items: T[]
): ReanchorResult<T> {
  if (oldText === newText || items.length === 0) {
    return { kept: items, shifted: [], dropped: [] }
  }

  const oldLen = oldText.length
  const newLen = newText.length
  const minLen = Math.min(oldLen, newLen)

  let prefixLen = 0
  while (prefixLen < minLen && oldText[prefixLen] === newText[prefixLen]) {
    prefixLen++
  }
  // Never bisect a UTF-16 surrogate pair across the prefix edit boundary
  if (prefixLen > 0) {
    const prevCode = oldText.charCodeAt(prefixLen - 1)
    if (prevCode >= 0xd800 && prevCode <= 0xdbff) {
      prefixLen--
    }
  }

  let suffixLen = 0
  while (
    suffixLen < minLen - prefixLen &&
    oldText[oldLen - 1 - suffixLen] === newText[newLen - 1 - suffixLen]
  ) {
    suffixLen++
  }
  // Never bisect a UTF-16 surrogate pair across the suffix edit boundary
  if (suffixLen > 0) {
    const boundaryCode = oldText.charCodeAt(oldLen - suffixLen)
    if (boundaryCode >= 0xdc00 && boundaryCode <= 0xdfff) {
      suffixLen--
    }
  }

  const oldEditEnd = oldLen - suffixLen
  const delta = newLen - oldLen

  const kept: T[] = []
  const shifted: T[] = []
  const dropped: T[] = []

  for (const item of items) {
    if (item.end <= prefixLen) {
      if (newText.slice(item.start, item.end) === item.quote) {
        kept.push(item)
      } else {
        dropped.push(item)
      }
      continue
    }

    if (item.start >= oldEditEnd) {
      const nextStart = item.start + delta
      const nextEnd = item.end + delta
      if (
        nextStart >= 0 &&
        nextEnd <= newLen &&
        newText.slice(nextStart, nextEnd) === item.quote
      ) {
        shifted.push({ ...item, start: nextStart, end: nextEnd })
      } else {
        dropped.push(item)
      }
      continue
    }

    // Span touches or overlaps the edited region
    dropped.push(item)
  }

  return { kept, shifted, dropped }
}
