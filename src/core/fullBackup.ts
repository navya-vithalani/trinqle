import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import {
  DEFAULT_CHAPTER_BOOK_PAGE_LIST,
  type Answer,
  type AnswerLink,
  type Baseline,
  type BookPick,
  type Chapter,
  type ChapterFrozen,
  type ChapterPhoto,
  type Cycle,
  type Day,
  type Insight,
  type Item,
  type Library,
  type Part,
  type QotdEntry,
  type Question,
  type Run,
  type SavedChart,
  type Section,
  type Setting,
  type Sticker,
} from '../data/types'
import { createZipArchive, readZipArchiveAsync, type ZipFileInput } from './zip'
import { formatDate } from './logicalDay'
import { sanitizeSvg } from '../characters/sanitizer'
import {
  assertArrayRecords,
  assertObjectRecord,
  extensionForMime,
  mimeForFilename,
  validateImportedImageBinary,
} from './export'
import { isDeviceLocalSettingKey, type BackupSchedule } from './settings'

export const FULL_BACKUP_FORMAT_VERSION = 4
export const MIN_SUPPORTED_FULL_BACKUP_VERSION = 3
const MAX_IMPORT_IMAGE_BYTES = 10 * 1024 * 1024
const MAX_IMPORT_STICKER_BYTES = 2 * 1024 * 1024

function isBlobLike(val: unknown): val is Blob {
  return Boolean(
    val &&
      typeof val === 'object' &&
      typeof (val as Blob).arrayBuffer === 'function' &&
      typeof (val as Blob).size === 'number'
  )
}

export interface FullBackupCounts {
  chapters: number
  days: number
  answers: number
  libraries: number
  items: number
  answerLinks: number
  cycles: number
  runs: number
  insights: number
  baselines: number
  stickers: number
  sections: number
  questions: number
  parts: number
  settings: number
  qotdEntries: number
  savedCharts: number
  bookPicks: number
  chapterPhotos: number
  chapterFrozen: number
}

export interface BackupPhotoMeta {
  id: string
  chapterId: string
  name: string
  mime: string
  order: number
  caption?: string
  isCover: boolean
  createdAt: number
  updatedAt: number
}

export interface FullBackupManifest {
  formatVersion: number
  kind: 'full_backup'
  exportedAt: number
  filesCount: number
  counts: FullBackupCounts
  photoMeta: BackupPhotoMeta[]
}

export interface FullBackupPreview {
  manifest: FullBackupManifest
  chapters: Chapter[]
  photosCount: number
}

interface ParsedFullBackupPayload {
  manifest: FullBackupManifest
  sections: Section[]
  questions: Question[]
  parts: Part[]
  libraries: Library[]
  items: Item[]
  answerLinks: AnswerLink[]
  chapters: Chapter[]
  days: Day[]
  answers: Answer[]
  cycles: Cycle[]
  runs: Run[]
  insights: Insight[]
  baselines: Baseline[]
  stickers: Sticker[]
  settings: Setting[]
  qotdEntries: QotdEntry[]
  savedCharts: SavedChart[]
  bookPicks: BookPick[]
  chapterPhotos: ChapterPhoto[]
  chapterFrozen: ChapterFrozen[]
}

/**
 * Serializes the entire local Trinqle database into a verified Full Backup ZIP byte array.
 * Includes all v2 tables, chapter photos, frozen chapter books, and non-sensitive settings.
 */
export async function buildFullBackupZipBytes(db: TrinqleDB = defaultDb): Promise<{
  filename: string
  zipBytes: Uint8Array
  preview: FullBackupPreview
}> {
  const [
    sections,
    questions,
    parts,
    libraries,
    items,
    answerLinks,
    chapters,
    days,
    answers,
    cycles,
    runs,
    insights,
    baselines,
    stickers,
    allSettings,
    qotdEntries,
    savedCharts,
    bookPicks,
    chapterPhotosRows,
    chapterFrozen,
  ] = await Promise.all([
    db.sections.toArray(),
    db.questions.toArray(),
    db.parts.toArray(),
    db.libraries.toArray(),
    db.items.toArray(),
    db.answerLinks.toArray(),
    db.chapters.toArray(),
    db.days.toArray(),
    db.answers.toArray(),
    db.cycles.toArray(),
    db.runs.toArray(),
    db.insights.toArray(),
    db.baselines.toArray(),
    db.stickers.toArray(),
    db.settings.toArray(),
    db.qotdEntries.toArray(),
    db.savedCharts.toArray(),
    db.bookPicks.toArray(),
    db.chapterPhotos.toArray(),
    db.chapterFrozen.toArray(),
  ])

  const settings = allSettings.filter((s) => !isDeviceLocalSettingKey(s.key))

  const photoMeta: BackupPhotoMeta[] = []
  const binaryFiles: ZipFileInput[] = []

  for (const cp of chapterPhotosRows) {
    if (isBlobLike(cp.blob) && cp.blob.size > 0) {
      const mime = cp.blob.type || 'image/jpeg'
      const ext = extensionForMime(mime)
      const name = `images/${cp.chapterId}/${cp.id}.${ext}`
      const bytes = new Uint8Array(await cp.blob.arrayBuffer())
      binaryFiles.push({ name, content: bytes })
      photoMeta.push({
        id: cp.id,
        chapterId: cp.chapterId,
        name,
        mime,
        order: cp.order,
        caption: cp.caption,
        isCover: cp.isCover,
        createdAt: cp.createdAt,
        updatedAt: cp.updatedAt,
      })
    }
  }

  const stickerPayload: Array<Record<string, unknown>> = []
  for (const st of stickers) {
    if (isBlobLike(st.blob)) {
      const mime = st.mime || st.blob.type || 'image/png'
      const ext = extensionForMime(mime)
      const fileRef = `stickers/${st.id}.${ext}`
      const bytes = new Uint8Array(await st.blob.arrayBuffer())
      binaryFiles.push({ name: fileRef, content: bytes })
      stickerPayload.push({ ...st, blob: undefined, fileRef })
    } else {
      stickerPayload.push({ ...st })
    }
  }

  const dataFiles: ZipFileInput[] = [
    { name: 'form.json', content: JSON.stringify({ sections, questions, parts }, null, 2) },
    { name: 'chapters.json', content: JSON.stringify(chapters, null, 2) },
    { name: 'days.json', content: JSON.stringify(days, null, 2) },
    { name: 'answers.json', content: JSON.stringify(answers, null, 2) },
    {
      name: 'libraries.json',
      content: JSON.stringify({ libraries, items, answerLinks }, null, 2),
    },
    { name: 'cycles.json', content: JSON.stringify(cycles, null, 2) },
    { name: 'insights.json', content: JSON.stringify({ runs, insights }, null, 2) },
    { name: 'baselines.json', content: JSON.stringify(baselines, null, 2) },
    { name: 'stickers.json', content: JSON.stringify(stickerPayload, null, 2) },
    { name: 'settings.json', content: JSON.stringify(settings, null, 2) },
    { name: 'qotdEntries.json', content: JSON.stringify(qotdEntries, null, 2) },
    { name: 'savedCharts.json', content: JSON.stringify(savedCharts, null, 2) },
    { name: 'bookPicks.json', content: JSON.stringify(bookPicks, null, 2) },
    { name: 'chapterFrozen.json', content: JSON.stringify(chapterFrozen, null, 2) },
  ]

  const exportedAt = Date.now()
  const manifest: FullBackupManifest = {
    formatVersion: FULL_BACKUP_FORMAT_VERSION,
    kind: 'full_backup',
    exportedAt,
    filesCount: 1 + dataFiles.length + binaryFiles.length,
    counts: {
      chapters: chapters.length,
      days: days.length,
      answers: answers.length,
      libraries: libraries.length,
      items: items.length,
      answerLinks: answerLinks.length,
      cycles: cycles.length,
      runs: runs.length,
      insights: insights.length,
      baselines: baselines.length,
      stickers: stickers.length,
      sections: sections.length,
      questions: questions.length,
      parts: parts.length,
      settings: settings.length,
      qotdEntries: qotdEntries.length,
      savedCharts: savedCharts.length,
      bookPicks: bookPicks.length,
      chapterPhotos: photoMeta.length,
      chapterFrozen: chapterFrozen.length,
    },
    photoMeta,
  }

  const files: ZipFileInput[] = [
    { name: 'manifest.json', content: JSON.stringify(manifest, null, 2) },
    ...dataFiles,
    ...binaryFiles,
  ]

  const zipBytes = createZipArchive(files)

  // Dry-run re-read and validate generated ZIP before trusting or offering share
  const parsed = await parseAndValidateFullBackup(zipBytes)
  const preview: FullBackupPreview = {
    manifest: parsed.manifest,
    chapters: parsed.chapters,
    photosCount: parsed.manifest.photoMeta.length,
  }

  const today = formatDate(new Date(exportedAt))
  return {
    filename: `trinqle_full_backup_${today}.zip`,
    zipBytes,
    preview,
  }
}

export async function exportFullBackupZip(db: TrinqleDB = defaultDb): Promise<{
  filename: string
  blob: Blob
  zipBytes: Uint8Array
  preview: FullBackupPreview
}> {
  const result = await buildFullBackupZipBytes(db)
  const blob = new Blob([result.zipBytes.buffer as ArrayBuffer], { type: 'application/zip' })
  return { ...result, blob }
}

async function parseAndValidateFullBackup(zipData: Uint8Array): Promise<ParsedFullBackupPayload> {
  const extracted = await readZipArchiveAsync(zipData)
  const textMap = new Map<string, string>()
  const binaryMap = new Map<string, Uint8Array>()

  for (const f of extracted) {
    if (f.name.endsWith('.json')) {
      textMap.set(f.name, f.text())
    } else {
      binaryMap.set(f.name, f.content)
    }
  }

  const manifestStr = textMap.get('manifest.json')
  if (!manifestStr) throw new Error('Invalid full backup: manifest.json missing')

  const manifestRaw = assertObjectRecord(JSON.parse(manifestStr), 'manifest.json')
  if (manifestRaw.kind !== 'full_backup') {
    throw new Error(`Invalid full backup kind: ${String(manifestRaw.kind)}`)
  }
  if (
    typeof manifestRaw.formatVersion !== 'number' ||
    manifestRaw.formatVersion < MIN_SUPPORTED_FULL_BACKUP_VERSION
  ) {
    throw new Error(
      `This full backup (formatVersion ${String(manifestRaw.formatVersion)}) was created by an older version and cannot be restored in Trinqle v2.`
    )
  }
  if (manifestRaw.formatVersion > FULL_BACKUP_FORMAT_VERSION) {
    throw new Error(`Unsupported full backup formatVersion: ${manifestRaw.formatVersion}`)
  }
  const manifest = manifestRaw as unknown as FullBackupManifest

  const formStr = textMap.get('form.json')
  const chaptersStr = textMap.get('chapters.json')
  const daysStr = textMap.get('days.json')
  const answersStr = textMap.get('answers.json')
  const librariesStr = textMap.get('libraries.json')
  if (!formStr || !chaptersStr || !daysStr || !answersStr || !librariesStr) {
    throw new Error('Corrupted full backup: essential data files missing')
  }

  const formObj = assertObjectRecord(JSON.parse(formStr), 'form.json')
  const sections = assertArrayRecords(formObj.sections, 'form.sections') as Section[]
  const questions = assertArrayRecords(formObj.questions, 'form.questions') as Question[]
  const parts = assertArrayRecords(formObj.parts, 'form.parts') as Part[]

  const libObj = assertObjectRecord(JSON.parse(librariesStr), 'libraries.json')
  const libraries = assertArrayRecords(libObj.libraries, 'libraries') as Library[]
  const items = assertArrayRecords(libObj.items, 'items') as Item[]
  const answerLinks = assertArrayRecords(libObj.answerLinks, 'answerLinks') as AnswerLink[]

  const rawChapters = assertArrayRecords(JSON.parse(chaptersStr), 'chapters.json') as Array<
    Record<string, unknown>
  >
  const days = assertArrayRecords(JSON.parse(daysStr), 'days.json') as Day[]
  const answers = assertArrayRecords(JSON.parse(answersStr), 'answers.json') as Answer[]

  const cycles = textMap.get('cycles.json')
    ? (assertArrayRecords(JSON.parse(textMap.get('cycles.json')!), 'cycles.json') as Cycle[])
    : []

  let runs: Run[] = []
  let insights: Insight[] = []
  if (textMap.get('insights.json')) {
    const insObj = assertObjectRecord(JSON.parse(textMap.get('insights.json')!), 'insights.json')
    runs = assertArrayRecords(insObj.runs ?? [], 'insights.runs') as Run[]
    insights = assertArrayRecords(insObj.insights ?? [], 'insights.insights') as Insight[]
  }

  const baselines = textMap.get('baselines.json')
    ? (assertArrayRecords(JSON.parse(textMap.get('baselines.json')!), 'baselines.json') as Baseline[])
    : []
  const settingsRaw = textMap.get('settings.json')
    ? (assertArrayRecords(JSON.parse(textMap.get('settings.json')!), 'settings.json') as Setting[])
    : []
  const settings = settingsRaw.filter(
    (s) => s && typeof s.key === 'string' && !isDeviceLocalSettingKey(s.key)
  )

  const qotdEntries = textMap.get('qotdEntries.json')
    ? (assertArrayRecords(JSON.parse(textMap.get('qotdEntries.json')!), 'qotdEntries.json') as QotdEntry[])
    : []
  const savedCharts = textMap.get('savedCharts.json')
    ? (assertArrayRecords(JSON.parse(textMap.get('savedCharts.json')!), 'savedCharts.json') as SavedChart[])
    : []
  const bookPicks = textMap.get('bookPicks.json')
    ? (assertArrayRecords(JSON.parse(textMap.get('bookPicks.json')!), 'bookPicks.json') as BookPick[])
    : []
  const chapterFrozen = textMap.get('chapterFrozen.json')
    ? (assertArrayRecords(
        JSON.parse(textMap.get('chapterFrozen.json')!),
        'chapterFrozen.json'
      ) as ChapterFrozen[])
    : []

  // Rehydrate & validate chapterPhotos strictly before writing
  const chapterPhotos: ChapterPhoto[] = []
  for (const pm of manifest.photoMeta || []) {
    const bytes = binaryMap.get(pm.name)
    if (!bytes) continue
    validateImportedImageBinary(bytes, pm.mime, pm.name, MAX_IMPORT_IMAGE_BYTES)
    const blob = new Blob(
      [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
      { type: pm.mime }
    )
    chapterPhotos.push({
      id: pm.id,
      chapterId: pm.chapterId,
      blob,
      order: pm.order,
      caption: pm.caption,
      isCover: pm.isCover,
      createdAt: pm.createdAt,
      updatedAt: pm.updatedAt,
    })
  }

  const chapters: Chapter[] = rawChapters.map((rc) => {
    if (typeof rc.id !== 'string' || typeof rc.startDate !== 'string') {
      throw new Error('Invalid chapter record in full backup')
    }
    const ch = rc as unknown as Chapter
    return {
      ...ch,
      bookPageList:
        Array.isArray(ch.bookPageList) && ch.bookPageList.length > 0
          ? ch.bookPageList
          : [...DEFAULT_CHAPTER_BOOK_PAGE_LIST],
    }
  })

  // Ensure restored v3/v4 backups with existing user data do not re-trigger first-install onboarding
  const hasOnboardingSetting = settings.some((s) => s.key === 'onboardingDone')
  if (!hasOnboardingSetting && (chapters.length > 0 || days.length > 0)) {
    settings.push({ key: 'onboardingDone', value: true })
  }

  // Validate & re-sanitize stickers strictly before writing
  const stickers: Sticker[] = []
  if (textMap.get('stickers.json')) {
    const rawStickers = assertArrayRecords(
      JSON.parse(textMap.get('stickers.json')!),
      'stickers.json'
    ) as Array<Omit<Sticker, 'blob'> & { blob?: string; fileRef?: string }>

    for (const st of rawStickers) {
      let resolvedBlob: Blob | string | undefined = st.blob
      const isSvgSticker =
        st.mime?.toLowerCase().includes('svg') ||
        (typeof st.blob === 'string' && st.blob.trim().startsWith('<svg'))

      if (st.fileRef && binaryMap.has(st.fileRef)) {
        const b = binaryMap.get(st.fileRef)!
        const targetMime = (st.mime || mimeForFilename(st.fileRef)).toLowerCase()
        if (targetMime.includes('svg')) {
          const san = sanitizeSvg(new TextDecoder().decode(b))
          if (!san.valid) throw new Error(`Invalid SVG sticker (${st.name}): ${san.error}`)
          resolvedBlob = san.cleanSvg
        } else {
          validateImportedImageBinary(b, targetMime, st.fileRef, MAX_IMPORT_STICKER_BYTES)
          resolvedBlob = new Blob(
            [b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer],
            { type: targetMime }
          )
        }
      } else if (isSvgSticker && typeof st.blob === 'string') {
        const rawSvg = st.blob.startsWith('data:image/svg+xml')
          ? decodeURIComponent(st.blob.replace(/^data:image\/svg\+xml(?:;utf8|,|;base64,)?/i, ''))
          : st.blob
        const san = sanitizeSvg(rawSvg)
        if (!san.valid) throw new Error(`Unsafe SVG sticker rejected (${st.name}): ${san.error}`)
        resolvedBlob = san.cleanSvg
      }
      const { fileRef: _ignored, ...clean } = st
      stickers.push({ ...clean, blob: resolvedBlob })
    }
  }

  return {
    manifest,
    sections,
    questions,
    parts,
    libraries,
    items,
    answerLinks,
    chapters,
    days,
    answers,
    cycles,
    runs,
    insights,
    baselines,
    stickers,
    settings,
    qotdEntries,
    savedCharts,
    bookPicks,
    chapterPhotos,
    chapterFrozen,
  }
}

/**
 * Inspects a Full Backup ZIP without mutating IndexedDB.
 */
export async function inspectFullBackupZip(zipData: Uint8Array): Promise<FullBackupPreview> {
  const parsed = await parseAndValidateFullBackup(zipData)
  return {
    manifest: parsed.manifest,
    chapters: parsed.chapters,
    photosCount: parsed.manifest.photoMeta.length,
  }
}

/**
 * Restores a validated Full Backup ZIP into IndexedDB inside a single atomic transaction.
 */
export async function importFullBackupZip(
  zipData: Uint8Array,
  db: TrinqleDB = defaultDb,
  options: { mode?: 'replace' | 'merge' } = {}
): Promise<FullBackupCounts> {
  const mode = options.mode ?? 'replace'
  const data = await parseAndValidateFullBackup(zipData)

  await db.runBypassingClosedGuard(() =>
    db.transaction(
      'rw',
      [
        db.sections,
        db.questions,
        db.parts,
        db.libraries,
        db.items,
        db.answerLinks,
        db.chapters,
        db.days,
        db.answers,
        db.cycles,
        db.runs,
        db.insights,
        db.baselines,
        db.stickers,
        db.settings,
        db.qotdEntries,
        db.savedCharts,
        db.bookPicks,
        db.chapterPhotos,
        db.chapterFrozen,
      ],
      async () => {
        let preservedLocalSettings: Setting[] = []
        if (mode === 'replace') {
          const existingSettings = await db.settings.toArray()
          preservedLocalSettings = existingSettings.filter((s) => isDeviceLocalSettingKey(s.key))
          await Promise.all([
            db.sections.clear(),
            db.questions.clear(),
            db.parts.clear(),
            db.libraries.clear(),
            db.items.clear(),
            db.answerLinks.clear(),
            db.chapters.clear(),
            db.days.clear(),
            db.answers.clear(),
            db.cycles.clear(),
            db.runs.clear(),
            db.insights.clear(),
            db.baselines.clear(),
            db.stickers.clear(),
            db.settings.clear(),
            db.qotdEntries.clear(),
            db.savedCharts.clear(),
            db.bookPicks.clear(),
            db.chapterPhotos.clear(),
            db.chapterFrozen.clear(),
          ])
        }

        if (data.sections.length) await db.sections.bulkPut(data.sections)
        if (data.questions.length) await db.questions.bulkPut(data.questions)
        if (data.parts.length) await db.parts.bulkPut(data.parts)
        if (data.libraries.length) await db.libraries.bulkPut(data.libraries)

        let daysToPut = data.days
        let answersToPut = data.answers

        if (mode === 'merge') {
          const currentItems = await db.items.toArray()
          const remap = new Map<string, string>()
          for (const it of data.items) {
            if (currentItems.some((c) => c.id === it.id)) {
              await db.items.put(it)
              continue
            }
            const byName = currentItems.find(
              (c) =>
                c.libraryId === it.libraryId &&
                c.name.trim().toLowerCase() === it.name.trim().toLowerCase()
            )
            if (byName) remap.set(it.id, byName.id)
            else await db.items.put(it)
          }
          if (data.answerLinks.length) {
            await db.answerLinks.bulkPut(
              data.answerLinks.map((lnk) => ({
                ...lnk,
                itemId: remap.get(lnk.itemId) || lnk.itemId,
              }))
            )
          }
          if (remap.size > 0) {
            daysToPut = data.days.map((d) =>
              d.wordItemId && remap.has(d.wordItemId)
                ? { ...d, wordItemId: remap.get(d.wordItemId) }
                : d
            )
            answersToPut = data.answers.map((ans) => {
              if (typeof ans.value === 'string' && remap.has(ans.value)) {
                return { ...ans, value: remap.get(ans.value)! }
              }
              if (Array.isArray(ans.value) && ans.value.some((v) => typeof v === 'string' && remap.has(v))) {
                return {
                  ...ans,
                  value: ans.value.map((v) => (typeof v === 'string' ? remap.get(v) || v : v)),
                }
              }
              return ans
            })
          }
        } else {
          if (data.items.length) await db.items.bulkPut(data.items)
          if (data.answerLinks.length) await db.answerLinks.bulkPut(data.answerLinks)
        }

        if (data.chapters.length) await db.chapters.bulkPut(data.chapters)
        if (daysToPut.length) await db.days.bulkPut(daysToPut)
        if (answersToPut.length) await db.answers.bulkPut(answersToPut)
        if (data.cycles.length) await db.cycles.bulkPut(data.cycles)
        if (data.runs.length) await db.runs.bulkPut(data.runs)
        if (data.insights.length) await db.insights.bulkPut(data.insights)
        if (data.baselines.length) await db.baselines.bulkPut(data.baselines)
        if (data.stickers.length) await db.stickers.bulkPut(data.stickers)
        if (data.settings.length) await db.settings.bulkPut(data.settings)
        if (preservedLocalSettings.length) await db.settings.bulkPut(preservedLocalSettings)
        if (data.qotdEntries.length) await db.qotdEntries.bulkPut(data.qotdEntries)
        if (data.savedCharts.length) await db.savedCharts.bulkPut(data.savedCharts)
        if (data.bookPicks.length) await db.bookPicks.bulkPut(data.bookPicks)
        if (data.chapterPhotos.length) await db.chapterPhotos.bulkPut(data.chapterPhotos)
        if (data.chapterFrozen.length) await db.chapterFrozen.bulkPut(data.chapterFrozen)
      }
    )
  )

  return data.manifest.counts
}

export interface BackupStatusInfo {
  lastBackupAt: number | null
  lastBackupDate: string | null
  daysSinceBackup: number | null
  nightsSinceBackup: number
  totalActiveDays: number
  schedule: BackupSchedule
  thresholdDays: number
  shouldNudge: boolean
}

export function getBackupScheduleThresholdDays(schedule: BackupSchedule): number {
  if (schedule === 'daily') return 1
  if (schedule === 'monthly') return 30
  if (schedule === 'off') return Number.POSITIVE_INFINITY
  return 7
}

/**
 * Computes honest backup status and scheduled nudge state.
 */
export async function getBackupStatus(
  db: TrinqleDB = defaultDb,
  nowMs: number = Date.now()
): Promise<BackupStatusInfo> {
  const [lastBackupSetting, scheduleSetting, activeDays] = await Promise.all([
    db.settings.get('last_backup_timestamp'),
    db.settings.get('backupSchedule'),
    db.days.filter((d) => !d.deletedAt).toArray(),
  ])

  const rawSchedule = scheduleSetting?.value
  const schedule: BackupSchedule =
    rawSchedule === 'daily' ||
    rawSchedule === 'weekly' ||
    rawSchedule === 'monthly' ||
    rawSchedule === 'off'
      ? rawSchedule
      : 'weekly'
  const thresholdDays = getBackupScheduleThresholdDays(schedule)

  const lastBackupAt =
    typeof lastBackupSetting?.value === 'number' && lastBackupSetting.value > 0
      ? lastBackupSetting.value
      : null

  const totalActiveDays = activeDays.length
  const lastBackupDate = lastBackupAt ? formatDate(new Date(lastBackupAt)) : null
  const daysSinceBackup = lastBackupAt
    ? Math.max(0, Math.floor((nowMs - lastBackupAt) / (1000 * 60 * 60 * 24)))
    : null

  const nightsSinceBackup = lastBackupAt
    ? activeDays.filter((d) => (d.editedAt ?? d.filledAt) > lastBackupAt).length
    : totalActiveDays

  const shouldNudge =
    schedule !== 'off' &&
    ((lastBackupAt === null && totalActiveDays >= 1) ||
      (daysSinceBackup !== null && daysSinceBackup >= thresholdDays) ||
      nightsSinceBackup >= thresholdDays)

  return {
    lastBackupAt,
    lastBackupDate,
    daysSinceBackup,
    nightsSinceBackup,
    totalActiveDays,
    schedule,
    thresholdDays,
    shouldNudge,
  }
}
