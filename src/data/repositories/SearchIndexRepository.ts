import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type { SearchIndexDoc } from '../types'
import {
  buildSearchIndexDocsForDate,
  loadSearchBuildContext,
  searchJournalWithIndex,
  type SearchDayGroup,
  type SearchQueryOptions,
} from '../../core/searchIndex'

interface SearchQueueState {
  pendingDates: Set<string>
  pendingFull: boolean
  timer: ReturnType<typeof setTimeout> | null
  inflight: Promise<void> | null
}

const searchQueuesByDb = new WeakMap<TrinqleDB, SearchQueueState>()

function getSearchQueue(db: TrinqleDB): SearchQueueState {
  let state = searchQueuesByDb.get(db)
  if (!state) {
    state = { pendingDates: new Set(), pendingFull: false, timer: null, inflight: null }
    searchQueuesByDb.set(db, state)
  }
  return state
}

async function drainSearchQueue(db: TrinqleDB): Promise<void> {
  const state = getSearchQueue(db)
  while (state.pendingFull || state.pendingDates.size > 0) {
    if (state.pendingFull) {
      state.pendingFull = false
      state.pendingDates.clear()
      await new SearchIndexRepository(db).rebuildAll()
    } else if (state.pendingDates.size > 0) {
      const dates = Array.from(state.pendingDates)
      state.pendingDates.clear()
      await new SearchIndexRepository(db).rebuildForDates(dates)
    }
  }
}

export function scheduleSearchIndexForDate(
  date: string | undefined,
  db: TrinqleDB = defaultDb
): void {
  if (!date || !db.isOpen()) return
  const state = getSearchQueue(db)
  state.pendingDates.add(date)
  if (state.timer !== null || state.inflight !== null) return
  state.timer = setTimeout(() => {
    state.timer = null
    if (!db.isOpen()) return
    state.inflight = drainSearchQueue(db)
      .catch(() => {})
      .finally(() => {
        state.inflight = null
        if (state.pendingFull || state.pendingDates.size > 0) {
          scheduleSearchIndexForDate(Array.from(state.pendingDates)[0], db)
        }
      })
  }, 16)
}

export function scheduleFullSearchIndexRebuild(db: TrinqleDB = defaultDb): void {
  if (!db.isOpen()) return
  const state = getSearchQueue(db)
  state.pendingFull = true
  if (state.timer !== null || state.inflight !== null) return
  state.timer = setTimeout(() => {
    state.timer = null
    if (!db.isOpen()) return
    state.inflight = drainSearchQueue(db)
      .catch(() => {})
      .finally(() => {
        state.inflight = null
        if (state.pendingFull || state.pendingDates.size > 0) {
          scheduleFullSearchIndexRebuild(db)
        }
      })
  }, 16)
}

export async function flushPendingSearchIndexRebuilds(db: TrinqleDB = defaultDb): Promise<void> {
  const state = getSearchQueue(db)
  if (state.timer !== null) {
    clearTimeout(state.timer)
    state.timer = null
  }
  if (state.inflight) {
    await state.inflight.catch(() => {})
  }
  if (state.pendingFull || state.pendingDates.size > 0) {
    state.inflight = drainSearchQueue(db).finally(() => {
      state.inflight = null
    })
    await state.inflight
  }
}

export class SearchIndexRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  async rebuildForDates(dates: string[]): Promise<void> {
    const uniqueDates = Array.from(new Set(dates.filter(Boolean)))
    if (uniqueDates.length === 0) return
    const ctx = await loadSearchBuildContext(this.db)
    const now = Date.now()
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

    await this.db.transaction('rw', [this.db.searchIndex], async () => {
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
    })
  }

  async rebuildAll(): Promise<number> {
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

    const now = Date.now()
    const allDocs: SearchIndexDoc[] = []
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

    await this.db.transaction('rw', [this.db.searchIndex], async () => {
      await this.db.searchIndex.clear()
      if (allDocs.length > 0) {
        await this.db.searchIndex.bulkPut(allDocs)
      }
    })

    return allDocs.length
  }

  async ensureUpToDate(): Promise<boolean> {
    const [indexCount, entriesCount, capturesCount, daysCount] = await Promise.all([
      this.db.searchIndex.count(),
      this.db.entries.filter((e) => !e.deletedAt).count(),
      this.db.captures.filter((c) => !c.deletedAt).count(),
      this.db.days.filter((d) => !d.deletedAt && Boolean(d.title || d.highlight || d.wordItemId)).count(),
    ])
    if (indexCount === 0 && entriesCount + capturesCount + daysCount > 0) {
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
