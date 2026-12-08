import React from 'react'
import { Sliders } from 'lucide-react'
import { triggerHapticTick, type CompanionMode } from '../../core/settings'
import { useSetting } from '../hooks/useSetting'

const COMPANION_MODE_OPTIONS: ReadonlyArray<{
  value: CompanionMode
  label: string
  hint: string
}> = [
  {
    value: 'resting',
    label: 'Resting',
    hint: 'Anchored in the bottom-right corner with idle animations (also used for Reduced Motion).',
  },
  {
    value: 'roaming',
    label: 'Roaming',
    hint: 'Gently strolls along the bottom edge above the navigation bar.',
  },
  {
    value: 'plain',
    label: 'Plain button',
    hint: 'Compact quick-capture button without the companion character.',
  },
]

interface PreferencesCardProps {
  onSettingsChanged?: () => void
}

export const PreferencesCard: React.FC<PreferencesCardProps> = ({
  onSettingsChanged,
}) => {
  const [haptics, setHaptics] = useSetting('haptics')
  const [companionMode, setCompanionMode] = useSetting('companionMode')
  const [companionPosition, setCompanionPosition] = useSetting('companionPosition')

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
            triggerHapticTick(next)
            await setHaptics(next)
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

      <div className="pt-2.5 border-t border-[var(--color-line)]/70 space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-xs font-bold text-[var(--color-ink)] block">Companion</span>
            <span className="text-[10px] text-[var(--color-ink-soft)]">
              Drag the companion anywhere on screen to keep it there (double-tap for animations).
            </span>
          </div>
          {companionPosition && (
            <button
              type="button"
              onClick={async () => {
                triggerHapticTick(haptics)
                await setCompanionPosition(null)
                onSettingsChanged?.()
              }}
              className="px-2 py-1 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-[10px] font-bold text-[var(--color-accent)] hover:border-[var(--color-accent)] shrink-0"
            >
              Reset corner
            </button>
          )}
        </div>
        <div
          className="grid grid-cols-3 gap-1.5"
          role="radiogroup"
          aria-label="Companion capture button mode"
        >
          {COMPANION_MODE_OPTIONS.map((opt) => {
            const active = companionMode === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={async () => {
                  triggerHapticTick(haptics)
                  await setCompanionMode(opt.value)
                  if (opt.value === 'roaming' && companionPosition) {
                    await setCompanionPosition(null)
                  }
                  onSettingsChanged?.()
                }}
                className={`min-h-[40px] px-2 py-1.5 rounded-[var(--radius-m)] border text-[11px] font-bold transition-colors ${
                  active
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent-soft)] text-[var(--color-ink)]'
                    : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                }`}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
        <p className="text-[10px] text-[var(--color-ink-soft)]">
          {COMPANION_MODE_OPTIONS.find((o) => o.value === companionMode)?.hint}
        </p>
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
