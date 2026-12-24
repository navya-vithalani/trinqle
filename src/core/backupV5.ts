import { db as defaultDb, type TrinqleDB } from '../data/db'
import { migrateV1ToV2Records, type DataV2MigrationSummary } from '../data/migrateV1ToV2'
import { CURRENT_SCHEMA_VERSION, WORDS_LIBRARY_ID, type MediaRecord, type Setting } from '../data/types'
import { createZipArchive, iterateZipArchiveAsync, type ZipFileInput } from './zip'
import { getDefaultMediaFileAdapter, type MediaFileAdapter } from './media'
import { isDeviceLocalSettingKey, SETTING_DB_KEYS } from './settings'
import { formatDate } from './logicalDay'
import { createSafetySnapshot, defaultSnapshotsDb, type SnapshotsDB } from './snapshots'
import { FactsRepository } from '../data/repositories/FactsRepository'
import { SearchIndexRepository } from '../data/repositories/SearchIndexRepository'

export const BACKUP_V5_FORMAT = 'trinqle-backup'
export const BACKUP_V5_VERSION = 5
export const BACKUP_FORMAT_VERSION = 6
export const SUPPORTED_BACKUP_VERSIONS = [5, 6] as const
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
  if (lower.endsWith('.mp4')) return 'video/mp4'
  if (lower.endsWith('.webm')) return 'video/webm'
  if (lower.endsWith('.ogg') || lower.endsWith('.opus')) return 'audio/ogg'
  if (lower.endsWith('.m4a')) return 'audio/mp4'
  return fallback
}

async function blobToUint8Array(blob: Blob): Promise<Uint8Array> {
  const ab = await blob.arrayBuffer()
  return new Uint8Array(ab)
}

/**
 * Exports all primary v3 tables (never `drafts`, `facts`, `searchIndex`, `baselines`, or device-local settings)
 * as a Backup v5 ZIP (`data/*.json` + `manifest.json` + optional `media/*` when `includeMedia: true`).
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
    chapterPhotos,
    bookPicks,
    cycles,
    stickers,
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

  const bytes = createZipArchive(zipFiles)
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

  if ((manifest as BackupV5Manifest).kind === 'full') {
    await fileAdapter.clearAll?.()
    for (const [path, blob] of pendingMediaWrites.entries()) {
      await fileAdapter.writeFile(path, blob)
      if (!path.startsWith('media/thumbs/')) {
        restoredMediaCount += 1
      }
    }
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
    console.info('[Trinqle backup v5->v6 migration]', migrationSummary)
  }

  // Write restored tables inside bypass so closed-chapter records restore intact,
  // then refreshChapterGuardCache() re-arms write protection immediately on exit.
  await db.runBypassingClosedGuard(async () => {
    await db.deleteAllData()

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
    allEntries,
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
    db.entries.toArray(),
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

  const earliestEntryAt = allEntries.reduce<number | null>((min, row) => {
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
