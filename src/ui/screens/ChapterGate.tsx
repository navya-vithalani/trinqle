import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowRight,
  BookMarked,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  Lock,
  Moon,
  Pencil,
  Printer,
  ShieldAlert,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type { TrinqleDB } from '../../tools/devSandbox'
import { getAllCharacters } from '../../characters/registry'
import { getAllThemes } from '../../themes/registry'
import {
  BOOK_PICK_MAX,
  assembleBookFromLive,
  computeAutofillBookPicks,
  getChartSpecDisplayTitle,
  toggleBookPick,
  type AssembledBook,
  type BookRenderedPage,
} from '../../core/book'
import type { ChartDatasetInput } from '../../core/charts/compiler'
import { getDayBoundaryMinutes } from '../../core/sessions'
import {
  calculateChapterDuration,
  getPlannedEndBounds,
  isPlannedEndDateValid,
} from '../../core/chapters'
import { downloadOrShareFile } from '../../core/export'
import { exportFullBackupZip } from '../../core/fullBackup'
import { BookExportActions } from '../book/BookExportActions'
import { addDays, formatDate } from '../../core/logicalDay'
import { syncChapterCeremonySchedule } from '../../core/notifications/client'
import { formatDateForUser, loadAppSettings, saveAppSetting } from '../../core/settings'
import { createSafetySnapshot } from '../../core/snapshots'
import { useBackLayer } from '../hooks/useBackLayer'
import {
  BookPickRepository,
  ChapterRepository,
  DayRepository,
  FormRepository,
  InsightRepository,
  LibraryRepository,
  QotdRepository,
  SavedChartRepository,
  SettingsRepository,
} from '../../data/repositories'
import { LIMITS } from '../../core/limits'
import {
  DEFAULT_CHAPTER_BOOK_PAGE_LIST,
  type BookPick,
  type BookPickType,
  type BookSectionKind,
  type Chapter,
  type ChapterQuote,
  type Day,
  type Insight,
  type QotdEntry,
  type ReflectionBlock,
  type SavedChart,
  type SavedChartSpec,
} from '../../data/types'
import { BookPageContent } from '../book/BookPageContent'
import { StorybookBuilderModal } from '../book/StorybookBuilderModal'
import { CharacterStage } from '../components/CharacterStage'
import { NightlyFormModal } from '../form/NightlyFormModal'

interface ChapterGateProps {
  isOpen: boolean
  chapter: Chapter
  todayLogicalDate?: string
  sandboxMode?: boolean
  sandboxDb?: TrinqleDB
  onSandboxClose?: () => void
  onChapterClosed: (nextChapter: Chapter) => void
}

type CeremonyStep =
  | 'intro'
  | 'empty_slots'
  | 'read_through'
  | 'closing_quote'
  | 'exports'
  | 'next_chapter'

type PickSectionKey = 'highlights' | 'qotd' | 'insights' | 'charts' | 'photos'

const PICK_SECTION_TO_TYPE: Record<PickSectionKey, BookPickType> = {
  highlights: 'highlight',
  qotd: 'qotd',
  insights: 'insight',
  charts: 'chart',
  photos: 'photo',
}

interface CeremonyViewSlot {
  left?: BookRenderedPage
  right?: BookRenderedPage
  single?: BookRenderedPage
  section: BookSectionKind
}

export const ChapterGate: React.FC<ChapterGateProps> = ({
  isOpen,
  chapter: initialChapter,
  todayLogicalDate = formatDate(new Date()),
  sandboxMode = false,
  sandboxDb,
  onSandboxClose,
  onChapterClosed,
}) => {
  const [step, setStep] = useState<CeremonyStep>('intro')
  useBackLayer(
    isOpen,
    () => {
      if (sandboxMode) {
        onSandboxClose?.()
      }
    },
    { blockBack: !sandboxMode, scrollLock: true }
  )
  const [chapter, setChapter] = useState<Chapter>(initialChapter)
  const [days, setDays] = useState<Day[]>([])
  const [qotdEntries, setQotdEntries] = useState<QotdEntry[]>([])
  const [insights, setInsights] = useState<Insight[]>([])
  const [savedCharts, setSavedCharts] = useState<SavedChart[]>([])
  const [picks, setPicks] = useState<BookPick[]>([])
  const [reflections, setReflections] = useState<ReflectionBlock[]>([])
  const [photosCount, setPhotosCount] = useState(0)
  const [hasFinalNight, setHasFinalNight] = useState(true)

  const [emptyChoices, setEmptyChoices] = useState<Record<PickSectionKey, 'leave' | 'autofill'>>({
    highlights: 'leave',
    qotd: 'leave',
    insights: 'leave',
    charts: 'leave',
    photos: 'leave',
  })

  // Sub-modals inside ceremony
  const [isFinalNightModalOpen, setIsFinalNightModalOpen] = useState(false)
  const [builderTargetTab, setBuilderTargetTab] = useState<BookSectionKind | null>(null)

  // Spread read-through state
  const [assembledBook, setAssembledBook] = useState<AssembledBook | null>(null)
  const [chartDataset, setChartDataset] = useState<ChartDatasetInput | undefined>(undefined)
  const [spreadIndex, setSpreadIndex] = useState(0)
  const [readViewMode, setReadViewMode] = useState<'web' | 'print'>('web')
  const [turnTick, setTurnTick] = useState(0)
  const [turnOverlay, setTurnOverlay] = useState<{
    page: BookRenderedPage
    direction: 'next' | 'prev'
    isSpread: boolean
    key: number
  } | null>(null)

  // Closing quote & exports & next chapter state
  const [userName, setUserName] = useState('')
  const [closingQuoteDraft, setClosingQuoteDraft] = useState('')
  const [isFreezing, setIsFreezing] = useState(false)
  const [closedChapter, setClosedChapter] = useState<Chapter | null>(null)
  const [exportMessage, setExportMessage] = useState<string | null>(null)

  const [nextTitle, setNextTitle] = useState('')
  const [nextThemeId, setNextThemeId] = useState(
    initialChapter.bookThemeId || initialChapter.themeId
  )
  const [nextCharacterId, setNextCharacterId] = useState(initialChapter.characterId)
  const [nextEndDate, setNextEndDate] = useState('')
  const [nextOpeningLine, setNextOpeningLine] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [isStartingNext, setIsStartingNext] = useState(false)

  const allThemes = useMemo(() => getAllThemes(), [])
  const allCharacters = useMemo(() => getAllCharacters(), [])
  const reducedMotion = useMemo(
    () =>
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    []
  )
  const [isWideSpread, setIsWideSpread] = useState(() =>
    typeof window !== 'undefined'
      ? window.innerWidth >= 720 || window.innerWidth > window.innerHeight
      : false
  )

  useEffect(() => {
    const update = () =>
      setIsWideSpread(window.innerWidth >= 720 || window.innerWidth > window.innerHeight)
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [])

  const loadCeremonyState = useCallback(async () => {
    if (!isOpen) return
    try {
      const chapterRepo = new ChapterRepository(sandboxDb)
      const dayRepo = new DayRepository(sandboxDb)
      const formRepo = new FormRepository(sandboxDb)
      const libRepo = new LibraryRepository(sandboxDb)
      const qotdRepo = new QotdRepository(sandboxDb)
      const insightRepo = new InsightRepository(sandboxDb)
      const pickRepo = new BookPickRepository(sandboxDb)
      const chartRepo = new SavedChartRepository(sandboxDb)

      const [
        freshCh,
        settings,
        allDays,
        allAnswers,
        allLinks,
        sections,
        questions,
        parts,
        libraries,
        items,
        allQotd,
        runs,
        chPicks,
        chPhotos,
        allSavedCharts,
      ] = await Promise.all([
        chapterRepo.getChapterById(initialChapter.id),
        loadAppSettings(sandboxDb),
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
        pickRepo.getByChapter(initialChapter.id),
        chapterRepo.getChapterPhotos(initialChapter.id),
        chartRepo.getAll(),
      ])

      const current = freshCh || initialChapter
      const endDate = current.endDate || current.plannedEndDate
      const chDays = allDays.filter(
        (d) => !d.deletedAt && d.date >= current.startDate && d.date <= endDate
      )
      const chQotd = allQotd.filter((q) => !q.deletedAt && q.date >= current.startDate && q.date <= endDate)
      const latestRun = runs[0]
      const chInsights = latestRun ? await insightRepo.getInsightsForRun(latestRun.id) : []

      setChapter(current)
      setUserName(settings.userName || '')
      setDays(chDays)
      setQotdEntries(chQotd)
      setInsights(chInsights)
      setSavedCharts(allSavedCharts)
      setPicks(chPicks)
      setReflections(current.reflections?.blocks || [])
      setPhotosCount(chPhotos.filter((p) => !p.deletedAt && !p.isCover).length)
      setHasFinalNight(chDays.some((d) => d.date === current.plannedEndDate))
      const dayBoundaryMinutes = getDayBoundaryMinutes(
        settings.formWindowStart,
        settings.formWindowEnd
      )
      setChartDataset({
        chapterStartDate: current.startDate,
        chapterEndDate: endDate,
        days: allDays,
        answers: allAnswers,
        answerLinks: allLinks,
        sections,
        questions,
        parts,
        libraries,
        items,
        dayBoundaryMinutes,
        timeFormat: settings.timeFormat,
      })

      const book = assembleBookFromLive({
        chapter: current,
        days: chDays,
        answers: allAnswers,
        sections,
        questions,
        parts,
        libraries,
        items,
        qotdEntries: chQotd,
        insights: chInsights,
        picks: chPicks,
        photos: chPhotos,
        dayIdentifiers: settings.dayIdentifiers,
        dayBoundaryMinutes,
      })
      setAssembledBook(book)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to load chapter ceremony data.')
    }
  }, [initialChapter, isOpen, sandboxDb])

  useEffect(() => {
    void loadCeremonyState()
  }, [loadCeremonyState])

  const spreads: CeremonyViewSlot[] = useMemo(() => {
    if (!assembledBook) return []
    const pages = assembledBook.pages
    if (!isWideSpread) {
      return pages.map((page) => ({ single: page, section: page.section }))
    }
    const slots: CeremonyViewSlot[] = []
    if (pages[0]) {
      slots.push({ single: pages[0], section: pages[0].section })
    }
    const inner = pages.filter((p) => p.section !== 'cover' && p.section !== 'back_cover')
    let i = 0
    while (i < inner.length) {
      const l = inner[i]
      const next = inner[i + 1]
      if (l.section !== 'best_worst' && next?.section === 'best_worst') {
        slots.push({ left: l, right: undefined, section: l.section })
        i += 1
        continue
      }
      slots.push({ left: l, right: next, section: l.section })
      i += next ? 2 : 1
    }
    const back = pages[pages.length - 1]
    if (back && back.section === 'back_cover') {
      slots.push({ single: back, section: 'back_cover' })
    }
    return slots
  }, [assembledBook, isWideSpread])

  useEffect(() => {
    if (spreads.length > 0 && spreadIndex >= spreads.length) {
      setSpreadIndex(spreads.length - 1)
    }
  }, [spreadIndex, spreads.length])

  if (!isOpen) return null

  const activePicks = picks.filter((p) => !p.deletedAt)
  const pickSummaryRows: Array<{
    key: BookPickType | 'reflection'
    label: string
    count: number
    max: number
  }> = [
    {
      key: 'highlight',
      label: 'Highlights',
      count: activePicks.filter((p) => p.type === 'highlight').length,
      max: BOOK_PICK_MAX.highlight,
    },
    {
      key: 'qotd',
      label: 'QOTD',
      count: activePicks.filter((p) => p.type === 'qotd').length,
      max: BOOK_PICK_MAX.qotd,
    },
    {
      key: 'insight',
      label: 'Insights',
      count: activePicks.filter((p) => p.type === 'insight').length,
      max: BOOK_PICK_MAX.insight,
    },
    {
      key: 'chart',
      label: 'Charts',
      count: activePicks.filter((p) => p.type === 'chart').length,
      max: BOOK_PICK_MAX.chart,
    },
    {
      key: 'photo',
      label: 'Photos',
      count: activePicks.filter((p) => p.type === 'photo').length,
      max: BOOK_PICK_MAX.photo,
    },
    {
      key: 'reflection',
      label: 'Reflections',
      count: reflections.length,
      max: BOOK_PICK_MAX.reflection,
    },
  ]
  const overLimitTypes = pickSummaryRows.filter((entry) => entry.count > entry.max)

  const pageSet = new Set(chapter.bookPageList || DEFAULT_CHAPTER_BOOK_PAGE_LIST)
  const emptyCandidateSections = (
    [
      {
        key: 'highlights' as const,
        label: 'Highlights',
        hasPicks: activePicks.some((p) => p.type === 'highlight'),
        hasCandidates: days.some((d) => Boolean(d.highlights?.trim())),
      },
      {
        key: 'qotd' as const,
        label: 'Questions of the Day',
        hasPicks: activePicks.some((p) => p.type === 'qotd'),
        hasCandidates: qotdEntries.some((q) => Boolean(q.answer?.trim())),
      },
      {
        key: 'insights' as const,
        label: 'Noticed Patterns',
        hasPicks: activePicks.some((p) => p.type === 'insight'),
        hasCandidates: insights.some((i) => !i.deletedAt && i.status !== 'discarded'),
      },
      {
        key: 'charts' as const,
        label: 'Charts',
        hasPicks: activePicks.some((p) => p.type === 'chart'),
        hasCandidates: savedCharts.length > 0,
      },
      {
        key: 'photos' as const,
        label: 'Photos',
        hasPicks: activePicks.some((p) => p.type === 'photo'),
        hasCandidates: photosCount > 0,
      },
    ] as const
  ).filter((s) => pageSet.has(s.key) && !s.hasPicks && s.hasCandidates)

  const handleAdvanceFromIntro = () => {
    if (overLimitTypes.length > 0) return
    if (emptyCandidateSections.length > 0) {
      setStep('empty_slots')
    } else {
      setSpreadIndex(0)
      setStep('read_through')
    }
  }

  const handleApplyEmptySlotChoices = async () => {
    setErrorMsg(null)
    try {
      const chPhotos = await new ChapterRepository(sandboxDb).getChapterPhotos(chapter.id)
      const auto = computeAutofillBookPicks({
        chapterId: chapter.id,
        days,
        qotdEntries,
        insights,
        savedCharts,
        photos: chPhotos,
      })

      for (const item of emptyCandidateSections) {
        if (emptyChoices[item.key] !== 'autofill') continue
        const pickType = PICK_SECTION_TO_TYPE[item.key]
        const refs: Array<string | SavedChartSpec> =
          item.key === 'highlights'
            ? auto.highlightDates
            : item.key === 'qotd'
              ? auto.qotdIds
              : item.key === 'insights'
                ? auto.insightIds
                : item.key === 'charts'
                  ? auto.charts
                  : auto.photoIds
        for (const ref of refs) {
          await toggleBookPick({ chapterId: chapter.id, type: pickType, ref, db: sandboxDb })
        }
      }
      await loadCeremonyState()
      setSpreadIndex(0)
      setStep('read_through')
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to apply page selections.')
    }
  }

  const goSpread = (nextIdx: number) => {
    if (nextIdx < 0 || nextIdx >= spreads.length || nextIdx === spreadIndex) return
    const direction = nextIdx > spreadIndex ? 'next' : 'prev'
    const current = spreads[spreadIndex]
    const target = spreads[nextIdx]
    const leaf =
      direction === 'next' ? current?.right || current?.single : current?.left || current?.single
    const key = turnTick + 1
    setTurnTick(key)
    setTurnOverlay(
      leaf
        ? {
            page: leaf,
            direction,
            isSpread: Boolean(current?.left || current?.right || target?.left || target?.right),
            key,
          }
        : null
    )
    setSpreadIndex(nextIdx)
  }

  const handleFreezeChapter = async () => {
    const cleanClosing = closingQuoteDraft.trim().slice(0, 200)
    const author = userName.trim()
    if (!cleanClosing || !author) {
      setErrorMsg('Please enter both your name and a one-line closing thought.')
      return
    }

    setIsFreezing(true)
    setErrorMsg(null)
    try {
      const settings = await loadAppSettings(sandboxDb)
      if (author !== settings.userName.trim()) {
        await saveAppSetting('userName', author, sandboxDb)
      }

      const chapterRepo = new ChapterRepository(sandboxDb)
      const current = await chapterRepo.getChapterById(chapter.id)
      if (!current) throw new Error('Chapter not found')

      const closingQuote: ChapterQuote = {
        text: cleanClosing,
        name: author,
        date: todayLogicalDate,
      }

      if (!sandboxMode) {
        await createSafetySnapshot(
          'before_chapter_close',
          `Before closing ${current.title || 'Chapter'}`
        ).catch(() => {})
      }

      const { closedChapter: closed } = await chapterRepo.closeChapterWithCeremony({
        chapterId: current.id,
        title: current.title,
        summary: current.summary,
        endDate: current.plannedEndDate,
        closingQuote,
        createNextChapter: false,
      })

      if (!sandboxMode) {
        await syncChapterCeremonySchedule({
          ceremonyTime: settings.ceremonyTime,
          dayChangeTime: settings.formWindowEnd,
          ceremonyReminder: settings.ceremonyReminder,
          isClosed: true,
        }).catch(() => {})
      }

      setClosedChapter(closed)
      const duration = calculateChapterDuration(closed.startDate, closed.endDate || closed.plannedEndDate)
      const nextStart = addDays(closed.endDate || closed.plannedEndDate, 1)
      const bounds = getPlannedEndBounds(nextStart, todayLogicalDate)
      const idealEnd = addDays(nextStart, duration - 1)
      const resolvedEnd =
        idealEnd < bounds.minDate
          ? bounds.minDate
          : idealEnd > bounds.maxDate
            ? bounds.maxDate
            : idealEnd

      setNextTitle('New Chapter')
      setNextThemeId(closed.bookThemeId || closed.themeId)
      setNextCharacterId(closed.characterId)
      setNextEndDate(resolvedEnd)
      setStep('exports')
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to freeze chapter')
    } finally {
      setIsFreezing(false)
    }
  }

  const handleStartNextChapter = async () => {
    if (!closedChapter) return
    const author = userName.trim()
    const cleanOpening = nextOpeningLine.trim().slice(0, 200)
    if (!author || !cleanOpening) {
      setErrorMsg('Please write a one-line expectation (opening line) for the new chapter.')
      return
    }
    const nextStart = addDays(closedChapter.endDate || closedChapter.plannedEndDate, 1)
    if (!isPlannedEndDateValid(nextStart, nextEndDate, todayLogicalDate)) {
      setErrorMsg('Please choose a valid planned end date (20–45 days and at least 3 days from today).')
      return
    }

    setIsStartingNext(true)
    setErrorMsg(null)
    try {
      const settings = await loadAppSettings(sandboxDb)
      if (author !== settings.userName.trim()) {
        await saveAppSetting('userName', author, sandboxDb)
      }
      const next = await new ChapterRepository(sandboxDb).createNextChapterFrom(closedChapter.id, {
        title: nextTitle.trim() || undefined,
        themeId: nextThemeId,
        characterId: nextCharacterId,
        plannedEndDate: nextEndDate,
        openingQuote: {
          text: cleanOpening,
          name: author,
          date: todayLogicalDate,
        },
      })
      if (!sandboxMode) {
        await syncChapterCeremonySchedule({
          plannedEndDate: next.plannedEndDate,
          ceremonyTime: settings.ceremonyTime,
          dayChangeTime: settings.formWindowEnd,
          ceremonyReminder: settings.ceremonyReminder,
          isClosed: false,
        }).catch(() => {})
      }
      onChapterClosed(next)
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to create next chapter')
    } finally {
      setIsStartingNext(false)
    }
  }

  const jumpToPageIndex = (pageIndex: number) => {
    if (!assembledBook) return
    const targetPage = assembledBook.pages[pageIndex]
    if (!targetPage) return
    const slotIdx = spreads.findIndex(
      (v) =>
        v.single?.id === targetPage.id ||
        v.left?.id === targetPage.id ||
        v.right?.id === targetPage.id
    )
    if (slotIdx >= 0) {
      goSpread(slotIdx)
    }
  }

  const activeSpread = spreads[spreadIndex]
  const nextStartDatePreview = closedChapter
    ? addDays(closedChapter.endDate || closedChapter.plannedEndDate, 1)
    : todayLogicalDate
  const nextBounds = getPlannedEndBounds(nextStartDatePreview, todayLogicalDate)

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Chapter closing ceremony"
      className="fixed inset-0 z-50 flex flex-col bg-[var(--color-bg)] text-[var(--color-ink)] overflow-hidden"
    >
      {/* Persistent Non-Skippable Ceremony Header (or exitable in Dev Sandbox) */}
      {sandboxMode && (
        <div className="px-4 py-1.5 bg-[var(--color-accent2)] text-[var(--color-on-accent,white)] text-[11px] font-bold flex items-center justify-between gap-2 shrink-0">
          <span>Sandbox Demo Mode · Changes stay inside this temporary preview only</span>
          {onSandboxClose && (
            <button
              type="button"
              onClick={onSandboxClose}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--color-surface)]/25 hover:bg-[var(--color-surface)]/35 text-[10px] font-extrabold shrink-0"
            >
              <X size={11} />
              <span>Exit Sandbox</span>
            </button>
          )}
        </div>
      )}
      <header className="px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] bg-[var(--color-surface)] border-b-2 border-[var(--color-line)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <Lock size={15} className="text-[var(--color-accent)] shrink-0" />
          <div className="min-w-0">
            <h1 className="text-sm font-extrabold break-words leading-snug">
              Closing Ceremony · {chapter.title || 'Current Chapter'}
            </h1>
            <p className="text-[10px] text-[var(--color-ink-soft)]">
              {formatDateForUser(chapter.startDate)} –{' '}
              {formatDateForUser(chapter.plannedEndDate)}
            </p>
          </div>
        </div>
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-accent)]/12 text-[var(--color-accent)] shrink-0">
          {step === 'read_through' && spreads.length > 0
            ? `Spread ${spreadIndex + 1} of ${spreads.length}`
            : step.replace('_', ' ')}
        </span>
      </header>

      <main className="flex-1 overflow-y-auto p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] flex flex-col items-center">
        <div className="w-full max-w-2xl space-y-4">
          {step === 'intro' && (
            <div className="sticker-card p-5 space-y-4">
              <CharacterStage
                characterId={chapter.characterId}
                greetingText="This chapter is ready to become its Storybook."
                ambientMood="excited"
              />
              <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed text-center">
                Walk through your finished pages, seal the chapter with a closing line, save a backup, and open the next chapter.
              </p>

              <div className="p-3 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-line)] flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold flex items-center gap-1.5">
                    <Moon size={13} className="text-[var(--color-accent)]" />
                    <span>
                      Final night ({formatDateForUser(chapter.plannedEndDate)})
                    </span>
                  </div>
                  <p className="text-[11px] text-[var(--color-ink-soft)]">
                    {hasFinalNight
                      ? 'Logged — you can still review or edit it before freezing.'
                      : 'Not logged yet — you can fill your final night before proceeding.'}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={sandboxMode}
                  onClick={() => setIsFinalNightModalOpen(true)}
                  className="px-3 py-1.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-accent)] shrink-0 disabled:opacity-45"
                >
                  {sandboxMode
                    ? 'Demo final night'
                    : hasFinalNight
                      ? 'Edit last night'
                      : 'Log final night first'}
                </button>
              </div>

              {overLimitTypes.length > 0 && (
                <div className="p-3.5 rounded-2xl border-2 border-[var(--color-warn)] bg-[var(--color-warn)]/12 text-[var(--color-ink)] space-y-2.5">
                  <div className="flex items-center gap-1.5 text-xs font-extrabold">
                    <ShieldAlert size={14} className="text-[var(--color-warn)]" />
                    <span>Trim picks down to the book limits before continuing</span>
                  </div>
                  {overLimitTypes.map((entry) => (
                    <div key={entry.key} className="space-y-1.5">
                      <div className="text-[11px] font-bold">
                        {entry.label}: {entry.count} / {entry.max}
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {entry.key === 'reflection'
                          ? reflections.map((block) => (
                              <button
                                key={block.id}
                                type="button"
                                onClick={async () => {
                                  await new ChapterRepository(sandboxDb).saveReflections(
                                    chapter.id,
                                    reflections.filter((r) => r.id !== block.id)
                                  )
                                  await loadCeremonyState()
                                }}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[var(--color-surface)] border border-[var(--color-warn)]/50 text-[10px] font-semibold"
                              >
                                <span className="truncate max-w-[120px]">{block.title}</span>
                                <Trash2 size={10} className="text-[var(--color-danger)]" />
                              </button>
                            ))
                          : activePicks
                              .filter((p) => p.type === entry.key)
                              .map((pick) => (
                                <button
                                  key={pick.id}
                                  type="button"
                                  onClick={async () => {
                                    await new BookPickRepository(sandboxDb).removePick(pick.id)
                                    await loadCeremonyState()
                                  }}
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[var(--color-surface)] border border-[var(--color-warn)]/50 text-[10px] font-semibold"
                                >
                                  <span className="truncate max-w-[120px]">
                                    {typeof pick.ref === 'string'
                                      ? pick.ref
                                      : getChartSpecDisplayTitle(pick.ref)}
                                  </span>
                                  <Trash2 size={10} className="text-[var(--color-danger)]" />
                                </button>
                              ))}
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <button
                type="button"
                disabled={overLimitTypes.length > 0}
                onClick={handleAdvanceFromIntro}
                className="w-full py-3 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-40"
              >
                <span>Begin Ceremony</span>
                <ArrowRight size={14} />
              </button>
            </div>
          )}

          {step === 'empty_slots' && (
            <div className="sticker-card p-5 space-y-4">
              <div className="space-y-1">
                <h2 className="text-sm font-extrabold">Empty Storybook Pages</h2>
                <p className="text-xs text-[var(--color-ink-soft)]">
                  These enabled pages currently have no picked items. Leave them out (default) or autofill them automatically.
                </p>
              </div>
              <div className="space-y-2.5">
                {emptyCandidateSections.map((item) => (
                  <div
                    key={item.key}
                    className="p-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2"
                  >
                    <span className="text-xs font-bold">{item.label}</span>
                    <div className="inline-flex rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] p-0.5 text-[11px] font-bold">
                      <button
                        type="button"
                        onClick={() =>
                          setEmptyChoices((prev) => ({ ...prev, [item.key]: 'leave' }))
                        }
                        className={`px-2.5 py-1 rounded-full ${
                          emptyChoices[item.key] === 'leave'
                            ? 'bg-[var(--color-ink)] text-[var(--color-on-ink,white)]'
                            : 'text-[var(--color-ink-soft)]'
                        }`}
                      >
                        Leave empty
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setEmptyChoices((prev) => ({ ...prev, [item.key]: 'autofill' }))
                        }
                        className={`px-2.5 py-1 rounded-full inline-flex items-center gap-1 ${
                          emptyChoices[item.key] === 'autofill'
                            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                            : 'text-[var(--color-ink-soft)]'
                        }`}
                      >
                        <Sparkles size={11} />
                        <span>Autofill</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => void handleApplyEmptySlotChoices()}
                className="w-full py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <span>Open Storybook Read-Through</span>
                <ArrowRight size={14} />
              </button>
            </div>
          )}

          {step === 'read_through' && assembledBook && activeSpread && (
            <div className="space-y-3 flex flex-col items-center">
              <div className="w-full flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                <span>
                  Spread {spreadIndex + 1} of {spreads.length}
                </span>
                <div className="flex items-center gap-2">
                  <div
                    role="group"
                    aria-label="Ceremony preview mode"
                    className="inline-flex items-center rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] p-0.5 text-[11px] font-bold"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setReadViewMode('web')
                        setTurnOverlay(null)
                      }}
                      aria-pressed={readViewMode === 'web'}
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full transition-colors ${
                        readViewMode === 'web'
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                          : 'text-[var(--color-ink-soft)]'
                      }`}
                    >
                      <Sparkles size={11} />
                      <span>Web</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReadViewMode('print')
                        setTurnOverlay(null)
                      }}
                      aria-pressed={readViewMode === 'print'}
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full transition-colors ${
                        readViewMode === 'print'
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                          : 'text-[var(--color-ink-soft)]'
                      }`}
                    >
                      <Printer size={11} />
                      <span>Print</span>
                    </button>
                  </div>

                  {!sandboxMode &&
                    activeSpread.section !== 'cover' &&
                    activeSpread.section !== 'overview' && (
                      <button
                        type="button"
                        onClick={() => setBuilderTargetTab(activeSpread.section)}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[11px] text-[var(--color-accent)]"
                      >
                        <Pencil size={11} />
                        <span>Edit this page</span>
                      </button>
                    )}
                </div>
              </div>

              <div className="book-stage-perspective relative flex items-center justify-center">
                {activeSpread.single ? (
                  <div className="w-[300px] sm:w-[340px] h-[430px] sm:h-[470px] rounded-2xl overflow-hidden shadow-xl relative">
                    <BookPageContent
                      page={activeSpread.single}
                      theme={assembledBook.theme}
                      chartDataset={chartDataset}
                      reducedMotion={reducedMotion || readViewMode === 'print'}
                      interactive={readViewMode === 'web'}
                      isPrintMode={readViewMode === 'print'}
                      onNavigateToPageIndex={jumpToPageIndex}
                    />
                  </div>
                ) : (
                  <div className="flex items-stretch rounded-2xl overflow-hidden shadow-xl relative">
                    <div className="w-[290px] lg:w-[330px] h-[420px] lg:h-[460px] relative overflow-hidden">
                      {activeSpread.left && (
                        <BookPageContent
                          page={activeSpread.left}
                          theme={assembledBook.theme}
                          chartDataset={chartDataset}
                          reducedMotion={reducedMotion || readViewMode === 'print'}
                          interactive={readViewMode === 'web'}
                          isPrintMode={readViewMode === 'print'}
                          onNavigateToPageIndex={jumpToPageIndex}
                        />
                      )}
                    </div>
                    <div className="w-1 bg-black/30 shrink-0" aria-hidden="true" />
                    <div className="w-[290px] lg:w-[330px] h-[420px] lg:h-[460px] relative overflow-hidden">
                      {activeSpread.right ? (
                        <BookPageContent
                          page={activeSpread.right}
                          theme={assembledBook.theme}
                          chartDataset={chartDataset}
                          reducedMotion={reducedMotion || readViewMode === 'print'}
                          interactive={readViewMode === 'web'}
                          isPrintMode={readViewMode === 'print'}
                          onNavigateToPageIndex={jumpToPageIndex}
                        />
                      ) : (
                        <div className="h-full w-full flex items-center justify-center text-xs opacity-40">
                          End of chapter
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {turnOverlay && !(reducedMotion || readViewMode === 'print') && (
                  <div
                    key={turnOverlay.key}
                    aria-hidden="true"
                    onAnimationEnd={() => setTurnOverlay(null)}
                    className={`book-page-leaf ${
                      turnOverlay.direction === 'next'
                        ? 'book-page-leaf-next'
                        : 'book-page-leaf-prev'
                    }`}
                    style={{ width: turnOverlay.isSpread ? '50%' : '100%' }}
                  >
                    <BookPageContent
                      page={turnOverlay.page}
                      theme={assembledBook.theme}
                      chartDataset={chartDataset}
                      reducedMotion={false}
                      interactive={false}
                      isPrintMode={false}
                    />
                  </div>
                )}
              </div>

              <div className="w-full max-w-md flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={spreadIndex <= 0}
                  onClick={() => goSpread(spreadIndex - 1)}
                  className="px-4 py-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold inline-flex items-center gap-1 disabled:opacity-40"
                >
                  <ChevronLeft size={14} />
                  <span>Back</span>
                </button>
                {spreadIndex < spreads.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => goSpread(spreadIndex + 1)}
                    className="px-5 py-2 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center gap-1"
                  >
                    <span>Next</span>
                    <ChevronRight size={14} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => setStep('closing_quote')}
                    className="px-5 py-2 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center gap-1"
                  >
                    <span>Write Closing Line</span>
                    <ArrowRight size={14} />
                  </button>
                )}
              </div>
            </div>
          )}

          {step === 'closing_quote' && (
            <div className="sticker-card p-5 space-y-4">
              <div className="space-y-1">
                <h2 className="text-sm font-extrabold">Seal With Your Closing Line</h2>
                <p className="text-xs text-[var(--color-ink-soft)]">
                  One short line reflecting on the chapter that just ended. It sits on the back cover beside your opening line.
                </p>
              </div>

              {!userName.trim() && (
                <div className="space-y-1">
                  <label className="block text-xs font-bold">Your name (for book quotes)</label>
                  <input
                    type="text"
                    maxLength={40}
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    placeholder="Your name..."
                    className="w-full px-3 py-2 rounded-xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold"
                  />
                </div>
              )}

              <div className="space-y-1">
                <label className="block text-xs font-bold">Closing line (up to 200 chars)</label>
                <input
                  type="text"
                  maxLength={200}
                  value={closingQuoteDraft}
                  onChange={(e) => setClosingQuoteDraft(e.target.value)}
                  placeholder="How it felt looking back..."
                  className="w-full px-3 py-2 rounded-xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs"
                />
                <p className="text-[10px] text-[var(--color-ink-soft)] text-right">
                  {closingQuoteDraft.length} / 200 · — {userName.trim() || 'You'},{' '}
                  {formatDateForUser(todayLogicalDate, { includeYear: false })}
                </p>
              </div>

              {errorMsg && <p className="text-xs font-bold text-[var(--color-danger)]">{errorMsg}</p>}

              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setStep('read_through')}
                  className="px-4 py-2.5 rounded-full border border-[var(--color-line)] text-xs font-bold"
                >
                  Back
                </button>
                <button
                  type="button"
                  disabled={isFreezing}
                  onClick={() => void handleFreezeChapter()}
                  className="flex-1 py-2.5 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  <BookMarked size={14} />
                  <span>{isFreezing ? 'Freezing...' : 'Freeze Chapter'}</span>
                </button>
              </div>
            </div>
          )}

          {step === 'exports' && closedChapter && (
            <div className="sticker-card p-5 space-y-4">
              <div className="space-y-1">
                <h2 className="text-sm font-extrabold flex items-center gap-1.5">
                  <Check size={16} className="text-[var(--color-accent2)]" />
                  <span>Chapter Frozen &amp; Preserved</span>
                </h2>
                <p className="text-xs text-[var(--color-ink-soft)]">
                  Download your keepsake Storybook (HTML or PDF), Chapter ZIP, or a full device backup before starting your next chapter.
                </p>
              </div>

              {exportMessage && (
                <p className="text-xs font-semibold text-[var(--color-accent2)]">{exportMessage}</p>
              )}

              {sandboxMode ? (
                <div className="p-3 rounded-xl bg-[var(--color-accent2)]/10 border border-[var(--color-accent2)]/40 text-xs text-[var(--color-ink-soft)]">
                  Sandbox demo froze cleanly inside the temporary database. Continue below to preview opening the next chapter.
                </div>
              ) : (
                <div className="space-y-2">
                  <button
                    type="button"
                    onClick={async () => {
                      const { filename, blob } = await exportFullBackupZip()
                      const outcome = await downloadOrShareFile(filename, blob)
                      if (outcome !== 'cancelled') {
                        await new SettingsRepository().setSetting('last_backup_timestamp', Date.now())
                        setExportMessage('Full backup ZIP saved.')
                      }
                    }}
                    className="w-full py-2.5 px-3 rounded-xl border-2 border-[var(--color-accent)] bg-[var(--color-accent)]/8 text-xs font-bold text-[var(--color-accent)] flex items-center justify-center gap-1.5"
                  >
                    <Download size={14} />
                    <span>Download Full Backup ZIP</span>
                  </button>
                  <BookExportActions
                    chapterId={closedChapter.id}
                    onStatusMessage={setExportMessage}
                  />
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  setErrorMsg(null)
                  setStep('next_chapter')
                }}
                className="w-full py-2.5 rounded-full bg-[var(--color-ink)] text-[var(--color-on-ink,white)] text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <span>Start Next Chapter</span>
                <ArrowRight size={14} />
              </button>
            </div>
          )}

          {step === 'next_chapter' && closedChapter && (
            <div className="sticker-card p-5 space-y-4">
              <div className="space-y-1">
                <h2 className="text-sm font-extrabold">Begin Your Next Chapter</h2>
                <p className="text-xs text-[var(--color-ink-soft)]">
                  Starts {formatDateForUser(nextStartDatePreview)}. Prefilled from your previous chapter.
                </p>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold">Chapter Title</label>
                <input
                  type="text"
                  maxLength={LIMITS.CHAPTER_NAME}
                  value={nextTitle}
                  onChange={(e) => setNextTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <label className="block text-xs font-bold">Theme</label>
                  <select
                    value={nextThemeId}
                    onChange={(e) => setNextThemeId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold"
                  >
                    {allThemes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="block text-xs font-bold">Character</label>
                  <select
                    value={nextCharacterId}
                    onChange={(e) => setNextCharacterId(e.target.value)}
                    className="w-full px-2.5 py-2 rounded-xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold"
                  >
                    {allCharacters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold">Planned End Date</label>
                <input
                  type="date"
                  value={nextEndDate}
                  min={nextBounds.minDate}
                  max={nextBounds.maxDate}
                  onChange={(e) => setNextEndDate(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold">
                  Opening line (permanent once saved)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={nextOpeningLine}
                  onChange={(e) => setNextOpeningLine(e.target.value)}
                  placeholder="One line about what you expect from this chapter..."
                  className="w-full px-3 py-2 rounded-xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs"
                />
              </div>

              {errorMsg && <p className="text-xs font-bold text-[var(--color-danger)]">{errorMsg}</p>}

              <button
                type="button"
                disabled={isStartingNext}
                onClick={() => void handleStartNextChapter()}
                className="w-full py-2.5 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold disabled:opacity-50"
              >
                {isStartingNext ? 'Starting chapter...' : 'Start Chapter'}
              </button>
            </div>
          )}
        </div>
      </main>

      {isFinalNightModalOpen && (
        <NightlyFormModal
          isOpen={true}
          date={chapter.plannedEndDate}
          chapterId={chapter.id}
          todayLogicalDate={todayLogicalDate}
          onClose={() => setIsFinalNightModalOpen(false)}
          onSaved={() => {
            setIsFinalNightModalOpen(false)
            void loadCeremonyState()
          }}
        />
      )}

      {builderTargetTab && (
        <StorybookBuilderModal
          isOpen={true}
          chapterId={chapter.id}
          daysRemaining={0}
          todayLogicalDate={todayLogicalDate}
          inCeremony={true}
          initialStep={2}
          initialTab={builderTargetTab}
          onSaved={() => void loadCeremonyState()}
          onClose={() => {
            setBuilderTargetTab(null)
            void loadCeremonyState()
          }}
        />
      )}
    </div>
  )
}
