import React, { Suspense, lazy, useEffect, useMemo, useState } from 'react'
import {
  BookOpen,
  Calendar,
  ChevronRight,
  CloudRain,
  FolderArchive,
  Image as ImageIcon,
  RefreshCw,
  Search,
  Star,
  Upload,
  X,
} from 'lucide-react'
import type {
  Answer,
  AnswerLink,
  Chapter,
  ChapterFrozen,
  ChapterPhoto,
  Day,
  Item,
  Library,
  Part,
  QotdEntry,
  Question,
  Section,
} from '../../data/types'
import {
  ChapterRepository,
  DayRepository,
  FormRepository,
  LibraryRepository,
  QotdRepository,
} from '../../data/repositories'
import { DAY_RATING_LABELS } from '../../core/colors'
import { formatDate } from '../../core/logicalDay'
import { formatDateForUser } from '../../core/settings'
import {
  searchArchive,
  type DaySearchResult,
  type SearchSourceKind,
} from '../../core/search'
import { getTheme } from '../../themes/registry'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { PhotoViewer, type PhotoViewerItem } from '../components/PhotoViewer'
import { ImportDialog } from '../dialogs/ImportDialog'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'

const BookViewer = lazy(() =>
  import('../book/BookViewer').then((m) => ({ default: m.BookViewer }))
)

interface ArchiveScreenProps {
  onNavigateToDay?: (date: string) => void
}

const CAROUSEL_DAY_LIMIT = 30

export const ArchiveScreen: React.FC<ArchiveScreenProps> = ({ onNavigateToDay }) => {
  const [dateFormat] = useSetting('dateFormat')
  const [isLoading, setIsLoading] = useState(true)

  const [chapters, setChapters] = useState<Chapter[]>([])
  const [frozenByChapter, setFrozenByChapter] = useState<Record<string, ChapterFrozen>>({})
  const [photosByChapter, setPhotosByChapter] = useState<Record<string, ChapterPhoto[]>>({})
  const [coverUrls, setCoverUrls] = useState<Record<string, string>>({})
  const [rawArchivePhotos, setRawArchivePhotos] = useState<
    Array<{ id: string; url: string; caption?: string; createdAt: number }>
  >([])
  const [photoViewerIndex, setPhotoViewerIndex] = useState<number | null>(null)

  const [days, setDays] = useState<Day[]>([])
  const [answers, setAnswers] = useState<Answer[]>([])
  const [answerLinks, setAnswerLinks] = useState<AnswerLink[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [questions, setQuestions] = useState<Question[]>([])
  const [parts, setParts] = useState<Part[]>([])
  const [libraries, setLibraries] = useState<Library[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [qotdEntries, setQotdEntries] = useState<QotdEntry[]>([])

  // Search controls
  const [searchQuery, setSearchQuery] = useState('')
  const [sourceFilter, setSourceFilter] = useState<SearchSourceKind>('all')
  const [exactPhrase, setExactPhrase] = useState(false)
  const [sortBy, setSortBy] = useState<'newest' | 'bestMatch'>('newest')
  const [selectedSectionId, setSelectedSectionId] = useState<string>('ALL')

  // Active modals
  const [viewerChapterId, setViewerChapterId] = useState<string | null>(null)
  const [seeAllMode, setSeeAllMode] = useState<'great' | 'awful' | null>(null)
  useBackLayer(seeAllMode !== null, () => setSeeAllMode(null), { scrollLock: true })
  const [isImportOpen, setIsImportOpen] = useState(false)
  const [pendingZipFile, setPendingZipFile] = useState<File | null>(null)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  const showToast = (msg: string) => {
    setToastMessage(msg)
    window.setTimeout(() => setToastMessage((curr) => (curr === msg ? null : curr)), 3000)
  }

  const loadData = async () => {
    setIsLoading(true)
    try {
      const chapterRepo = new ChapterRepository()
      const dayRepo = new DayRepository()
      const formRepo = new FormRepository()
      const libraryRepo = new LibraryRepository()
      const qotdRepo = new QotdRepository()

      const [allChs, allSecs, allQs, allParts, allLibs, allItems, allQotd, allDays, allAnswers, allLinks] =
        await Promise.all([
          chapterRepo.getAllChapters(),
          formRepo.getSections(),
          formRepo.getQuestions(),
          formRepo.getParts(),
          libraryRepo.getLibraries(),
          libraryRepo.getAllItems(),
          qotdRepo.getAll(),
          dayRepo.getDaysInDateRange('2000-01-01', '2099-12-31'),
          formRepo.getAllAnswers(),
          formRepo.getAllAnswerLinks(),
        ])

      setChapters(allChs)
      setSections(allSecs)
      setQuestions(allQs)
      setParts(allParts)
      setLibraries(allLibs)
      setItems(allItems)
      setQotdEntries(allQotd)
      setDays(allDays)
      setAnswers(allAnswers)
      setAnswerLinks(allLinks)

      const frozenMap: Record<string, ChapterFrozen> = {}
      const photosMap: Record<string, ChapterPhoto[]> = {}
      const nextCoverUrls: Record<string, string> = {}
      const allActivePhotos: ChapterPhoto[] = []

      await Promise.all(
        allChs.map(async (c) => {
          const isClosed = c.status === 'closed'
          const [frozen, photos] = await Promise.all([
            isClosed ? chapterRepo.getChapterFrozen(c.id) : Promise.resolve(undefined),
            chapterRepo.getChapterPhotos(c.id),
          ])
          if (frozen) frozenMap[c.id] = frozen
          photosMap[c.id] = photos
          const activePhotos = photos.filter((p) => !p.deletedAt && p.blob)
          allActivePhotos.push(...activePhotos)

          if (isClosed) {
            const coverPhoto = activePhotos.find((p) => p.isCover) || activePhotos[0]
            if (coverPhoto?.blob && typeof URL.createObjectURL === 'function') {
              nextCoverUrls[c.id] = URL.createObjectURL(coverPhoto.blob)
            }
          }
        })
      )

      allActivePhotos.sort((a, b) => (b.createdAt - a.createdAt) || (b.updatedAt - a.updatedAt))
      const nextRawPhotos =
        typeof URL.createObjectURL === 'function'
          ? allActivePhotos.map((p) => ({
              id: p.id,
              url: URL.createObjectURL(p.blob),
              caption: p.caption,
              createdAt: p.createdAt,
            }))
          : []

      setFrozenByChapter(frozenMap)
      setPhotosByChapter(photosMap)
      setCoverUrls((prev) => {
        Object.values(prev).forEach((url) => URL.revokeObjectURL(url))
        return nextCoverUrls
      })
      setRawArchivePhotos((prev) => {
        prev.forEach((item) => URL.revokeObjectURL(item.url))
        return nextRawPhotos
      })
    } catch (err) {
      console.error('Failed to load archive data:', err)
    } finally {
      setIsLoading(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [])

  useEffect(() => {
    return () => {
      Object.values(coverUrls).forEach((url) => URL.revokeObjectURL(url))
    }
  }, [coverUrls])

  useEffect(() => {
    return () => {
      rawArchivePhotos.forEach((item) => URL.revokeObjectURL(item.url))
    }
  }, [rawArchivePhotos])

  const archivePhotos: PhotoViewerItem[] = useMemo(() => {
    return rawArchivePhotos.map((item) => ({
      id: item.id,
      url: item.url,
      caption: item.caption,
      date: formatDateForUser(formatDate(new Date(item.createdAt)), { preset: dateFormat }),
    }))
  }, [rawArchivePhotos, dateFormat])

  const closedChapters = useMemo(() => {
    return chapters
      .filter((c) => c.status === 'closed')
      .sort((a, b) =>
        (b.endDate || b.plannedEndDate || '').localeCompare(a.endDate || a.plannedEndDate || '')
      )
  }, [chapters])

  const greatDays = useMemo(() => {
    return days
      .filter((d) => !d.deletedAt && d.dayRating === 5)
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [days])

  const awfulDays = useMemo(() => {
    return days
      .filter((d) => !d.deletedAt && d.dayRating === 1)
      .sort((a, b) => b.date.localeCompare(a.date))
  }, [days])

  const searchResults: DaySearchResult[] = useMemo(() => {
    if (!searchQuery.trim()) return []
    return searchArchive(
      {
        days,
        answers,
        answerLinks,
        questions,
        parts,
        libraries,
        items,
        chapters,
        qotdEntries,
      },
      {
        query: searchQuery,
        sourceKind: sourceFilter,
        exactPhrase,
        sortBy,
        sectionId: selectedSectionId !== 'ALL' ? selectedSectionId : undefined,
      }
    )
  }, [
    searchQuery,
    sourceFilter,
    exactPhrase,
    sortBy,
    selectedSectionId,
    days,
    answers,
    answerLinks,
    questions,
    parts,
    libraries,
    items,
    chapters,
    qotdEntries,
  ])

  const handleZipFileDrop = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setPendingZipFile(file)
    setIsImportOpen(true)
  }

  const renderDayMoodCard = (day: Day, variant: 'great' | 'awful', fullWidth = false) => {
    const isGreat = variant === 'great'
    return (
      <button
        key={day.date}
        type="button"
        onClick={() => {
          setSeeAllMode(null)
          onNavigateToDay?.(day.date)
        }}
        className={`${
          fullWidth ? 'w-full' : 'w-[228px] shrink-0 snap-start'
        } text-left rounded-2xl border-2 p-3.5 space-y-2 transition-transform active:scale-[0.98] ${
          isGreat
            ? 'bg-[var(--color-warn)]/12 border-[var(--color-warn)]/45 hover:border-[var(--color-warn)]'
            : 'bg-[var(--color-surface)] border-[var(--color-line)] hover:border-[var(--color-ink-soft)]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className={`inline-flex items-center gap-1 text-[11px] font-extrabold ${
              isGreat
                ? 'text-[var(--color-warn)]'
                : 'text-[var(--color-ink-soft)]'
            }`}
          >
            {isGreat ? (
              <Star size={12} fill="currentColor" aria-hidden="true" />
            ) : (
              <CloudRain size={12} aria-hidden="true" />
            )}
            <span>{DAY_RATING_LABELS[isGreat ? 5 : 1]}</span>
          </span>
          <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
            {formatDateForUser(day.date, { includeYear: false })}
          </span>
        </div>

        <h3 className="text-xs font-bold text-[var(--color-ink)] break-words">
          {day.title || formatDateForUser(day.date)}
        </h3>

        <p className="text-[11px] text-[var(--color-ink-soft)] line-clamp-2 min-h-[2rem]">
          {day.highlights?.trim() || 'Tap to read entry'}
        </p>

        <div className="flex items-center justify-end text-[10px] font-bold text-[var(--color-accent)]">
          <span>Read entry</span>
          <ChevronRight size={12} />
        </div>
      </button>
    )
  }

  const activeViewerFrozen = viewerChapterId ? frozenByChapter[viewerChapterId] : undefined
  const activeViewerPhotos = viewerChapterId ? photosByChapter[viewerChapterId] : undefined
  const isSearching = searchQuery.trim().length > 0

  return (
    <div className="space-y-4 pb-20">
      {toastMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-[var(--color-ink)] text-[var(--color-on-ink,white)] text-xs font-semibold py-1.5 px-4 rounded-full shadow-lg">
          {toastMessage}
        </div>
      )}

      {/* Top Sticky Search Bar + Import Action (No internal tabs) */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-1.5">
            <BookOpen size={17} className="text-[var(--color-accent)]" />
            <h1 className="text-base font-extrabold text-[var(--color-ink)]">Archive</h1>
          </div>

          <label className="cursor-pointer inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[11px] font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] transition-colors">
            <Upload size={12} className="text-[var(--color-accent)]" />
            <span>Import ZIP</span>
            <input type="file" accept=".zip,application/zip,application/x-zip-compressed,application/octet-stream" onChange={handleZipFileDrop} className="hidden" />
          </label>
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
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {isLoading ? (
        <div className="sticker-card p-12 text-center space-y-3">
          <RefreshCw size={24} className="mx-auto text-[var(--color-accent)] animate-spin" />
          <p className="text-xs text-[var(--color-ink-soft)]">Loading archive vault...</p>
        </div>
      ) : isSearching ? (
        /* Search Results View (replaces carousels while typing) */
        <div className="space-y-3">
          <div className="flex items-center gap-1.5 overflow-x-auto py-0.5">
            {(
              [
                { key: 'all' as const, label: 'All Sources' },
                { key: 'text' as const, label: 'Writing' },
                { key: 'library' as const, label: 'Tags' },
                { key: 'day_header' as const, label: 'Titles & Highlights' },
                { key: 'reflections' as const, label: 'QOTD & Reflections' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.key}
                type="button"
                onClick={() => setSourceFilter(chip.key)}
                className={`px-2.5 py-1 rounded-full text-[10px] font-bold shrink-0 transition-all ${
                  sourceFilter === chip.key
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                    : 'bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink-soft)]'
                }`}
              >
                {chip.label}
              </button>
            ))}
          </div>

          <div className="flex items-center justify-between text-xs px-1 text-[var(--color-ink-soft)] gap-2 flex-wrap">
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={exactPhrase}
                  onChange={(e) => setExactPhrase(e.target.checked)}
                  className="rounded text-[var(--color-accent)]"
                />
                <span className="text-[11px] font-medium">Exact phrase</span>
              </label>

              <select
                value={selectedSectionId}
                onChange={(e) => setSelectedSectionId(e.target.value)}
                aria-label="Filter by section"
                className="text-[10px] font-semibold py-0.5 px-2 rounded-lg bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)]"
              >
                <option value="ALL">All Sections</option>
                {sections.map((sec) => (
                  <option key={sec.id} value={sec.id}>
                    {sec.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1">
              <span className="text-[10px] font-bold">Sort:</span>
              <button
                type="button"
                onClick={() => setSortBy(sortBy === 'newest' ? 'bestMatch' : 'newest')}
                className="text-[11px] font-bold text-[var(--color-accent)] hover:underline"
              >
                {sortBy === 'newest' ? 'Newest first' : 'Best match'}
              </button>
            </div>
          </div>

          {searchResults.length === 0 ? (
            <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)]">
              No matching records found for &ldquo;{searchQuery}&rdquo;.
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="text-[11px] font-bold text-[var(--color-ink-soft)] px-1">
                Found matches across {searchResults.length}{' '}
                {searchResults.length === 1 ? 'entry' : 'entries'}
              </div>

              {searchResults.map((dayRes) => (
                <button
                  key={dayRes.date || `chapter_${dayRes.chapterId}`}
                  type="button"
                  onClick={() => {
                    if (dayRes.date) {
                      onNavigateToDay?.(dayRes.date)
                    } else if (dayRes.chapterId) {
                      const targetCh = chapters.find((c) => c.id === dayRes.chapterId)
                      if (targetCh?.status === 'closed') {
                        setViewerChapterId(targetCh.id)
                      } else if (targetCh?.startDate) {
                        onNavigateToDay?.(targetCh.startDate)
                      }
                    }
                  }}
                  className="w-full text-left sticker-card p-4 space-y-2 hover:border-[var(--color-accent)] transition-all group"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-bold text-[var(--color-accent)] flex items-center gap-1">
                      <Calendar size={12} />
                      {dayRes.date ? formatDateForUser(dayRes.date) : 'Chapter Reflection'}
                    </span>
                    {dayRes.dayTitle && (
                      <span className="text-xs font-semibold text-[var(--color-ink)] break-words text-right min-w-0">
                        {dayRes.dayTitle}
                      </span>
                    )}
                  </div>

                  <div className="space-y-1.5 pt-1">
                    {dayRes.hits.map((hit) => (
                      <div
                        key={hit.id}
                        className="p-2.5 rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)]/50 space-y-1 text-xs"
                      >
                        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] block">
                          {hit.sourceLabel}
                        </span>
                        <div
                          className="leading-relaxed text-[var(--color-ink)]"
                          dangerouslySetInnerHTML={{ __html: hit.highlightedSnippet }}
                        />
                      </div>
                    ))}
                  </div>

                  <div className="flex justify-end pt-1">
                    <span className="text-[10px] font-semibold text-[var(--color-accent)] flex items-center gap-0.5 group-hover:underline">
                      <span>{dayRes.date ? 'Open day entry' : 'Open storybook'}</span>
                      <ChevronRight size={12} />
                    </span>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* Three Horizontal Carousels */
        <div className="space-y-6">
          {/* Carousel 1: Storybooks (Book Covers) */}
          <section className="space-y-2.5" aria-label="Storybook covers carousel">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)]">
                Storybooks ({closedChapters.length})
              </h2>
            </div>

            {closedChapters.length === 0 ? (
              <div className="sticker-card p-6 text-center space-y-2">
                <FolderArchive size={28} className="mx-auto text-[var(--color-ink-soft)] opacity-50" />
                <p className="text-xs font-bold text-[var(--color-ink)]">No closed storybooks yet</p>
                <p className="text-[11px] text-[var(--color-ink-soft)] max-w-xs mx-auto">
                  Finished chapters live here as themed books, or import a Chapter ZIP to restore one.
                </p>
              </div>
            ) : (
              <div className="flex gap-3 overflow-x-auto pb-2 snap-x">
                {closedChapters.map((ch) => {
                  const theme = getTheme(ch.bookThemeId || ch.themeId)
                  const skin = theme.book
                  const coverUrl = coverUrls[ch.id]
                  return (
                    <button
                      key={ch.id}
                      type="button"
                      onClick={() => setViewerChapterId(ch.id)}
                      aria-label={`Open Storybook: ${ch.title || 'Chapter'}`}
                      className="w-[158px] h-[222px] shrink-0 snap-start rounded-r-2xl rounded-l-md overflow-hidden relative text-left flex flex-col justify-between p-3.5 shadow-lg border border-black/15 motion-safe:hover:-translate-y-1 transition-transform active:scale-[0.98]"
                      style={{
                        backgroundColor: skin?.coverGradients?.[0] || theme.tokens.color.accent,
                        backgroundImage: skin
                          ? `${skin.coverPatternCss}, linear-gradient(135deg, ${skin.coverGradients[0]}, ${skin.coverGradients[1]})`
                          : undefined,
                        backgroundSize: skin?.coverPatternSize
                          ? `${skin.coverPatternSize}, 100% 100%`
                          : undefined,
                        color: skin?.coverInk || 'var(--color-on-ink)',
                        borderLeft: `6px solid ${skin?.spineColor || theme.tokens.color.ink}`,
                        fontFamily: skin?.fontTitle || theme.tokens.type.fontDisplay,
                      }}
                    >
                      <div className="space-y-1 relative z-10">
                        <span className="text-[9px] font-extrabold uppercase tracking-wider opacity-80 block">
                          {theme.name}
                        </span>
                        <h3 className="text-sm font-extrabold leading-snug line-clamp-2">
                          {ch.title || 'Untitled Chapter'}
                        </h3>
                      </div>

                      {coverUrl && (
                        <div className="w-full h-20 rounded-lg overflow-hidden border border-[var(--color-line)]/60 my-1 shrink-0">
                          <img
                            src={coverUrl}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        </div>
                      )}

                      <div className="space-y-0.5 relative z-10">
                        {ch.openingQuote?.text && (
                          <p className="text-[10px] italic opacity-85 line-clamp-2">
                            &ldquo;{ch.openingQuote.text}&rdquo;
                          </p>
                        )}
                        <span className="text-[9px] font-semibold opacity-75 block">
                          {formatDateForUser(ch.startDate, { includeYear: false })} –{' '}
                          {formatDateForUser(ch.endDate || ch.plannedEndDate, {
                            includeYear: false,
                          })}
                        </span>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}
          </section>

          {/* Carousel 2: Good Days (Rated Great) */}
          <section className="space-y-2.5" aria-label="Great days carousel">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-warn)] inline-flex items-center gap-1.5">
                <Star size={13} fill="currentColor" aria-hidden="true" />
                <span>Great Days ({greatDays.length})</span>
              </h2>
              {greatDays.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSeeAllMode('great')}
                  className="text-[11px] font-bold text-[var(--color-accent)] hover:underline"
                >
                  See all
                </button>
              )}
            </div>

            {greatDays.length === 0 ? (
              <div className="sticker-card p-4 text-xs text-[var(--color-ink-soft)]">
                No days rated Great yet.
              </div>
            ) : (
              <div className="flex gap-2.5 overflow-x-auto pb-2 snap-x">
                {greatDays.slice(0, CAROUSEL_DAY_LIMIT).map((d) => renderDayMoodCard(d, 'great'))}
              </div>
            )}
          </section>

          {/* Carousel 3: Bad Days (Rated Awful) */}
          <section className="space-y-2.5" aria-label="Awful days carousel">
            <div className="flex items-center justify-between px-0.5">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)] inline-flex items-center gap-1.5">
                <CloudRain size={13} aria-hidden="true" />
                <span>Tough Days ({awfulDays.length})</span>
              </h2>
              {awfulDays.length > 0 && (
                <button
                  type="button"
                  onClick={() => setSeeAllMode('awful')}
                  className="text-[11px] font-bold text-[var(--color-accent)] hover:underline"
                >
                  See all
                </button>
              )}
            </div>

            {awfulDays.length === 0 ? (
              <div className="sticker-card p-4 text-xs text-[var(--color-ink-soft)]">
                No days rated Awful logged.
              </div>
            ) : (
              <div className="flex gap-2.5 overflow-x-auto pb-2 snap-x">
                {awfulDays.slice(0, CAROUSEL_DAY_LIMIT).map((d) => renderDayMoodCard(d, 'awful'))}
              </div>
            )}
          </section>

          {/* Carousel 4: Chapter Photos (newest first, hidden when empty) */}
          {archivePhotos.length > 0 && (
            <section className="space-y-2.5" aria-label="Photos carousel">
              <div className="flex items-center justify-between px-0.5">
                <h2 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)] inline-flex items-center gap-1.5">
                  <ImageIcon size={13} aria-hidden="true" />
                  <span>Photos ({archivePhotos.length})</span>
                </h2>
              </div>

              <div className="flex gap-2.5 overflow-x-auto pb-2 snap-x">
                {archivePhotos.map((photo, index) => (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => setPhotoViewerIndex(index)}
                    aria-label={
                      photo.caption
                        ? `Open photo: ${photo.caption}`
                        : `Open photo from ${photo.date ?? 'archive'}`
                    }
                    className="snap-start shrink-0 w-[132px] text-left rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-surface)] overflow-hidden hover:border-[var(--color-accent)] transition-colors"
                  >
                    <div className="w-full h-[132px] bg-[var(--color-bg)] overflow-hidden">
                      <img
                        src={photo.url}
                        alt={photo.caption || `Chapter photo ${index + 1}`}
                        className="w-full h-full object-cover"
                      />
                    </div>
                    <div className="p-2 space-y-0.5">
                      {photo.date && (
                        <p className="text-[10px] font-bold text-[var(--color-accent)] truncate">
                          {photo.date}
                        </p>
                      )}
                      {photo.caption && (
                        <p className="text-[11px] text-[var(--color-ink)] line-clamp-1">
                          {photo.caption}
                        </p>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      )}

      <PhotoViewer
        isOpen={photoViewerIndex !== null}
        photos={archivePhotos}
        initialIndex={photoViewerIndex ?? 0}
        onClose={() => setPhotoViewerIndex(null)}
      />

      {/* Book Viewer opened directly from Archive book cover */}
      {viewerChapterId && (
        <ErrorBoundary compact fallbackLabel="Unable to open Storybook viewer">
          <Suspense fallback={null}>
            <BookViewer
              chapterId={viewerChapterId}
              frozen={activeViewerFrozen}
              frozenPhotos={activeViewerPhotos}
              onClose={() => setViewerChapterId(null)}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* See All Good / Bad Days List Modal */}
      {seeAllMode && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/65 backdrop-blur-xs p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-label={seeAllMode === 'great' ? 'All Great days' : 'All Tough days'}
        >
          <div className="w-full max-w-md max-h-[85vh] bg-[var(--color-surface)] rounded-t-3xl sm:rounded-3xl border-2 border-[var(--color-line)] flex flex-col overflow-hidden shadow-2xl">
            <header className="px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between">
              <div className="flex items-center gap-1.5 font-extrabold text-sm text-[var(--color-ink)]">
                {seeAllMode === 'great' ? (
                  <>
                    <Star size={15} className="text-[var(--color-warn)]" fill="currentColor" />
                    <span>All Great Days ({greatDays.length})</span>
                  </>
                ) : (
                  <>
                    <CloudRain size={15} className="text-[var(--color-ink-soft)]" />
                    <span>All Tough Days ({awfulDays.length})</span>
                  </>
                )}
              </div>
              <button
                type="button"
                data-icon-id="modal_close"
                onClick={() => setSeeAllMode(null)}
                aria-label="Close list"
                className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-surface)]"
              >
                <X size={18} />
              </button>
            </header>

            <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
              {(seeAllMode === 'great' ? greatDays : awfulDays).map((day) =>
                renderDayMoodCard(day, seeAllMode, true)
              )}
            </div>
          </div>
        </div>
      )}

      {isImportOpen && (
        <ImportDialog
          isOpen={true}
          initialFile={pendingZipFile}
          onClose={() => {
            setIsImportOpen(false)
            setPendingZipFile(null)
          }}
          onSuccess={() => {
            setIsImportOpen(false)
            setPendingZipFile(null)
            showToast('Chapter archive imported!')
            void loadData()
          }}
        />
      )}
    </div>
  )
}
