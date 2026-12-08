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
import { syncNativeWidget } from '../core/native/widget'
import { parseTrinqleDeepLink } from '../core/native/deepLink'
import { syncNativeNotificationsOnBoot } from '../core/notifications/client'
import { buildGreetingContext, evaluateGreetings } from '../core/greetings'
import { CompanionCaptureButton } from './capture/CompanionCaptureButton'
import { QuickCaptureSheet } from './capture/QuickCaptureSheet'

const DashboardScreen = lazy(() =>
  import('./screens/DashboardScreen').then((m) => ({ default: m.DashboardScreen }))
)
const InsightsScreen = lazy(() =>
  import('./screens/InsightsScreen').then((m) => ({ default: m.InsightsScreen }))
)
const ExploreScreen = lazy(() =>
  import('./screens/ExploreScreen').then((m) => ({ default: m.ExploreScreen }))
)
const ArchiveScreen = lazy(() =>
  import('./screens/ArchiveScreen').then((m) => ({ default: m.ArchiveScreen }))
)
const ProfileScreen = lazy(() =>
  import('./screens/ProfileScreen').then((m) => ({ default: m.ProfileScreen }))
)
const NightlyFormModal = lazy(() =>
  import('./form/NightlyFormModal').then((m) => ({ default: m.NightlyFormModal }))
)
const ReadingView = lazy(() =>
  import('./reading/ReadingView').then((m) => ({ default: m.ReadingView }))
)
const SettingsScreen = lazy(() =>
  import('./settings/SettingsScreen').then((m) => ({ default: m.SettingsScreen }))
)
const CycleScreen = lazy(() =>
  import('./screens/CycleScreen').then((m) => ({ default: m.CycleScreen }))
)
const ChapterGate = lazy(() =>
  import('./screens/ChapterGate').then((m) => ({ default: m.ChapterGate }))
)
const OnboardingModal = lazy(() =>
  import('./onboarding/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
)
import { applyThemeById } from '../themes/registry'
import type { Chapter, SavedChartSpec } from '../data/types'
import { ChapterRepository, DayRepository } from '../data/repositories'
import {
  migrateLegacyLibraryAnswersIfNeeded,
  normalizeScaleDivisionsIfNeeded,
} from '../data/migrations'
import {
  DEFAULT_APP_SETTINGS,
  formatHeaderLogicalDate,
  loadAppSettings,
  saveAppSetting,
  subscribeSettings,
  type AppSettings,
} from '../core/settings'
import { requestPersistentStorage } from '../core/export'
import { maybeCreateWeeklySnapshot } from '../core/snapshots'
import { logicalDate, msUntilNextLogicalDayBoundary } from '../core/logicalDay'
import { getCeremonyMoment } from '../core/chapters'
import { getDayBoundaryMinutes } from '../core/sessions'

const VALID_TABS: TabId[] = ['home', 'dashboard', 'insights', 'archive', 'profile']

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

function getInitialDateFromUrl(): string | null {
  if (typeof window === 'undefined') return null
  try {
    const params = new URLSearchParams(window.location.search)
    const dateParam = params.get('date')
    if (dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam)) return dateParam
  } catch {
    // Ignore URL errors
  }
  return null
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

function syncUrlDateParam(date: string | null): void {
  if (typeof window === 'undefined' || !window.history?.replaceState) return
  try {
    const url = new URL(window.location.href)
    if (date) {
      url.searchParams.set('date', date)
    } else {
      url.searchParams.delete('date')
    }
    window.history.replaceState({}, '', `${url.pathname}${url.search}${url.hash}`)
  } catch {
    // Ignore history API errors
  }
}

export const App: React.FC = () => {
  const [activeTab, setActiveTab] = useState<TabId>(getInitialTabFromUrl)
  const [refreshTick, setRefreshTick] = useState(0)

  const [appSettings, setAppSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS)

  // Global Reading View + Edit modal state
  const [readingTarget, setReadingTarget] = useState<{
    date: string
    lockedClosed: boolean
  } | null>(() => {
    const initialDate = getInitialDateFromUrl()
    return initialDate ? { date: initialDate, lockedClosed: false } : null
  })
  const [readingReloadTick, setReadingReloadTick] = useState(0)
  const [editTarget, setEditTarget] = useState<{
    date: string
    chapterId: string
  } | null>(null)
  const [isSettingsOpen, setIsSettingsOpen] = useState(false)
  const [voiceSettingsOverlayOpen, setVoiceSettingsOverlayOpen] = useState(false)
  const [pendingCaptureRoute, setPendingCaptureRoute] = useState(false)
  const [quickCaptureOpen, setQuickCaptureOpen] = useState(false)
  const companionBtnRef = useRef<HTMLButtonElement | null>(null)
  const [exploreState, setExploreState] = useState<{ initialSpec?: SavedChartSpec } | null>(null)
  const [isCyclePopupOpen, setIsCyclePopupOpen] = useState(false)
  const [isCyclePageOpen, setIsCyclePageOpen] = useState(false)
  const [pendingPeriodAction, setPendingPeriodAction] = useState<boolean>(
    getInitialPeriodActionFromUrl
  )
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [needsOnboarding, setNeedsOnboarding] = useState(false)
  const [isIconGuideOpen, setIsIconGuideOpen] = useState(false)
  const [isTermsOpen, setIsTermsOpen] = useState(false)
  const [isLocked, setIsLocked] = useState(false)
  const [ceremonyLockChapter, setCeremonyLockChapter] = useState<Chapter | null>(null)
  const [todayLogicalStr, setTodayLogicalStr] = useState(() =>
    logicalDate(
      new Date(),
      undefined,
      DEFAULT_APP_SETTINGS.formWindowEnd,
      DEFAULT_APP_SETTINGS.formWindowStart
    )
  )
  const bootLockResolved = useRef(false)
  const bootNotifSyncedRef = useRef(false)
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
      setAppSettings(loaded)
      if (!bootLockResolved.current) {
        setIsLocked(Boolean(loaded.pinHash))
        bootLockResolved.current = true
      }
      applyThemeById(loaded.themeId)

      if (!loaded.onboardingDone) {
        const [daysCount, chaptersCount] = await Promise.all([
          new DayRepository().getTotalDaysCount(),
          new ChapterRepository().getChaptersCount(),
        ])
        if (daysCount > 0 || chaptersCount > 0) {
          await saveAppSetting('onboardingDone', true)
          setNeedsOnboarding(false)
        } else {
          setNeedsOnboarding(true)
        }
      } else {
        setNeedsOnboarding(false)
      }
    } catch {
      // Ignore DB read errors during early boot/SSR
    } finally {
      setSettingsLoaded(true)
    }
  }, [])

  useEffect(() => {
    if (!settingsLoaded || !pendingPeriodAction) return
    setPendingPeriodAction(false)
    clearActionUrlParam()
    if (appSettings.modules.cycle) {
      setIsCyclePopupOpen(true)
    }
  }, [settingsLoaded, pendingPeriodAction, appSettings.modules.cycle])

  useEffect(() => {
    applyThemeById(DEFAULT_APP_SETTINGS.themeId)
    migrateLegacyLibraryAnswersIfNeeded().catch(() => {})
    normalizeScaleDivisionsIfNeeded().catch(() => {})
    requestPersistentStorage().catch(() => {})
    maybeCreateWeeklySnapshot().catch(() => {})
    refreshSettings()
    return subscribeSettings(() => {
      void refreshSettings()
    })
  }, [refreshSettings])

  useEffect(() => {
    if (!settingsLoaded || !appSettings.pinHash) return
    let hiddenAt: number | null = null
    const handleVisibility = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now()
        return
      }
      if (hiddenAt === null) return
      const lockAfterMs = appSettings.pinLockMinutes * 60_000
      if (appSettings.pinLockMinutes === 0 || Date.now() - hiddenAt >= lockAfterMs) {
        setIsLocked(true)
      }
      hiddenAt = null
    }
    document.addEventListener('visibilitychange', handleVisibility)
    window.addEventListener('pagehide', handleVisibility)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibility)
      window.removeEventListener('pagehide', handleVisibility)
    }
  }, [settingsLoaded, appSettings.pinHash, appSettings.pinLockMinutes])

  // Monitor exact Closing Ceremony moment (locks app immediately when open or resuming past ceremonyTime)
  useEffect(() => {
    if (!settingsLoaded) return
    let cancelled = false
    let timerId: number | undefined

    const evaluateCeremonyLock = async () => {
      try {
        const openChapter = await new ChapterRepository().getOpenChapter()
        if (cancelled || !openChapter) {
          if (!cancelled) setCeremonyLockChapter(null)
          return
        }
        const { momentMs } = getCeremonyMoment(
          openChapter.plannedEndDate,
          appSettings.ceremonyTime,
          appSettings.formWindowEnd
        )
        const remainingMs = momentMs - Date.now()
        if (remainingMs <= 0) {
          setCeremonyLockChapter(openChapter)
          return
        }
        setCeremonyLockChapter(null)
        timerId = window.setTimeout(() => {
          void evaluateCeremonyLock()
        }, Math.min(remainingMs + 250, 2_147_483_647))
      } catch {
        // Ignore transient IDB errors during teardown/tests
      }
    }

    const onVisibility = () => {
      if (document.visibilityState === 'visible') {
        void evaluateCeremonyLock()
      }
    }

    void evaluateCeremonyLock()
    document.addEventListener('visibilitychange', onVisibility)
    window.addEventListener('focus', onVisibility)
    return () => {
      cancelled = true
      if (timerId !== undefined) window.clearTimeout(timerId)
      document.removeEventListener('visibilitychange', onVisibility)
      window.removeEventListener('focus', onVisibility)
    }
  }, [
    settingsLoaded,
    appSettings.ceremonyTime,
    appSettings.formWindowEnd,
    refreshTick,
  ])

  const handleInspectDay = useCallback(
    async (date: string) => {
      const chapterRepo = new ChapterRepository()
      const targetChapter =
        (await chapterRepo.getChapterForDate(date)) || (await chapterRepo.getOpenChapter())
      const isClosed = targetChapter?.status === 'closed'

      syncUrlDateParam(date)
      setReadingTarget({
        date,
        lockedClosed: isClosed,
      })
    },
    []
  )

  const handleCloseReadingView = useCallback(() => {
    syncUrlDateParam(null)
    setReadingTarget(null)
    setEditTarget(null)
  }, [])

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
            formWindowEnd: appSettings.formWindowEnd,
          })
        )
        .catch(() => {})
    }
  }, [settingsLoaded, appSettings.ceremonyTime, appSettings.formWindowEnd])

  useEffect(() => {
    if (!settingsLoaded || isLocked || needsOnboarding || !isNativePlatform()) return
    void runNativeAutoBackup('app_open')
    const listenerPromise = CapacitorApp.addListener('appStateChange', ({ isActive }) => {
      if (isActive) {
        void runNativeAutoBackup('app_open')
      }
    })
    return () => {
      void listenerPromise.then((h) => h.remove()).catch(() => {})
    }
  }, [settingsLoaded, isLocked, needsOnboarding])

  useEffect(() => {
    if (!isNativePlatform()) return
    const listenerPromise = LocalNotifications.addListener(
      'localNotificationActionPerformed',
      (action) => {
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

  // Keep Android home-screen widget synchronized with companion, name, theme, and widget toggle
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

  // Keep companion speech bubble greeting synced with custom greeting rules & current context
  useEffect(() => {
    if (!settingsLoaded || isLocked || needsOnboarding) return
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
    needsOnboarding,
    todayLogicalStr,
    refreshTick,
    appSettings.userName,
    appSettings.modules.cycle,
    appSettings.modules.qotd,
    appSettings.greetingSettings,
  ])

  // Cold + warm start handling for trinqle://capture deep links
  useEffect(() => {
    if (!isNativePlatform()) return
    const handleDeepUrl = (url: string | undefined) => {
      const parsed = parseTrinqleDeepLink(url)
      if (parsed?.route === 'capture') {
        setPendingCaptureRoute(true)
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

  // Release pending capture deep link only once PIN lock, onboarding, and ceremony gates clear
  useEffect(() => {
    if (!pendingCaptureRoute || !settingsLoaded) return
    if (isLocked || needsOnboarding || Boolean(ceremonyLockChapter)) return
    setPendingCaptureRoute(false)
    setQuickCaptureOpen(true)
  }, [pendingCaptureRoute, settingsLoaded, isLocked, needsOnboarding, ceremonyLockChapter])

  // Layer-history Back navigation for App-owned screens, modals, tabs & lock screens
  useBackLayer(isLocked && Boolean(appSettings.pinHash), () => {}, { blockBack: true })
  useBackLayer(Boolean(ceremonyLockChapter), () => {}, { blockBack: true })
  useBackLayer(
    Boolean(needsOnboarding && !isLocked && !ceremonyLockChapter),
    () => {},
    { blockBack: true }
  )
  useBackLayer(
    activeTab !== 'home' &&
      !isLocked &&
      !ceremonyLockChapter &&
      !readingTarget &&
      !isSettingsOpen &&
      !isCyclePageOpen &&
      !exploreState,
    handleTabBack
  )
  useBackLayer(Boolean(readingTarget && !editTarget), () => {
    syncUrlDateParam(null)
    setReadingTarget(null)
    setEditTarget(null)
  })
  useBackLayer(Boolean(exploreState), () => setExploreState(null))
  useBackLayer(isCyclePageOpen, () => setIsCyclePageOpen(false))

  // Live logical date synchronized with day-change boundary and foreground visibility
  useEffect(() => {
    let timerId: number | undefined
    const syncLogicalDay = () => {
      const next = logicalDate(
        new Date(),
        undefined,
        appSettings.formWindowEnd,
        appSettings.formWindowStart
      )
      setTodayLogicalStr((prev) => (prev === next ? prev : next))
      if (timerId !== undefined) window.clearTimeout(timerId)
      const waitMs = msUntilNextLogicalDayBoundary(new Date(), appSettings.formWindowEnd)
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
  }, [appSettings.formWindowEnd, appSettings.formWindowStart])

  if (!settingsLoaded) {
    return (
      <div
        role="status"
        aria-label="Loading preferences"
        className="min-h-screen flex items-center justify-center bg-[var(--color-bg)] text-sm text-[var(--color-ink-soft)]"
      >
        Loading…
      </div>
    )
  }

  if (isLocked && appSettings.pinHash) {
    return <PinLockScreen settings={appSettings} onUnlock={() => setIsLocked(false)} />
  }

  return (
    <div className="min-h-screen bg-[var(--color-bg)] flex justify-center">
      {/* Mobile container constraint: phone-only (max 440px wide) */}
      <div className="w-full max-w-[440px] min-h-screen bg-[var(--color-bg)] flex flex-col relative">
        <PWAUpdateBanner />
        {exitToastVisible && (
          <div
            role="status"
            className="fixed bottom-20 left-1/2 -translate-x-1/2 z-[90] px-4 py-1.5 rounded-full bg-[var(--color-ink)] text-[var(--color-on-ink,white)] text-xs font-semibold shadow-lg"
          >
            Press back again to exit
          </div>
        )}

        {readingTarget ? (
          <ErrorBoundary compact fallbackLabel="Unable to open reading view">
            <Suspense
              fallback={
                <div className="min-h-screen flex items-center justify-center text-xs text-[var(--color-ink-soft)]">
                  Loading…
                </div>
              }
            >
              <ReadingView
                date={readingTarget.date}
                todayLogicalDate={todayLogicalStr}
                lockedClosed={readingTarget.lockedClosed}
                timeFormat={appSettings.timeFormat}
                dateFormat={appSettings.dateFormat}
                reloadTick={readingReloadTick}
                onBack={handleCloseReadingView}
                onEdit={(editDate, chapterId) =>
                  setEditTarget({ date: editDate, chapterId })
                }
              />

              {editTarget && (
                <NightlyFormModal
                  isOpen={true}
                  date={editTarget.date}
                  chapterId={editTarget.chapterId}
                  todayLogicalDate={todayLogicalStr}
                  readOnly={false}
                  lockedClosed={false}
                  timeFormat={appSettings.timeFormat}
                  onClose={() => setEditTarget(null)}
                  onSaved={() => {
                    setEditTarget(null)
                    setReadingReloadTick((t) => t + 1)
                    setRefreshTick((t) => t + 1)
                  }}
                />
              )}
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
                  setQuickCaptureOpen(true)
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
        ) : exploreState ? (
          <ErrorBoundary compact fallbackLabel="Unable to open Explore">
            <Suspense
              fallback={
                <div className="min-h-screen flex items-center justify-center text-xs text-[var(--color-ink-soft)]">
                  Loading…
                </div>
              }
            >
              <ExploreScreen
                windowStart={appSettings.formWindowStart}
                windowEnd={appSettings.formWindowEnd}
                timeFormat={appSettings.timeFormat}
                initialSpec={exploreState.initialSpec}
                onBack={() => setExploreState(null)}
                onSaved={() => setRefreshTick((t) => t + 1)}
              />
            </Suspense>
          </ErrorBoundary>
        ) : (
          <>
            {/* Top bar with safe area inset */}
            <header className="sticky top-0 z-20 bg-[var(--color-surface)]/90 backdrop-blur-md border-b-2 border-[var(--color-line)] px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between">
              <div className="flex items-center space-x-2">
                <span className="text-lg font-bold tracking-tight text-[var(--color-accent)]">
                  Trinqle
                </span>
                {appSettings.userName && (
                  <span className="text-xs font-medium text-[var(--color-ink-soft)] truncate max-w-[140px]">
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

            {/* Main Content Area */}
            <main className="flex-1 p-4 overflow-y-auto">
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
                      onNavigateToDay={handleInspectDay}
                      onNavigateToInsights={() => handleSelectTab('insights')}
                      onOpenCyclePopup={() => {
                        if (appSettings.modules.cycle) {
                          setIsCyclePopupOpen(true)
                        }
                      }}
                      onOpenCyclePage={() => {
                        if (appSettings.modules.cycle) {
                          setIsCyclePageOpen(true)
                        }
                      }}
                    />
                  )}

                  {activeTab === 'dashboard' && (
                    <DashboardScreen
                      key={`dash-${refreshTick}`}
                      windowStart={appSettings.formWindowStart}
                      windowEnd={appSettings.formWindowEnd}
                      windowEndHour={appSettings.windowEndHour}
                      timeFormat={appSettings.timeFormat}
                      trackingExtras={appSettings.modules.trackingExtras}
                      onNavigateToProfileBrowse={handleInspectDay}
                      onOpenExplore={(spec) => setExploreState({ initialSpec: spec })}
                    />
                  )}

                  {activeTab === 'insights' && (
                    <InsightsScreen
                      key={`ins-${refreshTick}`}
                      dayBoundaryMinutes={getDayBoundaryMinutes(
                        appSettings.formWindowStart,
                        appSettings.formWindowEnd ?? appSettings.windowEndHour
                      )}
                      timeFormat={appSettings.timeFormat}
                      trackingExtras={appSettings.modules.trackingExtras}
                      onNavigateToProfileBrowse={handleInspectDay}
                      onOpenExplore={(spec) => setExploreState({ initialSpec: spec })}
                    />
                  )}

                  {activeTab === 'archive' && (
                    <ArchiveScreen
                      key={`arch-${refreshTick}`}
                      onNavigateToDay={handleInspectDay}
                    />
                  )}

                  {activeTab === 'profile' && (
                    <ProfileScreen
                      onInspectDate={handleInspectDay}
                      onOpenSettings={() => setIsSettingsOpen(true)}
                      onSettingsChanged={refreshSettings}
                    />
                  )}
                </Suspense>
              </ErrorBoundary>
            </main>

            {/* Bottom Navigation Bar */}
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

        {ceremonyLockChapter && (
          <Suspense fallback={null}>
            <ChapterGate
              isOpen={true}
              chapter={ceremonyLockChapter}
              todayLogicalDate={todayLogicalStr}
              onChapterClosed={() => {
                setCeremonyLockChapter(null)
                setActiveTab('home')
                setRefreshTick((t) => t + 1)
              }}
            />
          </Suspense>
        )}

        {needsOnboarding && !isLocked && (
          <Suspense fallback={null}>
            <OnboardingModal
              isOpen={true}
              initialSettings={appSettings}
              onCompleted={() => {
                setNeedsOnboarding(false)
                setActiveTab('home')
                setRefreshTick((t) => t + 1)
                void refreshSettings()
              }}
              onOpenIconGuide={() => setIsIconGuideOpen(true)}
              onOpenTermsPrivacy={() => setIsTermsOpen(true)}
            />
          </Suspense>
        )}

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
            readingTarget ||
              isSettingsOpen ||
              isCyclePageOpen ||
              exploreState ||
              isCyclePopupOpen ||
              ceremonyLockChapter ||
              needsOnboarding ||
              isIconGuideOpen ||
              isTermsOpen ||
              voiceSettingsOverlayOpen
          )}
          onOpenMenu={() => setQuickCaptureOpen(true)}
        />

        <QuickCaptureSheet
          isOpen={quickCaptureOpen}
          onClose={() => setQuickCaptureOpen(false)}
          onOpenVoiceSettings={() => setVoiceSettingsOverlayOpen(true)}
          returnFocusToRef={companionBtnRef}
        />

        {voiceSettingsOverlayOpen && (
          <div className="fixed inset-0 z-[85] flex justify-center bg-black/40 backdrop-blur-xs">
            <div className="w-full max-w-[440px] h-full bg-[var(--color-bg)] overflow-y-auto shadow-2xl">
              <ErrorBoundary compact fallbackLabel="Unable to open voice settings">
                <Suspense
                  fallback={
                    <div className="min-h-screen flex items-center justify-center text-xs text-[var(--color-ink-soft)]">
                      Loading…
                    </div>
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
