import type { TrinqleDB } from '../../data/db'
import { db as defaultDb } from '../../data/db'
import { MediaRepository } from '../../data/repositories/MediaRepository'
import type { MediaKind, MediaRecord, MediaSource } from '../../data/types'
import { generateUUIDv7 } from '../ids'
import { compressPhoto } from '../photoCompression'
import { getDefaultMediaFileAdapter, type MediaFileAdapter } from './mediaFileStore'

export const MEDIA_THUMB_MAX_SIDE = 320
export const MEDIA_THUMB_QUALITY = 0.72

export function extensionForMediaKindAndMime(kind: MediaKind, mime?: string): string {
  const lower = (mime || '').toLowerCase()
  if (kind === 'photo') {
    if (lower.includes('png')) return 'png'
    if (lower.includes('webp')) return 'webp'
    return 'jpg'
  }
  if (kind === 'video') {
    if (lower.includes('mp4')) return 'mp4'
    return 'webm'
  }
  if (lower.includes('mp4') || lower.includes('m4a')) return 'm4a'
  if (lower.includes('ogg')) return 'ogg'
  return 'webm'
}

export async function generateThumbnailBlob(blob: Blob): Promise<Blob | undefined> {
  if (typeof document === 'undefined') return undefined
  try {
    const res = await Promise.race([
      compressPhoto(blob, MEDIA_THUMB_MAX_SIDE, MEDIA_THUMB_QUALITY),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ])
    return res ? res.blob : undefined
  } catch {
    return undefined
  }
}

export interface SaveMediaParams {
  id?: string
  kind: MediaKind
  blob: Blob
  thumbBlob?: Blob
  mime?: string
  durationSec?: number
  width?: number
  height?: number
  takenAt?: number
  source: MediaSource
  caption?: string
}

export interface MediaContext {
  db?: TrinqleDB
  fileAdapter?: MediaFileAdapter
}

const activeObjectUrls = new Set<string>()

/**
 * Saves media bytes outside Dexie via `fileAdapter` first, then persists the
 * metadata row in `db.media` (cleaning up written files if metadata persistence fails).
 */
export async function saveMedia(
  params: SaveMediaParams,
  ctx: MediaContext = {}
): Promise<MediaRecord> {
  const db = ctx.db ?? defaultDb
  const fileAdapter = ctx.fileAdapter ?? getDefaultMediaFileAdapter()
  const now = params.takenAt ?? Date.now()
  const id = params.id || generateUUIDv7(now)
  const mime =
    params.mime ||
    params.blob.type ||
    (params.kind === 'photo' ? 'image/jpeg' : params.kind === 'video' ? 'video/webm' : 'audio/webm')
  const ext = extensionForMediaKindAndMime(params.kind, mime)
  const path = `media/${id}.${ext}`

  let thumbBlob = params.thumbBlob
  if (!thumbBlob && params.kind === 'photo') {
    thumbBlob = await generateThumbnailBlob(params.blob)
  }
  await fileAdapter.writeFile(path, params.blob)
  let thumbPath: string | undefined
  if (thumbBlob) {
    const candidateThumbPath = `media/thumbs/${id}.jpg`
    try {
      await fileAdapter.writeFile(candidateThumbPath, thumbBlob)
      thumbPath = candidateThumbPath
    } catch {
      // Leave thumbPath undefined so readers cleanly fall back to full media
    }
  }

  const record: MediaRecord = {
    id,
    kind: params.kind,
    mime,
    bytes: params.blob.size,
    durationSec: params.durationSec,
    width: params.width,
    height: params.height,
    path,
    thumbPath,
    takenAt: now,
    source: params.source,
    caption: params.caption?.trim() || undefined,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  }

  try {
    await new MediaRepository(db).putRecord(record)
    return record
  } catch (err) {
    await fileAdapter.deleteFile(path).catch(() => {})
    if (thumbPath) await fileAdapter.deleteFile(thumbPath).catch(() => {})
    throw err
  }
}

export async function readMediaBlob(
  mediaIdOrPath: string,
  ctx: MediaContext & { preferThumb?: boolean } = {}
): Promise<Blob | null> {
  const db = ctx.db ?? defaultDb
  const fileAdapter = ctx.fileAdapter ?? getDefaultMediaFileAdapter()
  if (mediaIdOrPath.startsWith('media/')) {
    return fileAdapter.readFile(mediaIdOrPath)
  }
  const rec = await db.media.get(mediaIdOrPath)
  if (!rec) return null
  if (ctx.preferThumb && rec.thumbPath) {
    const thumb = await fileAdapter.readFile(rec.thumbPath)
    if (thumb) return thumb
  }
  return fileAdapter.readFile(rec.path)
}

/**
 * Loads a MediaRecord (or path) and creates a browser `blob:` URL.
 * Always pair with `revokeMediaUrl(url)` on unmount/cleanup.
 */
export async function getMediaUrl(
  mediaIdOrPath: string,
  ctx: MediaContext & { preferThumb?: boolean } = {}
): Promise<string | null> {
  if (typeof URL === 'undefined' || typeof URL.createObjectURL !== 'function') {
    return null
  }
  const blob = await readMediaBlob(mediaIdOrPath, ctx)
  if (!blob) return null
  const url = URL.createObjectURL(blob)
  activeObjectUrls.add(url)
  return url
}

export function revokeMediaUrl(url: string | null | undefined): void {
  if (!url) return
  activeObjectUrls.delete(url)
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    try {
      URL.revokeObjectURL(url)
    } catch {
      // Ignore cleanup errors
    }
  }
}

export function revokeAllTrackedMediaUrls(): void {
  for (const url of Array.from(activeObjectUrls)) {
    revokeMediaUrl(url)
  }
}

/**
 * Hard-deletes a media record and its binary file + thumbnail immediately.
 */
export async function hardDeleteMedia(mediaId: string, ctx: MediaContext = {}): Promise<void> {
  const db = ctx.db ?? defaultDb
  const fileAdapter = ctx.fileAdapter ?? getDefaultMediaFileAdapter()
  const rec = await db.media.get(mediaId)
  if (rec) {
    await fileAdapter.deleteFile(rec.path).catch(() => {})
    if (rec.thumbPath) {
      await fileAdapter.deleteFile(rec.thumbPath).catch(() => {})
    }
  }
  await new MediaRepository(db).hardDeleteRecord(mediaId)
}

/**
 * Soft-deletes (or hard-deletes) a media item ONLY when zero live captures, answers,
 * or chapter photos still reference it.
 */
export async function deleteMedia(
  mediaId: string,
  options: MediaContext & { hard?: boolean } = {}
): Promise<{ deleted: boolean; stillReferenced: boolean }> {
  const db = options.db ?? defaultDb
  const repo = new MediaRepository(db)
  if (await repo.isMediaReferenced(mediaId)) {
    return { deleted: false, stillReferenced: true }
  }
  if (options.hard) {
    await hardDeleteMedia(mediaId, options)
  } else {
    await repo.softDeleteRecord(mediaId)
  }
  return { deleted: true, stillReferenced: false }
}

/**
 * Returns byte usage totals broken down by media kind (`photo`, `video`, `audio`).
 */
export async function usage(ctx: Pick<MediaContext, 'db'> = {}): Promise<{
  totalBytes: number
  byKind: Record<MediaKind, { bytes: number; count: number }>
}> {
  return new MediaRepository(ctx.db ?? defaultDb).getUsageStats()
}

export interface MediaOrphanReport {
  missingFiles: Array<{ mediaId: string; path: string; kind: MediaKind }>
  unreferencedRecords: Array<{ mediaId: string; path: string; bytes: number }>
  untrackedFiles: string[]
}

/**
 * Detects missing files for DB media records, unreferenced DB media records,
 * and untracked files present in the file store.
 */
export async function detectOrphanMedia(ctx: MediaContext = {}): Promise<MediaOrphanReport> {
  const db = ctx.db ?? defaultDb
  const fileAdapter = ctx.fileAdapter ?? getDefaultMediaFileAdapter()
  const repo = new MediaRepository(db)

  const [allRecords, referencedIds, diskPaths] = await Promise.all([
    repo.listAll(),
    repo.getReferencedMediaIds(),
    fileAdapter.listPaths(),
  ])

  const diskSet = new Set(diskPaths)
  const expectedPaths = new Set<string>()
  const missingFiles: MediaOrphanReport['missingFiles'] = []
  const unreferencedRecords: MediaOrphanReport['unreferencedRecords'] = []

  for (const rec of allRecords) {
    expectedPaths.add(rec.path)
    if (rec.thumbPath) expectedPaths.add(rec.thumbPath)
    const existsOnStore = diskSet.has(rec.path) || (await fileAdapter.exists(rec.path))
    if (!existsOnStore) {
      missingFiles.push({ mediaId: rec.id, path: rec.path, kind: rec.kind })
    }
    if (!referencedIds.has(rec.id)) {
      unreferencedRecords.push({ mediaId: rec.id, path: rec.path, bytes: rec.bytes })
    }
  }

  const allDbPaths = new Set<string>()
  const everyRow = await repo.listAll({ includeDeleted: true })
  for (const rec of everyRow) {
    allDbPaths.add(rec.path)
    if (rec.thumbPath) allDbPaths.add(rec.thumbPath)
  }

  const untrackedFiles = diskPaths.filter((p) => !allDbPaths.has(p))

  return { missingFiles, unreferencedRecords, untrackedFiles }
}
