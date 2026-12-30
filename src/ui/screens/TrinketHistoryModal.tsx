import React, { useEffect, useMemo, useState } from 'react'
import { Bookmark, Calendar, Filter, RotateCcw, Search, X } from 'lucide-react'
import type { MediaAnswerValue, Qubit } from '../../data/types'
import { formatAnswerPreview } from '../../core/answerPreview'
import { getChoiceConfig } from '../../core/choice'
import {
  filterTrinketHistoryRecords,
  loadTrinketHistoryData,
  summarizeTrinketHistory,
  type LoadedTrinketHistory,
  type QubitFilterCriterion,
  type TimeOfDayPeriod,
  type TrinketHistoryFilter,
} from '../../core/trinketHistory'
import { formatDateForUser } from '../../core/settings'
import { AnswerMediaPreview } from '../components/AnswerMediaPreview'
import { InlineDropdown } from '../components/InlineDropdown'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'

function formatQubitAnswerPreview(
  q: Qubit,
  val: unknown,
  itemsById: LoadedTrinketHistory['itemsById'],
  timeFormat: '12h' | '24h'
): string {
  return formatAnswerPreview({
    qubit: q,
    value: val as never,
    itemsById,
    timeFormat,
    scaleDelimiter: '/',
  }).text
}

function countActiveFilters(f: TrinketHistoryFilter): number {
  let count = 0
  if (f.dateFrom || f.dateTo) count++
  if (f.tagOrItemId) count++
  for (const crit of Object.values(f.qubitFilters ?? {})) {
    if (crit.kind === 'yesno' && crit.value !== 'all') count++
    else if (crit.kind === 'scale' && crit.min !== undefined) count++
    else if (crit.kind === 'number' && (crit.min !== undefined || crit.max !== undefined)) count++
    else if (
      crit.kind === 'time' &&
      (crit.minDurationMin !== undefined ||
        crit.maxDurationMin !== undefined ||
        (crit.period && crit.period !== 'all'))
    ) {
      count++
    } else if ((crit.kind === 'text' || crit.kind === 'link') && crit.contains?.trim()) count++
    else if (crit.kind === 'library' && crit.itemId) count++
    else if (crit.kind === 'choice' && crit.optionId) count++
  }
  return count
}

interface TrinketHistoryPanelProps {
  trinketId: string | null
  embedded?: boolean
  onSelectDate?: (date: string) => void
  onLoadedTitle?: (title: string) => void
  filtersOpenExternal?: boolean
  onFiltersOpenChange?: (open: boolean) => void
  onActiveFilterCountChange?: (count: number) => void
}

/**
 * Reusable trinket-wise entry history panel with search, sort, AND qubit filters,
 * summary metrics, and inline photo/audio/video playback. Embedded in Archive > History
 * and wrapped by TrinketHistoryModal.
 */
export const TrinketHistoryPanel: React.FC<TrinketHistoryPanelProps> = ({
  trinketId,
  embedded = false,
  onSelectDate,
  onLoadedTitle,
  filtersOpenExternal,
  onFiltersOpenChange,
  onActiveFilterCountChange,
}) => {
  const [timeFormat] = useSetting('timeFormat')
  const [data, setData] = useState<LoadedTrinketHistory | null>(null)
  const [loading, setLoading] = useState(false)
  const [internalFiltersOpen, setInternalFiltersOpen] = useState(false)
  const [filter, setFilter] = useState<TrinketHistoryFilter>({})
  const [searchText, setSearchText] = useState('')
  const [sortOrder, setSortOrder] = useState<'newest' | 'oldest'>('newest')
  const [visibleLimit, setVisibleLimit] = useState(50)

  const filtersOpen = filtersOpenExternal ?? internalFiltersOpen
  const setFiltersOpen = (next: boolean | ((prev: boolean) => boolean)) => {
    const val = typeof next === 'function' ? next(filtersOpen) : next
    if (onFiltersOpenChange) onFiltersOpenChange(val)
    else setInternalFiltersOpen(val)
  }

  useEffect(() => {
    if (!trinketId) {
      setData(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setFilter({})
    setSearchText('')
    setSortOrder('newest')
    setVisibleLimit(50)
    void loadTrinketHistoryData(trinketId)
      .then((loaded) => {
        if (cancelled) return
        setData(loaded)
        if (loaded.trinket?.title) onLoadedTitle?.(loaded.trinket.title)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [trinketId, onLoadedTitle])

  const filteredRecords = useMemo(() => {
    if (!data) return []
    const base = filterTrinketHistoryRecords(data.records, filter, data.itemsById)
    const needle = searchText.trim().toLowerCase()
    const matched = !needle
      ? base
      : base.filter((rec) => {
          if (rec.displayLabel.toLowerCase().includes(needle)) return true
          if (rec.entry.date.includes(needle)) return true
          for (const q of data.qubits) {
            const val = rec.effectiveValues[q.id]
            const txt = formatQubitAnswerPreview(q, val, data.itemsById, timeFormat)
            if (txt.toLowerCase().includes(needle)) return true
          }
          for (const id of rec.canonicalItemIds) {
            const name = data.itemsById.get(id)?.name ?? ''
            if (name.toLowerCase().includes(needle)) return true
          }
          return false
        })
    return sortOrder === 'oldest' ? [...matched].reverse() : matched
  }, [data, filter, searchText, sortOrder, timeFormat])

  const summary = useMemo(() => {
    if (!data) return null
    return summarizeTrinketHistory(filteredRecords, data.qubits)
  }, [filteredRecords, data])

  const activeFilterCount = useMemo(() => countActiveFilters(filter), [filter])

  useEffect(() => {
    onActiveFilterCountChange?.(activeFilterCount)
  }, [activeFilterCount, onActiveFilterCountChange])

  if (!trinketId) {
    return (
      <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)]">
        Choose a trinket above to browse its entry history.
      </div>
    )
  }

  const updateQubitFilter = (qubitId: string, criterion: QubitFilterCriterion) => {
    setFilter((prev) => ({
      ...prev,
      qubitFilters: {
        ...(prev.qubitFilters ?? {}),
        [qubitId]: criterion,
      },
    }))
  }

  return (
    <div className={embedded ? 'space-y-3' : 'flex-1 min-h-0 flex flex-col overflow-hidden'}>
      {/* Summary Stats Bar */}
      {summary && (
        <div
          aria-label="Summary stats"
          className={`${
            embedded
              ? 'rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3'
              : 'shrink-0 px-4 py-2.5 bg-[var(--color-bg)]/60 border-b border-[var(--color-line)]'
          } flex flex-wrap items-center gap-2 text-[11px]`}
        >
          <span className="px-2 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] font-bold text-[var(--color-ink)]">
            {summary.totalEntries} {summary.totalEntries === 1 ? 'entry' : 'entries'}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] font-semibold text-[var(--color-ink-soft)]">
            {summary.distinctDays} {summary.distinctDays === 1 ? 'day' : 'days'}
          </span>
          {summary.qubitStats.map((qs) => (
            <span
              key={qs.qubitId}
              className="px-2 py-0.5 rounded-full bg-[var(--color-accent)]/10 text-[var(--color-accent)] font-semibold"
            >
              {qs.label}: {qs.summary}
            </span>
          ))}
        </div>
      )}

      {/* Search + Sort + Filters toggle (embedded mode shows full inline toolbar) */}
      {embedded && (
        <div className="space-y-2">
          <div className="relative">
            <Search
              size={14}
              className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-ink-soft)]"
            />
            <input
              type="search"
              aria-label="Search trinket history"
              value={searchText}
              onChange={(e) => setSearchText(e.target.value)}
              placeholder="Search labels, answers, tags..."
              className="w-full pl-8 pr-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs text-[var(--color-ink)] placeholder-[var(--color-ink-soft)] focus:outline-none focus:border-[var(--color-accent)]"
            />
          </div>
          <div className="flex items-center justify-between gap-2">
            <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5">
              {(
                [
                  { id: 'newest', label: 'Newest' },
                  { id: 'oldest', label: 'Oldest' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={sortOrder === opt.id}
                  onClick={() => setSortOrder(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-[10px] font-bold ${
                    sortOrder === opt.id
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                      : 'text-[var(--color-ink-soft)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold ${
                activeFilterCount > 0 || filtersOpen
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-accent)]'
                  : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]'
              }`}
            >
              <Filter size={13} />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>
          </div>
        </div>
      )}

      {/* Filters Panel */}
      {filtersOpen && data && (
        <div
          className={`${
            embedded
              ? 'rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3.5'
              : 'shrink-0 max-h-[45vh] overflow-y-auto px-4 py-3 border-b-2 border-[var(--color-line)] bg-[var(--color-bg)]'
          } space-y-3`}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-extrabold text-[var(--color-ink)]">Filter entries (AND)</span>
            {activeFilterCount > 0 && (
              <button
                type="button"
                onClick={() => setFilter({})}
                className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--color-accent)]"
              >
                <RotateCcw size={11} />
                <span>Reset</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor="th-date-from" className="text-[10px] font-bold text-[var(--color-ink-soft)]">
                From date
              </label>
              <input
                id="th-date-from"
                type="date"
                value={filter.dateFrom ?? ''}
                onChange={(e) => setFilter((p) => ({ ...p, dateFrom: e.target.value || undefined }))}
                className="w-full px-2 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs text-[var(--color-ink)]"
              />
            </div>
            <div>
              <label htmlFor="th-date-to" className="text-[10px] font-bold text-[var(--color-ink-soft)]">
                To date
              </label>
              <input
                id="th-date-to"
                type="date"
                value={filter.dateTo ?? ''}
                onChange={(e) => setFilter((p) => ({ ...p, dateTo: e.target.value || undefined }))}
                className="w-full px-2 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs text-[var(--color-ink)]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <span className="text-[10px] font-bold text-[var(--color-ink-soft)] block">
              Tag / Library item
            </span>
            <InlineDropdown
              id="th-tag-filter"
              ariaLabel="Tag / Library item"
              value={filter.tagOrItemId ?? ''}
              placeholder="Any tag / item"
              options={[
                { value: '', label: 'Any tag / item' },
                ...data.availableItems.map((it) => ({ value: it.id, label: it.name })),
              ]}
              onChange={(val) => setFilter((p) => ({ ...p, tagOrItemId: val || undefined }))}
              className="w-full px-2.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
            />
          </div>

          {/* Per-qubit value filters */}
          {data.qubits.map((q) => {
            const qLabel = q.title
            const cur = filter.qubitFilters?.[q.id]

            if (q.kind === 'choice') {
              const cfg = getChoiceConfig(q)
              const optId = cur?.kind === 'choice' ? cur.optionId ?? '' : ''
              return (
                <div key={q.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--color-ink)] truncate">{qLabel}</span>
                  <InlineDropdown
                    id={`qf-${q.id}`}
                    ariaLabel={qLabel}
                    value={optId}
                    options={[
                      { value: '', label: 'Any' },
                      ...(cfg?.options ?? []).map((opt) => ({ value: opt.id, label: opt.title })),
                    ]}
                    onChange={(val) =>
                      updateQubitFilter(q.id, { kind: 'choice', optionId: val || undefined })
                    }
                    className="px-2.5 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] max-w-[160px]"
                  />
                </div>
              )
            }

            if (q.kind === 'yesno') {
              const val = cur?.kind === 'yesno' ? cur.value : 'all'
              return (
                <div key={q.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--color-ink)] truncate">{qLabel}</span>
                  <div className="inline-flex rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 text-[10px] font-bold">
                    {(['all', 'yes', 'no'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        aria-pressed={val === opt}
                        onClick={() => updateQubitFilter(q.id, { kind: 'yesno', value: opt })}
                        className={`px-2 py-0.5 rounded-md capitalize ${
                          val === opt
                            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                            : 'text-[var(--color-ink-soft)]'
                        }`}
                      >
                        {opt}
                      </button>
                    ))}
                  </div>
                </div>
              )
            }

            if (q.kind === 'scale') {
              const minVal = cur?.kind === 'scale' ? cur.min : undefined
              return (
                <div key={q.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-[var(--color-ink)] truncate">{qLabel} min</span>
                  <InlineDropdown
                    id={`qf-${q.id}`}
                    ariaLabel={`${qLabel} min`}
                    value={minVal !== undefined ? String(minVal) : ''}
                    options={[
                      { value: '', label: 'Any' },
                      ...[2, 4, 6, 7, 8, 9].map((n) => ({ value: String(n), label: `${n}+` })),
                    ]}
                    onChange={(val) =>
                      updateQubitFilter(q.id, {
                        kind: 'scale',
                        min: val === '' ? undefined : Number(val),
                      })
                    }
                    className="px-2.5 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
                  />
                </div>
              )
            }

            if (q.kind === 'number') {
              const numCrit = cur?.kind === 'number' ? cur : { kind: 'number' as const }
              return (
                <div key={q.id} className="space-y-1">
                  <span className="text-[10px] font-bold text-[var(--color-ink-soft)]">{qLabel}</span>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      type="number"
                      placeholder="Min"
                      aria-label={`${qLabel} min`}
                      value={numCrit.min ?? ''}
                      onChange={(e) =>
                        updateQubitFilter(q.id, {
                          kind: 'number',
                          min: e.target.value === '' ? undefined : Number(e.target.value),
                          max: numCrit.max,
                        })
                      }
                      className="px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-xs"
                    />
                    <input
                      type="number"
                      placeholder="Max"
                      aria-label={`${qLabel} max`}
                      value={numCrit.max ?? ''}
                      onChange={(e) =>
                        updateQubitFilter(q.id, {
                          kind: 'number',
                          min: numCrit.min,
                          max: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                      className="px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-xs"
                    />
                  </div>
                </div>
              )
            }

            if (q.kind === 'time') {
              const tCrit = cur?.kind === 'time' ? cur : { kind: 'time' as const }
              return (
                <div key={q.id} className="space-y-1">
                  <span className="text-[10px] font-bold text-[var(--color-ink-soft)]">
                    {qLabel} (min dur / period)
                  </span>
                  <div className="grid grid-cols-3 gap-1.5">
                    <input
                      type="number"
                      placeholder="Min m"
                      aria-label={`${qLabel} min minutes`}
                      value={tCrit.minDurationMin ?? ''}
                      onChange={(e) =>
                        updateQubitFilter(q.id, {
                          kind: 'time',
                          minDurationMin: e.target.value === '' ? undefined : Number(e.target.value),
                          maxDurationMin: tCrit.maxDurationMin,
                          period: tCrit.period,
                        })
                      }
                      className="px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-xs"
                    />
                    <input
                      type="number"
                      placeholder="Max m"
                      aria-label={`${qLabel} max minutes`}
                      value={tCrit.maxDurationMin ?? ''}
                      onChange={(e) =>
                        updateQubitFilter(q.id, {
                          kind: 'time',
                          minDurationMin: tCrit.minDurationMin,
                          maxDurationMin: e.target.value === '' ? undefined : Number(e.target.value),
                          period: tCrit.period,
                        })
                      }
                      className="px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-xs"
                    />
                    <InlineDropdown
                      ariaLabel={`${qLabel} period`}
                      value={tCrit.period ?? 'all'}
                      options={[
                        { value: 'all', label: 'Any' },
                        { value: 'morning', label: 'Morning' },
                        { value: 'afternoon', label: 'Afternoon' },
                        { value: 'evening', label: 'Evening' },
                        { value: 'night', label: 'Night' },
                      ]}
                      onChange={(val) =>
                        updateQubitFilter(q.id, {
                          kind: 'time',
                          minDurationMin: tCrit.minDurationMin,
                          maxDurationMin: tCrit.maxDurationMin,
                          period: val as TimeOfDayPeriod,
                        })
                      }
                      className="px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
                    />
                  </div>
                </div>
              )
            }

            if (q.kind === 'text' || q.kind === 'link') {
              const txt =
                cur && (cur.kind === 'text' || cur.kind === 'link') ? cur.contains ?? '' : ''
              return (
                <div key={q.id} className="space-y-1">
                  <label
                    htmlFor={`qf-${q.id}`}
                    className="text-[10px] font-bold text-[var(--color-ink-soft)]"
                  >
                    {qLabel} contains
                  </label>
                  <input
                    id={`qf-${q.id}`}
                    type="search"
                    placeholder={q.kind === 'link' ? 'Filter URL or title...' : 'Contains text...'}
                    value={txt}
                    onChange={(e) =>
                      updateQubitFilter(q.id, {
                        kind: q.kind as 'text' | 'link',
                        contains: e.target.value,
                      })
                    }
                    className="w-full px-2.5 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-xs"
                  />
                </div>
              )
            }

            return null
          })}
        </div>
      )}

      {/* Entries Feed */}
      <div className={embedded ? 'space-y-2.5' : 'flex-1 min-h-0 overflow-y-auto p-4 space-y-2.5'}>
        {loading ? (
          <p className="text-xs text-[var(--color-ink-soft)] text-center py-8">Loading entries…</p>
        ) : filteredRecords.length === 0 ? (
          <div className="py-10 text-center space-y-1.5">
            <p className="text-sm font-bold text-[var(--color-ink)]">No matching entries</p>
            <p className="text-xs text-[var(--color-ink-soft)]">
              {activeFilterCount > 0 || searchText.trim()
                ? 'Try relaxing one or more active filters above.'
                : 'Log an entry in this trinket to build its history.'}
            </p>
          </div>
        ) : (
          filteredRecords.slice(0, visibleLimit).map((rec) => (
            <div
              key={rec.entry.id}
              onClick={() => onSelectDate?.(rec.entry.date)}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault()
                  onSelectDate?.(rec.entry.date)
                }
              }}
              className="w-full text-left p-3.5 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] transition-colors space-y-2 cursor-pointer"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-xs font-extrabold text-[var(--color-ink)] break-words">
                    {rec.displayLabel}
                  </h3>
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-[var(--color-ink-soft)]">
                    <Calendar size={10} />
                    {formatDateForUser(rec.entry.date)}
                  </span>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  {rec.entry.starred && (
                    <Bookmark
                      size={12}
                      className="text-[var(--color-accent)] fill-[var(--color-accent)]"
                    />
                  )}
                </div>
              </div>

              {data && (
                <div className="space-y-1">
                  {data.qubits.map((q) => {
                    const val = rec.effectiveValues[q.id]
                    if (
                      (q.kind === 'media' || q.kind === 'voice') &&
                      val &&
                      typeof val === 'object' &&
                      'mediaIds' in val
                    ) {
                      const mv = val as MediaAnswerValue
                      if (mv.mediaIds.length === 0) return null
                      return (
                        <div key={q.id} className="text-[11px] space-y-0.5">
                          <span className="font-semibold text-[var(--color-ink-soft)] block">
                            {q.title}:
                          </span>
                          <AnswerMediaPreview mediaIds={mv.mediaIds} compact />
                        </div>
                      )
                    }
                    const text = formatQubitAnswerPreview(q, val, data.itemsById, timeFormat)
                    if (!text) return null
                    return (
                      <div key={q.id} className="text-[11px] flex gap-1.5 flex-wrap">
                        <span className="font-semibold text-[var(--color-ink-soft)]">{q.title}:</span>
                        <span className="text-[var(--color-ink)] break-words">{text}</span>
                      </div>
                    )
                  })}
                </div>
              )}

              {data && rec.canonicalItemIds.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {rec.canonicalItemIds.map((id) => (
                    <span
                      key={id}
                      className="px-2 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[10px] font-semibold text-[var(--color-ink-soft)]"
                    >
                      {data.itemsById.get(id)?.name || id}
                    </span>
                  ))}
                </div>
              )}
            </div>
          ))
        )}
        {!loading && filteredRecords.length > visibleLimit && (
          <button
            type="button"
            onClick={() => setVisibleLimit((n) => n + 50)}
            className="w-full py-2.5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-accent)] hover:border-[var(--color-accent)] transition-colors"
          >
            Show more ({filteredRecords.length - visibleLimit} remaining)
          </button>
        )}
      </div>
    </div>
  )
}

interface TrinketHistoryModalProps {
  isOpen: boolean
  trinketId: string | null
  onClose: () => void
  onSelectDate?: (date: string) => void
}

export const TrinketHistoryModal: React.FC<TrinketHistoryModalProps> = ({
  isOpen,
  trinketId,
  onClose,
  onSelectDate,
}) => {
  const [title, setTitle] = useState('History')
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [activeFilterCount, setActiveFilterCount] = useState(0)

  useBackLayer(isOpen, onClose, { scrollLock: true })

  if (!isOpen || !trinketId) return null

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`History for ${title}`}
        className="w-full max-w-[440px] max-h-[92dvh] bg-[var(--color-surface)] border-t-2 sm:border-2 border-[var(--color-line)] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
      >
        <header className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b-2 border-[var(--color-line)] bg-[var(--color-bg)]">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-accent)]">
              Trinket History
            </p>
            <h2 className="text-base font-extrabold text-[var(--color-ink)] truncate">{title}</h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => setFiltersOpen((v) => !v)}
              aria-expanded={filtersOpen}
              className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-xs font-bold ${
                activeFilterCount > 0 || filtersOpen
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-accent)]'
                  : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]'
              }`}
            >
              <Filter size={13} />
              <span>Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}</span>
            </button>

            <button
              type="button"
              data-icon-id="modal_close"
              onClick={onClose}
              aria-label="Close trinket history"
              className="p-1.5 rounded-full hover:bg-[var(--color-surface)] text-[var(--color-ink-soft)]"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        <TrinketHistoryPanel
          trinketId={trinketId}
          filtersOpenExternal={filtersOpen}
          onFiltersOpenChange={setFiltersOpen}
          onActiveFilterCountChange={setActiveFilterCount}
          onLoadedTitle={setTitle}
          onSelectDate={(d) => {
            onClose()
            onSelectDate?.(d)
          }}
        />
      </div>
    </div>
  )
}
