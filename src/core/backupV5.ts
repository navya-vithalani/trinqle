import { db as defaultDb, type TrinqleDB } from '../data/db'
import {
  CURRENT_SCHEMA_VERSION,
  WORDS_LIBRARY_ID,
  type ChapterPhoto,
  type MediaRecord,
  type Setting,
  type Sticker,
} from '../data/types'
import { createCompressedZipArchiveAsync, iterateZipArchiveAsync, type ZipFileInput } from './zip'
import { blobToUint8Array, isBlobLike } from './binary'
import { getDefaultMediaFileAdapter, type MediaFileAdapter } from './media'
import { isDeviceLocalSettingKey, SETTING_DB_KEYS } from './settings'
import { formatDate } from './logicalDay'
import { createSafetySnapshot, defaultSnapshotsDb, type SnapshotsDB } from './snapshots'
// TEMP(v3.0.0 -> v3.0.1): Remove after all v3.0.0 backups/snapshots are retired.
import { convertLegacyStudioTablesV301 } from './studioUpgrade'
import {
  cancelPendingFactsRebuilds,
  FactsRepository,
} from '../data/repositories/FactsRepository'
import {
  cancelPendingSearchIndexRebuilds,
  SearchIndexRepository,
} from '../data/repositories/SearchIndexRepository'

export const BACKUP_V5_FORMAT = 'trinqle-backup'
export const BACKUP_V6_VERSION = 6
export const BACKUP_FORMAT_VERSION = 7
export const SUPPORTED_BACKUP_VERSIONS = [6, 7] as const
export type SupportedBackupVersion = (typeof SUPPORTED_BACKUP_VERSIONS)[number]
export const BACKUP_DATA_OVERDUE_DAYS = 30
export const BACKUP_FULL_OVERDUE_CHAPTERS = 3

export type BackupV5Kind = 'data' | 'full'

export interface BackupV5Counts {
  jars: number
  trinkets: number
  qubits: number
  libraries: number
  items: number
  entries: number
  entryLinks: number
  answers: number
  answerLinks: number
  captures: number
  captureLinks: number
  media: number
  spans: number
  days: number
  chapters: number
  chapterFrozen: number
  chapterPhotos: number
  bookPicks: number
  cycles: number
  stickers: number
  insights: number
  runs: number
  savedCharts: number
  settings: number
}

export interface BackupV5Manifest {
  format: typeof BACKUP_V5_FORMAT
  formatVersion: SupportedBackupVersion
  kind: BackupV5Kind
  appSchemaVersion: number
  createdAt: number
  counts: BackupV5Counts
}

export interface BackupStatusInfo {
  lastBackupAt: number | null
  lastFullBackupAt: number | null
  lastDataBackupAt: number | null
  daysSinceBackup: number | null
  daysSinceDataBackup: number | null
  closedChaptersSinceFullBackup: number
  totalRecords: number
  hasData: boolean
  isOverdue: boolean
  overdueReason: 'chapters' | 'days' | 'both' | null
}

const BACKUP_TABLES = [
  'jars',
  'trinkets',
  'qubits',
  'libraries',
  'items',
  'entries',
  'entryLinks',
  'answers',
  'answerLinks',
  'captures',
  'captureLinks',
  'media',
  'spans',
  'days',
  'chapters',
  'chapterFrozen',
  'chapterPhotos',
  'bookPicks',
  'cycles',
  'stickers',
  'insights',
  'runs',
  'savedCharts',
  'settings',
] as const

type BackupTableName = (typeof BACKUP_TABLES)[number]

function mimeForMediaPath(path: string, fallback = 'application/octet-stream'): string {
  const lower = path.toLowerCase()
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.webp')) return 'image/webp'
  if (lower.endsWith('.gif')) return 'image/gif'
  if (lower.endsWith('.svg')) return 'image/svg+xml'
  if (lower.endsWith('.mp4')) return 'video/mp4'
  if (lower.endsWith('.webm')) return 'video/webm'
  if (lower.endsWith('.ogg') || lower.endsWith('.opus')) return 'audio/ogg'
  if (lower.endsWith('.m4a')) return 'audio/mp4'
  return fallback
}

function extForMime(mime: string | undefined, fallback = '.bin'): string {
  const clean = (mime || '').toLowerCase().split(';')[0].trim()
  if (clean === 'image/jpeg' || clean === 'image/jpg') return '.jpg'
  if (clean === 'image/png') return '.png'
  if (clean === 'image/webp') return '.webp'
  if (clean === 'image/gif') return '.gif'
  if (clean === 'image/svg+xml') return '.svg'
  if (clean === 'video/mp4') return '.mp4'
  if (clean === 'video/webm') return '.webm'
  if (clean === 'audio/ogg') return '.ogg'
  if (clean === 'audio/mp4') return '.m4a'
  return fallback
}

/**
 * Exports all primary v3 tables (never `drafts`, `facts`, `searchIndex`, `baselines`, or device-local settings)
 * as a Backup ZIP (`data/*.json` + `manifest.json` + embedded `chapterPhotos/*`/`stickers/*` blobs + optional `media/*` when `includeMedia: true`).
 */
export async function buildBackupV5ZipBytes(options: {
  includeMedia: boolean
  db?: TrinqleDB
  fileAdapter?: MediaFileAdapter
  stampLastBackupAt?: boolean
}): Promise<{ bytes: Uint8Array; filename: string; manifest: BackupV5Manifest; missingMediaFiles: string[] }> {
  const db = options.db ?? defaultDb
  const fileAdapter = options.fileAdapter ?? getDefaultMediaFileAdapter()
  const encoder = new TextEncoder()
  const missingMediaFiles: string[] = []

  const [
    jars,
    trinkets,
    qubits,
    libraries,
    items,
    entries,
    entryLinks,
    answers,
    answerLinks,
    captures,
    captureLinks,
    media,
    spans,
    days,
    chapters,
    chapterFrozen,
    chapterPhotos,
    bookPicks,
    cycles,
    stickers,
    insights,
    runs,
    savedCharts,
    allSettings,
  ] = await Promise.all([
    db.jars.toArray(),
    db.trinkets.toArray(),
    db.qubits.toArray(),
    db.libraries.toArray(),
    db.items.toArray(),
    db.entries.toArray(),
    db.entryLinks.toArray(),
    db.answers.toArray(),
    db.answerLinks.toArray(),
    db.captures.toArray(),
    db.captureLinks.toArray(),
    db.media.toArray(),
    db.spans.toArray(),
    db.days.toArray(),
    db.chapters.toArray(),
    db.chapterFrozen.toArray(),
    db.chapterPhotos.toArray(),
    db.bookPicks.toArray(),
    db.cycles.toArray(),
    db.stickers.toArray(),
    db.insights.toArray(),
    db.runs.toArray(),
    db.savedCharts.toArray(),
    db.settings.toArray(),
  ])

  const settings = allSettings.filter((s) => !isDeviceLocalSettingKey(s.key))

  const serializedChapterPhotos: Array<Record<string, unknown>> = []
  const embeddedBlobs: Array<{ path: string; content: Uint8Array }> = []
  for (const cp of chapterPhotos) {
    if (isBlobLike(cp.blob)) {
      const mime = cp.blob.type || 'image/jpeg'
      const entryPath = `chapterPhotos/${cp.id}${extForMime(mime, '.jpg')}`
      embeddedBlobs.push({ path: entryPath, content: await blobToUint8Array(cp.blob) })
      const { blob: _omitBlob, ...rest } = cp
      serializedChapterPhotos.push({ ...rest, __blobPath: entryPath, __blobMime: mime })
    } else {
      serializedChapterPhotos.push(cp as unknown as Record<string, unknown>)
    }
  }

  const serializedStickers: Array<Record<string, unknown>> = []
  for (const st of stickers) {
    if (isBlobLike(st.blob)) {
      const mime = st.blob.type || st.mime || 'image/png'
      const entryPath = `stickers/${st.id}${extForMime(mime, '.png')}`
      embeddedBlobs.push({ path: entryPath, content: await blobToUint8Array(st.blob) })
      const { blob: _omitBlob, ...rest } = st
      serializedStickers.push({ ...rest, __blobPath: entryPath, __blobMime: mime })
    } else {
      serializedStickers.push(st as unknown as Record<string, unknown>)
    }
  }

  const tableData: Record<BackupTableName, unknown[]> = {
    jars,
    trinkets,
    qubits,
    libraries,
    items,
    entries,
    entryLinks,
    answers,
    answerLinks,
    captures,
    captureLinks,
    media,
    spans,
    days,
    chapters,
    chapterFrozen,
    chapterPhotos: serializedChapterPhotos,
    bookPicks,
    cycles,
    stickers: serializedStickers,
    insights,
    runs,
    savedCharts,
    settings,
  }

  const counts: BackupV5Counts = {
    jars: jars.length,
    trinkets: trinkets.length,
    qubits: qubits.length,
    libraries: libraries.length,
    items: items.length,
    entries: entries.length,
    entryLinks: entryLinks.length,
    answers: answers.length,
    answerLinks: answerLinks.length,
    captures: captures.length,
    captureLinks: captureLinks.length,
    media: media.length,
    spans: spans.length,
    days: days.length,
    chapters: chapters.length,
    chapterFrozen: chapterFrozen.length,
    chapterPhotos: chapterPhotos.length,
    bookPicks: bookPicks.length,
    cycles: cycles.length,
    stickers: stickers.length,
    insights: insights.length,
    runs: runs.length,
    savedCharts: savedCharts.length,
    settings: settings.length,
  }

  const now = Date.now()
  const manifest: BackupV5Manifest = {
    format: BACKUP_V5_FORMAT,
    formatVersion: BACKUP_FORMAT_VERSION,
    kind: options.includeMedia ? 'full' : 'data',
    appSchemaVersion: CURRENT_SCHEMA_VERSION,
    createdAt: now,
    counts,
  }

  const zipFiles: ZipFileInput[] = [
    {
      name: 'manifest.json',
      content: encoder.encode(JSON.stringify(manifest, null, 2)),
    },
  ]

  for (const table of BACKUP_TABLES) {
    zipFiles.push({
      name: `data/${table}.json`,
      content: encoder.encode(JSON.stringify(tableData[table])),
    })
  }

  for (const item of embeddedBlobs) {
    zipFiles.push({
      name: item.path,
      content: item.content,
    })
  }

  if (options.includeMedia) {
    const addedPaths = new Set<string>()
    for (const rec of media) {
      if (rec.path && !addedPaths.has(rec.path)) {
        addedPaths.add(rec.path)
        const blob = await fileAdapter.readFile(rec.path)
        if (blob) {
          zipFiles.push({ name: rec.path, content: await blobToUint8Array(blob) })
        } else {
          missingMediaFiles.push(rec.path)
        }
      }
      if (rec.thumbPath && !addedPaths.has(rec.thumbPath)) {
        addedPaths.add(rec.thumbPath)
        const thumb = await fileAdapter.readFile(rec.thumbPath)
        if (thumb) {
          zipFiles.push({ name: rec.thumbPath, content: await blobToUint8Array(thumb) })
        }
      }
    }
  }

  const bytes = await createCompressedZipArchiveAsync(zipFiles)
  const dateSlug = formatDate(new Date(now))
  const filename = options.includeMedia
    ? `trinqle-v3-full-${dateSlug}.zip`
    : `trinqle-v3-data-${dateSlug}.zip`

  if (options.stampLastBackupAt) {
    await db.settings.bulkPut([
      { key: SETTING_DB_KEYS.lastBackupAt, value: now },
      {
        key: options.includeMedia
          ? SETTING_DB_KEYS.lastFullBackupAt
          : SETTING_DB_KEYS.lastDataBackupAt,
        value: now,
      },
    ])
  }

  return { bytes, filename, manifest, missingMediaFiles }
}

export async function stampLastBackupTimestamp(
  includeMedia: boolean,
  at = Date.now(),
  db: TrinqleDB = defaultDb
): Promise<void> {
  await db.settings.bulkPut([
    { key: SETTING_DB_KEYS.lastBackupAt, value: at },
    {
      key: includeMedia ? SETTING_DB_KEYS.lastFullBackupAt : SETTING_DB_KEYS.lastDataBackupAt,
      value: at,
    },
  ])
}

export async function exportBackupV5Blob(options: {
  includeMedia: boolean
  db?: TrinqleDB
  fileAdapter?: MediaFileAdapter
  stampLastBackupAt?: boolean
}): Promise<{ blob: Blob; filename: string; manifest: BackupV5Manifest; missingMediaFiles: string[] }> {
  const res = await buildBackupV5ZipBytes({
    includeMedia: options.includeMedia,
    db: options.db,
    fileAdapter: options.fileAdapter,
    stampLastBackupAt: options.stampLastBackupAt === true,
  })
  const ab =
    res.bytes.byteOffset === 0 &&
    res.bytes.byteLength === res.bytes.buffer.byteLength &&
    res.bytes.buffer instanceof ArrayBuffer
      ? res.bytes.buffer
      : res.bytes.slice().buffer
  return {
    blob: new Blob([ab], { type: 'application/zip' }),
    filename: res.filename,
    manifest: res.manifest,
    missingMediaFiles: res.missingMediaFiles,
  }
}

export interface RestoreBackupV5Result {
  manifest: BackupV5Manifest
  restoredMediaCount: number
  missingMediaPaths: string[]
}

async function collectSnapshotReferencedMediaPaths(
  snapshotsDb: SnapshotsDB
): Promise<Set<string>> {
  const keep = new Set<string>()
  try {
    const snapshots = await snapshotsDb.snapshots.toArray()
    for (const snap of snapshots) {
      if (!snap.payload || snap.payload.byteLength === 0) continue
      try {
        await iterateZipArchiveAsync(snap.payload, async (entry) => {
          if (entry.name !== 'data/media.json') return
          const rows = JSON.parse(entry.text()) as Array<Partial<MediaRecord>>
          if (!Array.isArray(rows)) return
          for (const rec of rows) {
            if (typeof rec.path === 'string' && rec.path) keep.add(rec.path)
            if (typeof rec.thumbPath === 'string' && rec.thumbPath) keep.add(rec.thumbPath)
          }
        })
      } catch {
        // Ignore unreadable snapshot zip
      }
    }
  } catch {
    // Ignore snapshot DB read errors
  }
  return keep
}

/**
 * Validates and restores a Backup v5 ZIP (Data or Full).
 * Rejects v2 backups with clear guidance to Archive -> Import ZIP.
 * Creates a safety snapshot strictly before clearing existing data.
 */
export async function restoreBackupV5Zip(
  zipBytes: Uint8Array,
  options: {
    db?: TrinqleDB
    fileAdapter?: MediaFileAdapter
    snapshotsDb?: SnapshotsDB
    skipSnapshot?: boolean
  } = {}
): Promise<RestoreBackupV5Result> {
  const db = options.db ?? defaultDb
  const fileAdapter = options.fileAdapter ?? getDefaultMediaFileAdapter()

  let manifest: BackupV5Manifest | null = null
  let isLegacyV2 = false
  const parsedTables = new Map<BackupTableName, unknown[]>()
  const pendingMediaWrites = new Map<string, Blob>()
  const pendingEmbeddedBlobs = new Map<string, Blob>()

  await iterateZipArchiveAsync(zipBytes, async (entry) => {
    if (entry.name === 'manifest.json') {
      const raw = JSON.parse(entry.text()) as Record<string, unknown>
      const fmtVer = Number(raw.formatVersion ?? 0)
      if (raw.format === 'trinqle-chapter' || (fmtVer > 0 && fmtVer < BACKUP_V6_VERSION)) {
        isLegacyV2 = true
        return
      }
      if (
        raw.format !== BACKUP_V5_FORMAT ||
        !(SUPPORTED_BACKUP_VERSIONS as readonly number[]).includes(fmtVer)
      ) {
        throw new Error('Unsupported backup archive format.')
      }
      manifest = raw as unknown as BackupV5Manifest
      return
    }

    if (entry.name === 'chapterFrozen.json' || entry.name === 'chapter.json') {
      isLegacyV2 = true
      return
    }

    if (entry.name.startsWith('data/') && entry.name.endsWith('.json')) {
      const tableName = entry.name.slice('data/'.length, -'.json'.length) as BackupTableName
      if (BACKUP_TABLES.includes(tableName)) {
        const parsed = JSON.parse(entry.text()) as unknown
        if (!Array.isArray(parsed)) {
          throw new Error(`Invalid backup table format for ${entry.name}`)
        }
        parsedTables.set(tableName, parsed)
      }
      return
    }

    if (entry.name.startsWith('media/')) {
      const copy = new Uint8Array(entry.content.byteLength)
      copy.set(entry.content)
      pendingMediaWrites.set(
        entry.name,
        new Blob([copy.buffer], { type: mimeForMediaPath(entry.name) })
      )
      return
    }

    if (entry.name.startsWith('chapterPhotos/') || entry.name.startsWith('stickers/')) {
      const copy = new Uint8Array(entry.content.byteLength)
      copy.set(entry.content)
      pendingEmbeddedBlobs.set(
        entry.name,
        new Blob([copy.buffer], { type: mimeForMediaPath(entry.name) })
      )
    }
  })

  if (isLegacyV2) {
    throw new Error(
      'This looks like an older backup or chapter archive. To import an archived chapter .zip, use Archive -> Import ZIP.'
    )
  }

  if (!manifest) {
    throw new Error('Invalid backup archive: missing manifest.json.')
  }
  const verifiedManifest = manifest as BackupV5Manifest
  const counts = verifiedManifest.counts as Partial<Record<BackupTableName, number>> | undefined
  if (!parsedTables.has('settings') || !parsedTables.has('chapters') || !parsedTables.has('jars')) {
    throw new Error('Invalid backup archive: missing core data tables.')
  }
  if (counts) {
    for (const tableName of BACKUP_TABLES) {
      const expected = counts[tableName]
      if (typeof expected === 'number' && expected > 0) {
        const rows = parsedTables.get(tableName)
        if (!rows) {
          throw new Error(`Incomplete backup archive: missing data/${tableName}.json.`)
        }
        if (tableName !== 'settings' && rows.length !== expected) {
          throw new Error(
            `Backup count mismatch for ${tableName}: expected ${expected}, found ${rows.length}.`
          )
        }
      }
    }
  }

  if (verifiedManifest.kind === 'full' && typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate()
      let incomingBytes = 0
      for (const b of pendingMediaWrites.values()) incomingBytes += b.size
      for (const b of pendingEmbeddedBlobs.values()) incomingBytes += b.size
      let existingMediaBytes = 0
      const currentMedia = await db.media.toArray()
      for (const m of currentMedia) existingMediaBytes += Math.max(0, m.bytes || 0)
      const projectedUsage = Math.max(0, (est.usage ?? 0) - existingMediaBytes) + incomingBytes
      if (
        typeof est.quota === 'number' &&
        typeof est.usage === 'number' &&
        est.quota > 0 &&
        projectedUsage > est.quota * 0.98
      ) {
        throw new Error('Not enough device storage space to restore this full backup.')
      }
    } catch (err) {
      if (err instanceof Error && err.message.includes('Not enough device storage')) {
        throw err
      }
    }
  }

  if (!options.skipSnapshot) {
    await createSafetySnapshot(
      'before_import_replace',
      'Before Backup Restore',
      { db, snapshotsDb: options.snapshotsDb ?? defaultSnapshotsDb }
    )
  }

  // TEMP(v3.0.0 -> v3.0.1): Upgrade legacy v3.0.0 Studio structures (choice groups, trinket ratings, inherit) on restore.
  // Remove once v3.0.0 backups/snapshots are no longer supported.
  const upgraded = convertLegacyStudioTablesV301({
    qubits: parsedTables.get('qubits') ?? [],
    trinkets: parsedTables.get('trinkets') ?? [],
    entries: parsedTables.get('entries') ?? [],
    answers: parsedTables.get('answers') ?? [],
  })
  if (upgraded.changed) {
    parsedTables.set('qubits', upgraded.qubits)
    parsedTables.set('trinkets', upgraded.trinkets)
    parsedTables.set('entries', upgraded.entries)
    parsedTables.set('answers', upgraded.answers)
  }

  const localSettings = (await db.settings.toArray()).filter((s) =>
    isDeviceLocalSettingKey(s.key)
  )

  const mediaRecords = (parsedTables.get('media') ?? []) as MediaRecord[]
  const missingMediaPaths: string[] = []
  let restoredMediaCount = 0

  // Rehydrate embedded chapterPhotos / stickers blobs prior to transactional write
  const rawChapterPhotos = (parsedTables.get('chapterPhotos') ?? []) as Array<Record<string, unknown>>
  const hydratedChapterPhotos: ChapterPhoto[] = []
  for (const row of rawChapterPhotos) {
    const blobPath = typeof row.__blobPath === 'string' ? row.__blobPath : undefined
    const blobMime = typeof row.__blobMime === 'string' ? row.__blobMime : undefined
    const { __blobPath: _p, __blobMime: _m, ...rest } = row
    if (blobPath) {
      const rawBlob = pendingEmbeddedBlobs.get(blobPath)
      if (rawBlob) {
        const typedBlob =
          blobMime && rawBlob.type !== blobMime
            ? new Blob([rawBlob], { type: blobMime })
            : rawBlob
        hydratedChapterPhotos.push({ ...(rest as unknown as ChapterPhoto), blob: typedBlob })
      } else {
        missingMediaPaths.push(blobPath)
      }
    } else if (isBlobLike(row.blob)) {
      hydratedChapterPhotos.push(row as unknown as ChapterPhoto)
    } else {
      missingMediaPaths.push(`chapterPhotos/${String(row.id || 'unknown')}`)
    }
  }
  parsedTables.set('chapterPhotos', hydratedChapterPhotos)

  const rawStickers = (parsedTables.get('stickers') ?? []) as Array<Record<string, unknown>>
  const hydratedStickers: Sticker[] = []
  for (const row of rawStickers) {
    const blobPath = typeof row.__blobPath === 'string' ? row.__blobPath : undefined
    const blobMime = typeof row.__blobMime === 'string' ? row.__blobMime : undefined
    const { __blobPath: _p, __blobMime: _m, ...rest } = row
    if (blobPath) {
      const rawBlob = pendingEmbeddedBlobs.get(blobPath)
      if (rawBlob) {
        const typedBlob =
          blobMime && rawBlob.type !== blobMime
            ? new Blob([rawBlob], { type: blobMime })
            : rawBlob
        hydratedStickers.push({ ...(rest as unknown as Sticker), blob: typedBlob })
      } else {
        missingMediaPaths.push(blobPath)
      }
      continue
    }
    if (typeof row.blob === 'string' || isBlobLike(row.blob)) {
      hydratedStickers.push(row as unknown as Sticker)
      continue
    }
    missingMediaPaths.push(`stickers/${String(row.id || 'unknown')}`)
  }
  parsedTables.set('stickers', hydratedStickers)

  let existingMediaPaths: string[] = []
  if (verifiedManifest.kind === 'full') {
    existingMediaPaths = await fileAdapter.listPaths().catch(() => [])
    for (const rec of mediaRecords) {
      if (!rec.deletedAt && rec.path && !pendingMediaWrites.has(rec.path)) {
        missingMediaPaths.push(rec.path)
      }
      if (!rec.deletedAt && rec.thumbPath && !pendingMediaWrites.has(rec.thumbPath)) {
        missingMediaPaths.push(rec.thumbPath)
      }
    }
  } else {
    for (const rec of mediaRecords) {
      if (!rec.deletedAt && rec.path && !(await fileAdapter.exists(rec.path))) {
        missingMediaPaths.push(rec.path)
      }
      if (!rec.deletedAt && rec.thumbPath && !(await fileAdapter.exists(rec.thumbPath))) {
        missingMediaPaths.push(rec.thumbPath)
      }
    }
  }

  // Write new UUID-keyed media blobs before DB commit so write failures roll back cleanly without losing existing DB.
  const existingPathSet = new Set(existingMediaPaths)
  const newlyWrittenMediaPaths: string[] = []
  if (verifiedManifest.kind === 'full') {
    try {
      for (const [path, blob] of pendingMediaWrites.entries()) {
        await fileAdapter.writeFile(path, blob)
        if (!existingPathSet.has(path)) {
          newlyWrittenMediaPaths.push(path)
        }
        if (!path.startsWith('media/thumbs/')) {
          restoredMediaCount += 1
        }
      }
    } catch (err) {
      for (const p of newlyWrittenMediaPaths) {
        await fileAdapter.deleteFile(p).catch(() => {})
      }
      throw err
    }
  }

  cancelPendingFactsRebuilds(db)
  cancelPendingSearchIndexRebuilds(db)

  try {
    const importedSettings = ((parsedTables.get('settings') ?? []) as Setting[]).filter(
      (s) => !isDeviceLocalSettingKey(s.key)
    )

    const putTable = async (name: BackupTableName) => {
      const rows = parsedTables.get(name) ?? []
      if (rows.length === 0) return
      switch (name) {
        case 'jars':
          await db.jars.bulkPut(rows as never[])
          break
        case 'trinkets':
          await db.trinkets.bulkPut(rows as never[])
          break
        case 'qubits':
          await db.qubits.bulkPut(rows as never[])
          break
        case 'libraries':
          await db.libraries.bulkPut(rows as never[])
          break
        case 'items':
          await db.items.bulkPut(rows as never[])
          break
        case 'entries':
          await db.entries.bulkPut(rows as never[])
          break
        case 'entryLinks':
          await db.entryLinks.bulkPut(rows as never[])
          break
        case 'answers':
          await db.answers.bulkPut(rows as never[])
          break
        case 'answerLinks':
          await db.answerLinks.bulkPut(rows as never[])
          break
        case 'captures':
          await db.captures.bulkPut(rows as never[])
          break
        case 'captureLinks':
          await db.captureLinks.bulkPut(rows as never[])
          break
        case 'media':
          await db.media.bulkPut(rows as never[])
          break
        case 'spans':
          await db.spans.bulkPut(rows as never[])
          break
        case 'days':
          await db.days.bulkPut(rows as never[])
          break
        case 'chapters':
          await db.chapters.bulkPut(rows as never[])
          break
        case 'chapterFrozen':
          await db.chapterFrozen.bulkPut(rows as never[])
          break
        case 'chapterPhotos':
          await db.chapterPhotos.bulkPut(rows as never[])
          break
        case 'bookPicks':
          await db.bookPicks.bulkPut(rows as never[])
          break
        case 'cycles':
          await db.cycles.bulkPut(rows as never[])
          break
        case 'stickers':
          await db.stickers.bulkPut(rows as never[])
          break
        case 'insights':
          await db.insights.bulkPut(rows as never[])
          break
        case 'runs':
          await db.runs.bulkPut(rows as never[])
          break
        case 'savedCharts':
          await db.savedCharts.bulkPut(rows as never[])
          break
        case 'settings':
          break
      }
    }

    await db.transaction('rw', db.tables, async () => {
      db.bypassClosedGuardForCurrentTx()
      for (const table of db.tables) {
        await table.clear()
      }

      await putTable('chapters')
      for (const table of BACKUP_TABLES) {
        if (table !== 'chapters' && table !== 'settings') {
          await putTable(table)
        }
      }

      const libs = await db.libraries.get(WORDS_LIBRARY_ID)
      if (!libs) {
        const now = Date.now()
        await db.libraries.put({
          id: WORDS_LIBRARY_ID,
          name: 'Words',
          color: 'slate',
          underline: 'solid',
          autoTag: false,
          createdAt: now,
          updatedAt: now,
        })
      }

      const mergedSettings = new Map<string, unknown>()
      for (const s of importedSettings) mergedSettings.set(s.key, s.value)
      for (const s of localSettings) mergedSettings.set(s.key, s.value)
      mergedSettings.set(SETTING_DB_KEYS.schemaVersion, CURRENT_SCHEMA_VERSION)
      await db.settings.bulkPut(
        Array.from(mergedSettings.entries()).map(([key, value]) => ({ key, value }))
      )
    })
    await db.refreshChapterGuardCache()
  } catch (err) {
    for (const p of newlyWrittenMediaPaths) {
      await fileAdapter.deleteFile(p).catch(() => {})
    }
    throw err
  }

  if (verifiedManifest.kind === 'full') {
    const snapshotsDb = options.snapshotsDb ?? defaultSnapshotsDb
    const protectedBySnapshots = await collectSnapshotReferencedMediaPaths(snapshotsDb)
    for (const oldPath of existingMediaPaths) {
      if (!pendingMediaWrites.has(oldPath) && !protectedBySnapshots.has(oldPath)) {
        await fileAdapter.deleteFile(oldPath).catch(() => {})
      }
    }
  }

  await new FactsRepository(db).rebuildAllFacts()
  await new SearchIndexRepository(db).rebuildAll()

  return {
    manifest: verifiedManifest,
    restoredMediaCount,
    missingMediaPaths,
  }
}

export async function getBackupStatus(db: TrinqleDB = defaultDb): Promise<BackupStatusInfo> {
  const [
    lastBackupRow,
    lastFullRow,
    lastDataRow,
    entriesCount,
    capturesCount,
    daysCount,
    allChapters,
    earliestEntriesSample,
    firstCapture,
    firstDay,
  ] = await Promise.all([
    db.settings.get(SETTING_DB_KEYS.lastBackupAt),
    db.settings.get(SETTING_DB_KEYS.lastFullBackupAt),
    db.settings.get(SETTING_DB_KEYS.lastDataBackupAt),
    db.entries.count(),
    db.captures.count(),
    db.days.count(),
    db.chapters.toArray(),
    db.entries.orderBy('date').limit(25).toArray(),
    db.captures.orderBy('at').first(),
    db.days.orderBy('savedAt').first(),
  ])

  const lastBackupAt =
    typeof lastBackupRow?.value === 'number' && Number.isFinite(lastBackupRow.value)
      ? lastBackupRow.value
      : null
  const lastFullBackupAt =
    typeof lastFullRow?.value === 'number' && Number.isFinite(lastFullRow.value)
      ? lastFullRow.value
      : null
  const lastDataBackupAt =
    typeof lastDataRow?.value === 'number' && Number.isFinite(lastDataRow.value)
      ? lastDataRow.value
      : null

  const totalRecords = entriesCount + capturesCount + daysCount + allChapters.length
  const hasData = totalRecords > 0
  const DAY_MS = 24 * 60 * 60 * 1000
  const now = Date.now()

  const daysSinceBackup =
    lastBackupAt !== null ? Math.max(0, Math.floor((now - lastBackupAt) / DAY_MS)) : null

  const earliestEntryAt = earliestEntriesSample.reduce<number | null>((min, row) => {
    if (typeof row.createdAt !== 'number' || !Number.isFinite(row.createdAt)) return min
    return min === null ? row.createdAt : Math.min(min, row.createdAt)
  }, null)

  const earliestCreatedAt = [
    earliestEntryAt,
    firstCapture?.createdAt ?? firstCapture?.at,
    firstDay?.savedAt,
  ].reduce<number | null>((min, v) => {
    if (typeof v !== 'number' || !Number.isFinite(v)) return min
    return min === null ? v : Math.min(min, v)
  }, null)

  const referenceDataAt = lastDataBackupAt ?? earliestCreatedAt
  const daysSinceDataBackup =
    referenceDataAt !== null ? Math.max(0, Math.floor((now - referenceDataAt) / DAY_MS)) : null

  const fullThresholdMs = lastFullBackupAt ?? 0
  const closedChaptersSinceFullBackup = allChapters.filter(
    (c) =>
      !c.deletedAt &&
      (c.status === 'closed' || Boolean(c.closedAt)) &&
      (c.closedAt ?? c.updatedAt ?? 0) > fullThresholdMs
  ).length

  const chaptersOverdue = closedChaptersSinceFullBackup >= BACKUP_FULL_OVERDUE_CHAPTERS
  const daysOverdue = Boolean(
    hasData && daysSinceDataBackup !== null && daysSinceDataBackup >= BACKUP_DATA_OVERDUE_DAYS
  )
  const isOverdue = chaptersOverdue || daysOverdue
  const overdueReason =
    chaptersOverdue && daysOverdue
      ? 'both'
      : chaptersOverdue
        ? 'chapters'
        : daysOverdue
          ? 'days'
          : null

  return {
    lastBackupAt,
    lastFullBackupAt,
    lastDataBackupAt,
    daysSinceBackup,
    daysSinceDataBackup,
    closedChaptersSinceFullBackup,
    totalRecords,
    hasData,
    isOverdue,
    overdueReason,
  }
}
