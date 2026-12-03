import React, { useState } from 'react'
import { BookmarkCheck, BookmarkPlus, Star } from 'lucide-react'
import type {
  Part,
  AnswerValue,
  Item,
  ScaleConfig,
  NumberConfig,
  TimeRangeValue,
} from '../../data/types'
import { RATING_FACE_STICKERS } from '../../core/stickers'
import { formatTimeByPreference } from '../../core/settings'
import { calculateMinutes } from '../../core/logicalDay'
import { addAnswerToReflections } from '../../core/book'
import { ReplaceBookPickModal } from '../book/ReplaceBookPickModal'

interface ReadingPartValueProps {
  part: Part
  value: AnswerValue
  itemsById: Map<string, Item>
  timeFormat: '12h' | '24h'
  chapterId?: string
  date?: string
  questionLabel?: string
  canAddToReflections?: boolean
}

function toMinutes(t: string): number {
  const [h, m] = t.split(':').map(Number)
  return ((h || 0) * 60 + (m || 0)) % 1440
}

function formatDurationLabel(mins: number): string {
  const h = Math.floor(mins / 60)
  const m = mins % 60
  if (h === 0) return `${m}m`
  if (m === 0) return `${h}h`
  return `${h}h ${m}m`
}

export const ReadingPartValue: React.FC<ReadingPartValueProps> = ({
  part,
  value,
  itemsById,
  timeFormat,
  chapterId,
  date,
  questionLabel,
  canAddToReflections = false,
}) => {
  const [addedToRefl, setAddedToRefl] = useState(false)
  const [limitPromptOpen, setLimitPromptOpen] = useState(false)
  if (part.kind === 'yesno') {
    const isYes = value === true
    return (
      <div className="flex items-center justify-between gap-3 py-1">
        <span className="text-sm text-[var(--color-ink-soft)]">{part.label}</span>
        <span
          className={`text-sm font-semibold px-2.5 py-0.5 rounded-full ${
            isYes
              ? 'bg-[var(--color-accent)]/12 text-[var(--color-accent)]'
              : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border border-[var(--color-line)]'
          }`}
        >
          {isYes ? 'Yes' : 'No'}
        </span>
      </div>
    )
  }

  if (part.kind === 'number') {
    const cfg = part.config as Partial<NumberConfig> | undefined
    const unit = cfg?.unit?.trim()
    return (
      <div className="flex items-baseline justify-between gap-3 py-1">
        <span className="text-sm text-[var(--color-ink-soft)]">{part.label}</span>
        <span className="text-base font-bold text-[var(--color-ink)]">
          {String(value)}
          {unit ? (
            <span className="text-xs font-medium text-[var(--color-ink-soft)] ml-1">{unit}</span>
          ) : null}
        </span>
      </div>
    )
  }

  if (part.kind === 'scale') {
    const cfg = part.config as Partial<ScaleConfig> | undefined
    const display = cfg?.display ?? 'slider'
    const numVal = typeof value === 'number' ? value : Number(value)
    const clamped = Number.isFinite(numVal) ? Math.max(0, Math.min(10, numVal)) : 0
    const divisions = display === 'faces' ? 5 : Math.max(2, Math.min(10, cfg?.divisions ?? 10))

    if (display === 'faces') {
      const selectedIdx = Math.round((clamped / 10) * 4)
      const selectedFace = RATING_FACE_STICKERS[selectedIdx]
      return (
        <div className="py-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-[var(--color-ink-soft)]">{part.label}</span>
            <span className="text-xs font-semibold text-[var(--color-accent)]">
              {selectedFace?.label} ({clamped.toFixed(1)}/10)
            </span>
          </div>
          <div className="flex items-center gap-2">
            {RATING_FACE_STICKERS.map((face, idx) => {
              const isSelected = idx === selectedIdx
              return (
                <div
                  key={face.id}
                  className={`p-1 rounded-[var(--radius-s)] transition-all ${
                    isSelected
                      ? 'bg-[var(--color-surface)] ring-2 ring-[var(--color-accent)] opacity-100 scale-105'
                      : 'opacity-35 scale-95'
                  }`}
                >
                  <img src={face.url} alt={face.label} className="w-6 h-6 object-contain" />
                </div>
              )
            })}
          </div>
        </div>
      )
    }

    if (display === 'stars') {
      return (
        <div className="py-1 flex items-center justify-between gap-3">
          <span className="text-sm text-[var(--color-ink-soft)]">{part.label}</span>
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="flex items-center gap-0.5" aria-label={`${clamped} out of 10`}>
              {Array.from({ length: divisions }).map((_, idx) => {
                const storedScore = Number(((idx / (divisions - 1)) * 10).toFixed(2))
                const filled = clamped >= storedScore - 0.01
                return (
                  <Star
                    key={idx}
                    size={15}
                    className={
                      filled
                        ? 'fill-[var(--color-star)] text-[var(--color-star)]'
                        : 'text-[var(--color-line)]'
                    }
                  />
                )
              })}
            </div>
            <span className="text-xs font-semibold text-[var(--color-ink-soft)]">
              {clamped.toFixed(1)}
            </span>
          </div>
        </div>
      )
    }

    if (display === 'blocks') {
      return (
        <div className="py-1 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm text-[var(--color-ink-soft)]">{part.label}</span>
            <span className="text-xs font-bold text-[var(--color-accent)]">
              {clamped.toFixed(1)}/10
            </span>
          </div>
          <div className="flex items-center gap-1">
            {Array.from({ length: divisions }).map((_, idx) => {
              const storedScore = Number(((idx / (divisions - 1)) * 10).toFixed(2))
              const filled = clamped >= storedScore - 0.01
              return (
                <div
                  key={idx}
                  className={`flex-1 h-2.5 rounded-full ${
                    filled
                      ? 'bg-[var(--color-accent)]'
                      : 'bg-[var(--color-bg)] border border-[var(--color-line)]'
                  }`}
                />
              )
            })}
          </div>
        </div>
      )
    }

    // Default slider readout
    const pct = Math.max(0, Math.min(100, (clamped / 10) * 100))
    return (
      <div className="py-1 space-y-1.5">
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-[var(--color-ink-soft)]">{part.label}</span>
          <span className="text-sm font-bold text-[var(--color-accent)]">
            {clamped.toFixed(1)} / 10
          </span>
        </div>
        <div className="w-full h-2 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] overflow-hidden">
          <div
            className="h-full rounded-full bg-[var(--color-accent)]"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
    )
  }

  if (part.kind === 'timerange') {
    const tr = value as TimeRangeValue
    const startMin = toMinutes(tr.start)
    const endMin = toMinutes(tr.end)
    const durationMin = calculateMinutes(tr.start, tr.end, Boolean(tr.crossesMidnight))
    const wraps = Boolean(tr.crossesMidnight) || endMin < startMin

    const startPct = (startMin / 1440) * 100
    const endPct = (endMin / 1440) * 100

    return (
      <div className="py-1.5 space-y-1.5">
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-sm text-[var(--color-ink-soft)]">{part.label}</span>
          <span className="text-sm font-semibold text-[var(--color-ink)]">
            {formatTimeByPreference(tr.start, timeFormat)} –{' '}
            {formatTimeByPreference(tr.end, timeFormat)}
            <span className="text-xs font-medium text-[var(--color-ink-soft)] ml-1.5">
              ({formatDurationLabel(durationMin)})
            </span>
          </span>
        </div>
        {/* Calm compact 24h bar */}
        <div
          className="relative w-full h-2.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] overflow-hidden"
          aria-hidden="true"
        >
          {wraps ? (
            <>
              <div
                className="absolute top-0 bottom-0 bg-[var(--color-accent)]"
                style={{ left: `${startPct}%`, width: `${100 - startPct}%` }}
              />
              <div
                className="absolute top-0 bottom-0 bg-[var(--color-accent)]"
                style={{ left: '0%', width: `${endPct}%` }}
              />
            </>
          ) : (
            <div
              className="absolute top-0 bottom-0 rounded-full bg-[var(--color-accent)]"
              style={{
                left: `${startPct}%`,
                width: `${Math.max(2, endPct - startPct)}%`,
              }}
            />
          )}
        </div>
      </div>
    )
  }

  if (part.kind === 'library') {
    const ids = Array.isArray(value)
      ? value
      : typeof value === 'string' && value.trim()
        ? [value.trim()]
        : []
    return (
      <div className="py-1 space-y-1.5">
        <span className="text-sm text-[var(--color-ink-soft)] block">{part.label}</span>
        <div className="flex flex-wrap gap-1.5">
          {ids.map((id) => {
            const label = itemsById.get(id)?.name || id
            return (
              <span
                key={id}
                className="inline-flex items-center px-2.5 py-1 rounded-[var(--radius-pill)] bg-[var(--color-bg)] border border-[var(--color-line)] text-xs font-medium text-[var(--color-ink)]"
              >
                {label}
              </span>
            )
          })}
        </div>
      </div>
    )
  }

  // 'text' -> full text, zero truncation
  const textVal = String(value ?? '')
  return (
    <div className="py-1.5 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-[var(--color-ink-soft)] block">
          {part.label}
        </span>
        {canAddToReflections && chapterId && date && textVal.trim().length > 0 && (
          <button
            type="button"
            data-icon-id="form_add_to_reflections"
            aria-label={addedToRefl ? 'Added to reflections' : 'Add to reflections'}
            title={addedToRefl ? 'Added to reflections' : 'Add to reflections'}
            aria-pressed={addedToRefl}
            onClick={async () => {
              const res = await addAnswerToReflections({
                chapterId,
                date,
                partId: part.id,
                questionLabel: questionLabel || part.label,
                answerText: textVal,
              })
              if (res.limitReached) {
                setLimitPromptOpen(true)
                return
              }
              setAddedToRefl(true)
            }}
            className={`p-1.5 rounded-xl border transition-colors ${
              addedToRefl
                ? 'bg-[var(--color-accent)]/15 border-[var(--color-accent)] text-[var(--color-accent)]'
                : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
            }`}
          >
            {addedToRefl ? <BookmarkCheck size={13} /> : <BookmarkPlus size={13} />}
          </button>
        )}
      </div>
      <p className="text-[15px] leading-relaxed text-[var(--color-ink)] whitespace-pre-wrap break-words">
        {textVal}
      </p>
      {chapterId && date && (
        <ReplaceBookPickModal
          isOpen={limitPromptOpen}
          chapterId={chapterId}
          pickType="reflection"
          incomingLabel={`${questionLabel || part.label} (${date})`}
          onAddIncoming={async () => {
            const res = await addAnswerToReflections({
              chapterId,
              date,
              partId: part.id,
              questionLabel: questionLabel || part.label,
              answerText: textVal,
            })
            if (res.added) setAddedToRefl(true)
          }}
          onClose={() => setLimitPromptOpen(false)}
        />
      )}
    </div>
  )
}
