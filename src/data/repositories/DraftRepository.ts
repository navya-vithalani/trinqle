import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type {
  Answer,
  AnswerLink,
  AnswerValue,
  Entry,
  EntryDraftPayload,
  JarFormDraft,
  JarFormDraftEntry,
  LibraryQubitConfig,
} from '../types'
import { generateUUIDv7 } from '../../core/ids'
import { LIMITS, clampText } from '../../core/limits'
import { softDeleteEntryCascadeInTx } from './entryCascade'
import { syncEntryAtInTx } from './entryAtSync'
import { SpanRepository } from './SpanRepository'
import { scheduleFactsRebuildForDate } from './FactsRepository'
import { scheduleSearchIndexForDate } from './SearchIndexRepository'

function isEmptyAnswer(val: AnswerValue | undefined): boolean {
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

export const ENTRY_DRAFT_PREFIX = '__entry__::'

export class DraftRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  static makeDraftId(jarId: string, date: string): string {
    return `${jarId}::${date}`
  }

  static makeEntryDraftKey(draftId: string): string {
    return `${ENTRY_DRAFT_PREFIX}${draftId}`
  }

  async saveEntryDraft(payload: EntryDraftPayload): Promise<EntryDraftPayload> {
    const key = DraftRepository.makeEntryDraftKey(payload.draftId)
    const saved: EntryDraftPayload = { ...payload, updatedAt: Date.now() }
    await this.db.drafts.put({
      id: key,
      jarId: key,
      date: payload.date,
      entries: [],
      entryDraft: saved,
      updatedAt: saved.updatedAt,
    })
    return saved
  }

  async getEntryDraft(draftId: string): Promise<EntryDraftPayload | undefined> {
    const key = DraftRepository.makeEntryDraftKey(draftId)
    const row = await this.db.drafts.get(key)
    return row?.entryDraft
  }

  async deleteEntryDraft(draftId: string): Promise<void> {
    const key = DraftRepository.makeEntryDraftKey(draftId)
    await this.db.drafts.delete(key)
  }

  async listEntryDrafts(options: { savedOnly?: boolean } = {}): Promise<EntryDraftPayload[]> {
    const rows = await this.db.drafts.orderBy('updatedAt').reverse().toArray()
    return rows
      .filter(
        (r) =>
          r.jarId.startsWith(ENTRY_DRAFT_PREFIX) &&
          Boolean(r.entryDraft) &&
          (!options.savedOnly || r.entryDraft!.savedAsDraft !== false)
      )
      .map((r) => r.entryDraft!)
  }

  async getEntryDraftCount(options: { savedOnly?: boolean } = {}): Promise<number> {
    return this.db.drafts
      .filter(
        (r) =>
          r.jarId.startsWith(ENTRY_DRAFT_PREFIX) &&
          Boolean(r.entryDraft) &&
          (!options.savedOnly || r.entryDraft!.savedAsDraft !== false)
      )
      .count()
  }

  async getDraft(jarId: string, date: string): Promise<JarFormDraft | undefined> {
    const id = DraftRepository.makeDraftId(jarId, date)
    return this.db.drafts.get(id)
  }

  async listJarDrafts(options: { savedOnly?: boolean } = {}): Promise<JarFormDraft[]> {
    const rows = await this.db.drafts.orderBy('updatedAt').reverse().toArray()
    return rows.filter(
      (r) =>
        !r.jarId.startsWith(ENTRY_DRAFT_PREFIX) &&
        !r.entryDraft &&
        r.entries.length > 0 &&
        (!options.savedOnly || Boolean(r.savedAsDraft))
    )
  }

  async saveDraft(
    jarId: string,
    date: string,
    entries: JarFormDraftEntry[],
    options: { savedAsDraft?: boolean; savedBaselineEntries?: JarFormDraftEntry[] } = {}
  ): Promise<JarFormDraft> {
    const id = DraftRepository.makeDraftId(jarId, date)
    const draft: JarFormDraft = {
      id,
      jarId,
      date,
      entries,
      ...(options.savedBaselineEntries ? { savedBaselineEntries: options.savedBaselineEntries } : {}),
      ...(options.savedAsDraft ? { savedAsDraft: true } : {}),
      updatedAt: Date.now(),
    }
    await this.db.drafts.put(draft)
    return draft
  }

  async deleteDraft(jarId: string, date: string): Promise<void> {
    const id = DraftRepository.makeDraftId(jarId, date)
    await this.db.drafts.delete(id)
  }

  async clearAllDrafts(): Promise<void> {
    await this.db.drafts.clear()
  }

  /**
   * Saves an entire jar's form-view draft (entries, answers, answerLinks, deletions)
   * in a single atomic Dexie transaction and clears the draft row.
   */
  async saveJarFormDraftAtomic(
    jarId: string,
    date: string,
    draftEntries: JarFormDraftEntry[]
  ): Promise<Entry[]> {
    const now = Date.now()
    const savedEntries: Entry[] = []

    await this.db.transaction(
      'rw',
      [
        this.db.trinkets,
        this.db.qubits,
        this.db.entries,
        this.db.answers,
        this.db.answerLinks,
        this.db.entryLinks,
        this.db.captureLinks,
        this.db.captures,
        this.db.spans,
        this.db.libraries,
        this.db.items,
        this.db.drafts,
        this.db.chapters,
      ],
      async () => {
        const trinkets = await this.db.trinkets.where('jarId').equals(jarId).toArray()
        const trinketMap = new Map(trinkets.map((t) => [t.id, t]))
        const qubits = await this.db.qubits.toArray()
        const qubitMap = new Map(qubits.filter((q) => !q.deletedAt).map((q) => [q.id, q]))

        const existingDateEntries = await this.db.entries.where('date').equals(date).toArray()
        const instanceCounter = new Map<string, number>()
        for (const e of existingDateEntries) {
          if (!e.deletedAt) {
            instanceCounter.set(
              e.trinketId,
              Math.max(instanceCounter.get(e.trinketId) ?? 0, e.instance)
            )
          }
        }

        for (const item of draftEntries) {
          const trinket = trinketMap.get(item.trinketId)
          if (!trinket || trinket.deletedAt) {
            throw new Error(`Trinket ${item.trinketId} does not belong to jar ${jarId}`)
          }

          if (item.deleted) {
            if (item.entryId) {
              await softDeleteEntryCascadeInTx(this.db, item.entryId, now)
            }
            continue
          }

          // Skip completely empty non-existing entries
          const hasAnyAnswer = Object.values(item.answers).some((v) => !isEmptyAnswer(v))
          const hasLabel = Boolean(
            item.label &&
              (('text' in item.label && item.label.text.trim()) ||
                ('itemId' in item.label && item.label.itemId))
          )
          const hasRating = typeof item.rating === 'number'
          if (!item.entryId && !hasAnyAnswer && !hasLabel && !hasRating && !item.starred) {
            continue
          }

          let entry: Entry
          if (item.entryId) {
            const existing = await this.db.entries.get(item.entryId)
            if (!existing || existing.deletedAt) {
              throw new Error(`Entry ${item.entryId} no longer exists`)
            }
            entry = {
              ...existing,
              label: item.label,
              labelMeta: item.labelMeta ?? existing.labelMeta,
              rating: item.rating,
              starred: item.starred ?? existing.starred,
              updatedAt: now,
            }
          } else {
            const existingLive = existingDateEntries.filter(
              (e) => !e.deletedAt && e.trinketId === item.trinketId
            )
            if (!trinket.repeats && existingLive.length > 0) {
              throw new Error(`Non-repeating trinket "${trinket.title}" already has an entry on ${date}`)
            }
            const nextInst = (instanceCounter.get(item.trinketId) ?? 0) + 1
            instanceCounter.set(item.trinketId, nextInst)
            entry = {
              id: generateUUIDv7(now),
              date,
              trinketId: item.trinketId,
              instance: nextInst,
              parentEntryId: item.parentEntryId,
              label: item.label,
              labelMeta: item.labelMeta,
              rating: item.rating,
              starred: Boolean(item.starred),
              createdAt: now,
              updatedAt: now,
            }
            existingDateEntries.push(entry)
          }

          await this.db.entries.put(entry)
          savedEntries.push(entry)

          for (const [qubitId, rawVal] of Object.entries(item.answers)) {
            const existingAns = await this.db.answers
              .where('[entryId+qubitId]')
              .equals([entry.id, qubitId])
              .first()

            if (existingAns) {
              const oldLinks = await this.db.answerLinks.where('answerId').equals(existingAns.id).toArray()
              if (oldLinks.length > 0) {
                await this.db.answerLinks.bulkDelete(oldLinks.map((l) => l.id))
              }
            }

            if (isEmptyAnswer(rawVal)) {
              if (existingAns) {
                const oldSpans = await this.db.spans
                  .where('[sourceType+sourceId]')
                  .equals(['answer', existingAns.id])
                  .toArray()
                for (const sp of oldSpans) {
                  if (!sp.deletedAt) {
                    await this.db.spans.update(sp.id, { deletedAt: now, updatedAt: now })
                  }
                }
                await this.db.answers.delete(existingAns.id)
              }
              continue
            }

            const qubit = qubitMap.get(qubitId)
            if (!qubit) continue

            const sanitizedValue: AnswerValue =
              typeof rawVal === 'string' ? clampText(rawVal, LIMITS.LONG_TEXT) : rawVal

            const preservePractice = Boolean(existingAns?.practice || entry.practice)
            const ans: Answer = {
              id: existingAns?.id ?? generateUUIDv7(now),
              entryId: entry.id,
              date,
              trinketId: entry.trinketId,
              qubitId,
              value: sanitizedValue,
              ...(preservePractice ? { practice: true } : {}),
              createdAt: existingAns?.createdAt ?? now,
              updatedAt: now,
            }
            await this.db.answers.put(ans)

            if (
              qubit.kind === 'text' &&
              typeof sanitizedValue === 'string' &&
              sanitizedValue.trim() &&
              (qubit.config as { tags?: boolean }).tags !== false
            ) {
              await new SpanRepository(this.db).autoTagTextForSource({
                sourceType: 'answer',
                sourceId: ans.id,
                date,
                text: sanitizedValue,
              })
            }

            if (qubit.kind === 'library') {
              const libraryId = (qubit.config as LibraryQubitConfig).libraryId
              const itemIds = Array.isArray(sanitizedValue)
                ? sanitizedValue
                : typeof sanitizedValue === 'string' && sanitizedValue
                  ? [sanitizedValue]
                  : []
              const links: AnswerLink[] = Array.from(new Set(itemIds))
                .filter(Boolean)
                .map((itemId) => ({
                  id: generateUUIDv7(now),
                  answerId: ans.id,
                  date,
                  libraryId,
                  itemId,
                  ...(preservePractice ? { practice: true } : {}),
                  createdAt: now,
                  updatedAt: now,
                }))
              if (links.length > 0) {
                await this.db.answerLinks.bulkPut(links)
              }
            }
          }
          await syncEntryAtInTx(this.db, entry.id)
        }

        await this.db.drafts.delete(DraftRepository.makeDraftId(jarId, date))
      }
    )

    scheduleFactsRebuildForDate(date, this.db)
    scheduleSearchIndexForDate(date, this.db)
    return savedEntries
  }
}
