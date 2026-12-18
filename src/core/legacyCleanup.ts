import { LEGACY_V2_DB_NAME, legacyDbExists } from '../data/db'
import { pruneLegacyV2Snapshots, defaultSnapshotsDb, type SnapshotsDB } from './snapshots'

/**
 * Checks whether the legacy v2 IndexedDB database (`trinqle_db`) exists on this device.
 */
export async function hasLegacyV2Database(
  idbFactory: IDBFactory | undefined = typeof indexedDB !== 'undefined' ? indexedDB : undefined
): Promise<boolean> {
  return legacyDbExists(idbFactory)
}

/**
 * Deletes the legacy v2 IndexedDB database (`trinqle_db`) if present.
 */
export async function deleteLegacyV2Database(
  idbFactory: IDBFactory | undefined = typeof indexedDB !== 'undefined' ? indexedDB : undefined
): Promise<boolean> {
  if (!idbFactory || typeof idbFactory.deleteDatabase !== 'function') {
    return false
  }
  const exists = await legacyDbExists(idbFactory)
  if (!exists) return false

  await new Promise<void>((resolve) => {
    const req = idbFactory.deleteDatabase(LEGACY_V2_DB_NAME)
    req.onsuccess = () => resolve()
    req.onerror = () => resolve()
    req.onblocked = () => resolve()
  })
  return true
}

/**
 * Deletes the legacy v2 database (`trinqle_db`) and prunes only v2-format snapshots
 * from `trinqle_snapshots_db`, leaving v3 snapshots intact.
 */
export async function deleteOldV2Data(options: {
  idbFactory?: IDBFactory
  snapshotsDb?: SnapshotsDB
} = {}): Promise<{ deletedLegacyDb: boolean; prunedLegacySnapshots: number }> {
  const [deletedLegacyDb, prunedLegacySnapshots] = await Promise.all([
    deleteLegacyV2Database(options.idbFactory),
    pruneLegacyV2Snapshots(options.snapshotsDb ?? defaultSnapshotsDb).catch(() => 0),
  ])
  return { deletedLegacyDb, prunedLegacySnapshots }
}
