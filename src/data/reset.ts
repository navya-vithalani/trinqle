import type { TrinqleDB } from './db'
import { db as defaultDb } from './db'
import { WORDS_LIBRARY_ID, WORDS_LIBRARY_NAME } from './types'
import { DEFAULT_APP_SETTINGS, SETTING_DB_KEYS } from '../core/settings'
import { getDefaultMediaFileAdapter, type MediaFileAdapter } from '../core/media'
import { createSafetySnapshot, defaultSnapshotsDb, type SnapshotsDB } from '../core/snapshots'
import { deleteOldV2Data } from '../core/legacyCleanup'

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
    // Ignore storage access failures
  }
}

export async function deleteAllData(
  confirmation: string,
  db: TrinqleDB = defaultDb,
  options: { fileAdapter?: MediaFileAdapter; snapshotsDb?: SnapshotsDB; skipSnapshot?: boolean } = {}
): Promise<void> {
  if (confirmation !== 'DELETE') {
    throw new Error('Confirmation string must be "DELETE"')
  }

  if (!options.skipSnapshot) {
    await createSafetySnapshot('before_delete_all', 'Before Delete All Data', {
      db,
      snapshotsDb: options.snapshotsDb ?? defaultSnapshotsDb,
    })
  }

  const fileAdapter = options.fileAdapter ?? getDefaultMediaFileAdapter()
  await fileAdapter.clearAll?.()
  await db.deleteAllData()
  await deleteOldV2Data({ snapshotsDb: options.snapshotsDb ?? defaultSnapshotsDb }).catch(() => {})
  clearTrinqleLocalStorage()

  const now = Date.now()
  await db.libraries.put({
    id: WORDS_LIBRARY_ID,
    name: WORDS_LIBRARY_NAME,
    color: 'slate',
    underline: 'solid',
    autoTag: false,
    createdAt: now,
    updatedAt: now,
  })

  await db.settings.bulkPut([
    { key: SETTING_DB_KEYS.schemaVersion, value: DEFAULT_APP_SETTINGS.schemaVersion },
    { key: SETTING_DB_KEYS.timeFormat, value: DEFAULT_APP_SETTINGS.timeFormat },
    { key: SETTING_DB_KEYS.weekStart, value: DEFAULT_APP_SETTINGS.weekStart },
    { key: SETTING_DB_KEYS.dayStartsAt, value: DEFAULT_APP_SETTINGS.dayStartsAt },
    { key: SETTING_DB_KEYS.dayReviewStart, value: DEFAULT_APP_SETTINGS.dayReviewStart },
    { key: SETTING_DB_KEYS.dayReviewEnd, value: DEFAULT_APP_SETTINGS.dayReviewEnd },
    { key: SETTING_DB_KEYS.dayReviewAlwaysOpen, value: DEFAULT_APP_SETTINGS.dayReviewAlwaysOpen },
    { key: SETTING_DB_KEYS.themeId, value: DEFAULT_APP_SETTINGS.themeId },
    { key: SETTING_DB_KEYS.characterName, value: DEFAULT_APP_SETTINGS.characterName },
    { key: SETTING_DB_KEYS.characterId, value: DEFAULT_APP_SETTINGS.characterId },
  ])
}
