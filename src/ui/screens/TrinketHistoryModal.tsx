import React, { useEffect, useMemo, useState } from 'react'
import { Bookmark, Calendar, Filter, RotateCcw, Star, X } from 'lucide-react'
import type { Qubit, YesNoQubitConfig } from '../../data/types'
import { formatChoiceOptionLabel } from '../../core/choiceGroup'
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
import { formatTimeValueDisplay, type TimeValue } from '../../core/timeValue'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'

interface TrinketHistoryModalProps {
  isOpen: boolean
  trinketId: string | null
  onClose: () => void
  onSelectDate?: (date: string) => void
}

function formatQubitAnswerPreview(
  q: Qubit,
  val: unknown,
  itemsById: LoadedTrinketHistory['itemsById'],
  timeFormat: '12h' | '24h'
): string {
  if (val === undefined || val === null) return ''
  if (q.kind === 'yesno') return val ? 'Yes' : 'No'
  if (q.kind === 'scale') return `${String(val)}/10`
  if (q.kind === 'number') {
    const unit = (q.config as { unit?: string }).unit
    return unit ? `${String(val)} ${unit}` : String(val)
  }
  if (q.kind === 'time') return formatTimeValueDisplay(val as TimeValue, timeFormat)
  if (q.kind === 'library') {
    const ids = Array.isArray(val) ? val : [String(val)]
    return ids.map((id) => itemsById.get(String(id))?.name || String(id)).join(', ')
  }
  if (q.kind === 'link' && typeof val === 'object' && 'url' in val) {
    const link = val as { url: string; title?: string }
    return link.title || link.url
  }
  if (q.kind === 'media' && typeof val === 'object' && 'mediaIds' in val) {
    const n = (val as { mediaIds: string[] }).mediaIds.length
    return `${n} media`
  }
  return String(val)
}

function countActiveFilters(f: TrinketHistoryFilter): number {
  let count = 0
  if (f.dateFrom || f.dateTo) count++
  if (f.tagOrItemId) count++
  if (f.minRating !== undefined) count++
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
  }
  return count
}

export const TrinketHistoryModal: React.FC<TrinketHistoryModalProps> = ({
  isOpen,
  trinketId,
  onClose,
  onSelectDate,
}) => {
  const [timeFormat] = useSetting('timeFormat')
  const [data, setData] = useState<LoadedTrinketHistory | null>(null)
  const [loading, setLoading] = useState(false)
  const [filtersOpen, setFiltersOpen] = useState(false)
  const [filter, setFilter] = useState<TrinketHistoryFilter>({})

  useBackLayer(isOpen, onClose, { scrollLock: true })

  useEffect(() => {
    if (!isOpen || !trinketId) return
    let cancelled = false
    setLoading(true)
    setFilter({})
    void loadTrinketHistoryData(trinketId)
      .then((loaded) => {
        if (!cancelled) setData(loaded)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isOpen, trinketId])

  const filteredRecords = useMemo(() => {
    if (!data) return []
    return filterTrinketHistoryRecords(data.records, filter, data.itemsById)
  }, [data, filter])

  const summary = useMemo(() => {
    if (!data) return null
    return summarizeTrinketHistory(filteredRecords, data.qubits)
  }, [filteredRecords, data])

  const activeFilterCount = useMemo(() => countActiveFilters(filter), [filter])

  if (!isOpen || !trinketId) return null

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
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`History for ${data?.trinket?.title ?? 'trinket'}`}
        className="w-full max-w-[440px] max-h-[92vh] bg-[var(--color-surface)] border-t-2 sm:border-2 border-[var(--color-line)] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Header */}
        <header className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b-2 border-[var(--color-line)] bg-[var(--color-bg)]">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-accent)]">
              Trinket History
            </p>
            <h2 className="text-base font-extrabold text-[var(--color-ink)] truncate">
              {data?.trinket?.title ?? 'History'}
            </h2>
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

        {/* Summary Stats Bar */}
        {summary && (
          <div
            aria-label="Summary stats"
            className="shrink-0 px-4 py-2.5 bg-[var(--color-bg)]/60 border-b border-[var(--color-line)] flex flex-wrap items-center gap-2 text-[11px]"
          >
            <span className="px-2 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] font-bold text-[var(--color-ink)]">
              {summary.totalEntries} {summary.totalEntries === 1 ? 'entry' : 'entries'}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] font-semibold text-[var(--color-ink-soft)]">
              {summary.distinctDays} {summary.distinctDays === 1 ? 'day' : 'days'}
            </span>
            {summary.avgRating !== null && (
              <span className="px-2 py-0.5 rounded-full bg-[var(--color-warn)]/12 border border-[var(--color-warn)]/40 font-bold text-[var(--color-warn)] inline-flex items-center gap-1">
                <Star size={11} fill="currentColor" /> Avg {summary.avgRating}/10
              </span>
            )}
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

        {/* Filters Panel */}
        {filtersOpen && data && (
          <div className="shrink-0 max-h-[45vh] overflow-y-auto px-4 py-3 border-b-2 border-[var(--color-line)] bg-[var(--color-bg)] space-y-3">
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
                  className="w-full px-2 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs text-[var(--color-ink)]"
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
                  className="w-full px-2 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs text-[var(--color-ink)]"
                />
              </div>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="th-tag-filter" className="text-[10px] font-bold text-[var(--color-ink-soft)]">
                  Tag / Library item
                </label>
                <select
                  id="th-tag-filter"
                  value={filter.tagOrItemId ?? ''}
                  onChange={(e) =>
                    setFilter((p) => ({ ...p, tagOrItemId: e.target.value || undefined }))
                  }
                  className="w-full px-2 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs text-[var(--color-ink)]"
                >
                  <option value="">Any tag / item</option>
                  {data.availableItems.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="th-min-rating" className="text-[10px] font-bold text-[var(--color-ink-soft)]">
                  Min rating
                </label>
                <select
                  id="th-min-rating"
                  value={filter.minRating ?? ''}
                  onChange={(e) =>
                    setFilter((p) => ({
                      ...p,
                      minRating: e.target.value === '' ? undefined : Number(e.target.value),
                    }))
                  }
                  className="w-full px-2 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs text-[var(--color-ink)]"
                >
                  <option value="">Any rating</option>
                  {[2, 4, 6, 8, 9].map((r) => (
                    <option key={r} value={r}>
                      {r}+ / 10
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {/* Per-qubit value filters */}
            {data.qubits.map((q) => {
              const qLabel =
                q.kind === 'yesno' && (q.config as Partial<YesNoQubitConfig>).choice
                  ? formatChoiceOptionLabel(q)
                  : q.title
              const cur = filter.qubitFilters?.[q.id]

              if (q.kind === 'yesno') {
                const val = cur?.kind === 'yesno' ? cur.value : 'all'
                return (
                  <div key={q.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[var(--color-ink)] truncate">{qLabel}</span>
                    <div className="inline-flex rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5 text-[10px] font-bold">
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
                    <label htmlFor={`qf-${q.id}`} className="font-semibold text-[var(--color-ink)] truncate">
                      {qLabel} min
                    </label>
                    <select
                      id={`qf-${q.id}`}
                      value={minVal ?? ''}
                      onChange={(e) =>
                        updateQubitFilter(q.id, {
                          kind: 'scale',
                          min: e.target.value === '' ? undefined : Number(e.target.value),
                        })
                      }
                      className="px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs"
                    >
                      <option value="">Any</option>
                      {[2, 4, 6, 7, 8, 9].map((n) => (
                        <option key={n} value={n}>
                          {n}+
                        </option>
                      ))}
                    </select>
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
                        className="px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs"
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
                        className="px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs"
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
                        className="px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs"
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
                        className="px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs"
                      />
                      <select
                        aria-label={`${qLabel} period`}
                        value={tCrit.period ?? 'all'}
                        onChange={(e) =>
                          updateQubitFilter(q.id, {
                            kind: 'time',
                            minDurationMin: tCrit.minDurationMin,
                            maxDurationMin: tCrit.maxDurationMin,
                            period: e.target.value as TimeOfDayPeriod,
                          })
                        }
                        className="px-1.5 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs"
                      >
                        <option value="all">Any</option>
                        <option value="morning">Morning</option>
                        <option value="afternoon">Afternoon</option>
                        <option value="evening">Evening</option>
                        <option value="night">Night</option>
                      </select>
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
                        updateQubitFilter(q.id, { kind: q.kind as 'text' | 'link', contains: e.target.value })
                      }
                      className="w-full px-2.5 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs"
                    />
                  </div>
                )
              }

              return null
            })}
          </div>
        )}

        {/* Entries Feed (newest first) */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2.5">
          {loading ? (
            <p className="text-xs text-[var(--color-ink-soft)] text-center py-8">Loading entries…</p>
          ) : filteredRecords.length === 0 ? (
            <div className="py-10 text-center space-y-1.5">
              <p className="text-sm font-bold text-[var(--color-ink)]">No matching entries</p>
              <p className="text-xs text-[var(--color-ink-soft)]">
                {activeFilterCount > 0
                  ? 'Try relaxing one or more active filters above.'
                  : 'Log an entry in this trinket to build its history.'}
              </p>
            </div>
          ) : (
            filteredRecords.map((rec) => (
              <button
                key={rec.entry.id}
                type="button"
                onClick={() => {
                  onClose()
                  onSelectDate?.(rec.entry.date)
                }}
                className="w-full text-left p-3.5 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] transition-colors space-y-2"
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
                    {rec.entry.rating !== undefined && (
                      <span className="px-1.5 py-0.5 rounded-md bg-[var(--color-surface)] border border-[var(--color-line)] text-[10px] font-bold text-[var(--color-ink)]">
                        {rec.entry.rating}/10
                      </span>
                    )}
                    {rec.entry.starred && (
                      <Bookmark size={12} className="text-[var(--color-accent)] fill-[var(--color-accent)]" />
                    )}
                  </div>
                </div>

                {data && (
                  <div className="space-y-0.5">
                    {data.qubits.map((q) => {
                      const val = rec.effectiveValues[q.id]
                      const text = formatQubitAnswerPreview(q, val, data.itemsById, timeFormat)
                      if (!text) return null
                      const lbl =
                        q.kind === 'yesno' && (q.config as Partial<YesNoQubitConfig>).choice
                          ? formatChoiceOptionLabel(q)
                          : q.title
                      return (
                        <div key={q.id} className="text-[11px] flex gap-1.5 flex-wrap">
                          <span className="font-semibold text-[var(--color-ink-soft)]">{lbl}:</span>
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
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
