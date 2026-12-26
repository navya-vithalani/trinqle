import React from 'react'
import type { UnderlineStyle } from '../../data/types'
import { tokenizeTextWithOffsets } from '../../core/textTokens'
import { getUnderlineStyleCss } from './tagHighlightHelper'

export interface RenderSpanUnderline {
  id: string
  start: number
  end: number
  colorHex: string
  underline: UnderlineStyle
  rejected?: boolean
}

export interface RenderEntryTint {
  id: string
  start: number
  end: number
  colorHex: string
}

interface TaggedTextProps {
  text: string
  spans?: RenderSpanUnderline[]
  entryTints?: RenderEntryTint[]
  className?: string
  emptyPlaceholder?: string
}

function renderLayeredUnderlines(
  content: React.ReactNode,
  matchedSpans: RenderSpanUnderline[],
  startIndex = 0
): React.ReactNode {
  let node = content
  for (let i = matchedSpans.length - 1; i >= startIndex; i--) {
    const sp = matchedSpans[i]
    const baseStyle = getUnderlineStyleCss(sp.underline, sp.colorHex)
    const layeredOffset = `${3 + i * 3}px`
    node = (
      <span
        style={{
          ...baseStyle,
          textUnderlineOffset: layeredOffset,
        }}
      >
        {node}
      </span>
    )
  }
  return node
}

/**
 * Plain-text renderer displaying library tag underlines (solid/dotted/dashed/wavy/double
 * in the library's color) and linked-entry background tints while preserving line breaks.
 * Overlapping spans render with stepped underline offsets so multiple library tags remain visible.
 * Rejected automatic spans are never drawn.
 */
export const TaggedText: React.FC<TaggedTextProps> = ({
  text,
  spans = [],
  entryTints = [],
  className = '',
  emptyPlaceholder,
}) => {
  if (!text) {
    return emptyPlaceholder ? (
      <span className={`italic text-[var(--color-ink-soft)] ${className}`}>{emptyPlaceholder}</span>
    ) : null
  }

  const activeSpans = spans.filter((s) => !s.rejected && s.end > s.start)
  const activeTints = entryTints.filter((t) => t.end > t.start)

  if (activeSpans.length === 0 && activeTints.length === 0) {
    return <span className={`whitespace-pre-wrap break-words ${className}`}>{text}</span>
  }

  const tokens = tokenizeTextWithOffsets(text)

  return (
    <span className={`whitespace-pre-wrap break-words ${className}`}>
      {tokens.map((tok) => {
        if (tok.kind === 'whitespace') {
          const innerTint = activeTints.find((b) => tok.start >= b.start && tok.end <= b.end)
          const innerSpans = activeSpans.filter((s) => tok.start >= s.start && tok.end <= s.end)
          if (!innerTint && innerSpans.length === 0) {
            return <React.Fragment key={tok.index}>{tok.text}</React.Fragment>
          }
          const firstStyle =
            innerSpans.length > 0 ? getUnderlineStyleCss(innerSpans[0].underline, innerSpans[0].colorHex) : undefined
          return (
            <span
              key={tok.index}
              style={{
                ...(innerTint
                  ? { backgroundColor: `color-mix(in srgb, ${innerTint.colorHex} 18%, transparent)` }
                  : {}),
                ...(firstStyle ?? {}),
              }}
            >
              {renderLayeredUnderlines(tok.text, innerSpans, 1)}
            </span>
          )
        }

        const matchedTint = activeTints.find((b) => tok.start < b.end && tok.end > b.start)
        const matchedSpans = activeSpans.filter((s) => tok.start < s.end && tok.end > s.start)

        if (!matchedTint && matchedSpans.length === 0) {
          return <React.Fragment key={tok.index}>{tok.text}</React.Fragment>
        }

        const firstMatchedStyle =
          matchedSpans.length > 0
            ? getUnderlineStyleCss(matchedSpans[0].underline, matchedSpans[0].colorHex)
            : undefined

        return (
          <span
            key={tok.index}
            style={{
              ...(matchedTint
                ? {
                    backgroundColor: `color-mix(in srgb, ${matchedTint.colorHex} 18%, transparent)`,
                  }
                : {}),
              ...(firstMatchedStyle ?? {}),
            }}
            className={matchedTint ? 'rounded px-0.5' : undefined}
          >
            {renderLayeredUnderlines(tok.text, matchedSpans, 1)}
          </span>
        )
      })}
    </span>
  )
}
