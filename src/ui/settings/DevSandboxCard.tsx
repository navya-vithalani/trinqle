import React, { useState } from 'react'
import { FlaskConical, Play, Sparkles } from 'lucide-react'
import { createCeremonySandboxSession, type CeremonySandboxSession } from '../../tools/devSandbox'
import type { AppSettings } from '../../core/settings'
import { OnboardingModal } from '../onboarding/OnboardingModal'
import { ChapterGate } from '../screens/ChapterGate'

interface DevSandboxCardProps {
  initialSettings: AppSettings
  showToast: (msg: string) => void
}

/**
 * Temporary Settings section for dry-run previews of Onboarding & Chapter Closing Ceremony
 * inside an isolated sandbox with zero impact on live journal data.
 */
export const DevSandboxCard: React.FC<DevSandboxCardProps> = ({ initialSettings, showToast }) => {
  const [onboardingSandboxOpen, setOnboardingSandboxOpen] = useState(false)
  const [ceremonySession, setCeremonySession] = useState<CeremonySandboxSession | null>(null)
  const [busyCeremony, setBusyCeremony] = useState(false)

  const handleOpenCeremonySandbox = async () => {
    if (busyCeremony) return
    setBusyCeremony(true)
    try {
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
    <div className="sticker-card p-4 space-y-3 border-amber-300 bg-amber-50/35">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center space-x-2 text-xs font-bold text-amber-950">
          <FlaskConical size={16} className="text-amber-700" />
          <span>Dev Sandbox Previews</span>
        </div>
        <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-amber-200/70 text-amber-900">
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
      )}

      {ceremonySession && (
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
      )}
    </div>
  )
}
