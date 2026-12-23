import { db as defaultDb, type TrinqleDB } from '../data/db'
import { isStoragePersisted } from '../data/db'
import { MediaRepository } from '../data/repositories'
import { getBackupStatus, type BackupStatusInfo } from './backupV5'
import { detectOrphanMedia, getDefaultMediaFileAdapter, hardDeleteMedia, type MediaFileAdapter } from './media'
import { createSafetySnapshot, defaultSnapshotsDb, type SnapshotsDB } from './snapshots'

export interface HealthIssueItem {
  id: string
  category:
    | 'orphan_entry'
    | 'orphan_answer'
    | 'orphan_link'
    | 'missing_media_file'
    | 'unreferenced_media'
    | 'untracked_media_file'
    | 'invalid_value'
    | 'duplicate_record'
  label: string
  detail: string
}

export interface DataHealthReport {
  checkedAt: number
  isPersisted: boolean
  backupStatus: BackupStatusInfo
  storageEstimate: {
    usageBytes: number | null
    quotaBytes: number | null
    totalRecords: number
  }
  mediaUsage: {
    totalBytes: number
    photoBytes: number
    videoBytes: number
    audioBytes: number
  }
  issues: HealthIssueItem[]
  orphanEntryIds: string[]
  orphanAnswerIds: string[]
  orphanAnswerLinkIds: string[]
  orphanCaptureLinkIds: string[]
  orphanEntryLinkIds: string[]
  orphanSpanIds: string[]
  missingMediaIds: string[]
  unreferencedMediaIds: string[]
  untrackedMediaPaths: string[]
  totalIssues: number
}

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/

export async function runDataHealthCheck(
  options: { db?: TrinqleDB; fileAdapter?: MediaFileAdapter } = {}
): Promise<DataHealthReport> {
  const db = options.db ?? defaultDb
  const fileAdapter = options.fileAdapter ?? getDefaultMediaFileAdapter()

  const [
    persisted,
    backupStatus,
    mediaStats,
    mediaOrphans,
    trinkets,
    qubits,
    entries,
    answers,
    answerLinks,
    captures,
    captureLinks,
    entryLinks,
    spans,
    days,
  ] = await Promise.all([
    isStoragePersisted(),
    getBackupStatus(db),
    new MediaRepository(db).getUsageStats(),
    detectOrphanMedia({ db, fileAdapter }),
    db.trinkets.toArray(),
    db.qubits.toArray(),
    db.entries.toArray(),
    db.answers.toArray(),
    db.answerLinks.toArray(),
    db.captures.toArray(),
    db.captureLinks.toArray(),
    db.entryLinks.toArray(),
    db.spans.toArray(),
    db.days.toArray(),
  ])

  let usageBytes: number | null = null
  let quotaBytes: number | null = null
  if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
    try {
      const est = await navigator.storage.estimate()
      usageBytes = typeof est.usage === 'number' ? est.usage : null
      quotaBytes = typeof est.quota === 'number' ? est.quota : null
    } catch {
      // Ignore quota API errors
    }
  }

  const trinketIds = new Set(trinkets.map((t) => t.id))
  const qubitIds = new Set(qubits.map((q) => q.id))
  const liveEntryIds = new Set(entries.filter((e) => !e.deletedAt).map((e) => e.id))
  const liveAnswerIds = new Set(answers.filter((a) => !a.deletedAt).map((a) => a.id))
  const liveCaptureIds = new Set(captures.filter((c) => !c.deletedAt).map((c) => c.id))

  const issues: HealthIssueItem[] = []
  const orphanEntryIds: string[] = []
  const orphanAnswerIds: string[] = []
  const orphanAnswerLinkIds: string[] = []
  const orphanCaptureLinkIds: string[] = []
  const orphanEntryLinkIds: string[] = []
  const orphanSpanIds: string[] = []

  for (const e of entries) {
    if (e.deletedAt) continue
    if (!trinketIds.has(e.trinketId) || (e.parentEntryId && !liveEntryIds.has(e.parentEntryId))) {
      orphanEntryIds.push(e.id)
      issues.push({
        id: `entry:${e.id}`,
        category: 'orphan_entry',
        label: `Orphaned entry (${e.date})`,
        detail: !trinketIds.has(e.trinketId) ? 'Missing trinket' : 'Missing parent entry',
      })
    }
    if (!DATE_RE.test(e.date)) {
      issues.push({
        id: `val_entry:${e.id}`,
        category: 'invalid_value',
        label: `Invalid entry date (${e.id})`,
        detail: String(e.date),
      })
    }
  }

  for (const a of answers) {
    if (a.deletedAt) continue
    if (!liveEntryIds.has(a.entryId) || !qubitIds.has(a.qubitId)) {
      orphanAnswerIds.push(a.id)
      issues.push({
        id: `ans:${a.id}`,
        category: 'orphan_answer',
        label: `Orphaned answer (${a.date})`,
        detail: !liveEntryIds.has(a.entryId) ? 'Missing parent entry' : 'Missing qubit',
      })
    }
  }

  for (const l of answerLinks) {
    if (l.deletedAt) continue
    if (!liveAnswerIds.has(l.answerId)) {
      orphanAnswerLinkIds.push(l.id)
      issues.push({
        id: `alink:${l.id}`,
        category: 'orphan_link',
        label: `Orphaned answer link (${l.date})`,
        detail: 'References missing answer',
      })
    }
  }

  for (const l of captureLinks) {
    if (l.deletedAt) continue
    if (!liveCaptureIds.has(l.captureId) || !liveEntryIds.has(l.entryId)) {
      orphanCaptureLinkIds.push(l.id)
      issues.push({
        id: `clink:${l.id}`,
        category: 'orphan_link',
        label: 'Orphaned capture link',
        detail: !liveCaptureIds.has(l.captureId) ? 'Missing capture' : 'Missing entry',
      })
    }
  }

  for (const l of entryLinks) {
    if (l.deletedAt) continue
    if (!liveEntryIds.has(l.fromEntryId) || !liveEntryIds.has(l.toEntryId)) {
      orphanEntryLinkIds.push(l.id)
      issues.push({
        id: `elink:${l.id}`,
        category: 'orphan_link',
        label: 'Orphaned entry link',
        detail: 'References deleted or missing entry',
      })
    }
  }

  for (const sp of spans) {
    if (sp.deletedAt) continue
    const missingParent =
      (sp.sourceType === 'answer' && !liveAnswerIds.has(sp.sourceId)) ||
      (sp.sourceType === 'entryLabel' && !liveEntryIds.has(sp.sourceId)) ||
      ((sp.sourceType === 'capture' || sp.sourceType === 'captureTranscript') &&
        !liveCaptureIds.has(sp.sourceId))
    if (missingParent) {
      orphanSpanIds.push(sp.id)
      issues.push({
        id: `span:${sp.id}`,
        category: 'orphan_link',
        label: `Orphaned tag span (${sp.date})`,
        detail: `References missing ${sp.sourceType}`,
      })
    }
  }

  for (const d of days) {
    if (d.deletedAt) continue
    if (d.dayRating !== undefined && (d.dayRating < 1 || d.dayRating > 5)) {
      issues.push({
        id: `day:${d.date}`,
        category: 'invalid_value',
        label: `Invalid day rating (${d.date})`,
        detail: String(d.dayRating),
      })
    }
  }

  const missingMediaIds = mediaOrphans.missingFiles.map((m) => m.mediaId)
  for (const m of mediaOrphans.missingFiles) {
    issues.push({
      id: `media_missing:${m.mediaId}`,
      category: 'missing_media_file',
      label: `Missing ${m.kind} file on disk`,
      detail: m.path,
    })
  }

  const unreferencedMediaIds = mediaOrphans.unreferencedRecords.map((m) => m.mediaId)
  for (const m of mediaOrphans.unreferencedRecords) {
    issues.push({
      id: `media_unreferenced:${m.mediaId}`,
      category: 'unreferenced_media',
      label: 'Unreferenced media record',
      detail: `${m.path} (${m.bytes} B)`,
    })
  }

  for (const p of mediaOrphans.untrackedFiles) {
    issues.push({
      id: `media_untracked:${p}`,
      category: 'untracked_media_file',
      label: 'Untracked file in media folder',
      detail: p,
    })
  }

  return {
    checkedAt: Date.now(),
    isPersisted: persisted,
    backupStatus,
    storageEstimate: {
      usageBytes,
      quotaBytes,
      totalRecords: entries.length + answers.length + captures.length + days.length,
    },
    mediaUsage: {
      totalBytes: mediaStats.totalBytes,
      photoBytes: mediaStats.byKind.photo.bytes,
      videoBytes: mediaStats.byKind.video.bytes,
      audioBytes: mediaStats.byKind.audio.bytes,
    },
    issues,
    orphanEntryIds,
    orphanAnswerIds,
    orphanAnswerLinkIds,
    orphanCaptureLinkIds,
    orphanEntryLinkIds,
    orphanSpanIds,
    missingMediaIds,
    unreferencedMediaIds,
    untrackedMediaPaths: mediaOrphans.untrackedFiles,
    totalIssues: issues.length,
  }
}

/**
 * Safely cleans orphaned records & unreferenced media files detected by `runDataHealthCheck`.
 * Writes a `before_health_fix` snapshot strictly before mutating data.
 */
export async function fixDataHealthIssues(
  report: DataHealthReport,
  options: { db?: TrinqleDB; fileAdapter?: MediaFileAdapter; snapshotsDb?: SnapshotsDB } = {}
): Promise<{ cleanedCount: number }> {
  const db = options.db ?? defaultDb
  const fileAdapter = options.fileAdapter ?? getDefaultMediaFileAdapter()

  await createSafetySnapshot('before_health_fix', 'Before Health Check Cleanup', {
    db,
    snapshotsDb: options.snapshotsDb ?? defaultSnapshotsDb,
  })

  const now = Date.now()
  let cleanedCount = 0

  await db.runBypassingClosedGuard(async () => {
    await db.transaction(
      'rw',
      [db.entries, db.answers, db.answerLinks, db.captureLinks, db.entryLinks, db.spans, db.chapters],
      async () => {
        for (const id of report.orphanEntryIds) {
          await db.entries.update(id, { deletedAt: now, updatedAt: now })
          cleanedCount += 1
        }
        for (const id of report.orphanAnswerIds) {
          await db.answers.update(id, { deletedAt: now, updatedAt: now })
          cleanedCount += 1
        }
        for (const id of report.orphanAnswerLinkIds) {
          await db.answerLinks.update(id, { deletedAt: now, updatedAt: now })
          cleanedCount += 1
        }
        for (const id of report.orphanCaptureLinkIds) {
          await db.captureLinks.update(id, { deletedAt: now, updatedAt: now })
          cleanedCount += 1
        }
        for (const id of report.orphanEntryLinkIds) {
          await db.entryLinks.update(id, { deletedAt: now, updatedAt: now })
          cleanedCount += 1
        }
        for (const id of report.orphanSpanIds ?? []) {
          await db.spans.update(id, { deletedAt: now, updatedAt: now })
          cleanedCount += 1
        }
      }
    )
  })

  for (const id of report.unreferencedMediaIds) {
    await hardDeleteMedia(id, { db, fileAdapter })
    cleanedCount += 1
  }
  for (const p of report.untrackedMediaPaths) {
    await fileAdapter.deleteFile(p).catch(() => {})
    cleanedCount += 1
  }

  return { cleanedCount }
}
