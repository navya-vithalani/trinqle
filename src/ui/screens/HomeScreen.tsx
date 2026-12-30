import React, { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { Inbox, Moon, Plus, Sparkles, Upload } from 'lucide-react'
import {
  CaptureRepository,
  ChapterRepository,
  CycleRepository,
  DayRepository,
  DraftRepository,
  EntryRepository,
  StudioRepository,
} from '../../data/repositories'
import type { Chapter, Cycle, Day, Entry, Jar, Trinket } from '../../data/types'
import { getAppIconShapeClass } from '../../core/appIconShape'
import { getBackupStatus, type BackupStatusInfo } from '../../core/backupV5'
import { getChapterProgress, isCeremonyDue } from '../../core/chapters'
import { getColorSwatch } from '../../core/colors'
import { resolveStudioIconComponent } from '../../core/questionIcons'
import { describeShowWhenRule, isJarActiveNow, type ShowWhenContext } from '../../core/showWhen'
import { syncChapterPlannedEndDate } from '../../core/notifications/client'
import { buildGreetingContext, evaluateGreetings } from '../../core/greetings'
import { addDays, isDayReviewWindowOpen, logicalDateFromBoundary } from '../../core/logicalDay'
import { formatDateForUser, formatTimeByPreference, type AppSettings } from '../../core/settings'
import { BUILTIN_STICKERS, loadCustomStickerItems, type StickerItem } from '../../core/stickers'
import { ChapterDetailsModal } from '../components/ChapterDetailsModal'
import { PracticeModeModal } from '../components/PracticeModeModal'
import {
  loadDashboardSnapshot,
  unpinDashboardHomeChart,
  type DashboardChartCard,
} from '../../core/dashboardCharts'
import { HomeChartCarousel } from '../charts/HomeChartCarousel'
import { CharacterStage } from '../components/CharacterStage'
import { BasicCalendarCard } from '../home/BasicCalendarCard'
import { HomeBackupBar } from '../home/HomeBackupBar'
import { HomeBannerCarousel } from '../home/HomeBannerCarousel'

const JarModal = lazy(() =>
  import('./JarModal').then((m) => ({ default: m.JarModal }))
)
const StorybookBuilderModal = lazy(() =>
  import('../book/StorybookBuilderModal').then((m) => ({ default: m.StorybookBuilderModal }))
)

interface HomeScreenProps {
  refreshTick?: number
  appSettings: AppSettings
  onOpenStudio: (options?: { openImport?: boolean; sample?: 'starter'; openGallery?: boolean }) => void
  onOpenCyclePopup?: () => void
  onOpenInbox?: () => void
  onOpenQuickCapture?: (anchorRect?: { x: number; y: number }) => void
  onOpenDayReview?: (req: { date: string; readOnly?: boolean; initialStep?: number }) => void
  onOpenDayPage?: (date: string) => void
  onOpenSettings?: () => void
  onOpenDashboard?: () => void
  onOpenClosingCeremony?: (chapter: Chapter) => void
  onOpenPreviewStorybook?: (chapter: Chapter) => Promise<void> | void
}

interface SortableHomeJarTileProps {
  jar: Jar
  shapeClass: string
  activeNow: boolean
  count: number
  onPress: () => void
}

const SortableHomeJarTile: React.FC<SortableHomeJarTileProps> = ({
  jar,
  shapeClass,
  activeNow,
  count,
  onPress,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: jar.id,
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 20 : undefined,
  }

  const Icon = resolveStudioIconComponent(jar.icon)
  const swatch = getColorSwatch(jar.color)

  return (
    <button
      ref={setNodeRef}
      style={style}
      type="button"
      onClick={onPress}
      {...attributes}
      {...listeners}
      className={`group flex flex-col items-center gap-1.5 text-center select-none touch-manipulation transition-all active:scale-95 ${
        isDragging ? 'scale-105 opacity-65 cursor-grabbing' : 'cursor-pointer'
      } ${activeNow ? '' : 'opacity-45 grayscale-[40%]'}`}
    >
      <div className="relative">
        <span
          className={`w-14 h-14 ${shapeClass} flex items-center justify-center border-2 border-[var(--color-line)] shadow-sm transition-transform group-hover:scale-105`}
          style={{ backgroundColor: swatch?.hex ?? 'var(--color-surface)' }}
        >
          <Icon size={24} className="text-[var(--color-ink)]" />
        </span>
        {count > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-[10px] font-bold flex items-center justify-center border border-[var(--color-surface)] shadow-xs">
            {count}
          </span>
        )}
      </div>
      <span className="text-xs font-bold text-[var(--color-ink)] leading-tight break-words whitespace-normal max-w-[96px]">
        {jar.title}
      </span>
    </button>
  )
}

function getJarGridColsClass(jarCount: number): 'grid-cols-3' | 'grid-cols-4' {
  if (jarCount <= 0) return 'grid-cols-3'
  const empty3 = (3 - (jarCount % 3)) % 3
  const empty4 = (4 - (jarCount % 4)) % 4
  return empty4 < empty3 ? 'grid-cols-4' : 'grid-cols-3'
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  refreshTick = 0,
  appSettings,
  onOpenStudio,
  onOpenCyclePopup,
  onOpenInbox,
  onOpenQuickCapture,
  onOpenDayReview,
  onOpenDayPage,
  onOpenSettings,
  onOpenDashboard,
  onOpenClosingCeremony,
  onOpenPreviewStorybook,
}) => {
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )
  const [openJarId, setOpenJarId] = useState<string | null>(null)
  const [jars, setJars] = useState<Jar[]>([])
  const [trinkets, setTrinkets] = useState<Trinket[]>([])
  const [entriesOnDate, setEntriesOnDate] = useState<Entry[]>([])
  const [cycles, setCycles] = useState<Cycle[]>([])
  const [closedChapters, setClosedChapters] = useState<Chapter[]>([])
  const [openChapter, setOpenChapter] = useState<Chapter | null>(null)
  const [todayDay, setTodayDay] = useState<Day | null>(null)
  const [allDays, setAllDays] = useState<Day[]>([])
  const [allEntries, setAllEntries] = useState<Entry[]>([])
  const [stickersById, setStickersById] = useState<Map<string, StickerItem>>(
    () => new Map(BUILTIN_STICKERS.map((s) => [s.id, s]))
  )
  const [incompletePastDates, setIncompletePastDates] = useState<string[]>([])
  const [chapterDetailsOpen, setChapterDetailsOpen] = useState(false)
  const [practiceModalOpen, setPracticeModalOpen] = useState(false)
  const [builderOpen, setBuilderOpen] = useState(false)
  const [practiceToast, setPracticeToast] = useState<string | null>(null)
  const [preCloseDismissed, setPreCloseDismissed] = useState(false)
  const [previewsUsed, setPreviewsUsed] = useState(0)
  const [greetingText, setGreetingText] = useState('')
  const [inactiveJarPrompt, setInactiveJarPrompt] = useState<Jar | null>(null)
  const [inactiveDayReviewPromptOpen, setInactiveDayReviewPromptOpen] = useState(false)
  const [inboxCount, setInboxCount] = useState(0)
  const [inboxSummary, setInboxSummary] = useState('')
  const [backupStatus, setBackupStatus] = useState<BackupStatusInfo | null>(null)
  const [backupBarDismissed, setBackupBarDismissed] = useState(false)
  const [pinnedHomeCharts, setPinnedHomeCharts] = useState<DashboardChartCard[]>([])
  const [loading, setLoading] = useState(true)
  const [hasLoaded, setHasLoaded] = useState(false)

  const todayDate = useMemo(
    () => logicalDateFromBoundary(new Date(), appSettings.dayStartsAt),
    [appSettings.dayStartsAt]
  )

  const [hoursStr, minsStr] = appSettings.dayStartsAt.split(':')
  const dayBoundaryMinutes = Number(hoursStr || 3) * 60 + Number(minsStr || 0)

  const loadHome = useCallback(async () => {
    setLoading(true)
    try {
      const studioRepo = new StudioRepository()
      const entryRepo = new EntryRepository()
      const cycleRepo = new CycleRepository()
      const chapterRepo = new ChapterRepository()
      const dayRepo = new DayRepository()
      const captureRepo = new CaptureRepository()
      const draftRepo = new DraftRepository()

      const [
        activeJars,
        activeTrinkets,
        dayEntries,
        everyDay,
        everyEntry,
        allCycles,
        allChapters,
        currentDayRecord,
        greet,
        inboxCaptures,
        inboxDrafts,
        jarDrafts,
        bStatus,
        customStickers,
        dashSnap,
      ] = await Promise.all([
        studioRepo.getJars(),
        studioRepo.getTrinkets(),
        entryRepo.getEntriesForDate(todayDate),
        dayRepo.getAllDays(),
        entryRepo.getAllEntries(),
        cycleRepo.getAllCycles(),
        chapterRepo.getAllChapters(),
        dayRepo.getDay(todayDate),
        buildGreetingContext(new Date()).catch(() => null),
        captureRepo.listCaptures({ status: 'inbox' }).catch(() => []),
        draftRepo.listEntryDrafts({ savedOnly: true }).catch(() => []),
        draftRepo.listJarDrafts({ savedOnly: true }).catch(() => []),
        getBackupStatus().catch(() => null),
        loadCustomStickerItems().catch(() => []),
        loadDashboardSnapshot(todayDate).catch(() => null),
      ])

      const activeCh = allChapters.find((c) => !c.deletedAt && c.status === 'open')
      setClosedChapters(allChapters.filter((c) => !c.deletedAt && c.status === 'closed'))
      if (activeCh && typeof localStorage !== 'undefined') {
        const stored = Number(localStorage.getItem(`trinqle_previews_${activeCh.id}`) ?? '0')
        setPreviewsUsed(Number.isFinite(stored) && stored > 0 ? stored : 0)
      } else {
        setPreviewsUsed(0)
      }
      setJars(activeJars)
      setTrinkets(activeTrinkets)
      setEntriesOnDate(dayEntries)
      setAllDays(everyDay)
      setAllEntries(everyEntry)
      setCycles(allCycles)
      setOpenChapter(activeCh ?? null)
      setTodayDay(currentDayRecord ?? null)
      setPinnedHomeCharts(dashSnap?.pinnedHomeCharts ?? [])
      const sMap = new Map<string, StickerItem>(BUILTIN_STICKERS.map((s) => [s.id, s]))
      for (const s of customStickers) sMap.set(s.id, s)
      setStickersById(sMap)

      if (activeCh && activeCh.startDate < todayDate) {
        const yesterday = addDays(todayDate, -1)
        const existingDays = await dayRepo.getDaysInDateRange(activeCh.startDate, yesterday)
        const savedSet = new Set(existingDays.filter((d) => Boolean(d.savedAt)).map((d) => d.date))
        const missing: string[] = []
        let cursor = activeCh.startDate
        let guard = 0
        while (cursor <= yesterday && guard < 180) {
          if (!savedSet.has(cursor)) {
            missing.push(cursor)
          }
          cursor = addDays(cursor, 1)
          guard += 1
        }
        setIncompletePastDates(missing)
      } else {
        setIncompletePastDates([])
      }

      const totalWaiting = inboxCaptures.length + inboxDrafts.length + jarDrafts.length
      setInboxCount(totalWaiting)
      if (totalWaiting > 0) {
        const typeOrder = ['text', 'voice', 'photo', 'video'] as const
        const capByType = new Map<string, number>()
        for (const c of inboxCaptures) {
          capByType.set(c.type, (capByType.get(c.type) ?? 0) + 1)
        }
        const parts: string[] = []
        for (const tp of typeOrder) {
          const n = capByType.get(tp) ?? 0
          if (n > 0) parts.push(`${n} ${tp}`)
        }
        const trinketMap = new Map(activeTrinkets.map((t) => [t.id, t.title]))
        const jarMap = new Map(activeJars.map((j) => [j.id, j.title]))
        const draftByLabel = new Map<string, number>()
        for (const d of inboxDrafts) {
          const title = trinketMap.get(d.trinketId) ?? 'Entry'
          draftByLabel.set(title, (draftByLabel.get(title) ?? 0) + 1)
        }
        for (const jd of jarDrafts) {
          const title = jarMap.get(jd.jarId) ?? 'Check-in'
          draftByLabel.set(title, (draftByLabel.get(title) ?? 0) + 1)
        }
        for (const [title, n] of draftByLabel.entries()) {
          if (n > 0) parts.push(`${n} ${title} ${n === 1 ? 'draft' : 'drafts'}`)
        }
        setInboxSummary(parts.join(' · '))
      } else {
        setInboxSummary('')
      }
      setBackupStatus(bStatus)

      if (greet) {
        const evaluated = evaluateGreetings(greet.context, greet.dateStr, undefined, {
          greetingSettings: appSettings.greetingSettings,
        })
        setGreetingText(evaluated.text)
      }
    } finally {
      setLoading(false)
      setHasLoaded(true)
    }
  }, [todayDate, appSettings.greetingSettings])

  useEffect(() => {
    void loadHome()
  }, [loadHome, refreshTick])

  const cycleActiveToday = useMemo(
    () =>
      cycles.some(
        (c) => !c.deletedAt && c.startDate <= todayDate && (!c.endDate || c.endDate >= todayDate)
      ),
    [cycles, todayDate]
  )

  const isDateClosed = useCallback(
    (d: string) =>
      closedChapters.some(
        (c) => d >= c.startDate && d <= (c.endDate || c.plannedEndDate)
      ),
    [closedChapters]
  )

  const showWhenCtx: ShowWhenContext = useMemo(
    () => ({
      date: todayDate,
      now: new Date(),
      dayStartsAt: appSettings.dayStartsAt,
      cycleActive: cycleActiveToday,
      chapterBounds: openChapter
        ? {
            startDate: openChapter.startDate,
            endDate: openChapter.endDate || openChapter.plannedEndDate,
          }
        : undefined,
    }),
    [todayDate, appSettings.dayStartsAt, cycleActiveToday, openChapter]
  )

  const entryCountByJar = useMemo(() => {
    const jarByTrinket = new Map(trinkets.map((t) => [t.id, t.jarId]))
    const counts = new Map<string, number>()
    for (const entry of entriesOnDate) {
      if (entry.parentEntryId) continue
      const jId = jarByTrinket.get(entry.trinketId)
      if (jId) counts.set(jId, (counts.get(jId) ?? 0) + 1)
    }
    return counts
  }, [trinkets, entriesOnDate])

  const jarShapeClass = getAppIconShapeClass(appSettings.themeId)

  const displayChapter: Chapter = useMemo(
    () =>
      openChapter ?? {
        id: 'practice-chapter',
        title: 'Practice Mode',
        startDate: todayDate,
        plannedEndDate: addDays(todayDate, 27),
        status: 'open',
        themeId: appSettings.themeId,
        characterId: appSettings.characterId,
        createdAt: 0,
        updatedAt: 0,
      },
    [openChapter, todayDate, appSettings.themeId, appSettings.characterId]
  )
  const chapterProgress = getChapterProgress(displayChapter, todayDate)
  const ceremonyDueNow = openChapter
    ? isCeremonyDue(openChapter, new Date(), appSettings.ceremonyTime, appSettings.dayStartsAt)
    : false
  const previewsRemaining = Math.max(0, 3 - previewsUsed)
  const ceremonyTimeLabel = formatTimeByPreference(
    appSettings.ceremonyTime || '09:00',
    appSettings.timeFormat
  )
  const reviewWindowOpen = isDayReviewWindowOpen(
    new Date(),
    appSettings.dayReviewStart,
    appSettings.dayReviewEnd,
    appSettings.dayReviewAlwaysOpen
  )

  return (
    <div className="space-y-5 pb-6">
      {practiceToast && (
        <div
          role="status"
          className="px-3.5 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-ink)]"
        >
          {practiceToast}
        </div>
      )}

      {/* Chapter Strip Carousel (Practice Mode or Open Chapter) */}
      <section className="space-y-1">
        {!hasLoaded && !openChapter ? (
          <div
            aria-label="Loading chapter"
            className="w-full h-[64px] rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-surface)]/70 animate-pulse"
          />
        ) : (
        <HomeBannerCarousel
          activeChapter={displayChapter}
          todayLogicalDate={todayDate}
          ceremonyTimeLabel={ceremonyTimeLabel}
          ceremonyDue={ceremonyDueNow}
          previewsRemaining={previewsRemaining}
          isPreCloseDismissed={preCloseDismissed}
          isPracticeMode={!openChapter}
          scheduledChapterStart={appSettings.scheduledChapterStart}
          cycleBanner={
            appSettings.modules.cycle
              ? {
                  dayLabel: cycleActiveToday ? 'Period active' : 'Cycle',
                  phaseLabel: cycleActiveToday ? 'Flow logged today' : 'Cycle check-in',
                  countdownLabel: null,
                }
              : null
          }
          onDismissPreClose={() => setPreCloseDismissed(true)}
          onOpenChapterDetails={() => setChapterDetailsOpen(true)}
          onOpenPracticeDetails={() => setPracticeModalOpen(true)}
          onOpenBuilder={() => setBuilderOpen(true)}
          onOpenPreview={
            openChapter && onOpenPreviewStorybook
              ? () => {
                  if (previewsRemaining <= 0) return
                  const nextUsed = previewsUsed + 1
                  setPreviewsUsed(nextUsed)
                  try {
                    localStorage.setItem(`trinqle_previews_${openChapter.id}`, String(nextUsed))
                  } catch {
                    // Ignore storage quota issues
                  }
                  void onOpenPreviewStorybook(openChapter)
                }
              : undefined
          }
          onOpenCyclePopup={onOpenCyclePopup}
        />
        )}
      </section>

      {/* Overdue Backup Reminder directly below Chapter strip */}
      {!backupBarDismissed && (
        <HomeBackupBar
          status={backupStatus}
          onDismiss={() => setBackupBarDismissed(true)}
          onBackedUp={() => void loadHome()}
        />
      )}

      {/* Waiting Inbox & Drafts Banner directly below Chapter strip */}
      {inboxCount > 0 && (
        <button
          type="button"
          onClick={() => onOpenInbox?.()}
          className="w-full sticker-card p-3 border-[var(--color-accent)]/45 bg-[var(--color-accent)]/10 flex items-center gap-3 text-left active:scale-[0.99] transition-transform"
        >
          <div className="relative shrink-0">
            <span className="w-9 h-9 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] flex items-center justify-center">
              <Inbox size={17} />
            </span>
            <span
              aria-hidden="true"
              className="absolute -top-1.5 -right-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-[var(--color-ink)] text-[var(--color-on-ink,white)] text-[10px] font-extrabold flex items-center justify-center border border-[var(--color-surface)] shadow-xs"
            >
              {inboxCount}
            </span>
          </div>
          <div className="min-w-0 flex-1 space-y-0.5">
            <p className="text-xs font-extrabold text-[var(--color-ink)]">
              {inboxCount === 1 ? '1 item waiting in Inbox' : `${inboxCount} items waiting in Inbox`}
            </p>
            {inboxSummary && (
              <p className="text-[11px] font-medium text-[var(--color-ink-soft)] break-words whitespace-normal">
                {inboxSummary}
              </p>
            )}
          </div>
        </button>
      )}

      {/* Incomplete Past Days Banner (open chapter days before today without savedAt) */}
      {incompletePastDates.length > 0 && onOpenDayReview && (
        <div className="rounded-2xl border border-[var(--color-warn)]/40 bg-[var(--color-warn)]/10 p-3.5 space-y-2">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-0.5">
              <p className="text-xs font-extrabold text-[var(--color-ink)]">
                {incompletePastDates.length} incomplete past{' '}
                {incompletePastDates.length === 1 ? 'day' : 'days'} in chapter
              </p>
              <p className="text-[11px] text-[var(--color-ink-soft)] break-words whitespace-normal">
                Review &amp; save past chapter days so your chapter overview stays complete.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenDayReview({ date: incompletePastDates[0] })}
              className="shrink-0 px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
            >
              Review oldest
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {incompletePastDates.slice(0, 7).map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => onOpenDayReview({ date: d })}
                className="px-2 py-0.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-semibold text-[var(--color-ink)]"
              >
                {formatDateForUser(d, { preset: appSettings.dateFormat })}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Day Review Card directly above CharacterStage (grayed out like inactive Jars when closed) */}
      <button
        type="button"
        onClick={() => {
          if (reviewWindowOpen || Boolean(todayDay?.savedAt)) {
            onOpenDayReview?.({ date: todayDate })
          } else {
            setInactiveDayReviewPromptOpen(true)
          }
        }}
        className={`w-full text-left rounded-2xl border p-3.5 flex items-start justify-between gap-3 transition-all ${
          reviewWindowOpen || Boolean(todayDay?.savedAt)
            ? 'border-[var(--color-accent)]/40 bg-[var(--color-accent)]/10 hover:bg-[var(--color-accent)]/15'
            : 'border-[var(--color-line)] bg-[var(--color-surface)] opacity-45 grayscale-[40%]'
        }`}
      >
        <div className="flex items-start gap-2.5 min-w-0">
          <span className="p-2 rounded-xl bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-accent)] shrink-0">
            <Moon size={16} />
          </span>
          <div className="min-w-0 space-y-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-xs font-extrabold text-[var(--color-ink)]">
                Day Review
              </span>
              {(reviewWindowOpen || Boolean(todayDay?.savedAt)) && (
                <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-accent)]">
                  {todayDay?.savedAt ? 'Saved today' : 'Open now'}
                </span>
              )}
            </div>
            <p className="text-[11px] text-[var(--color-ink-soft)] break-words whitespace-normal">
              {todayDay?.savedAt
                ? todayDay.highlight || 'Day saved. Tap to review or adjust anything.'
                : reviewWindowOpen
                  ? appSettings.dayReviewAlwaysOpen
                    ? '24/7 mode is on. Review today when ready.'
                    : `Window open until ${formatTimeByPreference(appSettings.dayReviewEnd, appSettings.timeFormat)}.`
                  : `Opens at ${formatTimeByPreference(appSettings.dayReviewStart, appSettings.timeFormat)}`}
            </p>
          </div>
        </div>
        {(reviewWindowOpen || Boolean(todayDay?.savedAt)) && (
          <span className="shrink-0 px-2.5 py-1 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold">
            {todayDay?.savedAt ? 'View' : 'Start'}
          </span>
        )}
      </button>

      {/* Companion Greeting Card */}
      <section className="space-y-2">
        <CharacterStage
          characterId={appSettings.characterId}
          characterName={appSettings.userName || undefined}
          greetingText={greetingText || 'Calm capture, whenever you have a moment.'}
          onStageClick={onOpenQuickCapture}
        />
      </section>

      {/* Jar App-Icon Grid or Empty-Studio Starter */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--color-ink-soft)]">
            Jars
          </h2>
          <button
            type="button"
            onClick={() => onOpenStudio()}
            className="text-xs font-semibold text-[var(--color-accent)]"
          >
            Edit in Studio
          </button>
        </div>

        {loading ? (
          <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)]">
            Loading jars...
          </div>
        ) : jars.length === 0 ? (
          <div className="sticker-card p-5 space-y-3 text-center">
            <div className="w-10 h-10 rounded-full mx-auto flex items-center justify-center border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-accent)]">
              <Sparkles size={18} />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">
                Start your Studio
              </h3>
              <p className="text-xs text-[var(--color-ink-soft)]">
                Your Studio starts empty. Create your first jar or import a sample or custom Studio JSON.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onOpenStudio()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
              >
                <Plus size={14} />
                <span>Create in Studio</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenStudio({ openImport: true, sample: 'starter' })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)]"
              >
                <Upload size={14} />
                <span>Import Studio</span>
              </button>
            </div>
          </div>
        ) : (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            onDragEnd={(event: DragEndEvent) => {
              const { active, over } = event
              if (!over || active.id === over.id) return
              const oldIndex = jars.findIndex((j) => j.id === String(active.id))
              const newIndex = jars.findIndex((j) => j.id === String(over.id))
              if (oldIndex < 0 || newIndex < 0 || oldIndex === newIndex) return
              const reordered = arrayMove(jars, oldIndex, newIndex)
              setJars(reordered)
              void new StudioRepository().reorderJars(reordered.map((j) => j.id))
            }}
          >
            <SortableContext items={jars.map((j) => j.id)} strategy={rectSortingStrategy}>
              <div className={`grid ${getJarGridColsClass(jars.length)} gap-x-3 gap-y-5 pt-1`}>
                {jars.map((jar) => {
                  const activeNow = isJarActiveNow(jar, showWhenCtx)
                  const count = entryCountByJar.get(jar.id) ?? 0
                  return (
                    <SortableHomeJarTile
                      key={jar.id}
                      jar={jar}
                      shapeClass={jarShapeClass}
                      activeNow={activeNow}
                      count={count}
                      onPress={() => {
                        if (activeNow) {
                          setOpenJarId(jar.id)
                        } else {
                          setInactiveJarPrompt(jar)
                        }
                      }}
                    />
                  )
                })}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </section>

      {/* Inactive Jar Explanation Drawer */}
      {inactiveJarPrompt && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-[var(--color-ink)]/45"
          role="dialog"
          aria-modal="true"
          aria-label="Inactive jar options"
        >
          <div className="w-full max-w-sm rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 space-y-3 shadow-xl">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">
              {inactiveJarPrompt.title} is outside its active schedule
            </h3>
            <p className="text-xs text-[var(--color-ink-soft)]">
              Rule: {describeShowWhenRule(inactiveJarPrompt.showWhen)}
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setInactiveJarPrompt(null)}
                className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setInactiveJarPrompt(null)
                  onOpenStudio()
                }}
                className="px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
              >
                Change settings
              </button>
            </div>
          </div>
        </div>
      )}

      {inactiveDayReviewPromptOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/40"
          role="dialog"
          aria-modal="true"
          aria-label="Day Review window closed"
        >
          <div className="w-full max-w-xs rounded-3xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
            <p className="text-sm font-bold text-[var(--color-ink)]">
              Day Review isn&apos;t open right now
            </p>
            <p className="text-xs text-[var(--color-ink-soft)]">
              Window opens at {formatTimeByPreference(appSettings.dayReviewStart, appSettings.timeFormat)}. You can turn on 24/7 mode or adjust window hours in Settings.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setInactiveDayReviewPromptOpen(false)}
                className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
              >
                Close
              </button>
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={() => {
                    setInactiveDayReviewPromptOpen(false)
                    onOpenSettings()
                  }}
                  className="px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
                >
                  Change settings
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Snap-aligned Chapter Heatmap + Pinned Charts Carousel */}
      <section className="space-y-2.5">
        <div className="flex items-center justify-between px-0.5">
          <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--color-ink-soft)]">
            {openChapter ? 'Chapter Progress & Charts' : 'Practice Progress & Charts'}
          </h2>
          {onOpenDashboard && (
            <button
              type="button"
              onClick={onOpenDashboard}
              className="text-xs font-semibold text-[var(--color-accent)]"
            >
              Open Dashboard
            </button>
          )}
        </div>
        <HomeChartCarousel
          chapter={displayChapter}
          todayLogicalDate={todayDate}
          days={allDays}
          entries={allEntries}
          cycles={cycles}
          dateFormat={appSettings.dateFormat}
          heatmapMarker={appSettings.heatmapMarker}
          stickersById={stickersById}
          isPracticeMode={!openChapter}
          pinnedCharts={pinnedHomeCharts}
          onSelectDate={(selectedDate) => {
            onOpenDayReview?.({ date: selectedDate, readOnly: isDateClosed(selectedDate) })
          }}
          onUnpinChart={(savedId) => {
            void unpinDashboardHomeChart(savedId).then(() => loadHome())
          }}
          onOpenDashboard={onOpenDashboard}
        />
      </section>

      <section className="space-y-2.5">
        <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--color-ink-soft)] px-0.5">
          Calendar
        </h2>
        <BasicCalendarCard
        todayLogicalDate={todayDate}
        days={allDays}
        entries={allEntries}
        cycles={cycles}
        weekStart={appSettings.weekStart}
        dateFormat={appSettings.dateFormat}
        heatmapMarker={appSettings.heatmapMarker}
        stickersById={stickersById}
        onOpenDayPage={onOpenDayPage}
        onSelectDate={(selectedDate) => {
          onOpenDayReview?.({ date: selectedDate, readOnly: isDateClosed(selectedDate) })
        }}
      />
      </section>

      {/* Near-Full-Screen Swipeable Jar Pop-Up */}
      {openJarId && (
        <Suspense fallback={null}>
          <JarModal
            isOpen
            jarId={openJarId}
            date={todayDate}
            dayBoundaryMinutes={dayBoundaryMinutes}
            showWhenCtx={showWhenCtx}
            onClose={() => {
              setOpenJarId(null)
              void loadHome()
            }}
            onChanged={() => void loadHome()}
          />
        </Suspense>
      )}

      <ChapterDetailsModal
        isOpen={chapterDetailsOpen}
        chapter={displayChapter}
        todayLogicalDate={todayDate}
        daysRemaining={chapterProgress.daysRemaining}
        isPreviewOnly={!openChapter}
        onClose={() => setChapterDetailsOpen(false)}
        onSaveDetails={async (updates) => {
          if (!openChapter) return
          const updated = await new ChapterRepository().updateChapter({
            ...openChapter,
            title: 'title' in updates ? updates.title : openChapter.title,
            summary: 'summary' in updates ? updates.summary : openChapter.summary,
            plannedEndDate: updates.plannedEndDate ?? openChapter.plannedEndDate,
          })
          setOpenChapter(updated)
          void syncChapterPlannedEndDate(updated.plannedEndDate).catch(() => {})
        }}
        onOpenStorybookBuilder={() => setBuilderOpen(true)}
        onOpenClosingCeremony={
          openChapter && onOpenClosingCeremony
            ? () => onOpenClosingCeremony(openChapter)
            : undefined
        }
      />

      {builderOpen && (
        <Suspense fallback={null}>
          <StorybookBuilderModal
            isOpen
            chapter={displayChapter}
            onClose={() => setBuilderOpen(false)}
          />
        </Suspense>
      )}

      <PracticeModeModal
        isOpen={practiceModalOpen}
        todayLogicalDate={todayDate}
        scheduledChapterStart={appSettings.scheduledChapterStart}
        onClose={() => setPracticeModalOpen(false)}
        onChanged={(msg) => {
          setPracticeToast(msg)
          void loadHome()
        }}
      />
    </div>
  )
}
