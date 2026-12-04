import React from 'react'
import { Target } from 'lucide-react'
import { useSetting } from '../hooks/useSetting'

interface TrackingExtrasCardProps {
  onSettingsChanged?: () => void
  showToast: (msg: string) => void
}

export const TrackingExtrasCard: React.FC<TrackingExtrasCardProps> = ({
  onSettingsChanged,
  showToast,
}) => {
  const [modules, setModules] = useSetting('modules')
  const extras = modules.trackingExtras || {
    streaks: false,
    targets: false,
    addedLater: false,
  }

  const toggleExtra = async (
    key: 'streaks' | 'targets' | 'addedLater',
    label: string
  ) => {
    let nextVal = false
    await setModules((prev) => {
      const curr = prev.trackingExtras || {
        streaks: false,
        targets: false,
        addedLater: false,
      }
      nextVal = !curr[key]
      return {
        ...prev,
        trackingExtras: {
          ...curr,
          [key]: nextVal,
        },
      }
    })
    onSettingsChanged?.()
    showToast(`${label} ${nextVal ? 'enabled' : 'hidden'}`)
  }

  const rows = [
    {
      key: 'streaks' as const,
      label: 'Streaks and counts',
      desc: 'Show consecutive hit streaks and chapter hit counts on opted-in parts.',
    },
    {
      key: 'targets' as const,
      label: 'Targets',
      desc: 'Set soft hit rules in the Form Editor and draw target lines or windows on charts.',
    },
    {
      key: 'addedLater' as const,
      label: 'Added-later split',
      desc: 'Mark days filled after the logical day ended with a subtle second hue and hatch on the heatmap.',
    },
  ]

  return (
    <div className="sticker-card p-4 space-y-3">
      <div className="pb-1 border-b border-[var(--color-line)] flex items-center gap-2">
        <Target size={16} className="text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">Tracking extras</h2>
      </div>
      <p className="text-[11px] text-[var(--color-ink-soft)]">
        Optional calm helpers, all off by default. Turn any on to customize goals without failure cues.
      </p>

      <div className="space-y-2.5">
        {rows.map((row) => {
          const active = Boolean(extras[row.key])
          return (
            <div key={row.key} className="flex items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="text-xs font-bold text-[var(--color-ink)] block">
                  {row.label}
                </span>
                <span className="text-[10px] text-[var(--color-ink-soft)] block leading-snug">
                  {row.desc}
                </span>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={active}
                aria-label={row.label}
                onClick={() => toggleExtra(row.key, row.label)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  active ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                    active ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          )
        })}
      </div>
    </div>
  )
}
