import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { ChevronDown, ChevronUp, Compass, RotateCcw, Search, Sparkles, Star, Trash2, Zap } from 'lucide-react'
import { formatDateForUser } from '../../core/settings'
import { useSetting } from '../hooks/useSetting'
import {
  discardV3Insight,
  generateAndSaveV3Insights,
  loadAllV3Insights,
  rateV3Insight,
  restoreV3Insight,
  type V3InsightItem,
} from '../../core/insightsService'

type StatusFilter = 'active' | 'rated' | 'discarded'
type TypeFilter = 'numeric' | 'text' | 'targets'

interface InsightsScreenProps {
  refreshKey?: number
  onOpenExplore?: () => void
}

export const InsightsScreen: React.FC<InsightsScreenProps> = ({
  refreshKey = 0,
  onOpenExplore,
}) => {
  const [items, setItems] = useState<V3InsightItem[]>([])
  const [loading, setLoading] = useState(true)
  const [generating, setGenerating] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active')
  const [selectedTypes, setSelectedTypes] = useState<Set<TypeFilter>>(
    () => new Set(['numeric', 'text', 'targets'])
  )
  const [expandedEvidenceIds, setExpandedEvidenceIds] = useState<Set<string>>(() => new Set())
  const [notice, setNotice] = useState<string | null>(null)
  const [dateFormat] = useSetting('dateFormat')

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      setItems(await loadAllV3Insights())
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh, refreshKey])

  const toggleTypeFilter = (key: TypeFilter) => {
    setSelectedTypes((prev) => {
      const next = new Set(prev)
      if (next.has(key)) {
        if (next.size > 1) next.delete(key)
      } else {
        next.add(key)
      }
      return next
    })
  }

  const handleGenerate = async () => {
    setGenerating(true)
    try {
      const res = await generateAndSaveV3Insights({ trigger: 'manual' })
      setNotice(res.notice)
      await refresh()
    } finally {
      setGenerating(false)
    }
  }

  const handleRate = async (insightId: string, rating: 1 | 2 | 3 | 4 | 5) => {
    await rateV3Insight(insightId, rating)
    await refresh()
  }

  const handleDiscard = async (insightId: string) => {
    await discardV3Insight(insightId)
    setNotice('Insight discarded.')
    await refresh()
  }

  const handleRestore = async (insightId: string) => {
    await restoreV3Insight(insightId)
    setNotice('Insight restored to active feed.')
    await refresh()
  }

  const visibleItems = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return items.filter((item) => {
      if (statusFilter === 'discarded') {
        if (item.insight.status !== 'discarded') return false
      } else if (statusFilter === 'rated') {
        if (item.insight.status !== 'active' || !item.insight.rating) return false
      } else {
        if (item.insight.status !== 'active') return false
      }
      if (!selectedTypes.has(item.category)) return false
      if (q) {
        const hay = `${item.title} ${item.summary} ${item.evidence}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [items, statusFilter, selectedTypes, searchQuery])

  return (
    <div className="space-y-4 pb-24">
      {/* Header Card */}
      <div className="sticker-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2 min-w-0">
            <Sparkles size={20} className="text-[var(--color-accent)] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-bold text-sm text-[var(--color-ink)] break-words">Insights</h2>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-icon-id="home_explore_open"
              onClick={() =>
                onOpenExplore
                  ? onOpenExplore()
                  : setNotice('Open Explore from this button once Dashboard Explore is active.')
              }
              aria-label="Open Explore"
              title="Open Explore"
              className="p-2 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-accent)] hover:border-[var(--color-accent)] active:scale-95 transition-all"
            >
              <Compass size={16} />
            </button>

            <button
              type="button"
              disabled={generating}
              onClick={() => void handleGenerate()}
              className="px-3 py-1.5 bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] rounded-[var(--radius-m)] text-xs font-bold hover:brightness-105 active:scale-95 transition-all flex items-center space-x-1.5 shadow-xs disabled:opacity-50"
            >
              <Zap size={14} />
              <span>{generating ? 'Running...' : 'Generate'}</span>
            </button>
          </div>
        </div>

        {/* Status Toggle (<=3 fixed options; Curious tier is parked for a future release) */}
        <div className="pt-2 border-t border-[var(--color-line)] flex flex-wrap items-center justify-end gap-2 text-xs">
          <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5">
            {(
              [
                { id: 'active', label: 'Active' },
                { id: 'rated', label: 'Rated' },
                { id: 'discarded', label: 'Discarded' },
              ] as const
            ).map((opt) => {
              const active = statusFilter === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setStatusFilter(opt.id)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                    active
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                      : 'text-[var(--color-ink-soft)]'
                  }`}
                >
                  {opt.label}
                </button>
              )
            })}
          </div>
        </div>
      </div>

      {/* Search & Category Chips */}
      <div className="space-y-2">
        <div className="relative">
          <Search
            size={13}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-ink-soft)]"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search findings..."
            aria-label="Search insights"
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--color-surface)] border border-[var(--color-line)] text-xs text-[var(--color-ink)] outline-none focus:border-[var(--color-accent)]"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
          {(
            [
              { key: 'numeric', label: 'Numbers' },
              { key: 'text', label: 'Writing' },
              { key: 'targets', label: 'Targets' },
            ] as const
          ).map((chip) => {
            const active = selectedTypes.has(chip.key)
            return (
              <button
                key={chip.key}
                type="button"
                onClick={() => toggleTypeFilter(chip.key)}
                aria-pressed={active}
                className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors shrink-0 ${
                  active
                    ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                    : 'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                }`}
              >
                {chip.label}
              </button>
            )
          })}
        </div>
      </div>

      {notice && (
        <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-semibold text-[var(--color-ink)]">
          {notice}
        </div>
      )}

      {/* Insight Cards or Empty State */}
      {loading ? (
        <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)]">
          Loading insights...
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="sticker-card p-6 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-full bg-[var(--color-bg)] flex items-center justify-center text-[var(--color-accent)]">
            <Sparkles size={24} />
          </div>
          <h3 className="font-bold text-sm text-[var(--color-ink)]">
            {statusFilter === 'discarded'
              ? 'No Discarded Insights'
              : 'No Insights Match Yet'}
          </h3>
          <p className="text-xs text-[var(--color-ink-soft)] max-w-xs mx-auto">
            Tap Generate to scan across all non-legacy chapters, or switch filters above.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleItems.map((item) => {
            const rating = item.insight.rating ?? 0
            const isDiscarded = item.insight.status === 'discarded'
            const isEvidenceOpen = expandedEvidenceIds.has(item.insight.id)
            return (
              <article
                key={item.insight.id}
                className="sticker-card p-3.5 space-y-2.5"
                aria-label={item.title}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <h3 className="text-sm font-bold text-[var(--color-ink)] break-words">
                      {item.title}
                    </h3>
                    <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-bold">
                      <span className="px-2 py-0.5 rounded-full bg-[var(--color-accent)]/12 text-[var(--color-accent)]">
                        Score {item.score.toFixed(1)}
                      </span>
                      <span className="px-2 py-0.5 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]">
                        Sureness {item.sureness.toFixed(1)}
                      </span>
                      <span className="px-2 py-0.5 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]">
                        Surprise {item.surprise.toFixed(1)}
                      </span>
                    </div>
                    <p className="text-xs text-[var(--color-ink)] leading-relaxed break-words">
                      {item.summary}
                    </p>
                    {item.facts.slice(1).map((factLine, idx) => (
                      <p key={idx} className="text-[11px] text-[var(--color-ink-soft)] leading-relaxed break-words">
                        {factLine}
                      </p>
                    ))}
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {item.evidence && (
                        <p className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                          {item.evidence}
                        </p>
                      )}
                      {item.evidenceDays.length > 0 && (
                        <button
                          type="button"
                          aria-expanded={isEvidenceOpen}
                          onClick={() =>
                            setExpandedEvidenceIds((prev) => {
                              const next = new Set(prev)
                              if (next.has(item.insight.id)) next.delete(item.insight.id)
                              else next.add(item.insight.id)
                              return next
                            })
                          }
                          className="inline-flex items-center gap-1 text-[10px] font-bold text-[var(--color-accent)] hover:underline"
                        >
                          <span>Evidence ({item.evidenceDays.length})</span>
                          {isEvidenceOpen ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
                        </button>
                      )}
                    </div>
                    {isEvidenceOpen && item.evidenceDays.length > 0 && (
                      <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-2 space-y-1">
                        {item.evidenceDays.map((ev, idx) => (
                          <div key={`${ev.date}-${idx}`} className="text-[10px] text-[var(--color-ink-soft)] flex flex-wrap items-baseline gap-1.5">
                            <span className="font-bold text-[var(--color-ink)]">
                              {formatDateForUser(ev.date, { preset: dateFormat })}
                            </span>
                            {ev.title && <span className="font-semibold text-[var(--color-ink)]">· {ev.title}</span>}
                            {ev.highlights && <span className="break-words">— {ev.highlights}</span>}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {isDiscarded ? (
                    <button
                      type="button"
                      data-icon-id="insight_restore"
                      aria-label={`Restore ${item.title}`}
                      title="Restore insight"
                      onClick={() => void handleRestore(item.insight.id)}
                      className="p-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-accent)] shrink-0"
                    >
                      <RotateCcw size={14} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      data-icon-id="insight_discard"
                      aria-label={`Discard ${item.title}`}
                      title="Discard insight"
                      onClick={() => void handleDiscard(item.insight.id)}
                      className="p-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] hover:text-[var(--color-danger)] shrink-0"
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>

                {!isDiscarded && (
                  <div className="pt-2 border-t border-[var(--color-line)] flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                      Rate helpfulness
                    </span>
                    <div className="flex items-center gap-1" role="group" aria-label={`Rate ${item.title}`}>
                      {([1, 2, 3, 4, 5] as const).map((starVal) => (
                        <button
                          key={starVal}
                          type="button"
                          data-icon-id="chart_star"
                          aria-pressed={rating >= starVal}
                          aria-label={`Rate ${starVal} out of 5`}
                          onClick={() => void handleRate(item.insight.id, starVal)}
                          className={`p-1 rounded-lg transition-colors ${
                            rating >= starVal
                              ? 'text-[var(--color-warn)]'
                              : 'text-[var(--color-ink-soft)]/50 hover:text-[var(--color-warn)]'
                          }`}
                        >
                          <Star size={14} fill={rating >= starVal ? 'currentColor' : 'none'} />
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}
    </div>
  )
}
