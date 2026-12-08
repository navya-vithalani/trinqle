import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { sanitizeNotificationPrefs } from '../core/notifications/validation'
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

  beforeEach(() => {
    ;(globalThis as { localStorage: Storage }).localStorage = createMemoryStorage()
  })

  afterEach(() => {
    if (prevStorage) {
      ;(globalThis as { localStorage: Storage }).localStorage = prevStorage
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage
    }
  })

  it('validates and sanitizes NotificationPrefs strictly', () => {
    const clean = sanitizeNotificationPrefs({
      dailyReminder: true,
      dailyReminderTime: '21:30',
      chapterPlannedEndDate: '2026-12-20',
      injectedExtra: 'drop table',
    })
    expect(clean.ok).toBe(true)
    if (clean.ok) {
      expect((clean.value as Record<string, unknown>).injectedExtra).toBeUndefined()
      expect(clean.value.chapterPlannedEndDate).toBe('2026-12-20')
      expect(clean.value.dailyReminderTime).toBe('21:30')
    }

    expect(sanitizeNotificationPrefs({ dailyReminderTime: '25:99' }, { partial: true }).ok).toBe(false)
    expect(sanitizeNotificationPrefs({ ceremonyTargetDate: 'not-a-date' }, { partial: true }).ok).toBe(false)

    const parsedCancel = sanitizeNotificationPrefs({ ceremonyTargetDate: '' }, { partial: true })
    expect(parsedCancel.ok).toBe(true)
    if (parsedCancel.ok) {
      expect(parsedCancel.value.ceremonyTargetDate).toBe('')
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

  it('persists local notification preferences and ceremony target updates locally', async () => {
    saveNotificationPrefs({ ...DEFAULT_NOTIFICATION_PREFS, dailyReminderTime: '22:15' })
    expect(loadNotificationPrefs().dailyReminderTime).toBe('22:15')

    await syncDevicePrefs({ ...DEFAULT_NOTIFICATION_PREFS, qotdReminder: true, qotdReminderTime: '19:45' })
    expect(loadNotificationPrefs().qotdReminder).toBe(true)
    expect(loadNotificationPrefs().qotdReminderTime).toBe('19:45')

    await syncChapterPlannedEndDate('2026-12-30')
    expect(loadNotificationPrefs().chapterPlannedEndDate).toBe('2026-12-30')

    await syncChapterCeremonySchedule({
      plannedEndDate: '2026-12-30',
      ceremonyTime: '09:30',
      dayChangeTime: '03:00',
      ceremonyReminder: true,
      isClosed: false,
    })
    const afterSchedule = loadNotificationPrefs()
    expect(afterSchedule.ceremonyTime).toBe('09:30')
    expect(afterSchedule.ceremonyTargetDate).toBe('2026-12-31')

    await syncChapterCeremonySchedule({
      plannedEndDate: '2026-12-30',
      ceremonyTime: '09:30',
      dayChangeTime: '03:00',
      ceremonyReminder: true,
      isClosed: true,
    })
    expect(loadNotificationPrefs().ceremonyTargetDate).toBe('')
  })
})
