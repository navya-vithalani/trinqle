import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type { SearchIndexDoc } from '../types'
import {
  buildSearchIndexDocsForDate,
  loadSearchBuildContext,
  SEARCH_INDEX_VERSION,
  searchJournalWithIndex,
  type SearchDayGroup,
  type SearchQueryOptions,
} from '../../core/searchIndex'
import { createDerivedRebuildQueue } from './derivedRebuildQueue'

const SEARCH_INDEX_SETTING_KEY = 'search_index_version'

const searchQueue = createDerivedRebuildQueue({
  rebuildAll: (db) => new SearchIndexRepository(db).rebuildAll(),
  rebuildForDates: (dates, db) => new SearchIndexRepository(db).rebuildForDates(dates),
})

export function scheduleSearchIndexForDate(
  date: string | undefined,
  db: TrinqleDB = defaultDb
): void {
  searchQueue.scheduleForDate(date, db)
}

export function scheduleFullSearchIndexRebuild(db: TrinqleDB = defaultDb): void {
  searchQueue.scheduleFull(db)
}

export async function flushPendingSearchIndexRebuilds(db: TrinqleDB = defaultDb): Promise<void> {
  await searchQueue.flush(db)
}

export function cancelPendingSearchIndexRebuilds(db: TrinqleDB = defaultDb): void {
  searchQueue.cancel(db)
}

export class SearchIndexRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  async rebuildForDates(dates: string[]): Promise<void> {
    const uniqueDates = Array.from(new Set(dates.filter(Boolean)))
    if (uniqueDates.length === 0) return
    const now = Date.now()

    await this.db.transaction(
      'rw',
      [
        this.db.jars,
        this.db.trinkets,
        this.db.qubits,
        this.db.items,
        this.db.media,
        this.db.days,
        this.db.entries,
        this.db.answers,
        this.db.captures,
        this.db.spans,
        this.db.searchIndex,
        this.db.settings,
      ],
      async () => {
        const ctx = await loadSearchBuildContext(this.db)
        const newDocs: SearchIndexDoc[] = []

        for (const date of uniqueDates) {
          const [day, entries, answers, captures, spans] = await Promise.all([
            this.db.days.get(date),
            this.db.entries.where('date').equals(date).toArray(),
            this.db.answers.where('date').equals(date).toArray(),
            this.db.captures.where('date').equals(date).toArray(),
            this.db.spans.where('date').equals(date).toArray(),
          ])
          newDocs.push(
            ...buildSearchIndexDocsForDate({ date, day, entries, answers, captures, spans, ctx, now })
          )
        }

        const staleIds = await this.db.searchIndex
          .where('date')
          .anyOf(uniqueDates)
          .primaryKeys()
        if (staleIds.length > 0) {
          await this.db.searchIndex.bulkDelete(staleIds as string[])
        }
        if (newDocs.length > 0) {
          await this.db.searchIndex.bulkPut(newDocs)
        }
        await this.db.settings.put({
          key: SEARCH_INDEX_SETTING_KEY,
          value: SEARCH_INDEX_VERSION,
        })
      }
    )
  }

  async rebuildAll(): Promise<number> {
    const now = Date.now()
    const allDocs: SearchIndexDoc[] = []

    await this.db.transaction(
      'rw',
      [
        this.db.jars,
        this.db.trinkets,
        this.db.qubits,
        this.db.items,
        this.db.media,
        this.db.days,
        this.db.entries,
        this.db.answers,
        this.db.captures,
        this.db.spans,
        this.db.searchIndex,
        this.db.settings,
      ],
      async () => {
        const ctx = await loadSearchBuildContext(this.db)
        const [days, entries, answers, captures, spans] = await Promise.all([
          this.db.days.toArray(),
          this.db.entries.toArray(),
          this.db.answers.toArray(),
          this.db.captures.toArray(),
          this.db.spans.toArray(),
        ])

        const dates = new Set<string>()
        const dayByDate = new Map<string, (typeof days)[number]>()
        for (const d of days) {
          if (!d.deletedAt) {
            dayByDate.set(d.date, d)
            dates.add(d.date)
          }
        }
        const entriesByDate = new Map<string, typeof entries>()
        for (const e of entries) {
          if (e.deletedAt) continue
          dates.add(e.date)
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
        const capturesByDate = new Map<string, typeof captures>()
        for (const c of captures) {
          if (c.deletedAt) continue
          dates.add(c.date)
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

        for (const date of Array.from(dates).sort()) {
          allDocs.push(
            ...buildSearchIndexDocsForDate({
              date,
              day: dayByDate.get(date),
              entries: entriesByDate.get(date) ?? [],
              answers: answersByDate.get(date) ?? [],
              captures: capturesByDate.get(date) ?? [],
              spans: spansByDate.get(date) ?? [],
              ctx,
              now,
            })
          )
        }

        await this.db.searchIndex.clear()
        if (allDocs.length > 0) {
          await this.db.searchIndex.bulkPut(allDocs)
        }
        await this.db.settings.put({
          key: SEARCH_INDEX_SETTING_KEY,
          value: SEARCH_INDEX_VERSION,
        })
      }
    )

    return allDocs.length
  }

  async ensureUpToDate(): Promise<boolean> {
    const [versionRow, indexCount, entriesCount, capturesCount, daysCount] = await Promise.all([
      this.db.settings.get(SEARCH_INDEX_SETTING_KEY),
      this.db.searchIndex.count(),
      this.db.entries.filter((e) => !e.deletedAt).count(),
      this.db.captures.filter((c) => !c.deletedAt).count(),
      this.db.days.filter((d) => !d.deletedAt && Boolean(d.title || d.highlight || d.wordItemId)).count(),
    ])
    const hasPrimaryData = entriesCount + capturesCount + daysCount > 0
    if (
      (hasPrimaryData && versionRow?.value !== SEARCH_INDEX_VERSION) ||
      (indexCount === 0 && hasPrimaryData)
    ) {
      await this.rebuildAll()
      return true
    }
    return false
  }

  async search(options: SearchQueryOptions): Promise<SearchDayGroup[]> {
    await flushPendingSearchIndexRebuilds(this.db)
    await this.ensureUpToDate()
    return searchJournalWithIndex(options, this.db)
  }
}
