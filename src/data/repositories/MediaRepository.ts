import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type { AnswerValue, MediaAnswerValue, MediaKind, MediaRecord } from '../types'

function extractMediaIds(val: AnswerValue | undefined): string[] {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return []
  if ('mediaIds' in val && Array.isArray((val as MediaAnswerValue).mediaIds)) {
    return (val as MediaAnswerValue).mediaIds.filter((id) => typeof id === 'string' && id.length > 0)
  }
  return []
}

function collectDraftNodeMediaIds(node: unknown, refs: Set<string>): void {
  if (!node || typeof node !== 'object') return
  const candidate = node as {
    deleted?: unknown
    answers?: Record<string, AnswerValue>
    children?: unknown[]
  }
  if (candidate.deleted === true) return
  if (candidate.answers && typeof candidate.answers === 'object') {
    for (const ansVal of Object.values(candidate.answers)) {
      for (const mId of extractMediaIds(ansVal)) refs.add(mId)
    }
  }
  if (Array.isArray(candidate.children)) {
    for (const child of candidate.children) {
      collectDraftNodeMediaIds(child, refs)
    }
  }
}

export class MediaRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  async getById(id: string): Promise<MediaRecord | undefined> {
    const rec = await this.db.media.get(id)
    return rec && !rec.deletedAt ? rec : undefined
  }

  async getByIds(ids: string[]): Promise<MediaRecord[]> {
    if (ids.length === 0) return []
    const recs = await this.db.media.bulkGet(ids)
    return recs.filter((r): r is MediaRecord => Boolean(r && !r.deletedAt))
  }

  async listAll(options: { includeDeleted?: boolean } = {}): Promise<MediaRecord[]> {
    const all = await this.db.media.orderBy('takenAt').reverse().toArray()
    return options.includeDeleted ? all : all.filter((m) => !m.deletedAt)
  }

  async putRecord(record: MediaRecord): Promise<MediaRecord> {
    await this.db.media.put(record)
    return record
  }

  async updateCaption(mediaId: string, caption: string | undefined): Promise<MediaRecord | undefined> {
    const existing = await this.getById(mediaId)
    if (!existing) return undefined
    const updated: MediaRecord = {
      ...existing,
      caption: caption?.trim() || undefined,
      updatedAt: Date.now(),
    }
    await this.db.media.put(updated)
    return updated
  }

  async softDeleteRecord(mediaId: string): Promise<void> {
    const existing = await this.db.media.get(mediaId)
    if (!existing || existing.deletedAt) return
    const now = Date.now()
    await this.db.media.update(mediaId, { deletedAt: now, updatedAt: now })
  }

  async hardDeleteRecord(mediaId: string): Promise<void> {
    await this.db.media.delete(mediaId)
  }

  /**
   * Collects every MediaRecord ID still referenced by captures, answers, drafts, or frozen storybooks.
   * By default includes soft-deleted Trash captures/answers so `deleteMedia()` and Health cleanup
   * never destroy media before Trash is explicitly emptied.
   */
  async getReferencedMediaIds(options: { includeDeleted?: boolean } = {}): Promise<Set<string>> {
    const includeDeleted = options.includeDeleted ?? true
    const [captures, answers, drafts, frozenChapters] = await Promise.all([
      this.db.captures
        .filter((c) => Boolean(c.mediaId) && (includeDeleted || !c.deletedAt))
        .toArray(),
      this.db.answers
        .filter((a) => includeDeleted || !a.deletedAt)
        .toArray(),
      this.db.drafts.toArray(),
      this.db.chapterFrozen.toArray(),
    ])
    const refs = new Set<string>()
    for (const c of captures) {
      if (c.mediaId) refs.add(c.mediaId)
    }
    for (const a of answers) {
      for (const mId of extractMediaIds(a.value)) refs.add(mId)
    }
    for (const d of drafts) {
      for (const ent of d.entries ?? []) {
        if (ent.deleted || !ent.answers) continue
        for (const ansVal of Object.values(ent.answers)) {
          for (const mId of extractMediaIds(ansVal)) refs.add(mId)
        }
      }
      if (d.entryDraft?.node) {
        collectDraftNodeMediaIds(d.entryDraft.node, refs)
      }
    }
    for (const frozen of frozenChapters) {
      const rec = frozen as unknown as {
        mediaRefs?: Array<{ id?: unknown }>
        captures?: Array<{ mediaId?: unknown; deletedAt?: unknown }>
        answers?: Array<{ value?: AnswerValue; deletedAt?: unknown }>
      }
      if (Array.isArray(rec.mediaRefs)) {
        for (const mr of rec.mediaRefs) {
          if (typeof mr?.id === 'string' && mr.id.length > 0) refs.add(mr.id)
        }
      }
      if (Array.isArray(rec.captures)) {
        for (const cap of rec.captures) {
          if (!cap?.deletedAt && typeof cap?.mediaId === 'string' && cap.mediaId.length > 0) {
            refs.add(cap.mediaId)
          }
        }
      }
      if (Array.isArray(rec.answers)) {
        for (const ans of rec.answers) {
          if (!ans?.deletedAt) {
            for (const mId of extractMediaIds(ans?.value)) refs.add(mId)
          }
        }
      }
    }
    return refs
  }

  async isMediaReferenced(mediaId: string): Promise<boolean> {
    const refs = await this.getReferencedMediaIds()
    return refs.has(mediaId)
  }

  async getUsageStats(): Promise<{
    totalBytes: number
    byKind: Record<MediaKind, { bytes: number; count: number }>
  }> {
    const live = await this.listAll()
    const byKind: Record<MediaKind, { bytes: number; count: number }> = {
      photo: { bytes: 0, count: 0 },
      video: { bytes: 0, count: 0 },
      audio: { bytes: 0, count: 0 },
    }
    let totalBytes = 0
    for (const rec of live) {
      const b = Math.max(0, rec.bytes || 0)
      totalBytes += b
      byKind[rec.kind].bytes += b
      byKind[rec.kind].count += 1
    }
    return { totalBytes, byKind }
  }
}
