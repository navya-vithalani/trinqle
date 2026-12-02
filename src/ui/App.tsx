import React, { useState, useEffect, useCallback, useRef } from 'react'
import type { TabId } from './types'
import { Navbar } from './components/Navbar'
import { PWAUpdateBanner } from './components/PWAUpdateBanner'
import { HomeScreen } from './screens/HomeScreen'
import { DashboardScreen } from './screens/DashboardScreen'
import { InsightsScreen } from './screens/InsightsScreen'
import { ExploreScreen } from './screens/ExploreScreen'
import { ArchiveScreen } from './screens/ArchiveScreen'
import { ProfileScreen } from './screens/ProfileScreen'
import { ArchiveHomeScreen } from './archive/ArchiveHomeScreen'
import { FrozenDashboardView } from './archive/FrozenDashboardView'
import { NightlyFormModal } from './form/NightlyFormModal'
import { ReadingView } from './reading/ReadingView'
import { SettingsScreen } from './settings/SettingsScreen'
import { CycleScreen } from './screens/CycleScreen'
import { CyclePopupModal } from './cycle/CyclePopupModal'
import { ChapterGate } from './screens/ChapterGate'
import { PinLockScreen } from './security/PinLockScreen'
import {
  applyThemeById,
  applyArchiveTheme,
  restoreLiveTheme,
} from '../themes/registry'
import type { Chapter, ChapterFrozen, ChapterPhoto, SavedChartSpec } from '../data/types'
import { ChapterRepository } from '../data/repositories'
import { migrateLegacyLibraryAnswersIfNeeded } from '../data/migrations'
import {
  DEFAULT_APP_SETTINGS,
  loadAppSettings,
  subscribeSettings,
  type AppSettings,
} from '../core/settings'
import { requestPersistentStorage } from '../core/export'
import { logicalDate } from '../core/logicalDay'
import { getCeremonyMoment } from '../core/chapters'
import { getDayBoundaryMinutes } from '../core/sessions'
import { ArrowLeft, Lock } from 'lucide-react'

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
  const [exploreState, setExploreState] = useState<{ initialSpec?: SavedChartSpec } | null>(null)
  const [isCyclePopupOpen, setIsCyclePopupOpen] = useState(false)
  const [isCyclePageOpen, setIsCyclePageOpen] = useState(false)
  const [pendingPeriodAction, setPendingPeriodAction] = useState<boolean>(
    getInitialPeriodActionFromUrl
  )
  const [settingsLoaded, setSettingsLoaded] = useState(false)
  const [isLocked, setIsLocked] = useState(false)
  const [ceremonyLockChapter, setCeremonyLockChapter] = useState<Chapter | null>(null)
  const bootLockResolved = useRef(false)

  // STOPGAP: Archive Mode State removed in Feature 19
  const [archiveViewingChapter, setArchiveViewingChapter] = useState<Chapter | null>(null)
  const [archiveFrozen, setArchiveFrozen] = useState<ChapterFrozen | undefined>(undefined)
  const [archivePhotos, setArchivePhotos] = useState<ChapterPhoto[]>([])

  const refreshSettings = useCallback(async () => {
    try {
      const loaded = await loadAppSettings()
      setAppSettings(loaded)
      if (!bootLockResolved.current) {
        setIsLocked(Boolean(loaded.pinHash))
        bootLockResolved.current = true
      }
      applyThemeById(loaded.themeId)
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
    if (appSettings.modules.cycle && !archiveViewingChapter) {
      setIsCyclePopupOpen(true)
    }
  }, [settingsLoaded, pendingPeriodAction, appSettings.modules.cycle, archiveViewingChapter])

  useEffect(() => {
    applyThemeById(DEFAULT_APP_SETTINGS.themeId)
    migrateLegacyLibraryAnswersIfNeeded().catch(() => {})
    requestPersistentStorage().catch(() => {})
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
    if (!settingsLoaded || archiveViewingChapter) return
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
    archiveViewingChapter,
    appSettings.ceremonyTime,
    appSettings.formWindowEnd,
    refreshTick,
  ])

  // Manage monochrome archive theme vs full-colour Home in archive mode
  useEffect(() => {
    if (archiveViewingChapter) {
      if (activeTab === 'home') {
        applyThemeById(archiveViewingChapter.themeId)
      } else {
        applyArchiveTheme(archiveViewingChapter.themeId)
      }
    } else {
      restoreLiveTheme(appSettings.themeId)
    }
  }, [archiveViewingChapter, activeTab, appSettings.themeId])

  const handleSelectArchiveChapter = async (chapter: Chapter) => {
    setArchiveViewingChapter(chapter)
    setActiveTab('home')

    const chapterRepo = new ChapterRepository()
    const [frozen, photos] = await Promise.all([
      chapterRepo.getChapterFrozen(chapter.id),
      chapterRepo.getChapterPhotos(chapter.id),
    ])
    setArchiveFrozen(frozen)
    setArchivePhotos(photos)
  }

  const handleExitArchiveMode = () => {
    setArchiveViewingChapter(null)
    setArchiveFrozen(undefined)
    setArchivePhotos([])
    restoreLiveTheme(appSettings.themeId)
  }

  const handleInspectDay = useCallback(
    async (date: string) => {
      const chapterRepo = new ChapterRepository()
      const targetChapter =
        (await chapterRepo.getChapterForDate(date)) || (await chapterRepo.getOpenChapter())
      const isClosed =
        Boolean(archiveViewingChapter) || targetChapter?.status === 'closed'

      syncUrlDateParam(date)
      setReadingTarget({
        date,
        lockedClosed: isClosed,
      })
    },
    [archiveViewingChapter]
  )

  const handleCloseReadingView = useCallback(() => {
    syncUrlDateParam(null)
    setReadingTarget(null)
    setEditTarget(null)
  }, [])

  const todayLogicalStr = logicalDate(
    new Date(),
    undefined,
    appSettings.formWindowEnd,
    appSettings.formWindowStart
  )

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

        {readingTarget ? (
          <>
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
          </>
        ) : isSettingsOpen ? (
          <SettingsScreen
            archiveReadOnly={Boolean(archiveViewingChapter)}
            onBack={() => setIsSettingsOpen(false)}
            onSettingsChanged={refreshSettings}
          />
        ) : isCyclePageOpen ? (
          <CycleScreen
            onBack={() => setIsCyclePageOpen(false)}
            onChanged={() => setRefreshTick((t) => t + 1)}
          />
        ) : exploreState ? (
          <ExploreScreen
            windowStart={appSettings.formWindowStart}
            windowEnd={appSettings.formWindowEnd}
            timeFormat={appSettings.timeFormat}
            initialSpec={exploreState.initialSpec}
            onBack={() => setExploreState(null)}
            onSaved={() => setRefreshTick((t) => t + 1)}
          />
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
              <span className="text-xs px-2 py-0.5 rounded-full bg-[var(--color-line)] text-[var(--color-ink)] font-medium">
                v1.0.0
              </span>
            </header>

            {/* Archive Mode Persistent Header Banner */}
            {archiveViewingChapter && (
              <div className="sticky top-[53px] z-20 bg-neutral-900 text-white px-4 py-2 flex items-center justify-between text-xs font-semibold shadow-md">
                <div className="flex items-center gap-1.5 truncate max-w-[270px]">
                  <Lock size={12} className="text-amber-400 shrink-0" />
                  <span className="truncate">Archive: {archiveViewingChapter.title}</span>
                </div>
                <button
                  type="button"
                  onClick={handleExitArchiveMode}
                  className="text-amber-300 hover:underline flex items-center gap-1 font-bold shrink-0"
                >
                  <ArrowLeft size={12} />
                  <span>Exit</span>
                </button>
              </div>
            )}

            {/* Main Content Area */}
            <main className="flex-1 p-4 overflow-y-auto">
              {activeTab === 'home' &&
                (archiveViewingChapter ? (
                  <ArchiveHomeScreen
                    chapter={archiveViewingChapter}
                    frozen={archiveFrozen}
                    photos={archivePhotos}
                    onExitArchive={handleExitArchiveMode}
                    onNavigateToDay={handleInspectDay}
                  />
                ) : (
                  <HomeScreen
                    key={`home-${refreshTick}`}
                    appSettings={appSettings}
                    onNavigateToDay={handleInspectDay}
                    onNavigateToInsights={() => setActiveTab('insights')}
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
                ))}

              {activeTab === 'dashboard' &&
                (archiveViewingChapter ? (
                  <FrozenDashboardView
                    chapter={archiveViewingChapter}
                    frozen={archiveFrozen}
                    onExitArchive={handleExitArchiveMode}
                  />
                ) : (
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
                ))}

              {activeTab === 'insights' && (
                <InsightsScreen
                  key={`ins-${refreshTick}`}
                  frozenChapter={archiveViewingChapter || undefined}
                  frozenData={archiveFrozen}
                  dayBoundaryMinutes={getDayBoundaryMinutes(
                    appSettings.formWindowStart,
                    appSettings.formWindowEnd ?? appSettings.windowEndHour
                  )}
                  timeFormat={appSettings.timeFormat}
                  trackingExtras={appSettings.modules.trackingExtras}
                  onExitArchive={handleExitArchiveMode}
                  onNavigateToProfileBrowse={handleInspectDay}
                  onOpenExplore={(spec) => setExploreState({ initialSpec: spec })}
                />
              )}

              {activeTab === 'archive' && (
                <ArchiveScreen
                  key={`arch-${refreshTick}`}
                  onSelectArchiveChapter={handleSelectArchiveChapter}
                  onNavigateToDay={handleInspectDay}
                />
              )}

              {activeTab === 'profile' && (
                <ProfileScreen
                  archiveReadOnly={Boolean(archiveViewingChapter)}
                  onExitArchive={handleExitArchiveMode}
                  onInspectDate={handleInspectDay}
                  onOpenSettings={() => setIsSettingsOpen(true)}
                  onSettingsChanged={refreshSettings}
                />
              )}
            </main>

            {/* Bottom Navigation Bar */}
            <Navbar activeTab={activeTab} onSelectTab={setActiveTab} />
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

        {ceremonyLockChapter && !archiveViewingChapter && (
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
        )}
      </div>
    </div>
  )
}
