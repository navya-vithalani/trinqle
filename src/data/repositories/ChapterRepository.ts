import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type { Chapter } from '../types'
import { generateUUIDv7 } from '../../core/ids'
import { addDays } from '../../core/logicalDay'
import { LIMITS, clampText } from '../../core/limits'

export class ChapterRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  async getOpenChapter(): Promise<Chapter | undefined> {
    const allOpen = await this.db.chapters.where('status').equals('open').toArray()
    return allOpen.find((ch) => !ch.deletedAt)
  }

  async getChapterById(id: string): Promise<Chapter | undefined> {
    const ch = await this.db.chapters.get(id)
    return ch && !ch.deletedAt ? ch : undefined
  }

  async getAllChapters(): Promise<Chapter[]> {
    const all = await this.db.chapters.orderBy('startDate').toArray()
    return all.filter((ch) => !ch.deletedAt)
  }

  async getClosedChapters(): Promise<Chapter[]> {
    const all = await this.getAllChapters()
    return all.filter((ch) => ch.status === 'closed')
  }

  async getChaptersCount(): Promise<number> {
    return this.db.chapters.filter((ch) => !ch.deletedAt).count()
  }

  async getChapterForDate(date: string): Promise<Chapter | undefined> {
    const chapters = await this.getAllChapters()
    return chapters.find((ch) => {
      const start = ch.startDate
      const end = ch.endDate || ch.plannedEndDate
      return date >= start && date <= end
    })
  }

  async assertDateNotClosed(date: string): Promise<void> {
    const chapter = await this.getChapterForDate(date)
    if (chapter && chapter.status === 'closed') {
      throw new Error('Chapter is closed and write-protected')
    }
  }

  async createChapter(params: {
    startDate: string
    plannedEndDate?: string
    title?: string
    themeId?: string
    characterId?: string
    openingQuote?: Chapter['openingQuote']
  }): Promise<Chapter> {
    const now = Date.now()
    const plannedEndDate = params.plannedEndDate || addDays(params.startDate, 27)
    const [savedTheme, savedCharacter] = await Promise.all([
      this.db.settings.get('themeId'),
      this.db.settings.get('characterId'),
    ])

    const chapter: Chapter = {
      id: generateUUIDv7(now),
      title: params.title ? clampText(params.title, LIMITS.CHAPTER_NAME) : undefined,
      startDate: params.startDate,
      plannedEndDate,
      status: 'open',
      themeId:
        params.themeId ||
        (typeof savedTheme?.value === 'string' ? savedTheme.value : 'cutesy-light'),
      characterId:
        params.characterId ||
        (typeof savedCharacter?.value === 'string' ? savedCharacter.value : 'white-cat'),
      openingQuote: params.openingQuote,
      createdAt: now,
      updatedAt: now,
    }

    await this.db.chapters.add(chapter)
    return chapter
  }

  async updateChapter(chapter: Chapter): Promise<Chapter> {
    if (chapter.status === 'closed') {
      throw new Error('Chapter is closed and write-protected')
    }
    const updated: Chapter = {
      ...chapter,
      title: chapter.title ? clampText(chapter.title, LIMITS.CHAPTER_NAME) : undefined,
      summary: chapter.summary ? clampText(chapter.summary, LIMITS.CHAPTER_SUMMARY) : undefined,
      updatedAt: Date.now(),
    }
    await this.db.chapters.put(updated)
    return updated
  }
}
