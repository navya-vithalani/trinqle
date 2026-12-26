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
    sourceType?: 'answer' | 'entryLabel'
    sourceId?: string
    range?: { start: number; end: number }
    quote?: string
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

    const cleanLabel = params.label?.trim()
      ? clampText(params.label.trim(), LIMITS.SHORT_TEXT)
      : undefined

    // Plain entry-to-entry cross-links (no text range) deduplicate across directions.
    // Text-span EntryLinks allow distinct spans on text fields to link separately.
    const [outgoing, incoming] = await Promise.all([
      this.db.entryLinks.where('fromEntryId').equals(params.fromEntryId).toArray(),
      this.db.entryLinks.where('toEntryId').equals(params.fromEntryId).toArray(),
    ])
    if (!params.range) {
      const existing =
        outgoing.find((l) => !l.deletedAt && !l.range && l.toEntryId === params.toEntryId) ||
        incoming.find((l) => !l.deletedAt && !l.range && l.fromEntryId === params.toEntryId)

      if (existing) {
        if (cleanLabel !== undefined && cleanLabel !== existing.label) {
          if (!this.db.isDateClosed(existing.fromDate)) {
            const updated: EntryLink = {
              ...existing,
              label: cleanLabel,
              updatedAt: Date.now(),
            }
            await this.db.entryLinks.put(updated)
            return updated
          }
          // Existing link lives in a closed chapter; fall through to create a fresh outgoing link from the open entry
        } else {
          return existing
        }
      }
    } else if (params.sourceId) {
      const sameSpan = outgoing.find(
        (l) =>
          !l.deletedAt &&
          l.toEntryId === params.toEntryId &&
          l.sourceType === params.sourceType &&
          l.sourceId === params.sourceId &&
          l.range?.start === params.range?.start &&
          l.range?.end === params.range?.end
      )
      if (sameSpan) return sameSpan
    }

    const now = Date.now()
    const link: EntryLink = {
      id: generateUUIDv7(now),
      fromEntryId: params.fromEntryId,
      toEntryId: params.toEntryId,
      fromDate: fromEntry.date,
      label: cleanLabel,
      sourceType: params.sourceType,
      sourceId: params.sourceId,
      range: params.range,
      quote: params.quote,
      createdAt: now,
      updatedAt: now,
    }
    await this.db.entryLinks.put(link)
    return link
  }

  async getSpanLinksForEntry(entryId: string): Promise<EntryLink[]> {
    const outgoing = await this.db.entryLinks.where('fromEntryId').equals(entryId).toArray()
    return outgoing
      .filter((l) => !l.deletedAt && Boolean(l.range))
      .sort((a, b) => (a.range?.start ?? 0) - (b.range?.start ?? 0))
  }

  async updateSpanLinkRange(
    linkId: string,
    range: { start: number; end: number },
    quote?: string
  ): Promise<void> {
    const existing = await this.db.entryLinks.get(linkId)
    if (!existing || existing.deletedAt) return
    await this.db.entryLinks.update(linkId, {
      range,
      ...(quote !== undefined ? { quote } : {}),
      updatedAt: Date.now(),
    })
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
