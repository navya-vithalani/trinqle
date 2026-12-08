import { describe, it, expect, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'
import { TrinqleDB } from '../data/db'
import {
  getNativeAutoBackupStatus,
  getWeekStartKey,
  listNativeAutoBackups,
  planAutoBackupRotation,
  readNativeAutoBackupBytes,
  runNativeAutoBackup,
  type NativeFilesystemAdapter,
} from '../core/native/autoBackup'
import {
  NATIVE_NOTIFICATION_IDS,
  buildNativeNotificationSchedules,
} from '../core/native/notifications'
import { base64ToUint8Array, uint8ArrayToBase64 } from '../core/native/share'
import { inspectFullBackupZip } from '../core/fullBackup'
import { isDeviceLocalSettingKey } from '../core/settings'
import { DEFAULT_NOTIFICATION_PREFS } from '../core/notifications/types'

function createMemoryFs(): {
  fs: NativeFilesystemAdapter
  files: Map<string, string>
} {
  const files = new Map<string, string>()
  const fs: NativeFilesystemAdapter = {
    async mkdir() {},
    async writeBase64File(path, base64) {
      files.set(path, base64)
    },
    async readBase64File(path) {
      const val = files.get(path)
      if (!val) throw new Error(`File not found: ${path}`)
      return val
    },
    async readdir(dirPath) {
      const prefix = `${dirPath}/`
      const out = []
      for (const [k, v] of files.entries()) {
        if (k.startsWith(prefix)) {
          out.push({ name: k.slice(prefix.length), size: v.length })
        }
      }
      return out
    },
    async deleteFile(path) {
      files.delete(path)
    },
  }
  return { fs, files }
}

describe('Feature 1: Native Auto Backup, Rotation, Notifications & Web Guards', () => {
  let db: TrinqleDB

  beforeEach(async () => {
    db = new TrinqleDB(`trinqle_f1_test_${Date.now()}_${Math.random()}`)
    await db.open()
  })

  it('computes Monday week keys and prunes excess daily (>7) and weekly (>4) backups', () => {
    expect(getWeekStartKey('2026-12-05')).toBe('2026-11-30') // Saturday -> Monday
    expect(getWeekStartKey('2026-11-30')).toBe('2026-11-30')

    const existing = [
      'trinqle_auto_daily_2026-11-26.zip',
      'trinqle_auto_daily_2026-11-27.zip',
      'trinqle_auto_daily_2026-11-28.zip',
      'trinqle_auto_daily_2026-11-29.zip',
      'trinqle_auto_daily_2026-11-30.zip',
      'trinqle_auto_daily_2026-12-01.zip',
      'trinqle_auto_daily_2026-12-02.zip',
      'trinqle_auto_daily_2026-12-03.zip',
      'trinqle_auto_daily_2026-12-04.zip',
      'trinqle_auto_weekly_2026-10-26.zip',
      'trinqle_auto_weekly_2026-11-02.zip',
      'trinqle_auto_weekly_2026-11-09.zip',
      'trinqle_auto_weekly_2026-11-16.zip',
      'trinqle_auto_weekly_2026-11-23.zip',
    ]

    const pruned = planAutoBackupRotation(existing, 7, 4)
    expect(pruned).toEqual([
      'trinqle_auto_daily_2026-11-27.zip',
      'trinqle_auto_daily_2026-11-26.zip',
      'trinqle_auto_weekly_2026-10-26.zip',
    ])
  })

  it('writes verified daily & weekly backup ZIPs, throttles within 24h / same day, and restores cleanly', async () => {
    const { fs, files } = createMemoryFs()
    await db.chapters.put({
      id: 'ch_1',
      status: 'open',
      title: 'Android Chapter',
      startDate: '2026-12-01',
      plannedEndDate: '2026-12-28',
      themeId: 'cutesy-light',
      characterId: 'white-cat',
      createdAt: 1000,
      updatedAt: 1000,
    })

    const day1Ms = new Date(2026, 11, 5, 22, 0, 0).getTime()
    const first = await runNativeAutoBackup('day_saved', {
      db,
      fs,
      nowMs: day1Ms,
      forceSupported: true,
    })
    expect(first.ran).toBe(true)
    expect(first.filename).toBe('trinqle_auto_daily_2026-12-05.zip')
    expect(files.has('Trinqle/trinqle_auto_daily_2026-12-05.zip')).toBe(true)
    expect(files.has('Trinqle/trinqle_auto_weekly_2026-11-30.zip')).toBe(true)

    // Second day_saved on same day is skipped
    const sameDay = await runNativeAutoBackup('day_saved', {
      db,
      fs,
      nowMs: day1Ms + 60 * 60 * 1000,
      forceSupported: true,
    })
    expect(sameDay.ran).toBe(false)
    expect(sameDay.skippedReason).toBe('already_backed_up_today')

    // app_open within 24h is skipped
    const within24h = await runNativeAutoBackup('app_open', {
      db,
      fs,
      nowMs: day1Ms + 12 * 60 * 60 * 1000,
      forceSupported: true,
    })
    expect(within24h.ran).toBe(false)
    expect(within24h.skippedReason).toBe('within_24h_window')

    // app_open after 25h runs and produces next daily file
    const after25h = await runNativeAutoBackup('app_open', {
      db,
      fs,
      nowMs: day1Ms + 25 * 60 * 60 * 1000,
      forceSupported: true,
    })
    expect(after25h.ran).toBe(true)
    expect(after25h.filename).toBe('trinqle_auto_daily_2026-12-06.zip')

    const listed = await listNativeAutoBackups(fs, true)
    expect(listed.map((l) => l.filename)).toEqual([
      'trinqle_auto_daily_2026-12-06.zip',
      'trinqle_auto_daily_2026-12-05.zip',
      'trinqle_auto_weekly_2026-11-30.zip',
    ])

    const bytes = await readNativeAutoBackupBytes('trinqle_auto_daily_2026-12-05.zip', fs)
    const preview = await inspectFullBackupZip(bytes)
    expect(preview.chapters.length).toBe(1)
    expect(preview.chapters[0].title).toBe('Android Chapter')
  })

  it('records backup write failures in status and marks auto-backup settings as device-local', async () => {
    const failingFs: NativeFilesystemAdapter = {
      async mkdir() {},
      async writeBase64File() {
        throw new Error('Disk full')
      },
      async readBase64File() {
        return ''
      },
      async readdir() {
        return []
      },
      async deleteFile() {},
    }

    const res = await runNativeAutoBackup('manual', {
      db,
      fs: failingFs,
      nowMs: Date.now(),
      forceSupported: true,
    })
    expect(res.ran).toBe(false)
    expect(res.error).toBe('Disk full')

    const status = await getNativeAutoBackupStatus(db, true)
    expect(status.lastError).toBe('Disk full')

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

  it('round-trips base64 encoding cleanly for binary ZIP payloads', () => {
    const sample = new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0, 127, 128, 255])
    const b64 = uint8ArrayToBase64(sample)
    const decoded = base64ToUint8Array(b64)
    expect(Array.from(decoded)).toEqual(Array.from(sample))
  })
})
