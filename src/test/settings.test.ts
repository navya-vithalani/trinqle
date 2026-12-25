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

describe('Typed v3 Settings & Device-Local Exclusions', () => {
  let db: TrinqleDB

  beforeEach(async () => {
    db = new TrinqleDB(`test_settings_${Date.now()}_${Math.random()}`)
    await db.open()
  })

  it('returns documented v3 defaults including dayStartsAt and Day Review window', async () => {
    const fresh = await loadAppSettings(db)
    expect(fresh.themeId).toBe('paper-journal')
    expect(fresh.characterId).toBe('white-cat')
    expect(fresh.dayStartsAt).toBe('03:00')
    expect(fresh.dayReviewStart).toBe('21:00')
    expect(fresh.dayReviewEnd).toBe('03:00')
    expect(fresh.dayReviewAlwaysOpen).toBe(false)
    expect(fresh.dayIdentifiers).toEqual({ sticker: true, word: false, colour: false })
    expect(fresh.modules).toEqual({
      cycle: false,
      qotd: true,
      trackingExtras: { streaks: false, targets: false },
    })
    expect(fresh.heatmapMarker).toBe('face')
    expect(fresh.onboardingDone).toBe(false)
  })

  it('persists typed settings updates via saveAppSetting', async () => {
    await saveAppSetting('themeId', 'cyberpunk', db)
    await saveAppSetting('dayStartsAt', '04:00', db)
    await saveAppSetting('dayReviewAlwaysOpen', true, db)
    await saveAppSetting('dayIdentifiers', { sticker: true, word: true, colour: true }, db)
    await saveAppSetting('modules', { ...DEFAULT_APP_SETTINGS.modules, cycle: true }, db)

    const loaded = await loadAppSettings(db)
    expect(loaded.themeId).toBe('cyberpunk')
    expect(loaded.dayStartsAt).toBe('04:00')
    expect(loaded.dayReviewAlwaysOpen).toBe(true)
    expect(loaded.dayIdentifiers).toEqual({ sticker: true, word: true, colour: true })
    expect(loaded.modules.cycle).toBe(true)
  })

  it('applies the selected date format to shared user date formatting', async () => {
    await loadAppSettings(db)
    expect(formatDateForUser('2026-11-09')).toBe('9 Nov 2026')

    await saveAppSetting('dateFormat', 'mdy', db)
    expect(formatDateForUser('2026-11-09')).toBe('Nov 9, 2026')
  })

  it('marks PIN and push tokens as device-local keys', () => {
    for (const key of DEVICE_LOCAL_SETTING_KEYS) {
      expect(isDeviceLocalSettingKey(key)).toBe(true)
    }
    expect(isDeviceLocalSettingKey('themeId')).toBe(false)
  })
})
