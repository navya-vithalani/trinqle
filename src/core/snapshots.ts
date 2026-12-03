import Dexie, { type Table } from 'dexie'
import { db as defaultDb, type TrinqleDB } from '../data/db'
import { generateUUIDv7 } from './ids'
import { createZipArchive, readZipArchiveAsync, type ZipFileInput } from './zip'
import {
  buildFullBackupZipBytes,
  importFullBackupZip,
  type FullBackupCounts,
} from './fullBackup'

export const MAX_SAFETY_SNAPSHOTS = 5
export const MAX_WEEKLY_SNAPSHOTS = 3
export const WEEKLY_SNAPSHOT_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000

export type SnapshotReason =
  | 'before_delete_all'
  | 'before_import_replace'
  | 'before_chapter_close'
  | 'before_health_fix'
  | 'before_schema_upgrade'
  | 'weekly_auto'
  | 'manual'

export interface SafetySnapshotRecord {
  id: string
  reason: SnapshotReason
  label: string
  createdAt: number
  chaptersCount: number
  daysCount: number
  answersCount: number
  sizeBytes: number
  payload: Uint8Array
}

export type SafetySnapshotSummary = Omit<SafetySnapshotRecord, 'payload'>

export class SnapshotsDB extends Dexie {
  snapshots!: Table<SafetySnapshotRecord, string>

  constructor(name = 'trinqle_snapshots_db') {
    super(name)
    this.version(1).stores({
      snapshots: 'id, createdAt, reason',
    })
  }
}

export const defaultSnapshotsDb = new SnapshotsDB()

async function pruneSnapshots(snapshotDb: SnapshotsDB): Promise<void> {
  const ordered = await snapshotDb.snapshots.orderBy('createdAt').reverse().toArray()
  const weekly = ordered.filter((s) => s.reason === 'weekly_auto')
  const safety = ordered.filter((s) => s.reason !== 'weekly_auto')

  const staleIds: string[] = []
  if (weekly.length > MAX_WEEKLY_SNAPSHOTS) {
    staleIds.push(...weekly.slice(MAX_WEEKLY_SNAPSHOTS).map((s) => s.id))
  }
  if (safety.length > MAX_SAFETY_SNAPSHOTS) {
    staleIds.push(...safety.slice(MAX_SAFETY_SNAPSHOTS).map((s) => s.id))
  }
  if (staleIds.length > 0) {
    await snapshotDb.snapshots.bulkDelete(staleIds)
  }
}

/**
 * Automatically rotates internal weekly snapshots (keeps up to MAX_WEEKLY_SNAPSHOTS = 3)
 * whenever data exists and at least 7 days have passed since the latest weekly snapshot.
 */
export async function maybeCreateWeeklySnapshot(
  sourceDb: TrinqleDB = defaultDb,
  nowMs: number = Date.now(),
  snapshotDb: SnapshotsDB = defaultSnapshotsDb
): Promise<SafetySnapshotSummary | null> {
  const [daysCount, chaptersCount, existingWeekly] = await Promise.all([
    sourceDb.days.filter((d) => !d.deletedAt).count(),
    sourceDb.chapters.filter((c) => !c.deletedAt).count(),
    snapshotDb.snapshots.where('reason').equals('weekly_auto').toArray(),
  ])
  if (daysCount === 0 && chaptersCount === 0) return null

  const latestWeeklyAt = existingWeekly.reduce((max, s) => Math.max(max, s.createdAt), 0)
  if (latestWeeklyAt > 0 && nowMs - latestWeeklyAt < WEEKLY_SNAPSHOT_INTERVAL_MS) {
    return null
  }

  const { zipBytes, preview } = await buildFullBackupZipBytes(sourceDb)
  const record: SafetySnapshotRecord = {
    id: generateUUIDv7(nowMs),
    reason: 'weekly_auto',
    label: 'Weekly automatic rolling snapshot',
    createdAt: nowMs,
    chaptersCount: preview.manifest.counts.chapters,
    daysCount: preview.manifest.counts.days,
    answersCount: preview.manifest.counts.answers,
    sizeBytes: zipBytes.byteLength,
    payload: zipBytes,
  }
  await snapshotDb.snapshots.put(record)
  await pruneSnapshots(snapshotDb)
  const { payload: _omit, ...summary } = record
  return summary
}

/**
 * Saves an automatic verified full-database safety snapshot in a separate IndexedDB,
 * keeping at most MAX_SAFETY_SNAPSHOTS (5) safety snapshots and 3 weekly snapshots.
 */
export async function createSafetySnapshot(
  reason: SnapshotReason,
  label: string,
  sourceDb: TrinqleDB = defaultDb,
  snapshotDb: SnapshotsDB = defaultSnapshotsDb,
  nowMs: number = Date.now()
): Promise<SafetySnapshotSummary> {
  const { zipBytes, preview } = await buildFullBackupZipBytes(sourceDb)
  const createdAt = nowMs
  const record: SafetySnapshotRecord = {
    id: generateUUIDv7(createdAt),
    reason,
    label,
    createdAt,
    chaptersCount: preview.manifest.counts.chapters,
    daysCount: preview.manifest.counts.days,
    answersCount: preview.manifest.counts.answers,
    sizeBytes: zipBytes.byteLength,
    payload: zipBytes,
  }

  await snapshotDb.snapshots.put(record)
  await pruneSnapshots(snapshotDb)

  const { payload: _omit, ...summary } = record
  return summary
}

/**
 * Checks whether an existing IndexedDB database exists at an older schema version (< targetVersion).
 * If so, captures a raw pre-upgrade snapshot into `snapshotDb` and deduplicates any v1 duplicate
 * answers before Dexie creates the v2 unique index `&[date+partId+instance]`.
 */
export async function snapshotBeforeSchemaUpgrade(
  dbName: string,
  targetVersion: number,
  snapshotDb: SnapshotsDB = defaultSnapshotsDb,
  idbFactory: IDBFactory | undefined = typeof indexedDB !== 'undefined' ? indexedDB : undefined
): Promise<boolean> {
  if (!idbFactory) return false

  let existingVersion = 0
  if (typeof idbFactory.databases === 'function') {
    try {
      const list = await idbFactory.databases()
      const match = list.find((entry) => entry.name === dbName)
      existingVersion = match?.version ?? 0
    } catch {
      existingVersion = 0
    }
  }

  // Dexie multiplies JS version numbers by 10 in IndexedDB (e.g. version(1) -> IDB version 10)
  const targetIdbVersion = targetVersion * 10
  if (existingVersion <= 0 || existingVersion >= targetIdbVersion) {
    return false
  }

  const rawDb = await new Promise<IDBDatabase>((resolve, reject) => {
    const req = idbFactory.open(dbName)
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('Failed to open database for pre-upgrade snapshot'))
  })

  try {
    const storeNames = Array.from(rawDb.objectStoreNames)
    if (storeNames.length === 0) {
      return false
    }

    const mode: IDBTransactionMode = storeNames.includes('answers') ? 'readwrite' : 'readonly'
    const dump: Record<string, unknown[]> = {}

    await new Promise<void>((resolve, reject) => {
      const tx = rawDb.transaction(storeNames, mode)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error || new Error('Failed reading database for pre-upgrade snapshot'))
      tx.onabort = () => reject(tx.error || new Error('Pre-upgrade snapshot transaction aborted'))

      for (const storeName of storeNames) {
        const store = tx.objectStore(storeName)
        const getAllReq = store.getAll()
        getAllReq.onsuccess = () => {
          const rows = Array.isArray(getAllReq.result) ? getAllReq.result : []
          dump[storeName] = rows

          // Deduplicate v1 answers before v2 creates &[date+partId+instance] unique index
          if (storeName === 'answers' && mode === 'readwrite' && rows.length > 1) {
            const seen = new Map<string, { id: string; updatedAt: number }>()
            for (const row of rows as Array<{
              id?: string
              date?: string
              partId?: string
              instance?: number
              updatedAt?: number
            }>) {
              if (!row.id || !row.date || !row.partId || row.instance === undefined) continue
              const key = `${row.date}|${row.partId}|${row.instance}`
              const prev = seen.get(key)
              const curUpdated = row.updatedAt ?? 0
              if (!prev) {
                seen.set(key, { id: row.id, updatedAt: curUpdated })
              } else if (curUpdated > prev.updatedAt) {
                store.delete(prev.id)
                seen.set(key, { id: row.id, updatedAt: curUpdated })
              } else {
                store.delete(row.id)
              }
            }
          }
        }
      }
    })

    const createdAt = Date.now()
    const chaptersCount = Array.isArray(dump.chapters) ? dump.chapters.length : 0
    const daysCount = Array.isArray(dump.days) ? dump.days.length : 0
    const answersCount = Array.isArray(dump.answers) ? dump.answers.length : 0
    const fromSchemaVersion = Math.round(rawDb.version / 10)

    const zipFiles: ZipFileInput[] = [
      {
        name: 'manifest.json',
        content: JSON.stringify(
          {
            formatVersion: 1,
            kind: 'pre_upgrade_backup',
            fromSchemaVersion,
            toSchemaVersion: targetVersion,
            createdAt,
            stores: storeNames,
          },
          null,
          2
        ),
      },
    ]

    for (const storeName of storeNames) {
      const safeRows = (dump[storeName] || []).map((row) => {
        if (!row || typeof row !== 'object') return row
        const clone: Record<string, unknown> = {}
        for (const [k, v] of Object.entries(row as Record<string, unknown>)) {
          if (typeof Blob !== 'undefined' && v instanceof Blob) {
            clone[k] = `[Blob:${v.type}:${v.size}]`
          } else if (Array.isArray(v) && v.some((x) => typeof Blob !== 'undefined' && x instanceof Blob)) {
            clone[k] = v.map((x) => (x instanceof Blob ? `[Blob:${x.type}:${x.size}]` : x))
          } else {
            clone[k] = v
          }
        }
        return clone
      })
      zipFiles.push({
        name: `tables/${storeName}.json`,
        content: JSON.stringify(safeRows, null, 2),
      })
    }

    const zipBytes = createZipArchive(zipFiles)
    const record: SafetySnapshotRecord = {
      id: generateUUIDv7(createdAt),
      reason: 'before_schema_upgrade',
      label: `Auto-snapshot before schema upgrade v${fromSchemaVersion} -> v${targetVersion}`,
      createdAt,
      chaptersCount,
      daysCount,
      answersCount,
      sizeBytes: zipBytes.byteLength,
      payload: zipBytes,
    }

    await snapshotDb.snapshots.put(record)
    await pruneSnapshots(snapshotDb)
    return true
  } finally {
    rawDb.close()
  }
}

/**
 * Lists saved safety snapshots ordered newest-first.
 */
export async function listSafetySnapshots(
  snapshotDb: SnapshotsDB = defaultSnapshotsDb
): Promise<SafetySnapshotSummary[]> {
  const all = await snapshotDb.snapshots.orderBy('createdAt').reverse().toArray()
  return all.map(({ payload: _omit, ...summary }) => summary)
}

/**
 * Restores a safety snapshot into the main database atomically.
 */
export async function restoreSafetySnapshot(
  snapshotId: string,
  targetDb: TrinqleDB = defaultDb,
  snapshotDb: SnapshotsDB = defaultSnapshotsDb
): Promise<FullBackupCounts> {
  const record = await snapshotDb.snapshots.get(snapshotId)
  if (!record) {
    throw new Error('Safety snapshot not found')
  }

  try {
    const entries = await readZipArchiveAsync(record.payload)
    const manifestEntry = entries.find((e) => e.name === 'manifest.json')
    if (manifestEntry) {
      const manifest = JSON.parse(manifestEntry.text()) as { kind?: string; fromSchemaVersion?: number }
      if (manifest.kind === 'pre_upgrade_backup') {
        throw new Error(
          `Pre-upgrade safety snapshot (v${manifest.fromSchemaVersion ?? 1}) cannot be restored into v2.`
        )
      }
    }
  } catch (err) {
    if (err instanceof Error && err.message.includes('Pre-upgrade safety snapshot')) {
      throw err
    }
  }

  return importFullBackupZip(record.payload, targetDb, { mode: 'replace' })
}

export async function deleteSafetySnapshot(
  snapshotId: string,
  snapshotDb: SnapshotsDB = defaultSnapshotsDb
): Promise<void> {
  await snapshotDb.snapshots.delete(snapshotId)
}
