import React, { Suspense, lazy, useState, useEffect } from 'react'
import { ArrowLeft } from 'lucide-react'
import { isDevToolsEnabled } from '../../core/devFlag'
import { DEFAULT_APP_SETTINGS, loadAppSettings, type AppSettings } from '../../core/settings'
import { DayTimeSettingsCard } from './DayTimeSettingsCard'
import { DaySetupCard } from './DaySetupCard'
import { PreferencesCard } from './PreferencesCard'
import { ModulesSettingsCard } from './ModulesSettingsCard'
import { TrackingExtrasCard } from './TrackingExtrasCard'
import { NotificationsSettingsCard } from './NotificationsSettingsCard'
import { StorybookSettingsCard } from './StorybookSettingsCard'
import { AboutPrivacyCard } from './AboutPrivacyCard'
import { PrivacySettingsCard } from './PrivacySettingsCard'
import { DevToolsCard } from './DevToolsCard'
import { DevSandboxCard } from './DevSandboxCard'
import { IconGuideModal } from './IconGuideModal'
import { TermsPrivacyModal } from './TermsPrivacyModal'

const OnboardingModal = lazy(() =>
  import('../onboarding/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
)

interface SettingsScreenProps {
  onBack: () => void
  onSettingsChanged?: () => void
}

export const SettingsScreen: React.FC<SettingsScreenProps> = ({
  onBack,
  onSettingsChanged,
}) => {
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [settingsSnapshot, setSettingsSnapshot] = useState<AppSettings>(DEFAULT_APP_SETTINGS)
  const [isGuideOpen, setIsGuideOpen] = useState(false)
  const [isIconGuideOpen, setIsIconGuideOpen] = useState(false)
  const [isTermsOpen, setIsTermsOpen] = useState(false)

  useEffect(() => {
    void loadAppSettings().then(setSettingsSnapshot).catch(() => {})
  }, [])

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
          <ModulesSettingsCard onSettingsChanged={onSettingsChanged} showToast={showToast} />
          <TrackingExtrasCard onSettingsChanged={onSettingsChanged} showToast={showToast} />
          <StorybookSettingsCard onSettingsChanged={onSettingsChanged} showToast={showToast} />
          <NotificationsSettingsCard showToast={showToast} />
          <PrivacySettingsCard showToast={showToast} />
          <AboutPrivacyCard
            onOpenGuide={() => setIsGuideOpen(true)}
            onOpenIconGuide={() => setIsIconGuideOpen(true)}
            onOpenTermsPrivacy={() => setIsTermsOpen(true)}
          />
          <DevSandboxCard initialSettings={settingsSnapshot} showToast={showToast} />
          {isDevToolsEnabled() && (
            <DevToolsCard
              onDataReloaded={() => onSettingsChanged?.()}
              showToast={showToast}
            />
          )}
        </div>
      </main>

      {isGuideOpen && (
        <Suspense fallback={null}>
          <OnboardingModal
            isOpen={isGuideOpen}
            guideOnly={true}
            initialSettings={settingsSnapshot}
            onCloseGuide={() => setIsGuideOpen(false)}
            onCompleted={() => setIsGuideOpen(false)}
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
    </div>
  )
}
