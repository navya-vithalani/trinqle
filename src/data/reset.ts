import type { TrinqleDB } from './db'
import { db as defaultDb } from './db'
import { WORDS_LIBRARY_ID, WORDS_LIBRARY_NAME } from './types'
import { DEFAULT_APP_SETTINGS, SETTING_DB_KEYS } from '../core/settings'
import { createSafetySnapshot } from '../core/snapshots'
import { unsubscribeDeviceFromPush } from '../core/notifications/client'
import { cancelAllManagedNativeNotifications } from '../core/native/notifications'

function clearTrinqleLocalStorage(): void {
  try {
    const storage =
      typeof window !== 'undefined' && window.localStorage
        ? window.localStorage
        : typeof globalThis.localStorage !== 'undefined'
          ? globalThis.localStorage
          : null
    if (!storage) return
    const keysToRemove: string[] = []
    for (let i = 0; i < storage.length; i++) {
      const k = storage.key(i)
      if (k && k.startsWith('trinqle_') && k !== 'trinqle_dev_mode') {
        keysToRemove.push(k)
      }
    }
    for (const k of keysToRemove) {
      storage.removeItem(k)
    }
  } catch {
    // Ignore storage access errors in restricted contexts
  }
}

export async function deleteAllData(
  confirmation: string,
  db: TrinqleDB = defaultDb
): Promise<void> {
  if (confirmation !== 'DELETE') {
    throw new Error('Confirmation string must be "DELETE"')
  }

  // Automatic safety snapshot before wiping main database (stored in separate IndexedDB)
  const hasAnyData = (await db.chapters.count()) > 0 || (await db.days.count()) > 0
  if (hasAnyData) {
    await createSafetySnapshot('before_delete_all', 'Before Delete All Data', db)
  }

  if (db === defaultDb && typeof window !== 'undefined') {
    await unsubscribeDeviceFromPush().catch(() => {})
    await cancelAllManagedNativeNotifications().catch(() => {})
  }

  await db.deleteAllData()
  clearTrinqleLocalStorage()

  const now = Date.now()
  await db.libraries.put({
    id: WORDS_LIBRARY_ID,
    name: WORDS_LIBRARY_NAME,
    createdAt: now,
    updatedAt: now,
  })

  // Re-seed essential default settings
  await db.settings.bulkPut([
    { key: SETTING_DB_KEYS.schemaVersion, value: DEFAULT_APP_SETTINGS.schemaVersion },
    { key: SETTING_DB_KEYS.timeFormat, value: DEFAULT_APP_SETTINGS.timeFormat },
    { key: SETTING_DB_KEYS.weekStart, value: 1 }, // 1 = Monday
    { key: SETTING_DB_KEYS.windowStartHour, value: DEFAULT_APP_SETTINGS.windowStartHour },
    { key: SETTING_DB_KEYS.windowEndHour, value: DEFAULT_APP_SETTINGS.windowEndHour },
    { key: SETTING_DB_KEYS.formWindowStart, value: DEFAULT_APP_SETTINGS.formWindowStart },
    { key: SETTING_DB_KEYS.formWindowEnd, value: DEFAULT_APP_SETTINGS.formWindowEnd },
    { key: SETTING_DB_KEYS.themeId, value: DEFAULT_APP_SETTINGS.themeId },
    { key: SETTING_DB_KEYS.characterName, value: DEFAULT_APP_SETTINGS.characterName },
    { key: SETTING_DB_KEYS.characterId, value: DEFAULT_APP_SETTINGS.characterId },
  ])
}
