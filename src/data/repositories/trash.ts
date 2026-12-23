import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import { MediaRepository } from './MediaRepository'
import { getDefaultMediaFileAdapter, hardDeleteMedia, type MediaFileAdapter } from '../../core/media'

export interface TrashSummary {
  deletedCaptures: number
  deletedEntries: number
  unreferencedMedia: number
  unreferencedMediaBytes: number
  totalItems: number
}

export async function getTrashSummary(db: TrinqleDB = defaultDb): Promise<TrashSummary> {
  const [deletedCaptures, deletedEntries, mediaAll, refIds] = await Promise.all([
    db.captures.filter((c) => Boolean(c.deletedAt)).count(),
    db.entries.filter((e) => Boolean(e.deletedAt)).count(),
    db.media.toArray(),
    new MediaRepository(db).getReferencedMediaIds(),
  ])

  const orphanMedia = mediaAll.filter((m) => !refIds.has(m.id))
  const unreferencedMediaBytes = orphanMedia.reduce((sum, m) => sum + Math.max(0, m.bytes || 0), 0)

  return {
    deletedCaptures,
    deletedEntries,
    unreferencedMedia: orphanMedia.length,
    unreferencedMediaBytes,
    totalItems: deletedCaptures + deletedEntries + orphanMedia.length,
  }
}

/**
 * Permanently deletes soft-deleted captures, entries, answers, and links,
 * then removes any media records and binary files no longer referenced by live data.
 */
export async function emptyTrash(
  options: { db?: TrinqleDB; fileAdapter?: MediaFileAdapter } = {}
): Promise<{
  purgedCaptures: number
  purgedEntries: number
  purgedMedia: number
}> {
  const db = options.db ?? defaultDb
  const fileAdapter = options.fileAdapter ?? getDefaultMediaFileAdapter()

  let purgedCaptures = 0
  let purgedEntries = 0

  await db.runBypassingClosedGuard(async () => {
    await db.transaction(
      'rw',
      [
        db.captures,
        db.captureLinks,
        db.entries,
        db.answers,
        db.answerLinks,
        db.entryLinks,
        db.spans,
        db.chapters,
      ],
      async () => {
        const delCaps = await db.captures.filter((c) => Boolean(c.deletedAt)).toArray()
        const delCapLinks = await db.captureLinks.filter((l) => Boolean(l.deletedAt)).toArray()
        const delEntries = await db.entries.filter((e) => Boolean(e.deletedAt)).toArray()
        const delAnswers = await db.answers.filter((a) => Boolean(a.deletedAt)).toArray()
        const delALinks = await db.answerLinks.filter((l) => Boolean(l.deletedAt)).toArray()
        const delELinks = await db.entryLinks.filter((l) => Boolean(l.deletedAt)).toArray()
        const delSpans = await db.spans.filter((s) => Boolean(s.deletedAt)).toArray()

        purgedCaptures = delCaps.length
        purgedEntries = delEntries.length

        if (delCapLinks.length > 0) await db.captureLinks.bulkDelete(delCapLinks.map((x) => x.id))
        if (delCaps.length > 0) await db.captures.bulkDelete(delCaps.map((x) => x.id))
        if (delALinks.length > 0) await db.answerLinks.bulkDelete(delALinks.map((x) => x.id))
        if (delAnswers.length > 0) await db.answers.bulkDelete(delAnswers.map((x) => x.id))
        if (delELinks.length > 0) await db.entryLinks.bulkDelete(delELinks.map((x) => x.id))
        if (delSpans.length > 0) await db.spans.bulkDelete(delSpans.map((x) => x.id))
        if (delEntries.length > 0) await db.entries.bulkDelete(delEntries.map((x) => x.id))
      }
    )
  })

  const mediaRepo = new MediaRepository(db)
  const [allMedia, referenced] = await Promise.all([
    db.media.toArray(),
    mediaRepo.getReferencedMediaIds(),
  ])

  let purgedMedia = 0
  for (const m of allMedia) {
    if (!referenced.has(m.id)) {
      await hardDeleteMedia(m.id, { db, fileAdapter })
      purgedMedia += 1
    }
  }

  return { purgedCaptures, purgedEntries, purgedMedia }
}
