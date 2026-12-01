import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { TrinqleDB } from '../data/db'
import {
  DEFAULT_APP_SETTINGS,
  loadAppSettings,
  saveAppSetting,
  isDeviceLocalSettingKey,
  DEVICE_LOCAL_SETTING_KEYS,
  formatDateForUser,
} from '../core/settings'
import { exportFullBackupZip, importFullBackupZip } from '../core/fullBackup'
import { exportCSVData } from '../core/export'

const mockStore: Record<string, string> = {}
if (typeof globalThis.localStorage === 'undefined') {
  globalThis.localStorage = {
    getItem: (key: string) => mockStore[key] ?? null,
    setItem: (key: string, value: string) => {
      mockStore[key] = String(value)
    },
    removeItem: (key: string) => {
      delete mockStore[key]
    },
    clear: () => {
      Object.keys(mockStore).forEach((k) => delete mockStore[k])
    },
    key: (i: number) => Object.keys(mockStore)[i] ?? null,
    get length() {
      return Object.keys(mockStore).length
    },
  } as unknown as Storage
}

describe('Foundation F1: Typed Settings, Legacy Migration & Device-Local Exclusions', () => {
  let db: TrinqleDB

  beforeEach(async () => {
    localStorage.clear()
    db = new TrinqleDB(`test_settings_${Date.now()}_${Math.random()}`)
    await db.open()
  })

  it('returns documented defaults and migrates localStorage theme/character into DB settings', async () => {
    // 1. Fresh DB uses defaults
    const fresh = await loadAppSettings(db)
    expect(fresh.themeId).toBe('cutesy-light')
    expect(fresh.characterId).toBe('white-cat')
    expect(fresh.dayIdentifiers).toEqual({ sticker: true, word: false, colour: false })
    expect(fresh.modules).toEqual({
      cycle: false,
      qotd: true,
      trackingExtras: { streaks: false, targets: false, addedLater: false },
    })
    expect(fresh.heatmapMarker).toBe('face')
    expect(fresh.backupSchedule).toBe('weekly')
    expect(fresh.onboardingDone).toBe(false)

    // 2. Legacy localStorage preferences migrate into a separate fresh DB
    const legacyDb = new TrinqleDB(`test_settings_legacy_${Date.now()}_${Math.random()}`)
    await legacyDb.open()
    localStorage.setItem('trinqle_theme_id', 'clay')
    localStorage.setItem('trinqle_dark_mode', 'true')
    localStorage.setItem('trinqle_character_id', 'fox')
    localStorage.setItem('trinqle_first_night_prompt_shown', 'true')

    const migrated = await loadAppSettings(legacyDb)
    expect(migrated.themeId).toBe('clay-dark')
    expect(migrated.characterId).toBe('fox')
    expect(migrated.firstNightPromptShown).toBe(true)

    // Legacy localStorage keys are cleared once migrated
    expect(localStorage.getItem('trinqle_theme_id')).toBeNull()
    expect(localStorage.getItem('trinqle_dark_mode')).toBeNull()
    expect(localStorage.getItem('trinqle_character_id')).toBeNull()
    expect(localStorage.getItem('trinqle_first_night_prompt_shown')).toBeNull()

    // Persisted in DB
    expect((await legacyDb.settings.get('themeId'))?.value).toBe('clay-dark')
    expect((await legacyDb.settings.get('characterId'))?.value).toBe('fox')
  })

  it('persists typed settings updates via saveAppSetting', async () => {
    await saveAppSetting('themeId', 'cyberpunk', db)
    await saveAppSetting('dayIdentifiers', { sticker: true, word: true, colour: true }, db)
    await saveAppSetting('modules', { ...DEFAULT_APP_SETTINGS.modules, cycle: true }, db)

    const loaded = await loadAppSettings(db)
    expect(loaded.themeId).toBe('cyberpunk')
    expect(loaded.dayIdentifiers).toEqual({ sticker: true, word: true, colour: true })
    expect(loaded.modules.cycle).toBe(true)
  })

  it('applies the selected date format to shared UI and CSV date output', async () => {
    await loadAppSettings(db)
    expect(formatDateForUser('2026-11-09')).toBe('9 Nov 2026')

    await saveAppSetting('dateFormat', 'mdy', db)
    expect(formatDateForUser('2026-11-09')).toBe('Nov 9, 2026')

    await db.days.put({
      date: '2026-11-09',
      chapterId: 'chapter-date-format',
      backfilled: false,
      filledAt: 0,
      updatedAt: 0,
      tz: 'UTC',
    })
    const csv = await exportCSVData(db)
    expect(csv.wideCSV).toContain('"Nov 9, 2026"')
  })

  it('excludes device-local PIN and push keys from full backups while including themeId & settings', async () => {
    await saveAppSetting('themeId', 'royal', db)
    await saveAppSetting('characterId', 'dragon', db)
    await saveAppSetting('pinHash', 'secret-hash', db)
    await saveAppSetting('pinSalt', 'secret-salt', db)
    await saveAppSetting('pinRecoveryHash', 'rec-hash', db)
    await db.settings.put({ key: 'push_manage_token', value: 'token-123' })

    for (const key of DEVICE_LOCAL_SETTING_KEYS) {
      expect(isDeviceLocalSettingKey(key)).toBe(true)
    }
    expect(isDeviceLocalSettingKey('themeId')).toBe(false)

    const { zipBytes } = await exportFullBackupZip(db)
    const restoreDb = new TrinqleDB(`test_restore_${Date.now()}_${Math.random()}`)
    await restoreDb.open()

    await importFullBackupZip(zipBytes, restoreDb, { mode: 'replace' })

    expect((await restoreDb.settings.get('themeId'))?.value).toBe('royal')
    expect((await restoreDb.settings.get('characterId'))?.value).toBe('dragon')
    expect(await restoreDb.settings.get('pinHash')).toBeUndefined()
    expect(await restoreDb.settings.get('pinSalt')).toBeUndefined()
    expect(await restoreDb.settings.get('pinRecoveryHash')).toBeUndefined()
    expect(await restoreDb.settings.get('push_manage_token')).toBeUndefined()
  })
})
