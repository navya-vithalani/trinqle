import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import type {
  Chapter,
  ChapterFrozen,
  ChapterPhoto,
  Day,
  Answer,
  Cycle,
  Run,
  Insight,
  Sticker,
  QotdEntry,
  BookPick,
} from '../data/types'
import { createZipArchive, readZipArchiveAsync, type ZipFileInput } from './zip'
import { buildDailyMetricsTable, calculateTimeRangeMinutes } from './metrics'
import { sanitizeSvg } from '../characters/sanitizer'
import { formatDateForUser } from './settings'
import { isNativePlatform } from './native/platform'
import { nativeShareFile } from './native/share'

export const CHAPTER_ZIP_FORMAT_VERSION = 3

const SUPPORTED_CHAPTER_ZIP_VERSIONS = new Set([2, CHAPTER_ZIP_FORMAT_VERSION])

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const MAX_IMPORT_IMAGE_BYTES = 10 * 1024 * 1024
const MAX_IMPORT_STICKER_BYTES = 2 * 1024 * 1024

function hasValidRasterSignature(bytes: Uint8Array, mime: string): boolean {
  if (bytes.length < 12) return false
  const m = mime.toLowerCase()
  if (m === 'image/png') {
    return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47
  }
  if (m === 'image/jpeg') {
    return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff
  }
  if (m === 'image/gif') {
    return (
      bytes[0] === 0x47 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x38
    )
  }
  if (m === 'image/webp') {
    return (
      bytes[0] === 0x52 &&
      bytes[1] === 0x49 &&
      bytes[2] === 0x46 &&
      bytes[3] === 0x46 &&
      bytes[8] === 0x57 &&
      bytes[9] === 0x45 &&
      bytes[10] === 0x42 &&
      bytes[11] === 0x50
    )
  }
  return false
}

export function validateImportedImageBinary(bytes: Uint8Array, mime: string, label: string, maxBytes: number): void {
  const normalized = mime.toLowerCase()
  if (!ALLOWED_IMAGE_MIMES.has(normalized)) {
    throw new Error(`Unsupported image MIME type (${mime}) for ${label}`)
  }
  if (bytes.byteLength === 0 || bytes.byteLength > maxBytes) {
    throw new Error(`Image ${label} size is invalid or exceeds limit`)
  }
  if (!hasValidRasterSignature(bytes, normalized)) {
    throw new Error(`Image ${label} file signature does not match ${normalized}`)
  }
}

export function assertObjectRecord(val: unknown, label: string): Record<string, unknown> {
  if (!val || typeof val !== 'object' || Array.isArray(val)) {
    throw new Error(`Invalid ${label} structure in archive`)
  }
  return val as Record<string, unknown>
}

export function assertArrayRecords(val: unknown, label: string): unknown[] {
  if (!Array.isArray(val)) {
    throw new Error(`Invalid ${label} list in archive`)
  }
  return val
}

export interface ChapterPhotoMeta {
  id: string
  name: string
  mime: string
  order: number
  caption?: string
  isCover: boolean
  createdAt: number
  updatedAt: number
}

export interface ChapterManifest {
  formatVersion: number
  kind: 'chapter' | 'backup' | 'full_backup'
  chapterId: string
  exportedAt: number
  filesCount: number
  photoMeta?: ChapterPhotoMeta[]
}

export function extensionForMime(mime: string): string {
  const m = mime.toLowerCase()
  if (m.includes('png')) return 'png'
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg'
  if (m.includes('gif')) return 'gif'
  return 'webp'
}

export function mimeForFilename(name: string): string {
  const lower = name.toLowerCase()
  if (lower.endsWith('.png')) return 'image/png'
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg'
  if (lower.endsWith('.gif')) return 'image/gif'
  return 'image/webp'
}

/**
 * Exports a Chapter (or Open Chapter Backup) as a standard .zip archive (formatVersion 2).
 * Includes chapter.json, days.json, answers.json, libraries.json, cycles.json,
 * insights.json, stickers.json, qotdEntries.json, bookPicks.json, chapterFrozen.json, and photos.
 */
export async function exportChapterZip(
  chapterId: string,
  db: TrinqleDB = defaultDb
): Promise<{ filename: string; blob: Blob }> {
  const chapter = await db.chapters.get(chapterId)
  if (!chapter) throw new Error(`Chapter ${chapterId} not found`)

  const isBackup = chapter.status === 'open'

  const days = await db.days
    .where('chapterId')
    .equals(chapterId)
    .filter((d) => !d.deletedAt)
    .toArray()

  const allowedDates = new Set(days.map((d) => d.date))
  const answers = (await db.answers.toArray()).filter((a) => !a.deletedAt && allowedDates.has(a.date))
  const answerLinks = (await db.answerLinks.toArray()).filter((l) => !l.deletedAt && allowedDates.has(l.date))

  const chapterEnd = chapter.endDate || chapter.plannedEndDate
  const cycles = (await db.cycles.toArray()).filter(
    (c) =>
      !c.deletedAt &&
      c.startDate <= chapterEnd &&
      (!c.endDate || c.endDate >= chapter.startDate)
  )

  const qotdEntries = (await db.qotdEntries.toArray()).filter(
    (q) => !q.deletedAt && q.date >= chapter.startDate && q.date <= chapterEnd
  )
  const bookPicks = (await db.bookPicks.where('chapterId').equals(chapterId).toArray()).filter(
    (p) => !p.deletedAt
  )
  const chapterPhotosRows = (
    await db.chapterPhotos.where('chapterId').equals(chapterId).toArray()
  )
    .filter((p) => !p.deletedAt)
    .sort((a, b) => a.order - b.order)
  const chapterFrozen = await db.chapterFrozen.get(chapterId)

  const allRuns = (await db.runs.toArray()).filter((r) => !r.deletedAt)
  const relevantRuns = allRuns.filter(
    (r) => r.windowEnd >= chapter.startDate && r.windowStart <= chapterEnd
  )
  const relevantRunIds = new Set(relevantRuns.map((r) => r.id))
  const insights = (await db.insights.toArray()).filter(
    (ins) => !ins.deletedAt && relevantRunIds.has(ins.runId)
  )

  // Fetch referenced libraries and items (including any wordItemId on days)
  const referencedItemIds = new Set(answerLinks.map((l) => l.itemId))
  for (const d of days) {
    if (d.wordItemId) referencedItemIds.add(d.wordItemId)
  }
  const allItems = await db.items.toArray()
  const referencedItems = allItems.filter((i) => referencedItemIds.has(i.id))

  const referencedLibIds = new Set([
    ...answerLinks.map((l) => l.libraryId),
    ...referencedItems.map((i) => i.libraryId),
  ])
  const allLibraries = await db.libraries.toArray()
  const referencedLibraries = allLibraries.filter((l) => referencedLibIds.has(l.id))

  // Fetch referenced custom stickers
  const usedStickerIds = new Set(days.map((d) => d.stickerId).filter((s): s is string => Boolean(s)))
  const customStickers = (await db.stickers.toArray()).filter(
    (s) => !s.deletedAt && !s.builtin && usedStickerIds.has(s.id)
  )

  const photoMeta: ChapterPhotoMeta[] = []
  const extraFiles: ZipFileInput[] = []

  for (let i = 0; i < chapterPhotosRows.length; i++) {
    const p = chapterPhotosRows[i]
    if (!(p.blob instanceof Blob) || p.blob.size <= 0) continue
    const mime = p.blob.type || 'image/jpeg'
    const ext = extensionForMime(mime)
    const name = `images/photo_${i + 1}.${ext}`
    const arrayBuffer = await p.blob.arrayBuffer()
    photoMeta.push({
      id: p.id,
      name,
      mime,
      order: p.order,
      caption: p.caption,
      isCover: p.isCover,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
    })
    extraFiles.push({
      name,
      content: new Uint8Array(arrayBuffer),
    })
  }

  const stickerPayload: Array<Omit<Sticker, 'blob'> & { blob?: string; fileRef?: string }> = []
  for (const st of customStickers) {
    if (st.blob instanceof Blob) {
      const ext = st.mime.includes('svg') ? 'svg' : extensionForMime(st.mime || 'image/png')
      const fileRef = `stickers/${st.id}.${ext}`
      const ab = await st.blob.arrayBuffer()
      extraFiles.push({ name: fileRef, content: new Uint8Array(ab) })
      stickerPayload.push({ ...st, blob: undefined, fileRef })
    } else {
      stickerPayload.push({ ...st, blob: typeof st.blob === 'string' ? st.blob : undefined })
    }
  }

  const baseFiles: ZipFileInput[] = [
    { name: 'chapter.json', content: JSON.stringify(chapter, null, 2) },
    { name: 'days.json', content: JSON.stringify(days, null, 2) },
    { name: 'answers.json', content: JSON.stringify(answers, null, 2) },
    {
      name: 'libraries.json',
      content: JSON.stringify(
        {
          libraries: referencedLibraries,
          items: referencedItems,
          answerLinks,
        },
        null,
        2
      ),
    },
    { name: 'cycles.json', content: JSON.stringify(cycles, null, 2) },
    { name: 'insights.json', content: JSON.stringify({ runs: relevantRuns, insights }, null, 2) },
    { name: 'stickers.json', content: JSON.stringify(stickerPayload, null, 2) },
    { name: 'qotdEntries.json', content: JSON.stringify(qotdEntries, null, 2) },
    { name: 'bookPicks.json', content: JSON.stringify(bookPicks, null, 2) },
    { name: 'chapterFrozen.json', content: JSON.stringify(chapterFrozen ?? null, null, 2) },
  ]

  const now = Date.now()
  const manifest: ChapterManifest = {
    formatVersion: CHAPTER_ZIP_FORMAT_VERSION,
    kind: isBackup ? 'backup' : 'chapter',
    chapterId,
    exportedAt: now,
    filesCount: 1 + baseFiles.length + extraFiles.length,
    photoMeta,
  }

  const files: ZipFileInput[] = [
    { name: 'manifest.json', content: JSON.stringify(manifest, null, 2) },
    ...baseFiles,
    ...extraFiles,
  ]

  const zipBytes = createZipArchive(files)
  await verifyChapterZipBytes(zipBytes)
  const zipBlob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' })
  const safeTitle = (chapter.title || `Chapter_${chapter.id.slice(0, 8)}`)
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '_')
  const filename = `${safeTitle}_${isBackup ? 'backup' : 'archive'}.zip`

  return { filename, blob: zipBlob }
}

/**
 * Dry-run verifies a generated chapter ZIP archive before sharing or saving.
 */
export async function verifyChapterZipBytes(zipBytes: Uint8Array): Promise<ChapterZipPreview> {
  return inspectChapterZip(zipBytes)
}

export type DownloadOrShareOutcome = 'shared' | 'downloaded' | 'cancelled'

/**
 * Triggers native share sheet or downloads the blob to device.
 * Returns 'cancelled' if the user aborted the share sheet.
 */
export async function downloadOrShareFile(
  filename: string,
  blob: Blob
): Promise<DownloadOrShareOutcome> {
  if (isNativePlatform()) {
    const outcome = await nativeShareFile(filename, blob, 'Trinqle Export')
    if (outcome !== 'unsupported') {
      return outcome
    }
  }

  const file = new File([blob], filename, { type: blob.type })

  if (
    typeof navigator !== 'undefined' &&
    navigator.canShare &&
    navigator.canShare({ files: [file] })
  ) {
    try {
      await navigator.share({
        files: [file],
        title: filename,
        text: 'Trinqle Backup Export',
      })
      return 'shared'
    } catch (err: unknown) {
      if (err && typeof err === 'object' && (err as { name?: string }).name === 'AbortError') {
        return 'cancelled'
      }
    }
  }

  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  return 'downloaded'
}

export interface ChapterZipPreview {
  manifest: ChapterManifest
  chapter: Chapter
  daysCount: number
  answersCount: number
  photosCount: number
  qotdCount: number
  bookPicksCount: number
  cyclesCount: number
}

/**
 * Inspects a Chapter ZIP archive without mutating IndexedDB.
 */
export async function inspectChapterZip(zipData: Uint8Array): Promise<ChapterZipPreview> {
  const extractedFiles = await readZipArchiveAsync(zipData)
  const textMap = new Map<string, string>()

  for (const f of extractedFiles) {
    if (f.name.endsWith('.json')) {
      textMap.set(f.name, f.text())
    }
  }

  const manifestStr = textMap.get('manifest.json')
  if (!manifestStr) throw new Error('Invalid archive: manifest.json missing')
  const manifest = JSON.parse(manifestStr) as ChapterManifest
  if (manifest.kind !== 'chapter' && manifest.kind !== 'backup') {
    throw new Error(`Invalid chapter archive kind: ${String(manifest.kind)}`)
  }
  if (!SUPPORTED_CHAPTER_ZIP_VERSIONS.has(manifest.formatVersion)) {
    throw new Error(
      `Unsupported chapter archive formatVersion (${manifest.formatVersion}); Trinqle requires formatVersion 2 or ${CHAPTER_ZIP_FORMAT_VERSION}.`
    )
  }

  const chapterStr = textMap.get('chapter.json')
  const daysStr = textMap.get('days.json')
  const answersStr = textMap.get('answers.json')
  if (!chapterStr || !daysStr || !answersStr) {
    throw new Error('Corrupted archive: missing essential JSON data files')
  }

  const chapterObj = assertObjectRecord(JSON.parse(chapterStr), 'chapter.json')
  if (typeof chapterObj.id !== 'string' || typeof chapterObj.startDate !== 'string') {
    throw new Error('Invalid chapter metadata in chapter.json')
  }
  const chapter = chapterObj as unknown as Chapter
  const days = assertArrayRecords(JSON.parse(daysStr), 'days.json') as Day[]
  const answers = assertArrayRecords(JSON.parse(answersStr), 'answers.json') as Answer[]
  const qotdStr = textMap.get('qotdEntries.json')
  const picksStr = textMap.get('bookPicks.json')
  const cyclesStr = textMap.get('cycles.json')
  const photoFiles = extractedFiles.filter((f) => f.name.startsWith('images/'))

  return {
    manifest,
    chapter,
    daysCount: days.length,
    answersCount: answers.length,
    photosCount: photoFiles.length,
    qotdCount: qotdStr ? assertArrayRecords(JSON.parse(qotdStr), 'qotdEntries.json').length : 0,
    bookPicksCount: picksStr ? assertArrayRecords(JSON.parse(picksStr), 'bookPicks.json').length : 0,
    cyclesCount: cyclesStr
      ? (assertArrayRecords(JSON.parse(cyclesStr), 'cycles.json') as Cycle[]).length
      : 0,
  }
}

/**
 * Imports a Chapter ZIP archive into the database with schema/version validation.
 */
export async function importChapterZip(
  zipData: Uint8Array,
  db: TrinqleDB = defaultDb,
  options?: { conflictMode?: 'replace' | 'skip' }
): Promise<{ chapter: Chapter; daysCount: number; answersCount: number; skipped?: boolean }> {
  const extractedFiles = await readZipArchiveAsync(zipData)
  const fileMap = new Map<string, string>()
  const binaryMap = new Map<string, Uint8Array>()

  for (const f of extractedFiles) {
    if (f.name.endsWith('.json')) {
      fileMap.set(f.name, f.text())
    } else {
      binaryMap.set(f.name, f.content)
    }
  }

  const manifestStr = fileMap.get('manifest.json')
  if (!manifestStr) {
    throw new Error('Invalid archive: manifest.json missing')
  }

  const manifest = JSON.parse(manifestStr) as ChapterManifest
  if (manifest.kind !== 'chapter' && manifest.kind !== 'backup') {
    throw new Error(`Invalid archive kind: ${String(manifest.kind)}`)
  }
  if (!SUPPORTED_CHAPTER_ZIP_VERSIONS.has(manifest.formatVersion)) {
    throw new Error(
      `Unsupported chapter archive formatVersion (${manifest.formatVersion}); Trinqle requires formatVersion 2 or ${CHAPTER_ZIP_FORMAT_VERSION}.`
    )
  }

  const chapterStr = fileMap.get('chapter.json')
  const daysStr = fileMap.get('days.json')
  const answersStr = fileMap.get('answers.json')
  const librariesStr = fileMap.get('libraries.json')
  const cyclesStr = fileMap.get('cycles.json')
  const insightsStr = fileMap.get('insights.json')
  const stickersStr = fileMap.get('stickers.json')
  const qotdStr = fileMap.get('qotdEntries.json')
  const bookPicksStr = fileMap.get('bookPicks.json')
  const chapterFrozenStr = fileMap.get('chapterFrozen.json')

  if (!chapterStr || !daysStr || !answersStr) {
    throw new Error('Corrupted archive: missing essential JSON data files')
  }

  const chapterRaw = assertObjectRecord(JSON.parse(chapterStr), 'chapter.json')
  if (typeof chapterRaw.id !== 'string' || typeof chapterRaw.startDate !== 'string') {
    throw new Error('Invalid chapter record in archive')
  }
  const chapter = chapterRaw as unknown as Chapter
  const days = assertArrayRecords(JSON.parse(daysStr), 'days.json') as Day[]
  const answers = assertArrayRecords(JSON.parse(answersStr), 'answers.json') as Answer[]

  const existingChapter = await db.chapters.get(chapter.id)
  if (options?.conflictMode === 'skip' && existingChapter && !existingChapter.deletedAt) {
    return {
      chapter: existingChapter,
      daysCount: 0,
      answersCount: 0,
      skipped: true,
    }
  }

  // Validate and rehydrate chapterPhotos before touching DB
  const now = Date.now()
  const importedPhotos: ChapterPhoto[] = []
  if (manifest.photoMeta && manifest.photoMeta.length > 0) {
    for (const pm of manifest.photoMeta) {
      const bytes = binaryMap.get(pm.name)
      if (!bytes) continue
      validateImportedImageBinary(bytes, pm.mime, pm.name, MAX_IMPORT_IMAGE_BYTES)
      const blob = new Blob(
        [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
        { type: pm.mime }
      )
      importedPhotos.push({
        id: pm.id || `${chapter.id}_photo_${pm.order}`,
        chapterId: chapter.id,
        blob,
        order: pm.order,
        caption: pm.caption,
        isCover: pm.isCover,
        createdAt: pm.createdAt ?? now,
        updatedAt: pm.updatedAt ?? now,
      })
    }
  }

  const parsedLibraries = librariesStr
    ? assertObjectRecord(JSON.parse(librariesStr), 'libraries.json')
    : null
  const parsedCycles = cyclesStr
    ? (assertArrayRecords(JSON.parse(cyclesStr), 'cycles.json') as Cycle[])
    : null
  const parsedInsightsBundle = insightsStr
    ? (assertObjectRecord(JSON.parse(insightsStr), 'insights.json') as { runs?: Run[]; insights?: Insight[] })
    : null
  const parsedQotd = qotdStr
    ? (assertArrayRecords(JSON.parse(qotdStr), 'qotdEntries.json') as QotdEntry[])
    : null
  const parsedPicks = bookPicksStr
    ? (assertArrayRecords(JSON.parse(bookPicksStr), 'bookPicks.json') as BookPick[])
    : null
  const parsedFrozen =
    chapterFrozenStr && JSON.parse(chapterFrozenStr) !== null
      ? (assertObjectRecord(JSON.parse(chapterFrozenStr), 'chapterFrozen.json') as unknown as ChapterFrozen)
      : null

  const validatedStickers: Sticker[] = []
  if (stickersStr) {
    const importedStickers = assertArrayRecords(JSON.parse(stickersStr), 'stickers.json') as Array<
      Omit<Sticker, 'blob'> & { blob?: string; fileRef?: string }
    >
    for (const st of importedStickers) {
      let resolvedBlob: Blob | string | undefined = st.blob
      const isSvgSticker =
        st.mime?.toLowerCase().includes('svg') ||
        (typeof st.blob === 'string' && st.blob.trim().startsWith('<svg'))

      if (st.fileRef && binaryMap.has(st.fileRef)) {
        const b = binaryMap.get(st.fileRef)!
        const targetMime = (st.mime || mimeForFilename(st.fileRef)).toLowerCase()
        if (targetMime.includes('svg')) {
          const decoded = new TextDecoder().decode(b)
          const san = sanitizeSvg(decoded)
          if (!san.valid) {
            throw new Error(`Invalid SVG sticker in archive (${st.name}): ${san.error}`)
          }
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
        if (!san.valid) {
          throw new Error(`Unsafe SVG sticker rejected on import (${st.name}): ${san.error}`)
        }
        resolvedBlob = san.cleanSvg
      }
      const { fileRef: _ignored, ...clean } = st
      validatedStickers.push({ ...clean, blob: resolvedBlob })
    }
  }

  const restoredChapter: Chapter =
    manifest.kind === 'chapter' || parsedFrozen !== null
      ? {
          ...chapter,
          status: 'closed',
          endDate: chapter.endDate || chapter.plannedEndDate,
        }
      : chapter

  await db.runBypassingClosedGuard(() =>
    db.transaction(
      'rw',
      [
        db.chapters,
        db.days,
        db.answers,
        db.libraries,
        db.items,
        db.answerLinks,
        db.cycles,
        db.runs,
        db.insights,
        db.stickers,
        db.qotdEntries,
        db.bookPicks,
        db.chapterPhotos,
        db.chapterFrozen,
      ],
      async () => {
        await db.chapters.put(restoredChapter)

        const itemIdRemap = new Map<string, string>()
        if (parsedLibraries) {
          const libData = parsedLibraries as {
            libraries?: Array<{ id: string; name: string; createdAt: number; updatedAt: number }>
            items?: Array<{ id: string; libraryId: string; name: string; createdAt: number; updatedAt: number }>
            answerLinks?: Array<{ id: string; answerId: string; date: string; libraryId: string; itemId: string; createdAt: number; updatedAt: number }>
          }
          if (libData.libraries) {
            for (const l of libData.libraries) {
              const existing = await db.libraries.get(l.id)
              if (!existing) await db.libraries.put(l)
            }
          }
          if (libData.items) {
            const currentItems = await db.items.toArray()
            for (const it of libData.items) {
              const existingById = currentItems.find((c) => c.id === it.id)
              if (existingById) continue
              const existingByName = currentItems.find(
                (c) =>
                  c.libraryId === it.libraryId &&
                  c.name.trim().toLowerCase() === String(it.name).trim().toLowerCase()
              )
              if (existingByName) {
                itemIdRemap.set(it.id, existingByName.id)
              } else {
                await db.items.put(it)
              }
            }
          }
          if (libData.answerLinks) {
            const links = libData.answerLinks.map((lnk) => ({
              ...lnk,
              itemId: itemIdRemap.get(lnk.itemId) || lnk.itemId,
            }))
            await db.answerLinks.bulkPut(links)
          }
        }

        if (days.length > 0) {
          const remappedDays =
            itemIdRemap.size > 0
              ? days.map((d) =>
                  d.wordItemId && itemIdRemap.has(d.wordItemId)
                    ? { ...d, wordItemId: itemIdRemap.get(d.wordItemId) }
                    : d
                )
              : days
          await db.days.bulkPut(remappedDays)
        }
        if (answers.length > 0) {
          const remappedAnswers =
            itemIdRemap.size > 0
              ? answers.map((ans) => {
                  if (typeof ans.value === 'string' && itemIdRemap.has(ans.value)) {
                    return { ...ans, value: itemIdRemap.get(ans.value)! }
                  }
                  if (
                    Array.isArray(ans.value) &&
                    ans.value.some((v) => typeof v === 'string' && itemIdRemap.has(v))
                  ) {
                    return {
                      ...ans,
                      value: ans.value.map((v) =>
                        typeof v === 'string' ? itemIdRemap.get(v) || v : v
                      ),
                    }
                  }
                  return ans
                })
              : answers
          await db.answers.bulkPut(remappedAnswers)
        }

        if (parsedCycles && parsedCycles.length > 0) {
          await db.cycles.bulkPut(parsedCycles)
        }
        if (parsedInsightsBundle) {
          if (parsedInsightsBundle.runs && parsedInsightsBundle.runs.length > 0) {
            await db.runs.bulkPut(parsedInsightsBundle.runs)
          }
          if (parsedInsightsBundle.insights && parsedInsightsBundle.insights.length > 0) {
            await db.insights.bulkPut(parsedInsightsBundle.insights)
          }
        }
        if (validatedStickers.length > 0) {
          await db.stickers.bulkPut(validatedStickers)
        }
        if (parsedQotd && parsedQotd.length > 0) {
          await db.qotdEntries.bulkPut(parsedQotd)
        }
        if (parsedPicks && parsedPicks.length > 0) {
          await db.bookPicks.bulkPut(parsedPicks)
        }
        if (importedPhotos.length > 0) {
          await db.chapterPhotos.where('chapterId').equals(chapter.id).delete()
          await db.chapterPhotos.bulkPut(importedPhotos)
        }
        if (parsedFrozen) {
          await db.chapterFrozen.put(parsedFrozen)
        }
      }
    )
  )

  return {
    chapter: restoredChapter,
    daysCount: days.length,
    answersCount: answers.length,
  }
}

/**
 * Exports all data as two comprehensive CSV tables.
 */
export async function exportCSVData(
  db: TrinqleDB = defaultDb
): Promise<{ wideCSV: string; sessionsCSV: string }> {
  const days = await db.days.filter((d) => !d.deletedAt).toArray()
  const answers = await db.answers.filter((a) => !a.deletedAt).toArray()
  const questions = await db.questions.filter((q) => !q.deletedAt).toArray()
  const parts = await db.parts.filter((p) => !p.deletedAt).toArray()

  const dailyTable = buildDailyMetricsTable(days, answers, questions, parts)
  const dayMap = new Map(days.map((d) => [d.date, d]))

  const metricKeys = dailyTable.metrics.map((m) => m.key)
  const wideHeaders = [
    'Date',
    'ChapterId',
    'DayTitle',
    'DayRating',
    'WordItemId',
    'ColorKey',
    ...metricKeys,
  ]

  const wideRows: string[] = [wideHeaders.join(',')]
  const csvDate = (date: string) => `"${formatDateForUser(date).replace(/"/g, '""')}"`

  for (const row of dailyTable.rows) {
    const day = dayMap.get(row.date)
    const safeTitle = (row.dayTitle || '').replace(/"/g, '""')
    const cols = [
      csvDate(row.date),
      row.chapterId || '',
      `"${safeTitle}"`,
      row.dayRating ?? '',
      day?.wordItemId ?? '',
      day?.colorKey ?? '',
    ]

    for (const k of metricKeys) {
      const val = row.values[k]
      cols.push(val === null || val === undefined ? '' : String(val))
    }

    wideRows.push(cols.join(','))
  }

  const sessionsHeaders = [
    'Date',
    'QuestionId',
    'PartId',
    'Instance',
    'StartTime',
    'EndTime',
    'CrossesMidnight',
    'DurationMinutes',
    'TextOrValue',
  ]
  const sessionsRows: string[] = [sessionsHeaders.join(',')]

  for (const ans of answers) {
    if (ans.value && typeof ans.value === 'object' && 'start' in ans.value) {
      const tr = ans.value as { start?: string; end?: string; crossesMidnight?: boolean }
      const durationMin =
        tr.start && tr.end
          ? calculateTimeRangeMinutes({
              start: tr.start,
              end: tr.end,
              crossesMidnight: Boolean(tr.crossesMidnight),
            })
          : ''
      sessionsRows.push(
        [
          csvDate(ans.date),
          ans.questionId,
          ans.partId,
          ans.instance,
          tr.start || '',
          tr.end || '',
          tr.crossesMidnight ? 'true' : 'false',
          String(durationMin),
          '',
        ].join(',')
      )
    }
  }

  return {
    wideCSV: wideRows.join('\n'),
    sessionsCSV: sessionsRows.join('\n'),
  }
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persist) {
    return await navigator.storage.persist()
  }
  return false
}

export async function isStoragePersisted(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.storage && navigator.storage.persisted) {
    return await navigator.storage.persisted()
  }
  return false
}
