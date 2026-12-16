import React, { useEffect, useState } from 'react'
import { ArrowLeft, FolderArchive } from 'lucide-react'
import { isDevToolsEnabled, toggleDevToolsMode } from '../../core/devFlag'
import { isNativePlatform } from '../../core/native/platform'
import { useBackLayer } from '../hooks/useBackLayer'
import { DayTimeSettingsCard } from './DayTimeSettingsCard'
import { DaySetupCard } from './DaySetupCard'
import { PreferencesCard } from './PreferencesCard'
import { PiqsieGreetingsCard } from './PiqsieGreetingsCard'
import { WidgetSettingsCard } from './WidgetSettingsCard'
import { ModulesSettingsCard } from './ModulesSettingsCard'
import { TrackingExtrasCard } from './TrackingExtrasCard'
import { NotificationsSettingsCard } from './NotificationsSettingsCard'
import { VoiceCaptureSettingsCard } from './VoiceCaptureSettingsCard'
import { StorybookSettingsCard } from './StorybookSettingsCard'
import { AboutPrivacyCard } from './AboutPrivacyCard'
import { PrivacySettingsCard } from './PrivacySettingsCard'
import { DevToolsCard } from './DevToolsCard'
import { IconGuideModal } from './IconGuideModal'
import { TermsPrivacyModal } from './TermsPrivacyModal'

interface SettingsScreenProps {
  onBack: () => void
  onSettingsChanged?: () => void
  onTestWidgetCapture?: () => void
  initialSection?: 'voice'
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  onBack,
  onSettingsChanged,
  onTestWidgetCapture,
  initialSection,
}) => {
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [isGuideOpen, setIsGuideOpen] = useState(false)
  const [isIconGuideOpen, setIsIconGuideOpen] = useState(false)
  const [isTermsOpen, setIsTermsOpen] = useState(false)
  const [devMode, setDevMode] = useState(() => isDevToolsEnabled())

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

  const showToast = (msg: string) => {
    setToastMessage(msg)
    window.setTimeout(() => setToastMessage(null), 2800)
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
          <DaySetupCard onSettingsChanged={onSettingsChanged} showToast={showToast} />
          <PreferencesCard onSettingsChanged={onSettingsChanged} />
          <PiqsieGreetingsCard onSettingsChanged={onSettingsChanged} />
          <WidgetSettingsCard
            onSettingsChanged={onSettingsChanged}
            onTestCapture={onTestWidgetCapture}
            showToast={showToast}
          />
          <ModulesSettingsCard onSettingsChanged={onSettingsChanged} showToast={showToast} />
          <TrackingExtrasCard onSettingsChanged={onSettingsChanged} showToast={showToast} />
          <StorybookSettingsCard onSettingsChanged={onSettingsChanged} showToast={showToast} />
          <NotificationsSettingsCard showToast={showToast} />
          <VoiceCaptureSettingsCard onSettingsChanged={onSettingsChanged} showToast={showToast} />
          {isNativePlatform() && (
            <div className="sticker-card p-4 space-y-2.5">
              <div className="flex items-center space-x-2 pb-1 border-b border-[var(--color-line)]">
                <FolderArchive size={16} className="text-[var(--color-accent)]" />
                <h2 className="text-sm font-bold text-[var(--color-ink)]">Automatic Backups</h2>
              </div>
              <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
                Automatic backups &amp; restore: Placeholder until phase 2
              </p>
            </div>
          )}
          <PrivacySettingsCard showToast={showToast} />
          <AboutPrivacyCard
            onOpenGuide={() => setIsGuideOpen(true)}
            onOpenIconGuide={() => setIsIconGuideOpen(true)}
            onOpenTermsPrivacy={() => setIsTermsOpen(true)}
            onVersionTapUnlock={() => {
              const next = toggleDevToolsMode()
              setDevMode(next)
              showToast(next ? 'Developer options enabled' : 'Developer options hidden')
            }}
          />
          {devMode && (
            <DevToolsCard
              onDataReloaded={() => onSettingsChanged?.()}
              showToast={showToast}
            />
          )}
        </div>
      </main>

      {isGuideOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/45"
          role="dialog"
          aria-modal="true"
          aria-label="User Guide"
        >
          <div className="w-full max-w-sm rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 space-y-3">
            <h2 className="text-base font-bold text-[var(--color-ink)]">User Guide</h2>
            <p className="text-xs text-[var(--color-ink-soft)]">
              Walkthrough guide is placeholder until phase 3. Use Icon Guide in Settings to inspect every symbol.
            </p>
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setIsGuideOpen(false)}
                className="px-4 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
              >
                Close
              </button>
            </div>
          </div>
        </div>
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
    </div>
  )
}
