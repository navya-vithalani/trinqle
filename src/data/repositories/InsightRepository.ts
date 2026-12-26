import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type { Run, Insight } from '../types'
import { generateUUIDv7 } from '../../core/ids'

export class InsightRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  /**
   * Saves a full insight generation run, updating existing active insights with matching
   * signatures in place (preserving user rating and createdAt) and inserting new insights.
   */
  async saveRun(
    runData: Omit<Run, 'id' | 'createdAt' | 'updatedAt'>,
    insightsData: Array<Omit<Insight, 'id' | 'createdAt' | 'updatedAt'>>
  ): Promise<{ run: Run; insights: Insight[]; updatedCount: number; insertedCount: number }> {
    const now = Date.now()
    const runId = generateUUIDv7(now)

    const newRun: Run = {
      ...runData,
      id: runId,
      createdAt: now,
      updatedAt: now,
    }

    const savedInsights: Insight[] = []
    let updatedCount = 0
    let insertedCount = 0

    await this.db.transaction('rw', [this.db.runs, this.db.insights], async () => {
      await this.db.runs.add(newRun)
      if (insightsData.length > 0) {
        const existingAll = await this.db.insights.filter((i) => !i.deletedAt).toArray()
        const activeBySig = new Map<string, Insight>()
        for (const row of existingAll) {
          if (row.status === 'active' && !activeBySig.has(row.signature)) {
            activeBySig.set(row.signature, row)
          }
        }

        const toAdd: Insight[] = []
        const toPut: Insight[] = []
        for (const ins of insightsData) {
          const existing = activeBySig.get(ins.signature)
          if (existing) {
            const refreshed: Insight = {
              ...existing,
              runId,
              kind: ins.kind,
              tier: ins.tier,
              payload: ins.payload,
              sureness: ins.sureness,
              surprise: ins.surprise,
              score: ins.score,
              updatedAt: now,
            }
            toPut.push(refreshed)
            savedInsights.push(refreshed)
            updatedCount++
          } else {
            const created: Insight = {
              ...ins,
              id: generateUUIDv7(),
              runId,
              createdAt: now,
              updatedAt: now,
            }
            toAdd.push(created)
            savedInsights.push(created)
            insertedCount++
          }
        }

        if (toPut.length > 0) await this.db.insights.bulkPut(toPut)
        if (toAdd.length > 0) await this.db.insights.bulkAdd(toAdd)
      }
    })

    return { run: newRun, insights: savedInsights, updatedCount, insertedCount }
  }

  /**
   * Gets the most recent run and its insights.
   */
  async getLatestRun(): Promise<{ run: Run | null; insights: Insight[] }> {
    const allRuns = await this.db.runs.toArray()
    const validRuns = allRuns.filter((r) => !r.deletedAt)
    if (validRuns.length === 0) {
      return { run: null, insights: [] }
    }

    // Sort newest first
    validRuns.sort((a, b) => b.at - a.at)
    const latestRun = validRuns[0]

    const insights = await this.getInsightsForRun(latestRun.id)
    return { run: latestRun, insights }
  }

  /**
   * Gets all historical runs.
   */
  async getAllRuns(): Promise<Run[]> {
    const runs = await this.db.runs.toArray()
    return runs.filter((r) => !r.deletedAt).sort((a, b) => b.at - a.at)
  }

  /**
   * Gets all non-deleted insights across all runs, newest/highest score first.
   */
  async getAllInsights(): Promise<Insight[]> {
    const all = await this.db.insights.toArray()
    return all
      .filter((i) => !i.deletedAt)
      .sort((a, b) => b.createdAt - a.createdAt || b.score - a.score)
  }

  /**
   * Gets all insights for a specific run.
   */
  async getInsightsForRun(runId: string): Promise<Insight[]> {
    const allInsights = await this.db.insights.where('runId').equals(runId).toArray()
    return allInsights
      .filter((i) => !i.deletedAt)
      .sort((a, b) => b.score - a.score)
  }

  /**
   * Rates an insight from 1 to 5.
   * Ratings are persisted but do not alter objective statistical scores.
   */
  async rateInsight(insightId: string, rating: 1 | 2 | 3 | 4 | 5): Promise<void> {
    const ins = await this.db.insights.get(insightId)
    if (!ins || ins.deletedAt) return

    await this.db.insights.update(insightId, {
      rating,
      updatedAt: Date.now(),
    })
  }

  /**
   * Discards an insight. Discarded signatures are suppressed in future runs.
   */
  async discardInsight(insightId: string): Promise<void> {
    const ins = await this.db.insights.get(insightId)
    if (!ins || ins.deletedAt) return

    await this.db.insights.update(insightId, {
      status: 'discarded',
      updatedAt: Date.now(),
    })
  }

  /**
   * Restores a previously discarded insight back to active.
   */
  async undoDiscardInsight(insightId: string): Promise<void> {
    const ins = await this.db.insights.get(insightId)
    if (!ins || ins.deletedAt) return

    await this.db.insights.update(insightId, {
      status: 'active',
      updatedAt: Date.now(),
    })
  }

  /**
   * Gets all signatures of discarded insights.
   */
  async getDiscardedSignatures(): Promise<string[]> {
    const all = await this.db.insights.toArray()
    const signatures = new Set<string>()

    for (const ins of all) {
      if (!ins.deletedAt && ins.status === 'discarded') {
        signatures.add(ins.signature)
      }
    }

    return Array.from(signatures)
  }

  /**
   * Gets all signatures that have ever been surfaced.
   */
  async getKnownSignatures(): Promise<string[]> {
    const all = await this.db.insights.toArray()
    const signatures = new Set<string>()

    for (const ins of all) {
      if (!ins.deletedAt) {
        signatures.add(ins.signature)
      }
    }

    return Array.from(signatures)
  }
}
