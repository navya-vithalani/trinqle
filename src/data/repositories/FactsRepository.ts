import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type { FactRow } from '../types'
import {
  buildFactRowForDate,
  FACTS_BUILDER_VERSION,
  loadFactsBuildContext,
} from '../../core/factsBuilder'
import { createDerivedRebuildQueue } from './derivedRebuildQueue'

const FACTS_BUILDER_SETTING_KEY = 'facts_builder_version'

const factsQueue = createDerivedRebuildQueue({
  rebuildAll: (db) => new FactsRepository(db).rebuildAllFacts(),
  rebuildForDates: (dates, db) => new FactsRepository(db).rebuildFactsForDates(dates),
})

/**
 * Schedules a micro-debounced background rebuild for a single date.
 * Safe to call after any repository write; non-blocking for UI responsiveness.
 */
export function scheduleFactsRebuildForDate(date: string | undefined, db: TrinqleDB = defaultDb): void {
  factsQueue.scheduleForDate(date, db)
}

/**
 * Schedules a micro-debounced full facts rebuild (e.g. Studio rules / item merge / day boundary change).
 */
export function scheduleFullFactsRebuild(db: TrinqleDB = defaultDb): void {
  factsQueue.scheduleFull(db)
}

/**
 * Immediately runs any scheduled facts rebuilds and resolves when `db.facts` is up-to-date.
 * Especially useful in tests and before snapshot/insight runs.
 */
export async function flushPendingFactsRebuilds(db: TrinqleDB = defaultDb): Promise<void> {
  await factsQueue.flush(db)
}

export function cancelPendingFactsRebuilds(db: TrinqleDB = defaultDb): void {
  factsQueue.cancel(db)
}

export class FactsRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  async getAllFacts(options: { includePractice?: boolean; includeLegacy?: boolean } = {}): Promise<FactRow[]> {
    await flushPendingFactsRebuilds(this.db)
    const rows = await this.db.facts.orderBy('date').toArray()
    return rows.filter((r) => {
      if (!options.includePractice && r.practice) return false
      if (!options.includeLegacy && r.legacy) return false
      return true
    })
  }

  async getFactForDate(date: string): Promise<FactRow | undefined> {
    await flushPendingFactsRebuilds(this.db)
    return this.db.facts.get(date)
  }

  async getFactsInDateRange(
    startDate: string,
    endDate: string,
    options: { includePractice?: boolean; includeLegacy?: boolean } = {}
  ): Promise<FactRow[]> {
    await flushPendingFactsRebuilds(this.db)
    const rows = await this.db.facts.where('date').between(startDate, endDate, true, true).toArray()
    return rows
      .filter((r) => {
        if (!options.includePractice && r.practice) return false
        if (!options.includeLegacy && r.legacy) return false
        return true
      })
      .sort((a, b) => a.date.localeCompare(b.date))
  }

  async getFactsForChapter(
    chapterId: string,
    options: { includePractice?: boolean; includeLegacy?: boolean } = {}
  ): Promise<FactRow[]> {
    await flushPendingFactsRebuilds(this.db)
    const rows = await this.db.facts.where('chapterId').equals(chapterId).toArray()
    return rows
      .filter((r) => {
        if (!options.includePractice && r.practice) return false
        if (!options.includeLegacy && r.legacy) return false
        return true
      })
      .sort((a, b) => a.date.localeCompare(b.date))
  }

  async rebuildFactsForDate(date: string): Promise<FactRow | null> {
    const [row] = await this.rebuildFactsForDates([date])
    return row ?? null
  }

  async rebuildFactsForDates(dates: string[]): Promise<Array<FactRow | null>> {
    const uniqueDates = Array.from(new Set(dates.filter(Boolean)))
    if (uniqueDates.length === 0) return []
    const now = Date.now()
    const results: Array<FactRow | null> = []

    await this.db.transaction(
      'rw',
      [
        this.db.chapters,
        this.db.jars,
        this.db.trinkets,
        this.db.qubits,
        this.db.items,
        this.db.cycles,
        this.db.settings,
        this.db.days,
        this.db.entries,
        this.db.answers,
        this.db.answerLinks,
        this.db.captures,
        this.db.spans,
        this.db.facts,
      ],
      async () => {
        const ctx = await loadFactsBuildContext(this.db)
        const toPut: FactRow[] = []
        const toDelete: string[] = []

        for (const date of uniqueDates) {
          const [day, entries, answers, answerLinks, captures, spans] = await Promise.all([
            this.db.days.get(date),
            this.db.entries.where('date').equals(date).toArray(),
            this.db.answers.where('date').equals(date).toArray(),
            this.db.answerLinks.where('date').equals(date).toArray(),
            this.db.captures.where('date').equals(date).toArray(),
            this.db.spans.where('date').equals(date).toArray(),
          ])

          const built = buildFactRowForDate(
            date,
            { day, entries, answers, answerLinks, captures, spans },
            ctx,
            now
          )
          results.push(built)
          if (built) {
            toPut.push(built)
          } else {
            toDelete.push(date)
          }
        }

        if (toPut.length > 0) await this.db.facts.bulkPut(toPut)
        if (toDelete.length > 0) await this.db.facts.bulkDelete(toDelete)
        await this.db.settings.put({
          key: FACTS_BUILDER_SETTING_KEY,
          value: FACTS_BUILDER_VERSION,
        })
      }
    )

    return results
  }

  async rebuildAllFacts(): Promise<FactRow[]> {
    const now = Date.now()
    const rows: FactRow[] = []

    await this.db.transaction(
      'rw',
      [
        this.db.chapters,
        this.db.jars,
        this.db.trinkets,
        this.db.qubits,
        this.db.items,
        this.db.cycles,
        this.db.settings,
        this.db.days,
        this.db.entries,
        this.db.answers,
        this.db.answerLinks,
        this.db.captures,
        this.db.spans,
        this.db.facts,
      ],
      async () => {
        const ctx = await loadFactsBuildContext(this.db)
        const [days, entries, answers, answerLinks, captures, spans] = await Promise.all([
          this.db.days.toArray(),
          this.db.entries.toArray(),
          this.db.answers.toArray(),
          this.db.answerLinks.toArray(),
          this.db.captures.toArray(),
          this.db.spans.toArray(),
        ])

        const allDates = new Set<string>()
        const dayByDate = new Map<string, (typeof days)[number]>()
        for (const d of days) {
          if (!d.deletedAt) {
            dayByDate.set(d.date, d)
            allDates.add(d.date)
          }
        }
        const entriesByDate = new Map<string, typeof entries>()
        for (const e of entries) {
          if (e.deletedAt) continue
          allDates.add(e.date)
          const list = entriesByDate.get(e.date) ?? []
          list.push(e)
          entriesByDate.set(e.date, list)
        }
        const answersByDate = new Map<string, typeof answers>()
        for (const a of answers) {
          if (a.deletedAt) continue
          const list = answersByDate.get(a.date) ?? []
          list.push(a)
          answersByDate.set(a.date, list)
        }
        const linksByDate = new Map<string, typeof answerLinks>()
        for (const l of answerLinks) {
          if (l.deletedAt) continue
          const list = linksByDate.get(l.date) ?? []
          list.push(l)
          linksByDate.set(l.date, list)
        }
        const capturesByDate = new Map<string, typeof captures>()
        for (const c of captures) {
          if (c.deletedAt) continue
          allDates.add(c.date)
          const list = capturesByDate.get(c.date) ?? []
          list.push(c)
          capturesByDate.set(c.date, list)
        }
        const spansByDate = new Map<string, typeof spans>()
        for (const sp of spans) {
          if (sp.deletedAt || sp.rejected) continue
          const list = spansByDate.get(sp.date) ?? []
          list.push(sp)
          spansByDate.set(sp.date, list)
        }

        for (const date of Array.from(allDates).sort()) {
          const built = buildFactRowForDate(
            date,
            {
              day: dayByDate.get(date),
              entries: entriesByDate.get(date) ?? [],
              answers: answersByDate.get(date) ?? [],
              answerLinks: linksByDate.get(date) ?? [],
              captures: capturesByDate.get(date) ?? [],
              spans: spansByDate.get(date) ?? [],
            },
            ctx,
            now
          )
          if (built) rows.push(built)
        }

        await this.db.facts.clear()
        if (rows.length > 0) {
          await this.db.facts.bulkPut(rows)
        }
        await this.db.settings.put({
          key: FACTS_BUILDER_SETTING_KEY,
          value: FACTS_BUILDER_VERSION,
        })
      }
    )

    return rows
  }

  /**
   * Checks whether cached FactRows are missing or built by an older builderVersion;
   * if so, performs a full rebuild and returns `true`.
   */
  async ensureFactsUpToDate(): Promise<boolean> {
    const [versionRow, firstFact, factsCount, primaryCounts] = await Promise.all([
      this.db.settings.get(FACTS_BUILDER_SETTING_KEY),
      this.db.facts.limit(1).first(),
      this.db.facts.count(),
      Promise.all([
        this.db.days.filter((d) => !d.deletedAt).count(),
        this.db.entries.filter((e) => !e.deletedAt).count(),
        this.db.captures.filter((c) => !c.deletedAt).count(),
      ]),
    ])

    const hasPrimaryData = primaryCounts[0] + primaryCounts[1] + primaryCounts[2] > 0
    const stale =
      (hasPrimaryData && versionRow?.value !== FACTS_BUILDER_VERSION) ||
      (firstFact !== undefined && firstFact.builderVersion !== FACTS_BUILDER_VERSION) ||
      (hasPrimaryData && factsCount === 0)

    if (!stale) return false
    await this.rebuildAllFacts()
    return true
  }
}
