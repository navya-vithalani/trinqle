import Dexie, { type PromiseExtended, type Table } from 'dexie'
import {
  CURRENT_SCHEMA_VERSION,
  type Section,
  type Question,
  type Part,
  type Library,
  type Item,
  type Day,
  type Answer,
  type AnswerLink,
  type Cycle,
  type Chapter,
  type Baseline,
  type Run,
  type Insight,
  type Sticker,
  type Setting,
  type QotdEntry,
  type SavedChart,
  type BookPick,
  type ChapterPhoto,
  type ChapterFrozen,
} from './types'
import { runV1ToV2Upgrade } from './migrations'
import { defaultSnapshotsDb, snapshotBeforeSchemaUpgrade, type SnapshotsDB } from '../core/snapshots'

interface ClosedChapterSpan {
  id: string
  startDate: string
  endDate: string
}

export class TrinqleDB extends Dexie {
  sections!: Table<Section, string>
  questions!: Table<Question, string>
  parts!: Table<Part, string>
  libraries!: Table<Library, string>
  items!: Table<Item, string>
  days!: Table<Day, string>
  answers!: Table<Answer, string>
  answerLinks!: Table<AnswerLink, string>
  cycles!: Table<Cycle, string>
  chapters!: Table<Chapter, string>
  baselines!: Table<Baseline, string>
  runs!: Table<Run, string>
  insights!: Table<Insight, string>
  stickers!: Table<Sticker, string>
  settings!: Table<Setting, string>

  // v2 tables
  qotdEntries!: Table<QotdEntry, string>
  savedCharts!: Table<SavedChart, string>
  bookPicks!: Table<BookPick, string>
  chapterPhotos!: Table<ChapterPhoto, string>
  chapterFrozen!: Table<ChapterFrozen, string>

  private closedChaptersCache = new Map<string, ClosedChapterSpan>()
  private bypassClosedGuardDepth = 0
  private snapshotDb: SnapshotsDB
  private preUpgradePromise: Promise<void> | null = null
  private preUpgradeDone = false

  private get isBypassingClosedGuard(): boolean {
    return this.bypassClosedGuardDepth > 0
  }

  constructor(dbName = 'trinqle_db', snapshotDb: SnapshotsDB = defaultSnapshotsDb) {
    super(dbName)
    this.snapshotDb = snapshotDb

    this.version(1).stores({
      sections: 'id, order, scope, validFrom, validTo, deletedAt',
      questions: 'id, sectionId, parentId, order, validFrom, validTo, deletedAt',
      parts: 'id, questionId, order, kind, level, validFrom, validTo, deletedAt',
      libraries: 'id, name, retired, deletedAt',
      items: 'id, libraryId, name, retired, mergedInto, deletedAt',
      days: 'date, chapterId, memorability, mode, backfilled, filledAt, deletedAt',
      answers: 'id, [date+partId+instance], date, questionId, partId, deletedAt',
      answerLinks: 'id, answerId, date, libraryId, itemId, deletedAt',
      cycles: 'id, startDate, endDate, deletedAt',
      chapterAnswers: 'id, [chapterId+promptId], chapterId, promptId, deletedAt',
      chapters: 'id, status, startDate, plannedEndDate, endDate, deletedAt',
      baselines: 'id, metricKey, asOfChapterId, deletedAt',
      runs: 'id, at, trigger, deletedAt',
      insights: 'id, runId, signature, score, status, deletedAt',
      stickers: 'id, name, builtin, deletedAt',
      settings: 'key',
    })

    this.version(2)
      .stores({
        sections: 'id, order, validFrom, validTo, deletedAt',
        questions: 'id, sectionId, parentId, order, validFrom, validTo, deletedAt',
        parts: 'id, questionId, order, kind, level, validFrom, validTo, deletedAt',
        libraries: 'id, name, retired, deletedAt',
        items: 'id, libraryId, name, retired, mergedInto, deletedAt',
        days: 'date, chapterId, dayRating, backfilled, filledAt, updatedAt, deletedAt',
        answers: 'id, &[date+partId+instance], date, questionId, partId, deletedAt',
        answerLinks: 'id, answerId, date, libraryId, itemId, deletedAt',
        cycles: 'id, startDate, endDate, deletedAt',
        chapterAnswers: null,
        chapters: 'id, status, startDate, plannedEndDate, endDate, deletedAt',
        baselines: 'id, metricKey, asOfChapterId, deletedAt',
        runs: 'id, at, trigger, deletedAt',
        insights: 'id, runId, signature, score, kind, status, deletedAt',
        stickers: 'id, name, builtin, deletedAt',
        settings: 'key',
        qotdEntries: 'id, &date, theme, deletedAt',
        savedCharts: 'id, kind, starred, onHome, homeOrder, deletedAt',
        bookPicks: 'id, chapterId, type, order, deletedAt',
        chapterPhotos: 'id, chapterId, order, isCover, deletedAt',
        chapterFrozen: 'chapterId, schemaVersion',
      })
      .upgrade(async (tx) => {
        this.bypassClosedGuardDepth++
        try {
          await runV1ToV2Upgrade(tx)
        } finally {
          this.bypassClosedGuardDepth = Math.max(0, this.bypassClosedGuardDepth - 1)
        }
      })

    // Hydrate closed-chapter cache and ensure schemaVersion is recorded
    this.on('ready', async () => {
      const closed = await this.chapters
        .where('status')
        .equals('closed')
        .toArray()
      this.closedChaptersCache.clear()
      for (const ch of closed) {
        if (!ch.deletedAt) {
          this.closedChaptersCache.set(ch.id, {
            id: ch.id,
            startDate: ch.startDate,
            endDate: ch.endDate || ch.plannedEndDate,
          })
        }
      }
      const existingSchemaVer = await this.settings.get('schemaVersion')
      if (!existingSchemaVer) {
        await this.settings.put({ key: 'schemaVersion', value: CURRENT_SCHEMA_VERSION })
      }
    })

    const assertDateOpen = (date?: string) => {
      if (this.isBypassingClosedGuard || !date) return
      for (const span of this.closedChaptersCache.values()) {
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

    // Track closed chapter transitions and block mutations on already-closed chapters
    this.chapters.hook('creating', (_primKey, obj) => {
      if (!this.isBypassingClosedGuard && this.closedChaptersCache.has(obj.id)) {
        throw new Error('Chapter is closed and write-protected')
      }
      if (obj.status === 'closed' && !obj.deletedAt) {
        this.closedChaptersCache.set(obj.id, {
          id: obj.id,
          startDate: obj.startDate,
          endDate: obj.endDate || obj.plannedEndDate,
        })
      }
    })

    this.chapters.hook('updating', (modifications, primKey, obj) => {
      if (!this.isBypassingClosedGuard && obj.status === 'closed' && !obj.deletedAt) {
        throw new Error('Chapter is closed and write-protected')
      }
      const next = { ...obj, ...modifications } as Chapter
      if (next.status === 'closed' && !next.deletedAt) {
        this.closedChaptersCache.set(String(primKey), {
          id: String(primKey),
          startDate: next.startDate,
          endDate: next.endDate || next.plannedEndDate,
        })
      } else {
        this.closedChaptersCache.delete(String(primKey))
      }
    })

    this.chapters.hook('deleting', (primKey, obj) => {
      if (!this.isBypassingClosedGuard && obj?.status === 'closed' && !obj.deletedAt) {
        throw new Error('Chapter is closed and write-protected')
      }
      this.closedChaptersCache.delete(String(primKey))
    })

    // Database-level backstop for days, answers, answerLinks
    this.days.hook('creating', (_pk, obj) => {
      assertChapterIdOpen(obj.chapterId)
      assertDateOpen(obj.date)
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

    this.answers.hook('creating', (_pk, obj) => {
      assertDateOpen(obj.date)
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
    })
    this.answerLinks.hook('updating', (mods, _pk, obj) => {
      assertDateOpen(obj.date)
      const next = mods as Partial<AnswerLink>
      if (next.date) assertDateOpen(next.date)
    })
    this.answerLinks.hook('deleting', (_pk, obj) => {
      assertDateOpen(obj?.date)
    })

    // v2 write-lock extensions: qotdEntries (by date), bookPicks, chapterPhotos, chapterFrozen (by chapterId)
    this.qotdEntries.hook('creating', (_pk, obj) => {
      assertDateOpen(obj.date)
    })
    this.qotdEntries.hook('updating', (mods, _pk, obj) => {
      assertDateOpen(obj.date)
      const next = mods as Partial<QotdEntry>
      if (next.date) assertDateOpen(next.date)
    })
    this.qotdEntries.hook('deleting', (_pk, obj) => {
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

  /**
   * Captures an automatic safety snapshot before any schema upgrade runs.
   */
  override open(): PromiseExtended<Dexie> {
    if (!this.isOpen() && !this.preUpgradeDone) {
      if (!this.preUpgradePromise) {
        this.preUpgradePromise = snapshotBeforeSchemaUpgrade(
          this.name,
          CURRENT_SCHEMA_VERSION,
          this.snapshotDb
        )
          .catch(() => false)
          .then(() => {
            this.preUpgradeDone = true
          })
      }
      return Dexie.Promise.resolve(this.preUpgradePromise).then(() => super.open())
    }
    return super.open()
  }

  override delete(options?: { disableAutoOpen: boolean }) {
    this.preUpgradeDone = false
    this.preUpgradePromise = null
    this.closedChaptersCache.clear()
    return options !== undefined ? super.delete(options) : super.delete()
  }

  /**
   * Executes an explicit restore/reset operation with closed-chapter hooks temporarily bypassed.
   */
  async runBypassingClosedGuard<T>(fn: () => Promise<T>): Promise<T> {
    this.bypassClosedGuardDepth++
    try {
      return await fn()
    } finally {
      this.bypassClosedGuardDepth = Math.max(0, this.bypassClosedGuardDepth - 1)
      if (this.bypassClosedGuardDepth === 0) {
        const closed = await this.chapters
          .where('status')
          .equals('closed')
          .toArray()
        this.closedChaptersCache.clear()
        for (const ch of closed) {
          if (!ch.deletedAt) {
            this.closedChaptersCache.set(ch.id, {
              id: ch.id,
              startDate: ch.startDate,
              endDate: ch.endDate || ch.plannedEndDate,
            })
          }
        }
      }
    }
  }

  /**
   * Completely wipes all data in all tables and cleans up IndexedDB.
   */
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

// Singleton database instance
export const db = new TrinqleDB()
