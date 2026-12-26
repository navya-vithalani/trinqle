import React, { useEffect, useRef, useState } from 'react'
import { ArrowLeft } from 'lucide-react'
import { isDevToolsEnabled, toggleDevToolsMode } from '../../core/devFlag'
import { isNativePlatform } from '../../core/native/platform'
import { useBackLayer } from '../hooks/useBackLayer'
import { DayTimeSettingsCard } from './DayTimeSettingsCard'
import { DaySetupCard } from './DaySetupCard'
import { ChapterScheduleCard } from './ChapterScheduleCard'
import { PreferencesCard } from './PreferencesCard'
import { PiqsieGreetingsCard } from './PiqsieGreetingsCard'
import { WidgetSettingsCard } from './WidgetSettingsCard'
import { ModulesSettingsCard } from './ModulesSettingsCard'
import { NotificationsSettingsCard } from './NotificationsSettingsCard'
import { VoiceCaptureSettingsCard } from './VoiceCaptureSettingsCard'
import { StorybookSettingsCard } from './StorybookSettingsCard'
import { AboutPrivacyCard } from './AboutPrivacyCard'
import { AutoBackupSettingsCard } from './AutoBackupSettingsCard'
import { PrivacySettingsCard } from './PrivacySettingsCard'
import { TrashStorageCard } from './TrashStorageCard'
import { DevSandboxCard } from './DevSandboxCard'
import { DevToolsCard } from './DevToolsCard'
import { GoodInsightsGuideModal } from './GoodInsightsGuideModal'
import { IconGuideModal } from './IconGuideModal'
import { TermsPrivacyModal } from './TermsPrivacyModal'
import { DEFAULT_APP_SETTINGS, loadAppSettings, type AppSettings } from '../../core/settings'
import type { DemoSandboxSession } from '../../tools/devSandbox'

interface SettingsScreenProps {
  onBack: () => void
  onSettingsChanged?: () => void
  onTestWidgetCapture?: () => void
  onLaunchDemoSandbox?: (session: DemoSandboxSession) => void
  initialSection?: 'voice'
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  onBack,
  onSettingsChanged,
  onTestWidgetCapture,
  onLaunchDemoSandbox,
  initialSection,
}) => {
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [isIconGuideOpen, setIsIconGuideOpen] = useState(false)
  const [isInsightsGuideOpen, setIsInsightsGuideOpen] = useState(false)
  const [isTermsOpen, setIsTermsOpen] = useState(false)
  const [devMode, setDevMode] = useState(() => isDevToolsEnabled())
  const [appSettings, setAppSettings] = useState<AppSettings>(DEFAULT_APP_SETTINGS)

  useEffect(() => {
    void loadAppSettings().then(setAppSettings).catch(() => {})
  }, [])

  useBackLayer(true, onBack)

  useEffect(() => {
    if (initialSection !== 'voice') return
    const timer = window.setTimeout(() => {
      document.getElementById('voice-capture-settings')?.scrollIntoView({
        behavior: 'auto',
        block: 'start',
      })
    }, 60)
    return () => window.clearTimeout(timer)
  }, [initialSection])

  const toastTimerRef = useRef<number | null>(null)
  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    }
  }, [])

  const showToast = (msg: string) => {
    if (toastTimerRef.current !== null) window.clearTimeout(toastTimerRef.current)
    setToastMessage(msg)
    toastTimerRef.current = window.setTimeout(() => {
      toastTimerRef.current = null
      setToastMessage(null)
    }, 2800)
  }

  return (
    <div className="min-h-screen bg-[var(--color-bg)] flex flex-col">
      {/* Top Bar: Back + Settings */}
      <header className="sticky top-0 z-20 bg-[var(--color-surface)]/95 backdrop-blur-md border-b-2 border-[var(--color-line)] px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-ink)] hover:text-[var(--color-accent)] active:scale-95"
        >
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>

        <h1 className="text-base font-bold text-[var(--color-ink)]">Settings</h1>

        <div className="w-12" aria-hidden="true" />
      </header>

      {toastMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-[var(--color-ink)] text-[var(--color-on-ink,white)] text-xs font-semibold py-1.5 px-4 rounded-full shadow-lg">
          {toastMessage}
        </div>
      )}

      <main className="flex-1 p-4 space-y-4 pb-12 overflow-y-auto">
        <div className="space-y-4">
          <DayTimeSettingsCard onSettingsChanged={onSettingsChanged} showToast={showToast} />
          <ChapterScheduleCard onSettingsChanged={onSettingsChanged} showToast={showToast} />
          <DaySetupCard onSettingsChanged={onSettingsChanged} showToast={showToast} />
          <PreferencesCard onSettingsChanged={onSettingsChanged} />
          <PiqsieGreetingsCard onSettingsChanged={onSettingsChanged} />
          <WidgetSettingsCard
            onSettingsChanged={onSettingsChanged}
            onTestCapture={onTestWidgetCapture}
            showToast={showToast}
          />
          <ModulesSettingsCard onSettingsChanged={onSettingsChanged} showToast={showToast} />
          <StorybookSettingsCard onSettingsChanged={onSettingsChanged} showToast={showToast} />
          <NotificationsSettingsCard showToast={showToast} />
          <VoiceCaptureSettingsCard onSettingsChanged={onSettingsChanged} showToast={showToast} />
          {isNativePlatform() && (
            <AutoBackupSettingsCard
              onDataMutated={() => onSettingsChanged?.()}
              showToast={showToast}
            />
          )}
          <TrashStorageCard
            onDataMutated={() => onSettingsChanged?.()}
            showToast={showToast}
          />
          <PrivacySettingsCard showToast={showToast} />
          <AboutPrivacyCard
            onOpenIconGuide={() => setIsIconGuideOpen(true)}
            onOpenInsightsGuide={() => setIsInsightsGuideOpen(true)}
            onOpenTermsPrivacy={() => setIsTermsOpen(true)}
            onVersionTapUnlock={() => {
              const next = toggleDevToolsMode()
              setDevMode(next)
              showToast(next ? 'Developer options enabled' : 'Developer options hidden')
            }}
          />
          {devMode && (
            <>
              <DevSandboxCard
                appSettings={appSettings}
                onLaunchDemoSandbox={(session) => onLaunchDemoSandbox?.(session)}
                showToast={showToast}
              />
              <DevToolsCard
                onDataReloaded={() => onSettingsChanged?.()}
                showToast={showToast}
              />
            </>
          )}
        </div>
      </main>

      <GoodInsightsGuideModal
        isOpen={isInsightsGuideOpen}
        onClose={() => setIsInsightsGuideOpen(false)}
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
    </div>
  )
}
