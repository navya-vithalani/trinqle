import { TrinqleDB } from '../data/db'
export type { TrinqleDB }
import { ChapterRepository } from '../data/repositories'
import type { Chapter } from '../data/types'
import { addDays } from '../core/logicalDay'
import { SnapshotsDB } from '../core/snapshots'
import { seedFreshDemoExperience } from './demoData'

export interface CeremonySandboxSession {
  db: TrinqleDB
  chapter: Chapter
  todayLogicalDate: string
  destroy: () => Promise<void>
}

/**
 * Spawns an isolated temporary IndexedDB seeded with fresh demo data so users can
 * preview the full Closing Ceremony workflow without reading or writing live app storage.
 */
export async function createCeremonySandboxSession(): Promise<CeremonySandboxSession> {
  const token = `${Date.now()}_${Math.random().toString(36).slice(2, 7)}`
  const snapDb = new SnapshotsDB(`trinqle_sandbox_snap_${token}`)
  const db = new TrinqleDB(`trinqle_sandbox_ceremony_${token}`, snapDb)
  try {
    await db.open()
    await seedFreshDemoExperience(db, 2026)
    const openChapter = await new ChapterRepository(db).getOpenChapter()
    if (!openChapter) {
      throw new Error('Demo sandbox did not yield an open chapter.')
    }
    const todayLogicalDate = addDays(openChapter.plannedEndDate, 1)
    return {
      db,
      chapter: openChapter,
      todayLogicalDate,
      destroy: async () => {
        try {
          db.close()
          await db.delete()
        } catch {
          // Best-effort cleanup of temp IndexedDB
        }
        try {
          snapDb.close()
          await snapDb.delete()
        } catch {
          // Best-effort cleanup of temp snapshot DB
        }
      },
    }
  } catch (err) {
    try {
      db.close()
      await db.delete()
    } catch {
      // Ignore cleanup failure
    }
    try {
      snapDb.close()
      await snapDb.delete()
    } catch {
      // Ignore cleanup failure
    }
    throw err
  }
}
