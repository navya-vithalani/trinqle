import React, { useEffect, useState } from 'react'
import { Compass, LayoutDashboard, Search, Star } from 'lucide-react'
import { ChapterRepository } from '../../data/repositories'
import type { Chapter } from '../../data/types'
import { addDays, logicalDateFromBoundary } from '../../core/logicalDay'
import { formatDateForUser } from '../../core/settings'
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
  onOpenExplore?: () => void
}

/**
 * Exact V2 Dashboard UI shell preserved cleanly over the v3 schema.
 * Live chart compiler & custom Explore engine activate in Phase 5.
 */
export const DashboardScreen: React.FC<DashboardScreenProps> = ({ onOpenExplore }) => {
  const [dayStartsAt] = useSetting('dayStartsAt')
  const [openChapter, setOpenChapter] = useState<Chapter | null>(null)
  const [starredOnly, setStarredOnly] = useState(false)
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategories, setSelectedCategories] = useState<Set<string>>(
    () => new Set(['overview', 'time', 'ratings'])
  )
  const [viewFocus, setViewFocus] = useState<'questions' | 'libraries'>('questions')
  const [previewNotice, setPreviewNotice] = useState<string | null>(null)

  useEffect(() => {
    void new ChapterRepository().getOpenChapter().then((ch) => setOpenChapter(ch ?? null))
  }, [])

  const todayDate = logicalDateFromBoundary(new Date(), dayStartsAt)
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
              {formatDateForUser(startDate)} to {formatDateForUser(endDate)}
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
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors ${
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

        {/* Search box */}
        <div className="relative">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-ink-soft)]"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search charts, qubits, items, or notes..."
            className="w-full pl-8 pr-3 py-2 text-xs rounded-xl bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)] placeholder-[var(--color-ink-soft)] focus:outline-hidden focus:border-[var(--color-accent)] transition-colors"
          />
        </div>

        {/* Multi-select chart category filter chips */}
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
      <div className="rounded-2xl border border-dashed border-[var(--color-accent)]/50 bg-[var(--color-surface)] p-3.5 space-y-1">
        <p className="text-xs font-bold text-[var(--color-accent)]">
          Placeholder until phase 5
        </p>
        <p className="text-xs text-[var(--color-ink-soft)]">
          Current-chapter premade charts, time-use blocks, saved Home charts, and Explore arrive in Phase 5.
        </p>
      </div>

      {previewNotice && (
        <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-semibold text-[var(--color-ink)]">
          {previewNotice}
        </div>
      )}

      {/* V2 Empty-Chapter / Chart Slots State */}
      <div className="sticker-card p-8 text-center space-y-2.5">
        <div className="w-11 h-11 mx-auto rounded-full bg-[var(--color-bg)] flex items-center justify-center text-[var(--color-accent)]">
          <LayoutDashboard size={22} />
        </div>
        <h3 className="text-sm font-bold text-[var(--color-ink)]">
          {viewFocus === 'libraries' ? 'Library Usage Charts' : 'Chapter Day 1 Starts Here'}
        </h3>
        <p className="text-xs text-[var(--color-ink-soft)] max-w-xs mx-auto">
          Log entries inside your Jars — live charts for this chapter will compile here automatically in Phase 5.
        </p>
      </div>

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
