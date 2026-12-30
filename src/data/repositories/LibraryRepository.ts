import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import {
  WORDS_LIBRARY_ID,
  WORDS_LIBRARY_NAME,
  type Item,
  type Library,
  type UnderlineStyle,
} from '../types'
import type { ColorKey } from '../../core/colors'
import { generateUUIDv7 } from '../../core/ids'
import { scheduleFullFactsRebuild } from './FactsRepository'
import { scheduleFullSearchIndexRebuild } from './SearchIndexRepository'
import { LIMITS, clampText } from '../../core/limits'
import { logicalDateFromBoundary } from '../../core/logicalDay'
import { loadAppSettings } from '../../core/settings'
import { earliestPartialDate, normalizePartialDate } from '../../core/partialDate'
import { isValidStudioKey, slugifyStudioKey } from '../../core/studioKeys'

export type ItemCreateSource = 'entry' | 'manager' | 'import'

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
      color: 'slate',
      underline: 'solid',
      autoTag: false,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    await this.db.libraries.put(lib)
    return lib
  }

  async getLibraries(): Promise<Library[]> {
    return this.db.libraries.filter((l) => !l.deletedAt && !l.retired).toArray()
  }

  async getRetiredLibraries(): Promise<Library[]> {
    return this.db.libraries.filter((l) => !l.deletedAt && Boolean(l.retired)).toArray()
  }

  async getAllLibraries(): Promise<Library[]> {
    return this.db.libraries.filter((l) => !l.deletedAt).toArray()
  }

  async getLibraryById(id: string): Promise<Library | undefined> {
    const lib = await this.db.libraries.get(id)
    return lib && !lib.deletedAt ? lib : undefined
  }

  async getLibraryByImportKey(importKey: string): Promise<Library | undefined> {
    const list = await this.db.libraries.where('importKey').equals(importKey).toArray()
    return list.find((l) => !l.deletedAt)
  }

  async getItems(libraryId: string): Promise<Item[]> {
    return this.db.items
      .where('libraryId')
      .equals(libraryId)
      .filter((i) => !i.deletedAt && !i.retired)
      .toArray()
  }

  async getRetiredItems(libraryId?: string): Promise<Item[]> {
    if (libraryId) {
      return this.db.items
        .where('libraryId')
        .equals(libraryId)
        .filter((i) => !i.deletedAt && Boolean(i.retired))
        .toArray()
    }
    return this.db.items.filter((i) => !i.deletedAt && Boolean(i.retired)).toArray()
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

  async createLibrary(params: {
    id?: string
    name: string
    color?: ColorKey
    underline?: UnderlineStyle
    autoTag?: boolean
    sinceOnEntryCreate?: boolean
    sinceOnManagerCreate?: boolean
    importKey?: string
  }): Promise<Library> {
    const now = Date.now()
    const existingLibs = await this.getAllLibraries()
    const activeNonWords = existingLibs.filter((l) => !l.retired && l.id !== WORDS_LIBRARY_ID)
    const resolvedName = clampText(
      params.name.trim() || `Library ${activeNonWords.length + 1}`,
      LIMITS.LIBRARY_NAME
    )
    const usedKeys = new Set(existingLibs.map((l) => l.importKey).filter((k): k is string => Boolean(k)))
    const resolvedImportKey = isValidStudioKey(params.importKey)
      ? params.importKey
      : slugifyStudioKey(resolvedName, 'lib', usedKeys)
    const lib: Library = {
      id: params.id || generateUUIDv7(now),
      name: resolvedName,
      color: params.color || 'teal',
      underline: params.underline || 'solid',
      autoTag: params.autoTag ?? true,
      sinceOnEntryCreate: params.sinceOnEntryCreate ?? true,
      sinceOnManagerCreate: params.sinceOnManagerCreate ?? true,
      importKey: resolvedImportKey,
      createdAt: now,
      updatedAt: now,
    }
    await this.db.libraries.put(lib)
    return lib
  }

  async updateLibrary(
    libraryId: string,
    patch: Partial<
      Pick<
        Library,
        'name' | 'color' | 'underline' | 'autoTag' | 'sinceOnEntryCreate' | 'sinceOnManagerCreate' | 'importKey'
      >
    >
  ): Promise<Library> {
    if (libraryId === WORDS_LIBRARY_ID && patch.name && patch.name !== WORDS_LIBRARY_NAME) {
      throw new Error('The Words library cannot be renamed')
    }
    const existing = await this.getLibraryById(libraryId)
    if (!existing) throw new Error(`Library ${libraryId} not found`)
    const updated: Library = {
      ...existing,
      ...patch,
      name:
        patch.name !== undefined ? clampText(patch.name, LIMITS.LIBRARY_NAME) : existing.name,
      updatedAt: Date.now(),
    }
    await this.db.libraries.put(updated)
    return updated
  }

  async renameLibrary(libraryId: string, newName: string): Promise<void> {
    await this.updateLibrary(libraryId, { name: newName })
  }

  async retireLibrary(libraryId: string): Promise<void> {
    if (libraryId === WORDS_LIBRARY_ID) {
      throw new Error('The Words library cannot be retired or deleted')
    }
    await this.db.libraries.update(libraryId, { retired: true, updatedAt: Date.now() })
  }

  async restoreLibrary(libraryId: string): Promise<void> {
    await this.db.libraries.update(libraryId, { retired: false, updatedAt: Date.now() })
  }

  async createItem(
    libraryId: string,
    name: string,
    options?: {
      id?: string
      aliases?: string[]
      since?: string | null
      source?: ItemCreateSource
      date?: string
    }
  ): Promise<Item> {
    const lib =
      libraryId === WORDS_LIBRARY_ID
        ? await this.ensureWordsLibrary()
        : await this.getLibraryById(libraryId)

    let resolvedSince: string | undefined
    const source = options?.source
    if (source === 'entry') {
      const enabled = lib ? lib.sinceOnEntryCreate !== false : true
      if (enabled) {
        const candidateDate = normalizePartialDate(options?.date)
        if (candidateDate) {
          resolvedSince = candidateDate
        } else {
          const settings = await loadAppSettings(this.db).catch(() => null)
          resolvedSince = logicalDateFromBoundary(new Date(), settings?.dayStartsAt ?? '03:00')
        }
      }
    } else if (source === 'manager') {
      const enabled = lib ? lib.sinceOnManagerCreate !== false : true
      if (enabled) {
        const candidateDate = normalizePartialDate(options?.date)
        if (candidateDate) {
          resolvedSince = candidateDate
        } else {
          const settings = await loadAppSettings(this.db).catch(() => null)
          resolvedSince = logicalDateFromBoundary(new Date(), settings?.dayStartsAt ?? '03:00')
        }
      }
    } else {
      resolvedSince = normalizePartialDate(options?.since)
    }

    const now = Date.now()
    const item: Item = {
      id: options?.id || generateUUIDv7(now),
      libraryId,
      name: clampText(name.trim(), LIMITS.LIBRARY_ITEM_NAME),
      aliases: (options?.aliases ?? []).map((a) => clampText(a.trim(), LIMITS.LIBRARY_ITEM_NAME)).filter(Boolean),
      ...(resolvedSince ? { since: resolvedSince } : {}),
      createdAt: now,
      updatedAt: now,
    }
    await this.db.items.put(item)
    return item
  }

  async updateItemSince(itemId: string, since: string | null | undefined): Promise<void> {
    const item = await this.db.items.get(itemId)
    if (!item || item.deletedAt) return
    if (since === null || since === undefined || since.trim() === '') {
      const next = { ...item, updatedAt: Date.now() }
      delete next.since
      await this.db.items.put(next)
      return
    }
    const normalized = normalizePartialDate(since)
    if (!normalized) {
      throw new Error('Invalid date: expected YYYY, YYYY-MM, or YYYY-MM-DD (year 1900–2100).')
    }
    await this.db.items.put({
      ...item,
      since: normalized,
      updatedAt: Date.now(),
    })
  }

  async renameItem(itemId: string, newName: string): Promise<void> {
    const item = await this.db.items.get(itemId)
    if (item && !item.deletedAt) {
      await this.db.items.put({
        ...item,
        name: clampText(newName.trim(), LIMITS.LIBRARY_ITEM_NAME),
        updatedAt: Date.now(),
      })
      scheduleFullSearchIndexRebuild(this.db)
    }
  }

  async updateItemAliases(itemId: string, aliases: string[]): Promise<void> {
    const item = await this.db.items.get(itemId)
    if (item && !item.deletedAt) {
      const cleaned = Array.from(
        new Set(aliases.map((a) => clampText(a.trim(), LIMITS.LIBRARY_ITEM_NAME)).filter(Boolean))
      )
      await this.db.items.put({
        ...item,
        aliases: cleaned,
        updatedAt: Date.now(),
      })
      scheduleFullSearchIndexRebuild(this.db)
    }
  }

  /**
   * Merges a source item into a target item across open-chapter answerLinks, answers, entries (library labels),
   * spans, and days (`wordItemId`), preserving aliases onto the target.
   * Closed chapters remain static and untouched on disk, while `source.mergedInto` lets Insights unify history.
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
    await this.db.refreshChapterGuardCache()
    await this.db.transaction(
      'rw',
      [
        this.db.items,
        this.db.answerLinks,
        this.db.answers,
        this.db.entries,
        this.db.spans,
        this.db.days,
      ],
      async () => {
        const [source, target] = await Promise.all([
          this.db.items.get(sourceItemId),
          this.db.items.get(targetItemId),
        ])

        if (target && source && source.name.trim()) {
          const mergedAliases = Array.from(
            new Set([
              ...(target.aliases || []),
              ...(source.aliases || []),
              ...(source.name.toLowerCase() !== target.name.toLowerCase() ? [source.name] : []),
            ])
          )
          const mergedSince = earliestPartialDate(target.since, source.since)
          const nextTarget: Item = {
            ...target,
            aliases: mergedAliases,
            updatedAt: now,
          }
          if (mergedSince) {
            nextTarget.since = mergedSince
          } else {
            delete nextTarget.since
          }
          await this.db.items.put(nextTarget)
        }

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
          if (this.db.isDateClosed(link.date)) continue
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
          if (this.db.isDateClosed(ans.date)) continue
          if (ans.value === sourceItemId) {
            await this.db.answers.put({ ...ans, value: targetItemId, updatedAt: now })
          } else if (Array.isArray(ans.value) && ans.value.includes(sourceItemId)) {
            const remapped = Array.from(
              new Set(ans.value.map((v) => (v === sourceItemId ? targetItemId : v)))
            )
            await this.db.answers.put({ ...ans, value: remapped, updatedAt: now })
          }
        }

        const affectedEntries = await this.db.entries
          .filter((e) => !e.deletedAt && Boolean(e.label && 'itemId' in e.label && e.label.itemId === sourceItemId))
          .toArray()
        for (const entry of affectedEntries) {
          if (this.db.isDateClosed(entry.date)) continue
          await this.db.entries.put({
            ...entry,
            label: { itemId: targetItemId },
            updatedAt: now,
          })
        }

        const affectedSpans = await this.db.spans.where('itemId').equals(sourceItemId).toArray()
        for (const span of affectedSpans) {
          if (this.db.isDateClosed(span.date)) continue
          await this.db.spans.put({ ...span, itemId: targetItemId, updatedAt: now })
        }

        const affectedDays = await this.db.days
          .filter((d) => !d.deletedAt && d.wordItemId === sourceItemId)
          .toArray()
        for (const day of affectedDays) {
          if (this.db.isDateClosed(day.date)) continue
          await this.db.days.put({ ...day, wordItemId: targetItemId, updatedAt: now })
        }
      }
    )
    scheduleFullFactsRebuild(this.db)
    scheduleFullSearchIndexRebuild(this.db)
  }

  async retireItem(itemId: string): Promise<void> {
    await this.db.items.update(itemId, { retired: true, updatedAt: Date.now() })
  }

  async restoreItem(itemId: string): Promise<void> {
    await this.db.items.update(itemId, { retired: false, mergedInto: undefined, updatedAt: Date.now() })
  }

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

  /**
   * Computes non-deleted usage counts per itemId in `libraryId` across
   * answerLinks, entry labels, spans, and daily word picks.
   */
  async getItemUsageCounts(libraryId: string): Promise<Record<string, number>> {
    const items = await this.getAllItems(libraryId)
    const itemIdSet = new Set(items.map((i) => i.id))
    const counts: Record<string, number> = {}

    const bump = (id?: string) => {
      if (!id || !itemIdSet.has(id)) return
      counts[id] = (counts[id] ?? 0) + 1
    }

    const [aLinks, spans, entries, days] = await Promise.all([
      this.db.answerLinks.where('libraryId').equals(libraryId).toArray(),
      itemIdSet.size > 0
        ? this.db.spans.where('itemId').anyOf(Array.from(itemIdSet)).toArray()
        : Promise.resolve([]),
      this.db.entries.filter((e) => !e.deletedAt).toArray(),
      libraryId === WORDS_LIBRARY_ID
        ? this.db.days.filter((d) => !d.deletedAt && Boolean(d.wordItemId)).toArray()
        : Promise.resolve([]),
    ])

    for (const l of aLinks) {
      if (!l.deletedAt) bump(l.itemId)
    }
    for (const s of spans) {
      if (!s.deletedAt) bump(s.itemId)
    }
    for (const e of entries) {
      if (e.label && 'itemId' in e.label) bump(e.label.itemId)
    }
    for (const d of days) {
      bump(d.wordItemId)
    }

    return counts
  }
}
