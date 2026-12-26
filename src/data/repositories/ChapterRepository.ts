import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import type {
  Chapter,
  ChapterFrozen,
  ChapterFrozenV4,
  ChapterPhoto,
  V4BookSectionKind,
} from '../types'
import {
  buildFrozenSnapshotV4,
  collectChapterMediaRefsV4,
  computeChapterClosingSummaryV4,
  type ChapterClosingSummaryV4,
} from '../../core/freezeV4'
import { generateUUIDv7 } from '../../core/ids'
import type { MediaFileAdapter } from '../../core/media/mediaFileStore'
import { addDays, listDaysBetween, logicalDateFromBoundary } from '../../core/logicalDay'
import { LIMITS, clampText } from '../../core/limits'
import { SETTING_DB_KEYS } from '../../core/settings'
import { FactsRepository } from './FactsRepository'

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

  async getFrozenChapter(chapterId: string): Promise<ChapterFrozen | undefined> {
    return this.db.chapterFrozen.get(chapterId)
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
    const matches = chapters.filter((ch) => {
      const start = ch.startDate
      const end = ch.endDate || ch.plannedEndDate
      return date >= start && date <= end
    })
    if (matches.length === 0) return undefined
    return (
      matches.find((c) => c.status === 'open') ??
      matches.find((c) => !c.legacy && !c.imported) ??
      matches[0]
    )
  }

  async assertDateNotClosed(date: string): Promise<void> {
    if (this.db.isDateClosed(date)) {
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
        (typeof savedTheme?.value === 'string' ? savedTheme.value : 'paper-journal'),
      characterId:
        params.characterId ||
        (typeof savedCharacter?.value === 'string' ? savedCharacter.value : 'white-cat'),
      openingQuote: params.openingQuote,
      createdAt: now,
      updatedAt: now,
    }

    await this.db.transaction('rw', [this.db.chapters, this.db.settings], async () => {
      await this.db.chapters.add(chapter)
      await this.db.settings.put({
        key: SETTING_DB_KEYS.pendingNextChapterFromId,
        value: null,
      })
    })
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
      backCoverText: chapter.backCoverText
        ? clampText(chapter.backCoverText, LIMITS.BACK_COVER_TEXT)
        : undefined,
      updatedAt: Date.now(),
    }
    await this.db.chapters.put(updated)
    return updated
  }

  async getChapterPhotos(chapterId: string): Promise<ChapterPhoto[]> {
    const photos = await this.db.chapterPhotos
      .where('chapterId')
      .equals(chapterId)
      .filter((p) => !p.deletedAt)
      .toArray()
    return photos.sort((a, b) => a.order - b.order)
  }

  async addChapterPhoto(params: {
    chapterId: string
    blob: Blob
    caption?: string
    isCover?: boolean
  }): Promise<ChapterPhoto> {
    const ch = await this.getChapterById(params.chapterId)
    if (!ch || ch.status === 'closed') {
      throw new Error('Chapter is closed and write-protected')
    }
    const existing = await this.getChapterPhotos(params.chapterId)
    const now = Date.now()
    if (params.isCover) {
      for (const prev of existing) {
        if (prev.isCover) {
          await this.db.chapterPhotos.put({ ...prev, isCover: false, updatedAt: now })
        }
      }
    }
    const maxOrder = existing.reduce((m, p) => Math.max(m, p.order), 0)
    const rec: ChapterPhoto = {
      id: generateUUIDv7(now),
      chapterId: params.chapterId,
      blob: params.blob,
      order: maxOrder + 1,
      caption: params.caption ? clampText(params.caption, 200) : undefined,
      isCover: Boolean(params.isCover),
      createdAt: now,
      updatedAt: now,
    }
    await this.db.chapterPhotos.put(rec)
    return rec
  }

  async removeChapterPhoto(photoId: string): Promise<void> {
    const existing = await this.db.chapterPhotos.get(photoId)
    if (!existing) return
    await this.db.chapterPhotos.put({
      ...existing,
      deletedAt: Date.now(),
      updatedAt: Date.now(),
    })
  }

  async getChapterClosingSummary(
    chapterId: string,
    todayLogicalDate?: string,
    endDateOverride?: string
  ): Promise<ChapterClosingSummaryV4> {
    const chapter = await this.getChapterById(chapterId)
    if (!chapter) {
      throw new Error(`Chapter ${chapterId} not found`)
    }
    const dayStartsSetting = await this.db.settings.get(SETTING_DB_KEYS.dayStartsAt)
    const dayStartsAt =
      typeof dayStartsSetting?.value === 'string' ? dayStartsSetting.value : '03:00'
    const fallbackToday = logicalDateFromBoundary(new Date(), dayStartsAt)
    const resolvedToday = todayLogicalDate || fallbackToday
    const resolvedEnd = endDateOverride || chapter.endDate || chapter.plannedEndDate

    const dates = listDaysBetween(chapter.startDate, resolvedEnd)
    await new FactsRepository(this.db).rebuildFactsForDates(dates)

    const [days, entries, answers, captures, facts, jars, trinkets, qubits, items] =
      await Promise.all([
        this.db.days.toArray(),
        this.db.entries.toArray(),
        this.db.answers.toArray(),
        this.db.captures.toArray(),
        this.db.facts.toArray(),
        this.db.jars.toArray(),
        this.db.trinkets.toArray(),
        this.db.qubits.toArray(),
        this.db.items.toArray(),
      ])

    return computeChapterClosingSummaryV4({
      chapter,
      endDate: resolvedEnd,
      todayLogicalDate: resolvedToday,
      days,
      entries,
      answers,
      captures,
      facts,
      jars,
      trinkets,
      qubits,
      items,
      dayStartsAt,
    })
  }

  async closeChapterV4(params: {
    chapterId: string
    endDate?: string
    todayLogicalDate?: string
    title?: string
    summary?: string
    backCoverText?: string
    bookThemeId?: string
    characterId?: string
    openingQuote?: Chapter['openingQuote']
    closingQuote?: Chapter['closingQuote']
    pageList?: V4BookSectionKind[]
    mediaAdapter?: MediaFileAdapter
  }): Promise<{ closedChapter: Chapter; frozen: ChapterFrozenV4 }> {
    const existing = await this.getChapterById(params.chapterId)
    if (!existing) {
      throw new Error(`Chapter ${params.chapterId} not found`)
    }
    if (existing.status === 'closed') {
      throw new Error('Chapter is already closed')
    }

    const dayStartsSetting = await this.db.settings.get(SETTING_DB_KEYS.dayStartsAt)
    const dayStartsAt =
      typeof dayStartsSetting?.value === 'string' ? dayStartsSetting.value : '03:00'
    const resolvedToday = params.todayLogicalDate || logicalDateFromBoundary(new Date(), dayStartsAt)
    const resolvedEnd = params.endDate || existing.plannedEndDate

    const dates = listDaysBetween(existing.startDate, resolvedEnd)
    await new FactsRepository(this.db).rebuildFactsForDates(dates)

    const [
      days,
      entries,
      answers,
      entryLinks,
      spans,
      captures,
      facts,
      insights,
      picks,
      savedCharts,
      jars,
      trinkets,
      qubits,
      libraries,
      items,
      mediaRecords,
      chapterPhotos,
    ] = await Promise.all([
      this.db.days.toArray(),
      this.db.entries.toArray(),
      this.db.answers.toArray(),
      this.db.entryLinks.toArray(),
      this.db.spans.toArray(),
      this.db.captures.toArray(),
      this.db.facts.toArray(),
      this.db.insights.toArray(),
      this.db.bookPicks.where('chapterId').equals(existing.id).toArray(),
      this.db.savedCharts.toArray(),
      this.db.jars.toArray(),
      this.db.trinkets.toArray(),
      this.db.qubits.toArray(),
      this.db.libraries.toArray(),
      this.db.items.toArray(),
      this.db.media.toArray(),
      this.getChapterPhotos(existing.id),
    ])

    const chapterDateSet = new Set(dates)
    const chEntries = entries.filter(
      (e) => !e.deletedAt && !e.practice && chapterDateSet.has(e.date)
    )
    const chAnswers = answers.filter(
      (a) => !a.deletedAt && !a.practice && chapterDateSet.has(a.date)
    )
    const chCaptures = captures.filter(
      (c) => !c.deletedAt && !c.practice && chapterDateSet.has(c.date)
    )

    const mediaRefs = await collectChapterMediaRefsV4({
      entries: chEntries,
      answers: chAnswers,
      captures: chCaptures,
      mediaRecords,
      chapterPhotos,
      mediaAdapter: params.mediaAdapter,
    })

    const now = Date.now()
    const cleanTitle =
      params.title !== undefined
        ? params.title.trim()
          ? clampText(params.title, LIMITS.CHAPTER_NAME)
          : undefined
        : existing.title
    const cleanSummary =
      params.summary !== undefined
        ? params.summary.trim()
          ? clampText(params.summary, LIMITS.CHAPTER_SUMMARY)
          : undefined
        : existing.summary
    const cleanBackCover =
      params.backCoverText !== undefined
        ? params.backCoverText.trim()
          ? clampText(params.backCoverText, LIMITS.BACK_COVER_TEXT)
          : undefined
        : existing.backCoverText

    const frozen = buildFrozenSnapshotV4({
      chapter: existing,
      endDate: resolvedEnd,
      todayLogicalDate: resolvedToday,
      title: cleanTitle,
      summary: cleanSummary,
      backCoverText: cleanBackCover,
      bookThemeId: params.bookThemeId ?? existing.bookThemeId,
      characterId: params.characterId ?? existing.characterId,
      openingQuote: params.openingQuote ?? existing.openingQuote,
      closingQuote: params.closingQuote ?? existing.closingQuote,
      pageList: params.pageList ?? (existing.bookPageList as V4BookSectionKind[] | undefined),
      days,
      entries,
      answers,
      entryLinks,
      spans,
      captures,
      facts,
      insights,
      picks,
      savedCharts,
      jars,
      trinkets,
      qubits,
      libraries,
      items,
      mediaRefs,
      dayStartsAt,
      frozenAt: now,
    })

    const closedChapter: Chapter = {
      ...existing,
      title: cleanTitle,
      summary: cleanSummary,
      backCoverText: cleanBackCover,
      bookThemeId: params.bookThemeId ?? existing.bookThemeId,
      characterId: params.characterId ?? existing.characterId,
      openingQuote: params.openingQuote ?? existing.openingQuote,
      closingQuote: params.closingQuote ?? existing.closingQuote,
      bookPageList: params.pageList ?? existing.bookPageList,
      endDate: resolvedEnd,
      status: 'closed',
      closedAt: now,
      updatedAt: now,
    }

    await this.db.transaction('rw', [this.db.chapterFrozen, this.db.chapters, this.db.settings], async () => {
      // Write frozen snapshot while chapter is still open in db guard cache
      await this.db.chapterFrozen.put(frozen as unknown as ChapterFrozen)
      await this.db.chapters.put(closedChapter)
      await this.db.settings.put({
        key: SETTING_DB_KEYS.pendingNextChapterFromId,
        value: closedChapter.id,
      })
      const notifRow = await this.db.settings.get(SETTING_DB_KEYS.notifications)
      if (notifRow?.value && typeof notifRow.value === 'object') {
        await this.db.settings.put({
          key: SETTING_DB_KEYS.notifications,
          value: {
            ...(notifRow.value as Record<string, unknown>),
            chapterPlannedEndDate: undefined,
            ceremonyTargetDate: '',
          },
        })
      }
    })

    await this.db.refreshChapterGuardCache()
    return { closedChapter, frozen }
  }

  async createNextChapterFrom(
    prevChapterId: string,
    params: {
      startDate?: string
      title?: string
      themeId?: string
      characterId?: string
      plannedEndDate?: string
      openingQuote?: Chapter['openingQuote']
    }
  ): Promise<Chapter> {
    const prev = await this.getChapterById(prevChapterId)
    if (!prev) {
      throw new Error(`Previous chapter ${prevChapterId} not found`)
    }
    const prevEnd = prev.endDate || prev.plannedEndDate
    const minStart = addDays(prevEnd, 1)
    const startDate =
      params.startDate && params.startDate > minStart ? params.startDate : minStart
    return this.createChapter({
      startDate,
      plannedEndDate: params.plannedEndDate || addDays(startDate, 27),
      title: params.title,
      themeId: params.themeId ?? prev.bookThemeId ?? prev.themeId,
      characterId: params.characterId ?? prev.characterId,
      openingQuote: params.openingQuote,
    })
  }
}
