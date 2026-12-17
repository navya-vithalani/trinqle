import React, { useState } from 'react'
import { Compass, Search, Sparkles, Zap } from 'lucide-react'

type StatusFilter = 'active' | 'rated' | 'discarded'
type TypeFilter = 'numeric' | 'text' | 'targets'

interface InsightsScreenProps {
  onOpenExplore?: () => void
}

/**
 * Exact V2 Insights UI shell preserved cleanly over the v3 schema.
 * Local pattern engine & Curious findings activate in Phase 5.
 */
export const InsightsScreen: React.FC<InsightsScreenProps> = ({ onOpenExplore }) => {
  const [searchQuery, setSearchQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active')
  const [selectedTypes, setSelectedTypes] = useState<Set<TypeFilter>>(
    () => new Set(['numeric', 'text'])
  )
  const [tierFocus, setTierFocus] = useState<'main' | 'curious'>('main')
  const [notice, setNotice] = useState<string | null>(null)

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

  return (
    <div className="space-y-4 pb-24">
      {/* Header Card */}
      <div className="sticker-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2 min-w-0">
            <Sparkles size={20} className="text-[var(--color-accent)] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-bold text-sm text-[var(--color-ink)] break-words">Insights</h2>
              <p className="text-[11px] text-[var(--color-ink-soft)] break-words">
                All history · Numbers, Writing &amp; Targets
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              data-icon-id="home_explore_open"
              onClick={() =>
                onOpenExplore
                  ? onOpenExplore()
                  : setNotice('Explore query workbench activates in Phase 5.')
              }
              aria-label="Open Explore"
              title="Open Explore"
              className="p-2 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-accent)] hover:border-[var(--color-accent)] active:scale-95 transition-all"
            >
              <Compass size={16} />
            </button>

            <button
              type="button"
              onClick={() =>
                setNotice('Insight generation runs across all non-legacy history starting in Phase 5.')
              }
              className="px-3 py-1.5 bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] rounded-[var(--radius-m)] text-xs font-bold hover:brightness-105 active:scale-95 transition-all flex items-center space-x-1.5 shadow-xs"
            >
              <Zap size={14} />
              <span>Generate</span>
            </button>
          </div>
        </div>

        {/* Main vs Curious Tier Toggle + Status Toggle (<=3 fixed options) */}
        <div className="pt-2 border-t border-[var(--color-line)] flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5">
            {(
              [
                { id: 'main', label: 'Insights' },
                { id: 'curious', label: 'Curious' },
              ] as const
            ).map((opt) => {
              const active = tierFocus === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setTierFocus(opt.id)}
                  className={`px-3 py-1 rounded-lg text-[11px] font-bold transition-colors ${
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

      {/* Phase 5 UI Preservation Notice */}
      <div className="rounded-2xl border border-dashed border-[var(--color-accent)]/50 bg-[var(--color-surface)] p-3.5 space-y-1">
        <p className="text-xs font-bold text-[var(--color-accent)]">
          Placeholder until phase 5
        </p>
        <p className="text-xs text-[var(--color-ink-soft)]">
          Sunday pattern detection, Curious tier separation, evidence snippets, and rating memory ship in Phase 5.
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-semibold text-[var(--color-ink)]">
          {notice}
        </div>
      )}

      {/* V2 Empty Runs State */}
      <div className="sticker-card p-6 text-center space-y-3">
        <div className="w-12 h-12 mx-auto rounded-full bg-[var(--color-bg)] flex items-center justify-center text-[var(--color-accent)]">
          <Sparkles size={24} />
        </div>
        <h3 className="font-bold text-sm text-[var(--color-ink)]">
          {tierFocus === 'curious' ? 'No Curious Discoveries Yet' : 'No Insights Runs Yet'}
        </h3>
        <p className="text-xs text-[var(--color-ink-soft)] max-w-xs mx-auto">
          Analyze numbers, session rhythms, writing patterns, and targets across all your logged days locally.
        </p>
      </div>
    </div>
  )
}
