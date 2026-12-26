import type { NotificationPrefs } from './types.js'
import { DEFAULT_NOTIFICATION_PREFS } from './types.js'
import { db as defaultDb, type TrinqleDB } from '../../data/db.js'
import { loadAppSettings, saveAppSetting } from '../settings.js'
import { getCeremonyMoment } from '../chapters.js'
import { isNativeAndroid, isNativePlatform } from '../native/platform.js'
import {
  cancelAllManagedNativeNotifications,
  ensureNativeNotificationChannel,
  getNativeNotificationPermission,
  loadNativeNotificationsEnabled,
  requestNativeNotificationPermission,
  saveNativeNotificationsEnabled,
  sendNativeTestNotification,
  syncNativeLocalNotifications,
} from '../native/notifications.js'

const LEGACY_PREFS_STORAGE_KEY = 'trinqle_notification_prefs'

export function isRemindersSupported(): boolean {
  return isNativePlatform()
}

export function getRemindersMode(): 'native' | 'web' {
  return isNativePlatform() ? 'native' : 'web'
}

export async function getRemindersStatus(): Promise<{
  mode: 'native' | 'web'
  supported: boolean
  permission: NotificationPermission
  enabled: boolean
}> {
  if (!isNativePlatform()) {
    return {
      mode: 'web',
      supported: false,
      permission: 'denied',
      enabled: false,
    }
  }
  const permission = await getNativeNotificationPermission()
  const enabled = (await loadNativeNotificationsEnabled()) && permission === 'granted'
  return {
    mode: 'native',
    supported: true,
    permission,
    enabled,
  }
}

export async function loadNotificationPrefs(
  db: TrinqleDB = defaultDb
): Promise<NotificationPrefs> {
  const existingRow = await db.settings.get('notifications').catch(() => undefined)
  if (existingRow && existingRow.value && typeof existingRow.value === 'object') {
    return {
      ...DEFAULT_NOTIFICATION_PREFS,
      ...(existingRow.value as Partial<NotificationPrefs>),
    }
  }

  // One-time migration from legacy localStorage storage into db.settings.notifications
  try {
    const raw =
      typeof localStorage !== 'undefined' ? localStorage.getItem(LEGACY_PREFS_STORAGE_KEY) : null
    if (raw) {
      const migrated: NotificationPrefs = {
        ...DEFAULT_NOTIFICATION_PREFS,
        ...(JSON.parse(raw) as Partial<NotificationPrefs>),
      }
      await saveAppSetting('notifications', migrated, db)
      localStorage.removeItem(LEGACY_PREFS_STORAGE_KEY)
      return migrated
    }
  } catch {
    // Ignore storage parse/migration errors
  }

  const settings = await loadAppSettings(db).catch(() => null)
  return settings?.notifications ? { ...settings.notifications } : { ...DEFAULT_NOTIFICATION_PREFS }
}

export async function saveNotificationPrefs(
  prefs: NotificationPrefs,
  db: TrinqleDB = defaultDb
): Promise<void> {
  const normalized: NotificationPrefs = { ...DEFAULT_NOTIFICATION_PREFS, ...prefs }
  await saveAppSetting('notifications', normalized, db)
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.removeItem(LEGACY_PREFS_STORAGE_KEY)
    }
  } catch {
    // Ignore storage cleanup errors
  }
}

export async function enableDeviceReminders(
  prefs?: NotificationPrefs,
  options?: {
    ceremonyTime?: string
    dayChangeTime?: string
    dayReviewStart?: string
    dayReviewAlwaysOpen?: boolean
  }
): Promise<{ success: boolean; permission: NotificationPermission; error?: string }> {
  const resolvedPrefs = prefs ?? (await loadNotificationPrefs())
  if (!isNativePlatform()) {
    return {
      success: false,
      permission: 'denied',
      error: 'Reminders run locally in the Trinqle Android app',
    }
  }

  const permission = await requestNativeNotificationPermission()
  if (permission !== 'granted') {
    await saveNativeNotificationsEnabled(false)
    return {
      success: false,
      permission,
      error: 'Notification permission was not granted on this device',
    }
  }

  await saveNativeNotificationsEnabled(true)
  await saveNotificationPrefs(resolvedPrefs)
  const syncRes = await syncNativeLocalNotifications(resolvedPrefs, {
    ceremonyTime: options?.ceremonyTime || resolvedPrefs.ceremonyTime,
    formWindowEnd: options?.dayChangeTime,
    dayReviewStart: options?.dayReviewStart,
    dayReviewAlwaysOpen: options?.dayReviewAlwaysOpen,
    enabledOverride: true,
  })
  return {
    success: syncRes.success,
    permission,
    error: syncRes.error,
  }
}

export async function disableDeviceReminders(): Promise<{ success: boolean; error?: string }> {
  if (!isNativePlatform()) {
    return { success: true }
  }
  await saveNativeNotificationsEnabled(false)
  await cancelAllManagedNativeNotifications()
  return { success: true }
}

/**
 * Persists updated notification preferences and syncs on-device native LocalNotifications when enabled.
 */
export async function syncDevicePrefs(
  prefs: NotificationPrefs,
  options?: {
    ceremonyTime?: string
    dayChangeTime?: string
    dayReviewStart?: string
    dayReviewAlwaysOpen?: boolean
  }
): Promise<{ success: boolean; error?: string }> {
  await saveNotificationPrefs(prefs)

  if (!isNativePlatform() || !(await loadNativeNotificationsEnabled())) {
    return { success: true }
  }

  const res = await syncNativeLocalNotifications(prefs, {
    ceremonyTime: options?.ceremonyTime || prefs.ceremonyTime,
    formWindowEnd: options?.dayChangeTime,
    dayReviewStart: options?.dayReviewStart,
    dayReviewAlwaysOpen: options?.dayReviewAlwaysOpen,
  })
  return { success: res.success, error: res.error }
}

/**
 * Syncs the stored nightly reminder time and native schedule whenever Day Review window settings change.
 */
export async function syncDayReviewReminderSetting(params: {
  dayReviewStart: string
  dayReviewAlwaysOpen: boolean
  ceremonyTime?: string
  dayChangeTime?: string
}): Promise<void> {
  const current = await loadNotificationPrefs()
  const updated: NotificationPrefs = {
    ...current,
    dailyReminderTime: params.dayReviewStart || current.dailyReminderTime,
  }
  await syncDevicePrefs(updated, {
    ceremonyTime: params.ceremonyTime,
    dayChangeTime: params.dayChangeTime,
    dayReviewStart: params.dayReviewStart,
    dayReviewAlwaysOpen: params.dayReviewAlwaysOpen,
  })
}

/**
 * Keeps the active chapter's plannedEndDate synced in reminder preferences so chapter_ending alerts fire on time.
 */
export async function syncChapterPlannedEndDate(plannedEndDate?: string): Promise<void> {
  const current = await loadNotificationPrefs()
  const normalized =
    plannedEndDate && /^\d{4}-\d{2}-\d{2}$/.test(plannedEndDate) ? plannedEndDate : undefined
  if (current.chapterPlannedEndDate === normalized) return

  const updated: NotificationPrefs = {
    ...current,
    chapterPlannedEndDate: normalized,
  }
  await saveNotificationPrefs(updated)

  if (isNativePlatform() && (await loadNativeNotificationsEnabled())) {
    await syncNativeLocalNotifications(updated).catch(() => {})
  }
}

/**
 * Keeps the one-off Closing Ceremony reminder synchronized with active chapter + Settings.
 * Passing `isClosed: true` or missing plannedEndDate cancels the scheduled ceremony reminder.
 */
export async function syncChapterCeremonySchedule(params: {
  plannedEndDate?: string
  ceremonyTime: string
  dayChangeTime: string
  ceremonyReminder: boolean
  isClosed?: boolean
}): Promise<void> {
  const current = await loadNotificationPrefs()
  const validPlanned =
    !params.isClosed &&
    params.plannedEndDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(params.plannedEndDate)
      ? params.plannedEndDate
      : undefined
  const nextTargetDate =
    validPlanned && params.ceremonyReminder
      ? getCeremonyMoment(validPlanned, params.ceremonyTime, params.dayChangeTime).calendarDate
      : ''
  const nextCeremonyTime = params.ceremonyTime || '09:00'

  if (
    current.chapterPlannedEndDate === validPlanned &&
    current.ceremonyReminder === params.ceremonyReminder &&
    current.ceremonyTime === nextCeremonyTime &&
    (current.ceremonyTargetDate || '') === nextTargetDate
  ) {
    return
  }

  const updated: NotificationPrefs = {
    ...current,
    chapterPlannedEndDate: validPlanned,
    ceremonyReminder: params.ceremonyReminder,
    ceremonyTime: nextCeremonyTime,
    ceremonyTargetDate: nextTargetDate,
  }
  await saveNotificationPrefs(updated)

  if (isNativePlatform() && (await loadNativeNotificationsEnabled())) {
    await syncNativeLocalNotifications(updated, {
      ceremonyTime: nextCeremonyTime,
      formWindowEnd: params.dayChangeTime,
    }).catch(() => {})
  }
}

/**
 * Migrates the Android notification channel and re-syncs scheduled local reminders
 * on app startup when reminders are active.
 */
export async function syncNativeNotificationsOnBoot(options?: {
  activeChapter?: { plannedEndDate: string; status: 'open' | 'closed' } | null
  ceremonyTime?: string
  formWindowEnd?: string
  dayReviewStart?: string
  dayReviewAlwaysOpen?: boolean
}): Promise<void> {
  if (!isNativeAndroid()) return
  await ensureNativeNotificationChannel()
  if (!(await loadNativeNotificationsEnabled())) return
  const prefs = await loadNotificationPrefs()
  await syncNativeLocalNotifications(prefs, options)
}

/**
 * Sends a local test notification on native Android.
 */
export async function sendTestNotification(): Promise<{ success: boolean; error?: string }> {
  if (!isNativePlatform()) {
    return { success: false, error: 'Local test notifications run in the Trinqle Android app' }
  }
  return sendNativeTestNotification()
}
