import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type { Answer, AnswerLink, AnswerValue, LibraryQubitConfig } from '../types'
import { generateUUIDv7 } from '../../core/ids'
import { LIMITS, clampText } from '../../core/limits'
import { syncEntryAtInTx } from './entryAtSync'
import { scheduleFactsRebuildForDate } from './FactsRepository'
import { scheduleSearchIndexForDate } from './SearchIndexRepository'

function isEmptyValue(val: AnswerValue | undefined): boolean {
  if (val === null || val === undefined) return true
  if (typeof val === 'string') return val.trim().length === 0
  if (Array.isArray(val)) return val.length === 0
  if (typeof val === 'object') {
    if ('mediaIds' in val) return val.mediaIds.length === 0
    if ('url' in val) return val.url.trim().length === 0
    return !val.start && !val.end && val.durationMin === undefined
  }
  return false
}

export class AnswerRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  async getAnswersForEntry(entryId: string): Promise<Answer[]> {
    const list = await this.db.answers.where('entryId').equals(entryId).toArray()
    return list.filter((a) => !a.deletedAt)
  }

  async getAnswersForDate(date: string): Promise<Answer[]> {
    const list = await this.db.answers.where('date').equals(date).toArray()
    return list.filter((a) => !a.deletedAt)
  }

  async getAnswersForQubit(qubitId: string): Promise<Answer[]> {
    const list = await this.db.answers.where('qubitId').equals(qubitId).toArray()
    return list.filter((a) => !a.deletedAt)
  }

  async getAnswerLinksForDate(date: string): Promise<AnswerLink[]> {
    const list = await this.db.answerLinks.where('date').equals(date).toArray()
    return list.filter((l) => !l.deletedAt)
  }

  async clearAnswer(entryId: string, qubitId: string): Promise<void> {
    let clearedDate: string | undefined
    await this.db.transaction(
      'rw',
      [this.db.entries, this.db.answers, this.db.answerLinks, this.db.spans, this.db.chapters],
      async () => {
        const existing = await this.db.answers.where('[entryId+qubitId]').equals([entryId, qubitId]).first()
        if (!existing) return
        clearedDate = existing.date
        const links = await this.db.answerLinks.where('answerId').equals(existing.id).toArray()
        if (links.length > 0) {
          await this.db.answerLinks.bulkDelete(links.map((l) => l.id))
        }
        const ansSpans = await this.db.spans
          .where('[sourceType+sourceId]')
          .equals(['answer', existing.id])
          .toArray()
        if (ansSpans.length > 0) {
          const now = Date.now()
          for (const sp of ansSpans) {
            if (!sp.deletedAt) {
              await this.db.spans.update(sp.id, { deletedAt: now, updatedAt: now })
            }
          }
        }
        await this.db.answers.delete(existing.id)
        await syncEntryAtInTx(this.db, entryId)
      }
    )
    if (clearedDate) {
      scheduleFactsRebuildForDate(clearedDate, this.db)
      scheduleSearchIndexForDate(clearedDate, this.db)
    }
  }

  /**
   * Sets or replaces the answer for `(entryId, qubitId)`.
   * Keeps `date` and `trinketId` synced with the owning Entry and syncs `answerLinks`
   * for library qubits in the same transaction.
   * Clearing (passing null/undefined/empty) hard-deletes the row so `&[entryId+qubitId]` stays clean.
   */
  async setAnswer(
    entryId: string,
    qubitId: string,
    rawValue: AnswerValue | undefined
  ): Promise<Answer | null> {
    if (isEmptyValue(rawValue)) {
      await this.clearAnswer(entryId, qubitId)
      return null
    }

    const [entry, qubit] = await Promise.all([
      this.db.entries.get(entryId),
      this.db.qubits.get(qubitId),
    ])
    if (!entry || entry.deletedAt) {
      throw new Error(`Entry ${entryId} not found`)
    }
    if (!qubit || qubit.deletedAt) {
      throw new Error(`Qubit ${qubitId} not found`)
    }

    const sanitizedValue: AnswerValue =
      typeof rawValue === 'string'
        ? clampText(rawValue, LIMITS.LONG_TEXT)
        : rawValue!

    const now = Date.now()
    let saved!: Answer

    await this.db.transaction(
      'rw',
      [this.db.entries, this.db.answers, this.db.answerLinks, this.db.chapters],
      async () => {
        const existing = await this.db.answers
          .where('[entryId+qubitId]')
          .equals([entryId, qubitId])
          .first()

        const preservePractice = Boolean(existing?.practice || entry.practice)
        saved = {
          id: existing?.id ?? generateUUIDv7(now),
          entryId,
          date: entry.date,
          trinketId: entry.trinketId,
          qubitId,
          value: sanitizedValue,
          ...(preservePractice ? { practice: true } : {}),
          createdAt: existing?.createdAt ?? now,
          updatedAt: now,
        }
        await this.db.answers.put(saved)

        // Rebuild answerLinks for this answer
        const oldLinks = await this.db.answerLinks.where('answerId').equals(saved.id).toArray()
        if (oldLinks.length > 0) {
          await this.db.answerLinks.bulkDelete(oldLinks.map((l) => l.id))
        }

        if (qubit.kind === 'library') {
          const libraryId = (qubit.config as LibraryQubitConfig).libraryId
          const itemIds = Array.isArray(sanitizedValue)
            ? sanitizedValue
            : typeof sanitizedValue === 'string' && sanitizedValue
              ? [sanitizedValue]
              : []
          const newLinks: AnswerLink[] = Array.from(new Set(itemIds))
            .filter(Boolean)
            .map((itemId) => ({
              id: generateUUIDv7(now),
              answerId: saved.id,
              date: entry.date,
              libraryId,
              itemId,
              ...(preservePractice ? { practice: true } : {}),
              createdAt: now,
              updatedAt: now,
            }))
          if (newLinks.length > 0) {
            await this.db.answerLinks.bulkPut(newLinks)
          }
        }
        await syncEntryAtInTx(this.db, entryId)
      }
    )

    scheduleFactsRebuildForDate(entry.date, this.db)
    scheduleSearchIndexForDate(entry.date, this.db)
    return saved
  }

  /**
   * Replaces a set of qubit answers on an entry atomically inside one transaction.
   */
  async replaceEntryAnswers(
    entryId: string,
    valuesByQubitId: Record<string, AnswerValue | undefined>
  ): Promise<Record<string, string>> {
    const entry = await this.db.entries.get(entryId)
    if (!entry || entry.deletedAt) {
      throw new Error(`Entry ${entryId} not found`)
    }
    const qubitIds = Object.keys(valuesByQubitId)
    const qubits = await this.db.qubits.bulkGet(qubitIds)
    const qubitMap = new Map(
      qubits.filter((q): q is NonNullable<typeof q> => Boolean(q && !q.deletedAt)).map((q) => [q.id, q])
    )

    const savedAnswerIdByQubit: Record<string, string> = {}
    const now = Date.now()
    await this.db.transaction(
      'rw',
      [this.db.entries, this.db.answers, this.db.answerLinks, this.db.spans, this.db.chapters],
      async () => {
        for (const qubitId of qubitIds) {
          const val = valuesByQubitId[qubitId]
          const existing = await this.db.answers
            .where('[entryId+qubitId]')
            .equals([entryId, qubitId])
            .first()

          if (existing) {
            const oldLinks = await this.db.answerLinks.where('answerId').equals(existing.id).toArray()
            if (oldLinks.length > 0) {
              await this.db.answerLinks.bulkDelete(oldLinks.map((l) => l.id))
            }
          }

          if (isEmptyValue(val)) {
            if (existing) {
              const ansSpans = await this.db.spans
                .where('[sourceType+sourceId]')
                .equals(['answer', existing.id])
                .toArray()
              for (const sp of ansSpans) {
                if (!sp.deletedAt) {
                  await this.db.spans.update(sp.id, { deletedAt: now, updatedAt: now })
                }
              }
              await this.db.answers.delete(existing.id)
            }
            continue
          }

          const qubit = qubitMap.get(qubitId)
          if (!qubit) continue

          const sanitizedValue: AnswerValue =
            typeof val === 'string' ? clampText(val, LIMITS.LONG_TEXT) : val!
          const saved: Answer = {
            id: existing?.id ?? generateUUIDv7(now),
            entryId,
            date: entry.date,
            trinketId: entry.trinketId,
            qubitId,
            value: sanitizedValue,
            createdAt: existing?.createdAt ?? now,
            updatedAt: now,
          }
          await this.db.answers.put(saved)
          savedAnswerIdByQubit[qubitId] = saved.id

          if (qubit.kind === 'library') {
            const libraryId = (qubit.config as LibraryQubitConfig).libraryId
            const itemIds = Array.isArray(sanitizedValue)
              ? sanitizedValue
              : typeof sanitizedValue === 'string' && sanitizedValue
                ? [sanitizedValue]
                : []
            const newLinks: AnswerLink[] = Array.from(new Set(itemIds))
              .filter(Boolean)
              .map((itemId) => ({
                id: generateUUIDv7(now),
                answerId: saved.id,
                date: entry.date,
                libraryId,
                itemId,
                createdAt: now,
                updatedAt: now,
              }))
            if (newLinks.length > 0) {
              await this.db.answerLinks.bulkPut(newLinks)
            }
          }
        }
        await syncEntryAtInTx(this.db, entryId)
      }
    )
    scheduleFactsRebuildForDate(entry.date, this.db)
    scheduleSearchIndexForDate(entry.date, this.db)
    return savedAnswerIdByQubit
  }
}
