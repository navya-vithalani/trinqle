import Dexie, { type Table } from 'dexie'
import { db as defaultDb, type TrinqleDB } from '../data/db'
import { generateUUIDv7 } from './ids'
import {
  BACKUP_V5_FORMAT,
  SUPPORTED_BACKUP_VERSIONS,
  buildBackupV5ZipBytes,
  restoreBackupV5Zip,
} from './backupV5'

function isSupportedSnapshotVersion(version?: number): boolean {
  return typeof version === 'number' && (SUPPORTED_BACKUP_VERSIONS as readonly number[]).includes(version)
}

export const MAX_SAFETY_SNAPSHOTS = 5
export const MAX_WEEKLY_SNAPSHOTS = 3
export const WEEKLY_SNAPSHOT_INTERVAL_MS = 7 * 24 * 60 * 60 * 1000

export type SnapshotReason =
  | 'before_delete_all'
  | 'before_import_replace'
  | 'before_chapter_close'
  | 'before_health_fix'
  // TEMP(v3.0.0 -> v3.0.1): Used by one-time studioUpgrade.ts; keep if future schema upgrades reuse it.
  | 'before_schema_upgrade'
  | 'weekly_auto'
  | 'manual'

export interface SafetySnapshotRecord {
  id: string
  format?: string
  formatVersion?: number
  reason: SnapshotReason
  label: string
  createdAt: number
  chaptersCount: number
  daysCount: number
  entriesCount?: number
  capturesCount?: number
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

async function pruneSnapshots(
  snapshotDb: SnapshotsDB,
  maxSafety = MAX_SAFETY_SNAPSHOTS,
  maxWeekly = MAX_WEEKLY_SNAPSHOTS
): Promise<void> {
  const ordered = await snapshotDb.snapshots.orderBy('createdAt').reverse().toArray()
  const v3Only = ordered.filter((s) => isSupportedSnapshotVersion(s.formatVersion))
  const weekly = v3Only.filter((s) => s.reason === 'weekly_auto')
  const safety = v3Only.filter((s) => s.reason !== 'weekly_auto')

  const staleIds: string[] = []
  if (weekly.length > maxWeekly) {
    staleIds.push(...weekly.slice(maxWeekly).map((s) => s.id))
  }
  if (safety.length > maxSafety) {
    staleIds.push(...safety.slice(maxSafety).map((s) => s.id))
  }
  if (staleIds.length > 0) {
    await snapshotDb.snapshots.bulkDelete(staleIds)
  }
}

/**
 * Deletes only v2-format snapshots from `trinqle_snapshots_db`, keeping all v3 snapshots intact.
 */
export async function pruneLegacyV2Snapshots(
  snapshotDb: SnapshotsDB = defaultSnapshotsDb
): Promise<number> {
  const all = await snapshotDb.snapshots.toArray()
  const legacyIds = all
    .filter((s) => !isSupportedSnapshotVersion(s.formatVersion))
    .map((s) => s.id)
  if (legacyIds.length > 0) {
    await snapshotDb.snapshots.bulkDelete(legacyIds)
  }
  return legacyIds.length
}

/**
 * Writes an automatic data-only safety snapshot before destructive actions or weekly rotation.
 * Snapshots never hold media files.
 */
export async function createSafetySnapshot(
  reason: SnapshotReason,
  label: string,
  options: { db?: TrinqleDB; snapshotsDb?: SnapshotsDB } = {}
): Promise<SafetySnapshotSummary> {
  const db = options.db ?? defaultDb
  const snapshotDb = options.snapshotsDb ?? defaultSnapshotsDb

  const built = await buildBackupV5ZipBytes({
    includeMedia: false,
    db,
    stampLastBackupAt: false,
  })

  const record: SafetySnapshotRecord = {
    id: generateUUIDv7(),
    format: BACKUP_V5_FORMAT,
    formatVersion: built.manifest.formatVersion,
    reason,
    label,
    createdAt: built.manifest.createdAt,
    chaptersCount: built.manifest.counts.chapters,
    daysCount: built.manifest.counts.days,
    entriesCount: built.manifest.counts.entries,
    capturesCount: built.manifest.counts.captures,
    answersCount: built.manifest.counts.answers,
    sizeBytes: built.bytes.byteLength,
    payload: built.bytes,
  }

  const isWeekly = reason === 'weekly_auto'
  await pruneSnapshots(
    snapshotDb,
    isWeekly ? MAX_SAFETY_SNAPSHOTS : Math.max(0, MAX_SAFETY_SNAPSHOTS - 1),
    isWeekly ? Math.max(0, MAX_WEEKLY_SNAPSHOTS - 1) : MAX_WEEKLY_SNAPSHOTS
  )
  await snapshotDb.snapshots.put(record)
  await pruneSnapshots(snapshotDb)

  const { payload: _omit, ...summary } = record
  return summary
}

export async function listSafetySnapshots(
  snapshotDb: SnapshotsDB = defaultSnapshotsDb,
  options: { includeLegacy?: boolean } = {}
): Promise<SafetySnapshotSummary[]> {
  const all = await snapshotDb.snapshots.orderBy('createdAt').reverse().toArray()
  const filtered = options.includeLegacy
    ? all
    : all.filter((s) => isSupportedSnapshotVersion(s.formatVersion))
  return filtered.map(({ payload: _omit, ...rest }) => rest)
}

export async function maybeCreateWeeklySnapshot(
  options: { db?: TrinqleDB; snapshotsDb?: SnapshotsDB } = {}
): Promise<SafetySnapshotSummary | null> {
  const db = options.db ?? defaultDb
  const snapshotDb = options.snapshotsDb ?? defaultSnapshotsDb

  const [entriesCount, capturesCount, daysCount] = await Promise.all([
    db.entries.count(),
    db.captures.count(),
    db.days.count(),
  ])
  if (entriesCount + capturesCount + daysCount === 0) return null

  const existing = (await listSafetySnapshots(snapshotDb)).filter(
    (s) => s.reason === 'weekly_auto'
  )
  const latest = existing[0]
  if (latest && Date.now() - latest.createdAt < WEEKLY_SNAPSHOT_INTERVAL_MS) {
    return null
  }

  return createSafetySnapshot('weekly_auto', 'Weekly auto snapshot', options)
}

export async function restoreSafetySnapshot(
  snapshotId: string,
  options: { db?: TrinqleDB; snapshotsDb?: SnapshotsDB } = {}
): Promise<void> {
  const snapshotDb = options.snapshotsDb ?? defaultSnapshotsDb
  const rec = await snapshotDb.snapshots.get(snapshotId)
  if (!rec) throw new Error('Snapshot not found.')
  if (!isSupportedSnapshotVersion(rec.formatVersion)) {
    throw new Error('Cannot restore legacy v2 snapshot inside v3.')
  }
  await restoreBackupV5Zip(rec.payload, {
    db: options.db ?? defaultDb,
    snapshotsDb: snapshotDb,
    skipSnapshot: false,
  })
}

export async function exportSafetySnapshotZip(
  snapshotId: string,
  options: { snapshotsDb?: SnapshotsDB } = {}
): Promise<{ filename: string; blob: Blob }> {
  const snapshotDb = options.snapshotsDb ?? defaultSnapshotsDb
  const rec = await snapshotDb.snapshots.get(snapshotId)
  if (!rec) throw new Error('Snapshot not found.')
  if (!isSupportedSnapshotVersion(rec.formatVersion)) {
    throw new Error('Cannot export legacy v2 snapshot inside v3.')
  }
  const d = new Date(rec.createdAt)
  const datePart = [
    String(d.getFullYear()).padStart(4, '0'),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
  const slug =
    rec.reason
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'snapshot'
  const copy = new Uint8Array(rec.payload.byteLength)
  copy.set(rec.payload)
  return {
    filename: `trinqle-snapshot-${datePart}-${slug}.zip`,
    blob: new Blob([copy.buffer], { type: 'application/zip' }),
  }
}
