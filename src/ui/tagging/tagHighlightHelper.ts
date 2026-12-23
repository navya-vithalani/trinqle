import type React from 'react'
import type { DraftSpanItem, Item, Library, UnderlineStyle } from '../../data/types'
import { findAutoTagMatches } from '../../core/autoTag'
import { getColorSwatch } from '../../core/colors'
import { generateUUIDv7 } from '../../core/ids'
import { reanchorRangesOnTextEdit } from '../../core/spanReanchor'
import type { TextTagHighlight } from '../components/WordRangeSelector'
import type { RenderSpanUnderline } from './TaggedText'

export function getUnderlineStyleCss(underline: UnderlineStyle, colorHex: string): React.CSSProperties {
  return {
    textDecorationLine: 'underline',
    textDecorationStyle: underline,
    textDecorationColor: colorHex,
    textDecorationThickness: '2px',
    textUnderlineOffset: '3px',
  }
}

export function buildTagHighlights(
  spans: DraftSpanItem[],
  librariesById: Map<string, Library>,
  itemsById: Map<string, Item>
): TextTagHighlight[] {
  const out: TextTagHighlight[] = []
  for (const sp of spans) {
    if (sp.rejected || sp.end <= sp.start) continue
    const item = itemsById.get(sp.itemId)
    const lib = item ? librariesById.get(item.libraryId) : undefined
    const colorHex = lib ? getColorSwatch(lib.color)?.hex ?? 'var(--color-accent)' : 'var(--color-accent)'
    out.push({
      id: sp.id,
      start: sp.start,
      end: sp.end,
      quote: sp.quote,
      itemId: sp.itemId,
      itemName: item?.name ?? sp.quote,
      libraryId: lib?.id ?? item?.libraryId ?? '',
      libraryName: lib?.name ?? 'Tag',
      colorHex,
      underline: lib?.underline ?? 'solid',
      rating: sp.rating,
      auto: sp.auto,
      rejected: sp.rejected,
    })
  }
  return out
}

export function buildRenderUnderlines(
  spans: Array<Pick<DraftSpanItem, 'id' | 'start' | 'end' | 'itemId' | 'rejected'>>,
  librariesById: Map<string, Library>,
  itemsById: Map<string, Item>
): RenderSpanUnderline[] {
  const out: RenderSpanUnderline[] = []
  for (const sp of spans) {
    if (sp.rejected || sp.end <= sp.start) continue
    const item = itemsById.get(sp.itemId)
    const lib = item ? librariesById.get(item.libraryId) : undefined
    out.push({
      id: sp.id,
      start: sp.start,
      end: sp.end,
      colorHex: lib ? getColorSwatch(lib.color)?.hex ?? 'var(--color-accent)' : 'var(--color-accent)',
      underline: lib?.underline ?? 'solid',
      rejected: sp.rejected,
    })
  }
  return out
}

/**
 * Re-anchors existing draft spans against an edited text value and runs auto-tagging
 * across eligible libraries cleanly. Returns dropped spans so callers can offer Undo.
 */
export function applyAutoTagAndReanchor(params: {
  previousText: string
  nextText: string
  currentSpans: DraftSpanItem[]
  libraries: Library[]
  items: Item[]
}): {
  nextSpans: DraftSpanItem[]
  droppedSpans: DraftSpanItem[]
} {
  const { previousText, nextText, currentSpans, libraries, items } = params
  const { kept, shifted, dropped } = reanchorRangesOnTextEdit(
    previousText,
    nextText,
    currentSpans
  )
  const reanchored = [...kept, ...shifted].filter(
    (s) => nextText.slice(s.start, s.end) === s.quote
  )
  const autoMatches = findAutoTagMatches({
    text: nextText,
    libraries,
    items,
    existingSpans: reanchored,
  })
  const addedAuto: DraftSpanItem[] = autoMatches.map((m) => ({
    id: generateUUIDv7(),
    start: m.start,
    end: m.end,
    quote: m.quote,
    itemId: m.itemId,
    auto: true,
  }))
  const merged = [...reanchored, ...addedAuto].sort((a, b) => a.start - b.start)
  return {
    nextSpans: merged,
    droppedSpans: dropped,
  }
}
