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

/**
 * Plain-text renderer displaying library tag underlines (solid/dotted/dashed/wavy/double
 * in the library's color) and linked-entry background tints while preserving line breaks.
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
          const innerSpan = activeSpans.find((s) => tok.start >= s.start && tok.end <= s.end)
          if (!innerTint && !innerSpan) {
            return <React.Fragment key={tok.index}>{tok.text}</React.Fragment>
          }
          return (
            <span
              key={tok.index}
              style={{
                ...(innerTint
                  ? { backgroundColor: `color-mix(in srgb, ${innerTint.colorHex} 18%, transparent)` }
                  : {}),
                ...(innerSpan ? getUnderlineStyleCss(innerSpan.underline, innerSpan.colorHex) : {}),
              }}
            >
              {tok.text}
            </span>
          )
        }

        const matchedTint = activeTints.find((b) => tok.start < b.end && tok.end > b.start)
        const matchedSpan = activeSpans.find((s) => tok.start < s.end && tok.end > s.start)

        if (!matchedTint && !matchedSpan) {
          return <React.Fragment key={tok.index}>{tok.text}</React.Fragment>
        }

        return (
          <span
            key={tok.index}
            style={{
              ...(matchedTint
                ? {
                    backgroundColor: `color-mix(in srgb, ${matchedTint.colorHex} 18%, transparent)`,
                  }
                : {}),
              ...(matchedSpan ? getUnderlineStyleCss(matchedSpan.underline, matchedSpan.colorHex) : {}),
            }}
            className={matchedTint ? 'rounded px-0.5' : undefined}
          >
            {tok.text}
          </span>
        )
      })}
    </span>
  )
}
