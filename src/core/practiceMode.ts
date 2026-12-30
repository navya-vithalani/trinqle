import { db as defaultDb, type TrinqleDB } from '../data/db'
import { ChapterRepository, MediaRepository } from '../data/repositories'
import { FactsRepository } from '../data/repositories/FactsRepository'
import { SearchIndexRepository } from '../data/repositories/SearchIndexRepository'
import type { Chapter, ChapterQuote } from '../data/types'
import {
  DEFAULT_CHAPTER_DAYS,
  MAX_CHAPTER_DAYS,
  MIN_CHAPTER_DAYS,
  hasHadRealChapter,
} from './chapters'
import { clampText, LIMITS } from './limits'
import { addDays } from './logicalDay'
import { getDefaultMediaFileAdapter, hardDeleteMedia, type MediaFileAdapter } from './media'
import { loadAppSettings, saveAppSetting, type ScheduledChapterStart } from './settings'

export interface PracticeClearResult {
  clearedDays: number
  clearedEntries: number
  clearedAnswers: number
  clearedCaptures: number
  clearedMedia: number
}

/**
 * Counts live practice-stamped records across primary tables.
 */
export async function getPracticeDataSummary(
  db: TrinqleDB = defaultDb
): Promise<{ entries: number; captures: number; days: number; total: number }> {
  const [entries, captures, days] = await Promise.all([
    db.entries.filter((e) => Boolean(e.practice)).count(),
    db.captures.filter((c) => Boolean(c.practice)).count(),
    db.days.filter((d) => Boolean(d.practice)).count(),
  ])
  return { entries, captures, days, total: entries + captures + days }
}

/**
 * Deletes practice-stamped records and unreferenced practice media files.
 * When `beforeDate` is provided (Option B rollover), only records strictly older
 * than `beforeDate` (`date < beforeDate`) are removed; today's practice data stays intact.
 * Studio, libraries, chapters, and settings are never touched.
 */
export async function clearPracticeData(
  options: {
    db?: TrinqleDB
    fileAdapter?: MediaFileAdapter
    beforeDate?: string
  } = {}
): Promise<PracticeClearResult> {
  const db = options.db ?? defaultDb
  const fileAdapter = options.fileAdapter ?? getDefaultMediaFileAdapter()
  const beforeDate = options.beforeDate

  const matchesDate = (date?: string) => (beforeDate ? Boolean(date && date < beforeDate) : true)

  let clearedDays = 0
  let clearedEntries = 0
  let clearedAnswers = 0
  let clearedCaptures = 0

  const affectedEntryIds = new Set<string>()
  const affectedCaptureIds = new Set<string>()

  await db.transaction(
    'rw',
    [
      db.days,
      db.entries,
      db.entryLinks,
      db.answers,
      db.answerLinks,
      db.captures,
      db.captureLinks,
      db.spans,
      db.drafts,
      db.chapters,
    ],
    async () => {
      const [
        pDays,
        pEntries,
        pAnswers,
        pAnswerLinks,
        pCaptures,
        pCaptureLinks,
        pSpans,
        pEntryLinks,
        allDrafts,
        allChaptersForGuard,
      ] = await Promise.all([
        db.days.filter((d) => Boolean(d.practice) && matchesDate(d.date)).toArray(),
        db.entries.filter((e) => Boolean(e.practice) && matchesDate(e.date)).toArray(),
        db.answers.filter((a) => Boolean(a.practice) && matchesDate(a.date)).toArray(),
        db.answerLinks.filter((l) => Boolean(l.practice) && matchesDate(l.date)).toArray(),
        db.captures.filter((c) => Boolean(c.practice) && matchesDate(c.date)).toArray(),
        db.captureLinks.filter((l) => Boolean(l.practice) && matchesDate(l.date)).toArray(),
        db.spans.filter((s) => Boolean(s.practice) && matchesDate(s.date)).toArray(),
        db.entryLinks.filter((l) => Boolean(l.practice) && matchesDate(l.fromDate)).toArray(),
        db.drafts.toArray(),
        db.chapters.toArray(),
      ])

      const hasRealChapter = allChaptersForGuard.some((c) => !c.deletedAt && !c.legacy && !c.imported)

      for (const e of pEntries) affectedEntryIds.add(e.id)
      for (const c of pCaptures) affectedCaptureIds.add(c.id)

      clearedDays = pDays.length
      clearedEntries = pEntries.length
      clearedAnswers = pAnswers.length
      clearedCaptures = pCaptures.length

      if (pAnswerLinks.length > 0) await db.answerLinks.bulkDelete(pAnswerLinks.map((x) => x.id))
      if (pAnswers.length > 0) await db.answers.bulkDelete(pAnswers.map((x) => x.id))
      if (pCaptureLinks.length > 0) await db.captureLinks.bulkDelete(pCaptureLinks.map((x) => x.id))
      if (pSpans.length > 0) await db.spans.bulkDelete(pSpans.map((x) => x.id))

      if (affectedEntryIds.size > 0 || pEntryLinks.length > 0) {
        const entryIdArr = Array.from(affectedEntryIds)
        const [outLinks, inLinks] =
          entryIdArr.length > 0
            ? await Promise.all([
                db.entryLinks.where('fromEntryId').anyOf(entryIdArr).toArray(),
                db.entryLinks.where('toEntryId').anyOf(entryIdArr).toArray(),
              ])
            : [[], []]
        const delELinkIds = Array.from(
          new Set([...pEntryLinks, ...outLinks, ...inLinks].map((l) => l.id))
        )
        if (delELinkIds.length > 0) await db.entryLinks.bulkDelete(delELinkIds)
      }

      if (pEntries.length > 0) await db.entries.bulkDelete(pEntries.map((x) => x.id))
      if (pCaptures.length > 0) await db.captures.bulkDelete(pCaptures.map((x) => x.id))
      if (pDays.length > 0) await db.days.bulkDelete(pDays.map((x) => x.date))

      // Only clear practice drafts matching the date window before any real chapter has ever existed
      if (!hasRealChapter) {
        const staleDraftIds = allDrafts
          .filter((d) => matchesDate(d.date))
          .map((d) => d.id)
        if (staleDraftIds.length > 0) {
          await db.drafts.bulkDelete(staleDraftIds)
        }
      }
    }
  )

  // Clean up practice media records no longer referenced by any remaining live capture or answer
  const mediaRepo = new MediaRepository(db)
  const [practiceMedia, referencedIds] = await Promise.all([
    db.media.filter((m) => Boolean(m.practice)).toArray(),
    mediaRepo.getReferencedMediaIds(),
  ])

  let clearedMedia = 0
  for (const rec of practiceMedia) {
    if (!referencedIds.has(rec.id)) {
      await hardDeleteMedia(rec.id, { db, fileAdapter })
      clearedMedia += 1
    }
  }

  await new FactsRepository(db).rebuildAllFacts()
  await new SearchIndexRepository(db).rebuildAll()

  return {
    clearedDays,
    clearedEntries,
    clearedAnswers,
    clearedCaptures,
    clearedMedia,
  }
}

export function clampChapterLength(days: number): number {
  if (!Number.isFinite(days)) return DEFAULT_CHAPTER_DAYS
  return Math.max(MIN_CHAPTER_DAYS, Math.min(MAX_CHAPTER_DAYS, Math.round(days)))
}

function buildOpeningQuote(
  text: string | undefined,
  author: string | undefined,
  date: string
): ChapterQuote | undefined {
  const clean = clampText((text ?? '').trim(), LIMITS.BACK_COVER_TEXT)
  if (!clean) return undefined
  const cleanAuthor = clampText((author ?? '').trim(), LIMITS.USER_NAME) || 'Me'
  return {
    text: clean,
    name: cleanAuthor,
    date,
  }
}

/**
 * Schedules a future (or today) first chapter start in settings.
 */
export async function scheduleChapterStart(
  schedule: ScheduledChapterStart | null,
  db: TrinqleDB = defaultDb
): Promise<void> {
  const normalized: ScheduledChapterStart | null = schedule
    ? {
        startDate: schedule.startDate,
        lengthDays: clampChapterLength(schedule.lengthDays),
        ...(schedule.title?.trim() ? { title: schedule.title.trim() } : {}),
        ...(schedule.openingQuoteText?.trim()
          ? { openingQuoteText: clampText(schedule.openingQuoteText.trim(), LIMITS.BACK_COVER_TEXT) }
          : {}),
        ...(schedule.openingQuoteAuthor?.trim()
          ? { openingQuoteAuthor: clampText(schedule.openingQuoteAuthor.trim(), LIMITS.USER_NAME) }
          : {}),
      }
    : null
  await saveAppSetting('scheduledChapterStart', normalized, db)
}

/**
 * Clears practice data strictly before `params.startDate`, promotes any same-day (`>= startDate`)
 * practice records into real Chapter 1 data, and creates the open chapter.
 */
export async function startChapterAndClearPractice(
  params: {
    startDate: string
    lengthDays?: number
    title?: string
    openingQuoteText?: string
    openingQuoteAuthor?: string
    db?: TrinqleDB
    fileAdapter?: MediaFileAdapter
  }
): Promise<Chapter> {
  const db = params.db ?? defaultDb
  const lengthDays = clampChapterLength(params.lengthDays ?? DEFAULT_CHAPTER_DAYS)
  const plannedEndDate = addDays(params.startDate, lengthDays - 1)

  await clearPracticeData({
    db,
    fileAdapter: params.fileAdapter,
    beforeDate: params.startDate,
  })

  const chapterRepo = new ChapterRepository(db)
  const chapter = await chapterRepo.createChapter({
    startDate: params.startDate,
    plannedEndDate,
    title: params.title,
    openingQuote: buildOpeningQuote(params.openingQuoteText, params.openingQuoteAuthor, params.startDate),
  })

  await db.transaction(
    'rw',
    [
      db.days,
      db.entries,
      db.entryLinks,
      db.answers,
      db.answerLinks,
      db.captures,
      db.captureLinks,
      db.spans,
      db.media,
      db.chapters,
    ],
    async () => {
      const promote = <T extends { practice?: boolean }>(rows: T[]): T[] =>
        rows.map((r) => {
          const next = { ...r }
          delete next.practice
          return next
        })
      const [pDays, pEntries, pAnswers, pAnswerLinks, pCaptures, pCaptureLinks, pSpans, pEntryLinks, pMedia] =
        await Promise.all([
          db.days.filter((d) => Boolean(d.practice) && d.date >= params.startDate).toArray(),
          db.entries.filter((e) => Boolean(e.practice) && e.date >= params.startDate).toArray(),
          db.answers.filter((a) => Boolean(a.practice) && a.date >= params.startDate).toArray(),
          db.answerLinks.filter((l) => Boolean(l.practice) && l.date >= params.startDate).toArray(),
          db.captures.filter((c) => Boolean(c.practice) && c.date >= params.startDate).toArray(),
          db.captureLinks.filter((l) => Boolean(l.practice) && (!l.date || l.date >= params.startDate)).toArray(),
          db.spans.filter((s) => Boolean(s.practice) && s.date >= params.startDate).toArray(),
          db.entryLinks.filter((l) => Boolean(l.practice) && l.fromDate >= params.startDate).toArray(),
          db.media.filter((m) => Boolean(m.practice)).toArray(),
        ])
      if (pDays.length > 0) await db.days.bulkPut(promote(pDays))
      if (pEntries.length > 0) await db.entries.bulkPut(promote(pEntries))
      if (pAnswers.length > 0) await db.answers.bulkPut(promote(pAnswers))
      if (pAnswerLinks.length > 0) await db.answerLinks.bulkPut(promote(pAnswerLinks))
      if (pCaptures.length > 0) await db.captures.bulkPut(promote(pCaptures))
      if (pCaptureLinks.length > 0) await db.captureLinks.bulkPut(promote(pCaptureLinks))
      if (pSpans.length > 0) await db.spans.bulkPut(promote(pSpans))
      if (pEntryLinks.length > 0) await db.entryLinks.bulkPut(promote(pEntryLinks))
      if (pMedia.length > 0) await db.media.bulkPut(promote(pMedia))
    }
  )

  await new FactsRepository(db).rebuildAllFacts()
  await new SearchIndexRepository(db).rebuildAll()
  await saveAppSetting('scheduledChapterStart', null, db)
  await db.refreshChapterGuardCache()

  const settings = await loadAppSettings(db).catch(() => null)
  if (settings) {
    const { syncChapterCeremonySchedule } = await import('./notifications/client')
    await syncChapterCeremonySchedule({
      plannedEndDate: chapter.plannedEndDate,
      ceremonyTime: settings.ceremonyTime,
      dayChangeTime: settings.dayStartsAt,
      ceremonyReminder: settings.ceremonyReminder,
    }).catch(() => {})
  }
  return chapter
}

export async function isPreFirstChapterPracticeMode(db: TrinqleDB = defaultDb): Promise<boolean> {
  const chapters = await new ChapterRepository(db).getAllChapters()
  return !hasHadRealChapter(chapters)
}

/**
 * Runs on app open and logical day rollover:
 * - If an open chapter exists OR the user has already started/closed a real chapter: never wipes data.
 * - Pre-first-chapter Practice Mode: if a scheduled start date arrived, starts first chapter and wipes practice;
 *   otherwise wipes past practice records (`date < todayLogicalDate`) cleanly.
 */
export async function syncPracticeAndScheduledChapter(
  todayLogicalDate: string,
  options: { db?: TrinqleDB; fileAdapter?: MediaFileAdapter } = {}
): Promise<{
  activatedChapter: Chapter | null
  wipedPastPractice: PracticeClearResult | null
}> {
  const db = options.db ?? defaultDb
  const chapterRepo = new ChapterRepository(db)
  const allChapters = await chapterRepo.getAllChapters()
  const openChapter = allChapters.find((c) => c.status === 'open')
  if (openChapter) {
    return { activatedChapter: null, wipedPastPractice: null }
  }

  const settings = await loadAppSettings(db)
  const sched = settings.scheduledChapterStart
  if (sched && sched.startDate <= todayLogicalDate) {
    const lengthDays = clampChapterLength(sched.lengthDays)
    const candidateEnd = addDays(sched.startDate, lengthDays - 1)
    const effectiveStartDate =
      candidateEnd <= todayLogicalDate ? todayLogicalDate : sched.startDate
    const activatedChapter = await startChapterAndClearPractice({
      startDate: effectiveStartDate,
      lengthDays,
      title: sched.title,
      openingQuoteText: sched.openingQuoteText,
      openingQuoteAuthor: sched.openingQuoteAuthor,
      db,
      fileAdapter: options.fileAdapter,
    })
    return { activatedChapter, wipedPastPractice: null }
  }

  const wipedPastPractice = await clearPracticeData({
    db,
    fileAdapter: options.fileAdapter,
    beforeDate: todayLogicalDate,
  })
  return { activatedChapter: null, wipedPastPractice }
}
