import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, Edit2, Plus, Star } from 'lucide-react'
import {
  AnswerRepository,
  EntryRepository,
  LibraryRepository,
  StudioRepository,
} from '../../data/repositories'
import type { Answer, AnswerValue, Entry, Item, Qubit, Trinket } from '../../data/types'
import { deriveTimeValue, toLogicalDayOffsetMinutes, type TimeValue } from '../../core/timeValue'
import { getEntryDisplayLabel, resolveEffectiveAnswersForEntry } from '../../core/inheritance'
import { formatTimeByPreference } from '../../core/settings'
import { useSetting } from '../hooks/useSetting'
import { getIconAriaLabel } from '../../core/iconRegistry'
import type { OpenEntryRequest } from './EntryScreen'

interface EntriesScreenProps {
  date: string
  trinketId: string
  dayBoundaryMinutes: number
  readOnly?: boolean
  onBack: () => void
  onOpenEntry: (req: OpenEntryRequest) => void
}

function formatSummaryValue(
  qubit: Qubit,
  value: AnswerValue,
  itemsById: Map<string, Item>,
  timeFormat: '12h' | '24h'
): string {
  if (value === undefined || value === null) return '—'
  if (qubit.kind === 'yesno') return value ? 'Yes' : 'No'
  if (qubit.kind === 'scale') return `${String(value)} / 10`
  if (qubit.kind === 'number') return String(value)
  if (qubit.kind === 'library') {
    const ids = Array.isArray(value) ? value : [String(value)]
    return ids.map((id) => itemsById.get(String(id))?.name || String(id)).join(', ')
  }
  if (qubit.kind === 'time') {
    const d = deriveTimeValue(value as TimeValue)
    if (d.shape === 'point' && d.at) return formatTimeByPreference(d.at, timeFormat)
    const parts: string[] = []
    if (d.start) parts.push(formatTimeByPreference(d.start, timeFormat))
    if (d.end) parts.push(formatTimeByPreference(d.end, timeFormat))
    if (d.durationMin !== undefined) parts.push(`${d.durationMin}m`)
    return parts.join(' - ') || '—'
  }
  if (qubit.kind === 'link' && typeof value === 'object') {
    const link = value as { url: string; title?: string }
    return link.title || link.url
  }
  return String(value)
}

export const EntriesScreen: React.FC<EntriesScreenProps> = ({
  date,
  trinketId,
  dayBoundaryMinutes,
  readOnly = false,
  onBack,
  onOpenEntry,
}) => {
  const [timeFormat] = useSetting('timeFormat')
  const [trinket, setTrinket] = useState<Trinket | null>(null)
  const [allTrinkets, setAllTrinkets] = useState<Trinket[]>([])
  const [qubits, setQubits] = useState<Qubit[]>([])
  const [allQubits, setAllQubits] = useState<Qubit[]>([])
  const [entries, setEntries] = useState<Entry[]>([])
  const [allDateEntries, setAllDateEntries] = useState<Entry[]>([])
  const [answersByEntryId, setAnswersByEntryId] = useState<Map<string, Answer[]>>(new Map())
  const [itemsById, setItemsById] = useState<Map<string, Item>>(new Map())
  const [activeIdx, setActiveIdx] = useState(0)
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null)

  const loadData = useCallback(async () => {
    const studioRepo = new StudioRepository()
    const entryRepo = new EntryRepository()
    const answerRepo = new AnswerRepository()
    const libRepo = new LibraryRepository()

    const [tr, everyTrinket, trQubits, everyQubit, targetEntries, dayEntries, dayAnswers, items] =
      await Promise.all([
        studioRepo.getTrinketById(trinketId),
        studioRepo.getTrinkets(undefined, { includeRetired: true }),
        studioRepo.getQubits(trinketId),
        studioRepo.getQubits(undefined, { includeRetired: true }),
        entryRepo.getEntriesForTrinketAndDate(date, trinketId),
        entryRepo.getEntriesForDate(date),
        answerRepo.getAnswersForDate(date),
        libRepo.getAllItems(),
      ])

    setTrinket(tr ?? null)
    setAllTrinkets(everyTrinket)
    setQubits(trQubits)
    setAllQubits(everyQubit)
    setEntries(targetEntries)
    setAllDateEntries(dayEntries)

    const aMap = new Map<string, Answer[]>()
    for (const ans of dayAnswers) {
      aMap.set(ans.entryId, [...(aMap.get(ans.entryId) ?? []), ans])
    }
    setAnswersByEntryId(aMap)
    setItemsById(new Map(items.map((i) => [i.id, i])))
  }, [date, trinketId])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const entriesById = useMemo(
    () => new Map(allDateEntries.map((e) => [e.id, e])),
    [allDateEntries]
  )
  const trinketsById = useMemo(
    () => new Map(allTrinkets.map((t) => [t.id, t])),
    [allTrinkets]
  )
  const qubitsById = useMemo(
    () => new Map(allQubits.map((q) => [q.id, q])),
    [allQubits]
  )

  const orderedCards = useMemo(() => {
    const timeQubits = qubits.filter((q) => q.kind === 'time')
    return entries
      .map((entry) => {
        const effective = resolveEffectiveAnswersForEntry({
          entry,
          qubits,
          entriesById,
          answersByEntryId,
          qubitsById,
          trinketsById,
          itemsById,
        })
        let startOffset: number | null = null
        for (const tq of timeQubits) {
          const eff = effective.get(tq.id)
          if (!eff) continue
          const derived = deriveTimeValue(eff.value as TimeValue)
          const clock = derived.start || derived.pointClock
          if (clock) {
            startOffset = toLogicalDayOffsetMinutes(clock, dayBoundaryMinutes)
            break
          }
        }
        const childCount = allDateEntries.filter((e) => e.parentEntryId === entry.id).length
        return { entry, effective, startOffset, childCount }
      })
      .sort((a, b) => {
        if (a.startOffset !== null && b.startOffset !== null && a.startOffset !== b.startOffset) {
          return a.startOffset - b.startOffset
        }
        if (a.startOffset !== null && b.startOffset === null) return -1
        if (a.startOffset === null && b.startOffset !== null) return 1
        return a.entry.createdAt - b.entry.createdAt
      })
  }, [
    entries,
    qubits,
    entriesById,
    answersByEntryId,
    qubitsById,
    trinketsById,
    itemsById,
    dayBoundaryMinutes,
    allDateEntries,
  ])

  useEffect(() => {
    if (orderedCards.length > 0 && activeIdx >= orderedCards.length) {
      setActiveIdx(orderedCards.length - 1)
    }
  }, [orderedCards.length, activeIdx])

  const canAdd = !readOnly && (Boolean(trinket?.repeats) || entries.length === 0)
  const current = orderedCards[activeIdx]

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            data-icon-id="back_arrow"
            onClick={onBack}
            aria-label={getIconAriaLabel('back_arrow')}
            className="p-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] shrink-0"
          >
            <ArrowLeft size={16} />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-[var(--color-ink)] truncate">
              {trinket?.title || 'Entries'}
            </h1>
            <p className="text-xs text-[var(--color-ink-soft)]">
              {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
            </p>
          </div>
        </div>

        <button
          type="button"
          disabled={!canAdd}
          onClick={() => onOpenEntry({ date, trinketId })}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold disabled:opacity-40"
        >
          <Plus size={14} />
          <span>Add new entry</span>
        </button>
      </div>

      {orderedCards.length === 0 ? (
        <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 text-center space-y-3">
          <p className="text-xs text-[var(--color-ink-soft)]">
            No entries recorded yet for {trinket?.title || 'this trinket'} on this day.
          </p>
          {!readOnly && (
            <button
              type="button"
              onClick={() => onOpenEntry({ date, trinketId })}
              className="px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
            >
              Add first entry
            </button>
          )}
        </div>
      ) : (
        <div
          className="space-y-3"
          onPointerDown={(e) => {
            pointerStartRef.current = { x: e.clientX, y: e.clientY }
          }}
          onPointerUp={(e) => {
            const start = pointerStartRef.current
            pointerStartRef.current = null
            if (!start || orderedCards.length <= 1) return
            const dx = e.clientX - start.x
            const dy = e.clientY - start.y
            if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
              if (dx < 0 && activeIdx < orderedCards.length - 1) setActiveIdx((i) => i + 1)
              if (dx > 0 && activeIdx > 0) setActiveIdx((i) => i - 1)
            }
          }}
        >
          {/* Card navigation strip */}
          {orderedCards.length > 1 && (
            <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2">
              <button
                type="button"
                data-icon-id="jar_prev"
                disabled={activeIdx === 0}
                onClick={() => setActiveIdx((i) => Math.max(0, i - 1))}
                aria-label="Previous entry"
                className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink)] disabled:opacity-35"
              >
                <ChevronLeft size={14} />
              </button>
              <div className="flex items-center gap-1.5">
                {orderedCards.map((card, idx) => (
                  <button
                    key={card.entry.id}
                    type="button"
                    onClick={() => setActiveIdx(idx)}
                    aria-label={`Entry ${idx + 1}`}
                    className={`w-2.5 h-2.5 rounded-full transition-colors ${
                      idx === activeIdx
                        ? 'bg-[var(--color-accent)]'
                        : 'bg-[var(--color-line)]'
                    }`}
                  />
                ))}
                <span className="ml-2 text-xs font-semibold text-[var(--color-ink-soft)]">
                  {activeIdx + 1} / {orderedCards.length}
                </span>
              </div>
              <button
                type="button"
                data-icon-id="jar_next"
                disabled={activeIdx >= orderedCards.length - 1}
                onClick={() => setActiveIdx((i) => Math.min(orderedCards.length - 1, i + 1))}
                aria-label="Next entry"
                className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink)] disabled:opacity-35"
              >
                <ChevronRight size={14} />
              </button>
            </div>
          )}

          {current && (
            <article className="rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 space-y-4 shadow-sm">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <h2 className="text-base font-bold text-[var(--color-ink)]">
                      {getEntryDisplayLabel(current.entry, trinket ?? undefined, itemsById)}
                    </h2>
                    {current.entry.starred && (
                      <Star size={14} className="fill-[var(--color-star)] text-[var(--color-star)]" />
                    )}
                  </div>
                  {current.entry.rating !== undefined && (
                    <p className="text-xs text-[var(--color-ink-soft)]">
                      Rating: {current.entry.rating} / 10
                    </p>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() =>
                    onOpenEntry({
                      date,
                      trinketId,
                      entryId: current.entry.id,
                    })
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
                >
                  <Edit2 size={13} />
                  <span>{readOnly ? 'View' : 'Edit'}</span>
                </button>
              </div>

              <div className="space-y-2">
                {qubits.map((q) => {
                  const eff = current.effective.get(q.id)
                  if (!eff || eff.value === undefined) return null
                  return (
                    <div
                      key={q.id}
                      className="flex items-baseline justify-between gap-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs"
                    >
                      <span className="font-semibold text-[var(--color-ink-soft)]">
                        {q.title}
                        {eff.inheritedFrom ? ` (from ${eff.inheritedFrom.label})` : ''}
                      </span>
                      <span className="font-bold text-[var(--color-ink)] text-right break-words">
                        {formatSummaryValue(q, eff.value, itemsById, timeFormat)}
                      </span>
                    </div>
                  )
                })}
                {current.effective.size === 0 && (
                  <p className="text-xs text-[var(--color-ink-soft)]">No qubit answers recorded.</p>
                )}
              </div>

              {current.childCount > 0 && (
                <p className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
                  {current.childCount} nested {current.childCount === 1 ? 'entry' : 'entries'} inside
                </p>
              )}
            </article>
          )}
        </div>
      )}
    </div>
  )
}
