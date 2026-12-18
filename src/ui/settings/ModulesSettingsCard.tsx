import React, { useState } from 'react'
import { Droplets } from 'lucide-react'
import { useSetting } from '../hooks/useSetting'
import { useBackLayer } from '../hooks/useBackLayer'

interface ModulesSettingsCardProps {
  onSettingsChanged?: () => void
  showToast: (msg: string) => void
}

export const ModulesSettingsCard: React.FC<ModulesSettingsCardProps> = ({
  onSettingsChanged,
  showToast,
}) => {
  const [modules, setModules] = useSetting('modules')
  const [cyclePredictions, setCyclePredictions] = useSetting('cyclePredictions')
  const [cycleDisclaimerSeen, setCycleDisclaimerSeen] = useSetting('cycleDisclaimerSeen')
  const [showDisclaimerModal, setShowDisclaimerModal] = useState(false)
  useBackLayer(showDisclaimerModal, () => setShowDisclaimerModal(false), { scrollLock: true })

  return (
    <div className="sticker-card p-4 space-y-4">
      <div className="pb-1 border-b border-[var(--color-line)] flex items-center gap-2">
        <Droplets size={16} className="text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">Modules</h2>
      </div>

      {/* Cycle Tracking Toggle + Predictions */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[var(--color-ink)] block">
            Cycle Tracking
          </span>
          <button
            type="button"
            role="switch"
            aria-checked={modules.cycle}
            aria-label="Cycle Tracking"
            onClick={async () => {
              if (!modules.cycle && !cycleDisclaimerSeen) {
                setShowDisclaimerModal(true)
                return
              }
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
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                modules.cycle ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {modules.cycle && (
          <div className="pl-2 border-l-2 border-[var(--color-line)] flex items-center justify-between gap-2">
            <span className="text-[11px] font-bold text-[var(--color-ink)] block">
              Cycle predictions
            </span>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(cyclePredictions)}
              aria-label="Cycle predictions"
              onClick={async () => {
                const nextVal = !cyclePredictions
                await setCyclePredictions(nextVal)
                onSettingsChanged?.()
                showToast(`Cycle predictions ${nextVal ? 'enabled' : 'off'}`)
              }}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                cyclePredictions ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                  cyclePredictions ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>
        )}
      </div>

      {/* One-time Observational Disclaimer Modal */}
      {showDisclaimerModal && (
        <div
          className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Cycle tracking notice"
        >
          <div className="w-full max-w-sm bg-[var(--color-surface)] border-2 border-[var(--color-line)] rounded-3xl p-5 space-y-4 shadow-2xl">
            <div className="flex items-center gap-2 text-[var(--color-accent)]">
              <Droplets size={18} />
              <h3 className="text-sm font-extrabold text-[var(--color-ink)]">
                Observational Cycle Tracking
              </h3>
            </div>
            <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
              Cycle tracking in Trinqle helps you observe personal patterns over time. Any phase names or estimated ranges are rough estimates from your own logs — they are <strong>not medical advice</strong> and must <strong>not be used for contraception</strong> or fertility planning.
            </p>
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowDisclaimerModal(false)}
                className="flex-1 py-2 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink-soft)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await setCycleDisclaimerSeen(true)
                  await setModules((prev) => ({ ...prev, cycle: true }))
                  setShowDisclaimerModal(false)
                  onSettingsChanged?.()
                  showToast('Cycle tracking enabled')
                }}
                className="flex-1 py-2 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold shadow-xs"
              >
                I understand
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
