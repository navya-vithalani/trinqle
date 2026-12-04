import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type { Day, Answer, AnswerLink } from '../types'
import { ChapterRepository } from './ChapterRepository'
import { LIMITS, clampText } from '../../core/limits'

export class DayRepository {
  private chapterRepo: ChapterRepository

  constructor(private db: TrinqleDB = defaultDb) {
    this.chapterRepo = new ChapterRepository(this.db)
  }

  async getDay(date: string): Promise<Day | undefined> {
    const day = await this.db.days.get(date)
    return day && !day.deletedAt ? day : undefined
  }

  async getDaysInDateRange(startDate: string, endDate: string): Promise<Day[]> {
    return this.db.days
      .where('date')
      .between(startDate, endDate, true, true)
      .and((d) => !d.deletedAt)
      .toArray()
  }

  async getAnswersForDate(date: string): Promise<Answer[]> {
    return this.db.answers
      .where('date')
      .equals(date)
      .and((a) => !a.deletedAt)
      .toArray()
  }

  async getAllAnswers(): Promise<Answer[]> {
    return this.db.answers.filter((a) => !a.deletedAt).toArray()
  }

  async getAnswersInDateRange(startDate: string, endDate: string): Promise<Answer[]> {
    return this.db.answers
      .where('date')
      .between(startDate, endDate, true, true)
      .and((a) => !a.deletedAt)
      .toArray()
  }

  async getAnswersForPart(partId: string): Promise<Answer[]> {
    return this.db.answers
      .where('partId')
      .equals(partId)
      .and((a) => !a.deletedAt)
      .toArray()
  }

  async getAnswerLinksForDate(date: string): Promise<AnswerLink[]> {
    return this.db.answerLinks
      .where('date')
      .equals(date)
      .and((l) => !l.deletedAt)
      .toArray()
  }

  async getAnswerLinksInDateRange(startDate: string, endDate: string): Promise<AnswerLink[]> {
    return this.db.answerLinks
      .where('date')
      .between(startDate, endDate, true, true)
      .and((l) => !l.deletedAt)
      .toArray()
  }

  /**
   * Saves a day entry along with all its answers and library answer links.
   * Write-protected: throws if the day belongs to a closed chapter.
   * Preserves existing `createdAt` on edited answers (required for added-later split).
   */
  async saveDay(
    day: Day,
    answers: Answer[],
    answerLinks: AnswerLink[] = [],
    options?: { replacePartIds?: string[] }
  ): Promise<void> {
    await this.chapterRepo.assertDateNotClosed(day.date)
    const now = Date.now()

    const sanitizedDay: Day = {
      ...day,
      title: day.title !== undefined ? clampText(day.title, LIMITS.DAY_TITLE) : undefined,
      highlights:
        day.highlights !== undefined ? clampText(day.highlights, LIMITS.DAY_HIGHLIGHTS) : undefined,
      updatedAt: day.updatedAt ?? now,
    }

    await this.db.transaction(
      'rw',
      [this.db.days, this.db.answers, this.db.answerLinks, this.db.chapters],
      async () => {
        await this.chapterRepo.assertDateNotClosed(sanitizedDay.date)
        const existingAnswers = await this.db.answers.where('date').equals(sanitizedDay.date).toArray()
        const existingCreatedAtMap = new Map<string, number>()
        for (const ea of existingAnswers) {
          existingCreatedAtMap.set(`${ea.date}|${ea.partId}|${ea.instance}`, ea.createdAt)
        }

        const sanitizedAnswers: Answer[] = answers.map((a) => {
          const key = `${a.date}|${a.partId}|${a.instance}`
          const preservedCreatedAt = existingCreatedAtMap.get(key) ?? a.createdAt
          return {
            ...a,
            createdAt: preservedCreatedAt,
            value: typeof a.value === 'string' ? clampText(a.value, LIMITS.LONG_TEXT) : a.value,
          }
        })

        await this.db.days.put(sanitizedDay)

        if (options?.replacePartIds) {
          const replaceSet = new Set(options.replacePartIds)
          const toDeleteAnswers = existingAnswers.filter((ea) => replaceSet.has(ea.partId))
          const replacedAnswerIds = new Set(toDeleteAnswers.map((ea) => ea.id))
          if (toDeleteAnswers.length > 0) {
            await this.db.answers.bulkDelete(toDeleteAnswers.map((ea) => ea.id))
          }
          if (sanitizedAnswers.length > 0) {
            await this.db.answers.bulkPut(sanitizedAnswers)
          }
          const existingLinks = await this.db.answerLinks.where('date').equals(sanitizedDay.date).toArray()
          const submittedAnswerIds = new Set(sanitizedAnswers.map((sa) => sa.id))
          const linkIdsToDelete = existingLinks
            .filter((lnk) => replacedAnswerIds.has(lnk.answerId) || submittedAnswerIds.has(lnk.answerId))
            .map((lnk) => lnk.id)
          if (linkIdsToDelete.length > 0) {
            await this.db.answerLinks.bulkDelete(linkIdsToDelete)
          }
          if (answerLinks.length > 0) {
            await this.db.answerLinks.bulkPut(answerLinks)
          }
        } else {
          await this.db.answers.where('date').equals(sanitizedDay.date).delete()
          if (sanitizedAnswers.length > 0) {
            await this.db.answers.bulkPut(sanitizedAnswers)
          }
          await this.db.answerLinks.where('date').equals(sanitizedDay.date).delete()
          if (answerLinks.length > 0) {
            await this.db.answerLinks.bulkPut(answerLinks)
          }
        }
      }
    )
  }

  /**
   * Soft deletes a day and its answers.
   */
  async deleteDay(date: string): Promise<void> {
    await this.chapterRepo.assertDateNotClosed(date)
    const now = Date.now()

    await this.db.transaction('rw', [this.db.days, this.db.answers, this.db.answerLinks], async () => {
      const existingDay = await this.db.days.get(date)
      if (existingDay) {
        await this.db.days.put({ ...existingDay, deletedAt: now, updatedAt: now })
      }

      const answers = await this.db.answers.where('date').equals(date).toArray()
      for (const a of answers) {
        await this.db.answers.put({ ...a, deletedAt: now, updatedAt: now })
      }

      const links = await this.db.answerLinks.where('date').equals(date).toArray()
      for (const l of links) {
        await this.db.answerLinks.put({ ...l, deletedAt: now, updatedAt: now })
      }
    })
  }

  async getAllDays(): Promise<Day[]> {
    return this.db.days.filter((d) => !d.deletedAt).toArray()
  }

  async getTotalDaysCount(): Promise<number> {
    return this.db.days.count()
  }
}
