import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import { ChapterRepository } from '../data/repositories/ChapterRepository'
import { isChapterFrozenV4 } from './freezeV4'
import { createZipArchive } from './zip'

export const CHAPTER_ZIP_V3_FORMAT = 'trinqle-chapter' as const
export const CHAPTER_ZIP_V3_VERSION = 3 as const

export interface ChapterZipExportResult {
  filename: string
  blob: Blob
  bytes: Uint8Array
}

function sanitizeFilename(raw: string): string {
  return (
    raw
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'chapter'
  )
}

function extFromMime(mime: string | undefined): string {
  if (!mime) return 'jpg'
  if (mime.includes('png')) return 'png'
  if (mime.includes('webp')) return 'webp'
  if (mime.includes('svg')) return 'svg'
  return 'jpg'
}

export async function exportChapterZipV3(
  chapterId: string,
  db: TrinqleDB = defaultDb
): Promise<ChapterZipExportResult> {
  const chRepo = new ChapterRepository(db)
  const chapter = await chRepo.getChapterById(chapterId)
  if (!chapter) {
    throw new Error(`Chapter ${chapterId} not found`)
  }
  const frozen = await db.chapterFrozen.get(chapterId)
  if (!frozen) {
    throw new Error('Chapter must be closed or frozen before exporting a Chapter ZIP.')
  }
  const photos = await chRepo.getChapterPhotos(chapterId)
  const endDate = chapter.endDate || chapter.plannedEndDate
  const days = await db.days
    .filter((d) => !d.deletedAt && !d.practice && d.date >= chapter.startDate && d.date <= endDate)
    .toArray()

  const manifest = {
    format: CHAPTER_ZIP_V3_FORMAT,
    formatVersion: CHAPTER_ZIP_V3_VERSION,
    schemaVersion: frozen.schemaVersion,
    chapterId: chapter.id,
    title: chapter.title || 'Chapter',
    exportedAt: Date.now(),
  }

  const files: Array<{ name: string; content: string | Uint8Array }> = [
    { name: 'manifest.json', content: JSON.stringify(manifest) },
    { name: 'chapter.json', content: JSON.stringify(chapter) },
    { name: 'chapterFrozen.json', content: JSON.stringify(frozen) },
    { name: 'days.json', content: JSON.stringify(days) },
  ]

  if (isChapterFrozenV4(frozen)) {
    files.push(
      { name: 'entries.json', content: JSON.stringify(frozen.entries) },
      { name: 'answers.json', content: JSON.stringify(frozen.answers) },
      { name: 'entryLinks.json', content: JSON.stringify(frozen.entryLinks) },
      { name: 'spans.json', content: JSON.stringify(frozen.spans) },
      { name: 'captures.json', content: JSON.stringify(frozen.captures) },
      { name: 'facts.json', content: JSON.stringify(frozen.facts) }
    )
  }

  if (photos.length > 0) {
    const metaList: Array<Record<string, unknown>> = []
    for (let i = 0; i < photos.length; i++) {
      const p = photos[i]
      const ext = extFromMime(p.blob.type)
      const path = `photos/${p.id}.${ext}`
      let photoBytes: Uint8Array | null = null
      try {
        if (typeof p.blob.arrayBuffer === 'function') {
          photoBytes = new Uint8Array(await p.blob.arrayBuffer())
        }
      } catch {
        photoBytes = null
      }
      if (photoBytes && photoBytes.byteLength > 0) {
        files.push({ name: path, content: photoBytes })
        metaList.push({
          id: p.id,
          chapterId: p.chapterId,
          path,
          mime: p.blob.type || 'image/jpeg',
          order: p.order,
          caption: p.caption,
          isCover: p.isCover,
          createdAt: p.createdAt,
          updatedAt: p.updatedAt,
        })
      }
    }
    files.push({ name: 'chapterPhotos.json', content: JSON.stringify(metaList) })
  }

  const bytes = createZipArchive(files)
  const buffer = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer
  const blob = new Blob([buffer], { type: 'application/zip' })
  const filename = `${sanitizeFilename(chapter.title || 'chapter')}_v3_chapter.zip`
  return { filename, blob, bytes }
}
