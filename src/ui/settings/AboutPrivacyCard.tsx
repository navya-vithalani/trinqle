import React from 'react'
import { Shield } from 'lucide-react'

export const AboutPrivacyCard: React.FC = () => {
  return (
    <div className="sticker-card p-4 space-y-2.5">
      <div className="flex items-center justify-between pb-1 border-b border-[var(--color-line)]">
        <div className="flex items-center gap-2">
          <Shield size={16} className="text-[var(--color-accent)]" />
          <h2 className="text-sm font-bold text-[var(--color-ink)]">About and privacy</h2>
        </div>
        <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)]">
          v2.0
        </span>
      </div>

      <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
        Everything you write — chapters, daily answers, custom stickers, and photos — stays locally on this device in IndexedDB. When push reminders are turned on, the notification relay stores only your push address and chosen reminder times, never journal content.
      </p>
    </div>
  )
}
