import React, { Suspense, lazy, useState } from 'react'
import { FlaskConical, Play, Sparkles } from 'lucide-react'
import type { CeremonySandboxSession } from '../../tools/devSandbox'
import type { AppSettings } from '../../core/settings'

const OnboardingModal = lazy(() =>
  import('../onboarding/OnboardingModal').then((m) => ({ default: m.OnboardingModal }))
)
const ChapterGate = lazy(() =>
  import('../screens/ChapterGate').then((m) => ({ default: m.ChapterGate }))
)

interface DevSandboxCardProps {
  initialSettings: AppSettings
  showToast: (msg: string) => void
}

/**
 * PRE-RELEASE NOTE (v2.0.0): Remove `DevSandboxCard` (and its import/render in `SettingsScreen.tsx`)
 * before public v2.0.0 release. Kept visible to all testers for pre-release verification of
 * Onboarding & Chapter Closing Ceremony inside an isolated sandbox with zero impact on live data.
 */
export const DevSandboxCard: React.FC<DevSandboxCardProps> = ({ initialSettings, showToast }) => {
  const [onboardingSandboxOpen, setOnboardingSandboxOpen] = useState(false)
  const [ceremonySession, setCeremonySession] = useState<CeremonySandboxSession | null>(null)
  const [busyCeremony, setBusyCeremony] = useState(false)

  const handleOpenCeremonySandbox = async () => {
    if (busyCeremony) return
    setBusyCeremony(true)
    try {
      const { createCeremonySandboxSession } = await import('../../tools/devSandbox')
      const session = await createCeremonySandboxSession()
      setCeremonySession(session)
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to prepare closing ceremony sandbox')
    } finally {
      setBusyCeremony(false)
    }
  }

  const handleCloseCeremonySandbox = (message?: string) => {
    const active = ceremonySession
    setCeremonySession(null)
    if (active) {
      void active.destroy()
    }
    if (message) showToast(message)
  }

  return (
    <div className="sticker-card p-4 space-y-3 border-[var(--color-warn)]/45 bg-[var(--color-warn)]/10">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center space-x-2 text-xs font-bold text-[var(--color-ink)]">
          <FlaskConical size={16} className="text-[var(--color-warn)]" />
          <span>Dev Sandbox Previews</span>
        </div>
        <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--color-warn)]/25 text-[var(--color-warn)] border border-[var(--color-warn)]/40">
          Temp · Safe
        </span>
      </div>

      <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
        Preview the exact onboarding setup and chapter closing ceremony flows using isolated sandbox
        data. Your live journal, settings, and chapters stay completely untouched.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setOnboardingSandboxOpen(true)}
          className="py-2.5 px-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] flex items-center justify-center gap-1.5 transition-colors"
        >
          <Sparkles size={14} className="text-[var(--color-accent)]" />
          <span>Preview Onboarding</span>
        </button>

        <button
          type="button"
          disabled={busyCeremony}
          onClick={() => void handleOpenCeremonySandbox()}
          className="py-2.5 px-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
        >
          <Play size={14} className="text-[var(--color-accent)]" />
          <span>{busyCeremony ? 'Preparing demo...' : 'Preview Closing Ceremony'}</span>
        </button>
      </div>

      {onboardingSandboxOpen && (
        <Suspense fallback={null}>
          <OnboardingModal
            isOpen={true}
            sandboxMode={true}
            initialSettings={initialSettings}
            onSandboxClose={() => {
              setOnboardingSandboxOpen(false)
              showToast('Onboarding sandbox preview closed (nothing saved).')
            }}
            onCompleted={() => {
              setOnboardingSandboxOpen(false)
              showToast('Onboarding sandbox preview complete (nothing saved).')
            }}
          />
        </Suspense>
      )}

      {ceremonySession && (
        <Suspense fallback={null}>
          <ChapterGate
            isOpen={true}
            chapter={ceremonySession.chapter}
            todayLogicalDate={ceremonySession.todayLogicalDate}
            sandboxMode={true}
            sandboxDb={ceremonySession.db}
            onSandboxClose={() =>
              handleCloseCeremonySandbox('Closing ceremony sandbox preview closed (nothing saved).')
            }
            onChapterClosed={() =>
              handleCloseCeremonySandbox(
                'Closing ceremony sandbox completed cleanly (live data untouched).'
              )
            }
          />
        </Suspense>
      )}
    </div>
  )
}
