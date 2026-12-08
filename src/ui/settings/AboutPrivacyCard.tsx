import React, { useRef } from 'react'
import { Shield, Compass, BookOpen, FileText } from 'lucide-react'

interface AboutPrivacyCardProps {
  onOpenGuide?: () => void
  onOpenIconGuide?: () => void
  onOpenTermsPrivacy?: () => void
  onVersionTapUnlock?: () => void
}

export const AboutPrivacyCard: React.FC<AboutPrivacyCardProps> = ({
  onOpenGuide,
  onOpenIconGuide,
  onOpenTermsPrivacy,
  onVersionTapUnlock,
}) => {
  const tapCountRef = useRef(0)
  const lastTapAtRef = useRef(0)

  const handleVersionTap = () => {
    if (!onVersionTapUnlock) return
    const now = Date.now()
    if (now - lastTapAtRef.current > 2000) {
      tapCountRef.current = 0
    }
    lastTapAtRef.current = now
    tapCountRef.current += 1
    if (tapCountRef.current >= 7) {
      tapCountRef.current = 0
      onVersionTapUnlock()
    }
  }
  return (
    <div className="sticker-card p-4 space-y-3">
      <div className="pb-1 border-b border-[var(--color-line)] flex items-center gap-2">
        <Shield size={16} className="text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">About &amp; Privacy</h2>
      </div>
      <p className="text-[11px] text-[var(--color-ink-soft)] leading-relaxed">
        Trinqle stores your journal entries, charts, photos, and Storybooks locally in IndexedDB on this
        device — no accounts, no cloud sync, no AI training, and zero telemetry.
      </p>

      <div className="flex flex-wrap gap-2">
        {onOpenGuide && (
          <button
            type="button"
            onClick={onOpenGuide}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] active:scale-95"
          >
            <BookOpen size={14} className="text-[var(--color-accent)]" />
            <span>Guide</span>
          </button>
        )}

        {onOpenIconGuide && (
          <button
            type="button"
            onClick={onOpenIconGuide}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] active:scale-95"
          >
            <Compass size={14} className="text-[var(--color-accent)]" />
            <span>Icon guide</span>
          </button>
        )}

        {onOpenTermsPrivacy && (
          <button
            type="button"
            onClick={onOpenTermsPrivacy}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] active:scale-95"
          >
            <FileText size={14} className="text-[var(--color-accent)]" />
            <span>Terms and Privacy</span>
          </button>
        )}
      </div>

      <button
        type="button"
        onClick={handleVersionTap}
        className="text-left text-[10px] font-semibold text-[var(--color-ink-soft)] select-none"
      >
        Trinqle v2.1.0 · Local-first Personal Journal
      </button>
    </div>
  )
}
