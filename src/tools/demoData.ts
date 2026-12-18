import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import type {
  Answer,
  AnswerLink,
  AnswerValue,
  Capture,
  Chapter,
  Day,
  DayRating,
  Entry,
  EntryLink,
  LibraryQubitConfig,
  NumberQubitConfig,
  StudioImportFile,
} from '../data/types'
import {
  ChapterRepository,
  LibraryRepository,
  StudioRepository,
} from '../data/repositories'
import { formatAutoCaptureLabel } from '../data/repositories/CaptureRepository'
import { importStudioFile } from '../core/studioPack/importer'
import { generateUUIDv7 } from '../core/ids'
import { addDays, getLocalTimeZone, logicalDateFromBoundary, parseDate } from '../core/logicalDay'
import { formatMinutesToHHMM } from '../core/timeValue'
import { BUILTIN_STICKERS } from '../core/stickers'
import { COLOR_SWATCHES } from '../core/colors'
import { WORDS_LIBRARY_ID } from '../data/types'
import starterStudioRaw from '../content/starter-studio.json'

function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a |= 0
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface SeedDemoOptions {
  seed?: number
  daysCount?: number
  studio?: StudioImportFile
  today?: string
  includeClosedChapter?: boolean
}

export interface SeedDemoSummary {
  chaptersCount: number
  daysCount: number
  entriesCount: number
  answersCount: number
}

/**
 * Deterministic seeded demo data generator for Trinqle v3.
 * Produces synthetic chapters, days, entries (with nesting and entryLinks), and answers.
 */
export async function seedDemoDataV3(
  db: TrinqleDB = defaultDb,
  options: SeedDemoOptions = {}
): Promise<SeedDemoSummary> {
  const rng = mulberry32(options.seed ?? 20261216)
  const totalDays = Math.max(7, Math.min(120, options.daysCount ?? 45))
  const today = options.today ?? logicalDateFromBoundary(new Date(), '03:00')
  const startDate = addDays(today, -(totalDays - 1))

  await db.deleteAllData()
  await db.refreshChapterGuardCache()

  const studioFile = options.studio ?? (starterStudioRaw as StudioImportFile)
  await importStudioFile(studioFile, { mode: 'add', effectiveDate: startDate }, db)

  const studioRepo = new StudioRepository(db)
  const libRepo = new LibraryRepository(db)
  const chapterRepo = new ChapterRepository(db)

  await libRepo.ensureWordsLibrary()
  const seedWords = ['Steady', 'Curious', 'Quiet', 'Warm', 'Focused']
  const wordItemIds: string[] = []
  for (const w of seedWords) {
    const item = await libRepo.createItem(WORDS_LIBRARY_ID, w)
    wordItemIds.push(item.id)
  }

  const trinkets = await studioRepo.getTrinkets()
  const qubits = await studioRepo.getQubits()
  const items = await libRepo.getAllItems()

  const qubitsByTrinket = new Map<string, typeof qubits>()
  for (const q of qubits) {
    const arr = qubitsByTrinket.get(q.trinketId) ?? []
    arr.push(q)
    qubitsByTrinket.set(q.trinketId, arr)
  }

  const itemsByLib = new Map<string, typeof items>()
  for (const it of items) {
    const arr = itemsByLib.get(it.libraryId) ?? []
    arr.push(it)
    itemsByLib.set(it.libraryId, arr)
  }

  // Create one open chapter (and optionally an older closed chapter)
  const chaptersCreated: Chapter[] = []
  let openChapter: Chapter
  if (options.includeClosedChapter && totalDays >= 25) {
    const splitIdx = Math.floor(totalDays / 2)
    const ch1End = addDays(startDate, splitIdx - 1)
    const ch1 = await chapterRepo.createChapter({
      startDate,
      plannedEndDate: addDays(startDate, 20),
      title: 'Chapter 1: Foundations',
    })
    const closedCh1: Chapter = {
      ...ch1,
      status: 'closed',
      endDate: ch1End,
      closedAt: Date.now(),
    }
    await db.runBypassingClosedGuard(async () => {
      await db.chapters.put(closedCh1)
    })
    chaptersCreated.push(closedCh1)

    const ch2Start = addDays(ch1End, 1)
    openChapter = await chapterRepo.createChapter({
      startDate: ch2Start,
      plannedEndDate: addDays(ch2Start, 27),
      title: 'Chapter 2: Current Journey',
    })
    chaptersCreated.push(openChapter)
  } else {
    openChapter = await chapterRepo.createChapter({
      startDate,
      plannedEndDate: addDays(startDate, 27),
      title: 'Chapter 1: Seeded Studio',
    })
    chaptersCreated.push(openChapter)
  }

  const tz = getLocalTimeZone()
  let entriesCount = 0
  let answersCount = 0
  const recentEntryIds: string[] = []
  const nowBase = Date.now()
  let idSeq = 0
  const nextId = () => generateUUIDv7(nowBase + idSeq++)

  const daysToPut: Day[] = []
  const capturesToPut: Capture[] = []
  const entriesToPut: Entry[] = []
  const entryLinksToPut: EntryLink[] = []
  const answersToPut: Answer[] = []
  const answerLinksToPut: AnswerLink[] = []

  const seedRange = async () => {
    for (let i = 0; i < totalDays; i++) {
      const date = addDays(startDate, i)
      const ch =
        chaptersCreated.find(
          (c) => date >= c.startDate && date <= (c.endDate || c.plannedEndDate)
        ) ?? openChapter

      // Leave the most recent past day occasionally unsaved to exercise incomplete-day UI
      const isSaved = i < totalDays - 1 && rng() > 0.12
      const dayRating = (Math.floor(rng() * 5) + 1) as DayRating
      const stickerPick = BUILTIN_STICKERS[Math.floor(rng() * BUILTIN_STICKERS.length)]
      const colorPick = COLOR_SWATCHES[Math.floor(rng() * COLOR_SWATCHES.length)]
      const wordPick = wordItemIds[Math.floor(rng() * wordItemIds.length)]

      daysToPut.push({
        date,
        chapterId: ch.id,
        title: `Day ${i + 1}`,
        dayRating: isSaved ? dayRating : undefined,
        stickerId: isSaved ? stickerPick?.id : undefined,
        wordItemId: isSaved ? wordPick : undefined,
        colorKey: isSaved ? colorPick?.key : undefined,
        savedAt: isSaved ? nowBase - (totalDays - i) * 3600_000 : undefined,
        updatedAt: nowBase,
        tz,
      })

      // Seed synthetic captures (some user-labeled for highlights & Inbox/Archive testing)
      if (rng() < 0.45) {
        const capAt = parseDate(date).getTime() + (9 + Math.floor(rng() * 11)) * 3600_000
        const hasUserLabel = rng() < 0.5
        const customLabel = hasUserLabel ? `Afternoon thought (${i + 1})` : undefined
        capturesToPut.push({
          id: nextId(),
          type: 'text',
          date,
          at: capAt,
          text: `Quick synthetic thought recorded on ${date} while walking outside.`,
          label: customLabel ?? formatAutoCaptureLabel('text', capAt),
          labelAuto: !customLabel,
          status: i === totalDays - 1 ? 'inbox' : rng() < 0.5 ? 'kept' : 'inbox',
          createdAt: nowBase,
          updatedAt: nowBase,
        })
      }

      let lastRootEntryId: string | undefined

      for (const tr of trinkets) {
        // Skip some days randomly
        if (rng() < 0.25) continue
        const count = tr.repeats ? (rng() < 0.35 ? 2 : 1) : 1

        for (let k = 0; k < count; k++) {
          const parentEntryId =
            k === 0 && tr.repeats && lastRootEntryId && rng() < 0.2 ? lastRootEntryId : undefined
          const entryId = nextId()
          entriesToPut.push({
            id: entryId,
            date,
            trinketId: tr.id,
            instance: k + 1,
            parentEntryId,
            label: tr.label.mode === 'text' ? { text: `${tr.title} ${k + 1}` } : undefined,
            rating: tr.rating.mode === 'scale' ? Math.round(rng() * 10) : undefined,
            starred: rng() < 0.15,
            createdAt: nowBase,
            updatedAt: nowBase,
          })
          entriesCount++
          if (!parentEntryId) lastRootEntryId = entryId

          if (recentEntryIds.length > 0 && rng() < 0.15) {
            entryLinksToPut.push({
              id: nextId(),
              fromEntryId: entryId,
              toEntryId: recentEntryIds[recentEntryIds.length - 1],
              fromDate: date,
              label: 'Related note',
              createdAt: nowBase,
              updatedAt: nowBase,
            })
          }
          recentEntryIds.push(entryId)

          const trQubits = qubitsByTrinket.get(tr.id) ?? []
          for (const q of trQubits) {
            if (rng() < 0.15) continue
            let val: AnswerValue = null
            if (q.kind === 'yesno') {
              val = rng() > 0.35
            } else if (q.kind === 'scale') {
              val = Math.round(rng() * 10)
            } else if (q.kind === 'number') {
              const cfg = q.config as NumberQubitConfig
              const min = cfg.min ?? 0
              const max = cfg.max ?? 10
              const step = cfg.step ?? 1
              const steps = Math.max(1, Math.floor((max - min) / step))
              val = min + Math.floor(rng() * (steps + 1)) * step
            } else if (q.kind === 'text') {
              val = `Sample synthetic note on ${date} for ${q.title}`
            } else if (q.kind === 'time') {
              const startMin = 8 * 60 + Math.floor(rng() * 12) * 30
              const dur = 30 + Math.floor(rng() * 4) * 15
              val = {
                start: formatMinutesToHHMM(startMin),
                end: formatMinutesToHHMM(startMin + dur),
                editOrder: ['start', 'end'],
              }
            } else if (q.kind === 'library') {
              const libId = (q.config as LibraryQubitConfig).libraryId || ''
              const libItems = itemsByLib.get(libId) ?? []
              if (libItems.length > 0) {
                const pick = libItems[Math.floor(rng() * libItems.length)]
                val = [pick.id]
              }
            } else if (q.kind === 'link') {
              val = { url: 'https://example.com', title: 'Reference link' }
            }

            if (val !== null) {
              const answerId = nextId()
              answersToPut.push({
                id: answerId,
                entryId,
                date,
                trinketId: tr.id,
                qubitId: q.id,
                value: val,
                createdAt: nowBase,
                updatedAt: nowBase,
              })
              if (q.kind === 'library' && Array.isArray(val)) {
                const libId = (q.config as LibraryQubitConfig).libraryId || ''
                for (const itemId of val) {
                  if (typeof itemId === 'string' && itemId) {
                    answerLinksToPut.push({
                      id: nextId(),
                      answerId,
                      date,
                      libraryId: libId,
                      itemId,
                      createdAt: nowBase,
                      updatedAt: nowBase,
                    })
                  }
                }
              }
              answersCount++
            }
          }
        }
      }
    }

    await db.transaction(
      'rw',
      [db.days, db.captures, db.entries, db.entryLinks, db.answers, db.answerLinks],
      async () => {
        if (daysToPut.length > 0) await db.days.bulkPut(daysToPut)
        if (capturesToPut.length > 0) await db.captures.bulkPut(capturesToPut)
        if (entriesToPut.length > 0) await db.entries.bulkPut(entriesToPut)
        if (entryLinksToPut.length > 0) await db.entryLinks.bulkPut(entryLinksToPut)
        if (answersToPut.length > 0) await db.answers.bulkPut(answersToPut)
        if (answerLinksToPut.length > 0) await db.answerLinks.bulkPut(answerLinksToPut)
      }
    )
  }

  // Bypass closed guard only while seeding historical closed chapter days if any
  await db.runBypassingClosedGuard(seedRange)

  return {
    chaptersCount: chaptersCreated.length,
    daysCount: totalDays,
    entriesCount,
    answersCount,
  }
}
