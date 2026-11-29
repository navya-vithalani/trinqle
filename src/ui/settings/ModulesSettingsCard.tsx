import React from 'react'
import { Droplets } from 'lucide-react'
import { useSetting } from '../hooks/useSetting'

interface ModulesSettingsCardProps {
  onSettingsChanged?: () => void
  showToast: (msg: string) => void
}

export const ModulesSettingsCard: React.FC<ModulesSettingsCardProps> = ({
  onSettingsChanged,
  showToast,
}) => {
  const [modules, setModules] = useSetting('modules')

  return (
    <div className="sticker-card p-4 space-y-3">
      <div className="pb-1 border-b border-[var(--color-line)] flex items-center gap-2">
        <Droplets size={16} className="text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">Modules</h2>
      </div>
      <p className="text-[11px] text-[var(--color-ink-soft)]">
        Optional journal modules that add extra conditions, chips, and views when turned on.
      </p>

      <div className="flex items-center justify-between gap-2">
        <div>
          <span className="text-xs font-bold text-[var(--color-ink)] block">
            Cycle Tracking
          </span>
          <span className="text-[10px] text-[var(--color-ink-soft)]">
            Enables period chip in nightly form & cycle conditions in Form Editor
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={modules.cycle}
          aria-label="Cycle Tracking"
          onClick={async () => {
            let isNowOn = false
            await setModules((prev) => {
              isNowOn = !prev.cycle
              return { ...prev, cycle: isNowOn }
            })
            onSettingsChanged?.()
            showToast(`Cycle tracking ${isNowOn ? 'enabled' : 'disabled'}`)
          }}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
            modules.cycle ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow-md transition ${
              modules.cycle ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
    </div>
  )
}
