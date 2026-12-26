import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type { BookPick, SavedChart } from '../types'
import { generateUUIDv7 } from '../../core/ids'

export class SavedChartRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  async getAll(): Promise<SavedChart[]> {
    return this.db.savedCharts.filter((c) => !c.deletedAt).toArray()
  }

  async getHomeCharts(): Promise<SavedChart[]> {
    const all = await this.db.savedCharts
      .filter((c) => !c.deletedAt && c.onHome)
      .toArray()
    return all.sort((a, b) => (a.homeOrder ?? 999) - (b.homeOrder ?? 999))
  }

  async saveChart(params: {
    id?: string
    kind: 'premade' | 'custom'
    title?: string
    spec: Record<string, unknown>
    starred?: boolean
    onHome?: boolean
    homeOrder?: number
  }): Promise<SavedChart> {
    const now = Date.now()
    const existing = params.id ? await this.db.savedCharts.get(params.id) : undefined
    const chart: SavedChart = {
      id: existing?.id || params.id || generateUUIDv7(now),
      kind: params.kind,
      title: params.title ?? existing?.title,
      spec: params.spec,
      starred: params.starred ?? existing?.starred ?? false,
      onHome: params.onHome ?? existing?.onHome ?? false,
      homeOrder: 'homeOrder' in params ? params.homeOrder : existing?.homeOrder,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    }
    await this.db.savedCharts.put(chart)
    return chart
  }

  async deleteChart(id: string): Promise<void> {
    const existing = await this.db.savedCharts.get(id)
    if (existing) {
      await this.db.savedCharts.put({ ...existing, deletedAt: Date.now(), updatedAt: Date.now() })
    }
  }
}

export class BookPickRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  async getByChapter(chapterId: string): Promise<BookPick[]> {
    const all = await this.db.bookPicks
      .where('chapterId')
      .equals(chapterId)
      .filter((p) => !p.deletedAt)
      .toArray()
    return all.sort((a, b) => a.order - b.order)
  }

  async addPick(params: {
    chapterId: string
    type: string
    ref: unknown
    order?: number
  }): Promise<BookPick> {
    const now = Date.now()
    const existing = await this.getByChapter(params.chapterId)
    const order = params.order ?? existing.length
    const pick: BookPick = {
      id: generateUUIDv7(now),
      chapterId: params.chapterId,
      type: params.type,
      ref: params.ref,
      order,
      createdAt: now,
      updatedAt: now,
    }
    await this.db.bookPicks.put(pick)
    return pick
  }

  async removePick(id: string): Promise<void> {
    await this.db.bookPicks.delete(id)
  }
}
