import type { CopiedSpanSeed, Span } from '../data/types'

/**
 * Copies spans (including rejected automatic spans) strictly enclosed within `[range.start, range.end]`
 * with offsets shifted by `-range.start`. Any span crossing a range boundary is dropped.
 */
export function copySpansForExcerpt(
  spans: Array<Pick<Span, 'start' | 'end' | 'quote' | 'itemId' | 'rating' | 'auto' | 'rejected' | 'deletedAt'>>,
  range?: { start: number; end: number }
): CopiedSpanSeed[] {
  const startOffset = range ? range.start : 0
  return spans
    .filter((s) => {
      if (s.deletedAt) return false
      if (!range) return true
      return s.start >= range.start && s.end <= range.end
    })
    .map((s) => ({
      start: s.start - startOffset,
      end: s.end - startOffset,
      quote: s.quote,
      itemId: s.itemId,
      rating: s.rating,
      auto: s.auto,
      rejected: s.rejected,
    }))
}
