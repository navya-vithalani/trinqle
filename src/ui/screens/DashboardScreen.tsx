import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Compass, Home, LayoutDashboard, Search, Star } from 'lucide-react'
import type { Chapter } from '../../data/types'
import {
  loadBasicDashboardData,
  toggleBasicChartPinHome,
  toggleBasicChartStar,
  type BasicDashboardCard,
} from '../../core/basicDashboard'
import { addDays, logicalDateFromBoundary } from '../../core/logicalDay'
import { formatDateForUser } from '../../core/settings'
import { BasicChartVisual } from '../components/BasicChartVisual'
import { useSetting } from '../hooks/useSetting'

const DASHBOARD_CATEGORIES = [
  { id: 'overview', label: 'Overview' },
  { id: 'time', label: 'Time Use' },
  { id: 'ratings', label: 'Ratings' },
  { id: 'numbers', label: 'Numbers' },
  { id: 'habits', label: 'Habits' },
  { id: 'libraries', label: 'Libraries' },
] as const

interface DashboardScreenProps {
  refreshKey?: number
  onOpenExplore?: () => void
  onChartsChanged?: () => void
}

/**
 * PLACEHOLDER UNTIL PHASE 5:
 * Basic functional current-chapter Dashboard preview with Star & Pin to Home (max 5).
 * Full ChartCompiler, time-use blocks, and Explore query engine ship in Phase 5.
 */
export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  refreshKey = 0,
  onOpenExplore,
  onChartsChanged,
}) => {
  const [dayStartsAt] = useSetting('dayStartsAt')
  const [dateFormat] = useSetting('dateFormat')
  const [openChapter, setOpenChapter] = useState<Chapter | null>(null)
  const [cards, setCards] = useState<BasicDashboardCard[]>([])
  const [loading, setLoading] = useState(true)
  const [starredOnly, setStarredOnly] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(
    () => new Set(['overview', 'time', 'ratings', 'numbers', 'habits', 'libraries'])
  )
  const [viewFocus, setViewFocus] = useState<'questions' | 'libraries'>('questions')
  const [previewNotice, setPreviewNotice] = useState<string | null>(null)

  const todayDate = logicalDateFromBoundary(new Date(), dayStartsAt)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const snap = await loadBasicDashboardData(todayDate)
      setOpenChapter(snap.chapter)
      setCards(snap.cards)
    } finally {
      setLoading(false)
    }
  }, [todayDate])

  useEffect(() => {
    void refresh()
  }, [refresh, refreshKey])

  const startDate = openChapter?.startDate ?? todayDate
  const endDate = openChapter?.plannedEndDate ?? addDays(todayDate, 27)

  const toggleCategory = (catId: string) => {
    setSelectedCategories((prev) => {
      const next = new Set(prev)
      if (next.has(catId)) {
        if (next.size > 1) next.delete(catId)
      } else {
        next.add(catId)
      }
      return next
    })
  }

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return cards.filter((c) => {
      if (c.viewFocus !== viewFocus) return false
      if (starredOnly && !c.starred) return false
      if (viewFocus === 'questions') {
        const matchesCat = c.categories.some((cat) => selectedCategories.has(cat))
        if (!matchesCat) return false
      }
      if (q) {
        const hay = `${c.title} ${c.subtitle} ${c.summaryText}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [cards, viewFocus, starredOnly, selectedCategories, searchQuery])

  const handleToggleStar = async (card: BasicDashboardCard) => {
    await toggleBasicChartStar(card)
    await refresh()
    onChartsChanged?.()
  }

  const handleTogglePinHome = async (card: BasicDashboardCard) => {
    const res = await toggleBasicChartPinHome(card)
    if (!res.ok && res.reason) {
      setPreviewNotice(res.reason)
      return
    }
    setPreviewNotice(res.pinned ? `Pinned "${card.title}" to Home.` : `Removed "${card.title}" from Home.`)
    await refresh()
    onChartsChanged?.()
  }

  return (
    <div className="space-y-4 pb-20">
      {/* Header: Chapter Title, Date Range & Starred Toggle */}
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2 px-0.5">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-extrabold text-[var(--color-ink)] break-words leading-snug">
              {openChapter?.title || 'Current Chapter'}
            </h2>
            <p className="text-[11px] text-[var(--color-ink-soft)] break-words">
              {formatDateForUser(startDate, { preset: dateFormat })} to{' '}
              {formatDateForUser(endDate, { preset: dateFormat })}
            </p>
          </div>

          <button
            type="button"
            onClick={() => setStarredOnly((v) => !v)}
            aria-pressed={starredOnly}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors shrink-0 ${
              starredOnly
                ? 'bg-[var(--color-warn)]/15 border-[var(--color-warn)]/45 text-[var(--color-warn)]'
                : 'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-ink-soft)]'
            }`}
          >
            <Star size={13} fill={starredOnly ? 'currentColor' : 'none'} />
            <span>Starred</span>
          </button>
        </div>

        {/* Questions | Libraries Toggle (<=3 fixed rule) */}
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5">
            {(
              [
                { id: 'questions', label: 'Qubits & Metrics' },
                { id: 'libraries', label: 'Libraries' },
              ] as const
            ).map((opt) => {
              const active = viewFocus === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setViewFocus(opt.id)}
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
        </div>
      </div>

      {/* Search & Multi-select Category Filter Bar */}
      <div className="space-y-2">
        <div className="relative">
          <Search
            size={14}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-ink-soft)]"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search charts, qubits, items, or notes..."
            className="w-full pl-8 pr-3 py-2 text-xs rounded-xl bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)] placeholder-[var(--color-ink-soft)] focus:outline-hidden focus:border-[var(--color-accent)] transition-colors"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 scrollbar-none">
          {DASHBOARD_CATEGORIES.map((cat) => {
            const active = selectedCategories.has(cat.id)
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => toggleCategory(cat.id)}
                aria-pressed={active}
                className={`px-3 py-1 text-[11px] font-bold rounded-full border transition-colors shrink-0 ${
                  active
                    ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                    : 'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                }`}
              >
                {cat.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Phase 5 UI Preservation Notice */}
      <div className="rounded-2xl border border-dashed border-[var(--color-accent)]/50 bg-[var(--color-surface)] p-3 space-y-1">
        <p className="text-xs font-bold text-[var(--color-accent)]">
          Placeholder until phase 5 · Basic preview
        </p>
        <p className="text-[11px] text-[var(--color-ink-soft)]">
          Showing current-chapter summaries with Star and Pin to Home. Full custom charts, time blocks, and Explore ship in Phase 5.
        </p>
      </div>

      {previewNotice && (
        <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-semibold text-[var(--color-ink)]">
          {previewNotice}
        </div>
      )}

      {/* Compiled Basic Chart Cards */}
      {loading ? (
        <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)]">
          Compiling current-chapter charts...
        </div>
      ) : filteredCards.length === 0 ? (
        <div className="sticker-card p-8 text-center space-y-2.5">
          <div className="w-11 h-11 mx-auto rounded-full bg-[var(--color-bg)] flex items-center justify-center text-[var(--color-accent)]">
            <LayoutDashboard size={22} />
          </div>
          <h3 className="text-sm font-bold text-[var(--color-ink)]">
            {viewFocus === 'libraries' ? 'Library Usage Charts' : 'No Matching Charts Yet'}
          </h3>
          <p className="text-xs text-[var(--color-ink-soft)] max-w-xs mx-auto">
            {starredOnly
              ? 'No starred charts match your filters yet.'
              : 'Log entries inside your Jars — basic current-chapter summaries will appear here automatically.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredCards.map((card) => {
            const isBinary = card.categories.includes('habits') && card.maxVal === 1
            return (
              <article
                key={card.key}
                className="sticker-card p-3.5 space-y-2.5"
                aria-label={card.title}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <h3 className="text-sm font-bold text-[var(--color-ink)] break-words">
                      {card.title}
                    </h3>
                    <p className="text-[11px] text-[var(--color-ink-soft)] break-words">
                      {card.subtitle} · <span className="font-bold text-[var(--color-ink)]">{card.summaryText}</span>
                    </p>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      data-icon-id="chart_star"
                      aria-pressed={card.starred}
                      aria-label={card.starred ? `Unstar ${card.title}` : `Star ${card.title}`}
                      title={card.starred ? 'Unstar' : 'Star chart'}
                      onClick={() => void handleToggleStar(card)}
                      className={`p-1.5 rounded-xl border transition-colors ${
                        card.starred
                          ? 'border-[var(--color-warn)] bg-[var(--color-warn)]/12 text-[var(--color-warn)]'
                          : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                      }`}
                    >
                      <Star size={14} fill={card.starred ? 'currentColor' : 'none'} />
                    </button>

                    <button
                      type="button"
                      data-icon-id="chart_pin_home"
                      aria-pressed={card.onHome}
                      aria-label={
                        card.onHome
                          ? `Remove ${card.title} from Home`
                          : `Pin ${card.title} to Home`
                      }
                      title={card.onHome ? 'Pinned on Home' : 'Pin to Home'}
                      onClick={() => void handleTogglePinHome(card)}
                      className={`p-1.5 rounded-xl border transition-colors ${
                        card.onHome
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-accent)]'
                          : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                      }`}
                    >
                      <Home size={14} />
                    </button>
                  </div>
                </div>

                <BasicChartVisual
                  title={card.title}
                  points={card.points}
                  maxVal={card.maxVal}
                  isBinary={isBinary}
                  horizontal={card.viewFocus === 'libraries'}
                />
              </article>
            )
          })}
        </div>
      )}

      {/* Floating Explore Launcher */}
      <button
        type="button"
        data-icon-id="home_explore_open"
        onClick={() =>
          onOpenExplore
            ? onOpenExplore()
            : setPreviewNotice('Explore query workbench activates in Phase 5.')
        }
        aria-label="Open Explore"
        title="Open Explore"
        className="fixed bottom-20 right-4 z-30 w-11 h-11 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] shadow-lg flex items-center justify-center hover:brightness-105 active:scale-95 transition-all"
      >
        <Compass size={19} />
      </button>
    </div>
  )
}
