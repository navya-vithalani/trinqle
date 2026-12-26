import type { TrinqleDB } from '../db'

/**
 * Soft-deletes a root entry and cascades inside an active Dexie transaction to
 * all descendant entries, answers, answerLinks, entryLinks, and captureLinks
 * (restoring orphaned filed captures back to Inbox).
 */
export async function softDeleteEntryCascadeInTx(
  db: TrinqleDB,
  rootEntryId: string,
  now: number
): Promise<void> {
  const root = await db.entries.get(rootEntryId)
  if (!root || root.deletedAt) return

  const toDeleteIds = new Set<string>([rootEntryId])
  const queue = [rootEntryId]
  while (queue.length > 0) {
    const cur = queue.shift()!
    const children = await db.entries.where('parentEntryId').equals(cur).toArray()
    for (const child of children) {
      if (!child.deletedAt && !toDeleteIds.has(child.id)) {
        toDeleteIds.add(child.id)
        queue.push(child.id)
      }
    }
  }

  const entryIdList = Array.from(toDeleteIds)
  for (const id of entryIdList) {
    await db.entries.update(id, { deletedAt: now, updatedAt: now })
  }

  const answers = await db.answers.where('entryId').anyOf(entryIdList).toArray()
  const answerIds: string[] = []
  for (const ans of answers) {
    if (!ans.deletedAt) {
      answerIds.push(ans.id)
      await db.answers.update(ans.id, { deletedAt: now, updatedAt: now })
    }
  }
  if (answerIds.length > 0) {
    const aLinks = await db.answerLinks.where('answerId').anyOf(answerIds).toArray()
    for (const link of aLinks) {
      if (!link.deletedAt) {
        await db.answerLinks.update(link.id, { deletedAt: now, updatedAt: now })
      }
    }
  }

  const [outLinks, inLinks] = await Promise.all([
    db.entryLinks.where('fromEntryId').anyOf(entryIdList).toArray(),
    db.entryLinks.where('toEntryId').anyOf(entryIdList).toArray(),
  ])
  for (const link of [...outLinks, ...inLinks]) {
    if (!link.deletedAt) {
      db.allowEntryLinkSoftDelete(link.id)
      await db.entryLinks.update(link.id, { deletedAt: now, updatedAt: now })
    }
  }

  const answerIdSet = new Set(answerIds)
  const relatedSpans = await db.spans
    .filter(
      (sp) =>
        !sp.deletedAt &&
        ((sp.sourceType === 'entryLabel' && toDeleteIds.has(sp.sourceId)) ||
          (sp.sourceType === 'answer' && answerIdSet.has(sp.sourceId)))
    )
    .toArray()
  for (const sp of relatedSpans) {
    await db.spans.update(sp.id, { deletedAt: now, updatedAt: now })
  }

  const cLinks = await db.captureLinks.where('entryId').anyOf(entryIdList).toArray()
  const affectedCaptureIds = new Set<string>()
  for (const link of cLinks) {
    if (!link.deletedAt) {
      affectedCaptureIds.add(link.captureId)
      await db.captureLinks.update(link.id, { deletedAt: now, updatedAt: now })
    }
  }
  for (const capId of affectedCaptureIds) {
    const remaining = await db.captureLinks
      .where('captureId')
      .equals(capId)
      .filter((l) => !l.deletedAt)
      .count()
    if (remaining === 0) {
      const cap = await db.captures.get(capId)
      if (cap && !cap.deletedAt && cap.status === 'filed') {
        await db.captures.update(capId, { status: 'inbox', updatedAt: now })
      }
    }
  }
}
