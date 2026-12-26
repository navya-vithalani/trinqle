import React, { useEffect, useMemo, useRef, useState } from 'react'
import type { UnderlineStyle } from '../../data/types'
import {
  computeWordRangeSelection,
  tokenizeTextWithOffsets,
  type TextToken,
} from '../../core/textTokens'
import { getUnderlineStyleCss } from '../tagging/tagHighlightHelper'

export interface RangeSelection {
  start: number
  end: number
  quote: string
}

export interface RangeBracket {
  id: string
  start: number
  end: number
  label: string
  subtitle?: string
  colorHex?: string
  onClick?: () => void
  onUnlink?: () => void
}

export interface TextTagHighlight {
  id: string
  start: number
  end: number
  quote: string
  itemId: string
  itemName: string
  libraryId: string
  libraryName: string
  colorHex: string
  underline: UnderlineStyle
  rating?: number
  auto?: boolean
  rejected?: boolean
}

export type OverlapLayerItem =
  | { kind: 'entry'; bracket: RangeBracket }
  | { kind: 'tag'; tag: TextTagHighlight }

interface WordRangeSelectorProps {
  text: string
  selectedRange: RangeSelection | null
  brackets?: RangeBracket[]
  tags?: TextTagHighlight[]
  disabled?: boolean
  showSummaryPills?: boolean
  onSelectRange: (range: RangeSelection | null) => void
  onInspectLayers?: (layers: OverlapLayerItem[], activeIndex: number, anchorToken: TextToken) => void
}

const LONG_PRESS_MS = 420
const MOVE_CANCEL_PX = 8

/**
 * Cursorless word-range selector & tag surface.
 * - Punctuation is tokenized separately so trailing commas/periods are excluded.
 * - Linked entries show as soft background tints; tags show as library underlines.
 * - Tapping an overlapping entry/tag cycles through layers at that position;
 *   long-press starts/extends a word range selection across existing tags.
 */
export const WordRangeSelector: React.FC<WordRangeSelectorProps> = ({
  text,
  selectedRange,
  brackets = [],
  tags = [],
  disabled = false,
  showSummaryPills = true,
  onSelectRange,
  onInspectLayers,
}) => {
  const [anchorTokenIdx, setAnchorTokenIdx] = useState<number | null>(null)
  const lastInspectRef = useRef<{ tokenIdx: number; layerIdx: number } | null>(null)
  const longPressTimerRef = useRef<number | null>(null)
  const pressOriginRef = useRef<{ x: number; y: number } | null>(null)
  const longPressTriggeredRef = useRef<boolean>(false)

  useEffect(() => {
    setAnchorTokenIdx(null)
    lastInspectRef.current = null
  }, [text])

  useEffect(() => {
    if (!selectedRange) {
      setAnchorTokenIdx(null)
    }
  }, [selectedRange])

  useEffect(() => {
    return () => {
      if (longPressTimerRef.current !== null) {
        window.clearTimeout(longPressTimerRef.current)
      }
    }
  }, [])

  const tokens = useMemo(() => tokenizeTextWithOffsets(text), [text])
  const wordTokens = useMemo(() => tokens.filter((t) => t.kind === 'word'), [tokens])
  const activeTags = useMemo(
    () => tags.filter((t) => !t.rejected && t.end > t.start),
    [tags]
  )

  const getLayersForToken = (tok: TextToken): OverlapLayerItem[] => {
    const entryLayers: OverlapLayerItem[] = brackets
      .filter((b) => tok.start < b.end && tok.end > b.start)
      .sort((a, b) => b.end - b.start - (a.end - a.start))
      .map((bracket) => ({ kind: 'entry', bracket }))

    const tagLayers: OverlapLayerItem[] = activeTags
      .filter((t) => tok.start < t.end && tok.end > t.start)
      .sort((a, b) => b.end - b.start - (a.end - a.start))
      .map((tag) => ({ kind: 'tag', tag }))

    return [...entryLayers, ...tagLayers]
  }

  const startAnchorOnWord = (tok: TextToken) => {
    lastInspectRef.current = null
    setAnchorTokenIdx(tok.index)
    onSelectRange({
      start: tok.start,
      end: tok.end,
      quote: text.slice(tok.start, tok.end),
    })
  }

  const handleTapWord = (tok: TextToken) => {
    if (disabled) return
    if (longPressTriggeredRef.current) {
      longPressTriggeredRef.current = false
      return
    }

    // If user already started a word selection, second tap extends it across any tags cleanly
    if (anchorTokenIdx !== null && selectedRange) {
      const anchorTok = tokens[anchorTokenIdx]
      if (!anchorTok) {
        startAnchorOnWord(tok)
        return
      }
      if (
        tok.index === anchorTokenIdx &&
        selectedRange.start === tok.start &&
        selectedRange.end === tok.end
      ) {
        setAnchorTokenIdx(null)
        onSelectRange(null)
        return
      }
      onSelectRange(computeWordRangeSelection(text, anchorTok, tok))
      return
    }

    // Check overlapping Entry / Tag layers at this word
    const layers = getLayersForToken(tok)
    if (layers.length > 0 && onInspectLayers) {
      const prev = lastInspectRef.current
      const nextLayerIdx =
        prev && prev.tokenIdx === tok.index ? (prev.layerIdx + 1) % layers.length : 0
      lastInspectRef.current = { tokenIdx: tok.index, layerIdx: nextLayerIdx }
      onInspectLayers(layers, nextLayerIdx, tok)
      return
    }

    // Plain word tap -> select immediately
    startAnchorOnWord(tok)
  }

  const cancelLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current)
      longPressTimerRef.current = null
    }
    pressOriginRef.current = null
  }

  const handlePointerDownWord = (tok: TextToken, e: React.PointerEvent<HTMLButtonElement>) => {
    if (disabled) return
    cancelLongPress()
    longPressTriggeredRef.current = false
    pressOriginRef.current = { x: e.clientX, y: e.clientY }
    longPressTimerRef.current = window.setTimeout(() => {
      longPressTimerRef.current = null
      longPressTriggeredRef.current = true
      if (anchorTokenIdx !== null && selectedRange && tokens[anchorTokenIdx]) {
        onSelectRange(computeWordRangeSelection(text, tokens[anchorTokenIdx], tok))
      } else {
        startAnchorOnWord(tok)
      }
    }, LONG_PRESS_MS)
  }

  const handlePointerMoveWord = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (!pressOriginRef.current || longPressTimerRef.current === null) return
    const dx = Math.abs(e.clientX - pressOriginRef.current.x)
    const dy = Math.abs(e.clientY - pressOriginRef.current.y)
    if (dx > MOVE_CANCEL_PX || dy > MOVE_CANCEL_PX) {
      cancelLongPress()
    }
  }

  return (
    <div className="space-y-2.5">
      <div
        className="rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/60 p-3 text-xs leading-relaxed select-none whitespace-pre-wrap break-words"
        aria-label="Word range text selector"
      >
        {wordTokens.length === 0 ? (
          <span className="text-[var(--color-ink-soft)] italic">No text yet.</span>
        ) : (
          tokens.map((tok) => {
            if (tok.kind === 'whitespace') {
              const innerSelected = Boolean(
                selectedRange && tok.start >= selectedRange.start && tok.end <= selectedRange.end
              )
              const innerBracket = !innerSelected
                ? brackets.find((b) => tok.start >= b.start && tok.end <= b.end)
                : undefined
              const innerTag = activeTags.find((t) => tok.start >= t.start && tok.end <= t.end)

              if (!innerSelected && !innerBracket && !innerTag) {
                return <React.Fragment key={tok.index}>{tok.text}</React.Fragment>
              }
              return (
                <span
                  key={tok.index}
                  style={{
                    ...(innerBracket?.colorHex
                      ? {
                          backgroundColor: `color-mix(in srgb, ${innerBracket.colorHex} 18%, transparent)`,
                        }
                      : {}),
                    ...(innerTag
                      ? getUnderlineStyleCss(innerTag.underline, innerTag.colorHex)
                      : {}),
                  }}
                  className={
                    innerSelected
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                      : undefined
                  }
                >
                  {tok.text}
                </span>
              )
            }

            if (tok.kind === 'punctuation') {
              const innerTag = activeTags.find((t) => tok.start >= t.start && tok.end <= t.end)
              const innerBracket = brackets.find((b) => tok.start >= b.start && tok.end <= b.end)
              return (
                <span
                  key={tok.index}
                  style={{
                    ...(innerBracket?.colorHex
                      ? {
                          backgroundColor: `color-mix(in srgb, ${innerBracket.colorHex} 18%, transparent)`,
                        }
                      : {}),
                    ...(innerTag
                      ? getUnderlineStyleCss(innerTag.underline, innerTag.colorHex)
                      : {}),
                  }}
                  className="text-[var(--color-ink)]"
                >
                  {tok.text}
                </span>
              )
            }

            const isSelected = Boolean(
              selectedRange && tok.start < selectedRange.end && tok.end > selectedRange.start
            )
            const matchingBracket = brackets.find(
              (b) => tok.start < b.end && tok.end > b.start
            )
            const matchingTag = activeTags.find(
              (t) => tok.start < t.end && tok.end > t.start
            )

            const style: React.CSSProperties = {
              ...(matchingTag
                ? getUnderlineStyleCss(matchingTag.underline, matchingTag.colorHex)
                : {}),
              ...(!isSelected && matchingBracket
                ? {
                    backgroundColor: matchingBracket.colorHex
                      ? `color-mix(in srgb, ${matchingBracket.colorHex} 18%, transparent)`
                      : 'color-mix(in srgb, var(--color-accent) 14%, transparent)',
                  }
                : {}),
            }

            return (
              <button
                key={tok.index}
                type="button"
                disabled={disabled}
                onClick={() => handleTapWord(tok)}
                onPointerDown={(e) => handlePointerDownWord(tok, e)}
                onPointerMove={handlePointerMoveWord}
                onPointerUp={cancelLongPress}
                onPointerCancel={cancelLongPress}
                onContextMenu={(e) => e.preventDefault()}
                style={style}
                className={`inline rounded px-0.5 py-0.5 transition-colors touch-pan-y ${
                  isSelected
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] font-semibold'
                    : matchingBracket
                      ? 'text-[var(--color-ink)] font-medium'
                      : 'text-[var(--color-ink)] hover:bg-[var(--color-line)]/50'
                }`}
              >
                {tok.text}
              </button>
            )
          })
        )}
      </div>

      {!disabled && anchorTokenIdx !== null && selectedRange && (
        <p className="text-[10px] text-[var(--color-ink-soft)] px-1">
          Tap another word to extend selection, or choose an action below.
        </p>
      )}

      {showSummaryPills && brackets.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {brackets.map((b) => (
            <button
              key={b.id}
              type="button"
              onClick={b.onClick}
              className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1 text-[10px] font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: b.colorHex ?? 'var(--color-accent)' }}
              />
              <span>{b.label}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
