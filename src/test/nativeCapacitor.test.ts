import { describe, it, expect } from 'vitest'
import 'fake-indexeddb/auto'
import { TrinqleDB } from '../data/db'
import {
  NATIVE_NOTIFICATION_IDS,
  buildNativeNotificationSchedules,
  loadNativeNotificationsEnabled,
  saveNativeNotificationsEnabled,
} from '../core/native/notifications'
import { base64ToUint8Array, uint8ArrayToBase64 } from '../core/native/share'
import { isDeviceLocalSettingKey } from '../core/settings'
import { DEFAULT_NOTIFICATION_PREFS } from '../core/notifications/types'

describe('Native Notifications, Base64 Share & Device-Local Settings', () => {
  it('marks auto-backup keys as device-local', () => {
    expect(isDeviceLocalSettingKey('native_auto_backup_last_at')).toBe(true)
    expect(isDeviceLocalSettingKey('native_auto_backup_error')).toBe(true)
  })

  it('builds inexact privacy-safe local notification schedules including ceremony & chapter ending', () => {
    const now = new Date(2026, 11, 1, 10, 0, 0)
    const prefs = {
      ...DEFAULT_NOTIFICATION_PREFS,
      dailyReminder: true,
      dailyReminderTime: '21:15',
      mondayInsights: true,
      mondayInsightsTime: '08:30',
      qotdReminder: true,
      qotdReminderTime: '19:45',
      chapterEnding: true,
      ceremonyReminder: true,
      ceremonyTime: '09:00',
    }

    const schedules = buildNativeNotificationSchedules(prefs, {
      activeChapter: { status: 'open', plannedEndDate: '2026-12-20' },
      ceremonyTime: '09:00',
      formWindowEnd: '03:00',
      now,
    })

    const ids = schedules.map((s) => s.id)
    expect(ids).toContain(NATIVE_NOTIFICATION_IDS.DAILY)
    expect(ids).toContain(NATIVE_NOTIFICATION_IDS.MONDAY_INSIGHTS)
    expect(ids).toContain(NATIVE_NOTIFICATION_IDS.QOTD)
    expect(ids).toContain(NATIVE_NOTIFICATION_IDS.CHAPTER_ENDING_2D)
    expect(ids).toContain(NATIVE_NOTIFICATION_IDS.CHAPTER_ENDING_1D)
    expect(ids).toContain(NATIVE_NOTIFICATION_IDS.CEREMONY)

    for (const item of schedules) {
      expect(item.isExactNotification).toBe(false)
      expect(item.foreground).toBe(true)
      expect(item.channelId).toBe('trinqle_reminders_v2')
      expect(item.title).toBe('Trinqle')
    }
  })

  it('round-trips base64 encoding cleanly for binary payloads', () => {
    const sample = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 127, 128, 255])
    const b64 = uint8ArrayToBase64(sample)
    const decoded = base64ToUint8Array(b64)
    expect(Array.from(decoded)).toEqual(Array.from(sample))
  })

  it('skips chapter-ending & ceremony schedules when activeChapter is closed or missing and persists toggle in db.settings', async () => {
    const db = new TrinqleDB(`trinqle_notif_test_${Math.random().toString(36).slice(2)}`)
    await db.open()
    try {
      await saveNativeNotificationsEnabled(true, db)
      expect(await loadNativeNotificationsEnabled(db)).toBe(true)
      await saveNativeNotificationsEnabled(false, db)
      expect(await loadNativeNotificationsEnabled(db)).toBe(false)

      const schedulesNoChapter = buildNativeNotificationSchedules(
        { ...DEFAULT_NOTIFICATION_PREFS, chapterEnding: true, ceremonyReminder: true },
        { activeChapter: null, now: new Date(2026, 11, 1, 10, 0, 0) }
      )
      expect(schedulesNoChapter.map((s) => s.id)).not.toContain(NATIVE_NOTIFICATION_IDS.CHAPTER_ENDING_1D)
      expect(schedulesNoChapter.map((s) => s.id)).not.toContain(NATIVE_NOTIFICATION_IDS.CEREMONY)

      const schedulesClosed = buildNativeNotificationSchedules(
        { ...DEFAULT_NOTIFICATION_PREFS, chapterEnding: true, ceremonyReminder: true },
        { activeChapter: { status: 'closed', plannedEndDate: '2026-12-20' }, now: new Date(2026, 11, 1, 10, 0, 0) }
      )
      expect(schedulesClosed.map((s) => s.id)).not.toContain(NATIVE_NOTIFICATION_IDS.CHAPTER_ENDING_1D)
      expect(schedulesClosed.map((s) => s.id)).not.toContain(NATIVE_NOTIFICATION_IDS.CEREMONY)
    } finally {
      await db.delete()
    }
  })
})
