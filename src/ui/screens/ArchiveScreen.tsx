import React, { useEffect, useState } from 'react'
import { CloudRain, FolderArchive, Image as ImageIcon, Inbox, Search, Star, Upload, X } from 'lucide-react'
import { ChapterRepository, DayRepository } from '../../data/repositories'
import type { Chapter, Day } from '../../data/types'
import { getTheme } from '../../themes/registry'
import { DAY_RATING_LABELS } from '../../core/colors'
import { formatDateForUser } from '../../core/settings'
import { getIconAriaLabel } from '../../core/iconRegistry'

type SourceFilter = 'all' | 'text' | 'library' | 'day_header' | 'reflections'

/**
 * Exact V2 Archive UI shell preserved cleanly over the v3 schema.
 * Storybook rendering, Chapter ZIP import & full-text archive search activate in Phase 3 & Phase 6.
 */
interface ArchiveScreenProps {
  onOpenInbox?: () => void
}

export const ArchiveScreen: React.FC<ArchiveScreenProps> = ({ onOpenInbox }) => {
  const [searchQuery, setSearchQuery] = useState('')
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all')
  const [exactPhrase, setExactPhrase] = useState(false)
  const [sortBy, setSortBy] = useState<'newest' | 'bestMatch'>('newest')
  const [closedChapters, setClosedChapters] = useState<Chapter[]>([])
  const [greatDays, setGreatDays] = useState<Day[]>([])
  const [awfulDays, setAwfulDays] = useState<Day[]>([])
  const [notice, setNotice] = useState<string | null>(null)

  useEffect(() => {
    void (async () => {
      const [closed, allDays] = await Promise.all([
        new ChapterRepository().getClosedChapters(),
        new DayRepository().getAllDays().catch(() => []),
      ])
      setClosedChapters(closed)
      setGreatDays(allDays.filter((d) => !d.deletedAt && d.dayRating === 5))
      setAwfulDays(allDays.filter((d) => !d.deletedAt && d.dayRating === 1))
    })()
  }, [])

  const isSearching = searchQuery.trim().length > 0

  return (
    <div className="space-y-4 pb-20">
      {/* Top Search Bar + Import ZIP Action */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <h1 className="text-lg font-extrabold text-[var(--color-ink)]">Archive</h1>
            <p className="text-[11px] text-[var(--color-ink-soft)]">
              Storybooks, Great &amp; Tough days, and history search
            </p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenInbox?.()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] shrink-0"
            >
              <Inbox size={13} />
              <span>Captures &amp; Inbox</span>
            </button>
            <button
              type="button"
              onClick={() =>
                setNotice('Chapter ZIP / Legacy chapter import arrives cleanly in Phase 6.')
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] shrink-0"
            >
              <Upload size={13} />
              <span>Import ZIP</span>
            </button>
          </div>
        </div>

        <div className="relative">
          <Search
            size={15}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-ink-soft)]"
          />
          <input
            type="search"
            aria-label="Search archive"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search writing, QOTD, highlights, tags..."
            className="w-full pl-9 pr-8 py-2.5 text-xs rounded-2xl bg-[var(--color-surface)] border-2 border-[var(--color-line)] text-[var(--color-ink)] placeholder-[var(--color-ink-soft)] focus:outline-hidden focus:border-[var(--color-accent)]"
          />
          {isSearching && (
            <button
              type="button"
              data-icon-id="archive_clear_search"
              onClick={() => setSearchQuery('')}
              aria-label={getIconAriaLabel('archive_clear_search')}
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {/* Phase 3 / Phase 6 UI Preservation Notice */}
      <div className="rounded-2xl border border-dashed border-[var(--color-accent)]/50 bg-[var(--color-surface)] p-3.5 space-y-1">
        <p className="text-xs font-bold text-[var(--color-accent)]">
          Placeholder until phase 3
        </p>
        <p className="text-xs text-[var(--color-ink-soft)]">
          Archive full-text search activates in Phase 3, and closed Storybook viewer &amp; legacy import activate in Phase 6.
        </p>
      </div>

      {notice && (
        <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-semibold text-[var(--color-ink)]">
          {notice}
        </div>
      )}

      {isSearching ? (
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
            {(
              [
                { key: 'all', label: 'All Sources' },
                { key: 'text', label: 'Writing' },
                { key: 'library', label: 'Tags' },
                { key: 'day_header', label: 'Titles & Highlights' },
                { key: 'reflections', label: 'QOTD & Reflections' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => setSourceFilter(chip.key)}
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 transition-all ${
                  sourceFilter === chip.key
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                    : 'bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink-soft)]'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs px-1 text-[var(--color-ink-soft)] gap-2 flex-wrap">
            <label className="flex items-center gap-1.5 cursor-pointer">
              <input
                type="checkbox"
                checked={exactPhrase}
                onChange={(e) => setExactPhrase(e.target.checked)}
                className="rounded text-[var(--color-accent)]"
              />
              <span className="text-[11px] font-medium">Exact phrase</span>
            </label>

            <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5">
              {(
                [
                  { id: 'newest', label: 'Newest' },
                  { id: 'bestMatch', label: 'Best match' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={sortBy === opt.id}
                  onClick={() => setSortBy(opt.id)}
                  className={`px-2.5 py-0.5 rounded-lg text-[10px] font-bold ${
                    sortBy === opt.id
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                      : 'text-[var(--color-ink-soft)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)]">
            Full-text search across entries and days activates in Phase 3 (&ldquo;{searchQuery}&rdquo;).
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Carousel 1: Storybooks */}
          <section className="space-y-2.5" aria-label="Storybook covers carousel">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)]">
                Storybooks ({closedChapters.length})
              </h2>
            </div>

            {closedChapters.length === 0 ? (
              <div className="sticker-card p-6 text-center space-y-2">
                <FolderArchive
                  size={28}
                  className="mx-auto text-[var(--color-ink-soft)] opacity-50"
                />
                <p className="text-xs font-bold text-[var(--color-ink)]">
                  No closed storybooks yet
                </p>
                <p className="text-[11px] text-[var(--color-ink-soft)] max-w-xs mx-auto">
                  Finished chapters live here as themed books, or import a Chapter ZIP to restore one.
                </p>
              </div>
            ) : (
              <div className="flex gap-3 overflow-x-auto pb-2 snap-x">
                {closedChapters.map((ch) => {
                  const theme = getTheme(ch.bookThemeId || ch.themeId)
                  const skin = theme.book
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() =>
                        setNotice('Closed Storybook reader activates in Phase 6.')
                      }
                      aria-label={`Open Storybook: ${ch.title || 'Chapter'}`}
                      className="w-[158px] h-[222px] shrink-0 snap-start rounded-r-2xl rounded-l-md overflow-hidden relative text-left flex flex-col justify-between p-3.5 shadow-lg border border-[var(--color-line)]"
                      style={{
                        backgroundColor: skin?.coverGradients?.[0] || theme.tokens.color.accent,
                        color: skin?.coverInk || 'var(--color-on-ink)',
                        borderLeft: `6px solid ${skin?.spineColor || theme.tokens.color.ink}`,
                        fontFamily: skin?.fontTitle || theme.tokens.type.fontDisplay,
                      }}
                    >
                      <div className="space-y-1">
                        <span className="text-[9px] font-extrabold uppercase tracking-wider opacity-80 block">
                          {theme.name}
                        </span>
                        <h3 className="text-sm font-extrabold leading-snug break-words">
                          {ch.title || 'Untitled Chapter'}
                        </h3>
                      </div>
                      <span className="text-[9px] font-semibold opacity-80 block">
                        {formatDateForUser(ch.startDate, { includeYear: false })} –{' '}
                        {formatDateForUser(ch.endDate || ch.plannedEndDate, {
                          includeYear: false,
                        })}
                      </span>
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          {/* Carousel 2: Great Days */}
          <section className="space-y-2.5" aria-label="Great days carousel">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)] px-0.5">
              Great days ({greatDays.length})
            </h2>
            {greatDays.length === 0 ? (
              <div className="sticker-card p-5 text-center space-y-1.5">
                <Star size={22} className="mx-auto text-[var(--color-warn)] opacity-60" />
                <p className="text-xs font-semibold text-[var(--color-ink-soft)]">
                  Days rated {DAY_RATING_LABELS[5]} will appear here.
                </p>
              </div>
            ) : (
              <div className="flex gap-3 overflow-x-auto pb-1 snap-x">
                {greatDays.map((day) => (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setNotice('Opening past Archive days activates in Phase 3.')}
                    className="w-[228px] shrink-0 snap-start text-left rounded-2xl border-2 border-[var(--color-warn)]/45 bg-[var(--color-warn)]/12 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold text-[var(--color-warn)]">
                      <span>{DAY_RATING_LABELS[5]}</span>
                      <span>{formatDateForUser(day.date, { includeYear: false })}</span>
                    </div>
                    <h3 className="text-xs font-bold text-[var(--color-ink)] break-words">
                      {day.title || formatDateForUser(day.date)}
                    </h3>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Carousel 3: Tough Days */}
          <section className="space-y-2.5" aria-label="Tough days carousel">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)] px-0.5">
              Tough days ({awfulDays.length})
            </h2>
            {awfulDays.length === 0 ? (
              <div className="sticker-card p-5 text-center space-y-1.5">
                <CloudRain size={22} className="mx-auto text-[var(--color-ink-soft)] opacity-55" />
                <p className="text-xs font-semibold text-[var(--color-ink-soft)]">
                  Difficult days rated {DAY_RATING_LABELS[1]} collect here for perspective.
                </p>
              </div>
            ) : (
              <div className="flex gap-3 overflow-x-auto pb-1 snap-x">
                {awfulDays.map((day) => (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => setNotice('Opening past Archive days activates in Phase 3.')}
                    className="w-[228px] shrink-0 snap-start text-left rounded-2xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold text-[var(--color-ink-soft)]">
                      <span>{DAY_RATING_LABELS[1]}</span>
                      <span>{formatDateForUser(day.date, { includeYear: false })}</span>
                    </div>
                    <h3 className="text-xs font-bold text-[var(--color-ink)] break-words">
                      {day.title || formatDateForUser(day.date)}
                    </h3>
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Carousel 4: Photos */}
          <section className="space-y-2.5" aria-label="Photos carousel">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)] px-0.5">
              Photos
            </h2>
            <div className="sticker-card p-5 text-center space-y-1.5">
              <ImageIcon size={22} className="mx-auto text-[var(--color-ink-soft)] opacity-55" />
              <p className="text-xs font-semibold text-[var(--color-ink-soft)]">
                Photos saved across entries &amp; chapters will browse here in Phase 2 &amp; Phase 6.
              </p>
            </div>
          </section>
        </div>
      )}
    </div>
  )
}
