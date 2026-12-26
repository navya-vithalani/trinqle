import Dexie, { type PromiseExtended, type Table } from 'dexie'
import {
  CURRENT_SCHEMA_VERSION,
  WORDS_LIBRARY_ID,
  WORDS_LIBRARY_NAME,
  type Answer,
  type AnswerLink,
  type Baseline,
  type BookPick,
  type Capture,
  type CaptureLink,
  type Chapter,
  type ChapterFrozen,
  type ChapterPhoto,
  type Cycle,
  type Day,
  type Entry,
  type EntryLink,
  type FactRow,
  type Insight,
  type Item,
  type Jar,
  type JarFormDraft,
  type Library,
  type MediaRecord,
  type Qubit,
  type Run,
  type SavedChart,
  type SearchIndexDoc,
  type Setting,
  type Span,
  type Sticker,
  type Trinket,
} from './types'
import { migrateV1ToV2Records, type DataV2MigrationSummary } from './migrateV1ToV2'

export const V3_DB_NAME = 'trinqle-v3'
export const LEGACY_V2_DB_NAME = 'trinqle_db'

interface ClosedChapterSpan {
  id: string
  startDate: string
  endDate: string
}

export class TrinqleDB extends Dexie {
  // Structure
  jars!: Table<Jar, string>
  trinkets!: Table<Trinket, string>
  qubits!: Table<Qubit, string>
  libraries!: Table<Library, string>
  items!: Table<Item, string>

  // Records
  entries!: Table<Entry, string>
  entryLinks!: Table<EntryLink, string>
  answers!: Table<Answer, string>
  answerLinks!: Table<AnswerLink, string>
  captures!: Table<Capture, string>
  captureLinks!: Table<CaptureLink, string>
  media!: Table<MediaRecord, string>
  spans!: Table<Span, string>
  days!: Table<Day, string>

  // Time and book
  chapters!: Table<Chapter, string>
  chapterFrozen!: Table<ChapterFrozen, string>
  chapterPhotos!: Table<ChapterPhoto, string>
  bookPicks!: Table<BookPick, string>
  cycles!: Table<Cycle, string>
  stickers!: Table<Sticker, string>

  // Analysis and app
  insights!: Table<Insight, string>
  runs!: Table<Run, string>
  baselines!: Table<Baseline, string>
  savedCharts!: Table<SavedChart, string>
  settings!: Table<Setting, string>

  // Device-local & derived
  drafts!: Table<JarFormDraft, string>
  facts!: Table<FactRow, string>
  searchIndex!: Table<SearchIndexDoc, string>

  private closedChaptersCache = new Map<string, ClosedChapterSpan>()
  private openChaptersCache = new Map<string, ClosedChapterSpan>()
  private openChapterIds = new Set<string>()
  private realChapterIds = new Set<string>()
  private bypassClosedGuardDepth = 0
  private bypassTransactions = new WeakSet<object>()
  lastV2MigrationSummary?: DataV2MigrationSummary

  private get isBypassingClosedGuard(): boolean {
    const tx = Dexie.currentTransaction
    if (tx && this.bypassTransactions.has(tx)) {
      return true
    }
    return this.bypassClosedGuardDepth > 0
  }

  bypassClosedGuardForCurrentTx(): void {
    const tx = Dexie.currentTransaction
    if (tx) {
      this.bypassTransactions.add(tx)
    }
  }

  private get isPreFirstChapterPractice(): boolean {
    return this.openChapterIds.size === 0 && this.realChapterIds.size === 0
  }

  constructor(dbName = V3_DB_NAME) {
    super(dbName)

    this.version(1).stores({
      // Structure
      jars: 'id, order, validFrom, validTo, importKey, deletedAt',
      trinkets: 'id, jarId, order, validFrom, validTo, importKey, deletedAt',
      qubits: 'id, trinketId, order, kind, level, validFrom, validTo, importKey, deletedAt',
      libraries: 'id, name, retired, importKey, deletedAt',
      items: 'id, libraryId, name, *aliases, retired, mergedInto, deletedAt',

      // Records
      entries: 'id, [date+trinketId], parentEntryId, trinketId, date, practice, deletedAt',
      entryLinks: 'id, fromEntryId, toEntryId, fromDate, deletedAt',
      answers: 'id, &[entryId+qubitId], entryId, date, trinketId, qubitId, practice, deletedAt',
      answerLinks: 'id, answerId, date, libraryId, itemId, practice, deletedAt',
      captures: 'id, date, type, status, at, mediaId, practice, deletedAt',
      captureLinks: 'id, captureId, entryId, usedAnswerId, date, practice, deletedAt',
      media: 'id, kind, takenAt, practice, deletedAt',
      spans: 'id, [sourceType+sourceId], itemId, date, practice, deletedAt',
      days: 'date, chapterId, savedAt, practice, deletedAt',

      // Time and book
      chapters: 'id, status, startDate, plannedEndDate, endDate, legacy, deletedAt',
      chapterFrozen: 'chapterId, schemaVersion',
      chapterPhotos: 'id, chapterId, order, isCover, deletedAt',
      bookPicks: 'id, chapterId, type, order, deletedAt',
      cycles: 'id, startDate, endDate, deletedAt',
      stickers: 'id, name, builtin, deletedAt',

      // Analysis and app
      insights: 'id, runId, signature, kind, tier, score, status, deletedAt',
      runs: 'id, at, trigger, deletedAt',
      baselines: 'id, metricKey, asOfChapterId, deletedAt',
      savedCharts: 'id, kind, starred, onHome, homeOrder, deletedAt',
      settings: 'key',

      // Device-local & derived
      drafts: 'id, &[jarId+date], jarId, date, updatedAt',
      facts: 'date, chapterId, updatedAt',
      searchIndex: 'id, kind, date, refId, updatedAt',
    })

    this.version(2)
      .stores({
        jars: 'id, order, layout, validFrom, validTo, importKey, deletedAt',
        entries:
          'id, [date+trinketId], parentEntryId, trinketId, date, at, [source+externalId], practice, deletedAt',
      })
      .upgrade(async (tx) => {
        this.bypassClosedGuardDepth += 1
        try {
          const [jars, trinkets, qubits, entries, answers, settings] = await Promise.all([
            tx.table('jars').toArray(),
            tx.table('trinkets').toArray(),
            tx.table('qubits').toArray(),
            tx.table('entries').toArray(),
            tx.table('answers').toArray(),
            tx.table('settings').toArray(),
          ])
          const result = migrateV1ToV2Records({
            jars,
            trinkets,
            qubits,
            entries,
            answers,
            settings,
          })
          if (result.changedJars.length > 0) await tx.table('jars').bulkPut(result.changedJars)
          if (result.changedTrinkets.length > 0) await tx.table('trinkets').bulkPut(result.changedTrinkets)
          if (result.changedQubits.length > 0) await tx.table('qubits').bulkPut(result.changedQubits)
          if (result.changedAnswers.length > 0) await tx.table('answers').bulkPut(result.changedAnswers)
          if (result.changedEntries.length > 0) await tx.table('entries').bulkPut(result.changedEntries)
          await tx.table('facts').clear()
          await tx.table('searchIndex').clear()
          await tx.table('settings').put(result.schemaSetting)
          this.lastV2MigrationSummary = result.summary
          console.info('[Trinqle Dexie v2 upgrade]', result.summary)
        } finally {
          this.bypassClosedGuardDepth -= 1
        }
      })

    this.on('ready', async () => {
      await this.refreshChapterGuardCache()
      const existingSchemaVer = await this.settings.get('schemaVersion')
      if (!existingSchemaVer) {
        await this.settings.put({ key: 'schemaVersion', value: CURRENT_SCHEMA_VERSION })
      }
      const wordsLib = await this.libraries.get(WORDS_LIBRARY_ID)
      if (!wordsLib) {
        const now = Date.now()
        await this.libraries.put({
          id: WORDS_LIBRARY_ID,
          name: WORDS_LIBRARY_NAME,
          color: 'slate',
          underline: 'solid',
          autoTag: false,
          createdAt: now,
          updatedAt: now,
        })
      }
    })

    const isDateCoveredByOpenChapter = (date: string): boolean => {
      for (const span of this.openChaptersCache.values()) {
        if (date >= span.startDate && date <= span.endDate) return true
      }
      return false
    }

    const assertDateOpen = (date?: string) => {
      if (this.isBypassingClosedGuard || !date) return
      const inOpen = isDateCoveredByOpenChapter(date)
      for (const span of this.closedChaptersCache.values()) {
        if (inOpen && (span as ClosedChapterSpan & { isImportedOrLegacy?: boolean }).isImportedOrLegacy) {
          continue
        }
        if (date >= span.startDate && date <= span.endDate) {
          throw new Error('Chapter is closed and write-protected')
        }
      }
    }

    const assertChapterIdOpen = (chapterId?: string) => {
      if (this.isBypassingClosedGuard || !chapterId) return
      if (this.closedChaptersCache.has(chapterId)) {
        throw new Error('Chapter is closed and write-protected')
      }
    }

    const stampPractice = <T extends { practice?: boolean }>(obj: T) => {
      if (this.isBypassingClosedGuard) return
      if (this.isPreFirstChapterPractice && obj.practice === undefined) {
        obj.practice = true
      }
    }

    // Chapter closed guard & cache maintenance
    this.chapters.hook('creating', (_pk, obj) => {
      if (!this.isBypassingClosedGuard && this.closedChaptersCache.has(obj.id)) {
        throw new Error('Chapter is closed and write-protected')
      }
      if (!obj.deletedAt && !obj.legacy && !obj.imported) {
        this.realChapterIds.add(obj.id)
      }
      if (obj.status === 'closed' && !obj.deletedAt) {
        this.closedChaptersCache.set(obj.id, {
          id: obj.id,
          startDate: obj.startDate,
          endDate: obj.endDate || obj.plannedEndDate,
          ...(obj.legacy || obj.imported ? { isImportedOrLegacy: true } : {}),
        } as ClosedChapterSpan)
        this.openChapterIds.delete(obj.id)
        this.openChaptersCache.delete(obj.id)
      } else if (obj.status === 'open' && !obj.deletedAt) {
        this.openChapterIds.add(obj.id)
        this.openChaptersCache.set(obj.id, {
          id: obj.id,
          startDate: obj.startDate,
          endDate: obj.endDate || obj.plannedEndDate,
        })
      }
    })

    this.chapters.hook('updating', (mods, primKey, obj) => {
      if (!this.isBypassingClosedGuard && obj.status === 'closed' && !obj.deletedAt) {
        throw new Error('Chapter is closed and write-protected')
      }
      const id = String(primKey)
      const next = { ...obj, ...mods } as Chapter
      if (!next.deletedAt && !next.legacy && !next.imported) {
        this.realChapterIds.add(id)
      } else {
        this.realChapterIds.delete(id)
      }
      if (next.status === 'closed' && !next.deletedAt) {
        this.closedChaptersCache.set(id, {
          id,
          startDate: next.startDate,
          endDate: next.endDate || next.plannedEndDate,
          ...(next.legacy || next.imported ? { isImportedOrLegacy: true } : {}),
        } as ClosedChapterSpan)
        this.openChapterIds.delete(id)
        this.openChaptersCache.delete(id)
      } else {
        this.closedChaptersCache.delete(id)
        if (next.status === 'open' && !next.deletedAt) {
          this.openChapterIds.add(id)
          this.openChaptersCache.set(id, {
            id,
            startDate: next.startDate,
            endDate: next.endDate || next.plannedEndDate,
          })
        } else {
          this.openChapterIds.delete(id)
          this.openChaptersCache.delete(id)
        }
      }
    })

    this.chapters.hook('deleting', (primKey, obj) => {
      if (!this.isBypassingClosedGuard && obj?.status === 'closed' && !obj.deletedAt) {
        throw new Error('Chapter is closed and write-protected')
      }
      const id = String(primKey)
      this.closedChaptersCache.delete(id)
      this.openChaptersCache.delete(id)
      this.openChapterIds.delete(id)
      this.realChapterIds.delete(id)
    })

    // Closed-chapter date protection + practice-mode stamping
    this.days.hook('creating', (_pk, obj) => {
      assertChapterIdOpen(obj.chapterId)
      assertDateOpen(obj.date)
      stampPractice(obj)
    })
    this.days.hook('updating', (mods, _pk, obj) => {
      assertChapterIdOpen(obj.chapterId)
      assertDateOpen(obj.date)
      const next = mods as Partial<Day>
      if (next.chapterId) assertChapterIdOpen(next.chapterId)
      if (next.date) assertDateOpen(next.date)
    })
    this.days.hook('deleting', (_pk, obj) => {
      assertChapterIdOpen(obj?.chapterId)
      assertDateOpen(obj?.date)
    })

    this.entries.hook('creating', (_pk, obj) => {
      assertDateOpen(obj.date)
      stampPractice(obj)
    })
    this.entries.hook('updating', (mods, _pk, obj) => {
      assertDateOpen(obj.date)
      const next = mods as Partial<Entry>
      if (next.date) assertDateOpen(next.date)
    })
    this.entries.hook('deleting', (_pk, obj) => {
      assertDateOpen(obj?.date)
    })

    this.entryLinks.hook('creating', (_pk, obj) => {
      assertDateOpen(obj.fromDate)
      stampPractice(obj)
    })
    this.entryLinks.hook('updating', (mods, _pk, obj) => {
      assertDateOpen(obj.fromDate)
      const next = mods as Partial<EntryLink>
      if (next.fromDate) assertDateOpen(next.fromDate)
    })
    this.entryLinks.hook('deleting', (_pk, obj) => {
      assertDateOpen(obj?.fromDate)
    })

    this.answers.hook('creating', (_pk, obj) => {
      assertDateOpen(obj.date)
      stampPractice(obj)
    })
    this.answers.hook('updating', (mods, _pk, obj) => {
      assertDateOpen(obj.date)
      const next = mods as Partial<Answer>
      if (next.date) assertDateOpen(next.date)
    })
    this.answers.hook('deleting', (_pk, obj) => {
      assertDateOpen(obj?.date)
    })

    this.answerLinks.hook('creating', (_pk, obj) => {
      assertDateOpen(obj.date)
      stampPractice(obj)
    })
    this.answerLinks.hook('updating', (mods, _pk, obj) => {
      assertDateOpen(obj.date)
      const next = mods as Partial<AnswerLink>
      if (next.date) assertDateOpen(next.date)
    })
    this.answerLinks.hook('deleting', (_pk, obj) => {
      assertDateOpen(obj?.date)
    })

    this.captures.hook('creating', (_pk, obj) => {
      assertDateOpen(obj.date)
      stampPractice(obj)
    })
    this.captures.hook('updating', (mods, _pk, obj) => {
      assertDateOpen(obj.date)
      const next = mods as Partial<Capture>
      if (next.date) assertDateOpen(next.date)
    })
    this.captures.hook('deleting', (_pk, obj) => {
      assertDateOpen(obj?.date)
    })

    this.captureLinks.hook('creating', (_pk, obj) => {
      assertDateOpen(obj.date)
      stampPractice(obj)
    })
    this.captureLinks.hook('updating', (mods, _pk, obj) => {
      assertDateOpen(obj.date)
      const next = mods as Partial<CaptureLink>
      if (next.date) assertDateOpen(next.date)
    })
    this.captureLinks.hook('deleting', (_pk, obj) => {
      assertDateOpen(obj?.date)
    })

    this.media.hook('creating', (_pk, obj) => {
      stampPractice(obj)
    })

    this.spans.hook('creating', (_pk, obj) => {
      assertDateOpen(obj.date)
      stampPractice(obj)
    })
    this.spans.hook('updating', (mods, _pk, obj) => {
      assertDateOpen(obj.date)
      const next = mods as Partial<Span>
      if (next.date) assertDateOpen(next.date)
    })
    this.spans.hook('deleting', (_pk, obj) => {
      assertDateOpen(obj?.date)
    })

    this.bookPicks.hook('creating', (_pk, obj) => {
      assertChapterIdOpen(obj.chapterId)
    })
    this.bookPicks.hook('updating', (mods, _pk, obj) => {
      assertChapterIdOpen(obj.chapterId)
      const next = mods as Partial<BookPick>
      if (next.chapterId) assertChapterIdOpen(next.chapterId)
    })
    this.bookPicks.hook('deleting', (_pk, obj) => {
      assertChapterIdOpen(obj?.chapterId)
    })

    this.chapterPhotos.hook('creating', (_pk, obj) => {
      assertChapterIdOpen(obj.chapterId)
    })
    this.chapterPhotos.hook('updating', (mods, _pk, obj) => {
      assertChapterIdOpen(obj.chapterId)
      const next = mods as Partial<ChapterPhoto>
      if (next.chapterId) assertChapterIdOpen(next.chapterId)
    })
    this.chapterPhotos.hook('deleting', (_pk, obj) => {
      assertChapterIdOpen(obj?.chapterId)
    })

    this.chapterFrozen.hook('creating', (_pk, obj) => {
      assertChapterIdOpen(obj.chapterId)
    })
    this.chapterFrozen.hook('updating', (mods, _pk, obj) => {
      assertChapterIdOpen(obj.chapterId)
      const next = mods as Partial<ChapterFrozen>
      if (next.chapterId) assertChapterIdOpen(next.chapterId)
    })
    this.chapterFrozen.hook('deleting', (_pk, obj) => {
      assertChapterIdOpen(obj?.chapterId)
    })
  }

  isDateClosed(date: string): boolean {
    if (!date) return false
    let inOpen = false
    for (const span of this.openChaptersCache.values()) {
      if (date >= span.startDate && date <= span.endDate) {
        inOpen = true
        break
      }
    }
    for (const span of this.closedChaptersCache.values()) {
      if (inOpen && (span as ClosedChapterSpan & { isImportedOrLegacy?: boolean }).isImportedOrLegacy) {
        continue
      }
      if (date >= span.startDate && date <= span.endDate) {
        return true
      }
    }
    return false
  }

  async refreshChapterGuardCache(): Promise<void> {
    const allChapters = await this.chapters.toArray()
    this.closedChaptersCache.clear()
    this.openChaptersCache.clear()
    this.openChapterIds.clear()
    this.realChapterIds.clear()
    for (const ch of allChapters) {
      if (ch.deletedAt) continue
      if (!ch.legacy && !ch.imported) {
        this.realChapterIds.add(ch.id)
      }
      if (ch.status === 'closed') {
        this.closedChaptersCache.set(ch.id, {
          id: ch.id,
          startDate: ch.startDate,
          endDate: ch.endDate || ch.plannedEndDate,
          ...(ch.legacy || ch.imported ? { isImportedOrLegacy: true } : {}),
        } as ClosedChapterSpan)
      } else if (ch.status === 'open') {
        this.openChapterIds.add(ch.id)
        this.openChaptersCache.set(ch.id, {
          id: ch.id,
          startDate: ch.startDate,
          endDate: ch.endDate || ch.plannedEndDate,
        })
      }
    }
  }

  override open(): PromiseExtended<Dexie> {
    return super.open()
  }

  override delete(options?: { disableAutoOpen: boolean }) {
    this.closedChaptersCache.clear()
    this.openChaptersCache.clear()
    this.openChapterIds.clear()
    this.realChapterIds.clear()
    return options !== undefined ? super.delete(options) : super.delete()
  }

  async runBypassingClosedGuard<T>(fn: () => Promise<T>): Promise<T> {
    this.bypassClosedGuardDepth++
    try {
      return await fn()
    } finally {
      this.bypassClosedGuardDepth = Math.max(0, this.bypassClosedGuardDepth - 1)
      if (this.bypassClosedGuardDepth === 0) {
        await this.refreshChapterGuardCache()
      }
    }
  }

  async deleteAllData(): Promise<void> {
    await this.runBypassingClosedGuard(async () => {
      await this.transaction('rw', this.tables, async () => {
        for (const table of this.tables) {
          await table.clear()
        }
      })
    })
  }
}

const liveDb = new TrinqleDB()
let activeDb: TrinqleDB = liveDb

/**
 * Redirects the default exported `db` proxy to an isolated TrinqleDB (e.g. Dev Sandbox mode)
 * without mutating the user's real IndexedDB database.
 */
export function setActiveDatabase(nextDb: TrinqleDB): void {
  activeDb = nextDb
}

export function resetActiveDatabase(): void {
  activeDb = liveDb
}

export function getActiveDatabase(): TrinqleDB {
  return activeDb
}

export function isSandboxDatabaseActive(): boolean {
  return activeDb !== liveDb
}

export const db: TrinqleDB = new Proxy(liveDb, {
  get(_target, prop) {
    const target = activeDb
    const value = Reflect.get(target, prop, target)
    return typeof value === 'function' ? value.bind(target) : value
  },
})

/**
 * Checks whether the legacy v2 database (`trinqle_db`) exists in IndexedDB.
 */
export async function legacyDbExists(
  idbFactory: IDBFactory | undefined = typeof indexedDB !== 'undefined' ? indexedDB : undefined
): Promise<boolean> {
  if (!idbFactory) return false
  if (typeof idbFactory.databases === 'function') {
    try {
      const list = await idbFactory.databases()
      return list.some((entry) => entry.name === LEGACY_V2_DB_NAME)
    } catch {
      return false
    }
  }
  return false
}

/**
 * Requests browser persistent storage on web builds so IndexedDB data isn't evicted under storage pressure.
 */
export async function requestPersistentStorage(): Promise<{ supported: boolean; persisted: boolean }> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return { supported: false, persisted: false }
  }
  try {
    const already = navigator.storage.persisted ? await navigator.storage.persisted() : false
    if (already) return { supported: true, persisted: true }
    const granted = await navigator.storage.persist()
    return { supported: true, persisted: granted }
  } catch {
    return { supported: true, persisted: false }
  }
}

export async function isStoragePersisted(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persisted) {
    return false
  }
  try {
    return await navigator.storage.persisted()
  } catch {
    return false
  }
}
