import type { TrinqleDB } from '../db'
import { extractEntryAtFromAnswers } from '../../core/timeValue'

/**
 * Recomputes and writes `entry.at` from the entry's own live time answers
 * inside the caller's active `'rw'` transaction (which must include `entries` and `answers`).
 */
export async function syncEntryAtInTx(db: TrinqleDB, entryId: string): Promise<string | undefined> {
  const entry = await db.entries.get(entryId)
  if (!entry || entry.deletedAt) return undefined

  const ownAnswers = await db.answers.where('entryId').equals(entryId).toArray()
  const nextAt = extractEntryAtFromAnswers(ownAnswers)
  if (entry.at === nextAt) return nextAt

  if (nextAt !== undefined) {
    await db.entries.update(entryId, { at: nextAt })
  } else {
    const copy = { ...entry }
    delete copy.at
    await db.entries.put(copy)
  }
  return nextAt
}
