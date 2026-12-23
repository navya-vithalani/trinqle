import React, { useEffect, useMemo, useState } from 'react'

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
  colorHex?: string
  onClick?: () => void
}

interface WordToken {
  index: number
  text: string
  isWhitespace: boolean
  start: number
  end: number
}

function tokenizeWithOffsets(text: string): WordToken[] {
  const tokens: WordToken[] = []
  const re = /(\s+|\S+)/g
  let m: RegExpExecArray | null
  let idx = 0
  while ((m = re.exec(text)) !== null) {
    const chunk = m[0]
    tokens.push({
      index: idx++,
      text: chunk,
      isWhitespace: /^\s+$/.test(chunk),
      start: m.index,
      end: m.index + chunk.length,
    })
  }
  return tokens
}

interface WordRangeSelectorProps {
  text: string
  selectedRange: RangeSelection | null
  brackets?: RangeBracket[]
  onSelectRange: (range: RangeSelection | null) => void
}

/**
 * Tap-word range selector with zero text cursor.
 * Tap word 1 to start, tap word 2 to select the entire inclusive span between them.
 */
export const WordRangeSelector: React.FC<WordRangeSelectorProps> = ({
  text,
  selectedRange,
  brackets = [],
  onSelectRange,
}) => {
  const [anchorTokenIdx, setAnchorTokenIdx] = useState<number | null>(null)
  useEffect(() => {
    setAnchorTokenIdx(null)
  }, [text])
  const tokens = useMemo(() => tokenizeWithOffsets(text), [text])

  const wordTokens = useMemo(() => tokens.filter((t) => !t.isWhitespace), [tokens])

  const handleTapWord = (tok: WordToken) => {
    if (anchorTokenIdx === null || !selectedRange) {
      setAnchorTokenIdx(tok.index)
      onSelectRange({
        start: tok.start,
        end: tok.end,
        quote: text.slice(tok.start, tok.end),
      })
      return
    }

    const aTok = tokens[anchorTokenIdx]
    if (!aTok) {
      setAnchorTokenIdx(tok.index)
      onSelectRange({
        start: tok.start,
        end: tok.end,
        quote: text.slice(tok.start, tok.end),
      })
      return
    }

    if (tok.index === anchorTokenIdx && selectedRange.start === tok.start && selectedRange.end === tok.end) {
      setAnchorTokenIdx(null)
      onSelectRange(null)
      return
    }

    const start = Math.min(aTok.start, tok.start)
    const end = Math.max(aTok.end, tok.end)
    onSelectRange({
      start,
      end,
      quote: text.slice(start, end),
    })
  }

  return (
    <div className="space-y-2.5">
      <div
        className="rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/60 p-3 text-xs leading-relaxed select-none"
        aria-label="Word range text selector"
      >
        {wordTokens.length === 0 ? (
          <span className="text-[var(--color-ink-soft)] italic">No text yet.</span>
        ) : (
          tokens.map((tok) => {
            if (tok.isWhitespace) {
              return <React.Fragment key={tok.index}>{tok.text}</React.Fragment>
            }

            const isSelected = Boolean(
              selectedRange && tok.start < selectedRange.end && tok.end > selectedRange.start
            )
            const matchingBracket = brackets.find(
              (b) => tok.start < b.end && tok.end > b.start
            )

            return (
              <button
                key={tok.index}
                type="button"
                onClick={() => handleTapWord(tok)}
                style={
                  !isSelected && matchingBracket?.colorHex
                    ? { borderBottomColor: matchingBracket.colorHex }
                    : undefined
                }
                className={`inline rounded px-0.5 py-0.5 transition-colors ${
                  isSelected
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] font-semibold'
                    : matchingBracket
                      ? 'bg-[var(--color-accent)]/12 border-b-2 text-[var(--color-ink)] font-medium'
                      : 'text-[var(--color-ink)] hover:bg-[var(--color-line)]/50'
                }`}
              >
                {tok.text}
              </button>
            )
          })
        )}
      </div>

      {brackets.length > 0 && (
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

      {selectedRange && (
        <div className="flex items-center justify-between gap-2 text-[10px] text-[var(--color-ink-soft)]">
          <span className="break-words whitespace-normal font-semibold">
            Selected: &ldquo;{selectedRange.quote}&rdquo;
          </span>
          <button
            type="button"
            onClick={() => {
              setAnchorTokenIdx(null)
              onSelectRange(null)
            }}
            className="font-bold text-[var(--color-accent)] shrink-0"
          >
            Clear selection
          </button>
        </div>
      )}
    </div>
  )
}
