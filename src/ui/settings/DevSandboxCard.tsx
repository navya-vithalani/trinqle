import React, { useState } from 'react'
import { Database, FlaskConical, Sparkles } from 'lucide-react'
import type { AppSettings } from '../../core/settings'
import type { DemoSandboxSession } from '../../tools/devSandbox'
import { OnboardingModal } from '../onboarding/OnboardingModal'

interface DevSandboxCardProps {
  appSettings: AppSettings
  onLaunchDemoSandbox: (session: DemoSandboxSession) => void
  showToast: (msg: string) => void
}

/**
 * Open during v3 build-out (planned for gating/removal after Phase 8 once all phases stabilize).
 * Previews Onboarding and 3-month synthetic demo data cleanly without touching live data.
 */
export const DevSandboxCard: React.FC<DevSandboxCardProps> = ({
  appSettings,
  onLaunchDemoSandbox,
  showToast,
}) => {
  const [onboardingSandboxOpen, setOnboardingSandboxOpen] = useState(false)
  const [busyDemo, setBusyDemo] = useState(false)

  const handleOpenDemoApp = async () => {
    if (busyDemo) return
    setBusyDemo(true)
    try {
      const { createDemoSandboxSession } = await import('../../tools/devSandbox')
      const session = await createDemoSandboxSession()
      onLaunchDemoSandbox(session)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Unable to start 3-month demo sandbox')
    } finally {
      setBusyDemo(false)
    }
  }

  return (
    <div className="sticker-card p-4 space-y-3 border-[var(--color-warn)]/45 bg-[var(--color-warn)]/10">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[var(--color-ink)]">
          <FlaskConical size={16} className="text-[var(--color-warn)] shrink-0" />
          <span>Dev Sandbox Previews</span>
        </div>
        <span className="text-[10px] font-extrabold uppercase tracking-wider px-2 py-0.5 rounded-full bg-[var(--color-warn)]/25 text-[var(--color-warn)] border border-[var(--color-warn)]/40">
          Isolated
        </span>
      </div>

      <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed break-words whitespace-normal">
        Preview Onboarding or explore 3 months (90 days) of synthetic data — including Storybooks, cycles, captures, charts, and insights — without touching your real journal.
      </p>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setOnboardingSandboxOpen(true)}
          className="py-2.5 px-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] flex items-center justify-center gap-1.5"
        >
          <Sparkles size={14} className="text-[var(--color-accent)] shrink-0" />
          <span>Preview Onboarding</span>
        </button>

        <button
          type="button"
          disabled={busyDemo}
          onClick={() => void handleOpenDemoApp()}
          className="py-2.5 px-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <Database size={14} className="text-[var(--color-accent)] shrink-0" />
          <span>{busyDemo ? 'Preparing 90d demo...' : 'Preview 3-Month Demo'}</span>
        </button>
      </div>

      {onboardingSandboxOpen && (
        <OnboardingModal
          isOpen
          sandboxMode
          appSettings={appSettings}
          onSandboxClose={() => {
            setOnboardingSandboxOpen(false)
            showToast('Onboarding preview closed (live data untouched)')
          }}
          onComplete={() => {
            setOnboardingSandboxOpen(false)
            showToast('Onboarding preview complete (live data untouched)')
          }}
        />
      )}
    </div>
  )
}
