import React, { useEffect, useState } from 'react'
import { Bell, Send } from 'lucide-react'
import {
  disableDeviceReminders,
  enableDeviceReminders,
  getRemindersMode,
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
  const remindersMode = getRemindersMode()
  const isNativeReminders = remindersMode === 'native'
  const [pushSupported, setPushSupported] = useState(false)
  const [pushPermission, setPushPermission] = useState<NotificationPermission>('default')
  const [isPushSubscribed, setIsPushSubscribed] = useState(false)
  const [pushPrefs, setPushPrefs] = useState<NotificationPrefs>(loadNotificationPrefs())
  const [isPushLoading, setIsPushLoading] = useState(false)
  const [isTestingPush, setIsTestingPush] = useState(false)
  const [pushError, setPushError] = useState<string | null>(null)
  const [chapterPlannedEndDate, setChapterPlannedEndDate] = useState<string | undefined>(undefined)

  useEffect(() => {
    const chapterRepo = new ChapterRepository()
    chapterRepo.getOpenChapter().then((ch) => {
      if (ch?.plannedEndDate) {
        setChapterPlannedEndDate(ch.plannedEndDate)
        setPushPrefs((prev) => ({ ...prev, chapterPlannedEndDate: ch.plannedEndDate }))
      }
    })

    getRemindersStatus()
      .then((status) => {
        setPushSupported(status.supported)
        setPushPermission(status.permission)
        setIsPushSubscribed(status.enabled)
      })
      .catch(() => {})
  }, [])

  const handleToggleMasterPush = async () => {
    if (!pushSupported) {
      const msg = isNativeReminders
        ? 'Local reminders are not supported on this device'
        : 'Push notifications are not supported in this browser'
      setPushError(msg)
      showToast(msg)
      return
    }
    setPushError(null)
    setIsPushLoading(true)
    try {
      if (isPushSubscribed) {
        await disableDeviceReminders()
        setIsPushSubscribed(false)
        showToast('Notifications disabled')
      } else {
        const res = await enableDeviceReminders(
          {
            ...pushPrefs,
            chapterPlannedEndDate,
          },
          { ceremonyTime, dayChangeTime: formWindowEnd }
        )
        setPushPermission(res.permission)
        if (res.success) {
          setIsPushSubscribed(true)
          showToast('Daily reminders enabled')
        } else {
          const msg = res.error || 'Failed to enable notifications'
          setPushError(msg)
          showToast(msg)
        }
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error updating notification settings'
      setPushError(msg)
      showToast(msg)
    } finally {
      setIsPushLoading(false)
    }
  }

  const handleUpdatePrefs = async (patch: Partial<NotificationPrefs>) => {
    setPushError(null)
    const updated: NotificationPrefs = {
      ...pushPrefs,
      ...patch,
      chapterPlannedEndDate: chapterPlannedEndDate ?? pushPrefs.chapterPlannedEndDate,
    }
    setPushPrefs(updated)
    saveNotificationPrefs(updated)
    if (isPushSubscribed) {
      const syncRes = await syncDevicePrefs(updated, {
        ceremonyTime,
        dayChangeTime: formWindowEnd,
      })
      if (!syncRes.success) {
        const msg = syncRes.error || 'Failed to sync reminder preferences'
        setPushError(msg)
        showToast(msg)
      }
    }
  }

  const handleSendTest = async () => {
    setPushError(null)
    setIsTestingPush(true)
    try {
      const res = await sendTestNotification()
      if (res.success) {
        showToast('Test notification sent!')
      } else {
        const msg = res.error || 'Failed to send test notification'
        setPushError(msg)
        showToast(msg)
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error sending test notification'
      setPushError(msg)
      showToast(msg)
    } finally {
      setIsTestingPush(false)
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
            !pushSupported
              ? 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border border-[var(--color-line)]'
              : pushPermission === 'denied'
              ? 'bg-[var(--color-danger)]/15 text-[var(--color-danger)]'
              : isPushSubscribed
              ? 'bg-[var(--color-success)]/15 text-[var(--color-success)]'
              : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border border-[var(--color-line)]'
          }`}
        >
          {!pushSupported
            ? 'Not supported'
            : pushPermission === 'denied'
            ? 'Blocked'
            : isPushSubscribed
            ? 'Active'
            : 'Disabled'}
        </span>
      </div>

      <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
        {isNativeReminders
          ? 'Daily gentle reminders at night, weekly insights notices, and chapter wraps scheduled directly on your phone. Works completely offline with zero servers.'
          : 'Daily gentle reminders at night, weekly insights notices, and chapter wraps. Payloads are strictly generic; zero journal content ever leaves your device.'}
      </p>

      {pushError && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--color-danger)]/35 bg-[var(--color-danger)]/10 px-3 py-2 text-[11px] leading-relaxed text-[var(--color-danger)] break-words"
        >
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="font-bold block">Push notification error</span>
              <span>{pushError}</span>
            </div>
            <button
              type="button"
              onClick={() => setPushError(null)}
              className="text-[10px] font-bold uppercase tracking-wider opacity-80 hover:opacity-100 shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      <div className="flex items-center justify-between pt-1">
        <div className="space-y-0.5">
          <span className="text-xs font-bold text-[var(--color-ink)] block">
            {isNativeReminders ? 'Enable Local Reminders' : 'Enable Push Notifications'}
          </span>
          <span className="text-[10px] text-[var(--color-ink-soft)] block">
            {isPushSubscribed
              ? 'Notifications are active on this device'
              : 'Turn on to receive reminders and alerts'}
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={isPushSubscribed}
          disabled={!pushSupported || isPushLoading}
          onClick={handleToggleMasterPush}
          aria-label="Enable Push Notifications"
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none disabled:opacity-40 ${
            isPushSubscribed ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
              isPushSubscribed ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>

      {isPushSubscribed && (
        <div className="space-y-3 pt-2 border-t border-[var(--color-line)]">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-[var(--color-ink)] block">
                  Daily Journal Reminder
                </span>
                <span className="text-[10px] text-[var(--color-ink-soft)]">
                  Nightly nudge when tonight's journal opens
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(pushPrefs.dailyReminder)}
                aria-label="Daily Journal Reminder"
                onClick={() => handleUpdatePrefs({ dailyReminder: !pushPrefs.dailyReminder })}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  pushPrefs.dailyReminder ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                    pushPrefs.dailyReminder ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {pushPrefs.dailyReminder && (
              <div className="flex items-center justify-between gap-2 pl-2 border-l-2 border-[var(--color-line)]">
                <span className="text-[11px] text-[var(--color-ink-soft)]">
                  Reminder Time ({formatTimeByPreference(pushPrefs.dailyReminderTime || '21:00', timeFormat)})
                </span>
                <input
                  type="time"
                  value={pushPrefs.dailyReminderTime || '21:00'}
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
              aria-checked={Boolean(pushPrefs.mondayInsights)}
              aria-label="Monday Morning Insights"
              onClick={() => handleUpdatePrefs({ mondayInsights: !pushPrefs.mondayInsights })}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                pushPrefs.mondayInsights ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                  pushPrefs.mondayInsights ? 'translate-x-4' : 'translate-x-0'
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
              aria-checked={Boolean(pushPrefs.chapterEnding)}
              aria-label="Chapter Ending Alert"
              onClick={() => handleUpdatePrefs({ chapterEnding: !pushPrefs.chapterEnding })}
              className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                pushPrefs.chapterEnding ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
              }`}
            >
              <span
                className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                  pushPrefs.chapterEnding ? 'translate-x-4' : 'translate-x-0'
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
                aria-checked={Boolean(pushPrefs.qotdReminder)}
                aria-label="Question of the Day Reminder"
                onClick={async () => {
                  const nextOn = !pushPrefs.qotdReminder
                  const time = pushPrefs.qotdReminderTime || qotdReminderTime || '20:00'
                  await setQotdReminderTime(nextOn ? time : null)
                  await handleUpdatePrefs({ qotdReminder: nextOn, qotdReminderTime: time })
                }}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  pushPrefs.qotdReminder ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                    pushPrefs.qotdReminder ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {pushPrefs.qotdReminder && (
              <div className="flex items-center justify-between gap-2 pl-2 border-l-2 border-[var(--color-line)]">
                <span className="text-[11px] text-[var(--color-ink-soft)]">
                  QOTD Time ({formatTimeByPreference(pushPrefs.qotdReminderTime || qotdReminderTime || '20:00', timeFormat)})
                </span>
                <input
                  type="time"
                  value={pushPrefs.qotdReminderTime || qotdReminderTime || '20:00'}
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
              disabled={isTestingPush}
              onClick={handleSendTest}
              className="w-full flex items-center justify-center space-x-2 py-2 px-3 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] text-xs font-semibold text-[var(--color-ink)] active:scale-95 transition-all disabled:opacity-50"
            >
              <Send size={13} className="text-[var(--color-accent)]" />
              <span>{isTestingPush ? 'Sending test notification...' : 'Send test notification'}</span>
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
