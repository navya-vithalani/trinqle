import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type { Day } from '../types'
import { LIMITS, clampText } from '../../core/limits'
import { getLocalTimeZone } from '../../core/logicalDay'
import { scheduleFactsRebuildForDate } from './FactsRepository'
import { scheduleSearchIndexForDate } from './SearchIndexRepository'

export class DayRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  async getDay(date: string): Promise<Day | undefined> {
    const day = await this.db.days.get(date)
    return day && !day.deletedAt ? day : undefined
  }

  async getAllDays(): Promise<Day[]> {
    return this.db.days.filter((d) => !d.deletedAt).toArray()
  }

  async getDaysInDateRange(startDate: string, endDate: string): Promise<Day[]> {
    return this.db.days
      .where('date')
      .between(startDate, endDate, true, true)
      .and((d) => !d.deletedAt)
      .toArray()
  }

  async getTotalDaysCount(): Promise<number> {
    return this.db.days.filter((d) => !d.deletedAt).count()
  }

  async saveDay(day: Day): Promise<Day> {
    const now = Date.now()
    const sanitized: Day = {
      ...day,
      title: day.title !== undefined ? clampText(day.title, LIMITS.DAY_TITLE) : undefined,
      highlight: day.highlight !== undefined ? clampText(day.highlight, LIMITS.LONG_TEXT) : undefined,
      updatedAt: day.updatedAt ?? now,
      tz: day.tz || getLocalTimeZone(),
    }
    await this.db.days.put(sanitized)
    scheduleFactsRebuildForDate(sanitized.date, this.db)
    scheduleSearchIndexForDate(sanitized.date, this.db)
    return sanitized
  }

  async markDaySaved(date: string, chapterId?: string, savedAt: number = Date.now()): Promise<Day> {
    const existing = await this.getDay(date)
    const day: Day = existing
      ? {
          ...existing,
          chapterId: chapterId ?? existing.chapterId,
          savedAt,
          updatedAt: Date.now(),
        }
      : {
          date,
          chapterId,
          savedAt,
          updatedAt: Date.now(),
          tz: getLocalTimeZone(),
        }
    return this.saveDay(day)
  }

  async reopenSavedDay(date: string): Promise<Day | undefined> {
    const existing = await this.getDay(date)
    if (!existing) return undefined
    const updated: Day = {
      ...existing,
      savedAt: undefined,
      editedAt: Date.now(),
      updatedAt: Date.now(),
    }
    return this.saveDay(updated)
  }
}
