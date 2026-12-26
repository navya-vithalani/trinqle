import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type { DraftSpanItem, Span, SpanSourceType } from '../types'
import { findAutoTagMatches } from '../../core/autoTag'
import { generateUUIDv7 } from '../../core/ids'
import { scheduleFactsRebuildForDate } from './FactsRepository'
import { scheduleSearchIndexForDate } from './SearchIndexRepository'

export class SpanRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  async getSpansForSource(
    sourceType: SpanSourceType,
    sourceId: string,
    options: { includeRejected?: boolean } = {}
  ): Promise<Span[]> {
    const rows = await this.db.spans
      .where('[sourceType+sourceId]')
      .equals([sourceType, sourceId])
      .filter((s) => !s.deletedAt && (options.includeRejected || !s.rejected))
      .toArray()
    return rows.sort((a, b) => a.start - b.start || a.createdAt - b.createdAt)
  }

  async getSpansForDate(
    date: string,
    options: { includeRejected?: boolean } = {}
  ): Promise<Span[]> {
    const rows = await this.db.spans
      .where('date')
      .equals(date)
      .filter((s) => !s.deletedAt && (options.includeRejected || !s.rejected))
      .toArray()
    return rows.sort((a, b) => a.start - b.start || a.createdAt - b.createdAt)
  }

  async getAllSpans(options: { includeRejected?: boolean } = {}): Promise<Span[]> {
    return this.db.spans
      .filter((s) => !s.deletedAt && (options.includeRejected || !s.rejected))
      .toArray()
  }

  async createSpan(params: {
    id?: string
    sourceType: SpanSourceType
    sourceId: string
    date: string
    start: number
    end: number
    quote: string
    itemId: string
    rating?: number
    auto?: boolean
    rejected?: boolean
  }): Promise<Span> {
    if (params.start < 0 || params.end <= params.start) {
      throw new Error('Span offsets must satisfy 0 <= start < end')
    }
    const existing = await this.getSpansForSource(params.sourceType, params.sourceId, {
      includeRejected: true,
    })
    const dup = existing.find(
      (s) =>
        s.start === params.start &&
        s.end === params.end &&
        s.itemId === params.itemId &&
        Boolean(s.rejected) === Boolean(params.rejected)
    )
    if (dup) {
      if (params.rating !== undefined && params.rating !== dup.rating) {
        const updated: Span = {
          ...dup,
          rating: Math.min(10, Math.max(0, params.rating)),
          updatedAt: Date.now(),
        }
        await this.db.spans.put(updated)
        return updated
      }
      return dup
    }

    const now = Date.now()
    const span: Span = {
      id: params.id || generateUUIDv7(now),
      sourceType: params.sourceType,
      sourceId: params.sourceId,
      date: params.date,
      start: params.start,
      end: params.end,
      quote: params.quote,
      itemId: params.itemId,
      rating:
        typeof params.rating === 'number' && Number.isFinite(params.rating)
          ? Math.min(10, Math.max(0, params.rating))
          : undefined,
      auto: params.auto,
      rejected: params.rejected,
      createdAt: now,
      updatedAt: now,
    }
    await this.db.spans.put(span)
    scheduleFactsRebuildForDate(span.date, this.db)
    scheduleSearchIndexForDate(span.date, this.db)
    return span
  }

  async updateSpanRating(spanId: string, rating: number | undefined): Promise<Span | undefined> {
    const existing = await this.db.spans.get(spanId)
    if (!existing || existing.deletedAt) return undefined
    const nextRating =
      typeof rating === 'number' && Number.isFinite(rating)
        ? Math.min(10, Math.max(0, rating))
        : undefined
    const updated: Span = {
      ...existing,
      rating: nextRating,
      updatedAt: Date.now(),
    }
    await this.db.spans.put(updated)
    scheduleFactsRebuildForDate(updated.date, this.db)
    scheduleSearchIndexForDate(updated.date, this.db)
    return updated
  }

  /**
   * Removes a tag from its text. Automatic tags stay stored with `rejected: true`
   * so they are never auto-created again for that text; manual tags are soft-deleted.
   */
  async removeSpan(spanId: string): Promise<Span | undefined> {
    const existing = await this.db.spans.get(spanId)
    if (!existing || existing.deletedAt) return undefined
    const now = Date.now()
    const updated: Span = existing.auto
      ? { ...existing, rejected: true, updatedAt: now }
      : { ...existing, deletedAt: now, updatedAt: now }
    await this.db.spans.put(updated)
    scheduleFactsRebuildForDate(updated.date, this.db)
    scheduleSearchIndexForDate(updated.date, this.db)
    return updated
  }

  async restoreSpan(spanId: string): Promise<Span | undefined> {
    const existing = await this.db.spans.get(spanId)
    if (!existing) return undefined
    const updated: Span = {
      ...existing,
      deletedAt: undefined,
      rejected: false,
      updatedAt: Date.now(),
    }
    await this.db.spans.put(updated)
    scheduleFactsRebuildForDate(updated.date, this.db)
    scheduleSearchIndexForDate(updated.date, this.db)
    return updated
  }

  async updateSpanPositions(updates: Array<{ id: string; start: number; end: number }>): Promise<void> {
    if (updates.length === 0) return
    const now = Date.now()
    for (const u of updates) {
      await this.db.spans.update(u.id, {
        start: u.start,
        end: u.end,
        updatedAt: now,
      })
    }
  }

  async softDeleteSpans(spanIds: string[]): Promise<void> {
    if (spanIds.length === 0) return
    const now = Date.now()
    const dates = new Set<string>()
    for (const id of spanIds) {
      const sp = await this.db.spans.get(id)
      if (sp?.date) dates.add(sp.date)
      await this.db.spans.update(id, { deletedAt: now, updatedAt: now })
    }
    for (const d of dates) {
      scheduleFactsRebuildForDate(d, this.db)
      scheduleSearchIndexForDate(d, this.db)
    }
  }

  /**
   * Replaces all spans for `(sourceType, sourceId)` from a staged draft snapshot cleanly.
   */
  async syncDraftSpansForSource(params: {
    sourceType: SpanSourceType
    sourceId: string
    date: string
    draftSpans: DraftSpanItem[]
  }): Promise<void> {
    const now = Date.now()
    await this.db.transaction('rw', [this.db.spans, this.db.chapters], async () => {
      const existing = await this.getSpansForSource(params.sourceType, params.sourceId, {
        includeRejected: true,
      })
      const existingById = new Map(existing.map((s) => [s.id, s]))
      const nextIds = new Set(params.draftSpans.map((d) => d.id))

      for (const old of existing) {
        if (!nextIds.has(old.id)) {
          await this.db.spans.update(old.id, { deletedAt: now, updatedAt: now })
        }
      }

      for (const d of params.draftSpans) {
        if (d.start < 0 || d.end <= d.start) continue
        const prev = existingById.get(d.id)
        await this.db.spans.put({
          id: d.id,
          sourceType: params.sourceType,
          sourceId: params.sourceId,
          date: params.date,
          start: d.start,
          end: d.end,
          quote: d.quote,
          itemId: d.itemId,
          rating: d.rating,
          auto: d.auto,
          rejected: d.rejected,
          practice: prev?.practice,
          createdAt: prev?.createdAt ?? now,
          updatedAt: now,
        })
      }
    })
    scheduleFactsRebuildForDate(params.date, this.db)
    scheduleSearchIndexForDate(params.date, this.db)
  }

  /**
   * Computes and inserts any new auto-tag matches for `(sourceType, sourceId, text)`
   * without duplicating active spans or resurrecting rejected automatic spans.
   */
  async autoTagTextForSource(params: {
    sourceType: SpanSourceType
    sourceId: string
    date: string
    text: string
  }): Promise<Span[]> {
    if (!params.text.trim()) return []
    const [libraries, items, existing] = await Promise.all([
      this.db.libraries.filter((l) => !l.deletedAt && !l.retired).toArray(),
      this.db.items.filter((i) => !i.deletedAt && !i.retired).toArray(),
      this.getSpansForSource(params.sourceType, params.sourceId, { includeRejected: true }),
    ])
    const matches = findAutoTagMatches({
      text: params.text,
      libraries,
      items,
      existingSpans: existing,
    })
    if (matches.length === 0) return []
    const created: Span[] = []
    for (const m of matches) {
      const sp = await this.createSpan({
        sourceType: params.sourceType,
        sourceId: params.sourceId,
        date: params.date,
        start: m.start,
        end: m.end,
        quote: m.quote,
        itemId: m.itemId,
        auto: true,
      })
      created.push(sp)
    }
    return created
  }
}
