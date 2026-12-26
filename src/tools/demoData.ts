import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import type {
  Answer,
  AnswerLink,
  AnswerValue,
  Capture,
  CaptureLink,
  Chapter,
  Day,
  DayRating,
  Entry,
  EntryLink,
  LibraryQubitConfig,
  NumberQubitConfig,
  Span,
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
import { DEFAULT_APP_SETTINGS, saveAppSetting } from '../core/settings'
import { addDays, getLocalTimeZone, logicalDateFromBoundary, parseDate } from '../core/logicalDay'
import { resolvePicks } from '../core/timeValue'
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
    const item = await libRepo.createItem(WORDS_LIBRARY_ID, w, { source: 'import' })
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
      plannedEndDate: addDays(startDate, Math.max(27, Math.min(44, totalDays - 1))),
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
  const captureLinksToPut: CaptureLink[] = []
  const entriesToPut: Entry[] = []
  const entryLinksToPut: EntryLink[] = []
  const answersToPut: Answer[] = []
  const answerLinksToPut: AnswerLink[] = []
  const spansToPut: Span[] = []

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
              const anchor = (q.config as { anchor?: 'startsOnDay' | 'endsOnDay' }).anchor ?? 'endsOnDay'
              val = resolvePicks(date, 180, { start: startMin, end: (startMin + dur) % 1440 }, anchor)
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

    // Phase 4 Showcase Data on `today` (Libraries, Aliases, Auto/Manual/Rejected/Rated Spans, Overlapping Entry+Tag Layers)
    if (!options.studio) {
      const existingLibs = await libRepo.getLibraries()
      let peopleLib = existingLibs.find((l) => l.importKey === 'people' || l.name === 'People')
      if (!peopleLib) {
        peopleLib = await libRepo.createLibrary({
          name: 'People',
          color: 'coral',
          underline: 'solid',
          autoTag: true,
        })
      }
      let placesLib = existingLibs.find((l) => l.importKey === 'places' || l.name === 'Places')
      if (!placesLib) {
        placesLib = await libRepo.createLibrary({
          name: 'Places',
          color: 'teal',
          underline: 'dashed',
          autoTag: true,
        })
      }
      let foodsLib = existingLibs.find((l) => l.name === 'Foods')
      if (!foodsLib) {
        foodsLib = await libRepo.createLibrary({
          name: 'Foods',
          color: 'amber',
          underline: 'wavy',
          autoTag: true,
        })
      }

      const pItems = await libRepo.getItems(peopleLib.id)
      const rahulItem =
        pItems.find((i) => i.name.toLowerCase() === 'rahul') ??
        (await libRepo.createItem(peopleLib.id, 'Rahul', { aliases: ['Gogo'], source: 'import', since: '2022-06' }))
      if (!rahulItem.aliases.includes('Gogo')) {
        await libRepo.updateItemAliases(rahulItem.id, [...rahulItem.aliases, 'Gogo'])
      }

      const plItems = await libRepo.getItems(placesLib.id)
      const cafeItem =
        plItems.find((i) => i.name.toLowerCase() === 'blue tokai') ??
        (await libRepo.createItem(placesLib.id, 'Blue Tokai', { aliases: ['cafe'], source: 'import', since: '2024' }))
      const parkItem =
        plItems.find((i) => i.name.toLowerCase() === 'park') ??
        (await libRepo.createItem(placesLib.id, 'Park', { source: 'import' }))

      const fItems = await libRepo.getItems(foodsLib.id)
      const puffItem =
        fItems.find((i) => i.name.toLowerCase() === 'puff') ??
        (await libRepo.createItem(foodsLib.id, 'Puff', { aliases: ['samosa'], source: 'import' }))

      // Ensure a Snack trinket with Foods library label (for Tag-to-entry "Add Snack: Puff")
      const mealOrFirstJarId = trinkets[0]?.jarId
      let snackTrinket = trinkets.find((t) => t.title === 'Snack')
      if (!snackTrinket && mealOrFirstJarId) {
        snackTrinket = await studioRepo.createTrinket({
          jarId: mealOrFirstJarId,
          title: 'Snack',
          icon: 'Coffee',
          repeats: true,
          label: { mode: 'library', libraryId: foodsLib.id },
          rating: { mode: 'scale', display: 'stars' },
          suggestOnTag: true,
          validFrom: startDate,
        })
      }

      // Showcase Entry 1: Standalone Snack entry linked from text spans
      const puffEntryId = nextId()
      if (snackTrinket) {
        entriesToPut.push({
          id: puffEntryId,
          date: today,
          trinketId: snackTrinket.id,
          instance: 1,
          label: { itemId: puffItem.id },
          rating: 8,
          starred: true,
          createdAt: nowBase,
          updatedAt: nowBase,
        })
        entriesCount++
      }

      // Showcase Entry 2: Hangout / Social entry with overlapping Linked Entry tint + Tag underlines + Add-to-qubit candidate
      const hangoutTrinket =
        trinkets.find((t) => t.importKey === 'hangout') ??
        trinkets.find((t) => (qubitsByTrinket.get(t.id) ?? []).some((q) => q.kind === 'text'))
      if (hangoutTrinket) {
        const hangoutQubits = qubitsByTrinket.get(hangoutTrinket.id) ?? []
        let textQ = hangoutQubits.find((q) => q.kind === 'text')
        if (!textQ) {
          textQ = await studioRepo.createQubit({
            trinketId: hangoutTrinket.id,
            kind: 'text',
            title: 'Moments & Notes',
            level: 'core',
            config: { multiline: true, tags: true },
            validFrom: startDate,
          })
        }
        const hangoutEntryId = nextId()
        const hangoutAnsId = nextId()
        const overlapText = 'Rahul gave me a puff at the cafe.'
        entriesToPut.push({
          id: hangoutEntryId,
          date: today,
          trinketId: hangoutTrinket.id,
          instance: 99,
          label: hangoutTrinket.label.mode === 'text' ? { text: 'Catchup with Gogo' } : undefined,
          rating: 8.5,
          starred: true,
          createdAt: nowBase,
          updatedAt: nowBase,
        })
        entriesCount++
        answersToPut.push({
          id: hangoutAnsId,
          entryId: hangoutEntryId,
          date: today,
          trinketId: hangoutTrinket.id,
          qubitId: textQ.id,
          value: overlapText,
          createdAt: nowBase,
          updatedAt: nowBase,
        })
        answersCount++

        if (hangoutTrinket.label.mode === 'text') {
          spansToPut.push({
            id: nextId(),
            sourceType: 'entryLabel',
            sourceId: hangoutEntryId,
            date: today,
            start: 13,
            end: 17,
            quote: 'Gogo',
            itemId: rahulItem.id,
            auto: true,
            createdAt: nowBase,
            updatedAt: nowBase,
          })
        }

        // Overlapping tags + text-span EntryLink on "Rahul gave me a puff"
        if (snackTrinket) {
          entryLinksToPut.push({
            id: nextId(),
            fromEntryId: hangoutEntryId,
            toEntryId: puffEntryId,
            fromDate: today,
            sourceType: 'answer',
            sourceId: hangoutAnsId,
            range: { start: 0, end: 20 },
            quote: 'Rahul gave me a puff',
            createdAt: nowBase,
            updatedAt: nowBase,
          })
        }
        spansToPut.push(
          {
            id: nextId(),
            sourceType: 'answer',
            sourceId: hangoutAnsId,
            date: today,
            start: 0,
            end: 5,
            quote: 'Rahul',
            itemId: rahulItem.id,
            rating: 9,
            auto: true,
            createdAt: nowBase,
            updatedAt: nowBase,
          },
          {
            id: nextId(),
            sourceType: 'answer',
            sourceId: hangoutAnsId,
            date: today,
            start: 16,
            end: 20,
            quote: 'puff',
            itemId: puffItem.id,
            rating: 8,
            auto: false,
            createdAt: nowBase,
            updatedAt: nowBase,
          },
          {
            id: nextId(),
            sourceType: 'answer',
            sourceId: hangoutAnsId,
            date: today,
            start: 28,
            end: 32,
            quote: 'cafe',
            itemId: cafeItem.id,
            auto: true,
            createdAt: nowBase,
            updatedAt: nowBase,
          }
        )
      }

      // Showcase Capture 1 (Inbox): overlapping entry excerpt + auto + manual rated tags
      const demoCap1Id = nextId()
      const demoCap1Text = 'Went to the cafe with Rahul, had a puff, he told me about his exam.'
      const demoCap1At = parseDate(today).getTime() + 14 * 3600_000
      capturesToPut.push({
        id: demoCap1Id,
        type: 'text',
        date: today,
        at: demoCap1At,
        text: demoCap1Text,
        label: 'Afternoon cafe ramble (Phase 4)',
        labelAuto: false,
        status: 'inbox',
        createdAt: nowBase,
        updatedAt: nowBase,
      })
      if (snackTrinket) {
        captureLinksToPut.push({
          id: nextId(),
          captureId: demoCap1Id,
          entryId: puffEntryId,
          date: today,
          range: { start: 29, end: 39 }, // "had a puff"
          createdAt: nowBase,
          updatedAt: nowBase,
        })
      }
      spansToPut.push(
        {
          id: nextId(),
          sourceType: 'capture',
          sourceId: demoCap1Id,
          date: today,
          start: 12,
          end: 16,
          quote: 'cafe',
          itemId: cafeItem.id,
          auto: true,
          createdAt: nowBase,
          updatedAt: nowBase,
        },
        {
          id: nextId(),
          sourceType: 'capture',
          sourceId: demoCap1Id,
          date: today,
          start: 22,
          end: 27,
          quote: 'Rahul',
          itemId: rahulItem.id,
          rating: 9,
          auto: true,
          createdAt: nowBase,
          updatedAt: nowBase,
        },
        {
          id: nextId(),
          sourceType: 'capture',
          sourceId: demoCap1Id,
          date: today,
          start: 35,
          end: 39,
          quote: 'puff',
          itemId: puffItem.id,
          rating: 8.5,
          auto: false,
          createdAt: nowBase,
          updatedAt: nowBase,
        }
      )

      // Showcase Capture 2 (Kept): alias match + rejected auto-tag example
      const demoCap2Id = nextId()
      const demoCap2Text = 'Met Gogo near the park for quick evening tea.'
      const demoCap2At = parseDate(today).getTime() + 17 * 3600_000
      capturesToPut.push({
        id: demoCap2Id,
        type: 'text',
        date: today,
        at: demoCap2At,
        text: demoCap2Text,
        label: 'Park walk alias & rejected tag (Phase 4)',
        labelAuto: false,
        status: 'kept',
        createdAt: nowBase,
        updatedAt: nowBase,
      })
      spansToPut.push(
        {
          id: nextId(),
          sourceType: 'capture',
          sourceId: demoCap2Id,
          date: today,
          start: 4,
          end: 8,
          quote: 'Gogo',
          itemId: rahulItem.id,
          auto: true,
          createdAt: nowBase,
          updatedAt: nowBase,
        },
        {
          id: nextId(),
          sourceType: 'capture',
          sourceId: demoCap2Id,
          date: today,
          start: 18,
          end: 22,
          quote: 'park',
          itemId: parkItem.id,
          auto: true,
          rejected: true, // Rejected auto-tag stays hidden & never re-tags
          createdAt: nowBase,
          updatedAt: nowBase,
        }
      )
    }

    await db.transaction(
      'rw',
      [
        db.days,
        db.captures,
        db.captureLinks,
        db.entries,
        db.entryLinks,
        db.answers,
        db.answerLinks,
        db.spans,
      ],
      async () => {
        if (daysToPut.length > 0) await db.days.bulkPut(daysToPut)
        if (capturesToPut.length > 0) await db.captures.bulkPut(capturesToPut)
        if (captureLinksToPut.length > 0) await db.captureLinks.bulkPut(captureLinksToPut)
        if (entriesToPut.length > 0) await db.entries.bulkPut(entriesToPut)
        if (entryLinksToPut.length > 0) await db.entryLinks.bulkPut(entryLinksToPut)
        if (answersToPut.length > 0) await db.answers.bulkPut(answersToPut)
        if (answerLinksToPut.length > 0) await db.answerLinks.bulkPut(answerLinksToPut)
        if (spansToPut.length > 0) await db.spans.bulkPut(spansToPut)
      }
    )
  }

  // Bypass closed guard only while seeding historical closed chapter days if any
  await db.runBypassingClosedGuard(seedRange)

  await saveAppSetting('onboardingDone', true, db)
  await saveAppSetting(
    'modules',
    {
      ...DEFAULT_APP_SETTINGS.modules,
      cycle: true,
    },
    db
  )

  return {
    chaptersCount: chaptersCreated.length,
    daysCount: totalDays,
    entriesCount,
    answersCount,
  }
}
