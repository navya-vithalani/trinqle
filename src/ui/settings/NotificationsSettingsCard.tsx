import React, { useEffect, useState } from 'react'
import { Bell, Send } from 'lucide-react'
import {
  disableDeviceReminders,
  enableDeviceReminders,
  getRemindersStatus,
  loadNotificationPrefs,
  saveNotificationPrefs,
  syncDevicePrefs,
  sendTestNotification,
} from '../../core/notifications/client'
import type { NotificationPrefs } from '../../core/notifications/types'
import { formatTimeByPreference } from '../../core/settings'
import { useSetting } from '../hooks/useSetting'
import { ChapterRepository } from '../../data/repositories'

interface NotificationsSettingsCardProps {
  showToast: (msg: string) => void
}

export const NotificationsSettingsCard: React.FC<NotificationsSettingsCardProps> = ({
  showToast,
}) => {
  const [qotdReminderTime, setQotdReminderTime] = useSetting('qotdReminderTime')
  const [ceremonyTime] = useSetting('ceremonyTime')
  const [formWindowEnd] = useSetting('formWindowEnd')
  const [timeFormat] = useSetting('timeFormat')
  const [remindersSupported, setRemindersSupported] = useState(false)
  const [permission, setPermission] = useState<NotificationPermission>('default')
  const [remindersEnabled, setRemindersEnabled] = useState(false)
  const [prefs, setPrefs] = useState<NotificationPrefs>(loadNotificationPrefs())
  const [isLoading, setIsLoading] = useState(false)
  const [isTesting, setIsTesting] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [chapterPlannedEndDate, setChapterPlannedEndDate] = useState<string | undefined>(undefined)

  useEffect(() => {
    const chapterRepo = new ChapterRepository()
    chapterRepo.getOpenChapter().then((ch) => {
      if (ch?.plannedEndDate) {
        setChapterPlannedEndDate(ch.plannedEndDate)
        setPrefs((prev) => ({ ...prev, chapterPlannedEndDate: ch.plannedEndDate }))
      }
    })

    getRemindersStatus()
      .then((status) => {
        setRemindersSupported(status.supported)
        setPermission(status.permission)
        setRemindersEnabled(status.enabled)
      })
      .catch(() => {})
  }, [])

  const handleToggleMaster = async () => {
    if (!remindersSupported) {
      const msg = 'Reminders run locally in the Trinqle Android app'
      setErrorMsg(msg)
      showToast(msg)
      return
    }
    setErrorMsg(null)
    setIsLoading(true)
    try {
      if (remindersEnabled) {
        await disableDeviceReminders()
        setRemindersEnabled(false)
        showToast('Notifications disabled')
      } else {
        const res = await enableDeviceReminders(
          {
            ...prefs,
            chapterPlannedEndDate,
          },
          { ceremonyTime, dayChangeTime: formWindowEnd }
        )
        setPermission(res.permission)
        if (res.success) {
          setRemindersEnabled(true)
          showToast('Daily reminders enabled')
        } else {
          const msg = res.error || 'Failed to enable notifications'
          setErrorMsg(msg)
          showToast(msg)
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error updating notification settings'
      setErrorMsg(msg)
      showToast(msg)
    } finally {
      setIsLoading(false)
    }
  }

  const handleUpdatePrefs = async (patch: Partial<NotificationPrefs>) => {
    setErrorMsg(null)
    const updated: NotificationPrefs = {
      ...prefs,
      ...patch,
      chapterPlannedEndDate: chapterPlannedEndDate ?? prefs.chapterPlannedEndDate,
    }
    setPrefs(updated)
    saveNotificationPrefs(updated)
    if (remindersEnabled) {
      const syncRes = await syncDevicePrefs(updated, {
        ceremonyTime,
        dayChangeTime: formWindowEnd,
      })
      if (!syncRes.success) {
        const msg = syncRes.error || 'Failed to sync reminder preferences'
        setErrorMsg(msg)
        showToast(msg)
      }
    }
  }

  const handleSendTest = async () => {
    setErrorMsg(null)
    setIsTesting(true)
    try {
      const res = await sendTestNotification()
      if (res.success) {
        showToast('Test notification sent!')
      } else {
        const msg = res.error || 'Failed to send test notification'
        setErrorMsg(msg)
        showToast(msg)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error sending test notification'
      setErrorMsg(msg)
      showToast(msg)
    } finally {
      setIsTesting(false)
    }
  }

  return (
    <div className="sticker-card p-4 space-y-3.5">
      <div className="flex items-center justify-between pb-1 border-b border-[var(--color-line)]">
        <div className="flex items-center space-x-2">
          <Bell size={16} className="text-[var(--color-accent)]" />
          <h2 className="text-sm font-bold text-[var(--color-ink)]">Notifications</h2>
        </div>
        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
            !remindersSupported
              ? 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border border-[var(--color-line)]'
              : permission === 'denied'
              ? 'bg-[var(--color-danger)]/15 text-[var(--color-danger)]'
              : remindersEnabled
              ? 'bg-[var(--color-success)]/15 text-[var(--color-success)]'
              : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border border-[var(--color-line)]'
          }`}
        >
          {!remindersSupported
            ? 'Android app only'
            : permission === 'denied'
            ? 'Blocked'
            : remindersEnabled
            ? 'Active'
            : 'Disabled'}
        </span>
      </div>

      <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
        {remindersSupported
          ? 'Daily gentle reminders at night, weekly insights notices, and chapter wraps scheduled directly on your phone. Works completely offline with zero servers.'
          : 'Local reminder notifications run strictly on-device in the Trinqle Android app (completely offline, with zero remote push servers).'}
      </p>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--color-danger)]/35 bg-[var(--color-danger)]/10 px-3 py-2 text-[11px] leading-relaxed text-[var(--color-danger)] break-words"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="font-bold block">Notification error</span>
              <span>{errorMsg}</span>
            </div>
            <button
              type="button"
              onClick={() => setErrorMsg(null)}
              className="text-[10px] font-bold uppercase tracking-wider opacity-80 hover:opacity-100 shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {remindersSupported && (
        <div className="flex items-center justify-between pt-1">
          <div className="space-y-0.5">
            <span className="text-xs font-bold text-[var(--color-ink)] block">
              Enable Local Reminders
            </span>
            <span className="text-[10px] text-[var(--color-ink-soft)] block">
              {remindersEnabled
                ? 'Notifications are active on this device'
                : 'Turn on to receive reminders and alerts'}
            </span>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={remindersEnabled}
            disabled={isLoading}
            onClick={handleToggleMaster}
            aria-label="Enable Local Reminders"
            className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-40 ${
              remindersEnabled ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
            }`}
          >
            <span
              className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                remindersEnabled ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </div>
      )}

      {remindersSupported && remindersEnabled && (
        <div className="space-y-3 pt-2 border-t border-[var(--color-line)]">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-[var(--color-ink)] block">
                  Daily Journal Reminder
                </span>
                <span className="text-[10px] text-[var(--color-ink-soft)]">
                  Nightly nudge when tonight&apos;s journal opens
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(prefs.dailyReminder)}
                aria-label="Daily Journal Reminder"
                onClick={() => handleUpdatePrefs({ dailyReminder: !prefs.dailyReminder })}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  prefs.dailyReminder ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                    prefs.dailyReminder ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {prefs.dailyReminder && (
              <div className="flex items-center justify-between gap-2 pl-2 border-l-2 border-[var(--color-line)]">
                <span className="text-[11px] text-[var(--color-ink-soft)]">
                  Reminder Time ({formatTimeByPreference(prefs.dailyReminderTime || '21:00', timeFormat)})
                </span>
                <input
                  type="time"
                  value={prefs.dailyReminderTime || '21:00'}
                  onChange={(e) => handleUpdatePrefs({ dailyReminderTime: e.target.value })}
                  className="w-24 p-1.5 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] text-center"
                />
              </div>
            )}
          </div>

          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-[var(--color-ink)] block">
                Monday Morning Insights
              </span>
              <span className="text-[10px] text-[var(--color-ink-soft)]">
                Weekly summary reminder on Mondays at {formatTimeByPreference('09:00', timeFormat)}
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(prefs.mondayInsights)}
              aria-label="Monday Morning Insights"
              onClick={() => handleUpdatePrefs({ mondayInsights: !prefs.mondayInsights })}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                prefs.mondayInsights ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                  prefs.mondayInsights ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="flex items-center justify-between">
            <div>
              <span className="text-xs font-bold text-[var(--color-ink)] block">
                Chapter Ending Alert
              </span>
              <span className="text-[10px] text-[var(--color-ink-soft)]">
                Reminder 2 days before the scheduled chapter wrap-up date
              </span>
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={Boolean(prefs.chapterEnding)}
              aria-label="Chapter Ending Alert"
              onClick={() => handleUpdatePrefs({ chapterEnding: !prefs.chapterEnding })}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                prefs.chapterEnding ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                  prefs.chapterEnding ? 'translate-x-4' : 'translate-x-0'
                }`}
              />
            </button>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-[var(--color-ink)] block">
                  Question of the Day Reminder
                </span>
                <span className="text-[10px] text-[var(--color-ink-soft)]">
                  Generic nudge for today&apos;s question (no question text sent)
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(prefs.qotdReminder)}
                aria-label="Question of the Day Reminder"
                onClick={async () => {
                  const nextOn = !prefs.qotdReminder
                  const time = prefs.qotdReminderTime || qotdReminderTime || '20:00'
                  await setQotdReminderTime(nextOn ? time : null)
                  await handleUpdatePrefs({ qotdReminder: nextOn, qotdReminderTime: time })
                }}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  prefs.qotdReminder ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                    prefs.qotdReminder ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {prefs.qotdReminder && (
              <div className="flex items-center justify-between gap-2 pl-2 border-l-2 border-[var(--color-line)]">
                <span className="text-[11px] text-[var(--color-ink-soft)]">
                  QOTD Time ({formatTimeByPreference(prefs.qotdReminderTime || qotdReminderTime || '20:00', timeFormat)})
                </span>
                <input
                  type="time"
                  value={prefs.qotdReminderTime || qotdReminderTime || '20:00'}
                  onChange={async (e) => {
                    const val = e.target.value
                    await setQotdReminderTime(val || null)
                    await handleUpdatePrefs({ qotdReminderTime: val })
                  }}
                  className="w-24 p-1.5 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] text-center"
                />
              </div>
            )}
          </div>

          <div className="pt-2">
            <button
              type="button"
              disabled={isTesting}
              onClick={handleSendTest}
              className="w-full flex items-center justify-center space-x-2 py-2 px-3 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] text-xs font-semibold text-[var(--color-ink)] active:scale-95 transition-all disabled:opacity-50"
            >
              <Send size={13} className="text-[var(--color-accent)]" />
              <span>{isTesting ? 'Sending test notification...' : 'Send test notification'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
