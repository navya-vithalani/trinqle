import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type {
  Chapter,
  ChapterFrozen,
  ChapterPhoto,
  ChapterReflections,
  FormSnapshotData,
  ReflectionBlock,
} from '../types'
import { generateUUIDv7 } from '../../core/ids'
import { addDays } from '../../core/logicalDay'
import {
  isPlannedEndDateValid,
  MIN_CHAPTER_DAYS,
  MAX_CHAPTER_DAYS,
} from '../../core/chapters'
import { LIMITS, clampText } from '../../core/limits'
import { buildFrozenChapter, readChapterFrozen } from '../../core/freeze'
import { buildDailyMetricsTable } from '../../core/metrics/calculator'
import { dayRatingToEngineScore } from '../../core/colors'
import { mean, standardDeviation } from '../../core/engine/stats'
import { filterActiveItems } from '../../core/effectiveDating'

export class ChapterRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  async getOpenChapter(): Promise<Chapter | undefined> {
    return this.db.chapters.where('status').equals('open').first()
  }

  async getChapterById(id: string): Promise<Chapter | undefined> {
    return this.db.chapters.get(id)
  }

  async getAllChapters(): Promise<Chapter[]> {
    return this.db.chapters.orderBy('startDate').toArray()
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

  async assertChapterIsOpen(chapterId: string): Promise<void> {
    const chapter = await this.getChapterById(chapterId)
    if (!chapter || chapter.status === 'closed') {
      throw new Error('Chapter is closed and write-protected')
    }
  }

  private async captureFormSnapshot(asOfDate: string): Promise<FormSnapshotData> {
    const [sections, questions, parts, libraries] = await Promise.all([
      this.db.sections.orderBy('order').filter((s) => !s.deletedAt).toArray(),
      this.db.questions.orderBy('order').filter((q) => !q.deletedAt).toArray(),
      this.db.parts.orderBy('order').filter((p) => !p.deletedAt).toArray(),
      this.db.libraries.filter((l) => !l.deletedAt && !l.retired).toArray(),
    ])
    return {
      sections: filterActiveItems(sections, asOfDate),
      questions: filterActiveItems(questions, asOfDate),
      parts: filterActiveItems(parts, asOfDate),
      libraries,
    }
  }

  async createChapter(params: {
    startDate: string
    plannedEndDate?: string
    title?: string
    themeId?: string
    characterId?: string
  }): Promise<Chapter> {
    const now = Date.now()
    const plannedEndDate = params.plannedEndDate || addDays(params.startDate, 27) // 28 days default
    const formSnapshotStart = await this.captureFormSnapshot(params.startDate)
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
      formSnapshotStart,
      createdAt: now,
      updatedAt: now,
    }

    await this.db.chapters.add(chapter)
    return chapter
  }

  async getChaptersCount(): Promise<number> {
    return this.db.chapters.count()
  }

  async updateChapter(chapter: Chapter): Promise<Chapter> {
    const existing = await this.getChapterById(chapter.id)
    if (existing && existing.status === 'closed') {
      throw new Error('Chapter is closed and write-protected')
    }
    const sanitized: Chapter = {
      ...chapter,
      title: chapter.title !== undefined ? clampText(chapter.title, LIMITS.CHAPTER_NAME) : undefined,
      summary: chapter.summary !== undefined ? clampText(chapter.summary, LIMITS.CHAPTER_SUMMARY) : undefined,
      backCoverText:
        chapter.backCoverText !== undefined
          ? clampText(chapter.backCoverText, LIMITS.BACK_COVER_TEXT)
          : undefined,
    }
    await this.db.chapters.put(sanitized)
    return sanitized
  }

  async updatePlannedEndDate(
    chapterId: string,
    plannedEndDate: string,
    todayDate?: string
  ): Promise<Chapter> {
    const chapter = await this.getChapterById(chapterId)
    if (!chapter) throw new Error(`Chapter ${chapterId} not found`)
    if (chapter.status === 'closed') throw new Error('Chapter is closed and write-protected')

    if (!isPlannedEndDateValid(chapter.startDate, plannedEndDate, todayDate)) {
      throw new Error(
        `Planned end date must be ${MIN_CHAPTER_DAYS} to ${MAX_CHAPTER_DAYS} days from start date and at least 3 days from today`
      )
    }

    const updated: Chapter = {
      ...chapter,
      plannedEndDate,
      updatedAt: Date.now(),
    }
    await this.db.chapters.put(updated)
    return updated
  }

  async getReflections(chapterId: string): Promise<ChapterReflections> {
    const chapter = await this.getChapterById(chapterId)
    return chapter?.reflections || { version: 1, blocks: [] }
  }

  async saveReflections(chapterId: string, blocks: ReflectionBlock[]): Promise<ChapterReflections> {
    const chapter = await this.getChapterById(chapterId)
    if (!chapter) throw new Error(`Chapter ${chapterId} not found`)
    if (chapter.status === 'closed') throw new Error('Chapter is closed and write-protected')

    const sanitizedBlocks = blocks.slice(0, LIMITS.MAX_REFLECTION_BLOCKS).map((b, idx) => ({
      ...b,
      title: clampText(b.title, LIMITS.REFLECTION_TITLE),
      text: b.kind === 'answer' ? b.text : clampText(b.text, LIMITS.REFLECTION_TEXT),
      order: idx,
    }))
    const reflections: ChapterReflections = { version: 1, blocks: sanitizedBlocks }

    await this.db.chapters.put({
      ...chapter,
      reflections,
      updatedAt: Date.now(),
    })

    return reflections
  }

  async getChapterPhotos(chapterId: string): Promise<ChapterPhoto[]> {
    const rows = await this.db.chapterPhotos
      .where('chapterId')
      .equals(chapterId)
      .filter((p) => !p.deletedAt)
      .toArray()
    return rows.sort((a, b) => a.order - b.order)
  }

  async saveChapterPhotos(
    chapterId: string,
    photos: Array<{ blob: Blob; caption?: string; isCover?: boolean }>
  ): Promise<ChapterPhoto[]> {
    await this.assertChapterIsOpen(chapterId)
    const now = Date.now()
    const records: ChapterPhoto[] = photos.map((p, idx) => ({
      id: generateUUIDv7(now + idx),
      chapterId,
      blob: p.blob,
      order: idx,
      caption: p.caption,
      isCover: p.isCover ?? idx === 0,
      createdAt: now,
      updatedAt: now,
    }))

    await this.db.transaction('rw', this.db.chapterPhotos, async () => {
      await this.db.chapterPhotos.where('chapterId').equals(chapterId).delete()
      if (records.length > 0) {
        await this.db.chapterPhotos.bulkPut(records)
      }
    })

    return records
  }

  async getChapterFrozen(chapterId: string): Promise<ChapterFrozen | undefined> {
    const raw = await this.db.chapterFrozen.get(chapterId)
    return readChapterFrozen(raw)
  }

  async closeChapter(
    chapterId: string,
    frozen: ChapterFrozen,
    title?: string,
    summary?: string,
    photos?: Blob[],
    endDate?: string
  ): Promise<Chapter> {
    const chapter = await this.getChapterById(chapterId)
    if (!chapter) throw new Error(`Chapter ${chapterId} not found`)
    if (chapter.status === 'closed') throw new Error('Chapter is already closed')

    const now = Date.now()
    const cleanTitle = title ? clampText(title, LIMITS.CHAPTER_NAME) : chapter.title
    const cleanSummary = summary ? clampText(summary, LIMITS.CHAPTER_SUMMARY) : chapter.summary
    const resolvedEndDate = endDate || chapter.plannedEndDate

    const updated: Chapter = {
      ...chapter,
      title: cleanTitle,
      summary: cleanSummary,
      status: 'closed',
      endDate: resolvedEndDate,
      closedAt: now,
      updatedAt: now,
    }

    await this.db.transaction(
      'rw',
      [this.db.chapters, this.db.chapterPhotos, this.db.chapterFrozen],
      async () => {
        if (photos && photos.length > 0) {
          await this.db.chapterPhotos.where('chapterId').equals(chapterId).delete()
          const photoRows: ChapterPhoto[] = photos.map((blob, idx) => ({
            id: generateUUIDv7(now + idx),
            chapterId,
            blob,
            order: idx,
            isCover: idx === 0,
            createdAt: now,
            updatedAt: now,
          }))
          await this.db.chapterPhotos.bulkPut(photoRows)
        }

        await this.db.chapterFrozen.put({
          ...frozen,
          chapterId,
          title: cleanTitle,
          summary: cleanSummary,
          endDate: resolvedEndDate,
        })

        await this.db.chapters.put(updated)
      }
    )

    return updated
  }

  /**
   * Builds the complete ChapterFrozen payload from current DB state,
   * closes the chapter, and auto-creates the next chapter starting the next day.
   */
  async closeChapterWithCeremony(params: {
    chapterId: string
    title?: string
    summary?: string
    photos?: Blob[]
    endDate: string
  }): Promise<{ closedChapter: Chapter; nextChapter: Chapter }> {
    const chapter = await this.getChapterById(params.chapterId)
    if (!chapter) throw new Error(`Chapter ${params.chapterId} not found`)

    const days = await this.db.days
      .where('chapterId')
      .equals(chapter.id)
      .filter((d) => !d.deletedAt)
      .toArray()

    const sections = await this.db.sections.filter((s) => !s.deletedAt).toArray()
    const questions = await this.db.questions.filter((q) => !q.deletedAt).toArray()
    const parts = await this.db.parts.filter((p) => !p.deletedAt).toArray()
    const libraries = await this.db.libraries.filter((l) => !l.deletedAt).toArray()
    const items = await this.db.items.filter((i) => !i.deletedAt).toArray()

    const dayDates = new Set(days.map((d) => d.date))
    const allAnswers = await this.db.answers.filter((a) => !a.deletedAt).toArray()
    const chapterAnswers = allAnswers.filter((a) => dayDates.has(a.date))
    const allLinks = await this.db.answerLinks.filter((l) => !l.deletedAt).toArray()
    const chapterLinks = allLinks.filter((l) => dayDates.has(l.date))

    const allQotd = await this.db.qotdEntries.filter((q) => !q.deletedAt).toArray()
    const qotdEntries = allQotd.filter((q) => q.date >= chapter.startDate && q.date <= params.endDate)
    const bookPicks = await this.db.bookPicks
      .where('chapterId')
      .equals(chapter.id)
      .filter((p) => !p.deletedAt)
      .toArray()

    const allRuns = await this.db.runs.filter((r) => !r.deletedAt).toArray()
    allRuns.sort((a, b) => b.at - a.at)
    const latestRun = allRuns[0]
    const chapterInsights = latestRun
      ? await this.db.insights
          .where('runId')
          .equals(latestRun.id)
          .filter((ins) => !ins.deletedAt && ins.status === 'active')
          .toArray()
      : []

    const frozen = buildFrozenChapter({
      chapter,
      days,
      answers: chapterAnswers,
      answerLinks: chapterLinks,
      items,
      insights: chapterInsights,
      qotdEntries,
      bookPicks,
      sections,
      questions,
      parts,
      libraries,
      title: params.title,
      summary: params.summary,
      endDate: params.endDate,
    })

    const closedChapter = await this.closeChapter(
      chapter.id,
      frozen,
      params.title,
      params.summary,
      params.photos,
      params.endDate
    )

    try {
      const table = buildDailyMetricsTable(days, chapterAnswers, questions, parts)
      const now = Date.now()
      const metricBuckets = new Map<string, number[][]>()

      const ratingBuckets: number[][] = [[], [], [], [], [], [], []]
      for (const d of days) {
        const score = dayRatingToEngineScore(d.dayRating)
        if (score !== null) {
          const wd = new Date(d.date + 'T00:00:00').getDay()
          ratingBuckets[wd].push(score)
        }
      }
      metricBuckets.set('derived.dayRating', ratingBuckets)

      for (const m of table.metrics) {
        if (m.partKind !== 'scale' && m.partKind !== 'number' && m.partKind !== 'timerange') {
          continue
        }
        const buckets: number[][] = [[], [], [], [], [], [], []]
        for (const row of table.rows) {
          const val = row.values[m.key]
          if (typeof val === 'number' && !Number.isNaN(val)) {
            const wd = new Date(row.date + 'T00:00:00').getDay()
            buckets[wd].push(val)
          }
        }
        metricBuckets.set(m.key, buckets)
      }

      for (const [metricKey, buckets] of metricBuckets.entries()) {
        const totalN = buckets.reduce((acc, b) => acc + b.length, 0)
        if (totalN === 0) continue
        const weekdayMean = buckets.map((b) => (b.length > 0 ? Number(mean(b).toFixed(2)) : 0))
        const weekdaySd = buckets.map((b) =>
          b.length > 1 ? Number(standardDeviation(b).toFixed(2)) : 0
        )
        const existing = await this.db.baselines.where('metricKey').equals(metricKey).first()
        await this.db.baselines.put({
          id: existing?.id || generateUUIDv7(now),
          metricKey,
          weekdayMean,
          weekdaySd,
          n: totalN,
          asOfChapterId: closedChapter.id,
          createdAt: existing?.createdAt || now,
          updatedAt: now,
        })
      }
    } catch {
      // Non-fatal baseline update failure must not block chapter close
    }

    const nextStartDate = addDays(params.endDate, 1)
    const nextChapter = await this.createChapter({
      startDate: nextStartDate,
      themeId: chapter.themeId,
      characterId: chapter.characterId,
    })

    return { closedChapter, nextChapter }
  }
}
