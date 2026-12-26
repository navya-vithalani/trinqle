import React, { Suspense, lazy, useState, useEffect, useCallback, useRef } from 'react'
import { App as CapacitorApp } from '@capacitor/app'
import { LocalNotifications } from '@capacitor/local-notifications'
import type { TabId } from './types'
import { Navbar } from './components/Navbar'
import { PWAUpdateBanner } from './components/PWAUpdateBanner'
import { ErrorBoundary } from './components/ErrorBoundary'
import { HomeScreen } from './screens/HomeScreen'
import { CyclePopupModal } from './cycle/CyclePopupModal'
import { PinLockScreen } from './security/PinLockScreen'
import { IconGuideModal } from './settings/IconGuideModal'
import { TermsPrivacyModal } from './settings/TermsPrivacyModal'
import { useBackLayer } from './hooks/useBackLayer'
import { ensureNativeBackButtonListener, registerRootBackHandler } from './hooks/backStack'
import { isNativeAndroid, isNativePlatform } from '../core/native/platform'
import { hideNativeSplash } from '../core/native/chrome'
import { runNativeAutoBackup } from '../core/native/autoBackup'
import { getBackupStatus, type BackupStatusInfo } from '../core/backupV5'
import { maybeCreateWeeklySnapshot } from '../core/snapshots'
import { HomeBackupReminderModal } from './home/HomeBackupReminderModal'
import { OldDataNoticeModal } from './components/OldDataNoticeModal'
import { OnboardingModal } from './onboarding/OnboardingModal'
import { syncNativeWidget } from '../core/native/widget'
import { clearNativeLaunchIntent } from '../core/native/platform'
import { parseTrinqleDeepLink } from '../core/native/deepLink'
import { syncNativeNotificationsOnBoot } from '../core/notifications/client'
import { buildGreetingContext, evaluateGreetings } from '../core/greetings'
import { hasLegacyV2Database } from '../core/legacyCleanup'
import { syncPracticeAndScheduledChapter } from '../core/practiceMode'
import type { DemoSandboxSession } from '../tools/devSandbox'
import { CompanionCaptureButton } from './capture/CompanionCaptureButton'
import { QuickCaptureSheet } from './capture/QuickCaptureSheet'
import type { OpenEntryFromCaptureRequest } from './inbox/CaptureStructuringScreen'
import type { AnswerValue, Chapter, ChapterFrozen, Cycle, EntryDraftPayload } from '../data/types'
import { isCeremonyDue, isRealChapter } from '../core/chapters'
import type { ShowWhenContext } from '../core/showWhen'
import type { AssembledBook } from '../core/book'

const DashboardScreen = lazy(() =>
  import('./screens/DashboardScreen').then((m) => ({ default: m.DashboardScreen }))
)
const InsightsScreen = lazy(() =>
  import('./screens/InsightsScreen').then((m) => ({ default: m.InsightsScreen }))
)
const ArchiveScreen = lazy(() =>
  import('./screens/ArchiveScreen').then((m) => ({ default: m.ArchiveScreen }))
)
const ProfileScreen = lazy(() =>
  import('./screens/ProfileScreen').then((m) => ({ default: m.ProfileScreen }))
)
const SettingsScreen = lazy(() =>
  import('./settings/SettingsScreen').then((m) => ({ default: m.SettingsScreen }))
)
const CycleScreen = lazy(() =>
  import('./screens/CycleScreen').then((m) => ({ default: m.CycleScreen }))
)
const ExploreScreen = lazy(() =>
  import('./screens/ExploreScreen').then((m) => ({ default: m.ExploreScreen }))
)
const TrinketHistoryModal = lazy(() =>
  import('./screens/TrinketHistoryModal').then((m) => ({ default: m.TrinketHistoryModal }))
)
const DayPageModal = lazy(() =>
  import('./screens/DayPageModal').then((m) => ({ default: m.DayPageModal }))
)
const StudioScreen = lazy(() =>
  import('./studio/StudioScreen').then((m) => ({ default: m.StudioScreen }))
)
const InboxScreen = lazy(() =>
  import('./inbox/InboxScreen').then((m) => ({ default: m.InboxScreen }))
)
const EntryModal = lazy(() =>
  import('./screens/EntryModal').then((m) => ({ default: m.EntryModal }))
)
const JarModal = lazy(() =>
  import('./screens/JarModal').then((m) => ({ default: m.JarModal }))
)
const DayReviewModal = lazy(() =>
  import('./screens/DayReviewModal').then((m) => ({ default: m.DayReviewModal }))
)
const ChapterGate = lazy(() =>
  import('./screens/ChapterGate').then((m) => ({ default: m.ChapterGate }))
)
const BookViewer = lazy(() =>
  import('./book/BookViewer').then((m) => ({ default: m.BookViewer }))
)
const StorybookBuilderModal = lazy(() =>
  import('./book/StorybookBuilderModal').then((m) => ({ default: m.StorybookBuilderModal }))
)

import { applyThemeById } from '../themes/registry'
import { ChapterRepository, CycleRepository, FactsRepository, LibraryRepository, SearchIndexRepository } from '../data/repositories'
import {
  DEFAULT_APP_SETTINGS,
  formatHeaderLogicalDate,
  loadAppSettings,
  saveAppSetting,
  subscribeSettings,
  type AppSettings,
} from '../core/settings'
import { requestPersistentStorage } from '../core/export'
import {
  logicalDateFromBoundary,
  msUntilNextLogicalDayBoundary,
} from '../core/logicalDay'
import { parseHHMMToMinutes } from '../core/timeValue'

const VALID_TABS: TabId[] = ['home', 'dashboard', 'insights', 'archive', 'profile']

/**
 * Registers a temporary Back layer while a lazy-loaded modal/screen chunk is suspended
 * so pressing Back during chunk download closes cleanly instead of exiting the screen.
 */
const LazyLayerBackGuard: React.FC<{ onCancel: () => void; children: React.ReactNode }> = ({
  onCancel,
  children,
}) => {
  useBackLayer(true, onCancel)
  return <>{children}</>
}

function getInitialTabFromUrl(): TabId {
  if (typeof window === 'undefined') return 'home'
  try {
    const params = new URLSearchParams(window.location.search)
    const tab = params.get('tab') as TabId | null
    if (tab && VALID_TABS.includes(tab)) return tab
  } catch {
    // Ignore URL errors
  }
  return 'home'
}

function getInitialPeriodActionFromUrl(): boolean {
  if (typeof window === 'undefined') return false
  try {
    const params = new URLSearchParams(window.location.search)
    return params.get('action') === 'period'
  } catch {
    return false
  }
}

function clearActionUrlParam(): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return
  try {
    const url = new URL(window.location.href)
    if (!url.searchParams.has('action')) return
    url.searchParams.delete('action')
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
  } catch {
    // Ignore history API errors
  }
}

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabId>(getInitialTabFromUrl)
  const [refreshTick, setRefreshTick] = useState(0)
  const [appSettings, setAppSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS)

  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [voiceSettingsOverlayOpen, setVoiceSettingsOverlayOpen] = useState(false)
  const [studioOverlay, setStudioOverlay] = useState<{
    openImport?: boolean
    sample?: 'starter'
    openGallery?: boolean
  } | null>(null)
  const [inboxOverlay, setInboxOverlay] = useState<{
    initialCaptureId?: string | null
  } | null>(null)
  const [standaloneEntryReq, setStandaloneEntryReq] = useState<
    (OpenEntryFromCaptureRequest & { resumeDraft?: EntryDraftPayload }) | null
  >(null)
  const [standaloneJarReq, setStandaloneJarReq] = useState<{
    jarId: string
    date: string
  } | null>(null)
  const [dayReviewReq, setDayReviewReq] = useState<{
    date: string
    readOnly?: boolean
    initialStep?: number
  } | null>(null)
  const [oldDataNoticeOpen, setOldDataNoticeOpen] = useState(false)
  const [demoSandboxSession, setDemoSandboxSession] = useState<DemoSandboxSession | null>(null)
  const [allCycles, setAllCycles] = useState<Cycle[]>([])
  const [allChapters, setAllChapters] = useState<Chapter[]>([])
  const [pendingCaptureRoute, setPendingCaptureRoute] = useState(false)
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false)
  const [quickCaptureAnchor, setQuickCaptureAnchor] = useState<{ x: number; y: number } | null>(
    null
  )
  const [backupReminderStatus, setBackupReminderStatus] = useState<BackupStatusInfo | null>(null)
  const companionBtnRef = useRef<HTMLButtonElement | null>(null)
  const [isCyclePopupOpen, setIsCyclePopupOpen] = useState(false)
  const [isCyclePageOpen, setIsCyclePageOpen] = useState(false)
  const [isExploreOpen, setIsExploreOpen] = useState(false)
  const [historyTrinketId, setHistoryTrinketId] = useState<string | null>(null)
  const [dayPageDate, setDayPageDate] = useState<string | null>(null)
  const [ceremonyChapter, setCeremonyChapter] = useState<Chapter | null>(null)
  const [ceremonyForced, setCeremonyForced] = useState(false)
  const [ceremonyBuilderChapter, setCeremonyBuilderChapter] = useState<Chapter | null>(null)
  const [ceremonyRefreshTick, setCeremonyRefreshTick] = useState(0)
  const [frozenViewerReq, setFrozenViewerReq] = useState<{
    chapterId: string
    frozen: ChapterFrozen
  } | null>(null)
  const [liveViewerReq, setLiveViewerReq] = useState<{
    chapterId: string
    assembled: AssembledBook
  } | null>(null)
  const autoCeremonyPromptedRef = useRef<Set<string>>(new Set())
  const [pendingPeriodAction, setPendingPeriodAction] = useState<boolean>(
    getInitialPeriodActionFromUrl
  )
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [settingsLoadFailed, setSettingsLoadFailed] = useState(false)
  const [isIconGuideOpen, setIsIconGuideOpen] = useState(false)
  const [isTermsOpen, setIsTermsOpen] = useState(false)
  const [isLocked, setIsLocked] = useState(false)
  const isLockedRef = useRef(false)
  isLockedRef.current = isLocked
  const [storageWarningDismissed, setStorageWarningDismissed] = useState(false)
  const [storageNotPersisted, setStorageNotPersisted] = useState(false)
  const [todayLogicalStr, setTodayLogicalStr] = useState(() =>
    logicalDateFromBoundary(new Date(), DEFAULT_APP_SETTINGS.dayStartsAt)
  )
  const bootLockResolved = useRef(false)
  const bootNotifSyncedRef = useRef(false)
  const bootWeeklySnapCheckedRef = useRef(false)
  const bootBackupPromptCheckedRef = useRef(false)
  const bootOldDataCheckedRef = useRef(false)
  const tabHistoryRef = useRef<TabId[]>([])
  const lastRootBackAtRef = useRef<number>(0)
  const [exitToastVisible, setExitToastVisible] = useState(false)
  const [companionGreetingText, setCompanionGreetingText] = useState('')

  const handleSelectTab = useCallback((nextTab: TabId) => {
    setActiveTab((prev) => {
      if (prev === nextTab) return prev
      if (nextTab === 'home') {
        tabHistoryRef.current = []
      } else {
        tabHistoryRef.current = [...tabHistoryRef.current.slice(-10), prev]
      }
      return nextTab
    })
  }, [])

  const handleTabBack = useCallback(() => {
    const history = tabHistoryRef.current
    if (history.length > 0) {
      const prevTab = history[history.length - 1]
      tabHistoryRef.current = history.slice(0, -1)
      setActiveTab(prevTab)
    } else {
      setActiveTab('home')
    }
  }, [])

  const refreshSettings = useCallback(async () => {
    try {
      const loaded = await loadAppSettings()
      setSettingsLoadFailed(false)
      setAppSettings(loaded)
      if (!bootLockResolved.current) {
        setIsLocked(Boolean(loaded.pinHash))
        bootLockResolved.current = true
      }
      applyThemeById(loaded.themeId)
    } catch {
      if (!bootLockResolved.current) {
        setSettingsLoadFailed(true)
      }
    } finally {
      setSettingsLoaded(true)
    }
  }, [])

  useEffect(() => {
    if (!settingsLoaded || !pendingPeriodAction || isLocked || settingsLoadFailed) return
    setPendingPeriodAction(false)
    clearActionUrlParam()
    if (appSettings.modules.cycle) {
      setIsCyclePopupOpen(true)
    }
  }, [settingsLoaded, pendingPeriodAction, isLocked, settingsLoadFailed, appSettings.modules.cycle])

  useEffect(() => {
    applyThemeById(DEFAULT_APP_SETTINGS.themeId)
    void new LibraryRepository().ensureWordsLibrary().catch(() => {})
    void requestPersistentStorage()
      .then((res) => {
        if (!isNativePlatform() && res.supported && !res.persisted) {
          setStorageNotPersisted(true)
        }
      })
      .catch(() => {})
    void refreshSettings()
    return subscribeSettings(() => {
      void refreshSettings()
    })
  }, [refreshSettings])

  useEffect(() => {
    if (!settingsLoaded || !appSettings.pinHash) return
    let hiddenAt: number | null = null
    const lockImmediately = appSettings.pinLockMinutes === 0
    const onHide = () => {
      if (lockImmediately) {
        setIsLocked(true)
        hiddenAt = null
        return
      }
      if (hiddenAt === null) hiddenAt = Date.now()
    }
    const onShow = () => {
      if (lockImmediately) {
        setIsLocked(true)
        hiddenAt = null
        return
      }
      if (hiddenAt === null) return
      const lockAfterMs = appSettings.pinLockMinutes * 60_000
      if (Date.now() - hiddenAt >= lockAfterMs) {
        setIsLocked(true)
      }
      hiddenAt = null
    }
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        onHide()
      } else {
        onShow()
      }
    }
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('pagehide', onHide)
    const capPromise = isNativePlatform()
      ? CapacitorApp.addListener('appStateChange', ({ isActive }) => {
          if (!isActive) onHide()
          else onShow()
        })
      : null
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('pagehide', onHide)
      if (capPromise) {
        void capPromise.then((h) => h.remove()).catch(() => {})
      }
    }
  }, [settingsLoaded, appSettings.pinHash, appSettings.pinLockMinutes])

  useEffect(() => {
    if (!settingsLoaded) return
    void hideNativeSplash()
    if (!bootNotifSyncedRef.current && isNativeAndroid()) {
      bootNotifSyncedRef.current = true
      void new ChapterRepository()
        .getOpenChapter()
        .then((openChapter) =>
          syncNativeNotificationsOnBoot({
            activeChapter: openChapter,
            ceremonyTime: appSettings.ceremonyTime,
            formWindowEnd: appSettings.dayStartsAt,
            dayReviewStart: appSettings.dayReviewStart,
            dayReviewAlwaysOpen: appSettings.dayReviewAlwaysOpen,
          })
        )
        .catch(() => {})
    }
  }, [
    settingsLoaded,
    appSettings.ceremonyTime,
    appSettings.dayStartsAt,
    appSettings.dayReviewStart,
    appSettings.dayReviewAlwaysOpen,
  ])

  useEffect(() => {
    if (!settingsLoaded || isLocked) return
    void new FactsRepository().ensureFactsUpToDate().catch(() => {})
    void new SearchIndexRepository().ensureUpToDate().catch(() => {})
    if (!bootWeeklySnapCheckedRef.current) {
      bootWeeklySnapCheckedRef.current = true
      void maybeCreateWeeklySnapshot().catch(() => {})
    }
    if (!bootOldDataCheckedRef.current) {
      bootOldDataCheckedRef.current = true
      void hasLegacyV2Database()
        .then((exists) => {
          if (exists) setOldDataNoticeOpen(true)
        })
        .catch(() => {})
    }
    if (!bootBackupPromptCheckedRef.current) {
      bootBackupPromptCheckedRef.current = true
      void getBackupStatus()
        .then((status) => {
          if (status.isOverdue) {
            setBackupReminderStatus(status)
          }
        })
        .catch(() => {})
    }
    if (!isNativePlatform()) return
    void runNativeAutoBackup({ trigger: 'app_open', logicalDateStr: todayLogicalStr })
    const listenerPromise = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive && !isLockedRef.current) {
        void runNativeAutoBackup({ trigger: 'app_open', logicalDateStr: todayLogicalStr })
      }
    })
    return () => {
      void listenerPromise.then((h) => h.remove()).catch(() => {})
    }
  }, [settingsLoaded, isLocked, todayLogicalStr])

  useEffect(() => {
    if (!settingsLoaded || isLocked) return
    let cancelled = false
    void Promise.all([
      new CycleRepository().getAllCycles(),
      new ChapterRepository().getAllChapters(),
    ])
      .then(([cyclesList, chaptersList]) => {
        if (cancelled) return
        setAllCycles(cyclesList)
        setAllChapters(chaptersList)
        const activeOpen = chaptersList.find((c) => !c.deletedAt && c.status === 'open')
        if (
          activeOpen &&
          appSettings.onboardingDone &&
          isCeremonyDue(activeOpen, new Date(), appSettings.ceremonyTime, appSettings.dayStartsAt)
        ) {
          autoCeremonyPromptedRef.current.add(activeOpen.id)
          setCeremonyForced(true)
          setCeremonyChapter(activeOpen)
        } else if (!activeOpen && appSettings.onboardingDone && appSettings.pendingNextChapterFromId) {
          const pendingClosed = chaptersList.find(
            (c) => c.id === appSettings.pendingNextChapterFromId && isRealChapter(c) && c.status === 'closed'
          )
          if (pendingClosed) {
            setCeremonyForced(true)
            setCeremonyChapter(pendingClosed)
          } else {
            void saveAppSetting('pendingNextChapterFromId', null)
          }
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [
    settingsLoaded,
    isLocked,
    todayLogicalStr,
    refreshTick,
    appSettings.onboardingDone,
    appSettings.ceremonyTime,
    appSettings.dayStartsAt,
    appSettings.pendingNextChapterFromId,
  ])

  const buildShowWhenCtxForDate = useCallback(
    (targetDate: string): ShowWhenContext => {
      const cycleActive = allCycles.some(
        (c) =>
          !c.deletedAt &&
          c.startDate <= targetDate &&
          (!c.endDate || c.endDate >= targetDate)
      )
      const ch = allChapters.find(
        (c) =>
          !c.deletedAt &&
          targetDate >= c.startDate &&
          targetDate <= (c.endDate || c.plannedEndDate)
      )
      return {
        date: targetDate,
        now: new Date(),
        dayStartsAt: appSettings.dayStartsAt,
        cycleActive,
        chapterBounds: ch
          ? { startDate: ch.startDate, endDate: ch.endDate || ch.plannedEndDate }
          : undefined,
        ignoreTimeWindow: targetDate !== todayLogicalStr,
      }
    },
    [allCycles, allChapters, appSettings.dayStartsAt, todayLogicalStr]
  )

  const isDateClosed = useCallback(
    (targetDate: string): boolean =>
      allChapters.some(
        (c) =>
          !c.deletedAt &&
          c.status === 'closed' &&
          targetDate >= c.startDate &&
          targetDate <= (c.endDate || c.plannedEndDate)
      ),
    [allChapters]
  )

  useEffect(() => {
    if (!settingsLoaded || isLocked) return
    let cancelled = false
    void syncPracticeAndScheduledChapter(todayLogicalStr)
      .then((res) => {
        if (!cancelled && (res.wipedPastPractice || res.activatedChapter)) {
          setRefreshTick((t) => t + 1)
          void refreshSettings()
        }
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [settingsLoaded, isLocked, todayLogicalStr, refreshSettings])

  useEffect(() => {
    if (!isNativePlatform()) return
    const listenerPromise = LocalNotifications.addListener(
      'localNotificationActionPerformed',
      (action) => {
        if (isLockedRef.current) return
        const rawUrl = (action.notification.extra as { url?: string } | undefined)?.url
        if (!rawUrl || typeof rawUrl !== 'string') return
        try {
          const parsed = new URL(rawUrl, 'https://localhost')
          const tab = parsed.searchParams.get('tab') as TabId | null
          if (tab && VALID_TABS.includes(tab)) {
            handleSelectTab(tab)
          }
          if (parsed.searchParams.get('action') === 'period') {
            setPendingPeriodAction(true)
          }
        } catch {
          // Ignore malformed notification URL
        }
      }
    )
    return () => {
      void listenerPromise.then((h) => h.remove()).catch(() => {})
    }
  }, [handleSelectTab])

  useEffect(() => {
    if (!isNativePlatform()) return
    registerRootBackHandler(() => {
      const now = Date.now()
      if (now - lastRootBackAtRef.current < 2000) {
        void CapacitorApp.exitApp()
        return
      }
      lastRootBackAtRef.current = now
      setExitToastVisible(true)
      window.setTimeout(() => {
        setExitToastVisible((curr) => (Date.now() - lastRootBackAtRef.current >= 1950 ? false : curr))
      }, 2000)
    })
    const cleanup = ensureNativeBackButtonListener()
    return () => {
      registerRootBackHandler(null)
      cleanup()
    }
  }, [])

  useEffect(() => {
    const onOpenVoiceSettings = () => {
      setVoiceSettingsOverlayOpen(true)
    }
    window.addEventListener('trinqle:open-voice-settings', onOpenVoiceSettings)
    return () => {
      window.removeEventListener('trinqle:open-voice-settings', onOpenVoiceSettings)
    }
  }, [])

  useEffect(() => {
    if (!settingsLoaded) return
    void syncNativeWidget({
      characterId: appSettings.characterId,
      userName: appSettings.userName,
      themeId: appSettings.themeId,
      enabled: appSettings.widgetEnabled,
    })
  }, [
    settingsLoaded,
    appSettings.characterId,
    appSettings.userName,
    appSettings.themeId,
    appSettings.widgetEnabled,
  ])

  useEffect(() => {
    if (!settingsLoaded || isLocked) return
    let cancelled = false
    void buildGreetingContext(new Date())
      .then(({ context, dateStr }) => {
        if (cancelled) return
        const res = evaluateGreetings(context, dateStr, undefined, {
          greetingSettings: appSettings.greetingSettings,
        })
        setCompanionGreetingText(res.text)
      })
      .catch(() => {
        if (!cancelled) setCompanionGreetingText('')
      })
    return () => {
      cancelled = true
    }
  }, [
    settingsLoaded,
    isLocked,
    todayLogicalStr,
    refreshTick,
    appSettings.userName,
    appSettings.modules.cycle,
    appSettings.greetingSettings,
  ])

  useEffect(() => {
    if (!isNativePlatform()) return
    const handleDeepUrl = (url: string | undefined) => {
      const parsed = parseTrinqleDeepLink(url)
      if (parsed?.route === 'capture') {
        setPendingCaptureRoute(true)
        clearNativeLaunchIntent()
      }
    }
    void CapacitorApp.getLaunchUrl()
      .then((res) => handleDeepUrl(res?.url))
      .catch(() => {})
    const listenerPromise = CapacitorApp.addListener('appUrlOpen', (event) => {
      handleDeepUrl(event.url)
    })
    return () => {
      void listenerPromise.then((h) => h.remove()).catch(() => {})
    }
  }, [])

  useEffect(() => {
    if (!pendingCaptureRoute || !settingsLoaded || isLocked) return
    setPendingCaptureRoute(false)
    setQuickCaptureOpen(true)
  }, [pendingCaptureRoute, settingsLoaded, isLocked])

  useBackLayer(isLocked && Boolean(appSettings.pinHash), () => {}, { blockBack: true })
  useBackLayer(activeTab !== 'home' && !isLocked && !oldDataNoticeOpen, handleTabBack)
  useBackLayer(Boolean(studioOverlay), () => {
    setStudioOverlay(null)
    setRefreshTick((t) => t + 1)
  })
  useBackLayer(isCyclePageOpen, () => setIsCyclePageOpen(false))
  useBackLayer(isExploreOpen, () => setIsExploreOpen(false))

  useEffect(() => {
    let timerId: number | undefined
    const syncLogicalDay = () => {
      const next = logicalDateFromBoundary(new Date(), appSettings.dayStartsAt)
      setTodayLogicalStr((prev) => (prev === next ? prev : next))
      if (timerId !== undefined) window.clearTimeout(timerId)
      const waitMs = msUntilNextLogicalDayBoundary(new Date(), appSettings.dayStartsAt)
      timerId = window.setTimeout(syncLogicalDay, waitMs)
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        syncLogicalDay()
      }
    }

    syncLogicalDay()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', syncLogicalDay)
    return () => {
      if (timerId !== undefined) window.clearTimeout(timerId)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', syncLogicalDay)
    }
  }, [appSettings.dayStartsAt])

  if (!settingsLoaded) {
    return (
      <div
        role="status"
        aria-label="Loading preferences"
        className="min-h-screen flex items-center justify-center theme-canvas-bg text-sm text-[var(--color-ink-soft)]"
      >
        Loading…
      </div>
    )
  }

  if (settingsLoadFailed) {
    return (
      <div
        role="alert"
        className="min-h-screen flex items-center justify-center p-6 theme-canvas-bg"
      >
        <div className="w-full max-w-xs sticker-card p-5 space-y-3 text-center">
          <h2 className="text-sm font-bold text-[var(--color-ink)]">
            Unable to load local settings
          </h2>
          <p className="text-xs text-[var(--color-ink-soft)]">
            For privacy, Trinqle stays locked until your device preferences and PIN lock status can be read safely.
          </p>
          <button
            type="button"
            onClick={() => void refreshSettings()}
            className="w-full py-2.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  if (isLocked && appSettings.pinHash) {
    return <PinLockScreen settings={appSettings} onUnlock={() => setIsLocked(false)} />
  }

  return (
    <div className="min-h-screen theme-canvas-bg flex justify-center">
      <div className="w-full max-w-[440px] min-h-screen flex flex-col relative">
        {demoSandboxSession && (
          <div
            role="status"
            className="sticky top-0 z-50 px-3 py-2 bg-[var(--color-warn)] text-[var(--color-on-warn,var(--color-on-accent,var(--color-surface)))] flex items-center justify-between gap-2 text-xs font-bold shadow"
          >
            <span className="break-words whitespace-normal">
              3-Month Demo Sandbox (live data untouched)
            </span>
            <button
              type="button"
              onClick={async () => {
                await demoSandboxSession.exit()
                setDemoSandboxSession(null)
                await refreshSettings()
                setRefreshTick((t) => t + 1)
              }}
              className="px-2.5 py-1 rounded-lg bg-[var(--color-surface)] text-[var(--color-ink)] text-[11px] font-extrabold shrink-0"
            >
              Exit Sandbox
            </button>
          </div>
        )}
        <PWAUpdateBanner />
        {storageNotPersisted && !storageWarningDismissed && (
          <div
            role="status"
            className="mx-3 mt-2 px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] flex items-center justify-between gap-2 text-[11px] text-[var(--color-ink-soft)]"
          >
            <span>
              Browser persistent storage was not granted — export your Studio JSON regularly.
            </span>
            <button
              type="button"
              onClick={() => setStorageWarningDismissed(true)}
              className="px-2 py-0.5 rounded-lg border border-[var(--color-line)] text-[10px] font-bold text-[var(--color-ink)] shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}
        {exitToastVisible && (
          <div
            role="status"
            className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[90] px-4 py-1.5 rounded-full bg-[var(--color-ink)] text-[var(--color-on-ink,white)] text-xs font-semibold shadow-lg"
          >
            Press back again to exit
          </div>
        )}

        {studioOverlay ? (
          <ErrorBoundary compact fallbackLabel="Unable to open Studio">
            <Suspense
              fallback={
                <div className="min-h-screen flex items-center justify-center text-xs text-[var(--color-ink-soft)]">
                  Loading…
                </div>
              }
            >
              <main className="flex-1 p-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))] overflow-y-auto">
                <StudioScreen
                  initialOpenImport={studioOverlay.openImport}
                  initialSample={studioOverlay.sample}
                  initialOpenGallery={studioOverlay.openGallery}
                  onBack={() => {
                    setStudioOverlay(null)
                    setRefreshTick((t) => t + 1)
                  }}
                />
              </main>
            </Suspense>
          </ErrorBoundary>
        ) : isSettingsOpen ? (
          <ErrorBoundary compact fallbackLabel="Unable to open settings">
            <Suspense
              fallback={
                <div className="min-h-screen flex items-center justify-center text-xs text-[var(--color-ink-soft)]">
                  Loading…
                </div>
              }
            >
              <SettingsScreen
                onBack={() => setIsSettingsOpen(false)}
                onSettingsChanged={refreshSettings}
                onTestWidgetCapture={() => {
                  setIsSettingsOpen(false)
                  setQuickCaptureAnchor(null)
                  setQuickCaptureOpen(true)
                }}
                onLaunchDemoSandbox={(session) => {
                  setDemoSandboxSession(session)
                  setIsSettingsOpen(false)
                  setActiveTab('home')
                  void refreshSettings()
                  setRefreshTick((t) => t + 1)
                }}
              />
            </Suspense>
          </ErrorBoundary>
        ) : isCyclePageOpen ? (
          <ErrorBoundary compact fallbackLabel="Unable to open cycle tracker">
            <Suspense
              fallback={
                <div className="min-h-screen flex items-center justify-center text-xs text-[var(--color-ink-soft)]">
                  Loading…
                </div>
              }
            >
              <CycleScreen
                onBack={() => setIsCyclePageOpen(false)}
                onChanged={() => setRefreshTick((t) => t + 1)}
              />
            </Suspense>
          </ErrorBoundary>
        ) : isExploreOpen ? (
          <ErrorBoundary compact fallbackLabel="Unable to open Explore">
            <Suspense
              fallback={
                <div className="min-h-screen flex items-center justify-center text-xs text-[var(--color-ink-soft)]">
                  Loading…
                </div>
              }
            >
              <ExploreScreen
                onBack={() => setIsExploreOpen(false)}
                onSaved={() => setRefreshTick((t) => t + 1)}
              />
            </Suspense>
          </ErrorBoundary>
        ) : (
          <>
            <header className="sticky top-0 z-20 bg-[var(--color-surface)]/90 backdrop-blur-md border-b-2 border-[var(--color-line)] px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className="text-lg font-bold tracking-tight text-[var(--color-accent)]">
                  Trinqle
                </span>
                {appSettings.userName && (
                  <span className="text-xs font-medium text-[var(--color-ink-soft)] break-words whitespace-normal max-w-[140px]">
                    · {appSettings.userName}
                  </span>
                )}
              </div>
              <span
                data-testid="header-logical-date"
                className="text-[11px] px-2.5 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)] font-bold shrink-0"
              >
                {formatHeaderLogicalDate(todayLogicalStr, appSettings.dateFormat)}
              </span>
            </header>

            <main className="flex-1 p-4 pb-[calc(6rem+env(safe-area-inset-bottom))] overflow-y-auto">
              <ErrorBoundary key={activeTab} compact fallbackLabel="Unable to load this screen">
                <Suspense
                  fallback={
                    <div className="py-16 flex items-center justify-center text-xs text-[var(--color-ink-soft)]">
                      Loading…
                    </div>
                  }
                >
                  {activeTab === 'home' && (
                    <HomeScreen
                      key={`home-${refreshTick}`}
                      appSettings={appSettings}
                      onOpenStudio={(opts) => setStudioOverlay(opts ?? {})}
                      onOpenCyclePopup={() => {
                        if (appSettings.modules.cycle) {
                          setIsCyclePopupOpen(true)
                        }
                      }}
                      onOpenInbox={() => setInboxOverlay({})}
                      onOpenQuickCapture={(anchor) => {
                        setQuickCaptureAnchor(anchor ?? null)
                        setQuickCaptureOpen(true)
                      }}
                      onOpenDayReview={(req) => setDayReviewReq(req)}
                      onOpenDayPage={(d) => setDayPageDate(d)}
                      onOpenSettings={() => setIsSettingsOpen(true)}
                      onOpenDashboard={() => setActiveTab('dashboard')}
                      onOpenClosingCeremony={(ch) => {
                        setCeremonyForced(
                          isCeremonyDue(
                            ch,
                            new Date(),
                            appSettings.ceremonyTime,
                            appSettings.dayStartsAt
                          )
                        )
                        setCeremonyChapter(ch)
                      }}
                      onOpenPreviewStorybook={async (ch) => {
                        const { assembleV4BookFromLive } = await import('../core/bookV4')
                        const res = await assembleV4BookFromLive(ch.id)
                        setLiveViewerReq({ chapterId: ch.id, assembled: res.assembled })
                      }}
                    />
                  )}

                  {activeTab === 'dashboard' && (
                    <DashboardScreen
                      refreshKey={refreshTick}
                      onOpenExplore={() => setIsExploreOpen(true)}
                      onOpenDayReview={(req) => setDayReviewReq(req)}
                      onOpenTrinketHistory={(trId) => setHistoryTrinketId(trId)}
                      onChartsChanged={() => setRefreshTick((k) => k + 1)}
                    />
                  )}
                  {activeTab === 'insights' && (
                    <InsightsScreen
                      refreshKey={refreshTick}
                      onOpenExplore={() => setIsExploreOpen(true)}
                    />
                  )}
                  {activeTab === 'archive' && (
                    <ArchiveScreen
                      refreshKey={refreshTick}
                      onOpenInbox={(captureId) =>
                        setInboxOverlay(captureId ? { initialCaptureId: captureId } : {})
                      }
                      onOpenDayPage={(d) => setDayPageDate(d)}
                      onOpenDayReview={(req) => setDayReviewReq(req)}
                      onOpenEntry={(req) => setStandaloneEntryReq(req)}
                    />
                  )}

                  {activeTab === 'profile' && (
                    <ProfileScreen
                      refreshKey={refreshTick}
                      onOpenSettings={() => setIsSettingsOpen(true)}
                      onSettingsChanged={refreshSettings}
                      onOpenStudio={(opts) => setStudioOverlay(opts ?? {})}
                    />
                  )}
                </Suspense>
              </ErrorBoundary>
            </main>

            <Navbar activeTab={activeTab} onSelectTab={handleSelectTab} />
          </>
        )}

        <CyclePopupModal
          isOpen={isCyclePopupOpen && appSettings.modules.cycle}
          todayLogicalDate={todayLogicalStr}
          predictionsEnabled={Boolean(appSettings.cyclePredictions)}
          onClose={() => setIsCyclePopupOpen(false)}
          onChanged={() => setRefreshTick((t) => t + 1)}
          onOpenCyclePage={() => setIsCyclePageOpen(true)}
        />

        <IconGuideModal
          isOpen={isIconGuideOpen}
          onClose={() => setIsIconGuideOpen(false)}
          onOpenTermsPrivacy={() => {
            setIsIconGuideOpen(false)
            setIsTermsOpen(true)
          }}
        />

        <TermsPrivacyModal
          isOpen={isTermsOpen}
          onClose={() => setIsTermsOpen(false)}
          onOpenIconGuide={() => {
            setIsTermsOpen(false)
            setIsIconGuideOpen(true)
          }}
        />

        <CompanionCaptureButton
          characterId={appSettings.characterId}
          mode={appSettings.companionMode}
          savedPosition={appSettings.companionPosition}
          onSavePosition={(pos) => {
            void saveAppSetting('companionPosition', pos)
          }}
          greetingText={companionGreetingText}
          buttonRef={companionBtnRef}
          menuOpen={quickCaptureOpen}
          hidden={Boolean(
            activeTab === 'home' ||
              appSettings.companionMode === 'hidden' ||
              isSettingsOpen ||
              isCyclePageOpen ||
              isExploreOpen ||
              Boolean(historyTrinketId) ||
              Boolean(dayPageDate) ||
              studioOverlay ||
              inboxOverlay ||
              standaloneEntryReq ||
              standaloneJarReq ||
              dayReviewReq ||
              ceremonyChapter ||
              ceremonyBuilderChapter ||
              oldDataNoticeOpen ||
              !appSettings.onboardingDone ||
              isCyclePopupOpen ||
              isIconGuideOpen ||
              isTermsOpen ||
              voiceSettingsOverlayOpen
          )}
          onOpenMenu={() => {
            setQuickCaptureAnchor(null)
            setQuickCaptureOpen(true)
          }}
        />

        <QuickCaptureSheet
          isOpen={quickCaptureOpen}
          anchorPoint={quickCaptureAnchor}
          showWhenCtx={buildShowWhenCtxForDate(todayLogicalStr)}
          onClose={() => {
            setQuickCaptureOpen(false)
            setQuickCaptureAnchor(null)
          }}
          onCaptured={() => setRefreshTick((t) => t + 1)}
          onOpenStructuring={(captureId) => {
            setQuickCaptureOpen(false)
            setQuickCaptureAnchor(null)
            setInboxOverlay({ initialCaptureId: captureId })
          }}
          onOpenPinnedTrinket={(req) => {
            setQuickCaptureOpen(false)
            setQuickCaptureAnchor(null)
            setStandaloneEntryReq(req)
          }}
          onOpenVoiceSettings={() => setVoiceSettingsOverlayOpen(true)}
          returnFocusToRef={companionBtnRef}
        />

        <HomeBackupReminderModal
          isOpen={Boolean(backupReminderStatus?.isOverdue)}
          status={backupReminderStatus}
          onClose={() => setBackupReminderStatus(null)}
          onBackedUp={() => setRefreshTick((t) => t + 1)}
        />

        {historyTrinketId && (
          <Suspense
            fallback={
              <LazyLayerBackGuard onCancel={() => setHistoryTrinketId(null)}>
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-ink)]/45 text-xs text-[var(--color-surface)]">
                  Loading…
                </div>
              </LazyLayerBackGuard>
            }
          >
            <TrinketHistoryModal
              isOpen={Boolean(historyTrinketId)}
              trinketId={historyTrinketId}
              onClose={() => setHistoryTrinketId(null)}
              onSelectDate={(date) => setDayPageDate(date)}
            />
          </Suspense>
        )}

        {dayPageDate && (
          <Suspense
            fallback={
              <LazyLayerBackGuard onCancel={() => setDayPageDate(null)}>
                <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-ink)]/45 text-xs text-[var(--color-surface)]">
                  Loading…
                </div>
              </LazyLayerBackGuard>
            }
          >
            <DayPageModal
              isOpen={Boolean(dayPageDate)}
              date={dayPageDate}
              onClose={() => setDayPageDate(null)}
              onNavigateDate={(nextDate) => setDayPageDate(nextDate)}
              onOpenDayReview={(req) => setDayReviewReq(req)}
            />
          </Suspense>
        )}

        {inboxOverlay && (
          <div className="fixed inset-0 z-[60] flex justify-center bg-[var(--color-ink)]/40 backdrop-blur-xs">
            <div className="w-full max-w-[440px] h-full theme-canvas-bg overflow-y-auto shadow-2xl">
              <ErrorBoundary compact fallbackLabel="Unable to open Inbox">
                <Suspense
                  fallback={
                    <LazyLayerBackGuard
                      onCancel={() => {
                        setInboxOverlay(null)
                        setRefreshTick((t) => t + 1)
                      }}
                    >
                      <div className="min-h-screen flex items-center justify-center text-xs text-[var(--color-ink-soft)]">
                        Loading…
                      </div>
                    </LazyLayerBackGuard>
                  }
                >
                  <InboxScreen
                    initialCaptureId={inboxOverlay.initialCaptureId ?? null}
                    refreshKey={refreshTick}
                    onBack={() => {
                      setInboxOverlay(null)
                      setRefreshTick((t) => t + 1)
                    }}
                    onOpenEntry={(req) => setStandaloneEntryReq(req)}
                    onOpenJar={(jarId, date) => setStandaloneJarReq({ jarId, date })}
                    onChanged={() => setRefreshTick((t) => t + 1)}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          </div>
        )}

        {standaloneEntryReq && (
          <div className="relative z-[75]">
            <ErrorBoundary compact fallbackLabel="Unable to open entry">
              <Suspense
                fallback={
                  <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-ink)]/45 text-xs text-[var(--color-surface)]">
                    Loading…
                  </div>
                }
              >
                <EntryModal
                  isOpen
                  date={standaloneEntryReq.date}
                  trinketId={standaloneEntryReq.trinketId}
                  entryId={standaloneEntryReq.entryId}
                  parentEntryId={standaloneEntryReq.parentEntryId}
                  initialLabelText={standaloneEntryReq.initialLabelText}
                  initialAnswers={
                    standaloneEntryReq.initialAnswers as Record<string, AnswerValue> | undefined
                  }
                  captureAttachContext={standaloneEntryReq.captureAttachContext}
                  resumeDraft={standaloneEntryReq.resumeDraft}
                  readOnly={isDateClosed(standaloneEntryReq.date)}
                  showWhenCtx={buildShowWhenCtxForDate(standaloneEntryReq.date)}
                  onClose={() => {
                    setStandaloneEntryReq(null)
                    setRefreshTick((t) => t + 1)
                  }}
                  onSaved={() => {
                    setRefreshTick((t) => t + 1)
                  }}
                  onOpenLinkedEntry={(nextReq) => setStandaloneEntryReq(nextReq)}
                  onOpenCapture={(captureId) => {
                    setStandaloneEntryReq(null)
                    setInboxOverlay({ initialCaptureId: captureId })
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}

        {standaloneJarReq && (
          <div className="relative z-[75]">
            <ErrorBoundary compact fallbackLabel="Unable to open check-in jar">
              <Suspense
                fallback={
                  <LazyLayerBackGuard onCancel={() => setStandaloneJarReq(null)}>
                    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-ink)]/45 text-xs text-[var(--color-surface)]">
                      Loading…
                    </div>
                  </LazyLayerBackGuard>
                }
              >
                <JarModal
                  isOpen
                  jarId={standaloneJarReq.jarId}
                  date={standaloneJarReq.date}
                  dayBoundaryMinutes={parseHHMMToMinutes(appSettings.dayStartsAt) ?? 180}
                  readOnly={isDateClosed(standaloneJarReq.date)}
                  showWhenCtx={buildShowWhenCtxForDate(standaloneJarReq.date)}
                  onClose={() => {
                    setStandaloneJarReq(null)
                    setRefreshTick((t) => t + 1)
                  }}
                  onSelectJar={(nextJarId) =>
                    setStandaloneJarReq((cur) => (cur ? { ...cur, jarId: nextJarId } : null))
                  }
                  onChanged={() => {
                    setRefreshTick((t) => t + 1)
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}

        <OldDataNoticeModal
          isOpen={oldDataNoticeOpen && settingsLoaded && !isLocked && appSettings.onboardingDone}
          onClose={() => setOldDataNoticeOpen(false)}
          onDeleted={() => setRefreshTick((t) => t + 1)}
        />

        <OnboardingModal
          isOpen={settingsLoaded && !isLocked && !appSettings.onboardingDone}
          appSettings={appSettings}
          onComplete={(action) => {
            void refreshSettings()
            setActiveTab('home')
            setRefreshTick((t) => t + 1)
            if (action?.openStudio || action?.openGallery) {
              setStudioOverlay({
                openImport: action.openStudio?.openImport,
                openGallery: action.openGallery,
              })
            }
          }}
        />

        {ceremonyChapter && (
          <div className={`relative ${ceremonyForced ? 'z-[65]' : 'z-[55]'}`}>
            <ErrorBoundary compact fallbackLabel="Unable to open Closing Ceremony">
              <Suspense
                fallback={
                  <div className={`fixed inset-0 ${ceremonyForced ? 'z-[65]' : 'z-[55]'} flex items-center justify-center bg-[var(--color-ink)]/45 text-xs text-[var(--color-surface)]`}>
                    Loading…
                  </div>
                }
              >
                <ChapterGate
                  isOpen
                  chapter={ceremonyChapter}
                  todayLogicalDate={todayLogicalStr}
                  forced={ceremonyForced}
                  refreshToken={ceremonyRefreshTick}
                  onClose={() => {
                    setCeremonyChapter(null)
                    setCeremonyForced(false)
                  }}
                  onReviewUnsavedDate={(date) => setDayReviewReq({ date })}
                  onOpenBuilder={() => setCeremonyBuilderChapter(ceremonyChapter)}
                  onOpenFrozenStorybook={(closedCh, frozen) =>
                    setFrozenViewerReq({ chapterId: closedCh.id, frozen })
                  }
                  onChapterClosed={(next) => {
                    if (next) {
                      setCeremonyChapter(null)
                      setCeremonyForced(false)
                    }
                    setCeremonyRefreshTick((t) => t + 1)
                    setRefreshTick((t) => t + 1)
                    void refreshSettings()
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}

        {ceremonyBuilderChapter && (
          <div className="relative z-[72]">
            <ErrorBoundary compact fallbackLabel="Unable to open Storybook Builder">
              <Suspense
                fallback={
                  <LazyLayerBackGuard onCancel={() => setCeremonyBuilderChapter(null)}>
                    <div className="fixed inset-0 z-[72] flex items-center justify-center bg-[var(--color-ink)]/45 text-xs text-[var(--color-surface)]">
                      Loading…
                    </div>
                  </LazyLayerBackGuard>
                }
              >
                <StorybookBuilderModal
                  isOpen
                  chapter={ceremonyBuilderChapter}
                  onClose={() => {
                    setCeremonyBuilderChapter(null)
                    setCeremonyRefreshTick((t) => t + 1)
                    setRefreshTick((t) => t + 1)
                  }}
                  onSaved={(saved) => {
                    setCeremonyChapter((prev) =>
                      prev && prev.id === saved.id ? saved : prev
                    )
                    setCeremonyRefreshTick((t) => t + 1)
                    setRefreshTick((t) => t + 1)
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}

        {(frozenViewerReq || liveViewerReq) && (
          <div className="relative z-[74]">
            <ErrorBoundary compact fallbackLabel="Unable to open Storybook">
              <Suspense
                fallback={
                  <LazyLayerBackGuard
                    onCancel={() => {
                      setFrozenViewerReq(null)
                      setLiveViewerReq(null)
                    }}
                  >
                    <div className="fixed inset-0 z-[74] flex items-center justify-center bg-[var(--color-ink)]/45 text-xs text-[var(--color-surface)]">
                      Loading…
                    </div>
                  </LazyLayerBackGuard>
                }
              >
                <BookViewer
                  chapterId={(frozenViewerReq ?? liveViewerReq)!.chapterId}
                  frozen={frozenViewerReq?.frozen as never}
                  liveAssembled={liveViewerReq?.assembled}
                  onClose={() => {
                    setFrozenViewerReq(null)
                    setLiveViewerReq(null)
                  }}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}

        {dayReviewReq && (
          <div className={`relative ${ceremonyChapter ? 'z-[68]' : 'z-50'}`}>
            <ErrorBoundary compact fallbackLabel="Unable to open Day Review">
              <Suspense
                fallback={
                  <LazyLayerBackGuard onCancel={() => setDayReviewReq(null)}>
                    <div className={`fixed inset-0 ${ceremonyChapter ? 'z-[68]' : 'z-50'} flex items-center justify-center bg-[var(--color-ink)]/45 text-xs text-[var(--color-surface)]`}>
                      Loading…
                    </div>
                  </LazyLayerBackGuard>
                }
              >
                <DayReviewModal
                  isOpen
                  date={dayReviewReq.date}
                  todayLogicalDate={todayLogicalStr}
                  readOnly={Boolean(dayReviewReq.readOnly || isDateClosed(dayReviewReq.date))}
                  initialStep={dayReviewReq.initialStep}
                  refreshKey={refreshTick}
                  showWhenCtx={buildShowWhenCtxForDate(dayReviewReq.date)}
                  onClose={() => {
                    setDayReviewReq(null)
                    setCeremonyRefreshTick((t) => t + 1)
                    setRefreshTick((t) => t + 1)
                  }}
                  onSaved={() => {
                    setCeremonyRefreshTick((t) => t + 1)
                    setRefreshTick((t) => t + 1)
                  }}
                  onOpenEntry={(req) => setStandaloneEntryReq(req)}
                  onOpenJar={(jarId, date) => setStandaloneJarReq({ jarId, date })}
                  onOpenCapture={(captureId) => setInboxOverlay({ initialCaptureId: captureId })}
                />
              </Suspense>
            </ErrorBoundary>
          </div>
        )}

        {voiceSettingsOverlayOpen && (
          <div className="fixed inset-0 z-[90] flex justify-center bg-[var(--color-ink)]/40 backdrop-blur-xs">
            <div className="w-full max-w-[440px] h-full theme-canvas-bg overflow-y-auto shadow-2xl">
              <ErrorBoundary compact fallbackLabel="Unable to open voice settings">
                <Suspense
                  fallback={
                    <LazyLayerBackGuard onCancel={() => setVoiceSettingsOverlayOpen(false)}>
                      <div className="min-h-screen flex items-center justify-center text-xs text-[var(--color-ink-soft)]">
                        Loading…
                      </div>
                    </LazyLayerBackGuard>
                  }
                >
                  <SettingsScreen
                    initialSection="voice"
                    onBack={() => setVoiceSettingsOverlayOpen(false)}
                    onSettingsChanged={refreshSettings}
                  />
                </Suspense>
              </ErrorBoundary>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
