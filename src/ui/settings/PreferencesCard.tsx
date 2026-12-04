import React from 'react'
import { Sliders } from 'lucide-react'
import { triggerHapticTick } from '../../core/settings'
import { useSetting } from '../hooks/useSetting'

interface PreferencesCardProps {
  onSettingsChanged?: () => void
}

export const PreferencesCard: React.FC<PreferencesCardProps> = ({
  onSettingsChanged,
}) => {
  const [haptics, setHaptics] = useSetting('haptics')

  return (
    <div className="sticker-card p-4 space-y-3">
      <div className="pb-1 border-b border-[var(--color-line)] flex items-center gap-2">
        <Sliders size={16} className="text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">Preferences</h2>
      </div>

      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-xs font-bold text-[var(--color-ink)] block">Haptic Tick</span>
          <span className="text-[10px] text-[var(--color-ink-soft)]">
            Subtle vibration feedback when interacting with dials and controls
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={haptics}
          aria-label="Haptic Tick"
          onClick={async () => {
            const next = !haptics
            await setHaptics(next)
            triggerHapticTick(next)
            onSettingsChanged?.()
          }}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
            haptics ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
              haptics ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      <div className="pt-2.5 border-t border-[var(--color-line)]/70 space-y-1">
        <span className="text-xs font-bold text-[var(--color-ink)] block">
          Markdown in journal writing
        </span>
        <p className="text-[10px] text-[var(--color-ink-soft)] leading-relaxed">
          All text answers and day highlights format Markdown automatically in Reading View: use{' '}
          <code className="px-1 rounded bg-[var(--color-bg)]">**bold**</code>,{' '}
          <code className="px-1 rounded bg-[var(--color-bg)]">*italic*</code>,{' '}
          <code className="px-1 rounded bg-[var(--color-bg)]">~~strike~~</code>,{' '}
          <code className="px-1 rounded bg-[var(--color-bg)]">`code`</code>,{' '}
          <code className="px-1 rounded bg-[var(--color-bg)]"># heading</code>,{' '}
          <code className="px-1 rounded bg-[var(--color-bg)]">&gt; quote</code>,{' '}
          <code className="px-1 rounded bg-[var(--color-bg)]">- list</code>, or{' '}
          <code className="px-1 rounded bg-[var(--color-bg)]">[link](https://...)</code>.
        </p>
      </div>
    </div>
  )
}
