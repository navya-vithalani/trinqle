import { LocalNotifications, type LocalNotificationSchema, Weekday } from '@capacitor/local-notifications'
import type { TrinqleDB } from '../../data/db'
import { db as defaultDb } from '../../data/db'
import { SettingsRepository } from '../../data/repositories'
import type { Chapter } from '../../data/types'
import { getCeremonyMoment } from '../chapters'
import { addDays } from '../logicalDay'
import type { NotificationPrefs } from '../notifications/types'
import { isNativeAndroid, isNativePlatform } from './platform'

export const LEGACY_TRINQLE_REMINDERS_CHANNEL_ID = 'trinqle_reminders'
export const TRINQLE_REMINDERS_CHANNEL_ID = 'trinqle_reminders_v2'

export const NATIVE_NOTIFICATION_IDS = {
  DAILY: 101,
  MONDAY_INSIGHTS: 102,
  QOTD: 103,
  CHAPTER_ENDING_2D: 104,
  CHAPTER_ENDING_1D: 105,
  CEREMONY: 106,
  TEST: 999,
} as const

export const MANAGED_NOTIFICATION_IDS: number[] = [
  NATIVE_NOTIFICATION_IDS.DAILY,
  NATIVE_NOTIFICATION_IDS.MONDAY_INSIGHTS,
  NATIVE_NOTIFICATION_IDS.QOTD,
  NATIVE_NOTIFICATION_IDS.CHAPTER_ENDING_2D,
  NATIVE_NOTIFICATION_IDS.CHAPTER_ENDING_1D,
  NATIVE_NOTIFICATION_IDS.CEREMONY,
]

const NATIVE_NOTIF_ENABLED_STORAGE_KEY = 'trinqle_native_notifications_enabled'
export const SETTING_NATIVE_NOTIFICATIONS_ENABLED = 'native_notifications_enabled'

export async function loadNativeNotificationsEnabled(db: TrinqleDB = defaultDb): Promise<boolean> {
  try {
    const repo = new SettingsRepository(db)
    const stored = await repo.getSetting<boolean | undefined>(
      SETTING_NATIVE_NOTIFICATIONS_ENABLED,
      undefined
    )
    if (typeof stored === 'boolean') return stored

    if (typeof localStorage !== 'undefined') {
      const legacy = localStorage.getItem(NATIVE_NOTIF_ENABLED_STORAGE_KEY)
      if (legacy !== null) {
        const migrated = legacy === '1'
        await repo.setSetting(SETTING_NATIVE_NOTIFICATIONS_ENABLED, migrated)
        localStorage.removeItem(NATIVE_NOTIF_ENABLED_STORAGE_KEY)
        return migrated
      }
    }
    return false
  } catch {
    try {
      if (typeof localStorage === 'undefined') return false
      return localStorage.getItem(NATIVE_NOTIF_ENABLED_STORAGE_KEY) === '1'
    } catch {
      return false
    }
  }
}

export async function saveNativeNotificationsEnabled(
  enabled: boolean,
  db: TrinqleDB = defaultDb
): Promise<void> {
  try {
    await new SettingsRepository(db).setSetting(SETTING_NATIVE_NOTIFICATIONS_ENABLED, enabled)
  } catch {
    // Fallback ignored cleanly when DB unavailable
  }
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(NATIVE_NOTIF_ENABLED_STORAGE_KEY)
    }
  } catch {
    // Ignore storage errors
  }
}

function parseHourMinute(hhmm: string | undefined, fallbackHour: number, fallbackMinute: number): {
  hour: number
  minute: number
} {
  if (!hhmm || !/^\d{1,2}:\d{2}$/.test(hhmm)) {
    return { hour: fallbackHour, minute: fallbackMinute }
  }
  const [hStr, mStr] = hhmm.split(':')
  const hour = Math.max(0, Math.min(23, parseInt(hStr, 10) || 0))
  const minute = Math.max(0, Math.min(59, parseInt(mStr, 10) || 0))
  return { hour, minute }
}

function buildLocalDateAt(dateStr: string, hour: number, minute: number): Date {
  const [y, m, d] = dateStr.split('-').map(Number)
  return new Date(y, m - 1, d, hour, minute, 0, 0)
}

/**
 * Pure builder converting NotificationPrefs + active chapter bounds into Capacitor
 * LocalNotificationSchema definitions. Uses generic privacy-safe copy only.
 */
export function buildNativeNotificationSchedules(
  prefs: NotificationPrefs,
  options?: {
    activeChapter?: Pick<Chapter, 'plannedEndDate' | 'status'> | null
    ceremonyTime?: string
    formWindowEnd?: string
    dayReviewStart?: string
    dayReviewAlwaysOpen?: boolean
    now?: Date
  }
): LocalNotificationSchema[] {
  const nowMs = (options?.now ?? new Date()).getTime()
  const notifications: LocalNotificationSchema[] = []
  const channelId = TRINQLE_REMINDERS_CHANNEL_ID

  // 1. Daily Day Review reminder (tied to dayReviewStart; skipped in 24/7 mode)
  if (prefs.dailyReminder && !options?.dayReviewAlwaysOpen) {
    const { hour, minute } = parseHourMinute(
      options?.dayReviewStart || prefs.dailyReminderTime,
      21,
      0
    )
    notifications.push({
      id: NATIVE_NOTIFICATION_IDS.DAILY,
      title: 'Trinqle',
      body: 'Day Review is open.',
      channelId,
      isExactNotification: false,
      foreground: true,
      schedule: {
        on: { hour, minute },
        repeats: true,
        allowWhileIdle: true,
      },
      extra: { url: '/', type: 'daily' },
      autoCancel: true,
    })
  }

  // 2. Monday morning insights notice
  if (prefs.mondayInsights) {
    const { hour, minute } = parseHourMinute(prefs.mondayInsightsTime, 9, 0)
    notifications.push({
      id: NATIVE_NOTIFICATION_IDS.MONDAY_INSIGHTS,
      title: 'Trinqle',
      body: 'Your weekly insights are ready to review.',
      channelId,
      isExactNotification: false,
      foreground: true,
      schedule: {
        on: { weekday: Weekday.Monday, hour, minute },
        repeats: true,
        allowWhileIdle: true,
      },
      extra: { url: '/?tab=insights', type: 'monday_insights' },
      autoCancel: true,
    })
  }

  // 3. Question of the Day reminder
  if (prefs.qotdReminder) {
    const { hour, minute } = parseHourMinute(prefs.qotdReminderTime, 20, 0)
    notifications.push({
      id: NATIVE_NOTIFICATION_IDS.QOTD,
      title: 'Trinqle',
      body: "Today's question of the day is ready.",
      channelId,
      isExactNotification: false,
      foreground: true,
      schedule: {
        on: { hour, minute },
        repeats: true,
        allowWhileIdle: true,
      },
      extra: { url: '/?tab=home', type: 'qotd_reminder' },
      autoCancel: true,
    })
  }

  // 4. Chapter ending & Closing Ceremony reminders (only when active chapter is open)
  const plannedEndDate =
    options && 'activeChapter' in options
      ? options.activeChapter?.status === 'open'
        ? options.activeChapter.plannedEndDate
        : undefined
      : prefs.chapterPlannedEndDate

  if (plannedEndDate && /^\d{4}-\d{2}-\d{2}$/.test(plannedEndDate)) {
    if (prefs.chapterEnding) {
      const twoDaysBefore = buildLocalDateAt(addDays(plannedEndDate, -2), 9, 0)
      if (twoDaysBefore.getTime() > nowMs) {
        notifications.push({
          id: NATIVE_NOTIFICATION_IDS.CHAPTER_ENDING_2D,
          title: 'Trinqle',
          body: 'Your chapter wraps up soon. Add any reflections or pages you want to keep.',
          channelId,
          isExactNotification: false,
          foreground: true,
          schedule: {
            at: twoDaysBefore,
            allowWhileIdle: true,
          },
          extra: { url: '/?tab=home', type: 'chapter_ending' },
          autoCancel: true,
        })
      }

      const oneDayBefore = buildLocalDateAt(addDays(plannedEndDate, -1), 9, 0)
      if (oneDayBefore.getTime() > nowMs) {
        notifications.push({
          id: NATIVE_NOTIFICATION_IDS.CHAPTER_ENDING_1D,
          title: 'Trinqle',
          body: 'One day left in your current chapter.',
          channelId,
          isExactNotification: false,
          foreground: true,
          schedule: {
            at: oneDayBefore,
            allowWhileIdle: true,
          },
          extra: { url: '/?tab=home', type: 'chapter_ending' },
          autoCancel: true,
        })
      }
    }

    if (prefs.ceremonyReminder !== false) {
      const ceremonyTime = options?.ceremonyTime || prefs.ceremonyTime || '09:00'
      const formWindowEnd = options?.formWindowEnd || '03:00'
      const { momentMs } = getCeremonyMoment(plannedEndDate, ceremonyTime, formWindowEnd)
      if (momentMs > nowMs) {
        notifications.push({
          id: NATIVE_NOTIFICATION_IDS.CEREMONY,
          title: 'Trinqle',
          body: 'Your chapter is ready for its closing ceremony.',
          channelId,
          isExactNotification: false,
          foreground: true,
          schedule: {
            at: new Date(momentMs),
            allowWhileIdle: true,
          },
          extra: { url: '/?tab=home', type: 'ceremony_reminder' },
          autoCancel: true,
        })
      }
    }
  }

  return notifications
}

export async function ensureNativeNotificationChannel(): Promise<void> {
  if (!isNativeAndroid()) return
  try {
    // Delete legacy IMPORTANCE_DEFAULT channel so existing installs migrate cleanly to heads-up importance.
    await LocalNotifications.deleteChannel({ id: LEGACY_TRINQLE_REMINDERS_CHANNEL_ID }).catch(
      () => {}
    )
    await LocalNotifications.createChannel({
      id: TRINQLE_REMINDERS_CHANNEL_ID,
      name: 'Journal Reminders',
      description: 'Nightly check-ins, QOTD, weekly insights, and chapter ceremony notices',
      importance: 4,
      visibility: 1,
      vibration: true,
      lights: true,
    })
  } catch {
    // Ignore channel creation failures
  }
}

export async function getNativeNotificationPermission(): Promise<NotificationPermission> {
  if (!isNativePlatform()) return 'denied'
  try {
    const res = await LocalNotifications.checkPermissions()
    if (res.display === 'granted') return 'granted'
    if (res.display === 'denied') return 'denied'
    return 'default'
  } catch {
    return 'default'
  }
}

export async function requestNativeNotificationPermission(): Promise<NotificationPermission> {
  if (!isNativePlatform()) return 'denied'
  try {
    const res = await LocalNotifications.requestPermissions()
    if (res.display === 'granted') return 'granted'
    if (res.display === 'denied') return 'denied'
    return 'default'
  } catch {
    return 'denied'
  }
}

export async function cancelAllManagedNativeNotifications(): Promise<void> {
  if (!isNativePlatform()) return
  try {
    await LocalNotifications.cancel({
      notifications: MANAGED_NOTIFICATION_IDS.map((id) => ({ id })),
    })
  } catch {
    // Ignore cancellation errors
  }
}

export async function syncNativeLocalNotifications(
  prefs: NotificationPrefs,
  options?: {
    activeChapter?: Pick<Chapter, 'plannedEndDate' | 'status'> | null
    ceremonyTime?: string
    formWindowEnd?: string
    dayReviewStart?: string
    dayReviewAlwaysOpen?: boolean
    enabledOverride?: boolean
  }
): Promise<{ success: boolean; scheduledCount: number; error?: string }> {
  if (!isNativePlatform()) {
    return { success: false, scheduledCount: 0, error: 'Not running in native shell' }
  }

  const enabled = options?.enabledOverride ?? (await loadNativeNotificationsEnabled())
  await cancelAllManagedNativeNotifications()

  if (!enabled) {
    return { success: true, scheduledCount: 0 }
  }

  const perm = await getNativeNotificationPermission()
  if (perm !== 'granted') {
    return { success: false, scheduledCount: 0, error: 'Notification permission not granted' }
  }

  await ensureNativeNotificationChannel()

  const items = buildNativeNotificationSchedules(prefs, {
    activeChapter: options?.activeChapter,
    ceremonyTime: options?.ceremonyTime,
    formWindowEnd: options?.formWindowEnd,
    dayReviewStart: options?.dayReviewStart,
    dayReviewAlwaysOpen: options?.dayReviewAlwaysOpen,
  })

  if (items.length === 0) {
    return { success: true, scheduledCount: 0 }
  }

  try {
    await LocalNotifications.schedule({ notifications: items })
    return { success: true, scheduledCount: items.length }
  } catch (err: unknown) {
    return {
      success: false,
      scheduledCount: 0,
      error: err instanceof Error ? err.message : 'Failed to schedule local notifications',
    }
  }
}

export async function sendNativeTestNotification(): Promise<{ success: boolean; error?: string }> {
  if (!isNativePlatform()) {
    return { success: false, error: 'Not running in native shell' }
  }
  const perm = await getNativeNotificationPermission()
  if (perm !== 'granted') {
    const req = await requestNativeNotificationPermission()
    if (req !== 'granted') {
      return { success: false, error: 'Notification permission denied on device' }
    }
  }
  await ensureNativeNotificationChannel()
  try {
    await LocalNotifications.schedule({
      notifications: [
        {
          id: NATIVE_NOTIFICATION_IDS.TEST,
          title: 'Trinqle',
          body: 'Test reminder from Trinqle. Local reminders are working!',
          channelId: TRINQLE_REMINDERS_CHANNEL_ID,
          isExactNotification: false,
          schedule: {
            at: new Date(Date.now() + 1500),
            allowWhileIdle: true,
          },
          foreground: true,
          autoCancel: true,
          extra: { url: '/', type: 'test' },
        },
      ],
    })
    return { success: true }
  } catch (err: unknown) {
    return {
      success: false,
      error: err instanceof Error ? err.message : 'Failed to schedule test reminder',
    }
  }
}
