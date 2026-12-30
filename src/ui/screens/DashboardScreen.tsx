import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  BarChart2,
  Compass,
  ExternalLink,
  Home,
  LayoutDashboard,
  Search,
  Star,
  TrendingUp,
  X,
} from 'lucide-react'
import type { Chapter } from '../../data/types'
import {
  loadDashboardSnapshot,
  MAX_HOME_PINNED_CHARTS,
  replacePinnedHomeChart,
  setDashboardChartDisplayMode,
  setDashboardTimeUseMode,
  toggleDashboardChartHomePin,
  toggleDashboardChartStar,
  type DashboardChartCard,
} from '../../core/dashboardCharts'
import { addDays, logicalDateFromBoundary } from '../../core/logicalDay'
import { formatDateForUser } from '../../core/settings'
import { ChartCardVisual } from '../charts/ChartCardVisual'
import {
  ChartPointDetailModal,
  type ChartPointDetailRequest,
} from '../charts/ChartPointDetailModal'
import { ItemHistoryModal } from '../charts/ItemHistoryModal'
import { useBackLayer } from '../hooks/useBackLayer'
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
  onOpenDayReview?: (req: { date: string; readOnly?: boolean }) => void
  onOpenTrinketHistory?: (trinketId: string) => void
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  refreshKey = 0,
  onOpenExplore,
  onChartsChanged,
  onOpenDayReview,
  onOpenTrinketHistory,
}) => {
  const [dayStartsAt] = useSetting('dayStartsAt')
  const [dateFormat] = useSetting('dateFormat')
  const [openChapter, setOpenChapter] = useState<Chapter | null>(null)
  const [isPracticeMode, setIsPracticeMode] = useState(false)
  const [cards, setCards] = useState<DashboardChartCard[]>([])
  const [pinnedHome, setPinnedHome] = useState<DashboardChartCard[]>([])
  const [loading, setLoading] = useState(true)
  const [starredOnly, setStarredOnly] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(
    () => new Set(['overview'])
  )
  const [viewFocus, setViewFocus] = useState<'questions' | 'libraries'>('questions')
  const [notice, setNotice] = useState<string | null>(null)
  const [pendingReplaceCard, setPendingReplaceCard] = useState<DashboardChartCard | null>(null)
  const [historyItem, setHistoryItem] = useState<{ id: string; name: string } | null>(null)
  const [pointDetail, setPointDetail] = useState<ChartPointDetailRequest | null>(null)

  useBackLayer(Boolean(pendingReplaceCard), () => setPendingReplaceCard(null), { scrollLock: true })

  const todayDate = logicalDateFromBoundary(new Date(), dayStartsAt)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const snap = await loadDashboardSnapshot(todayDate)
      setOpenChapter(snap.chapter)
      setIsPracticeMode(snap.isPracticeMode)
      setCards(snap.cards)
      setPinnedHome(snap.pinnedHomeCharts)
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
      if (catId === 'overview') {
        return new Set(['overview'])
      }
      const next = new Set(prev)
      next.delete('overview')
      if (next.has(catId)) {
        next.delete(catId)
      } else {
        next.add(catId)
      }
      return next.size === 0 ? new Set(['overview']) : next
    })
  }

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const showAll = selectedCategories.has('overview')
    return cards.filter((c) => {
      if (c.viewFocus !== viewFocus) return false
      if (starredOnly && !c.starred) return false
      if (viewFocus === 'questions' && !showAll) {
        if (!c.categories.some((cat) => selectedCategories.has(cat))) return false
      }
      if (q) {
        const hay = `${c.title} ${c.subtitle} ${c.summaryText}`.toLowerCase()
        if (!hay.includes(q)) return false
      }
      return true
    })
  }, [cards, viewFocus, starredOnly, selectedCategories, searchQuery])

  const handleToggleStar = async (card: DashboardChartCard) => {
    const nextStarred = !card.starred
    setCards((prev) =>
      prev.map((c) => (c.chartKey === card.chartKey ? { ...c, starred: nextStarred } : c))
    )
    await toggleDashboardChartStar(card)
    onChartsChanged?.()
  }

  const handleTogglePinHome = async (card: DashboardChartCard) => {
    const res = await toggleDashboardChartHomePin(card)
    if (res.limitReached) {
      setPendingReplaceCard(card)
      return
    }
    setCards((prev) =>
      prev.map((c) => (c.chartKey === card.chartKey ? { ...c, onHome: res.pinned } : c))
    )
    setPinnedHome((prev) =>
      res.pinned
        ? [...prev.filter((c) => c.chartKey !== card.chartKey), { ...card, onHome: true }]
        : prev.filter((c) => c.chartKey !== card.chartKey)
    )
    setNotice(res.pinned ? `Pinned "${card.title}" to Home.` : `Removed "${card.title}" from Home.`)
    onChartsChanged?.()
  }

  const handleReplaceHomePin = async (oldSavedId: string) => {
    if (!pendingReplaceCard) return
    await replacePinnedHomeChart(oldSavedId, pendingReplaceCard)
    setNotice(`Replaced pinned chart with "${pendingReplaceCard.title}".`)
    setPendingReplaceCard(null)
    await refresh()
    onChartsChanged?.()
  }

  const handleToggleDisplayMode = async (card: DashboardChartCard) => {
    const next = card.displayMode === 'line' ? 'bar' : 'line'
    setCards((prev) =>
      prev.map((c) => (c.chartKey === card.chartKey ? { ...c, displayMode: next } : c))
    )
    setPinnedHome((prev) =>
      prev.map((c) => (c.chartKey === card.chartKey ? { ...c, displayMode: next } : c))
    )
    await setDashboardChartDisplayMode(card, next)
    onChartsChanged?.()
  }

  const handleChangeTimeUseMode = async (
    card: DashboardChartCard,
    mode: 'polar_clock' | 'day_lines'
  ) => {
    setCards((prev) =>
      prev.map((c) => (c.chartKey === card.chartKey ? { ...c, timeUseMode: mode } : c))
    )
    setPinnedHome((prev) =>
      prev.map((c) => (c.chartKey === card.chartKey ? { ...c, timeUseMode: mode } : c))
    )
    await setDashboardTimeUseMode(card, mode)
    onChartsChanged?.()
  }

  return (
    <div className="space-y-4 pb-24">
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2 px-0.5">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-extrabold text-[var(--color-ink)] break-words leading-snug">
              {openChapter?.title || (isPracticeMode ? 'Practice Dashboard' : 'New Chapter')}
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

      {/* Search & Category Filter Bar */}
      <div className="space-y-2">
        <div className="relative">
          <Search
            size={14}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-ink-soft)]"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search charts, qubits, or libraries..."
            aria-label="Search dashboard charts"
            className="w-full pl-8 pr-3 py-2 text-xs rounded-xl bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)] placeholder-[var(--color-ink-soft)] focus:outline-hidden focus:border-[var(--color-accent)] transition-colors"
          />
        </div>

        {viewFocus === 'questions' && (
          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 scrollbar-none">
            {DASHBOARD_CATEGORIES.filter((c) => c.id !== 'libraries').map((cat) => {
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
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-semibold text-[var(--color-ink)]"
        >
          {notice}
        </div>
      )}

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
              : 'Log entries inside your Jars — current-chapter graphs will appear here automatically.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filteredCards.map((card) => {
            const supportsSeriesToggle =
              card.visual.kind === 'series' && card.visual.supportsDisplayToggle
            return (
              <article
                key={card.chartKey}
                className="sticker-card p-3.5 space-y-2.5"
                aria-label={card.title}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <h3 className="text-sm font-bold text-[var(--color-ink)] break-words">
                      {card.title}
                    </h3>
                    <p className="text-[11px] text-[var(--color-ink-soft)] break-words">
                      {card.subtitle} ·{' '}
                      <span className="font-bold text-[var(--color-ink)]">{card.summaryText}</span>
                    </p>
                    {card.trackingBadge && (
                      <span className="inline-block text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-success)]/15 text-[var(--color-success)]">
                        {card.trackingBadge}
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {supportsSeriesToggle && (
                      <button
                        type="button"
                        onClick={() => void handleToggleDisplayMode(card)}
                        aria-label={`Switch ${card.title} to ${card.displayMode === 'line' ? 'bar' : 'line'} view`}
                        title={card.displayMode === 'line' ? 'Switch to bars' : 'Switch to line'}
                        className="px-2 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] text-[10px] font-bold inline-flex items-center gap-1"
                      >
                        {card.displayMode === 'line' ? (
                          <>
                            <BarChart2 size={12} />
                            <span>Bar</span>
                          </>
                        ) : (
                          <>
                            <TrendingUp size={12} />
                            <span>Line</span>
                          </>
                        )}
                      </button>
                    )}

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

                {card.visual.kind === 'time_overview' && (
                  <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 text-[11px] font-bold">
                    <button
                      type="button"
                      aria-pressed={card.timeUseMode !== 'day_lines'}
                      onClick={() => void handleChangeTimeUseMode(card, 'polar_clock')}
                      className={`px-2.5 py-1 rounded-lg ${
                        card.timeUseMode !== 'day_lines'
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                          : 'text-[var(--color-ink-soft)]'
                      }`}
                    >
                      Polar clock
                    </button>
                    <button
                      type="button"
                      aria-pressed={card.timeUseMode === 'day_lines'}
                      onClick={() => void handleChangeTimeUseMode(card, 'day_lines')}
                      className={`px-2.5 py-1 rounded-lg ${
                        card.timeUseMode === 'day_lines'
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                          : 'text-[var(--color-ink-soft)]'
                      }`}
                    >
                      Day lines
                    </button>
                  </div>
                )}

                <ChartCardVisual
                  card={card}
                  onSelectPoint={(d, qId) => setPointDetail({ card, date: d, qubitId: qId })}
                  onSelectLibraryItem={(id, name) => setHistoryItem({ id, name })}
                />

                {card.trinketId && onOpenTrinketHistory && (
                  <div className="pt-1.5 border-t border-[var(--color-line)]/60 flex justify-end">
                    <button
                      type="button"
                      onClick={() => onOpenTrinketHistory(card.trinketId!)}
                      className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--color-accent)]"
                    >
                      <span>View entries</span>
                      <ExternalLink size={11} />
                    </button>
                  </div>
                )}
              </article>
            )
          })}
        </div>
      )}

      {/* Floating Explore Launcher */}
      <button
        type="button"
        data-icon-id="home_explore_open"
        onClick={() => onOpenExplore?.()}
        aria-label="Open Explore"
        title="Open Explore"
        className="fixed bottom-20 right-4 z-30 w-11 h-11 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] shadow-lg flex items-center justify-center hover:brightness-105 active:scale-95 transition-all"
      >
        <Compass size={19} />
      </button>

      <ChartPointDetailModal
        request={pointDetail}
        onClose={() => setPointDetail(null)}
        onOpenDay={(d) => onOpenDayReview?.({ date: d, readOnly: false })}
      />

      {/* Replace Pinned Home Chart Dialog when 5 are already pinned */}
      {pendingReplaceCard && (
        <div
          onClick={() => setPendingReplaceCard(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Replace a pinned Home chart"
            className="w-full max-w-sm rounded-3xl bg-[var(--color-surface)] border-2 border-[var(--color-line)] p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[var(--color-ink)]">
                  Home has {MAX_HOME_PINNED_CHARTS} pinned charts
                </h3>
                <p className="text-xs text-[var(--color-ink-soft)] mt-0.5">
                  Pick one to replace with &ldquo;{pendingReplaceCard.title}&rdquo;:
                </p>
              </div>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label="Cancel replace"
                onClick={() => setPendingReplaceCard(null)}
                className="p-1 rounded-full text-[var(--color-ink-soft)]"
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-1.5">
              {pinnedHome.map((pinned) => (
                <button
                  key={pinned.chartKey}
                  type="button"
                  disabled={!pinned.savedId}
                  onClick={() => pinned.savedId && void handleReplaceHomePin(pinned.savedId)}
                  className="w-full text-left px-3 py-2 rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] text-xs font-bold text-[var(--color-ink)]"
                >
                  Replace {pinned.title}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      <ItemHistoryModal
        isOpen={Boolean(historyItem)}
        itemId={historyItem?.id ?? null}
        itemName={historyItem?.name ?? ''}
        chapter={openChapter}
        isPracticeMode={isPracticeMode}
        onClose={() => setHistoryItem(null)}
        onSelectDate={(d) => onOpenDayReview?.({ date: d, readOnly: false })}
      />
    </div>
  )
}
