import React, { useMemo, useState } from 'react'
import { Droplets, HelpCircle } from 'lucide-react'
import { useSetting } from '../hooks/useSetting'
import { formatTimeByPreference } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'
import { listQotdThemes } from '../../core/qotd'
import {
  getCurrentPushSubscription,
  loadNotificationPrefs,
  saveNotificationPrefs,
  syncDevicePrefs,
} from '../../core/notifications/client'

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
  const [qotdThemes, setQotdThemes] = useSetting('qotdThemes')
  const [qotdReminderTime, setQotdReminderTime] = useSetting('qotdReminderTime')
  const [timeFormat] = useSetting('timeFormat')
  const [showDisclaimerModal, setShowDisclaimerModal] = useState(false)
  useBackLayer(showDisclaimerModal, () => setShowDisclaimerModal(false), { scrollLock: true })

  const availableThemes = useMemo(() => listQotdThemes(), [])
  const activeValidThemes = useMemo(() => {
    const validIds = new Set(availableThemes.map((t) => t.id))
    return (qotdThemes || []).filter((id) => validIds.has(id))
  }, [availableThemes, qotdThemes])

  const syncQotdPushPrefs = async (nextTime: string | null) => {
    const current = loadNotificationPrefs()
    const updated = {
      ...current,
      qotdReminder: Boolean(nextTime),
      qotdReminderTime: nextTime || current.qotdReminderTime || '20:00',
    }
    saveNotificationPrefs(updated)
    const sub = await getCurrentPushSubscription()
    if (sub) {
      await syncDevicePrefs(updated)
    }
  }

  const toggleTheme = async (themeId: string) => {
    const current = activeValidThemes
    let next: string[]
    if (current.length === 0) {
      // Currently all themes active: clicking one selects only that theme
      next = [themeId]
    } else if (current.includes(themeId)) {
      next = current.filter((t) => t !== themeId)
    } else {
      next = [...current, themeId]
      if (next.length >= availableThemes.length) {
        next = []
      }
    }
    await setQotdThemes(next)
    onSettingsChanged?.()
  }

  return (
    <div className="sticker-card p-4 space-y-4">
      <div className="pb-1 border-b border-[var(--color-line)] flex items-center gap-2">
        <Droplets size={16} className="text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">Modules</h2>
      </div>
      <p className="text-[11px] text-[var(--color-ink-soft)]">
        Optional journal modules that add extra conditions, chips, and views when turned on.
      </p>

      {/* Cycle Tracking Toggle + Predictions */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <span className="text-xs font-bold text-[var(--color-ink)] block">
              Cycle Tracking
            </span>
            <span className="text-[10px] text-[var(--color-ink-soft)]">
              Observational banner, popup, narrative page &amp; while-period-active conditions
            </span>
          </div>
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
            <div>
              <span className="text-[11px] font-bold text-[var(--color-ink)] block">
                Cycle predictions
              </span>
              <span className="text-[10px] text-[var(--color-ink-soft)]">
                Show approximate phases &amp; day ranges when recent cycles are regular
              </span>
            </div>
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

      {/* Question of the Day (QOTD) Controls */}
      <div className="pt-3 border-t border-[var(--color-line)] space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-start gap-1.5">
            <HelpCircle size={15} className="text-[var(--color-accent)] mt-0.5 shrink-0" />
            <div>
              <span className="text-xs font-bold text-[var(--color-ink)] block">
                Question of the Day
              </span>
              <span className="text-[10px] text-[var(--color-ink-soft)]">
                Daily prompt card on Home above the heatmap carousel
              </span>
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={Boolean(modules.qotd)}
            aria-label="Question of the Day"
            onClick={async () => {
              let isNowOn = false
              await setModules((prev) => {
                isNowOn = !prev.qotd
                return { ...prev, qotd: isNowOn }
              })
              onSettingsChanged?.()
              showToast(`Question of the Day ${isNowOn ? 'enabled' : 'hidden'}`)
            }}
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
              modules.qotd ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                modules.qotd ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>

        {modules.qotd && (
          <div className="space-y-3 pl-2 border-l-2 border-[var(--color-line)]">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-[var(--color-ink)]">
                  Prompt themes
                </span>
                <span className="text-[10px] text-[var(--color-ink-soft)]">
                  {activeValidThemes.length === 0
                    ? `All (${availableThemes.length})`
                    : `${activeValidThemes.length} selected`}
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  onClick={async () => {
                    await setQotdThemes([])
                    onSettingsChanged?.()
                  }}
                  aria-pressed={activeValidThemes.length === 0}
                  className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-colors ${
                    activeValidThemes.length === 0
                      ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                      : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)]'
                  }`}
                >
                  All themes
                </button>
                {availableThemes.map((t) => {
                  const isPicked = activeValidThemes.includes(t.id)
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => void toggleTheme(t.id)}
                      aria-pressed={isPicked}
                      className={`px-2.5 py-1 rounded-full text-[10px] font-bold border transition-colors ${
                        isPicked
                          ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                          : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                      }`}
                    >
                      {t.label}
                    </button>
                  )
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <div>
                <span className="text-[11px] font-bold text-[var(--color-ink)] block">
                  QOTD reminder time{qotdReminderTime ? ` (${formatTimeByPreference(qotdReminderTime, timeFormat)})` : ''}
                </span>
                <span className="text-[10px] text-[var(--color-ink-soft)]">
                  Works when push notifications are enabled
                </span>
              </div>
              <div className="flex items-center gap-1.5">
                <input
                  type="time"
                  aria-label="QOTD reminder time"
                  value={qotdReminderTime || ''}
                  onChange={async (e) => {
                    const val = e.target.value || null
                    await setQotdReminderTime(val)
                    await syncQotdPushPrefs(val)
                    onSettingsChanged?.()
                  }}
                  className="w-24 p-1.5 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] text-center"
                />
                {qotdReminderTime && (
                  <button
                    type="button"
                    onClick={async () => {
                      await setQotdReminderTime(null)
                      await syncQotdPushPrefs(null)
                      onSettingsChanged?.()
                    }}
                    className="text-[10px] font-bold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                  >
                    Off
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
