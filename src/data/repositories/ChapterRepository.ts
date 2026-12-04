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
  calculateChapterDuration,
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
    openingQuote?: Chapter['openingQuote']
  }): Promise<Chapter> {
    const now = Date.now()
    const plannedEndDate = params.plannedEndDate || addDays(params.startDate, 27) // 28 days default
    const hasPreviousChapter = await this.db.chapters.filter((chapter) => !chapter.deletedAt).count()
    const formSnapshotStart = hasPreviousChapter
      ? await this.captureFormSnapshot(params.startDate)
      : { sections: [], questions: [], parts: [], libraries: [] }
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
    if (existing?.openingQuote && JSON.stringify(existing.openingQuote) !== JSON.stringify(chapter.openingQuote)) {
      throw new Error('The chapter opening line cannot be changed after it is saved')
    }
    if (chapter.openingQuote && chapter.openingQuote.text.length > 200) {
      throw new Error('The chapter opening line must be 200 characters or fewer')
    }
    const sanitized: Chapter = {
      ...chapter,
      title: chapter.title !== undefined ? clampText(chapter.title, LIMITS.CHAPTER_NAME) : undefined,
      backCoverText:
        chapter.backCoverText !== undefined
          ? clampText(chapter.backCoverText, LIMITS.BACK_COVER_TEXT)
          : undefined,
    }
    await this.db.chapters.put(sanitized)
    return sanitized
  }

  async consumeStorybookPreview(chapterId: string, todayLogicalDate: string): Promise<Chapter> {
    const chapter = await this.getChapterById(chapterId)
    if (!chapter || chapter.status !== 'open') throw new Error('Only an open chapter can be previewed')
    const remainingDays = calculateChapterDuration(todayLogicalDate, chapter.plannedEndDate)
    if (remainingDays < 1 || remainingDays > 3) {
      throw new Error('Storybook preview opens only in the final two days')
    }
    if ((chapter.previewCount ?? 0) >= 3) throw new Error('No Storybook previews remain')
    const updated = { ...chapter, previewCount: (chapter.previewCount ?? 0) + 1, updatedAt: Date.now() }
    await this.db.chapters.put(updated)
    return updated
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

  async addChapterPhoto(params: {
    chapterId: string
    blob: Blob
    caption?: string
    isCover?: boolean
    order?: number
  }): Promise<ChapterPhoto> {
    await this.assertChapterIsOpen(params.chapterId)
    const now = Date.now()
    const existing = await this.getChapterPhotos(params.chapterId)
    const photo: ChapterPhoto = {
      id: generateUUIDv7(now),
      chapterId: params.chapterId,
      blob: params.blob,
      order: params.order ?? existing.length,
      caption: params.caption,
      isCover: Boolean(params.isCover),
      createdAt: now,
      updatedAt: now,
    }
    await this.db.chapterPhotos.put(photo)
    return photo
  }

  async updateChapterPhoto(photo: ChapterPhoto): Promise<ChapterPhoto> {
    await this.assertChapterIsOpen(photo.chapterId)
    const updated: ChapterPhoto = { ...photo, updatedAt: Date.now() }
    await this.db.chapterPhotos.put(updated)
    return updated
  }

  async deleteChapterPhoto(photoId: string): Promise<void> {
    const existing = await this.db.chapterPhotos.get(photoId)
    if (!existing) return
    await this.assertChapterIsOpen(existing.chapterId)
    await this.db.chapterPhotos.delete(photoId)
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
    endDate?: string,
    closingQuote?: Chapter['closingQuote']
  ): Promise<Chapter> {
    const chapter = await this.getChapterById(chapterId)
    if (!chapter) throw new Error(`Chapter ${chapterId} not found`)
    if (chapter.status === 'closed') throw new Error('Chapter is already closed')
    if (closingQuote && closingQuote.text.length > 200) {
      throw new Error('The chapter closing line must be 200 characters or fewer')
    }

    const now = Date.now()
    const cleanTitle = title ? clampText(title, LIMITS.CHAPTER_NAME) : chapter.title
    const cleanSummary = summary ? clampText(summary, LIMITS.CHAPTER_SUMMARY) : chapter.summary
    const resolvedEndDate = endDate || chapter.plannedEndDate
    const resolvedClosingQuote = closingQuote ?? chapter.closingQuote

    const updated: Chapter = {
      ...chapter,
      title: cleanTitle,
      summary: cleanSummary,
      closingQuote: resolvedClosingQuote,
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
          closingQuote: resolvedClosingQuote,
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
  async closeChapterWithCeremony(
    params: {
      chapterId: string
      title?: string
      summary?: string
      photos?: Blob[]
      endDate: string
      closingQuote?: Chapter['closingQuote']
      createNextChapter: false
    }
  ): Promise<{ closedChapter: Chapter }>
  async closeChapterWithCeremony(
    params: {
      chapterId: string
      title?: string
      summary?: string
      photos?: Blob[]
      endDate: string
      closingQuote?: Chapter['closingQuote']
      createNextChapter?: true
    }
  ): Promise<{ closedChapter: Chapter; nextChapter: Chapter }>
  async closeChapterWithCeremony(params: {
    chapterId: string
    title?: string
    summary?: string
    photos?: Blob[]
    endDate: string
    closingQuote?: Chapter['closingQuote']
    createNextChapter?: boolean
  }): Promise<{ closedChapter: Chapter; nextChapter?: Chapter }> {
    const baseChapter = await this.getChapterById(params.chapterId)
    if (!baseChapter) throw new Error(`Chapter ${params.chapterId} not found`)
    const chapter = params.closingQuote
      ? { ...baseChapter, closingQuote: params.closingQuote }
      : baseChapter

    const days = await this.db.days
      .where('chapterId')
      .equals(chapter.id)
      .filter((d) => !d.deletedAt)
      .toArray()

    const sectionsAll = await this.db.sections.filter((s) => !s.deletedAt).toArray()
    const questionsAll = await this.db.questions.filter((q) => !q.deletedAt).toArray()
    const partsAll = await this.db.parts.filter((p) => !p.deletedAt).toArray()
    const sections = filterActiveItems(sectionsAll, params.endDate)
    const questions = filterActiveItems(questionsAll, params.endDate)
    const parts = filterActiveItems(partsAll, params.endDate)
    const libraries = await this.db.libraries.filter((l) => !l.deletedAt).toArray()
    const items = await this.db.items.filter((i) => !i.deletedAt).toArray()

    const [winStartSetting, winEndSetting, timeFmtSetting] = await Promise.all([
      this.db.settings.get('form_window_start'),
      this.db.settings.get('form_window_end'),
      this.db.settings.get('time_format'),
    ])
    const startClock =
      typeof winStartSetting?.value === 'string' ? winStartSetting.value : '21:00'
    const endClock = typeof winEndSetting?.value === 'string' ? winEndSetting.value : '03:00'
    const [wsH = 21, wsM = 0] = startClock.split(':').map(Number)
    const [weH = 3, weM = 0] = endClock.split(':').map(Number)
    const dayBoundaryMinutes = wsH * 60 + wsM > weH * 60 + weM ? weH * 60 + weM : 0
    const timeFormat: '12h' | '24h' = timeFmtSetting?.value === '24h' ? '24h' : '12h'

    const allAnswers = await this.db.answers.filter((a) => !a.deletedAt).toArray()
    const chapterAnswers = allAnswers.filter(
      (a) => a.date >= chapter.startDate && a.date <= params.endDate
    )
    const allLinks = await this.db.answerLinks.filter((l) => !l.deletedAt).toArray()
    const chapterLinks = allLinks.filter(
      (l) => l.date >= chapter.startDate && l.date <= params.endDate
    )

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
      dayBoundaryMinutes,
      timeFormat,
    })

    const closedChapter = await this.closeChapter(
      chapter.id,
      frozen,
      params.title,
      params.summary,
      params.photos,
      params.endDate,
      params.closingQuote
    )

    try {
      const table = buildDailyMetricsTable(days, chapterAnswers, questions, parts)
      const now = Date.now()
      const metricBuckets = new Map<string, number[][]>()

      const ratingBuckets: number[][] = [[], [], [], [], [], [], []]
      for (const d of days) {
        const score = dayRatingToEngineScore(d.dayRating)
        if (score !== null) {
          const wd = new Date(d.date + 'T12:00:00Z').getUTCDay()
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
            const wd = new Date(row.date + 'T12:00:00Z').getUTCDay()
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

    if (params.createNextChapter === false) return { closedChapter }
    const nextChapter = await this.createChapter({
      startDate: addDays(params.endDate, 1),
      themeId: chapter.bookThemeId || chapter.themeId,
      characterId: chapter.characterId,
    })
    return { closedChapter, nextChapter }
  }

  async createNextChapterFrom(
    closedChapterId: string,
    params: {
      title?: string
      themeId: string
      characterId: string
      plannedEndDate?: string
      openingQuote: NonNullable<Chapter['openingQuote']>
    }
  ): Promise<Chapter> {
    const previous = await this.getChapterById(closedChapterId)
    if (!previous || previous.status !== 'closed') {
      throw new Error('A next chapter can only follow a closed chapter')
    }
    if (await this.getOpenChapter()) throw new Error('An open chapter already exists')
    const endDate = previous.endDate || previous.plannedEndDate
    const startDate = addDays(endDate, 1)
    const length = calculateChapterDuration(previous.startDate, endDate)
    const resolvedEnd = params.plannedEndDate || addDays(startDate, length - 1)
    return this.createChapter({
      startDate,
      plannedEndDate: resolvedEnd,
      title: params.title,
      themeId: params.themeId,
      characterId: params.characterId,
      openingQuote: params.openingQuote,
    })
  }
}
