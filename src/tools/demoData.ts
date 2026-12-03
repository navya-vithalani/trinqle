import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import { generateUUIDv7 } from '../core/ids'
import { addDays, logicalDate, DEFAULT_WINDOW } from '../core/logicalDay'
import { buildFrozenChapter } from '../core/freeze'
import { generateInsights } from '../core/engine/generator'
import { isQuestionVisible } from '../core/formEngine'
import { importFormPack } from '../data/formPack/importer'
import { COLOR_SWATCHES, legacyRatingToDayRating } from '../core/colors'
import { saveAppSetting } from '../core/settings'
import starterPack from '../content/starter-form-pack.json'
import {
  WORDS_LIBRARY_ID,
  WORDS_LIBRARY_NAME,
  type Chapter,
  type ChapterFrozen,
  type ChapterPhoto,
  type Day,
  type Answer,
  type AnswerLink,
  type Cycle,
  type FormPack,
  type Item,
  type Library,
  type LibraryConfig,
  type NumberConfig,
  type Part,
  type PartTracking,
  type Question,
  type Run,
  type Insight,
  type ScaleConfig,
  type Section,
  type TimeRangeValue,
  type QotdEntry,
  type BookPick,
  type ReflectionBlock,
} from '../data/types'

function createSeededPRNG(seed: number) {
  let s = seed % 2147483647
  if (s <= 0) s += 2147483646
  return () => {
    s = (s * 16807) % 2147483647
    return (s - 1) / 2147483646
  }
}

const SAMPLE_TITLES = [
  'Morning walk by the river',
  'Focused study afternoon',
  'Slow rainy evening',
  'Deep build sprint',
  'Quiet reading & tea',
  'Catching up with friends',
  'Fresh reset Sunday',
  'Productive problem solving',
  'Balanced work & rest',
  'Early night recharge',
]

const SAMPLE_HIGHLIGHTS = [
  'Steady rhythm across the day and calmer evening.',
  'Good morning energy, stayed consistent with habits.',
  'Felt grounded after taking a proper break.',
  'Moved through tough tasks with patience.',
  'Low noise, solid rest, clear priorities.',
]

const PHRASE_BANK = [
  'clear morning focus',
  'quiet evening walk',
  'deep focus session',
  'restorative sleep night',
  'steady afternoon rhythm',
]

const TEXT_FILLERS = [
  'Spent time reflecting on what felt sustainable today.',
  'Noticed how pacing earlier in the afternoon changed the evening mood.',
  'Kept routines simple and wrapped up screens a bit earlier.',
  'Small consistent steps added up by the end of the night.',
]

const STICKERS = ['star', 'cat-face', 'sun', 'moon', 'leaf', 'flower', 'cloud']
const DEMO_WORDS = ['grounded', 'curious', 'quiet', 'energized', 'steady', 'hopeful']
const DEMO_QOTD_PROMPTS = [
  { text: 'What did you notice today that you usually miss?', theme: 'reflective' },
  { text: 'What small thing brought you comfort today?', theme: 'gratitude' },
  { text: 'If tomorrow could repeat one hour of today, which one?', theme: 'hypothetical' },
  { text: 'What drained or restored your energy most today?', theme: 'reflective' },
]

// Minimal valid 1x1 PNG so chapter photos survive strict magic-byte validation
const SAMPLE_PNG_BYTES = new Uint8Array([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
  0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
  0x08, 0x02, 0x00, 0x00, 0x00, 0x90, 0x77, 0x53,
  0xde, 0x00, 0x00, 0x00, 0x0c, 0x49, 0x44, 0x41,
  0x54, 0x08, 0xd7, 0x63, 0xf8, 0xcf, 0xc0, 0x00,
  0x00, 0x03, 0x01, 0x01, 0x00, 0x18, 0xdd, 0x8d,
  0xb0, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e,
  0x44, 0xae, 0x42, 0x60, 0x82,
])

function makeDemoPhotoBlob(): Blob {
  return new Blob([SAMPLE_PNG_BYTES], { type: 'image/png' })
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val))
}

function formatHhMm(totalMinutes: number): string {
  const m = ((Math.round(totalMinutes) % 1440) + 1440) % 1440
  const hh = Math.floor(m / 60)
  const mm = m % 60
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`
}

export interface DemoDataOptions {
  seed?: number
  daysCount?: number
  referenceDate?: string
  mode?: 'realistic' | 'null'
  includeCycles?: boolean
}

export interface PlantedSpecSummary {
  primaryOutcomeKey: string
  secondaryOutcomeKey?: string
  positiveDriverKeys: string[]
  negativeDriverKeys: string[]
  laggedDriverKey?: string
  plantedItemIds: string[]
  plantedPhrase: string
}

export interface DemoDataResult {
  seed: number
  mode: 'realistic' | 'null'
  chaptersCount: number
  daysCount: number
  answersCount: number
  answerLinksCount: number
  cyclesCount: number
  insightsCount: number
  qotdCount: number
  bookPicksCount: number
  photosCount: number
  planted: PlantedSpecSummary
}

/**
 * Form-driven seeded journal data generator (v2).
 * Reads whatever form is currently active in `db` and generates realistic entries
 * (`dayRating`, `highlights`, `stickerId`, `wordItemId`, `colorKey`), QOTD entries,
 * reflection blocks, book picks, chapter photos, cycles, repeating sessions,
 * and closed chapters with `chapterFrozen` payloads.
 */
export async function generateDemoData(
  db: TrinqleDB = defaultDb,
  options: DemoDataOptions = {}
): Promise<DemoDataResult> {
  const seed = options.seed ?? Math.floor(Math.random() * 900000) + 1000
  const mode: 'realistic' | 'null' = options.mode ?? 'realistic'
  const includeCycles = options.includeCycles ?? true
  const rand = createSeededPRNG(seed)
  const visualRand = createSeededPRNG(seed + 104729)

  const [sections, questions, parts, libraries, existingItems] = await Promise.all([
    db.sections.filter((s) => !s.deletedAt).toArray(),
    db.questions.filter((q) => !q.deletedAt).toArray(),
    db.parts.filter((p) => !p.deletedAt).toArray(),
    db.libraries.filter((l) => !l.deletedAt).toArray(),
    db.items.filter((i) => !i.deletedAt).toArray(),
  ])

  if (sections.length === 0 || questions.length === 0 || parts.length === 0) {
    throw new Error(
      'No active form is configured yet. Import a form pack or build sections first before generating demo data.'
    )
  }

  // Ensure reserved Words library exists and has demo word items
  const nowTs = Date.now()
  let wordsLib = libraries.find((l) => l.id === WORDS_LIBRARY_ID)
  const createdLibraries: Library[] = []
  if (!wordsLib) {
    wordsLib = {
      id: WORDS_LIBRARY_ID,
      name: WORDS_LIBRARY_NAME,
      createdAt: nowTs,
      updatedAt: nowTs,
    }
    createdLibraries.push(wordsLib)
  }
  const allLibraries = [...libraries, ...createdLibraries]

  const sectionMap = new Map<string, Section>(sections.map((s) => [s.id, s]))
  const chapEndQuestions = questions.filter((q) => q.showWhen?.chapterDay?.from === 'end')
  const chapEndQIdSet = new Set(chapEndQuestions.map((q) => q.id))
  const dailyQuestions = questions.filter((q) => !chapEndQIdSet.has(q.id))

  const dailyQIds = new Set(dailyQuestions.map((q) => q.id))
  const dailyParts = parts.filter((p) => dailyQIds.has(p.questionId))

  const itemsByLibrary = new Map<string, Item[]>()
  for (const it of existingItems) {
    const arr = itemsByLibrary.get(it.libraryId) || []
    arr.push(it)
    itemsByLibrary.set(it.libraryId, arr)
  }
  const createdItems: Item[] = []
  for (const lib of allLibraries) {
    if (!(itemsByLibrary.get(lib.id)?.length)) {
      const defaults = lib.id === WORDS_LIBRARY_ID ? DEMO_WORDS : ['Focused', 'Outdoors', 'Relaxed']
      const arr: Item[] = []
      defaults.forEach((name, idx) => {
        const item: Item = {
          id: `demo_item_${lib.id}_${idx}`,
          libraryId: lib.id,
          name,
          createdAt: nowTs,
          updatedAt: nowTs,
        }
        arr.push(item)
        createdItems.push(item)
      })
      itemsByLibrary.set(lib.id, arr)
    }
  }
  const allItems = [...existingItems, ...createdItems]
  const wordPool = itemsByLibrary.get(WORDS_LIBRARY_ID) || []

  // Discover candidate metrics dynamically from the active form
  const numericOutcomes = dailyParts.filter(
    (p) => (p.kind === 'scale' || p.kind === 'number') && !p.gate
  )
  const scaleFirst = [
    ...numericOutcomes.filter((p) => p.kind === 'scale'),
    ...numericOutcomes.filter((p) => p.kind === 'number'),
  ]
  const primaryOutcome = scaleFirst[0]
  const secondaryOutcome = scaleFirst.find(
    (p) => p.questionId !== primaryOutcome?.questionId
  ) ?? scaleFirst[1]

  const candidateDrivers = dailyParts.filter(
    (p) =>
      p.id !== primaryOutcome?.id &&
      p.id !== secondaryOutcome?.id &&
      (p.kind === 'yesno' || p.kind === 'number' || p.kind === 'timerange' || p.kind === 'scale')
  )
  const chosenPositiveDrivers: Part[] = []
  const chosenNegativeDrivers: Part[] = []
  const usedQ = new Set<string>()
  for (const p of candidateDrivers) {
    if (usedQ.has(p.questionId)) continue
    if (chosenPositiveDrivers.length < 2) {
      chosenPositiveDrivers.push(p)
      usedQ.add(p.questionId)
    } else if (chosenNegativeDrivers.length < 2) {
      chosenNegativeDrivers.push(p)
      usedQ.add(p.questionId)
    }
  }
  const laggedDriver =
    candidateDrivers.find((p) => !usedQ.has(p.questionId)) || chosenPositiveDrivers[0]

  const libraryParts = dailyParts.filter((p) => p.kind === 'library')
  const plantedItemIds: string[] = []
  for (const lp of libraryParts.slice(0, 2)) {
    const libId = (lp.config as LibraryConfig)?.libraryId
    const libList = libId ? itemsByLibrary.get(libId) : undefined
    if (libList && libList[0]) plantedItemIds.push(libList[0].id)
  }

  const totalDays = Math.max(28, options.daysCount ?? 75)
  const refDate = options.referenceDate || logicalDate(new Date(), undefined, DEFAULT_WINDOW.endHour)
  const startDate = addDays(refDate, -totalDays + 1)

  const ch1Span = Math.min(28, Math.max(20, Math.floor(totalDays / 3)))
  const ch2Span = Math.min(28, Math.max(20, Math.floor((totalDays - ch1Span) / 2)))
  const ch1Start = startDate
  const ch1End = addDays(ch1Start, ch1Span - 1)
  const ch2Start = addDays(ch1End, 1)
  const ch2End = addDays(ch2Start, ch2Span - 1)
  const ch3Start = addDays(ch2End, 1)
  const ch3PlannedEnd = addDays(ch3Start, 27) > refDate ? addDays(ch3Start, 27) : refDate

  const baseTs = Date.UTC(
    Number(ch1Start.slice(0, 4)),
    Number(ch1Start.slice(5, 7)) - 1,
    Number(ch1Start.slice(8, 10))
  )

  const chapter1Id = generateUUIDv7(baseTs)
  const chapter2Id = generateUUIDv7(baseTs + 28 * 86400000)
  const chapter3Id = generateUUIDv7(baseTs + 56 * 86400000)

  const cycles: Cycle[] = []
  const cycleDayByDate = new Map<string, number>()
  if (includeCycles) {
    let cCursor = addDays(ch1Start, 3)
    let cIdx = 0
    while (cCursor <= refDate && cIdx < 6) {
      const cEndCandidate = addDays(cCursor, 4)
      const isClosedCycle = cEndCandidate < addDays(refDate, -1)
      const cId = generateUUIDv7(baseTs + cIdx * 1000000 + 500)
      cycles.push({
        id: cId,
        startDate: cCursor,
        endDate: isClosedCycle ? cEndCandidate : undefined,
        createdAt: baseTs + cIdx * 86400000,
        updatedAt: baseTs + cIdx * 86400000,
      })
      const activeEnd = isClosedCycle ? cEndCandidate : refDate
      let d = cCursor
      let cDay = 1
      while (d <= activeEnd && cDay <= 10) {
        cycleDayByDate.set(d, cDay)
        d = addDays(d, 1)
        cDay++
      }
      cCursor = addDays(cCursor, 27 + Math.round(rand() * 2))
      cIdx++
    }
  }

  const posSignalSeries: number[] = []
  const negSignalSeries: number[] = []
  const lagSignalSeries: number[] = []
  const phraseIdx = Math.floor(rand() * PHRASE_BANK.length)
  const plantedPhrase = PHRASE_BANK[phraseIdx]

  for (let i = 0; i < totalDays; i++) {
    if (mode === 'null') {
      posSignalSeries.push(rand() > 0.5 ? 1 : 0)
      negSignalSeries.push(rand() > 0.5 ? 1 : 0)
      lagSignalSeries.push(rand() > 0.5 ? 1 : 0)
    } else {
      const dateStr = addDays(startDate, i)
      const [y, m, d] = dateStr.split('-').map(Number)
      const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay()
      const weekendBoost = wd === 0 || wd === 6 ? 0.25 : wd === 1 ? -0.25 : 0
      const posP = clamp(0.55 + weekendBoost + 0.1 * Math.sin(i / 5), 0.15, 0.9)
      const negP = clamp(0.35 - 0.12 * weekendBoost + 0.1 * Math.cos(i / 6), 0.1, 0.85)
      posSignalSeries.push(rand() < posP ? 1 : 0)
      negSignalSeries.push(rand() < negP ? 1 : 0)
      lagSignalSeries.push(rand() < 0.45 ? 1 : 0)
    }
  }

  const days: Day[] = []
  const answers: Answer[] = []
  const answerKeySet = new Set<string>()
  const answerLinks: AnswerLink[] = []
  const qotdEntries: QotdEntry[] = []

  const questionPartsMap = new Map<string, Part[]>()
  for (const p of dailyParts) {
    const arr = questionPartsMap.get(p.questionId) || []
    arr.push(p)
    questionPartsMap.set(p.questionId, arr)
  }

  const topQuestions = dailyQuestions
    .filter((q) => !q.parentId)
    .sort((a, b) => a.order - b.order)
  const subQuestionsByParent = new Map<string, Question[]>()
  for (const q of dailyQuestions) {
    if (q.parentId) {
      const arr = subQuestionsByParent.get(q.parentId) || []
      arr.push(q)
      subQuestionsByParent.set(q.parentId, arr)
    }
  }

  const positiveDriverIds = new Set(chosenPositiveDrivers.map((p) => p.id))
  const negativeDriverIds = new Set(chosenNegativeDrivers.map((p) => p.id))

  for (let i = 0; i < totalDays; i++) {
    const dateStr = addDays(startDate, i)
    const [yy, mm, dd] = dateStr.split('-').map(Number)
    const weekday = new Date(Date.UTC(yy, mm - 1, dd)).getUTCDay()

    if (i < totalDays - 2 && rand() < 0.07) continue

    const chapterId =
      dateStr <= ch1End ? chapter1Id : dateStr <= ch2End ? chapter2Id : chapter3Id
    const isCh3 = chapterId === chapter3Id
    const dayTs = baseTs + i * 86400000 + 21 * 3600000
    const isAddedLaterDemoDay = rand() < 0.18
    const answerCreatedAt = isAddedLaterDemoDay ? dayTs + 36 * 3600000 : dayTs
    const cycleDay = cycleDayByDate.get(dateStr)

    const posSignal = posSignalSeries[i]
    const negSignal = negSignalSeries[i]
    const lagPrev = i > 0 ? lagSignalSeries[i - 1] : 0
    const isMonday = weekday === 1
    const isWeekend = weekday === 0 || weekday === 6

    let dayFactor = rand()
    let hasPlantedTagToday = false
    if (mode === 'realistic') {
      const progressDrift = (i / Math.max(1, totalDays - 1)) * 0.16
      const wdEffect = isMonday ? -0.18 : isWeekend ? 0.14 : 0
      const cycEffect = cycleDay && cycleDay <= 4 ? -0.15 : 0
      dayFactor = clamp(
        0.46 +
          0.26 * posSignal -
          0.24 * negSignal +
          0.14 * lagPrev +
          progressDrift +
          wdEffect +
          cycEffect +
          (rand() - 0.5) * 0.18,
        0.04,
        0.98
      )
    }

    const dayAnswersList: Answer[] = []
    const isPartialDay = rand() < 0.12

    const formSnap = {
      sections,
      questions: dailyQuestions,
      parts: dailyParts,
    }

    const fillPartForInstance = (
      q: Question,
      part: Part,
      instance: number,
      allowSkipExtra: boolean
    ): unknown => {
      const uniqueKey = `${dateStr}|${part.id}|${instance}`
      if (answerKeySet.has(uniqueKey)) return undefined

      if (allowSkipExtra && part.level === 'extra' && rand() < 0.45) {
        return undefined
      }

      let value: unknown
      const isPosDriver = positiveDriverIds.has(part.id)
      const isNegDriver = negativeDriverIds.has(part.id)
      const isLagDriver = laggedDriver?.id === part.id
      const isPrimaryOut = primaryOutcome?.id === part.id
      const isSecOut = secondaryOutcome?.id === part.id
      const tracking = (part.config as { tracking?: PartTracking })?.tracking
      const targetShouldHit =
        mode === 'realistic' && Boolean(tracking) && (posSignal === 1 || (isWeekend && rand() < 0.85))

      if (part.kind === 'yesno') {
        if (mode === 'null') {
          value = rand() < 0.55
        } else if (tracking?.mode === 'yesno') {
          const wantYes = tracking.want === 'yes'
          const hit = targetShouldHit ? rand() < 0.88 : rand() < 0.28
          value = hit ? wantYes : !wantYes
        } else if (isPosDriver) {
          value = posSignal === 1
        } else if (isNegDriver) {
          value = negSignal === 1
        } else if (isLagDriver) {
          value = lagSignalSeries[i] === 1
        } else if (part.gate) {
          value = rand() < 0.72
        } else {
          value = rand() < clamp(0.35 + dayFactor * 0.45, 0.15, 0.9)
        }
      } else if (part.kind === 'scale') {
        const cfg = (part.config || {}) as Partial<ScaleConfig>
        const divisions = Math.max(2, typeof cfg.divisions === 'number' ? cfg.divisions : 10)
        let norm = rand()
        if (mode === 'realistic') {
          if (tracking?.mode === 'compare') {
            const targetNorm = clamp(tracking.value / 10, 0.1, 0.9)
            if (tracking.op === 'gte') {
              norm = targetShouldHit ? clamp(targetNorm + rand() * (1 - targetNorm), 0, 1) : clamp(targetNorm * 0.65 * rand(), 0, 1)
            } else if (tracking.op === 'lte') {
              norm = targetShouldHit ? clamp(targetNorm * rand(), 0, 1) : clamp(targetNorm + 0.1 + rand() * 0.35, 0, 1)
            } else {
              norm = targetShouldHit ? targetNorm : clamp(targetNorm + (rand() > 0.5 ? 0.35 : -0.35), 0, 1)
            }
          } else if (isPrimaryOut) {
            norm = clamp(dayFactor + (rand() - 0.5) * 0.1, 0, 1)
          } else if (isSecOut) {
            norm = clamp(0.75 * dayFactor + 0.25 * (1 - negSignal) + (rand() - 0.5) * 0.12, 0, 1)
          } else if (isPosDriver) {
            norm = posSignal ? clamp(0.75 + rand() * 0.2, 0, 1) : clamp(0.25 + rand() * 0.2, 0, 1)
          } else if (isNegDriver) {
            norm = negSignal ? clamp(0.78 + rand() * 0.2, 0, 1) : clamp(0.2 + rand() * 0.25, 0, 1)
          } else {
            norm = clamp(0.3 + dayFactor * 0.55 + (rand() - 0.5) * 0.2, 0, 1)
          }
        }
        const bucket = Math.round(norm * (divisions - 1))
        value = Number(((bucket / (divisions - 1)) * 10).toFixed(2))
      } else if (part.kind === 'number') {
        const cfg = (part.config || {}) as Partial<NumberConfig>
        const min = typeof cfg.min === 'number' ? cfg.min : 0
        const max = typeof cfg.max === 'number' ? cfg.max : 20
        const step = typeof cfg.step === 'number' && cfg.step > 0 ? cfg.step : 1
        if (mode === 'realistic' && tracking?.mode === 'compare') {
          const hitNow = targetShouldHit ? rand() < 0.86 : rand() < 0.25
          const targetV = tracking.value
          let rawTarget: number
          if (tracking.op === 'gte') {
            rawTarget = hitNow ? targetV + Math.round(rand() * 3) * step : Math.max(min, targetV - (1 + Math.round(rand() * 3)) * step)
          } else if (tracking.op === 'lte') {
            rawTarget = hitNow ? Math.max(min, targetV - Math.round(rand() * 2) * step) : Math.min(max, targetV + (1 + Math.round(rand() * 3)) * step)
          } else {
            rawTarget = hitNow ? targetV : Math.max(min, targetV - 2 * step)
          }
          value = clamp(Number((Math.round(rawTarget / step) * step).toFixed(2)), min, max)
        } else {
          let norm = rand()
          if (mode === 'realistic') {
            if (isPosDriver) {
              norm = posSignal ? clamp(0.65 + rand() * 0.25, 0, 1) : clamp(0.15 + rand() * 0.2, 0, 1)
            } else if (isNegDriver) {
              norm = negSignal ? clamp(0.65 + rand() * 0.25, 0, 1) : clamp(0.15 + rand() * 0.2, 0, 1)
            } else if (isLagDriver) {
              norm = lagSignalSeries[i] ? 0.72 : 0.22
            } else if (isPrimaryOut || isSecOut) {
              norm = clamp(dayFactor * 0.75 + rand() * 0.25, 0, 1)
            } else {
              norm = clamp(0.25 + dayFactor * 0.5 + (rand() - 0.5) * 0.25, 0, 1)
            }
          }
          const realisticSpan = Math.min(max, min + Math.max(step * 8, (max - min) * 0.65))
          const rawVal = min + norm * (realisticSpan - min)
          value = Number((Math.round(rawVal / step) * step).toFixed(2))
          value = clamp(value as number, min, max)
        }
      } else if (part.kind === 'timerange') {
        const looksLikeSleep = /sleep|bed|rest/i.test(q.label + ' ' + part.label)
        if (mode === 'realistic' && tracking?.mode === 'window') {
          const [sh, sm] = tracking.start.split(':').map(Number)
          const [eh, em] = tracking.end.split(':').map(Number)
          const tStartMin = (sh || 23) * 60 + (sm || 0)
          const tEndMin = (eh || 7) * 60 + (em || 0)
          const jitter = targetShouldHit
            ? Math.round((rand() - 0.5) * Math.max(10, tracking.toleranceMin))
            : (rand() > 0.5 ? 1 : -1) * (tracking.toleranceMin + 35 + Math.round(rand() * 45))
          const sMin = (tStartMin + jitter + 1440) % 1440
          const eMin = (tEndMin + Math.round(jitter * 0.6) + 1440) % 1440
          const startStr = formatHhMm(sMin)
          const endStr = formatHhMm(eMin)
          value = {
            start: startStr,
            end: endStr,
            crossesMidnight: startStr > endStr,
          } satisfies TimeRangeValue
        } else if (looksLikeSleep) {
          const sleepStartMin =
            mode === 'realistic' && negSignal === 1
              ? 24 * 60 + 25 + Math.round(rand() * 45)
              : 23 * 60 + Math.round(rand() * 45)
          const durMin =
            mode === 'realistic'
              ? clamp(
                  Math.round(330 + dayFactor * 165 - negSignal * 45 + (rand() - 0.5) * 35),
                  270,
                  560
                )
              : Math.round(360 + rand() * 140)
          const endMin = (sleepStartMin + durMin) % 1440
          const startStr = formatHhMm(sleepStartMin)
          const endStr = formatHhMm(endMin)
          const tr: TimeRangeValue = {
            start: startStr,
            end: endStr,
            crossesMidnight: startStr > endStr,
          }
          value = tr
        } else {
          const baseStart = 9 * 60 + instance * 180 + Math.round(rand() * 60)
          let dur =
            mode === 'realistic' && isPosDriver
              ? posSignal === 1
                ? 75 + Math.round(rand() * 45)
                : 20 + Math.round(rand() * 20)
              : 35 + Math.round(rand() * 65)
          if (mode === 'realistic' && tracking?.mode === 'duration') {
            dur = targetShouldHit
              ? tracking.op === 'lte'
                ? Math.max(20, tracking.minutes - 20)
                : tracking.minutes + 15 + Math.round(rand() * 30)
              : tracking.op === 'lte'
                ? tracking.minutes + 35
                : Math.max(20, Math.round(tracking.minutes * 0.5))
          }
          const tr: TimeRangeValue = {
            start: formatHhMm(baseStart),
            end: formatHhMm(baseStart + dur),
            crossesMidnight: false,
          }
          value = tr
        }
      } else if (part.kind === 'library') {
        const cfg = (part.config || {}) as Partial<LibraryConfig>
        const pool = cfg.libraryId ? itemsByLibrary.get(cfg.libraryId) || [] : []
        if (pool.length > 0) {
          let selected: Item[]
          if (mode === 'realistic' && posSignal === 1 && plantedItemIds.includes(pool[0].id)) {
            selected = [pool[0]]
            hasPlantedTagToday = true
          } else {
            const pick = pool[Math.floor(rand() * pool.length)]
            selected = [pick]
          }
          if (cfg.multi && pool.length > 1 && rand() < 0.35) {
            const extra = pool[Math.floor(rand() * pool.length)]
            if (!selected.some((s) => s.id === extra.id)) selected.push(extra)
          }
          value = selected.map((s) => s.id)
          for (const item of selected) {
            const ansId = generateUUIDv7(dayTs + answers.length + answerLinks.length)
            answerLinks.push({
              id: ansId,
              answerId: `${dateStr}:${part.id}:${instance}`,
              date: dateStr,
              libraryId: item.libraryId,
              itemId: item.id,
              createdAt: dayTs,
              updatedAt: dayTs,
            })
          }
        }
      } else if (part.kind === 'text') {
        if (mode === 'realistic' && (posSignal === 1 || rand() < 0.35)) {
          const prefix =
            mode === 'realistic' && posSignal === 1 && rand() < 0.65
              ? `${plantedPhrase.charAt(0).toUpperCase() + plantedPhrase.slice(1)}. `
              : ''
          const body = TEXT_FILLERS[Math.floor(rand() * TEXT_FILLERS.length)]
          value = `${prefix}${body}`
        } else if (rand() < 0.5) {
          value = TEXT_FILLERS[Math.floor(rand() * TEXT_FILLERS.length)]
        }
      }

      if (value === undefined) return undefined

      answerKeySet.add(uniqueKey)
      const ansId = `${dateStr}:${part.id}:${instance}`
      const ansRecord: Answer = {
        id: ansId,
        date: dateStr,
        questionId: q.id,
        partId: part.id,
        instance,
        value: value as Answer['value'],
        createdAt: answerCreatedAt,
        updatedAt: answerCreatedAt,
      }
      answers.push(ansRecord)
      dayAnswersList.push(ansRecord)
      return value
    }

    for (const q of topQuestions) {
      const sec = sectionMap.get(q.sectionId)
      if (!sec || !isQuestionVisible(q, formSnap, dayAnswersList, dateStr, Boolean(cycleDay), 0)) {
        continue
      }

      const qParts = (questionPartsMap.get(q.id) || []).sort((a, b) => a.order - b.order)
      if (qParts.length === 0) continue

      const gatePart = qParts.find((p) => p.gate)
      let gateOpen = true
      if (gatePart) {
        const gVal = fillPartForInstance(q, gatePart, 0, false)
        gateOpen = Boolean(gVal)
      }

      if (!gateOpen) continue

      const nonGateParts = qParts.filter((p) => !p.gate)
      const instanceCount = q.repeats ? (rand() < 0.35 ? 2 : 1) : 1

      for (let inst = 0; inst < instanceCount; inst++) {
        for (const p of nonGateParts) {
          fillPartForInstance(q, p, inst, isPartialDay)
        }

        const children = subQuestionsByParent.get(q.id) || []
        for (const sq of children) {
          if (!isQuestionVisible(sq, formSnap, dayAnswersList, dateStr, Boolean(cycleDay), inst)) {
            continue
          }
          const sqParts = (questionPartsMap.get(sq.id) || []).sort((a, b) => a.order - b.order)
          const sqGate = sqParts.find((p) => p.gate)
          if (sqGate) {
            const openSq = fillPartForInstance(sq, sqGate, inst, false)
            if (!openSq) continue
          }
          for (const sp of sqParts.filter((p) => !p.gate)) {
            fillPartForInstance(sq, sp, inst, isPartialDay)
          }
        }
      }
    }

    const rawScore = clamp(3.5 + dayFactor * 6.0, 0, 10)
    const dayRating = legacyRatingToDayRating(rawScore) ?? 3
    const wordItemId =
      wordPool.length > 0 ? wordPool[Math.floor(visualRand() * wordPool.length)].id : undefined
    const colorKey = COLOR_SWATCHES[Math.floor(visualRand() * COLOR_SWATCHES.length)].key

    days.push({
      date: dateStr,
      chapterId,
      title: SAMPLE_TITLES[Math.floor(rand() * SAMPLE_TITLES.length)],
      highlights:
        mode === 'realistic' && hasPlantedTagToday
          ? `${plantedPhrase.charAt(0).toUpperCase() + plantedPhrase.slice(1)} made the difference.`
          : SAMPLE_HIGHLIGHTS[Math.floor(rand() * SAMPLE_HIGHLIGHTS.length)],
      dayRating,
      stickerId: STICKERS[Math.floor(visualRand() * STICKERS.length)],
      wordItemId,
      colorKey,
      backfilled: !isCh3 && rand() < 0.1,
      filledAt: dayTs,
      updatedAt: dayTs,
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    })

    // Seed periodic QOTD entries
    if (i % 3 === 0) {
      const prompt = DEMO_QOTD_PROMPTS[i % DEMO_QOTD_PROMPTS.length]
      qotdEntries.push({
        id: generateUUIDv7(dayTs + 123),
        date: dateStr,
        promptText: prompt.text,
        theme: prompt.theme,
        answer: 'Took a pause in the evening and appreciated how steady the week felt.',
        rerollCount: 0,
        createdAt: dayTs,
        updatedAt: dayTs,
      })
    }
  }

  // Run Insights Engine on full generated history
  const analysisResult = generateInsights({
    days,
    answers,
    questions,
    parts,
    items: allItems,
    answerLinks,
    cycles,
    qotdEntries,
    options: {
      bar: 6.5,
      minShow: 20,
      minN: 5,
      maxTests: 4000,
      trackingExtras: { targets: true, streaks: true, addedLater: true },
    },
  })

  const runTs = Date.now()
  const initialRun: Run = {
    id: generateUUIDv7(runTs),
    at: runTs,
    trigger: 'manual',
    windowStart: startDate,
    windowEnd: refDate,
    nGenerated: analysisResult.insights.length,
    nAboveBar: analysisResult.nAboveBar,
    bar: 6.5,
    createdAt: runTs,
    updatedAt: runTs,
  }

  const toStoredInsights = (
    results: typeof analysisResult.insights,
    runId: string,
    tsBase: number
  ): Insight[] =>
    results.map((ins, idx) => ({
      id: generateUUIDv7(tsBase + idx + 1),
      runId,
      signature: ins.signature,
      kind: ins.kind,
      payload: {
        headline: ins.headline,
        facts: ins.facts.length > 0 ? ins.facts : [ins.headline],
        evidenceDays: ins.evidenceDays.map((e) => ({
          date: e.date,
          title: e.title,
          highlights: e.highlights,
        })),
        ...(ins.highlightPhrase ? { highlightPhrase: ins.highlightPhrase } : {}),
        ...(ins.chartSpec ? { chartSpec: ins.chartSpec } : {}),
      },
      sureness: ins.sureness,
      surprise: ins.surprise,
      score: ins.score,
      status: 'active',
      createdAt: tsBase + idx + 1,
      updatedAt: tsBase + idx + 1,
    }))

  const targetInsightsPool = analysisResult.insights.filter((i) => i.kind === 'target').slice(0, 8)
  const textInsightsPool = analysisResult.insights.filter((i) => i.kind === 'text').slice(0, 8)
  const reservedSigs = new Set(
    [...targetInsightsPool, ...textInsightsPool].map((ins) => ins.signature)
  )
  const remainingPool = analysisResult.insights
    .filter((i) => !reservedSigs.has(i.signature))
    .slice(0, Math.max(0, 35 - reservedSigs.size))
  const balancedDemoInsights = [...targetInsightsPool, ...textInsightsPool, ...remainingPool].sort(
    (a, b) => b.score - a.score
  )

  const storedInsights = toStoredInsights(balancedDemoInsights, initialRun.id, runTs)

  const makeReflectionBlocks = (ts: number): ReflectionBlock[] => [
    {
      id: generateUUIDv7(ts + 1),
      kind: 'preset',
      presetKey: 'learned',
      title: 'What I learned this chapter',
      text: 'Balanced daily habits, noticed clearer links between sleep, activity, and mood.',
      order: 0,
      createdAt: ts,
      updatedAt: ts,
    },
    {
      id: generateUUIDv7(ts + 2),
      kind: 'custom',
      title: 'Note for the next chapter',
      text: 'Keep evenings unhurried and preserve consistent sleep timing.',
      order: 1,
      createdAt: ts,
      updatedAt: ts,
    },
  ]

  const formSnapshotStart = {
    sections,
    questions,
    parts,
    libraries: allLibraries,
  }
  const ch2FormSnapshotStart =
    questions.length > 1
      ? {
          ...formSnapshotStart,
          questions: questions.slice(0, -1),
        }
      : formSnapshotStart

  const ch1Days = days.filter((d) => d.date >= ch1Start && d.date <= ch1End)
  const ch1Dates = new Set(ch1Days.map((d) => d.date))
  const ch1Answers = answers.filter((a) => ch1Dates.has(a.date))
  const ch1Links = answerLinks.filter((l) => ch1Dates.has(l.date))
  const ch1Qotd = qotdEntries.filter((q) => q.date >= ch1Start && q.date <= ch1End)

  const ch2Days = days.filter((d) => d.date >= ch2Start && d.date <= ch2End)
  const ch2Dates = new Set(ch2Days.map((d) => d.date))
  const ch2Answers = answers.filter((a) => ch2Dates.has(a.date))
  const ch2Links = answerLinks.filter((l) => ch2Dates.has(l.date))
  const ch2Qotd = qotdEntries.filter((q) => q.date >= ch2Start && q.date <= ch2End)

  const chapter1: Chapter = {
    id: chapter1Id,
    title: 'Chapter 1: Foundations',
    summary: 'Establishing steady daily rhythms, reflections, and baseline metrics.',
    startDate: ch1Start,
    plannedEndDate: ch1End,
    endDate: ch1End,
    status: 'closed',
    themeId: 'cutesy-light',
    characterId: 'white-cat',
    backCoverText: 'The chapter where small daily habits quietly took root.',
    openingQuote: {
      text: 'Building gentle evening routines one day at a time.',
      name: 'Trinqle',
      date: ch1Start,
    },
    closingQuote: {
      text: 'Small steps compound faster than perfection.',
      name: 'Trinqle',
      date: ch1End,
    },
    reflections: { version: 1, blocks: makeReflectionBlocks(baseTs + 100) },
    formSnapshotStart: { sections: [], questions: [], parts: [], libraries: [] },
    closedAt: new Date(ch1End).getTime() + 3600000,
    createdAt: baseTs,
    updatedAt: baseTs,
  }

  const ch1Insights = generateInsights({
    days: ch1Days,
    answers: ch1Answers,
    questions,
    parts,
    items: allItems,
    answerLinks: ch1Links,
    cycles,
    options: { bar: 6.5, minShow: 15, minN: 5, maxTests: 1500 },
  })
  const ch1StoredInsights = toStoredInsights(ch1Insights.insights.slice(0, 12), initialRun.id, runTs + 100)

  const chapter2: Chapter = {
    id: chapter2Id,
    title: 'Chapter 2: Momentum',
    summary: 'Tracking deep focus, sleep quality, and habits across a full cycle.',
    startDate: ch2Start,
    plannedEndDate: ch2End,
    endDate: ch2End,
    status: 'closed',
    themeId: 'clay-light',
    characterId: 'cookie-man',
    backCoverText: 'Finding calm structure in busy weeks.',
    openingQuote: {
      text: 'Seeing how sleep and deep work shape my mood.',
      name: 'Trinqle',
      date: ch2Start,
    },
    closingQuote: {
      text: 'Steady mornings carried the whole month.',
      name: 'Trinqle',
      date: ch2End,
    },
    reflections: { version: 1, blocks: makeReflectionBlocks(baseTs + 28 * 86400000 + 100) },
    formSnapshotStart: ch2FormSnapshotStart,
    closedAt: new Date(ch2End).getTime() + 3600000,
    createdAt: baseTs + 28 * 86400000,
    updatedAt: baseTs + 28 * 86400000,
  }

  const ch2Insights = generateInsights({
    days: ch2Days,
    answers: ch2Answers,
    questions,
    parts,
    items: allItems,
    answerLinks: ch2Links,
    cycles,
    options: { bar: 6.5, minShow: 15, minN: 5, maxTests: 1500 },
  })
  const ch2StoredInsights = toStoredInsights(ch2Insights.insights.slice(0, 12), initialRun.id, runTs + 200)

  const chapter3: Chapter = {
    id: chapter3Id,
    title: 'Chapter 3: Current Journey',
    startDate: ch3Start,
    plannedEndDate: ch3PlannedEnd,
    status: 'open',
    themeId: 'cutesy-light',
    characterId: 'white-cat',
    openingQuote: {
      text: 'Noticing what genuinely brings energy and calm.',
      name: 'Trinqle',
      date: ch3Start,
    },
    reflections: { version: 1, blocks: makeReflectionBlocks(baseTs + 56 * 86400000 + 100) },
    formSnapshotStart,
    createdAt: baseTs + 56 * 86400000,
    updatedAt: baseTs + 56 * 86400000,
  }

  const chapterPhotos: ChapterPhoto[] = [
    {
      id: generateUUIDv7(baseTs + 7001),
      chapterId: chapter1Id,
      blob: makeDemoPhotoBlob(),
      order: 0,
      caption: 'Chapter 1 cover memory',
      isCover: true,
      createdAt: nowTs,
      updatedAt: nowTs,
    },
    {
      id: generateUUIDv7(baseTs + 7002),
      chapterId: chapter1Id,
      blob: makeDemoPhotoBlob(),
      order: 1,
      caption: 'Morning tea & journal desk',
      isCover: false,
      createdAt: nowTs,
      updatedAt: nowTs,
    },
    {
      id: generateUUIDv7(baseTs + 7003),
      chapterId: chapter1Id,
      blob: makeDemoPhotoBlob(),
      order: 2,
      caption: 'Evening park walk',
      isCover: false,
      createdAt: nowTs,
      updatedAt: nowTs,
    },
    {
      id: generateUUIDv7(baseTs + 7004),
      chapterId: chapter2Id,
      blob: makeDemoPhotoBlob(),
      order: 0,
      caption: 'Chapter 2 cover memory',
      isCover: true,
      createdAt: nowTs,
      updatedAt: nowTs,
    },
    {
      id: generateUUIDv7(baseTs + 7005),
      chapterId: chapter2Id,
      blob: makeDemoPhotoBlob(),
      order: 1,
      caption: 'Quiet library corner',
      isCover: false,
      createdAt: nowTs,
      updatedAt: nowTs,
    },
    {
      id: generateUUIDv7(baseTs + 7006),
      chapterId: chapter3Id,
      blob: makeDemoPhotoBlob(),
      order: 0,
      caption: 'Late afternoon light',
      isCover: false,
      createdAt: nowTs,
      updatedAt: nowTs,
    },
  ]

  // Book picks for chapters 1, 2, 3
  const bookPicks: BookPick[] = []
  const addPicksForChapter = (chId: string, chDays: Day[], chQotd: QotdEntry[], chIns: Insight[]) => {
    let order = 0
    for (const d of chDays.filter((x) => x.highlights).slice(0, 3)) {
      bookPicks.push({
        id: generateUUIDv7(baseTs + bookPicks.length + 5000),
        chapterId: chId,
        type: 'highlight',
        ref: d.date,
        order: order++,
        createdAt: nowTs,
        updatedAt: nowTs,
      })
    }
    if (chQotd[0]) {
      bookPicks.push({
        id: generateUUIDv7(baseTs + bookPicks.length + 5000),
        chapterId: chId,
        type: 'qotd',
        ref: chQotd[0].id,
        order: order++,
        createdAt: nowTs,
        updatedAt: nowTs,
      })
    }
    if (chIns[0]) {
      bookPicks.push({
        id: generateUUIDv7(baseTs + bookPicks.length + 5000),
        chapterId: chId,
        type: 'insight',
        ref: chIns[0].id,
        order: order++,
        createdAt: nowTs,
        updatedAt: nowTs,
      })
    }
    const chartPart = primaryOutcome || parts[0]
    if (chartPart) {
      bookPicks.push({
        id: generateUUIDv7(baseTs + bookPicks.length + 5000),
        chapterId: chId,
        type: 'chart',
        ref: {
          chartType: chartPart.kind === 'yesno' ? 'yesno' : 'scale_number',
          partId: chartPart.id,
        },
        order: order++,
        createdAt: nowTs,
        updatedAt: nowTs,
      })
    }
    const secondChartPart =
      dailyParts.find((p) => p.id !== chartPart?.id && (p.kind === 'yesno' || p.kind === 'scale')) ||
      null
    if (secondChartPart) {
      bookPicks.push({
        id: generateUUIDv7(baseTs + bookPicks.length + 5000),
        chapterId: chId,
        type: 'chart',
        ref: {
          chartType: secondChartPart.kind === 'yesno' ? 'yesno' : 'scale_number',
          partId: secondChartPart.id,
        },
        order: order++,
        createdAt: nowTs,
        updatedAt: nowTs,
      })
    }
    const chNonCoverPhotos = chapterPhotos.filter((p) => p.chapterId === chId && !p.isCover)
    for (const p of chNonCoverPhotos.slice(0, 2)) {
      bookPicks.push({
        id: generateUUIDv7(baseTs + bookPicks.length + 5000),
        chapterId: chId,
        type: 'photo',
        ref: p.id,
        order: order++,
        createdAt: nowTs,
        updatedAt: nowTs,
      })
    }
  }

  const ch3Days = days.filter((d) => d.chapterId === chapter3Id)
  const ch3Qotd = qotdEntries.filter((q) => q.date >= ch3Start)
  addPicksForChapter(chapter1Id, ch1Days, ch1Qotd, ch1StoredInsights)
  addPicksForChapter(chapter2Id, ch2Days, ch2Qotd, ch2StoredInsights)
  addPicksForChapter(chapter3Id, ch3Days, ch3Qotd, storedInsights)

  const frozen1: ChapterFrozen = buildFrozenChapter({
    chapter: chapter1,
    days: ch1Days,
    answers: ch1Answers,
    answerLinks: ch1Links,
    sections,
    questions,
    parts,
    libraries: allLibraries,
    items: allItems,
    insights: ch1StoredInsights,
    qotdEntries: ch1Qotd,
    bookPicks: bookPicks.filter((p) => p.chapterId === chapter1Id),
  })

  const frozen2: ChapterFrozen = buildFrozenChapter({
    chapter: chapter2,
    days: ch2Days,
    answers: ch2Answers,
    answerLinks: ch2Links,
    sections,
    questions,
    parts,
    libraries: allLibraries,
    items: allItems,
    insights: ch2StoredInsights,
    qotdEntries: ch2Qotd,
    bookPicks: bookPicks.filter((p) => p.chapterId === chapter2Id),
  })

  await db.runBypassingClosedGuard(() =>
    db.transaction(
      'rw',
      [
        db.libraries,
        db.items,
        db.chapters,
        db.days,
        db.answers,
        db.answerLinks,
        db.cycles,
        db.runs,
        db.insights,
        db.qotdEntries,
        db.bookPicks,
        db.chapterPhotos,
        db.chapterFrozen,
      ],
      async () => {
        await Promise.all([
          db.chapters.clear(),
          db.days.clear(),
          db.answers.clear(),
          db.answerLinks.clear(),
          db.cycles.clear(),
          db.runs.clear(),
          db.insights.clear(),
          db.qotdEntries.clear(),
          db.bookPicks.clear(),
          db.chapterPhotos.clear(),
          db.chapterFrozen.clear(),
        ])

        if (createdLibraries.length > 0) await db.libraries.bulkPut(createdLibraries)
        if (createdItems.length > 0) await db.items.bulkPut(createdItems)
        await db.chapters.bulkPut([chapter1, chapter2, chapter3])
        if (days.length > 0) await db.days.bulkPut(days)
        if (answers.length > 0) await db.answers.bulkPut(answers)
        if (answerLinks.length > 0) await db.answerLinks.bulkPut(answerLinks)
        if (cycles.length > 0) await db.cycles.bulkPut(cycles)
        await db.runs.put(initialRun)
        if (storedInsights.length > 0) await db.insights.bulkPut(storedInsights)
        if (qotdEntries.length > 0) await db.qotdEntries.bulkPut(qotdEntries)
        if (bookPicks.length > 0) await db.bookPicks.bulkPut(bookPicks)
        if (chapterPhotos.length > 0) await db.chapterPhotos.bulkPut(chapterPhotos)
        await db.chapterFrozen.bulkPut([frozen1, frozen2])
      }
    )
  )

  return {
    seed,
    mode,
    chaptersCount: 3,
    daysCount: days.length,
    answersCount: answers.length,
    answerLinksCount: answerLinks.length,
    cyclesCount: cycles.length,
    insightsCount: storedInsights.length,
    qotdCount: qotdEntries.length,
    bookPicksCount: bookPicks.length,
    photosCount: chapterPhotos.length,
    planted: {
      primaryOutcomeKey: primaryOutcome
        ? `${primaryOutcome.questionId}.${primaryOutcome.id}`
        : 'derived.dayRating',
      secondaryOutcomeKey: secondaryOutcome
        ? `${secondaryOutcome.questionId}.${secondaryOutcome.id}`
        : undefined,
      positiveDriverKeys: chosenPositiveDrivers.map((p) => `${p.questionId}.${p.id}`),
      negativeDriverKeys: chosenNegativeDrivers.map((p) => `${p.questionId}.${p.id}`),
      laggedDriverKey: laggedDriver ? `${laggedDriver.questionId}.${laggedDriver.id}` : undefined,
      plantedItemIds,
      plantedPhrase,
    },
  }
}

/**
 * Single-click helper for empty installations:
 * Imports the starter form pack, enables full demo toggles, and seeds a rich multi-chapter demo dataset.
 */
export async function seedFreshDemoExperience(
  db: TrinqleDB = defaultDb,
  seed = 2026
): Promise<DemoDataResult> {
  await importFormPack(starterPack as unknown as FormPack, 'replace', db)
  await saveAppSetting(
    'dayIdentifiers',
    { sticker: true, word: true, colour: true },
    db
  )
  await saveAppSetting(
    'modules',
    {
      cycle: true,
      qotd: true,
      trackingExtras: {
        streaks: true,
        targets: true,
        addedLater: true,
      },
    },
    db
  )
  return generateDemoData(db, { seed, mode: 'realistic' })
}
