import { db as defaultDb, type TrinqleDB } from '../data/db'
import { migrateV1ToV2Records, type DataV2MigrationSummary } from '../data/migrateV1ToV2'
import {
  CURRENT_SCHEMA_VERSION,
  WORDS_LIBRARY_ID,
  type ChapterPhoto,
  type MediaRecord,
  type Setting,
  type Sticker,
} from '../data/types'
import { createCompressedZipArchiveAsync, iterateZipArchiveAsync, type ZipFileInput } from './zip'
import { getDefaultMediaFileAdapter, type MediaFileAdapter } from './media'
import { isDeviceLocalSettingKey, SETTING_DB_KEYS } from './settings'
import { formatDate } from './logicalDay'
import { createSafetySnapshot, defaultSnapshotsDb, type SnapshotsDB } from './snapshots'
import { FactsRepository } from '../data/repositories/FactsRepository'
import { SearchIndexRepository } from '../data/repositories/SearchIndexRepository'

export const BACKUP_V5_FORMAT = 'trinqle-backup'
export const BACKUP_V5_VERSION = 5
export const BACKUP_V6_VERSION = 6
export const BACKUP_FORMAT_VERSION = 7
export const SUPPORTED_BACKUP_VERSIONS = [5, 6, 7] as const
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

function isBlobLike(val: unknown): val is Blob {
  if (!val || typeof val !== 'object') return false
  if (typeof Blob !== 'undefined' && val instanceof Blob) return true
  const tag = Object.prototype.toString.call(val)
  if (tag === '[object Blob]' || tag === '[object File]') return true
  const candidate = val as { size?: unknown; type?: unknown; arrayBuffer?: unknown; slice?: unknown }
  return (
    typeof candidate.size === 'number' &&
    typeof candidate.type === 'string' &&
    (typeof candidate.arrayBuffer === 'function' || typeof candidate.slice === 'function')
  )
}

async function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  if (typeof blob.arrayBuffer === 'function') {
    const ab = await blob.arrayBuffer()
    return new Uint8Array(ab)
  }
  if (typeof FileReader !== 'undefined') {
    return await new Promise<Uint8Array>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(new Uint8Array(reader.result as ArrayBuffer))
      reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob bytes'))
      reader.readAsArrayBuffer(blob)
    })
  }
  return new Uint8Array(await new Response(blob).arrayBuffer())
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

export async function exportBackupV5Blob(options: {
  includeMedia: boolean
  db?: TrinqleDB
  fileAdapter?: MediaFileAdapter
}): Promise<{ blob: Blob; filename: string; manifest: BackupV5Manifest; missingMediaFiles: string[] }> {
  const res = await buildBackupV5ZipBytes({
    includeMedia: options.includeMedia,
    db: options.db,
    fileAdapter: options.fileAdapter,
    stampLastBackupAt: true,
  })
  const copy = new Uint8Array(res.bytes.byteLength)
  copy.set(res.bytes)
  return {
    blob: new Blob([copy.buffer], { type: 'application/zip' }),
    filename: res.filename,
    manifest: res.manifest,
    missingMediaFiles: res.missingMediaFiles,
  }
}

export interface RestoreBackupV5Result {
  manifest: BackupV5Manifest
  restoredMediaCount: number
  missingMediaPaths: string[]
  migrationSummary?: DataV2MigrationSummary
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
      if (raw.format === 'trinqle-chapter' || (fmtVer > 0 && fmtVer < BACKUP_V5_VERSION)) {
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
      'This looks like a v2 backup or chapter archive. Please import archived v2 chapters via Archive -> Import ZIP.'
    )
  }

  if (!manifest) {
    throw new Error('Invalid backup archive: missing manifest.json.')
  }

  if (!options.skipSnapshot) {
    await createSafetySnapshot(
      'before_import_replace',
      'Before Backup Restore',
      { db, snapshotsDb: options.snapshotsDb ?? defaultSnapshotsDb }
    )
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
    }
  }
  parsedTables.set('chapterPhotos', hydratedChapterPhotos)

  const rawStickers = (parsedTables.get('stickers') ?? []) as Array<Record<string, unknown>>
  const hydratedStickers: Sticker[] = rawStickers.map((row) => {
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
        return { ...(rest as unknown as Sticker), blob: typedBlob }
      }
      missingMediaPaths.push(blobPath)
      return rest as unknown as Sticker
    }
    if (typeof row.blob === 'string' || isBlobLike(row.blob)) {
      return row as unknown as Sticker
    }
    const { blob: _emptyObj, ...cleanSticker } = row
    return cleanSticker as unknown as Sticker
  })
  parsedTables.set('stickers', hydratedStickers)

  let existingMediaPaths: string[] = []
  if ((manifest as BackupV5Manifest).kind === 'full') {
    existingMediaPaths = await fileAdapter.listPaths().catch(() => [])
    for (const rec of mediaRecords) {
      if (!rec.deletedAt && rec.path && !pendingMediaWrites.has(rec.path)) {
        missingMediaPaths.push(rec.path)
      }
    }
  } else {
    for (const rec of mediaRecords) {
      if (!rec.deletedAt && rec.path && !(await fileAdapter.exists(rec.path))) {
        missingMediaPaths.push(rec.path)
      }
    }
  }

  let migrationSummary: DataV2MigrationSummary | undefined
  if ((manifest as BackupV5Manifest).formatVersion === BACKUP_V5_VERSION) {
    const migrated = migrateV1ToV2Records({
      jars: (parsedTables.get('jars') ?? []) as Record<string, unknown>[],
      trinkets: (parsedTables.get('trinkets') ?? []) as Record<string, unknown>[],
      qubits: (parsedTables.get('qubits') ?? []) as Record<string, unknown>[],
      entries: (parsedTables.get('entries') ?? []) as Record<string, unknown>[],
      answers: (parsedTables.get('answers') ?? []) as Record<string, unknown>[],
      settings: (parsedTables.get('settings') ?? []) as Setting[],
    })
    parsedTables.set('jars', migrated.jars)
    parsedTables.set('trinkets', migrated.trinkets)
    parsedTables.set('qubits', migrated.qubits)
    parsedTables.set('entries', migrated.entries)
    parsedTables.set('answers', migrated.answers)
    migrationSummary = migrated.summary
    console.info('[Trinqle backup v5->v7 migration]', migrationSummary)
  }

  // Restore all primary tables atomically inside a single Dexie rw transaction and bypass guard,
  // then prune stale pre-restore media paths only after commit succeeds.
  await db.runBypassingClosedGuard(async () => {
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
  })

  if ((manifest as BackupV5Manifest).kind === 'full') {
    for (const [path, blob] of pendingMediaWrites.entries()) {
      await fileAdapter.writeFile(path, blob)
      if (!path.startsWith('media/thumbs/')) {
        restoredMediaCount += 1
      }
    }
    for (const oldPath of existingMediaPaths) {
      if (!pendingMediaWrites.has(oldPath)) {
        await fileAdapter.deleteFile(oldPath).catch(() => {})
      }
    }
  }

  await new FactsRepository(db).rebuildAllFacts()
  await new SearchIndexRepository(db).rebuildAll()

  return {
    manifest,
    restoredMediaCount,
    missingMediaPaths,
    ...(migrationSummary ? { migrationSummary } : {}),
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
