import React, { useRef } from 'react'
import { Shield, Compass, FileText, Sparkles } from 'lucide-react'

interface AboutPrivacyCardProps {
  onOpenIconGuide?: () => void
  onOpenInsightsGuide?: () => void
  onOpenTermsPrivacy?: () => void
  onVersionTapUnlock?: () => void
}

export const AboutPrivacyCard: React.FC<AboutPrivacyCardProps> = ({
  onOpenIconGuide,
  onOpenInsightsGuide,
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
      <div className="flex flex-wrap gap-2">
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

        {onOpenInsightsGuide && (
          <button
            type="button"
            onClick={onOpenInsightsGuide}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] active:scale-95"
          >
            <Sparkles size={14} className="text-[var(--color-accent)]" />
            <span>Getting good insights</span>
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
        Trinqle v2.2.0 · Local-first Personal Journal
      </button>
    </div>
  )
}
