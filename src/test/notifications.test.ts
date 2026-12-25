import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { db } from '../data/db'
import { DEFAULT_NOTIFICATION_PREFS } from '../core/notifications/types'
import {
  disableDeviceReminders,
  enableDeviceReminders,
  getRemindersMode,
  getRemindersStatus,
  isRemindersSupported,
  loadNotificationPrefs,
  saveNotificationPrefs,
  sendTestNotification,
  syncChapterCeremonySchedule,
  syncChapterPlannedEndDate,
  syncDevicePrefs,
} from '../core/notifications/client'

function createMemoryStorage(): Storage {
  const map = new Map<string, string>()
  return {
    get length() {
      return map.size
    },
    key(index: number) {
      return Array.from(map.keys())[index] ?? null
    },
    getItem(k: string) {
      return map.get(k) ?? null
    },
    setItem(k: string, v: string) {
      map.set(k, v)
    },
    removeItem(k: string) {
      map.delete(k)
    },
    clear() {
      map.clear()
    },
  }
}

describe('Local Notification Preferences & Client Guards', () => {
  const prevStorage = (globalThis as { localStorage?: Storage }).localStorage

  beforeEach(async () => {
    ;(globalThis as { localStorage: Storage }).localStorage = createMemoryStorage()
    await db.delete()
    await db.open()
  })

  afterEach(() => {
    if (prevStorage) {
      ;(globalThis as { localStorage: Storage }).localStorage = prevStorage
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage
    }
  })

  it('reports local reminders unsupported cleanly on web browsers with zero network calls', async () => {
    expect(isRemindersSupported()).toBe(false)
    expect(getRemindersMode()).toBe('web')

    const status = await getRemindersStatus()
    expect(status).toEqual({
      mode: 'web',
      supported: false,
      permission: 'denied',
      enabled: false,
    })

    const enabled = await enableDeviceReminders()
    expect(enabled.success).toBe(false)
    expect(enabled.permission).toBe('denied')

    const disabled = await disableDeviceReminders()
    expect(disabled.success).toBe(true)

    const testSend = await sendTestNotification()
    expect(testSend.success).toBe(false)
  })

  it('persists notification preferences in db.settings and updates ceremony targets', async () => {
    await saveNotificationPrefs({ ...DEFAULT_NOTIFICATION_PREFS, dailyReminderTime: '22:15' })
    expect((await loadNotificationPrefs()).dailyReminderTime).toBe('22:15')

    await syncDevicePrefs({ ...DEFAULT_NOTIFICATION_PREFS, qotdReminder: true, qotdReminderTime: '19:45' })
    const afterSync = await loadNotificationPrefs()
    expect(afterSync.qotdReminder).toBe(true)
    expect(afterSync.qotdReminderTime).toBe('19:45')

    await syncChapterPlannedEndDate('2026-12-30')
    expect((await loadNotificationPrefs()).chapterPlannedEndDate).toBe('2026-12-30')

    await syncChapterCeremonySchedule({
      plannedEndDate: '2026-12-30',
      ceremonyTime: '09:30',
      dayChangeTime: '03:00',
      ceremonyReminder: true,
      isClosed: false,
    })
    const afterSchedule = await loadNotificationPrefs()
    expect(afterSchedule.ceremonyTime).toBe('09:30')
    expect(afterSchedule.ceremonyTargetDate).toBe('2026-12-31')

    await syncChapterCeremonySchedule({
      plannedEndDate: '2026-12-30',
      ceremonyTime: '09:30',
      dayChangeTime: '03:00',
      ceremonyReminder: true,
      isClosed: true,
    })
    expect((await loadNotificationPrefs()).ceremonyTargetDate).toBe('')

    // Legacy localStorage prefs migrate once into db.settings and clean up localStorage
    await db.settings.delete('notifications')
    localStorage.setItem(
      'trinqle_notification_prefs',
      JSON.stringify({ ...DEFAULT_NOTIFICATION_PREFS, mondayInsights: false, qotdReminderTime: '18:30' })
    )
    const migrated = await loadNotificationPrefs()
    expect(migrated.mondayInsights).toBe(false)
    expect(migrated.qotdReminderTime).toBe('18:30')
    expect(localStorage.getItem('trinqle_notification_prefs')).toBeNull()
    expect((await db.settings.get('notifications'))?.value).toBeTruthy()
  })
})
