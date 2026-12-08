import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  ChevronLeft,
  ChevronRight,
  Download,
  Maximize2,
  Minimize2,
  Printer,
  Sparkles,
} from 'lucide-react'
import {
  BookPickRepository,
  ChapterRepository,
  DayRepository,
  FormRepository,
  InsightRepository,
  LibraryRepository,
  QotdRepository,
} from '../../data/repositories'
import type { ChapterFrozen, ChapterPhoto } from '../../data/types'
import { getIconAriaLabel } from '../../core/iconRegistry'
import {
  assembleBookFromFrozen,
  assembleBookFromLive,
  type AssembledBook,
  type BookRenderedPage,
} from '../../core/book'
import type { ChartDatasetInput } from '../../core/charts/compiler'
import { getDayBoundaryMinutes } from '../../core/sessions'
import { loadAppSettings } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'
import { BookExportActions } from './BookExportActions'
import { BookPageContent } from './BookPageContent'

interface BookViewerProps {
  chapterId: string
  frozen?: ChapterFrozen
  frozenPhotos?: ChapterPhoto[]
  initialMode?: 'web' | 'print'
  onClose: () => void
}

interface BookViewSlot {
  left?: BookRenderedPage
  right?: BookRenderedPage
  single?: BookRenderedPage
  label: string
}

interface BookTurnOverlay {
  page: BookRenderedPage
  direction: 'next' | 'prev'
  isSpread: boolean
  key: number
}

export const BookViewer: React.FC<BookViewerProps> = ({
  chapterId,
  frozen,
  frozenPhotos,
  initialMode = 'web',
  onClose,
}) => {
  const stageRef = useRef<HTMLDivElement>(null)
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null)
  useBackLayer(true, onClose, { scrollLock: true })

  const [loading, setLoading] = useState(true)
  const [mode, setMode] = useState<'web' | 'print'>(initialMode)
  const [assembled, setAssembled] = useState<AssembledBook | null>(null)
  const [chartDataset, setChartDataset] = useState<ChartDatasetInput | undefined>(undefined)

  const [viewIndex, setViewIndex] = useState(0)
  const [turnDir, setTurnDir] = useState<'none' | 'next' | 'prev'>('none')
  const [turnTick, setTurnTick] = useState(0)
  const [turnOverlay, setTurnOverlay] = useState<BookTurnOverlay | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)
  const [exportOpen, setExportOpen] = useState(false)

  const [isWideSpread, setIsWideSpread] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.innerWidth >= 720 || window.innerWidth > window.innerHeight
      : false
  )

  const osReducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  )
  const reducedMotion = mode === 'print' || osReducedMotion

  // Track responsive portrait (1-page) vs landscape/wide (2-page spread)
  useEffect(() => {
    const updateLayout = () => {
      setIsWideSpread(window.innerWidth >= 720 || window.innerWidth > window.innerHeight)
    }
    window.addEventListener('resize', updateLayout)
    window.addEventListener('orientationchange', updateLayout)
    return () => {
      window.removeEventListener('resize', updateLayout)
      window.removeEventListener('orientationchange', updateLayout)
    }
  }, [])

  // Exit fullscreen & orientation lock smoothly on unmount
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement))
    }
    document.addEventListener('fullscreenchange', onFsChange)
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange)
      try {
        const ori = window.screen?.orientation as { unlock?: () => void } | undefined
        ori?.unlock?.()
      } catch {
        // Ignore unsupported Orientation API
      }
      if (document.fullscreenElement) {
        document.exitFullscreen().catch(() => {})
      }
    }
  }, [])

  const loadBook = useCallback(async () => {
    setLoading(true)
    try {
      const chapterRepo = new ChapterRepository()
      if (frozen) {
        const photos = frozenPhotos ?? (await chapterRepo.getChapterPhotos(chapterId))
        const book = assembleBookFromFrozen(frozen, photos)
        setAssembled(book)
        setChartDataset(undefined)
        return
      }

      const dayRepo = new DayRepository()
      const formRepo = new FormRepository()
      const libRepo = new LibraryRepository()
      const qotdRepo = new QotdRepository()
      const insightRepo = new InsightRepository()
      const pickRepo = new BookPickRepository()

      const [
        chapter,
        settings,
        days,
        answers,
        answerLinks,
        sections,
        questions,
        parts,
        libraries,
        items,
        qotdEntries,
        runs,
        picks,
        photos,
      ] = await Promise.all([
        chapterRepo.getChapterById(chapterId),
        loadAppSettings(),
        dayRepo.getAllDays(),
        dayRepo.getAllAnswers(),
        formRepo.getAllAnswerLinks(),
        formRepo.getSections(),
        formRepo.getQuestions(),
        formRepo.getParts(),
        libRepo.getLibraries(),
        libRepo.getAllItems(),
        qotdRepo.getAll(),
        insightRepo.getAllRuns(),
        pickRepo.getByChapter(chapterId),
        chapterRepo.getChapterPhotos(chapterId),
      ])

      if (!chapter) return
      const latestRun = runs[0]
      const insights = latestRun ? await insightRepo.getInsightsForRun(latestRun.id) : []

      const endDate = chapter.endDate || chapter.plannedEndDate
      const dayBoundaryMinutes = getDayBoundaryMinutes(
        settings.formWindowStart,
        settings.formWindowEnd
      )
      setChartDataset({
        chapterStartDate: chapter.startDate,
        chapterEndDate: endDate,
        days,
        answers,
        answerLinks,
        sections,
        questions,
        parts,
        libraries,
        items,
        dayBoundaryMinutes,
        timeFormat: settings.timeFormat,
      })

      const book = assembleBookFromLive({
        chapter,
        days,
        answers,
        sections,
        questions,
        parts,
        libraries,
        items,
        qotdEntries,
        insights,
        picks,
        photos,
        dayIdentifiers: settings.dayIdentifiers,
        dayBoundaryMinutes,
      })
      setAssembled(book)
    } finally {
      setLoading(false)
    }
  }, [chapterId, frozen, frozenPhotos])

  useEffect(() => {
    void loadBook()
  }, [loadBook])

  // Build views list (1 page per view in portrait; 2-page spread in landscape with paired best_worst spreads)
  const views: BookViewSlot[] = useMemo(() => {
    if (!assembled) return []
    const pages = assembled.pages
    if (!isWideSpread) {
      return pages.map((p) => ({
        single: p,
        label:
          p.section === 'cover'
            ? 'Cover'
            : p.section === 'back_cover'
              ? 'Back cover'
              : mode === 'print'
                ? `Sheet ${p.pageNumber}`
                : `Page ${p.pageNumber}`,
      }))
    }

    const slots: BookViewSlot[] = []
    if (pages[0]) {
      slots.push({ single: pages[0], label: 'Cover' })
    }
    const inner = pages.filter((p) => p.section !== 'cover' && p.section !== 'back_cover')
    let i = 0
    while (i < inner.length) {
      const l = inner[i]
      const next = inner[i + 1]
      // Guarantee two-page best_worst curve aligns across left + right pages
      if (l.section !== 'best_worst' && next?.section === 'best_worst') {
        slots.push({
          left: l,
          right: undefined,
          label: mode === 'print' ? `Sheet ${l.pageNumber}` : `Page ${l.pageNumber}`,
        })
        i += 1
        continue
      }
      slots.push({
        left: l,
        right: next,
        label: next
          ? `${mode === 'print' ? 'Sheets' : 'Pages'} ${l.pageNumber}–${next.pageNumber}`
          : `${mode === 'print' ? 'Sheet' : 'Page'} ${l.pageNumber}`,
      })
      i += next ? 2 : 1
    }
    const back = pages[pages.length - 1]
    if (back && back.section === 'back_cover') {
      slots.push({ single: back, label: 'Back cover' })
    }
    return slots
  }, [assembled, isWideSpread, mode])

  // Clamp index cleanly if toggling portrait <-> landscape
  useEffect(() => {
    if (views.length > 0 && viewIndex >= views.length) {
      setViewIndex(views.length - 1)
    }
  }, [views.length, viewIndex])

  const goToView = useCallback(
    (nextIdx: number) => {
      if (nextIdx < 0 || nextIdx >= views.length || nextIdx === viewIndex) return
      const direction = nextIdx > viewIndex ? 'next' : 'prev'
      const current = views[viewIndex]
      const target = views[nextIdx]
      const page =
        direction === 'next'
          ? current?.right || current?.single
          : current?.left || current?.single
      const key = turnTick + 1
      setTurnDir(direction)
      setTurnTick(key)
      setTurnOverlay(
        page
          ? {
              page,
              direction,
              isSpread: Boolean(
                current?.left || current?.right || target?.left || target?.right
              ),
              key,
            }
          : null
      )
      setViewIndex(nextIdx)
    },
    [turnTick, viewIndex, views]
  )

  const jumpToPageIndex = useCallback(
    (pageIndex: number) => {
      if (!assembled) return
      const targetPage = assembled.pages[pageIndex]
      if (!targetPage) return
      const slotIdx = views.findIndex(
        (v) =>
          v.single?.id === targetPage.id ||
          v.left?.id === targetPage.id ||
          v.right?.id === targetPage.id
      )
      if (slotIdx >= 0) {
        goToView(slotIdx)
      }
    },
    [assembled, goToView, views]
  )

  // Keyboard navigation
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowRight') {
        goToView(viewIndex + 1)
      } else if (e.key === 'ArrowLeft') {
        goToView(viewIndex - 1)
      } else if (e.key === 'Escape') {
        onClose()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [goToView, onClose, viewIndex])

  const handleToggleFullscreenLandscape = async () => {
    const el = stageRef.current || document.documentElement
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen?.()
        const ori = window.screen?.orientation as
          | { lock?: (mode: string) => Promise<void> }
          | undefined
        await ori?.lock?.('landscape').catch(() => {})
      } else {
        const ori = window.screen?.orientation as { unlock?: () => void } | undefined
        ori?.unlock?.()
        await document.exitFullscreen?.()
      }
    } catch {
      // Orientation / Fullscreen not available on all browsers
    }
  }

  const activeSlot = views[viewIndex]
  return (
    <div
      ref={stageRef}
      role="dialog"
      aria-modal="true"
      aria-label="Storybook viewer"
      data-view-mode={mode}
      className="fixed inset-0 z-50 flex flex-col text-[var(--color-ink)] bg-[var(--color-bg)] select-none overflow-hidden"
    >
      {/* Top Bar */}
      <header className="px-3 py-2.5 pt-[calc(0.625rem+env(safe-area-inset-top))] bg-[var(--color-surface)]/95 backdrop-blur-md border-b border-[var(--color-line)] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close storybook"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] text-xs font-semibold transition-colors"
        >
          <ArrowLeft size={15} />
          <span>Close</span>
        </button>

        <div className="min-w-0 flex-1 text-center">
          <p className="text-xs font-bold break-words leading-snug">{assembled?.title || 'Storybook'}</p>
          <p className="text-[10px] text-[var(--color-ink-soft)]">
            {activeSlot?.label || 'Loading'} · {mode === 'print' ? 'Fixed print sheet' : isWideSpread ? '2-page spread' : '1-page view'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <div
            role="group"
            aria-label="Storybook layout mode"
            className="inline-flex items-center rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] p-0.5 text-[11px] font-bold"
          >
            <button
              type="button"
              onClick={() => {
                setMode('web')
                setTurnOverlay(null)
              }}
              aria-pressed={mode === 'web'}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md transition-colors ${
                mode === 'web'
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                  : 'text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
              }`}
            >
              <Sparkles size={11} />
              <span>Web</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('print')
                setTurnOverlay(null)
              }}
              aria-pressed={mode === 'print'}
              className={`inline-flex items-center gap-1 px-2 py-1 rounded-md transition-colors ${
                mode === 'print'
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                  : 'text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
              }`}
            >
              <Printer size={11} />
              <span>Print</span>
            </button>
          </div>

          {frozen && (
            <button
              type="button"
              data-icon-id="book_export"
              onClick={() => setExportOpen((prev) => !prev)}
              aria-label={getIconAriaLabel('book_export')}
              aria-expanded={exportOpen}
              className="p-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] transition-colors"
            >
              <Download size={15} />
            </button>
          )}

          <button
            type="button"
            data-icon-id="book_fullscreen"
            onClick={() => void handleToggleFullscreenLandscape()}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen landscape'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen landscape'}
            className="p-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] transition-colors"
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </header>

      {frozen && exportOpen && (
        <div className="px-4 py-2.5 bg-[var(--color-surface)] border-b border-[var(--color-line)] shrink-0">
          <div className="max-w-md mx-auto">
            <BookExportActions chapterId={chapterId} compact />
          </div>
        </div>
      )}

      {/* Book Stage (only renders active view slot; edge tap & swipe turn pages) */}
      <div
        className="flex-1 flex items-center justify-center p-3 sm:p-6 book-stage-perspective relative overflow-hidden"
        onPointerDown={(e) => {
          pointerStartRef.current = { x: e.clientX, y: e.clientY }
        }}
        onPointerUp={(e) => {
          const start = pointerStartRef.current
          pointerStartRef.current = null
          if (!start) return
          const dx = e.clientX - start.x
          const dy = e.clientY - start.y
          if (Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(dy) * 1.2) {
            if (dx < 0) goToView(viewIndex + 1)
            else goToView(viewIndex - 1)
          }
        }}
      >
        {/* Left & Right edge flip buttons */}
        <button
          type="button"
          data-icon-id="book_prev_page"
          disabled={viewIndex <= 0}
          onClick={() => goToView(viewIndex - 1)}
          aria-label={getIconAriaLabel('book_prev_page')}
          className="hidden sm:flex items-center justify-center w-9 h-9 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] hover:border-[var(--color-accent)] disabled:opacity-25 mr-2 shrink-0 transition-colors"
        >
          <ChevronLeft size={18} />
        </button>

        {loading || !assembled || !activeSlot ? (
          <div className="text-xs text-[var(--color-ink-soft)]">Binding pages...</div>
        ) : (
          <div
            key={`${viewIndex}-${turnTick}`}
            onAnimationEnd={(event) => {
              if (event.currentTarget === event.target) setTurnDir('none')
            }}
            className={`relative flex items-center justify-center ${
              reducedMotion && turnDir !== 'none' ? 'book-crossfade-turn' : ''
            }`}
          >
            {activeSlot.single ? (
              <div
                className={`w-[310px] sm:w-[340px] h-[440px] sm:h-[480px] overflow-hidden relative ${
                  mode === 'print'
                    ? 'rounded-sm border border-[var(--color-line)] shadow-lg'
                    : 'rounded-2xl shadow-[0_24px_60px_rgba(0,0,0,0.45)]'
                }`}
              >
                <BookPageContent
                  page={activeSlot.single}
                  theme={assembled.theme}
                  chartDataset={chartDataset}
                  reducedMotion={reducedMotion}
                  interactive={mode === 'web'}
                  isPrintMode={mode === 'print'}
                  onNavigateToPageIndex={jumpToPageIndex}
                />
              </div>
            ) : (
              /* Two-page Book Spread with realistic center spine seam */
              <div
                className={`flex items-stretch overflow-hidden relative ${
                  mode === 'print'
                    ? 'rounded-sm border border-[var(--color-line)] shadow-lg'
                    : 'rounded-2xl shadow-[0_26px_65px_rgba(0,0,0,0.45)]'
                }`}
              >
                <div className="w-[300px] lg:w-[340px] h-[430px] lg:h-[470px] relative overflow-hidden">
                  {activeSlot.left && (
                    <BookPageContent
                      page={activeSlot.left}
                      theme={assembled.theme}
                      chartDataset={chartDataset}
                      reducedMotion={reducedMotion}
                      interactive={mode === 'web'}
                      isPrintMode={mode === 'print'}
                      onNavigateToPageIndex={jumpToPageIndex}
                    />
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute right-0 top-0 bottom-0 w-6 bg-gradient-to-l from-black/20 to-transparent"
                  />
                </div>

                <div
                  aria-hidden="true"
                  className="w-1 bg-black/35 shrink-0"
                />

                <div className="w-[300px] lg:w-[340px] h-[430px] lg:h-[470px] relative overflow-hidden">
                  {activeSlot.right ? (
                    <BookPageContent
                      page={activeSlot.right}
                      theme={assembled.theme}
                      chartDataset={chartDataset}
                      reducedMotion={reducedMotion}
                      interactive={mode === 'web'}
                      isPrintMode={mode === 'print'}
                      onNavigateToPageIndex={jumpToPageIndex}
                    />
                  ) : (
                    <div
                      className="h-full w-full flex items-center justify-center text-[11px] opacity-40"
                      style={{
                        backgroundColor: assembled.theme.book?.pageBg,
                        color: assembled.theme.tokens.color.inkSoft,
                      }}
                    >
                      End of chapter
                    </div>
                  )}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute left-0 top-0 bottom-0 w-6 bg-gradient-to-r from-black/20 to-transparent"
                  />
                </div>
              </div>
            )}

            {turnOverlay && !reducedMotion && (
              <div
                key={turnOverlay.key}
                aria-hidden="true"
                onAnimationEnd={(event) => {
                  if (event.currentTarget !== event.target) return
                  setTurnOverlay((current) =>
                    current?.key === turnOverlay.key ? null : current
                  )
                  setTurnDir('none')
                }}
                className={`book-page-leaf ${
                  turnOverlay.direction === 'next'
                    ? 'book-page-leaf-next'
                    : 'book-page-leaf-prev'
                }`}
                style={{ width: turnOverlay.isSpread ? '50%' : '100%' }}
              >
                <BookPageContent
                  page={turnOverlay.page}
                  theme={assembled.theme}
                  chartDataset={chartDataset}
                  reducedMotion={reducedMotion}
                />
              </div>
            )}

            {/* Mobile Edge Tap Flip Zones */}
            <button
              type="button"
              disabled={viewIndex <= 0}
              onClick={() => goToView(viewIndex - 1)}
              aria-label="Tap left edge for previous page"
              className="sm:hidden absolute left-0 top-0 bottom-0 w-10 z-20 opacity-0 cursor-pointer disabled:pointer-events-none"
            />
            <button
              type="button"
              disabled={viewIndex >= views.length - 1}
              onClick={() => goToView(viewIndex + 1)}
              aria-label="Tap right edge for next page"
              className="sm:hidden absolute right-0 top-0 bottom-0 w-10 z-20 opacity-0 cursor-pointer disabled:pointer-events-none"
            />
          </div>
        )}

        <button
          type="button"
          data-icon-id="book_next_page"
          disabled={viewIndex >= views.length - 1}
          onClick={() => goToView(viewIndex + 1)}
          aria-label={getIconAriaLabel('book_next_page')}
          className="hidden sm:flex items-center justify-center w-9 h-9 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] hover:border-[var(--color-accent)] disabled:opacity-25 ml-2 shrink-0 transition-colors"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      {/* Bottom Slider & Edge Controls */}
      <footer className="px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] bg-[var(--color-surface)]/95 backdrop-blur-md border-t border-[var(--color-line)] flex items-center gap-3 shrink-0">
        <button
          type="button"
          data-icon-id="book_prev_spread"
          disabled={viewIndex <= 0}
          onClick={() => goToView(viewIndex - 1)}
          aria-label={getIconAriaLabel('book_prev_spread')}
          className="p-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] disabled:opacity-25"
        >
          <ChevronLeft size={16} />
        </button>

        <input
          type="range"
          aria-label="Book page slider"
          min={0}
          max={Math.max(0, views.length - 1)}
          value={viewIndex}
          onChange={(e) => goToView(Number(e.target.value))}
          className="flex-1 accent-[var(--color-accent)] cursor-pointer"
        />

        <span className="text-[11px] font-semibold text-[var(--color-ink-soft)] min-w-[78px] text-center">
          {views.length > 0 ? `${viewIndex + 1} / ${views.length}` : '0 / 0'}
        </span>

        <button
          type="button"
          data-icon-id="book_next_spread"
          disabled={viewIndex >= views.length - 1}
          onClick={() => goToView(viewIndex + 1)}
          aria-label={getIconAriaLabel('book_next_spread')}
          className="p-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] disabled:opacity-25"
        >
          <ChevronRight size={16} />
        </button>
      </footer>
    </div>
  )
}
