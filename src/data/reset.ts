import type { TrinqleDB } from './db'
import { db as defaultDb } from './db'
import { CURRENT_SCHEMA_VERSION, WORDS_LIBRARY_ID, WORDS_LIBRARY_NAME } from './types'
import { createSafetySnapshot } from '../core/snapshots'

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

  await db.deleteAllData()

  const now = Date.now()
  await db.libraries.put({
    id: WORDS_LIBRARY_ID,
    name: WORDS_LIBRARY_NAME,
    createdAt: now,
    updatedAt: now,
  })

  // Re-seed essential default settings
  await db.settings.bulkPut([
    { key: 'schemaVersion', value: CURRENT_SCHEMA_VERSION },
    { key: 'timeFormat', value: '12h' },
    { key: 'weekStart', value: 1 }, // 1 = Monday
    { key: 'windowStartHour', value: 21 },
    { key: 'windowEndHour', value: 3 },
    { key: 'themeId', value: 'cutesy' },
    { key: 'characterName', value: 'Piqsie' },
    { key: 'characterId', value: 'white-cat' },
  ])
}
