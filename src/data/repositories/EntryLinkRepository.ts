import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type { Entry, EntryLink } from '../types'
import { generateUUIDv7 } from '../../core/ids'
import { LIMITS, clampText } from '../../core/limits'

export interface RelatedEntrySummary {
  link: EntryLink
  entry: Entry
  direction: 'outgoing' | 'incoming'
}

export class EntryLinkRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  /**
   * Relates `fromEntryId` to `toEntryId` without nesting.
   * Uses `fromDate` (the source entry's date) for closed-chapter write protection,
   * allowing an open-chapter entry to reference a closed-chapter entry without mutating it.
   */
  async linkEntries(params: {
    fromEntryId: string
    toEntryId: string
    label?: string
  }): Promise<EntryLink> {
    if (!params.fromEntryId || !params.toEntryId) {
      throw new Error('Both source and target entry IDs are required')
    }
    if (params.fromEntryId === params.toEntryId) {
      throw new Error('An entry cannot link to itself')
    }

    const [fromEntry, toEntry] = await Promise.all([
      this.db.entries.get(params.fromEntryId),
      this.db.entries.get(params.toEntryId),
    ])
    if (!fromEntry || fromEntry.deletedAt) {
      throw new Error('Source entry not found')
    }
    if (!toEntry || toEntry.deletedAt) {
      throw new Error('Target entry not found')
    }

    // Check for an existing live link in either direction
    const [outgoing, incoming] = await Promise.all([
      this.db.entryLinks.where('fromEntryId').equals(params.fromEntryId).toArray(),
      this.db.entryLinks.where('toEntryId').equals(params.fromEntryId).toArray(),
    ])
    const existing =
      outgoing.find((l) => !l.deletedAt && l.toEntryId === params.toEntryId) ||
      incoming.find((l) => !l.deletedAt && l.fromEntryId === params.toEntryId)

    const cleanLabel = params.label?.trim()
      ? clampText(params.label.trim(), LIMITS.SHORT_TEXT)
      : undefined

    if (existing) {
      if (cleanLabel !== undefined && cleanLabel !== existing.label) {
        const updated: EntryLink = {
          ...existing,
          label: cleanLabel,
          updatedAt: Date.now(),
        }
        await this.db.entryLinks.put(updated)
        return updated
      }
      return existing
    }

    const now = Date.now()
    const link: EntryLink = {
      id: generateUUIDv7(now),
      fromEntryId: params.fromEntryId,
      toEntryId: params.toEntryId,
      fromDate: fromEntry.date,
      label: cleanLabel,
      createdAt: now,
      updatedAt: now,
    }
    await this.db.entryLinks.put(link)
    return link
  }

  async unlinkEntries(linkId: string): Promise<void> {
    const existing = await this.db.entryLinks.get(linkId)
    if (!existing || existing.deletedAt) return
    await this.db.entryLinks.update(linkId, {
      deletedAt: Date.now(),
      updatedAt: Date.now(),
    })
  }

  async getLinksForEntry(entryId: string): Promise<EntryLink[]> {
    const [outgoing, incoming] = await Promise.all([
      this.db.entryLinks.where('fromEntryId').equals(entryId).toArray(),
      this.db.entryLinks.where('toEntryId').equals(entryId).toArray(),
    ])
    const byId = new Map<string, EntryLink>()
    for (const l of [...outgoing, ...incoming]) {
      if (!l.deletedAt) byId.set(l.id, l)
    }
    return Array.from(byId.values()).sort((a, b) => a.createdAt - b.createdAt)
  }

  async getRelatedEntries(entryId: string): Promise<RelatedEntrySummary[]> {
    const links = await this.getLinksForEntry(entryId)
    if (links.length === 0) return []
    const otherIds = links.map((l) =>
      l.fromEntryId === entryId ? l.toEntryId : l.fromEntryId
    )
    const entries = await this.db.entries.bulkGet(otherIds)
    const result: RelatedEntrySummary[] = []
    links.forEach((link, idx) => {
      const target = entries[idx]
      if (target && !target.deletedAt) {
        result.push({
          link,
          entry: target,
          direction: link.fromEntryId === entryId ? 'outgoing' : 'incoming',
        })
      }
    })
    return result
  }
}
