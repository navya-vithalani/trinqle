import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { Sparkles, X, BellRing } from 'lucide-react'
import {
  enableDeviceReminders,
  getRemindersStatus,
  isRemindersSupported,
  loadNotificationPrefs,
  syncChapterCeremonySchedule,
} from '../../core/notifications/client'
import { ImportDialog } from '../dialogs/ImportDialog'
import {
  ChapterRepository,
  DayRepository,
  CycleRepository,
  FormRepository,
  LibraryRepository,
  SavedChartRepository,
  SettingsRepository,
} from '../../data/repositories'
import { downloadOrShareFile } from '../../core/export'
import { exportFullBackupZip, getBackupStatus, type BackupStatusInfo } from '../../core/fullBackup'
import { importFormPack } from '../../data/formPack/importer'
import starterPackRaw from '../../content/starter-form-pack.json'
import { isDevToolsEnabled } from '../../core/devFlag'
import { getStickerById, loadCustomStickerItems, type StickerItem } from '../../core/stickers'
import {
  logicalDate,
  isWindowOpen,
  addDays,
  DEFAULT_WINDOW,
} from '../../core/logicalDay'
import {
  DEFAULT_APP_SETTINGS,
  formatTimeByPreference,
  loadAppSettings,
  saveAppSetting,
  type AppSettings,
} from '../../core/settings'
import { getDayBoundaryMinutes } from '../../core/sessions'
import { isCeremonyDue, getChapterProgress } from '../../core/chapters'
import { daysBetween, getCycleBannerSummary } from '../../core/cycle'
import { getDayFillMetrics } from '../../core/heatmap'
import { buildGreetingContext, evaluateGreetings } from '../../core/greetings'
import { ErrorBoundary } from '../components/ErrorBoundary'
import { ChapterDetailsModal } from '../components/ChapterDetailsModal'
import { HomeBannerCarousel } from '../home/HomeBannerCarousel'
import { TonightFormCard } from '../home/TonightFormCard'
import { QotdCard } from '../home/QotdCard'
import { HomeCarousel } from '../home/HomeCarousel'
import { MonthCalendarCard } from '../home/MonthCalendarCard'
import { HomeBackupBar } from '../home/HomeBackupBar'
import { useBackLayer } from '../hooks/useBackLayer'

const NightlyFormModal = lazy(() =>
  import('../form/NightlyFormModal').then((m) => ({ default: m.NightlyFormModal }))
)
const FormEditorScreen = lazy(() =>
  import('../editor/FormEditorScreen').then((m) => ({ default: m.FormEditorScreen }))
)
const BookViewer = lazy(() =>
  import('../book/BookViewer').then((m) => ({ default: m.BookViewer }))
)
const StorybookBuilderModal = lazy(() =>
  import('../book/StorybookBuilderModal').then((m) => ({ default: m.StorybookBuilderModal }))
)
const ChapterGate = lazy(() =>
  import('./ChapterGate').then((m) => ({ default: m.ChapterGate }))
)
import {
  WORDS_LIBRARY_ID,
  type Answer,
  type AnswerLink,
  type AnswerValue,
  type Chapter,
  type Cycle,
  type Day,
  type FormPack,
  type Item,
  type Library,
  type Part,
  type Question,
  type SavedChart,
  type Section,
} from '../../data/types'

interface HomeScreenProps {
  appSettings?: AppSettings
  onNavigateToDay?: (date: string) => void
  onNavigateToProfileBrowse?: (date: string) => void
  onNavigateToInsights?: () => void
  onOpenCyclePopup?: () => void
  onOpenCyclePage?: () => void
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  appSettings,
  onNavigateToDay,
  onNavigateToProfileBrowse,
  onNavigateToInsights,
  onOpenCyclePopup,
  onOpenCyclePage,
}) => {
  const [loadedSettings, setLoadedSettings] = useState<AppSettings>(
    appSettings ?? DEFAULT_APP_SETTINGS
  )
  const effectiveSettings = appSettings ?? loadedSettings

  const [activeChapter, setActiveChapter] = useState<Chapter | null>(null)
  const [allChapters, setAllChapters] = useState<Chapter[]>([])
  const [isInitialLoading, setIsInitialLoading] = useState(true)
  const [todayDay, setTodayDay] = useState<Day | null>(null)
  const [yesterdayDay, setYesterdayDay] = useState<Day | null>(null)
  const [chapterDays, setChapterDays] = useState<Day[]>([])
  const [allUserDays, setAllUserDays] = useState<Day[]>([])
  const [allUserAnswers, setAllUserAnswers] = useState<Answer[]>([])
  const [chapterAnswers, setChapterAnswers] = useState<Answer[]>([])
  const [chapterLinks, setChapterLinks] = useState<AnswerLink[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [questions, setQuestions] = useState<Question[]>([])
  const [parts, setParts] = useState<Part[]>([])
  const [libraries, setLibraries] = useState<Library[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [homeCharts, setHomeCharts] = useState<SavedChart[]>([])
  const [missingDays, setMissingDays] = useState<string[]>([])
  const [cycles, setCycles] = useState<Cycle[]>([])
  const [hasFormSections, setHasFormSections] = useState(true)
  const [isCompletelyEmpty, setIsCompletelyEmpty] = useState(false)
  const [isSeedingDemo, setIsSeedingDemo] = useState(false)
  const [refreshToken, setRefreshToken] = useState(0)

  const [isPreCloseDismissed, setIsPreCloseDismissed] = useState(false)
  const [isSundayPromptDismissed, setIsSundayPromptDismissed] = useState(false)
  const [showFirstNightPrompt, setShowFirstNightPrompt] = useState(false)
  useBackLayer(showFirstNightPrompt, () => setShowFirstNightPrompt(false), { scrollLock: true })
  const [qotdAutoExpandTick, setQotdAutoExpandTick] = useState(0)
  const [backupStatus, setBackupStatus] = useState<BackupStatusInfo | null>(null)
  const [isBackupNudgeDismissed, setIsBackupNudgeDismissed] = useState(false)
  const [isBackingUp, setIsBackingUp] = useState(false)

  // Modals & Sheets
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [modalDate, setModalDate] = useState<string>('')
  const [modalInitialPartId, setModalInitialPartId] = useState<string | undefined>(undefined)
  const [isImportOpen, setIsImportOpen] = useState(false)
  const [isChapterDetailsOpen, setIsChapterDetailsOpen] = useState(false)
  const [isBuilderOpen, setIsBuilderOpen] = useState(false)
  const [isChapterGateOpen, setIsChapterGateOpen] = useState(false)
  const [isFormEditorOpen, setIsFormEditorOpen] = useState(false)
  const [isBookPreviewOpen, setIsBookPreviewOpen] = useState(false)

  const [greetingText, setGreetingText] = useState<string>('')
  const [customStickers, setCustomStickers] = useState<StickerItem[]>([])
  const [wordNameMap, setWordNameMap] = useState<Map<string, string>>(() => new Map())
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  const chapterRepo = useMemo(() => new ChapterRepository(), [])
  const dayRepo = useMemo(() => new DayRepository(), [])
  const cycleRepo = useMemo(() => new CycleRepository(), [])
  const formRepo = useMemo(() => new FormRepository(), [])
  const libraryRepo = useMemo(() => new LibraryRepository(), [])
  const chartRepo = useMemo(() => new SavedChartRepository(), [])
  const settingsRepo = useMemo(() => new SettingsRepository(), [])

  const startHour = effectiveSettings.windowStartHour ?? DEFAULT_WINDOW.startHour
  const endHour = effectiveSettings.windowEndHour ?? DEFAULT_WINDOW.endHour
  const weekStart = effectiveSettings.weekStart ?? 'Monday'
  const timeFormat = effectiveSettings.timeFormat ?? '12h'
  const windowStartStr =
    effectiveSettings.formWindowStart ?? `${String(startHour).padStart(2, '0')}:00`
  const windowEndStr =
    effectiveSettings.formWindowEnd ?? `${String(endHour).padStart(2, '0')}:00`
  const dayBoundaryMinutes = getDayBoundaryMinutes(windowStartStr, windowEndStr)

  const now = new Date()
  const todayStr = logicalDate(now, undefined, windowEndStr, windowStartStr)
  const yesterdayDate = addDays(todayStr, -1)
  const windowOpen = isWindowOpen(now, windowStartStr, windowEndStr)

  const showToast = (msg: string) => {
    setToastMessage(msg)
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr))
    }, 3000)
  }

  const checkFirstNightPrompt = async () => {
    try {
      const settings = await loadAppSettings()
      if (settings.firstNightPromptShown) return
      if (!isRemindersSupported()) return
      const status = await getRemindersStatus()
      if (status.enabled || status.permission === 'denied' || status.permission === 'granted') return
      setShowFirstNightPrompt(true)
    } catch {
      // Ignore storage errors
    }
  }

  const loadState = useCallback(async () => {
    try {
      const settings = await loadAppSettings()
      setLoadedSettings(settings)

      const fetchedChapters = await chapterRepo.getAllChapters()
      let chapter = await chapterRepo.getOpenChapter()

      if (!chapter && (settings.onboardingDone || fetchedChapters.length > 0)) {
        chapter = await chapterRepo.createChapter({
          startDate: todayStr,
          title: 'New Chapter',
        })
        fetchedChapters.push(chapter)
      }

      if (!chapter) {
        setAllChapters(fetchedChapters)
        setActiveChapter(null)
        return
      }

      setAllChapters(fetchedChapters)
      setActiveChapter(chapter)
      void syncChapterCeremonySchedule({
        plannedEndDate: chapter.plannedEndDate,
        ceremonyTime: settings.ceremonyTime,
        dayChangeTime: settings.formWindowEnd,
        ceremonyReminder: settings.ceremonyReminder,
        isClosed: false,
      })

      if (isCeremonyDue(chapter, new Date(), settings.ceremonyTime, settings.formWindowEnd)) {
        setIsChapterGateOpen(true)
      }

      const [
        activeSecsToday,
        allSecs,
        allQs,
        allParts,
        allLibs,
        wordItems,
        loadedStickers,
        pinnedCharts,
        allDaysList,
        allCycles,
      ] = await Promise.all([
        formRepo.getSections(todayStr),
        formRepo.getSections(),
        formRepo.getQuestions(),
        formRepo.getParts(),
        libraryRepo.getLibraries(),
        libraryRepo.getItems(WORDS_LIBRARY_ID).catch(() => []),
        loadCustomStickerItems(),
        chartRepo.getHomeCharts(),
        dayRepo.getAllDays(),
        cycleRepo.getAllCycles(),
      ])

      const nestedItems = await Promise.all(allLibs.map((l) => libraryRepo.getItems(l.id)))
      const flatItems = nestedItems.flat()

      setSections(allSecs)
      setQuestions(allQs)
      setParts(allParts)
      setLibraries(allLibs)
      setItems(flatItems)
      setHomeCharts(pinnedCharts)
      setCustomStickers(loadedStickers)
      setWordNameMap(new Map(wordItems.map((w) => [w.id, w.name])))
      setAllUserDays(allDaysList)
      setCycles(allCycles)

      setHasFormSections(activeSecsToday.length > 0)
      const totalDaysCount = await dayRepo.getTotalDaysCount()
      setIsCompletelyEmpty(
        activeSecsToday.length === 0 && totalDaysCount === 0 && fetchedChapters.length <= 1
      )

      const chEnd = chapter.endDate || todayStr
      const effectiveEnd = chEnd < chapter.startDate ? chapter.startDate : chEnd

      const [entry, yestEntry, chDays, allAns, chLinks] = await Promise.all([
        dayRepo.getDay(todayStr),
        dayRepo.getDay(yesterdayDate),
        dayRepo.getDaysInDateRange(chapter.startDate, chapter.plannedEndDate),
        dayRepo.getAnswersInDateRange('2000-01-01', '2099-12-31'),
        dayRepo.getAnswerLinksInDateRange(chapter.startDate, effectiveEnd),
      ])

      setTodayDay(entry && !entry.deletedAt ? entry : null)
      setYesterdayDay(yestEntry && !yestEntry.deletedAt ? yestEntry : null)
      setChapterDays(chDays)
      setAllUserAnswers(allAns)
      setChapterAnswers(allAns.filter((a) => a.date >= chapter.startDate && a.date <= effectiveEnd))
      setChapterLinks(chLinks)

      // Missing days in the last 3 days for backfill banner
      const missing: string[] = []
      for (let i = 1; i <= 3; i++) {
        const pastDate = addDays(todayStr, -i)
        if (pastDate >= chapter.startDate) {
          const pastDay = await dayRepo.getDay(pastDate)
          if (!pastDay || pastDay.deletedAt) {
            missing.push(pastDate)
          }
        }
      }
      setMissingDays(missing)

      try {
        const { context, dateStr } = await buildGreetingContext(new Date())
        const res = evaluateGreetings(context, dateStr, undefined, {
          greetingSettings: effectiveSettings.greetingSettings,
        })
        setGreetingText(res.text)
      } catch {
        setGreetingText('Welcome back.')
      }

      try {
        setBackupStatus(await getBackupStatus())
      } catch {
        // Ignore backup status failures
      }

      setRefreshToken((t) => t + 1)
    } catch {
      showToast('Unable to refresh journal data right now.')
    } finally {
      setIsInitialLoading(false)
    }
  }, [
    chapterRepo,
    chartRepo,
    cycleRepo,
    dayRepo,
    formRepo,
    libraryRepo,
    todayStr,
    yesterdayDate,
    effectiveSettings.greetingSettings,
  ])

  useEffect(() => {
    void loadState()
  }, [
    loadState,
    appSettings?.formWindowEnd,
    appSettings?.formWindowStart,
    appSettings?.windowEndHour,
    appSettings?.windowStartHour,
    appSettings?.heatmapMarker,
    appSettings?.dayIdentifiers.colour,
    appSettings?.dayIdentifiers.sticker,
    appSettings?.dayIdentifiers.word,
    appSettings?.modules.cycle,
    appSettings?.modules.trackingExtras?.streaks,
    appSettings?.modules.trackingExtras?.targets,
    appSettings?.modules.trackingExtras?.addedLater,
    appSettings?.greetingSettings,
  ])

  const handleHomeBackupNow = async () => {
    setIsBackingUp(true)
    try {
      const { filename, blob } = await exportFullBackupZip()
      const outcome = await downloadOrShareFile(filename, blob)
      if (outcome === 'cancelled') {
        showToast('Backup share cancelled')
        return
      }
      await settingsRepo.setSetting('last_backup_timestamp', Date.now())
      setBackupStatus(await getBackupStatus())
      setIsBackupNudgeDismissed(false)
      showToast('Verified full backup created!')
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Failed to create backup')
    } finally {
      setIsBackingUp(false)
    }
  }

  const handleUseStarterPack = async () => {
    try {
      await importFormPack(starterPackRaw as unknown as FormPack)
      showToast('Starter form pack imported successfully!')
      await loadState()
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Error importing pack')
    }
  }

  const handleSeeAppScopeDemo = async () => {
    setIsSeedingDemo(true)
    try {
      const { seedFreshDemoExperience } = await import('../../tools/demoData')
      const stats = await seedFreshDemoExperience()
      showToast(
        `Demo ready: ${stats.chaptersCount} chapters, ${stats.daysCount} days, ${stats.insightsCount} insights!`
      )
      await loadState()
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Failed to prepare demo data')
    } finally {
      setIsSeedingDemo(false)
    }
  }

  const openFormForDate = (targetDate: string, partId?: string) => {
    setModalDate(targetDate)
    setModalInitialPartId(partId)
    setIsModalOpen(true)
  }

  const handleOpenReadingView = (targetDate: string, isClosed: boolean) => {
    if (onNavigateToDay) {
      onNavigateToDay(targetDate)
    } else if (onNavigateToProfileBrowse) {
      onNavigateToProfileBrowse(targetDate)
    } else if (!isClosed) {
      openFormForDate(targetDate)
    }
  }

  const handleSaveChapterTitle = async (newTitle: string) => {
    if (!activeChapter) return
    const updated = { ...activeChapter, title: newTitle, updatedAt: Date.now() }
    await chapterRepo.updateChapter(updated)
    setActiveChapter(updated)
    showToast('Chapter name updated')
  }

  const handleSaveChapterSummary = async (newSummary: string) => {
    if (!activeChapter) return
    const updated = { ...activeChapter, summary: newSummary, updatedAt: Date.now() }
    await chapterRepo.updateChapter(updated)
    setActiveChapter(updated)
    showToast('Chapter summary updated')
  }

  const handleSavePlannedEndDate = async (newPlannedEndDate: string) => {
    if (!activeChapter) return
    const updated = await chapterRepo.updatePlannedEndDate(
      activeChapter.id,
      newPlannedEndDate,
      todayStr
    )
    setActiveChapter(updated)
    void syncChapterCeremonySchedule({
      plannedEndDate: updated.plannedEndDate,
      ceremonyTime: effectiveSettings.ceremonyTime,
      dayChangeTime: windowEndStr,
      ceremonyReminder: effectiveSettings.ceremonyReminder,
      isClosed: false,
    })
    showToast('Chapter end date updated!')
    await loadState()
  }

  const handleOpenPreview = async () => {
    if (!activeChapter) return
    try {
      const updated = await chapterRepo.consumeStorybookPreview(activeChapter.id, todayStr)
      setActiveChapter(updated)
      setIsBookPreviewOpen(true)
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Preview is unavailable')
    }
  }

  const historySpanDays = useMemo(() => {
    if (allUserDays.length === 0) return 0
    const earliest = allUserDays.map((d) => d.date).sort()[0]
    return earliest ? Math.max(0, daysBetween(earliest, todayStr)) : 0
  }, [allUserDays, todayStr])

  const progress = activeChapter
    ? getChapterProgress(activeChapter, todayStr)
    : { currentDayNumber: 1, totalDays: 28, daysRemaining: 27 }
  const isDayOne = progress.currentDayNumber <= 1 && chapterDays.length === 0

  const todaySticker = todayDay?.stickerId
    ? getStickerById(todayDay.stickerId, customStickers)
    : undefined

  const draftProgress = useMemo(() => {
    void isModalOpen
    void refreshToken
    if (todayDay || !activeChapter || parts.length === 0) return null
    try {
      const raw = localStorage.getItem(`trinqle_draft_${todayStr}`)
      if (!raw) return null
      const parsed = JSON.parse(raw) as {
        answers?: Record<string, Record<number, AnswerValue>>
      }
      if (!parsed.answers || typeof parsed.answers !== 'object') return null
      const qById = new Map(questions.map((q) => [q.id, q]))
      const partById = new Map(parts.map((p) => [p.id, p]))
      const draftAnswers: Answer[] = []
      for (const [partId, instances] of Object.entries(parsed.answers)) {
        const part = partById.get(partId)
        const q = part ? qById.get(part.questionId) : undefined
        if (!part || !q) continue
        for (const [instStr, val] of Object.entries(instances || {})) {
          if (val === null || val === undefined) continue
          draftAnswers.push({
            id: `draft_${partId}_${instStr}`,
            date: todayStr,
            questionId: q.id,
            partId,
            value: val,
            instance: Number(instStr) || 0,
            createdAt: 0,
            updatedAt: 0,
          })
        }
      }
      const metrics = getDayFillMetrics({
        date: todayStr,
        snapshot: { sections, questions, parts },
        dayAnswers: draftAnswers,
        cycles,
        chapterBounds: {
          startDate: activeChapter.startDate,
          endDate: activeChapter.plannedEndDate,
        },
      })
      if (metrics.answeredReachable <= 0 || metrics.totalReachable <= 0) return null
      return { answered: metrics.answeredReachable, total: metrics.totalReachable }
    } catch {
      return null
    }
  }, [todayDay, activeChapter, parts, questions, sections, cycles, todayStr, isModalOpen, refreshToken])

  const cycleBanner = useMemo(() => {
    if (!effectiveSettings.modules.cycle) return null
    const summary = getCycleBannerSummary({
      cycles,
      todayLogicalDate: todayStr,
      predictionsEnabled: Boolean(effectiveSettings.cyclePredictions),
    })
    return {
      dayLabel: summary.dayLabel,
      phaseLabel: summary.phaseLabel,
      countdownLabel: summary.countdownLabel,
    }
  }, [effectiveSettings.modules.cycle, effectiveSettings.cyclePredictions, cycles, todayStr])

  return (
    <div className="space-y-4 pb-20">
      {toastMessage && (
        <div
          role="status"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-[var(--color-ink)] text-[var(--color-surface)] text-xs font-semibold py-1.5 px-4 rounded-full shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      {/* 1. Thin Swipeable Banner Region (Chapter banner + Cycle banner when enabled) */}
      {activeChapter && (
        <HomeBannerCarousel
          activeChapter={activeChapter}
          todayLogicalDate={todayStr}
          ceremonyTimeLabel={formatTimeByPreference(effectiveSettings.ceremonyTime, timeFormat)}
          previewsRemaining={Math.max(0, 3 - (activeChapter.previewCount ?? 0))}
          isPreCloseDismissed={isPreCloseDismissed}
          cycleBanner={cycleBanner}
          onDismissPreClose={() => setIsPreCloseDismissed(true)}
          onOpenChapterDetails={() => setIsChapterDetailsOpen(true)}
          onOpenBuilder={() => setIsBuilderOpen(true)}
          onOpenPreview={progress.daysRemaining <= 2 ? () => void handleOpenPreview() : undefined}
          onOpenCyclePopup={onOpenCyclePopup}
        />
      )}

      {/* Sunday Insights Prompt Banner */}
      {now.getDay() === 0 && !isSundayPromptDismissed && (
        <div className="p-3 bg-[var(--color-accent3)]/10 border-2 border-[var(--color-accent3)]/40 rounded-[var(--radius-m)] flex items-center justify-between shadow-xs">
          <div className="flex items-center space-x-2.5">
            <div className="w-8 h-8 rounded-full bg-[var(--color-accent3)]/20 flex items-center justify-center text-[var(--color-accent3)] shrink-0">
              <Sparkles size={16} />
            </div>
            <div>
              <h4 className="text-xs font-bold text-[var(--color-ink)]">Sunday Insights Ready</h4>
              <p className="text-[11px] text-[var(--color-ink-soft)]">
                Analyze correlations, streak records, and weekly patterns.
              </p>
            </div>
          </div>
          <div className="flex items-center space-x-1.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigateToInsights?.()}
              className="px-2.5 py-1 bg-[var(--color-accent3)] text-[var(--color-on-accent,white)] rounded-lg text-xs font-bold hover:opacity-90 transition-opacity"
            >
              Generate
            </button>
            <button
              type="button"
              data-icon-id="dismiss_banner"
              aria-label="Dismiss prompt"
              onClick={() => setIsSundayPromptDismissed(true)}
              className="p-1 text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
              title="Dismiss prompt"
            >
              <X size={14} />
            </button>
          </div>
        </div>
      )}

      {/* 2. Tonight's Form Card + Backfill Banner */}
      <TonightFormCard
        isInitialLoading={isInitialLoading}
        hasFormSections={hasFormSections}
        isCompletelyEmpty={isCompletelyEmpty}
        isSeedingDemo={isSeedingDemo}
        todayDay={todayDay}
        todaySticker={todaySticker}
        todayStr={todayStr}
        yesterdayDate={yesterdayDate}
        yesterdayDay={yesterdayDay}
        canFillYesterday={Boolean(activeChapter && yesterdayDate >= activeChapter.startDate)}
        draftProgress={draftProgress}
        windowOpen={windowOpen}
        windowStartStr={windowStartStr}
        timeFormat={timeFormat}
        missingDays={missingDays}
        isDayOne={isDayOne}
        onOpenFormForDate={(d) => openFormForDate(d)}
        onOpenImport={() => setIsImportOpen(true)}
        onOpenFormEditor={() => setIsFormEditorOpen(true)}
        onUseStarterPack={handleUseStarterPack}
        onSeeAppScopeDemo={handleSeeAppScopeDemo}
      />

      {/* 3. Companion Greeting Strip (character lives on the animated floating capture button) */}
      {greetingText && (
        <div className="sticker-card px-3.5 py-2.5 flex items-start gap-2">
          <Sparkles size={14} className="text-[var(--color-accent)] shrink-0 mt-0.5" aria-hidden="true" />
          <p className="text-xs text-[var(--color-ink)] leading-snug">
            <span className="font-bold text-[var(--color-accent)]">
              {effectiveSettings.characterName?.trim() || 'Piqsie'}:{' '}
            </span>
            <span>{greetingText}</span>
          </p>
        </div>
      )}

      {/* 4. QOTD Card Slot (Feature 15) */}
      {!isCompletelyEmpty && activeChapter && (
        <QotdCard
          enabled={Boolean(effectiveSettings.modules.qotd)}
          todayLogicalDate={todayStr}
          chapterId={activeChapter.id}
          chapterStartDate={activeChapter.startDate}
          selectedThemes={effectiveSettings.qotdThemes || []}
          autoExpandTick={qotdAutoExpandTick}
          onSavedEntry={() => void loadState()}
        />
      )}

      {/* 5. Home Carousel: Chapter Heatmap + up to 5 Pinned Charts (Feature 11) */}
      {activeChapter && (
        <HomeCarousel
          chapter={activeChapter}
          chapterDays={chapterDays}
          allUserDays={allUserDays}
          answers={chapterAnswers}
          answerLinks={chapterLinks}
          sections={sections}
          questions={questions}
          parts={parts}
          libraries={libraries}
          items={items}
          cycles={cycles}
          homeCharts={homeCharts}
          todayLogicalDate={todayStr}
          weekStart={weekStart}
          windowStart={windowStartStr}
          windowEnd={windowEndStr}
          dayBoundaryMinutes={dayBoundaryMinutes}
          timeFormat={timeFormat}
          heatmapMarker={effectiveSettings.heatmapMarker}
          addedLaterEnabled={Boolean(effectiveSettings.modules.trackingExtras?.addedLater)}
          trackingExtras={effectiveSettings.modules.trackingExtras}
          allUserAnswers={allUserAnswers}
          dayIdentifiers={effectiveSettings.dayIdentifiers}
          customStickers={customStickers}
          wordNameMap={wordNameMap}
          onOpenReadingView={handleOpenReadingView}
          onFillDate={openFormForDate}
        />
      )}

      {/* 6. Standalone Month Calendar Card (Feature 8) */}
      <MonthCalendarCard
        todayLogicalDate={todayStr}
        weekStart={weekStart}
        timeFormat={timeFormat}
        chapters={allChapters}
        parts={parts}
        questions={questions}
        items={items}
        dayIdentifiers={effectiveSettings.dayIdentifiers}
        cycleEnabled={Boolean(effectiveSettings.modules.cycle)}
        defaultLayerMode={effectiveSettings.calendarLayer}
        customStickers={customStickers}
        wordNameMap={wordNameMap}
        refreshToken={refreshToken}
        onOpenReadingView={handleOpenReadingView}
        onPartsChanged={() => void loadState()}
      />

      {/* 7. Prominent Backup Warning (shown only when >2 weeks without backup) */}
      <HomeBackupBar
        backupStatus={backupStatus}
        historySpanDays={historySpanDays}
        isNudgeDismissed={isBackupNudgeDismissed}
        isBackingUp={isBackingUp}
        onBackupNow={handleHomeBackupNow}
        onDismissNudge={() => setIsBackupNudgeDismissed(true)}
      />

      {/* Nightly Form Modal */}
      {isModalOpen && (
        <Suspense fallback={null}>
          <NightlyFormModal
            isOpen={isModalOpen}
            date={modalDate}
            chapterId={activeChapter?.id || ''}
            todayLogicalDate={todayStr}
            initialPartId={modalInitialPartId}
            timeFormat={timeFormat}
            onClose={() => {
              setIsModalOpen(false)
              setModalInitialPartId(undefined)
            }}
            onCycleChanged={() => void loadState()}
            onOpenCyclePage={onOpenCyclePage}
            onSaved={() => {
              showToast('Night saved successfully!')
              void loadState()
              void checkFirstNightPrompt()
              if (modalDate === todayStr && activeChapter?.status === 'open' && effectiveSettings.modules.qotd) {
                setQotdAutoExpandTick((t) => t + 1)
              }
            }}
          />
        </Suspense>
      )}

      {/* Chapter Details Modal */}
      {isChapterDetailsOpen && activeChapter && (
        <ChapterDetailsModal
          isOpen={isChapterDetailsOpen}
          chapter={activeChapter}
          daysRemaining={progress.daysRemaining}
          todayLogicalDate={todayStr}
          isDevMode={isDevToolsEnabled()}
          onClose={() => setIsChapterDetailsOpen(false)}
          onSaveTitle={handleSaveChapterTitle}
          onSaveSummary={handleSaveChapterSummary}
          onSavePlannedEndDate={handleSavePlannedEndDate}
          onOpenBuilder={() => setIsBuilderOpen(true)}
          onOpenStorybookPreview={() => void handleOpenPreview()}
          onCloseChapterDev={() => setIsChapterGateOpen(true)}
        />
      )}

      {isBookPreviewOpen && activeChapter && (
        <ErrorBoundary compact fallbackLabel="Unable to open Storybook preview">
          <Suspense fallback={null}>
            <BookViewer
              chapterId={activeChapter.id}
              onClose={() => setIsBookPreviewOpen(false)}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Form-style Storybook Builder */}
      {isBuilderOpen && activeChapter && (
        <Suspense fallback={null}>
          <StorybookBuilderModal
            isOpen={isBuilderOpen}
            chapterId={activeChapter.id}
            daysRemaining={progress.daysRemaining}
            todayLogicalDate={todayStr}
            onSaved={() => void loadState()}
            onClose={() => {
              setIsBuilderOpen(false)
              void loadState()
            }}
          />
        </Suspense>
      )}

      {/* Chapter Closing Ceremony Gate */}
      {isChapterGateOpen && activeChapter && (
        <Suspense fallback={null}>
          <ChapterGate
            isOpen={isChapterGateOpen}
            chapter={activeChapter}
            todayLogicalDate={todayStr}
            onChapterClosed={(next) => {
              setIsChapterGateOpen(false)
              setActiveChapter(next)
              showToast(`Chapter closed! Welcome to ${next.title || 'Next Chapter'}`)
              void loadState()
            }}
          />
        </Suspense>
      )}

      {/* Import Dialog */}
      {isImportOpen && (
        <ImportDialog
          isOpen={isImportOpen}
          onClose={() => setIsImportOpen(false)}
          onSuccess={() => {
            showToast('Imported successfully!')
            void loadState()
          }}
        />
      )}

      {/* Form Editor Screen */}
      {isFormEditorOpen && (
        <Suspense fallback={null}>
          <FormEditorScreen
            isOpen={isFormEditorOpen}
            onSaved={() => showToast('Form saved')}
            onClose={() => {
              setIsFormEditorOpen(false)
              void loadState()
            }}
          />
        </Suspense>
      )}

      {/* First-Night Push Notification Prompt */}
      {showFirstNightPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs animate-in fade-in">
          <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] p-5 space-y-4 shadow-xl">
            <div className="flex items-center space-x-2 text-[var(--color-accent)] font-bold text-sm">
              <BellRing size={20} />
              <span>Enable daily reminders?</span>
            </div>
            <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
              {effectiveSettings.characterName?.trim() || 'Piqsie'} can send a gentle nudge at{' '}
              {formatTimeByPreference(windowStartStr, timeFormat)} when tonight&apos;s journal is
              open. Zero journal content ever leaves your device.
            </p>
            <div className="flex items-center space-x-2 pt-1">
              <button
                type="button"
                onClick={() => {
                  saveAppSetting('firstNightPromptShown', true).catch(() => {})
                  setShowFirstNightPrompt(false)
                }}
                className="flex-1 py-2 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] hover:bg-[var(--color-line)]/50 active:scale-95"
              >
                Not now
              </button>
              <button
                type="button"
                onClick={async () => {
                  saveAppSetting('firstNightPromptShown', true).catch(() => {})
                  setShowFirstNightPrompt(false)
                  const res = await enableDeviceReminders(
                    {
                      ...loadNotificationPrefs(),
                      chapterPlannedEndDate: activeChapter?.plannedEndDate,
                    },
                    {
                      ceremonyTime: effectiveSettings.ceremonyTime,
                      dayChangeTime: windowEndStr,
                    }
                  )
                  if (res.success) {
                    showToast(
                      `Daily reminder set for ${formatTimeByPreference(windowStartStr, timeFormat)}`
                    )
                  } else {
                    showToast(res.error || 'Notifications could not be enabled')
                  }
                }}
                className="flex-1 py-2 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold shadow-xs hover:opacity-90 active:scale-95"
              >
                Enable reminders
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
