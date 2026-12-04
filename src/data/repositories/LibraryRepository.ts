import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import {
  WORDS_LIBRARY_ID,
  WORDS_LIBRARY_NAME,
  type Library,
  type Item,
} from '../types'
import { generateUUIDv7 } from '../../core/ids'
import { LIMITS, clampText } from '../../core/limits'

export class LibraryRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  async ensureWordsLibrary(): Promise<Library> {
    const existing = await this.db.libraries.get(WORDS_LIBRARY_ID)
    if (existing && !existing.deletedAt && !existing.retired) {
      return existing
    }
    const now = Date.now()
    const lib: Library = {
      id: WORDS_LIBRARY_ID,
      name: WORDS_LIBRARY_NAME,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    await this.db.libraries.put(lib)
    return lib
  }

  async getLibraries(): Promise<Library[]> {
    return this.db.libraries.filter((l) => !l.deletedAt && !l.retired).toArray()
  }

  async getAllLibraries(): Promise<Library[]> {
    return this.db.libraries.filter((l) => !l.deletedAt).toArray()
  }

  async getLibraryById(id: string): Promise<Library | undefined> {
    const lib = await this.db.libraries.get(id)
    return lib && !lib.deletedAt ? lib : undefined
  }

  async getItems(libraryId: string): Promise<Item[]> {
    return this.db.items
      .where('libraryId')
      .equals(libraryId)
      .filter((i) => !i.deletedAt && !i.retired)
      .toArray()
  }

  async getAllItems(libraryId?: string): Promise<Item[]> {
    if (libraryId) {
      return this.db.items
        .where('libraryId')
        .equals(libraryId)
        .filter((i) => !i.deletedAt)
        .toArray()
    }
    return this.db.items.filter((i) => !i.deletedAt).toArray()
  }

  async createLibrary(name: string, id?: string): Promise<Library> {
    const now = Date.now()
    const lib: Library = {
      id: id || generateUUIDv7(now),
      name: clampText(name, LIMITS.LIBRARY_NAME),
      createdAt: now,
      updatedAt: now,
    }
    await this.db.libraries.put(lib)
    return lib
  }

  async renameLibrary(libraryId: string, newName: string): Promise<void> {
    if (libraryId === WORDS_LIBRARY_ID) {
      throw new Error('The Words library cannot be renamed')
    }
    const lib = await this.db.libraries.get(libraryId)
    if (lib) {
      await this.db.libraries.put({
        ...lib,
        name: clampText(newName, LIMITS.LIBRARY_NAME),
        updatedAt: Date.now(),
      })
    }
  }

  async retireLibrary(libraryId: string): Promise<void> {
    if (libraryId === WORDS_LIBRARY_ID) {
      throw new Error('The Words library cannot be retired or deleted')
    }
    const lib = await this.db.libraries.get(libraryId)
    if (lib) {
      await this.db.libraries.put({
        ...lib,
        retired: true,
        updatedAt: Date.now(),
      })
    }
  }

  async createItem(libraryId: string, name: string, id?: string): Promise<Item> {
    if (libraryId === WORDS_LIBRARY_ID) {
      await this.ensureWordsLibrary()
    }
    const now = Date.now()
    const item: Item = {
      id: id || generateUUIDv7(now),
      libraryId,
      name: clampText(name, LIMITS.LIBRARY_ITEM_NAME),
      createdAt: now,
      updatedAt: now,
    }
    await this.db.items.put(item)
    return item
  }

  async renameItem(itemId: string, newName: string): Promise<void> {
    const item = await this.db.items.get(itemId)
    if (item) {
      await this.db.items.put({
        ...item,
        name: clampText(newName, LIMITS.LIBRARY_ITEM_NAME),
        updatedAt: Date.now(),
      })
    }
  }

  /**
   * Merges a source item into a target item.
   * Marks source as mergedInto and updates AnswerLink, Answer.value, and Day.wordItemId rows without duplicates.
   */
  async mergeItems(
    _libraryId: string,
    sourceItemId: string,
    targetItemId: string
  ): Promise<void> {
    if (!sourceItemId || !targetItemId || sourceItemId === targetItemId) {
      return
    }
    const now = Date.now()
    await this.db.transaction(
      'rw',
      [this.db.items, this.db.answerLinks, this.db.answers, this.db.days],
      async () => {
        const source = await this.db.items.get(sourceItemId)
        if (source) {
          await this.db.items.put({
            ...source,
            mergedInto: targetItemId,
            retired: true,
            updatedAt: now,
          })
        }

        const links = await this.db.answerLinks.where('itemId').equals(sourceItemId).toArray()
        const targetLinks = await this.db.answerLinks.where('itemId').equals(targetItemId).toArray()
        const existingTargetAnswerIds = new Set(
          targetLinks.filter((l) => !l.deletedAt).map((l) => l.answerId)
        )

        for (const link of links) {
          if (existingTargetAnswerIds.has(link.answerId)) {
            await this.db.answerLinks.delete(link.id)
          } else {
            existingTargetAnswerIds.add(link.answerId)
            await this.db.answerLinks.put({
              ...link,
              itemId: targetItemId,
              updatedAt: now,
            })
          }
        }

        const allAnswers = await this.db.answers.filter((a) => !a.deletedAt).toArray()
        for (const ans of allAnswers) {
          if (ans.value === sourceItemId) {
            await this.db.answers.put({ ...ans, value: targetItemId, updatedAt: now })
          } else if (Array.isArray(ans.value) && ans.value.includes(sourceItemId)) {
            const remapped = Array.from(
              new Set(ans.value.map((v) => (v === sourceItemId ? targetItemId : v)))
            )
            await this.db.answers.put({ ...ans, value: remapped, updatedAt: now })
          }
        }

        const affectedDays = await this.db.days
          .filter((d) => !d.deletedAt && d.wordItemId === sourceItemId)
          .toArray()
        for (const day of affectedDays) {
          await this.db.days.put({ ...day, wordItemId: targetItemId, updatedAt: now })
        }
      }
    )
  }

  async retireItem(itemId: string): Promise<void> {
    const item = await this.db.items.get(itemId)
    if (item) {
      await this.db.items.put({
        ...item,
        retired: true,
        updatedAt: Date.now(),
      })
    }
  }

  /**
   * Returns up to `limit` recently used active Item IDs for a given library.
   */
  async getRecentItemIds(libraryId: string, limit = 4): Promise<string[]> {
    const links = await this.db.answerLinks
      .where('libraryId')
      .equals(libraryId)
      .filter((l) => !l.deletedAt)
      .toArray()

    links.sort((a, b) => b.date.localeCompare(a.date) || b.updatedAt - a.updatedAt)

    const seen = new Set<string>()
    const recent: string[] = []
    for (const l of links) {
      if (!seen.has(l.itemId)) {
        seen.add(l.itemId)
        recent.push(l.itemId)
        if (recent.length >= limit) break
      }
    }
    return recent
  }
}
