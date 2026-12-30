import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Bookmark, ChevronLeft, ChevronRight, Edit2, GitBranch, Plus, X } from 'lucide-react'
import {
  AnswerRepository,
  EntryRepository,
  LibraryRepository,
  SpanRepository,
  StudioRepository,
} from '../../data/repositories'
import type {
  Answer,
  Entry,
  Item,
  Library,
  MediaAnswerValue,
  Qubit,
  Span,
  Trinket,
} from '../../data/types'
import { AnswerMediaPreview } from '../components/AnswerMediaPreview'
import { TaggedText } from '../tagging/TaggedText'
import { buildRenderUnderlines } from '../tagging/tagHighlightHelper'
import { formatAnswerPreview, formatEpochClockTime } from '../../core/answerPreview'
import {
  deriveTimeValue,
  getDateTimeLogicalOffsetMinutes,
  type TimeValue,
} from '../../core/timeValue'
import { isAnswerMissingForQubit } from '../../core/entryValidation'
import { getEntryDisplayLabel } from '../../core/entryDisplay'
import { isQubitVisible, type ShowWhenContext } from '../../core/showWhen'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import { useVisualViewportInset } from '../hooks/useVisualViewportInset'
import type { OpenEntryRequest } from './EntryModal'

interface EntriesModalProps {
  isOpen: boolean
  date: string
  trinketId: string
  dayBoundaryMinutes: number
  readOnly?: boolean
  showWhenCtx: ShowWhenContext
  onClose: () => void
  onOpenEntry: (req: OpenEntryRequest) => void
}

function isInteractiveEntriesSwipeTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return Boolean(target.closest('button, input, textarea, select, a, audio, video, [data-no-card-swipe]'))
}

export const EntriesModal: React.FC<EntriesModalProps> = ({
  isOpen,
  date,
  trinketId,
  dayBoundaryMinutes,
  readOnly = false,
  showWhenCtx,
  onClose,
  onOpenEntry,
}) => {
  const [timeFormat] = useSetting('timeFormat')
  const { maxModalHeight } = useVisualViewportInset(isOpen)
  const [trinket, setTrinket] = useState<Trinket | null>(null)
  const [qubits, setQubits] = useState<Qubit[]>([])
  const [entries, setEntries] = useState<Entry[]>([])
  const [allDateEntries, setAllDateEntries] = useState<Entry[]>([])
  const [answersByEntryId, setAnswersByEntryId] = useState<Map<string, Answer[]>>(new Map())
  const [itemsById, setItemsById] = useState<Map<string, Item>>(new Map())
  const [librariesById, setLibrariesById] = useState<Map<string, Library>>(new Map())
  const [spansBySourceKey, setSpansBySourceKey] = useState<Map<string, Span[]>>(new Map())
  const [activeIdx, setActiveIdx] = useState(0)
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null)

  useBackLayer(isOpen, onClose, { scrollLock: true })

  const loadData = useCallback(async () => {
    if (!isOpen) return
    const studioRepo = new StudioRepository()
    const entryRepo = new EntryRepository()
    const answerRepo = new AnswerRepository()
    const libRepo = new LibraryRepository()
    const spanRepo = new SpanRepository()

    const [tr, trQubits, targetEntries, dayEntries, dayAnswers, items, libs, daySpans] =
      await Promise.all([
        studioRepo.getTrinketById(trinketId),
        studioRepo.getQubits(trinketId),
        entryRepo.getEntriesForTrinketAndDate(date, trinketId),
        entryRepo.getEntriesForDate(date),
        answerRepo.getAnswersForDate(date),
        libRepo.getAllItems(),
        libRepo.getAllLibraries(),
        spanRepo.getSpansForDate(date),
      ])

    setTrinket(tr ?? null)
    setQubits(trQubits)
    setEntries(targetEntries)
    setAllDateEntries(dayEntries)

    const aMap = new Map<string, Answer[]>()
    for (const ans of dayAnswers) {
      aMap.set(ans.entryId, [...(aMap.get(ans.entryId) ?? []), ans])
    }
    setAnswersByEntryId(aMap)
    setItemsById(new Map(items.map((i) => [i.id, i])))
    setLibrariesById(new Map(libs.map((l) => [l.id, l])))
    const spMap = new Map<string, Span[]>()
    for (const sp of daySpans) {
      const key = `${sp.sourceType}:${sp.sourceId}`
      spMap.set(key, [...(spMap.get(key) ?? []), sp])
    }
    setSpansBySourceKey(spMap)
  }, [isOpen, date, trinketId])

  useEffect(() => {
    setActiveIdx(0)
  }, [isOpen, date, trinketId])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const orderedCards = useMemo(() => {
    const timeQubits = qubits.filter((q) => q.kind === 'time')
    return entries
      .map((entry) => {
        const entAnswers = answersByEntryId.get(entry.id) ?? []
        const answerByQubit = new Map(entAnswers.map((a) => [a.qubitId, a]))
        let startOffset: number | null = null
        for (const tq of timeQubits) {
          const ans = answerByQubit.get(tq.id)
          if (!ans) continue
          const derived = deriveTimeValue(ans.value as TimeValue)
          if (derived.start) {
            startOffset = getDateTimeLogicalOffsetMinutes(derived.start, entry.date, dayBoundaryMinutes)
            break
          }
        }
        const childCount = allDateEntries.filter((e) => e.parentEntryId === entry.id).length
        return { entry, entAnswers, answerByQubit, startOffset, childCount }
      })
      .sort((a, b) => {
        if (a.startOffset !== null && b.startOffset !== null && a.startOffset !== b.startOffset) {
          return a.startOffset - b.startOffset
        }
        if (a.startOffset !== null && b.startOffset === null) return -1
        if (a.startOffset === null && b.startOffset !== null) return 1
        return a.entry.createdAt - b.entry.createdAt
      })
  }, [entries, qubits, answersByEntryId, allDateEntries, dayBoundaryMinutes])

  const safeIdx = orderedCards.length === 0 ? 0 : Math.min(activeIdx, orderedCards.length - 1)
  const activeCard = orderedCards[safeIdx]

  if (!isOpen) return null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-[var(--color-ink)]/55 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${trinket?.title ?? 'Entries'} swipe viewer`}
        className="w-full max-w-md max-h-[92dvh] bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] flex flex-col overflow-hidden shadow-2xl"
        style={{ maxHeight: maxModalHeight }}
      >
        {/* Fixed Header */}
        <header className="shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 border-b-2 border-[var(--color-line)] bg-[var(--color-bg)]">
          <div className="min-w-0">
            <h2 className="text-sm font-bold text-[var(--color-ink)] break-words whitespace-normal">
              {trinket?.title ?? 'Entries'}
            </h2>
            <p className="text-[11px] text-[var(--color-ink-soft)]">
              {orderedCards.length === 0
                ? 'No entries today'
                : `${safeIdx + 1} of ${orderedCards.length} today`}
            </p>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {orderedCards.length > 1 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  data-icon-id="jar_prev"
                  disabled={safeIdx === 0}
                  aria-label="Previous entry"
                  onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                  className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] disabled:opacity-35"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  data-icon-id="jar_next"
                  disabled={safeIdx >= orderedCards.length - 1}
                  aria-label="Next entry"
                  onClick={() => setActiveIdx((i) => Math.min(orderedCards.length - 1, i + 1))}
                  className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] disabled:opacity-35"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}

            <button
              type="button"
              data-icon-id="modal_close"
              aria-label={getIconAriaLabel('modal_close')}
              onClick={onClose}
              className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]"
            >
              <X size={15} />
            </button>
          </div>
        </header>

        {/* Scrollable Swipeable Card Body */}
        <div
          className="flex-1 min-h-0 overflow-y-auto px-4 py-3 touch-pan-y"
          onPointerDown={(e) => {
            if (isInteractiveEntriesSwipeTarget(e.target)) {
              pointerStartRef.current = null
              return
            }
            pointerStartRef.current = { x: e.clientX, y: e.clientY }
          }}
          onPointerUp={(e) => {
            const start = pointerStartRef.current
            pointerStartRef.current = null
            if (!start || orderedCards.length <= 1) return
            const dx = e.clientX - start.x
            const dy = e.clientY - start.y
            if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.2) {
              if (dx < 0 && safeIdx < orderedCards.length - 1) setActiveIdx(safeIdx + 1)
              else if (dx > 0 && safeIdx > 0) setActiveIdx(safeIdx - 1)
            }
          }}
          onPointerCancel={() => {
            pointerStartRef.current = null
          }}
        >
          {activeCard ? (
            <div className="rounded-2xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] p-4 space-y-3">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-base font-bold text-[var(--color-ink)] break-words whitespace-normal">
                    {activeCard.entry.label && 'text' in activeCard.entry.label ? (
                      <TaggedText
                        text={activeCard.entry.label.text}
                        spans={buildRenderUnderlines(
                          spansBySourceKey.get(`entryLabel:${activeCard.entry.id}`) ?? [],
                          librariesById,
                          itemsById
                        )}
                      />
                    ) : (
                      getEntryDisplayLabel(activeCard.entry, trinket ?? undefined, itemsById)
                    )}
                  </h3>
                  <p className="text-[11px] font-medium text-[var(--color-ink-soft)]">
                    Logged {formatEpochClockTime(activeCard.entry.createdAt, timeFormat)}
                    {Math.abs(activeCard.entry.updatedAt - activeCard.entry.createdAt) >= 60_000
                      ? ` · Edited ${formatEpochClockTime(activeCard.entry.updatedAt, timeFormat)}`
                      : ''}
                  </p>
                  {activeCard.entry.parentEntryId && (
                    <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--color-accent)]">
                      <GitBranch size={10} />
                      <span>Sub-entry</span>
                    </span>
                  )}
                </div>

                {activeCard.entry.starred && (
                  <Bookmark
                    size={16}
                    className="text-[var(--color-accent)] fill-[var(--color-accent)] shrink-0"
                  />
                )}
              </div>

              {(() => {
                const answeredVisibleQubits = qubits.filter((q) => {
                  const visible = isQubitVisible(q, {
                    ...showWhenCtx,
                    answers: activeCard.entAnswers,
                  })
                  if (!visible) return false
                  const ownAns = activeCard.answerByQubit.get(q.id)
                  return Boolean(ownAns && !isAnswerMissingForQubit(q, ownAns.value))
                })
                if (answeredVisibleQubits.length === 0) return null
                return (
                  <div className="space-y-1.5">
                    {answeredVisibleQubits.map((q) => {
                      const ownAns = activeCard.answerByQubit.get(q.id)!
                      if (
                        (q.kind === 'media' || q.kind === 'voice') &&
                        ownAns.value &&
                        typeof ownAns.value === 'object' &&
                        'mediaIds' in ownAns.value
                      ) {
                        const mv = ownAns.value as MediaAnswerValue
                        return (
                          <div
                            key={q.id}
                            className="rounded-xl border border-[var(--color-line)]/70 bg-[var(--color-surface)] px-3 py-2 text-xs space-y-1"
                          >
                            <span className="text-[var(--color-ink-soft)] block">{q.title}</span>
                            <AnswerMediaPreview mediaIds={mv.mediaIds} compact />
                          </div>
                        )
                      }
                      const valueText = formatAnswerPreview({
                        qubit: q,
                        value: ownAns.value,
                        itemsById,
                        timeFormat,
                        emptyText: '—',
                      }).text
                      return (
                        <div
                          key={q.id}
                          className="flex items-baseline justify-between gap-3 rounded-xl border border-[var(--color-line)]/70 bg-[var(--color-surface)] px-3 py-1.5 text-xs"
                        >
                          <span className="text-[var(--color-ink-soft)] shrink-0">{q.title}</span>
                          <span className="font-semibold text-[var(--color-ink)] text-right break-words whitespace-normal">
                            {q.kind === 'text' && typeof ownAns.value === 'string' ? (
                              <TaggedText
                                text={ownAns.value}
                                spans={buildRenderUnderlines(
                                  spansBySourceKey.get(`answer:${ownAns.id}`) ?? [],
                                  librariesById,
                                  itemsById
                                )}
                              />
                            ) : (
                              valueText
                            )}
                          </span>
                        </div>
                      )
                    })}
                  </div>
                )
              })()}

              {activeCard.childCount > 0 && (
                <p className="text-[11px] font-semibold text-[var(--color-ink-soft)] flex items-center gap-1">
                  <GitBranch size={12} className="text-[var(--color-accent)]" />
                  <span>
                    {activeCard.childCount} nested sub-entr
                    {activeCard.childCount === 1 ? 'y' : 'ies'} inside
                  </span>
                </p>
              )}

              {orderedCards.length > 1 && (
                <div className="flex items-center justify-center gap-1.5 pt-1">
                  {orderedCards.map((c, idx) => (
                    <button
                      key={c.entry.id}
                      type="button"
                      aria-label={`Jump to entry ${idx + 1}`}
                      onClick={() => setActiveIdx(idx)}
                      className={`h-2 rounded-full transition-all ${
                        idx === safeIdx
                          ? 'w-5 bg-[var(--color-accent)]'
                          : 'w-2 bg-[var(--color-line)]'
                      }`}
                    />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div className="rounded-2xl border border-dashed border-[var(--color-line)] p-6 text-center text-xs text-[var(--color-ink-soft)]">
              No entries logged for {trinket?.title ?? 'this trinket'} today.
            </div>
          )}
        </div>

        {/* Fixed Footer */}
        <footer className="shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 border-t-2 border-[var(--color-line)] bg-[var(--color-bg)]">
          {!readOnly && trinket?.repeats ? (
            <button
              type="button"
              onClick={() => onOpenEntry({ date, trinketId })}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)]"
            >
              <Plus size={14} />
              <span>Add new</span>
            </button>
          ) : (
            <span className="text-[11px] text-[var(--color-ink-soft)]">
              {readOnly ? 'Read-only view' : 'Single daily entry'}
            </span>
          )}

          {activeCard && (
            <button
              type="button"
              onClick={() =>
                onOpenEntry({
                  date,
                  trinketId,
                  entryId: activeCard.entry.id,
                  parentEntryId: activeCard.entry.parentEntryId,
                })
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold shadow-xs"
            >
              <Edit2 size={13} />
              <span>{readOnly ? 'Open' : 'Edit'}</span>
            </button>
          )}
        </footer>
      </div>
    </div>
  )
}
