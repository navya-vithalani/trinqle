import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { CloudRain, FolderArchive, Image as ImageIcon, Inbox, Search, Star, Upload, X } from 'lucide-react'
import type { Chapter, ChapterFrozen, ChapterPhoto } from '../../data/types'
import { getTheme } from '../../themes/registry'
import {
  loadArchiveBundle,
  loadFrozenChapterForViewer,
  type ArchiveDayPreview,
  type ArchivePhotoRecord,
} from '../../core/archiveData'
import { getColorSwatch } from '../../core/colors'
import { DAY_RATING_LABELS } from '../../core/colors'
import { loadArchiveSearchFilterOptions, type DayPageFilterOptions } from '../../core/dayPage'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { formatDateForUser } from '../../core/settings'
import { SearchIndexRepository } from '../../data/repositories'
import type { SearchDayGroup, SearchHitResult, SearchSourceFilter } from '../../core/searchIndex'
import { LegacyImportModal } from '../components/LegacyImportModal'
import { InlineDropdown } from '../components/InlineDropdown'
import { PhotoViewer } from '../components/PhotoViewer'
import { TrinketHistoryPanel } from './TrinketHistoryModal'
import type { OpenEntryFromCaptureRequest } from '../inbox/CaptureStructuringScreen'

const BookViewer = lazy(() =>
  import('../book/BookViewer').then((m) => ({ default: m.BookViewer }))
)

type SourceFilter = SearchSourceFilter

interface ArchiveScreenProps {
  refreshKey?: number
  onOpenInbox?: (initialCaptureId?: string | null) => void
  onOpenDayPage?: (date: string) => void
  onOpenDayReview?: (req: { date: string; readOnly?: boolean; initialStep?: number }) => void
  onOpenEntry?: (req: OpenEntryFromCaptureRequest) => void
}

export const ArchiveScreen: React.FC<ArchiveScreenProps> = ({
  refreshKey = 0,
  onOpenInbox,
  onOpenDayPage,
  onOpenDayReview,
}) => {
  const [activeTab, setActiveTab] = useState<'archive' | 'history'>('archive')
  const [historyJarId, setHistoryJarId] = useState('')
  const [historyTrinketId, setHistoryTrinketId] = useState<string>('')
  const [searchQuery, setSearchQuery] = useState('')
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>('all')
  const [tagFilterId, setTagFilterId] = useState('')
  const [jarFilterId, setJarFilterId] = useState('')
  const [trinketFilterId, setTrinketFilterId] = useState('')
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')
  const [exactPhrase, setExactPhrase] = useState(false)
  const [sortBy, setSortBy] = useState<'newest' | 'bestMatch'>('newest')
  const [legacyFilter, setLegacyFilter] = useState<'all' | 'exclude_legacy' | 'only_legacy'>('all')

  const [filterOpts, setFilterOpts] = useState<DayPageFilterOptions>({
    jars: [],
    trinkets: [],
    tags: [],
  })
  const [closedChapters, setClosedChapters] = useState<Chapter[]>([])
  const [greatDays, setGreatDays] = useState<ArchiveDayPreview[]>([])
  const [awfulDays, setAwfulDays] = useState<ArchiveDayPreview[]>([])
  const [photos, setPhotos] = useState<ArchivePhotoRecord[]>([])
  const [searchResults, setSearchResults] = useState<SearchDayGroup[]>([])
  const [searching, setSearching] = useState(false)

  const [notice, setNotice] = useState<string | null>(null)
  const [importModalOpen, setImportModalOpen] = useState(false)
  const [photoViewerIndex, setPhotoViewerIndex] = useState<number | null>(null)
  const [viewerBook, setViewerBook] = useState<{
    chapterId: string
    frozen: ChapterFrozen
    photos: ChapterPhoto[]
  } | null>(null)

  const photoUrlsRef = useRef<string[]>([])
  const mountedRef = useRef(true)

  const loadArchive = useCallback(async () => {
    const [bundle, opts] = await Promise.all([
      loadArchiveBundle(),
      loadArchiveSearchFilterOptions(),
    ])
    const urls = bundle.photos.map((p) => p.url)
    if (!mountedRef.current) {
      for (const u of urls) {
        if (u.startsWith('blob:')) URL.revokeObjectURL(u)
      }
      return
    }
    setClosedChapters(bundle.closedChapters)
    setGreatDays(bundle.greatDays)
    setAwfulDays(bundle.toughDays)
    setFilterOpts(opts)
    for (const url of photoUrlsRef.current) {
      if (url.startsWith('blob:')) URL.revokeObjectURL(url)
    }
    photoUrlsRef.current = urls
    setPhotos(bundle.photos)
  }, [])

  useEffect(() => {
    mountedRef.current = true
    void loadArchive()
    return () => {
      mountedRef.current = false
      for (const url of photoUrlsRef.current) {
        if (url.startsWith('blob:')) URL.revokeObjectURL(url)
      }
      photoUrlsRef.current = []
    }
  }, [loadArchive, refreshKey])

  const hasActiveFilters =
    Boolean(tagFilterId || jarFilterId || trinketFilterId || dateFrom || dateTo) ||
    sourceFilter !== 'all' ||
    legacyFilter !== 'all'
  const hasActiveSearch = searchQuery.trim().length > 0 || hasActiveFilters

  useEffect(() => {
    if (!hasActiveSearch) {
      setSearchResults([])
      setSearching(false)
      return
    }
    let cancelled = false
    setSearching(true)
    const timer = window.setTimeout(() => {
      void new SearchIndexRepository()
        .search({
          query: searchQuery.trim(),
          sourceKind: sourceFilter,
          tagOrItemId: tagFilterId || undefined,
          jarId: jarFilterId || undefined,
          trinketId: trinketFilterId || undefined,
          dateFrom: dateFrom || undefined,
          dateTo: dateTo || undefined,
          exactPhrase,
          sortBy,
          legacyFilter,
        })
        .then((groups) => {
          if (!cancelled) setSearchResults(groups)
        })
        .finally(() => {
          if (!cancelled) setSearching(false)
        })
    }, 100)

    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [
    hasActiveSearch,
    searchQuery,
    sourceFilter,
    tagFilterId,
    jarFilterId,
    trinketFilterId,
    dateFrom,
    dateTo,
    exactPhrase,
    sortBy,
    legacyFilter,
    refreshKey,
  ])

  const handleOpenStorybook = async (chapter: Chapter) => {
    const { frozen, photos: chPhotos } = await loadFrozenChapterForViewer(chapter.id)
    if (!frozen) {
      setNotice('This chapter has no frozen storybook snapshot yet.')
      return
    }
    setViewerBook({
      chapterId: chapter.id,
      frozen,
      photos: chPhotos,
    })
  }

  const handleOpenSearchHit = (hit: SearchHitResult) => {
    if (onOpenDayPage) {
      onOpenDayPage(hit.date)
      return
    }
    if (hit.kind === 'capture' && hit.captureId && onOpenInbox) {
      onOpenInbox(hit.captureId)
      return
    }
    onOpenDayReview?.({ date: hit.date })
  }

  const isSearching = hasActiveSearch

  return (
    <div className="space-y-4 pb-20">
      {/* Top Search Bar + Import ZIP Action */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5">
            {(
              [
                { id: 'archive', label: 'Archive' },
                { id: 'history', label: 'History' },
              ] as const
            ).map((tab) => {
              const active = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-3 py-1 rounded-lg text-xs font-extrabold transition-colors ${
                    active
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                      : 'text-[var(--color-ink-soft)]'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onOpenInbox?.()}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] shrink-0"
            >
              <Inbox size={13} />
              <span>Inbox</span>
            </button>
            <button
              type="button"
              onClick={() => setImportModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] shrink-0"
            >
              <Upload size={13} />
              <span>Import ZIP</span>
            </button>
          </div>
        </div>

        {activeTab === 'archive' && (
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
            {searchQuery.length > 0 && (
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
        )}
      </div>

      {notice && (
        <div
          role="status"
          className="rounded-xl border border-[var(--color-accent)]/40 bg-[var(--color-surface)] px-3 py-2 text-xs font-medium text-[var(--color-ink)] flex items-center justify-between gap-2"
        >
          <span className="break-words whitespace-normal">{notice}</span>
          <button
            type="button"
            onClick={() => setNotice(null)}
            className="text-[11px] font-bold text-[var(--color-accent)] shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Unified History Tab vs Archive Search / Carousels */}
      {activeTab === 'history' ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <InlineDropdown
              ariaLabel="History jar filter"
              value={historyJarId}
              options={[
                { value: '', label: 'All jars' },
                ...filterOpts.jars.map((j) => ({ value: j.id, label: j.title })),
              ]}
              onChange={(val) => {
                setHistoryJarId(val)
                setHistoryTrinketId('')
              }}
              className="w-full px-2.5 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-ink)]"
            />
            <InlineDropdown
              ariaLabel="Select trinket for history"
              value={historyTrinketId}
              placeholder="Pick a trinket..."
              options={filterOpts.trinkets
                .filter((t) => !historyJarId || t.jarId === historyJarId)
                .map((t) => ({
                  value: t.id,
                  label: t.title,
                  sublabel: filterOpts.jars.find((j) => j.id === t.jarId)?.title,
                }))}
              onChange={(val) => setHistoryTrinketId(val)}
              className="w-full px-2.5 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-ink)]"
            />
          </div>

          <TrinketHistoryPanel
            embedded
            trinketId={historyTrinketId || null}
            onSelectDate={(d) =>
              onOpenDayPage ? onOpenDayPage(d) : onOpenDayReview?.({ date: d })
            }
          />
        </div>
      ) : isSearching ? (
        <div className="space-y-3">
          {/* Source Filter Pills */}
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'entry', label: 'Entries' },
                { id: 'capture', label: 'Captures' },
                { id: 'day', label: 'Day headers' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={sourceFilter === opt.id}
                onClick={() => setSourceFilter(opt.id)}
                className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors ${
                  sourceFilter === opt.id
                    ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                    : 'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-ink-soft)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
            {(
              [
                { id: 'all', label: 'All chapters' },
                { id: 'exclude_legacy', label: 'Live only' },
                { id: 'only_legacy', label: 'Imported only' },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                aria-pressed={legacyFilter === opt.id}
                onClick={() => setLegacyFilter(opt.id)}
                className={`px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors ${
                  legacyFilter === opt.id
                    ? 'bg-[var(--color-ink)] border-[var(--color-ink)] text-[var(--color-on-ink,var(--color-surface))]'
                    : 'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-ink-soft)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
            {hasActiveFilters && (
              <button
                type="button"
                onClick={() => {
                  setSourceFilter('all')
                  setLegacyFilter('all')
                  setTagFilterId('')
                  setJarFilterId('')
                  setTrinketFilterId('')
                  setDateFrom('')
                  setDateTo('')
                }}
                className="px-2.5 py-1 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-accent)]"
              >
                Reset filters
              </button>
            )}
          </div>

          <div className="grid grid-cols-3 gap-1.5">
            <InlineDropdown
              ariaLabel="Filter by tag"
              value={tagFilterId}
              options={[
                { value: '', label: 'All tags' },
                ...filterOpts.tags.map((t) => ({ value: t.id, label: t.name })),
              ]}
              onChange={setTagFilterId}
              className="w-full px-2 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-semibold text-[var(--color-ink)]"
            />

            <InlineDropdown
              ariaLabel="Filter by jar"
              value={jarFilterId}
              options={[
                { value: '', label: 'All jars' },
                ...filterOpts.jars.map((j) => ({ value: j.id, label: j.title })),
              ]}
              onChange={(val) => {
                setJarFilterId(val)
                setTrinketFilterId('')
              }}
              className="w-full px-2 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-semibold text-[var(--color-ink)]"
            />

            <InlineDropdown
              ariaLabel="Filter by trinket"
              value={trinketFilterId}
              options={[
                { value: '', label: 'All trinkets' },
                ...filterOpts.trinkets
                  .filter((t) => !jarFilterId || t.jarId === jarFilterId)
                  .map((t) => ({ value: t.id, label: t.title })),
              ]}
              onChange={setTrinketFilterId}
              className="w-full px-2 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-semibold text-[var(--color-ink)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="date"
              aria-label="Search from date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              className="px-2 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] text-[var(--color-ink)]"
            />
            <input
              type="date"
              aria-label="Search to date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              className="px-2 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] text-[var(--color-ink)]"
            />
          </div>

          <div className="flex items-center justify-between gap-2">
            <label className="flex items-center gap-1.5 cursor-pointer text-[var(--color-ink-soft)]">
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

          {searching ? (
            <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)]">
              Searching…
            </div>
          ) : searchResults.length === 0 ? (
            <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)]">
              {searchQuery.trim() ? (
                <>No matches found for &ldquo;{searchQuery.trim()}&rdquo;.</>
              ) : (
                'No matches found for the selected filters.'
              )}
            </div>
          ) : (
            <div className="space-y-3">
              {searchResults.map((group) => (
                <div
                  key={group.date}
                  className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3.5 space-y-2"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onOpenDayPage ? onOpenDayPage(group.date) : onOpenDayReview?.({ date: group.date })
                    }
                    className="w-full flex items-center justify-between gap-2 text-left"
                  >
                    <span className="text-xs font-extrabold text-[var(--color-ink)]">
                      {group.dayTitle || formatDateForUser(group.date)}
                    </span>
                    <span className="text-[11px] font-semibold text-[var(--color-accent)] shrink-0">
                      {formatDateForUser(group.date, { includeYear: false })}
                    </span>
                  </button>

                  <div className="space-y-1.5">
                    {group.hits.map((hit) => {
                      const jarSwatch = hit.jarColor ? getColorSwatch(hit.jarColor) : null
                      return (
                        <button
                          key={hit.id}
                          type="button"
                          onClick={() => handleOpenSearchHit(hit)}
                          className="w-full text-left rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 space-y-1 hover:border-[var(--color-accent)]"
                        >
                          <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                            {hit.jarTitle && (
                              <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] font-bold text-[var(--color-ink)]">
                                {jarSwatch && (
                                  <span
                                    className="w-1.5 h-1.5 rounded-full"
                                    style={{ backgroundColor: jarSwatch.hex }}
                                  />
                                )}
                                {hit.jarTitle}
                              </span>
                            )}
                            {hit.trinketTitle && (
                              <span className="px-1.5 py-0.5 rounded-full bg-[var(--color-accent)]/12 font-bold text-[var(--color-accent)]">
                                {hit.trinketTitle}
                              </span>
                            )}
                            {!hit.trinketTitle && (
                              <span className="font-bold text-[var(--color-accent)]">
                                {hit.sourceLabel}
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--color-ink)] break-words whitespace-normal">
                            {hit.snippet}
                          </p>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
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
                      onClick={() => void handleOpenStorybook(ch)}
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
                          {ch.legacy ? ' · Legacy' : ''}
                        </span>
                        <h3 className="text-sm font-extrabold leading-snug break-words">
                          {ch.title || 'New Chapter'}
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
                  Days rated {DAY_RATING_LABELS[4]} or {DAY_RATING_LABELS[5]} will appear here.
                </p>
              </div>
            ) : (
              <div className="flex gap-3 overflow-x-auto pb-1 snap-x">
                {greatDays.map(({ day, highlightPreview, isReadOnly }) => (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => onOpenDayReview?.({ date: day.date, readOnly: isReadOnly })}
                    className="w-[228px] shrink-0 snap-start text-left rounded-2xl border-2 border-[var(--color-warn)]/45 bg-[var(--color-warn)]/12 p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold text-[var(--color-warn)]">
                      <span>{day.dayRating ? DAY_RATING_LABELS[day.dayRating] : 'Great'}</span>
                      <span>{formatDateForUser(day.date, { includeYear: false })}</span>
                    </div>
                    <h3 className="text-xs font-bold text-[var(--color-ink)] break-words">
                      {day.title || formatDateForUser(day.date)}
                    </h3>
                    {highlightPreview && (
                      <p className="text-[11px] text-[var(--color-ink-soft)] break-words whitespace-normal">
                        {highlightPreview}
                      </p>
                    )}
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
                  Difficult days rated {DAY_RATING_LABELS[1]} or {DAY_RATING_LABELS[2]} collect here for perspective.
                </p>
              </div>
            ) : (
              <div className="flex gap-3 overflow-x-auto pb-1 snap-x">
                {awfulDays.map(({ day, highlightPreview, isReadOnly }) => (
                  <button
                    key={day.date}
                    type="button"
                    onClick={() => onOpenDayReview?.({ date: day.date, readOnly: isReadOnly })}
                    className="w-[228px] shrink-0 snap-start text-left rounded-2xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-3.5 space-y-1.5"
                  >
                    <div className="flex items-center justify-between text-[10px] font-bold text-[var(--color-ink-soft)]">
                      <span>{day.dayRating ? DAY_RATING_LABELS[day.dayRating] : 'Low'}</span>
                      <span>{formatDateForUser(day.date, { includeYear: false })}</span>
                    </div>
                    <h3 className="text-xs font-bold text-[var(--color-ink)] break-words">
                      {day.title || formatDateForUser(day.date)}
                    </h3>
                    {highlightPreview && (
                      <p className="text-[11px] text-[var(--color-ink-soft)] break-words whitespace-normal">
                        {highlightPreview}
                      </p>
                    )}
                  </button>
                ))}
              </div>
            )}
          </section>

          {/* Carousel 4: Photos */}
          <section className="space-y-2.5" aria-label="Photos carousel">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)] px-0.5">
              Photos ({photos.length})
            </h2>
            {photos.length === 0 ? (
              <div className="sticker-card p-5 text-center space-y-1.5">
                <ImageIcon size={22} className="mx-auto text-[var(--color-ink-soft)] opacity-55" />
                <p className="text-xs font-semibold text-[var(--color-ink-soft)]">
                  Photos saved in entries, captures &amp; imported chapters will appear here.
                </p>
              </div>
            ) : (
              <div className="flex gap-2.5 overflow-x-auto pb-1 snap-x">
                {photos.map((photo, idx) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setPhotoViewerIndex(idx)}
                    aria-label={photo.caption || (photo.date ? `Photo from ${photo.date}` : 'Photo')}
                    className="w-28 h-28 shrink-0 snap-start rounded-2xl overflow-hidden border border-[var(--color-line)] bg-[var(--color-surface)] relative"
                  >
                    <img
                      src={photo.url}
                      alt={photo.caption || 'Saved memory'}
                      className="w-full h-full object-cover"
                    />
                    {photo.date && (
                      <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-md bg-[var(--color-ink)]/70 text-[9px] font-bold text-[var(--color-surface)]">
                        {formatDateForUser(photo.date, { includeYear: false })}
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      )}

      <LegacyImportModal
        isOpen={importModalOpen}
        onClose={() => setImportModalOpen(false)}
        onImported={(msg) => {
          setNotice(msg)
          void loadArchive()
        }}
      />

      {photoViewerIndex !== null && photos.length > 0 && (
        <PhotoViewer
          isOpen
          photos={photos}
          initialIndex={photoViewerIndex}
          onClose={() => setPhotoViewerIndex(null)}
        />
      )}

      {viewerBook && (
        <Suspense fallback={null}>
          <BookViewer
            chapterId={viewerBook.chapterId}
            frozen={viewerBook.frozen as never}
            frozenPhotos={viewerBook.photos as never}
            onClose={() => setViewerBook(null)}
          />
        </Suspense>
      )}
    </div>
  )
}
