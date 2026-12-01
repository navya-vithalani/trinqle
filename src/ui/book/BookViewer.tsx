import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, Maximize2, Minimize2, Palette } from 'lucide-react'
import {
  BookPickRepository,
  ChapterRepository,
  DayRepository,
  FormRepository,
  InsightRepository,
  LibraryRepository,
  QotdRepository,
} from '../../data/repositories'
import type { Chapter, ChapterFrozen, ChapterPhoto } from '../../data/types'
import {
  assembleBookFromFrozen,
  assembleBookFromLive,
  type AssembledBook,
  type BookRenderedPage,
} from '../../core/book'
import type { ChartDatasetInput } from '../../core/charts/compiler'
import { getAllThemes } from '../../themes/registry'
import { loadAppSettings } from '../../core/settings'
import { BookPageContent } from './BookPageContent'

interface BookViewerProps {
  chapterId: string
  frozen?: ChapterFrozen
  frozenPhotos?: ChapterPhoto[]
  initialThemeId?: string
  onClose: () => void
  onThemeSaved?: (themeId: string) => void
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
  initialThemeId,
  onClose,
  onThemeSaved,
}) => {
  const stageRef = useRef<HTMLDivElement>(null)
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null)

  const [loading, setLoading] = useState(true)
  const [liveChapter, setLiveChapter] = useState<Chapter | null>(null)
  const [assembled, setAssembled] = useState<AssembledBook | null>(null)
  const [chartDataset, setChartDataset] = useState<ChartDatasetInput | undefined>(undefined)
  const [selectedThemeId, setSelectedThemeId] = useState<string>(initialThemeId || '')

  const [viewIndex, setViewIndex] = useState(0)
  const [turnDir, setTurnDir] = useState<'none' | 'next' | 'prev'>('none')
  const [turnTick, setTurnTick] = useState(0)
  const [turnOverlay, setTurnOverlay] = useState<BookTurnOverlay | null>(null)
  const [isFullscreen, setIsFullscreen] = useState(false)

  const [isWideSpread, setIsWideSpread] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.innerWidth >= 720 || window.innerWidth > window.innerHeight
      : false
  )

  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  )

  const allThemes = useMemo(() => getAllThemes(), [])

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

  const loadBook = useCallback(
    async (overrideTheme?: string) => {
      setLoading(true)
      try {
        const chapterRepo = new ChapterRepository()
        if (frozen) {
          const photos = frozenPhotos ?? (await chapterRepo.getChapterPhotos(chapterId))
          const book = assembleBookFromFrozen(
            frozen,
            photos,
            overrideTheme || selectedThemeId || undefined
          )
          setAssembled(book)
          setSelectedThemeId((prev) => prev || frozen.bookThemeId || frozen.themeId)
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
        setLiveChapter(chapter)
        const latestRun = runs[0]
        const insights = latestRun ? await insightRepo.getInsightsForRun(latestRun.id) : []
        const themeToUse =
          overrideTheme || selectedThemeId || chapter.bookThemeId || chapter.themeId
        setSelectedThemeId((prev) => prev || themeToUse)

        const endDate = chapter.endDate || chapter.plannedEndDate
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
          dayBoundaryMinutes: 180,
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
          overrideThemeId: themeToUse,
        })
        setAssembled(book)
      } finally {
        setLoading(false)
      }
    },
    [chapterId, frozen, frozenPhotos, selectedThemeId]
  )

  useEffect(() => {
    void loadBook()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapterId, frozen])

  // Build views list (1 page per view in portrait; 2-page spread in landscape)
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
              : `Page ${p.pageNumber}`,
      }))
    }

    // Two-page spread grouping: Cover alone -> paired inner spreads -> Back cover alone
    const slots: BookViewSlot[] = []
    if (pages[0]) {
      slots.push({ single: pages[0], label: 'Cover' })
    }
    const inner = pages.filter((p) => p.section !== 'cover' && p.section !== 'back_cover')
    for (let i = 0; i < inner.length; i += 2) {
      const l = inner[i]
      const r = inner[i + 1]
      slots.push({
        left: l,
        right: r,
        label: r ? `Pages ${l.pageNumber}–${r.pageNumber}` : `Page ${l.pageNumber}`,
      })
    }
    const back = pages[pages.length - 1]
    if (back && back.section === 'back_cover') {
      slots.push({ single: back, label: 'Back cover' })
    }
    return slots
  }, [assembled, isWideSpread])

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

  const handleChangeBookTheme = async (nextThemeId: string) => {
    setSelectedThemeId(nextThemeId)
    if (liveChapter && liveChapter.status === 'open') {
      const repo = new ChapterRepository()
      const updated = await repo.updateChapter({
        ...liveChapter,
        bookThemeId: nextThemeId,
      })
      setLiveChapter(updated)
      onThemeSaved?.(nextThemeId)
    }
    await loadBook(nextThemeId)
  }

  const activeSlot = views[viewIndex]
  return (
    <div
      ref={stageRef}
      role="dialog"
      aria-modal="true"
      aria-label="Storybook viewer"
      className="fixed inset-0 z-50 flex flex-col bg-neutral-950 text-white select-none overflow-hidden"
    >
      {/* Top Bar */}
      <header className="px-3 py-2.5 bg-black/55 backdrop-blur-md border-b border-white/10 flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={onClose}
          aria-label="Close storybook"
          className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-semibold transition-colors"
        >
          <ArrowLeft size={15} />
          <span>Close</span>
        </button>

        <div className="min-w-0 text-center">
          <p className="text-xs font-bold truncate">{assembled?.title || 'Storybook'}</p>
          <p className="text-[10px] text-white/65">
            {activeSlot?.label || 'Loading'} · {isWideSpread ? '2-page spread' : '1-page view'}
          </p>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {!frozen && (
            <label className="inline-flex items-center gap-1 bg-white/10 rounded-lg px-2 py-1 text-[11px]">
              <Palette size={12} className="text-white/80 shrink-0" />
              <select
                aria-label="Book theme"
                value={selectedThemeId}
                onChange={(e) => void handleChangeBookTheme(e.target.value)}
                className="bg-transparent text-white text-[11px] font-semibold focus:outline-none max-w-[95px] truncate"
              >
                {allThemes.map((t) => (
                  <option key={t.id} value={t.id} className="text-neutral-900">
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          <button
            type="button"
            onClick={() => void handleToggleFullscreenLandscape()}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen landscape'}
            title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen landscape'}
            className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 transition-colors"
          >
            {isFullscreen ? <Minimize2 size={15} /> : <Maximize2 size={15} />}
          </button>
        </div>
      </header>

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
          disabled={viewIndex <= 0}
          onClick={() => goToView(viewIndex - 1)}
          aria-label="Previous page"
          className="hidden sm:flex items-center justify-center w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-25 mr-2 shrink-0 transition-colors"
        >
          <ChevronLeft size={18} />
        </button>

        {loading || !assembled || !activeSlot ? (
          <div className="text-xs text-white/70">Binding pages...</div>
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
              <div className="w-[310px] sm:w-[340px] h-[440px] sm:h-[480px] rounded-2xl overflow-hidden shadow-[0_24px_60px_rgba(0,0,0,0.65)] relative">
                <BookPageContent
                  page={activeSlot.single}
                  theme={assembled.theme}
                  chartDataset={chartDataset}
                  reducedMotion={reducedMotion}
                />
              </div>
            ) : (
              /* Two-page Book Spread with realistic center spine seam */
              <div className="flex items-stretch rounded-2xl overflow-hidden shadow-[0_26px_65px_rgba(0,0,0,0.7)] relative">
                <div className="w-[300px] lg:w-[340px] h-[430px] lg:h-[470px] relative overflow-hidden">
                  {activeSlot.left && (
                    <BookPageContent
                      page={activeSlot.left}
                      theme={assembled.theme}
                      chartDataset={chartDataset}
                      reducedMotion={reducedMotion}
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
          disabled={viewIndex >= views.length - 1}
          onClick={() => goToView(viewIndex + 1)}
          aria-label="Next page"
          className="hidden sm:flex items-center justify-center w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 disabled:opacity-25 ml-2 shrink-0 transition-colors"
        >
          <ChevronRight size={18} />
        </button>
      </div>

      {/* Bottom Slider & Edge Controls */}
      <footer className="px-4 py-3 bg-black/55 backdrop-blur-md border-t border-white/10 flex items-center gap-3 shrink-0">
        <button
          type="button"
          disabled={viewIndex <= 0}
          onClick={() => goToView(viewIndex - 1)}
          aria-label="Prev spread"
          className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-25"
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
          className="flex-1 accent-white cursor-pointer"
        />

        <span className="text-[11px] font-semibold text-white/80 min-w-[78px] text-center">
          {views.length > 0 ? `${viewIndex + 1} / ${views.length}` : '0 / 0'}
        </span>

        <button
          type="button"
          disabled={viewIndex >= views.length - 1}
          onClick={() => goToView(viewIndex + 1)}
          aria-label="Next spread"
          className="p-1.5 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-25"
        >
          <ChevronRight size={16} />
        </button>
      </footer>
    </div>
  )
}
