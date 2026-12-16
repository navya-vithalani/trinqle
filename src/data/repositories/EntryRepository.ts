import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import {
  MAX_ENTRY_NESTING_DEPTH,
  type Entry,
  type EntryLabelMeta,
  type EntryLabelValue,
} from '../types'
import { generateUUIDv7 } from '../../core/ids'
import { LIMITS, clampText } from '../../core/limits'

function sanitizeLabel(label?: EntryLabelValue): EntryLabelValue | undefined {
  if (!label) return undefined
  if ('text' in label) {
    const trimmed = label.text.trim()
    return trimmed ? { text: clampText(trimmed, LIMITS.SHORT_TEXT) } : undefined
  }
  if ('itemId' in label && label.itemId) {
    return { itemId: label.itemId }
  }
  return undefined
}

export class EntryRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  async getEntryById(id: string): Promise<Entry | undefined> {
    const entry = await this.db.entries.get(id)
    return entry && !entry.deletedAt ? entry : undefined
  }

  async getEntriesForDate(date: string): Promise<Entry[]> {
    const list = await this.db.entries.where('date').equals(date).toArray()
    return list
      .filter((e) => !e.deletedAt)
      .sort((a, b) => a.instance - b.instance || a.createdAt - b.createdAt)
  }

  async getEntriesForTrinketAndDate(date: string, trinketId: string): Promise<Entry[]> {
    const list = await this.db.entries.where('[date+trinketId]').equals([date, trinketId]).toArray()
    return list
      .filter((e) => !e.deletedAt)
      .sort((a, b) => a.instance - b.instance || a.createdAt - b.createdAt)
  }

  async getEntriesForTrinket(trinketId: string): Promise<Entry[]> {
    const list = await this.db.entries.where('trinketId').equals(trinketId).toArray()
    return list
      .filter((e) => !e.deletedAt)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
  }

  async getRecentEntries(limit = 60): Promise<Entry[]> {
    const list = await this.db.entries.orderBy('date').reverse().limit(limit * 2).toArray()
    return list
      .filter((e) => !e.deletedAt)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
      .slice(0, limit)
  }

  async getChildren(parentEntryId: string): Promise<Entry[]> {
    const list = await this.db.entries.where('parentEntryId').equals(parentEntryId).toArray()
    return list
      .filter((e) => !e.deletedAt)
      .sort((a, b) => a.instance - b.instance || a.createdAt - b.createdAt)
  }

  async getEntryDepth(entryId: string): Promise<number> {
    let depth = 0
    let curId: string | undefined = entryId
    const visited = new Set<string>()
    while (curId) {
      if (visited.has(curId)) {
        throw new Error('Cycle detected in entry nesting hierarchy')
      }
      visited.add(curId)
      const entry = await this.getEntryById(curId)
      if (!entry) break
      depth++
      curId = entry.parentEntryId
    }
    return depth
  }

  private async validateParentForNewChild(
    parentEntryId: string,
    childDate: string,
    childId?: string
  ): Promise<void> {
    if (childId && parentEntryId === childId) {
      throw new Error('An entry cannot be nested inside itself')
    }
    let depth = 0
    let curId: string | undefined = parentEntryId
    const visited = new Set<string>()
    while (curId) {
      if (visited.has(curId) || (childId && curId === childId)) {
        throw new Error('Cycle detected in entry nesting hierarchy')
      }
      visited.add(curId)
      const ancestor = await this.getEntryById(curId)
      if (!ancestor) {
        if (depth === 0) throw new Error('Parent entry not found')
        break
      }
      if (depth === 0 && ancestor.date !== childDate) {
        throw new Error('Child entry must share its parent entry date')
      }
      depth++
      curId = ancestor.parentEntryId
    }
    if (depth >= MAX_ENTRY_NESTING_DEPTH) {
      throw new Error(`Entries can be nested at most ${MAX_ENTRY_NESTING_DEPTH} levels deep`)
    }
  }

  async createEntry(params: {
    id?: string
    date: string
    trinketId: string
    parentEntryId?: string
    label?: EntryLabelValue
    labelMeta?: EntryLabelMeta
    rating?: number
    starred?: boolean
  }): Promise<Entry> {
    const trinket = await this.db.trinkets.get(params.trinketId)
    if (!trinket || trinket.deletedAt) {
      throw new Error(`Trinket ${params.trinketId} not found`)
    }

    const existingSameDate = await this.getEntriesForTrinketAndDate(params.date, params.trinketId)
    if (!trinket.repeats && existingSameDate.length > 0) {
      throw new Error(`Non-repeating trinket "${trinket.title}" already has an entry on ${params.date}`)
    }

    if (params.parentEntryId) {
      await this.validateParentForNewChild(params.parentEntryId, params.date, params.id)
    }

    const nextInstance = existingSameDate.reduce((max, e) => Math.max(max, e.instance), 0) + 1
    const now = Date.now()
    const entry: Entry = {
      id: params.id || generateUUIDv7(now),
      date: params.date,
      trinketId: params.trinketId,
      instance: nextInstance,
      parentEntryId: params.parentEntryId,
      label: sanitizeLabel(params.label),
      labelMeta: params.labelMeta,
      rating:
        typeof params.rating === 'number' && Number.isFinite(params.rating)
          ? Math.min(10, Math.max(0, params.rating))
          : undefined,
      starred: Boolean(params.starred),
      createdAt: now,
      updatedAt: now,
    }
    await this.db.entries.put(entry)
    return entry
  }

  async updateEntry(
    entryId: string,
    patch: Partial<Pick<Entry, 'parentEntryId' | 'label' | 'labelMeta' | 'rating' | 'starred' | 'instance'>>
  ): Promise<Entry> {
    const existing = await this.getEntryById(entryId)
    if (!existing) throw new Error(`Entry ${entryId} not found`)

    if (patch.parentEntryId !== undefined && patch.parentEntryId !== existing.parentEntryId) {
      if (patch.parentEntryId) {
        await this.validateParentForNewChild(patch.parentEntryId, existing.date, entryId)
      }
    }

    const updated: Entry = {
      ...existing,
      ...patch,
      label: patch.label !== undefined ? sanitizeLabel(patch.label) : existing.label,
      rating:
        patch.rating !== undefined
          ? typeof patch.rating === 'number' && Number.isFinite(patch.rating)
            ? Math.min(10, Math.max(0, patch.rating))
            : undefined
          : existing.rating,
      updatedAt: Date.now(),
    }
    await this.db.entries.put(updated)
    return updated
  }

  async setEntryStarred(entryId: string, starred: boolean): Promise<Entry> {
    return this.updateEntry(entryId, { starred })
  }

  /**
   * Soft-deletes an entry and cascades to descendants, answers, answerLinks,
   * entryLinks, and captureLinks (returning newly unlinked filed captures to Inbox).
   */
  async softDeleteEntry(entryId: string): Promise<void> {
    const root = await this.getEntryById(entryId)
    if (!root) return

    const now = Date.now()
    await this.db.transaction(
      'rw',
      [
        this.db.entries,
        this.db.answers,
        this.db.answerLinks,
        this.db.entryLinks,
        this.db.captureLinks,
        this.db.captures,
      ],
      async () => {
        // BFS to collect entry and all live descendants
        const toDeleteIds = new Set<string>([entryId])
        const queue = [entryId]
        while (queue.length > 0) {
          const cur = queue.shift()!
          const children = await this.db.entries.where('parentEntryId').equals(cur).toArray()
          for (const child of children) {
            if (!child.deletedAt && !toDeleteIds.has(child.id)) {
              toDeleteIds.add(child.id)
              queue.push(child.id)
            }
          }
        }

        const entryIdList = Array.from(toDeleteIds)
        for (const id of entryIdList) {
          await this.db.entries.update(id, { deletedAt: now, updatedAt: now })
        }

        // Cascade to answers & answerLinks
        const answers = await this.db.answers.where('entryId').anyOf(entryIdList).toArray()
        const answerIds: string[] = []
        for (const ans of answers) {
          if (!ans.deletedAt) {
            answerIds.push(ans.id)
            await this.db.answers.update(ans.id, { deletedAt: now, updatedAt: now })
          }
        }
        if (answerIds.length > 0) {
          const aLinks = await this.db.answerLinks.where('answerId').anyOf(answerIds).toArray()
          for (const link of aLinks) {
            if (!link.deletedAt) {
              await this.db.answerLinks.update(link.id, { deletedAt: now, updatedAt: now })
            }
          }
        }

        // Cascade to entryLinks referencing any deleted entry
        const [outLinks, inLinks] = await Promise.all([
          this.db.entryLinks.where('fromEntryId').anyOf(entryIdList).toArray(),
          this.db.entryLinks.where('toEntryId').anyOf(entryIdList).toArray(),
        ])
        for (const l of [...outLinks, ...inLinks]) {
          if (!l.deletedAt) {
            await this.db.entryLinks.update(l.id, { deletedAt: now, updatedAt: now })
          }
        }

        // Remove captureLinks & return filed captures without remaining links to Inbox
        const cLinks = await this.db.captureLinks.where('entryId').anyOf(entryIdList).toArray()
        const affectedCaptureIds = new Set<string>()
        for (const link of cLinks) {
          if (!link.deletedAt) {
            affectedCaptureIds.add(link.captureId)
            await this.db.captureLinks.update(link.id, { deletedAt: now, updatedAt: now })
          }
        }
        for (const capId of affectedCaptureIds) {
          const remaining = await this.db.captureLinks
            .where('captureId')
            .equals(capId)
            .filter((l) => !l.deletedAt)
            .count()
          if (remaining === 0) {
            const cap = await this.db.captures.get(capId)
            if (cap && !cap.deletedAt && cap.status === 'filed') {
              await this.db.captures.update(capId, { status: 'inbox', updatedAt: now })
            }
          }
        }
      }
    )
  }
}
