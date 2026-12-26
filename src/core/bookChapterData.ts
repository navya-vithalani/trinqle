import type {
  Answer,
  AnswerValue,
  Chapter,
  ChapterFrozen,
  ChapterPhoto,
  Day,
  Item,
  NumberConfig,
  Part,
  QotdEntry,
  Question,
  Section,
  TimeRangeValue,
} from '../legacy/types'
import type {
  ChapterFrozen as V3ChapterFrozen,
  ChapterFrozenV4,
  ChapterPhoto as V3ChapterPhoto,
} from '../data/types'
import type { FormSnapshotData } from '../legacy/types'
import { db as defaultDb, type TrinqleDB } from '../data/db'
import { isChapterFrozenV4 } from './freezeV4'
import {
  assembleV4BookFromFrozen,
  assembleV4BookFromLive,
  buildV4DailyEntriesForPrint,
} from './bookV4'
import { readChapterFrozen } from './freeze'
import { ChapterRepository } from '../data/repositories'
import { getCharacter } from '../characters/registry'
import {
  assembleBookFromFrozen,
  type AssembledBook,
} from './book'
import { DAY_RATING_LABELS, getColorSwatch } from './colors'
import { type ChartDatasetInput } from './charts/compiler'
import { buildTimeRangeColorMap, deriveSessions } from './sessions'
import {
  formatDateForUser,
  formatTimeByPreference,
  loadAppSettings,
  type DateFormatPreset,
} from './settings'
import { getStickerById, RATING_FACE_STICKERS, type StickerItem } from './stickers'

export interface DailyEntryPart {
  label: string
  valueText: string
  isLong?: boolean
}

export interface DailyEntrySubQuestion {
  prompt: string
  parts: DailyEntryPart[]
}

export interface DailyEntrySession {
  instance: number
  parts: DailyEntryPart[]
  subQuestions: DailyEntrySubQuestion[]
}

export interface DailyEntryQuestion {
  prompt: string
  sessions: DailyEntrySession[]
}

export interface DailyEntrySection {
  id: string
  name: string
  questions: DailyEntryQuestion[]
}

export interface DailyEntryDayLineItem {
  partId: string
  label: string
  questionLabel: string
  colorIndex: number
  startMinutes: number
  endMinutes: number
  rangeLabel: string
}

export interface ChapterDailyEntry {
  date: string
  formattedDate: string
  title?: string
  highlights?: string
  dayRating?: Day['dayRating']
  ratingLabel?: string
  ratingFaceUrl?: string
  word?: string
  colorLabel?: string
  colorHex?: string
  stickerName?: string
  stickerUrl?: string
  backfilled?: boolean
  edited?: boolean
  dayLines: DailyEntryDayLineItem[]
  sections: DailyEntrySection[]
  qotd?: {
    promptText: string
    answer: string
  }
}

export interface ChapterExportPayload {
  chapter: Chapter
  frozen?: ChapterFrozen
  photos: ChapterPhoto[]
  assembled: AssembledBook
  chartDataset?: ChartDatasetInput
  photoDataUrls: Record<string, string>
  characterSvgText?: string
  characterSideSvgText?: string
  dailyEntries: ChapterDailyEntry[]
}

function isAnswerPresent(value: AnswerValue | undefined): boolean {
  if (value === undefined || value === null) return false
  if (typeof value === 'string') return value.trim().length > 0
  if (Array.isArray(value)) return value.length > 0
  if (typeof value === 'object') {
    const maybeRange = value as { start?: unknown; end?: unknown }
    return typeof maybeRange.start === 'string' && typeof maybeRange.end === 'string'
  }
  return true
}

function formatPartValueText(
  part: Part,
  value: AnswerValue,
  itemsById: Map<string, Item>,
  timeFormat: '12h' | '24h'
): { text: string; isLong?: boolean } {
  if (part.kind === 'yesno') {
    return { text: value === true ? 'Yes' : 'No' }
  }
  if (part.kind === 'number') {
    const cfg = part.config as Partial<NumberConfig> | undefined
    const unit = cfg?.unit?.trim()
    return { text: unit ? `${String(value)} ${unit}` : String(value) }
  }
  if (part.kind === 'scale') {
    return { text: `${String(value)} / 10` }
  }
  if (part.kind === 'timerange' && typeof value === 'object' && value !== null && 'start' in value) {
    const tr = value as TimeRangeValue
    return {
      text: `${formatTimeByPreference(tr.start, timeFormat)} - ${formatTimeByPreference(tr.end, timeFormat)}${
        tr.crossesMidnight ? ' (+1d)' : ''
      }`,
    }
  }
  if (part.kind === 'library' && Array.isArray(value)) {
    const names = value.map((id) => itemsById.get(String(id))?.name || String(id))
    return { text: names.join(', ') }
  }
  if (Array.isArray(value)) {
    const names = value.map((id) => itemsById.get(String(id))?.name || String(id))
    return { text: names.join(', ') }
  }
  const str = String(value)
  return { text: str, isLong: str.length > 72 || str.includes('\n') }
}

function formatMinuteOfDay(totalMinutes: number, timeFormat: '12h' | '24h'): string {
  const m = ((Math.round(totalMinutes) % 1440) + 1440) % 1440
  const hh = String(Math.floor(m / 60)).padStart(2, '0')
  const mm = String(m % 60).padStart(2, '0')
  return formatTimeByPreference(`${hh}:${mm}`, timeFormat)
}

/**
 * Pure builder producing chronological Reading View entries (with Day Line right after
 * highlights and QOTD at the end if answered) for HTML carousel & Daily Forms PDF exports.
 */
export function buildChapterDailyEntries(params: {
  chapter: Chapter
  days: Day[]
  answers: Answer[]
  sections: Section[]
  questions: Question[]
  parts: Part[]
  items: Item[]
  qotdEntries: QotdEntry[]
  customStickers?: StickerItem[]
  timeFormat: '12h' | '24h'
  dateFormat: DateFormatPreset
  dayBoundaryMinutes?: number
}): ChapterDailyEntry[] {
  const {
    chapter,
    days,
    answers,
    sections,
    questions,
    parts,
    items,
    qotdEntries,
    customStickers = [],
    timeFormat,
    dateFormat,
    dayBoundaryMinutes = 180,
  } = params

  const endDate = chapter.endDate || chapter.plannedEndDate
  const chapterDays = days
    .filter((d) => !d.deletedAt && d.date >= chapter.startDate && d.date <= endDate)
    .sort((a, b) => a.date.localeCompare(b.date))

  const itemMap = new Map(items.map((it) => [it.id, it]))
  const qotdByDate = new Map<string, QotdEntry>()
  for (const q of qotdEntries) {
    if (!q.deletedAt && q.answer && q.answer.trim()) {
      qotdByDate.set(q.date, q)
    }
  }

  const orderedSections = [...sections]
    .filter((s) => !s.deletedAt)
    .sort((a, b) => a.order - b.order)
  const questionById = new Map(questions.map((q) => [q.id, q]))
  const partsByQuestion = new Map<string, Part[]>()
  for (const p of parts) {
    if (p.deletedAt) continue
    const list = partsByQuestion.get(p.questionId) || []
    list.push(p)
    partsByQuestion.set(p.questionId, list)
  }
  for (const list of partsByQuestion.values()) {
    list.sort((a, b) => a.order - b.order)
  }

  const rootQuestionsBySection = new Map<string, Question[]>()
  const subQuestionsByParent = new Map<string, Question[]>()
  for (const q of questions) {
    if (q.deletedAt) continue
    if (q.parentId) {
      const subs = subQuestionsByParent.get(q.parentId) || []
      subs.push(q)
      subQuestionsByParent.set(q.parentId, subs)
    } else {
      const roots = rootQuestionsBySection.get(q.sectionId) || []
      roots.push(q)
      rootQuestionsBySection.set(q.sectionId, roots)
    }
  }
  for (const list of rootQuestionsBySection.values()) list.sort((a, b) => a.order - b.order)
  for (const list of subQuestionsByParent.values()) list.sort((a, b) => a.order - b.order)

  const answersByDate = new Map<string, Answer[]>()
  for (const a of answers) {
    if (a.deletedAt || !isAnswerPresent(a.value)) continue
    if (a.date < chapter.startDate || a.date > endDate) continue
    const list = answersByDate.get(a.date) || []
    list.push(a)
    answersByDate.set(a.date, list)
  }

  const allSessions = deriveSessions({
    answers: answers.filter(
      (a) => !a.deletedAt && a.date >= chapter.startDate && a.date <= endDate
    ),
    answerLinks: [],
    questions,
    parts,
    dayBoundaryMinutes,
  })
  const sessionsByDate = new Map<string, DailyEntryDayLineItem[]>()
  const partColorMap = buildTimeRangeColorMap(parts)
  for (const s of allSessions) {
    const colorIndex = partColorMap.get(s.partId) ?? 0
    const list = sessionsByDate.get(s.date) || []
    list.push({
      partId: s.partId,
      label: s.partLabel || s.questionLabel || 'Session',
      questionLabel: s.questionLabel || s.partLabel || 'Activity',
      colorIndex,
      startMinutes: s.startMinutes,
      endMinutes: s.endMinutes,
      rangeLabel: `${formatMinuteOfDay(s.startMinutes, timeFormat)} - ${formatMinuteOfDay(
        s.endMinutes,
        timeFormat
      )}`,
    })
    sessionsByDate.set(s.date, list)
  }

  return chapterDays.map((day) => {
    const dayAnswers = answersByDate.get(day.date) || []
    const answerByPartInstance = new Map<string, Answer>()
    const instancesByRootQ = new Map<string, Set<number>>()

    for (const ans of dayAnswers) {
      answerByPartInstance.set(`${ans.partId}::${ans.instance}`, ans)
      const q = questionById.get(ans.questionId)
      const rootId = q?.parentId || ans.questionId
      if (!instancesByRootQ.has(rootId)) instancesByRootQ.set(rootId, new Set())
      instancesByRootQ.get(rootId)!.add(ans.instance)
    }

    const builtSections: DailyEntrySection[] = []
    for (const sec of orderedSections) {
      const rootQs = rootQuestionsBySection.get(sec.id) || []
      const builtQuestions: DailyEntryQuestion[] = []

      for (const q of rootQs) {
        const instances = Array.from(instancesByRootQ.get(q.id) || []).sort((a, b) => a - b)
        if (instances.length === 0) continue

        const rootParts = partsByQuestion.get(q.id) || []
        const subQs = subQuestionsByParent.get(q.id) || []
        const builtSessions: DailyEntrySession[] = []

        for (const instance of instances) {
          const renderedParts: DailyEntryPart[] = []
          for (const p of rootParts) {
            const ans = answerByPartInstance.get(`${p.id}::${instance}`)
            if (!ans) continue
            const formatted = formatPartValueText(p, ans.value, itemMap, timeFormat)
            renderedParts.push({
              label: p.label,
              valueText: formatted.text,
              isLong: formatted.isLong,
            })
          }

          const renderedSubs: DailyEntrySubQuestion[] = []
          for (const sq of subQs) {
            const sqParts = partsByQuestion.get(sq.id) || []
            const subRenderedParts: DailyEntryPart[] = []
            for (const sp of sqParts) {
              const ans = answerByPartInstance.get(`${sp.id}::${instance}`)
              if (!ans) continue
              const formatted = formatPartValueText(sp, ans.value, itemMap, timeFormat)
              subRenderedParts.push({
                label: sp.label,
                valueText: formatted.text,
                isLong: formatted.isLong,
              })
            }
            if (subRenderedParts.length > 0) {
              renderedSubs.push({ prompt: sq.label, parts: subRenderedParts })
            }
          }

          if (renderedParts.length > 0 || renderedSubs.length > 0) {
            builtSessions.push({
              instance,
              parts: renderedParts,
              subQuestions: renderedSubs,
            })
          }
        }

        if (builtSessions.length > 0) {
          builtQuestions.push({ prompt: q.label, sessions: builtSessions })
        }
      }

      if (builtQuestions.length > 0) {
        builtSections.push({
          id: sec.id,
          name: sec.name,
          questions: builtQuestions,
        })
      }
    }

    const sticker = day.stickerId ? getStickerById(day.stickerId, customStickers) : undefined
    const ratingFace = day.dayRating ? RATING_FACE_STICKERS[day.dayRating - 1] : undefined
    const swatch = getColorSwatch(day.colorKey)
    const qotdEntry = qotdByDate.get(day.date)

    return {
      date: day.date,
      formattedDate: formatDateForUser(day.date, { preset: dateFormat }),
      title: day.title,
      highlights: day.highlights,
      dayRating: day.dayRating,
      ratingLabel: day.dayRating ? DAY_RATING_LABELS[day.dayRating] : undefined,
      ratingFaceUrl: ratingFace?.url,
      word: day.wordItemId ? itemMap.get(day.wordItemId)?.name : undefined,
      colorLabel: swatch?.label,
      colorHex: swatch?.hex,
      stickerName: sticker?.name,
      stickerUrl: sticker?.url,
      backfilled: day.backfilled,
      edited: Boolean(day.editedAt),
      dayLines: (sessionsByDate.get(day.date) || []).sort(
        (a, b) => a.startMinutes - b.startMinutes
      ),
      sections: builtSections,
      qotd: qotdEntry?.answer
        ? {
            promptText: qotdEntry.promptText,
            answer: qotdEntry.answer,
          }
        : undefined,
    }
  })
}

async function blobToDataUrl(blob: Blob): Promise<string> {
  if (typeof FileReader !== 'undefined') {
    return new Promise((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => resolve(String(reader.result || ''))
      reader.onerror = () => reject(reader.error)
      reader.readAsDataURL(blob)
    })
  }
  const buf = await blob.arrayBuffer()
  const bytes = new Uint8Array(buf)
  let binary = ''
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i])
  return `data:${blob.type || 'image/jpeg'};base64,${btoa(binary)}`
}

async function assetUrlToSvgText(url: string | undefined): Promise<string | undefined> {
  if (!url) return undefined
  if (url.startsWith('<svg')) return url
  if (url.startsWith('data:image/svg+xml')) {
    const idx = url.indexOf(',')
    if (idx >= 0) {
      const payload = url.slice(idx + 1)
      return url.includes(';base64,') ? atob(payload) : decodeURIComponent(payload)
    }
  }
  if (typeof fetch !== 'function') return undefined
  try {
    const res = await fetch(url)
    if (!res.ok) return undefined
    const text = await res.text()
    return text.includes('<svg') ? text : undefined
  } catch {
    return undefined
  }
}

async function assetUrlToDataUrl(url: string | undefined): Promise<string | undefined> {
  if (!url) return undefined
  if (url.startsWith('data:')) return url
  if (typeof fetch !== 'function') return url
  try {
    const res = await fetch(url)
    if (!res.ok) return url
    const blob = await res.blob()
    return await blobToDataUrl(blob)
  } catch {
    return url
  }
}

/**
 * Loads everything required to render or export a chapter's Storybook and Daily Forms:
 * supports schema-4 frozen chapters, open v3 chapters (live assembly), and schema-3 legacy books.
 */
export async function loadChapterExportPayload(
  chapterId: string,
  db: TrinqleDB = defaultDb
): Promise<ChapterExportPayload> {
  const chapterRepo = new ChapterRepository(db)
  const chapter = await chapterRepo.getChapterById(chapterId)
  if (!chapter) {
    throw new Error(`Chapter ${chapterId} not found`)
  }

  const [settings, frozenRaw, photos] = await Promise.all([
    loadAppSettings(db),
    db.chapterFrozen.get(chapterId),
    chapterRepo.getChapterPhotos(chapterId),
  ])

  const photoDataUrls: Record<string, string> = {}
  for (const ph of photos) {
    if (ph.deletedAt) continue
    try {
      photoDataUrls[ph.id] = await blobToDataUrl(ph.blob)
    } catch {
      // Ignore unreadable blob in test environment
    }
  }

  let assembled: AssembledBook
  let dailyEntries: ChapterDailyEntry[]
  let resolvedFrozen: V3ChapterFrozen | undefined = frozenRaw as V3ChapterFrozen | undefined
  const endDate = chapter.endDate || chapter.plannedEndDate

  if (isChapterFrozenV4(frozenRaw)) {
    for (const ref of frozenRaw.mediaRefs) {
      if (ref.dataUrl || ref.thumbDataUrl) {
        photoDataUrls[ref.id] = (ref.dataUrl || ref.thumbDataUrl)!
      }
    }
    assembled = assembleV4BookFromFrozen(frozenRaw, photos as V3ChapterPhoto[], {
      timeFormat: settings.timeFormat,
    })
    dailyEntries = buildV4DailyEntriesForPrint({
      frozen: frozenRaw,
      dateFormat: settings.dateFormat,
      timeFormat: settings.timeFormat,
    })
  } else if (frozenRaw) {
    const legacyFrozen = readChapterFrozen(frozenRaw)
    if (!legacyFrozen) {
      throw new Error('Unable to read frozen chapter snapshot')
    }
    assembled = assembleBookFromFrozen(legacyFrozen as never, photos as unknown as ChapterPhoto[])
    const snapEnd = (legacyFrozen as { formSnapshotEnd?: FormSnapshotData }).formSnapshotEnd
    const [legacyDays] = await Promise.all([
      db.days.filter((d) => !d.deletedAt && d.date >= chapter.startDate && d.date <= endDate).toArray(),
    ])
    dailyEntries = buildChapterDailyEntries({
      chapter: chapter as unknown as Chapter,
      days: legacyDays as unknown as Day[],
      answers: [],
      sections: snapEnd?.sections ?? [],
      questions: snapEnd?.questions ?? [],
      parts: snapEnd?.parts ?? [],
      items: [],
      qotdEntries: (legacyFrozen as { qotdEntries?: QotdEntry[] }).qotdEntries ?? [],
      timeFormat: settings.timeFormat,
      dateFormat: settings.dateFormat,
    })
  } else {
    const live = await assembleV4BookFromLive(chapterId, { db })
    for (const ref of live.frozenDraft.mediaRefs) {
      if (ref.dataUrl || ref.thumbDataUrl) {
        photoDataUrls[ref.id] = (ref.dataUrl || ref.thumbDataUrl)!
      }
    }
    assembled = live.assembled
    resolvedFrozen = live.frozenDraft as unknown as V3ChapterFrozen
    dailyEntries = buildV4DailyEntriesForPrint({
      frozen: live.frozenDraft,
      dateFormat: settings.dateFormat,
      timeFormat: settings.timeFormat,
    })
  }

  const assetUrlCache = new Map<string, Promise<string | undefined>>()
  const cachedAssetDataUrl = (url: string | undefined) => {
    if (!url) return Promise.resolve(undefined)
    let p = assetUrlCache.get(url)
    if (!p) {
      p = assetUrlToDataUrl(url)
      assetUrlCache.set(url, p)
    }
    return p
  }
  await Promise.all(
    dailyEntries.map(async (entry) => {
      const [stickerData, faceData] = await Promise.all([
        cachedAssetDataUrl(entry.stickerUrl),
        cachedAssetDataUrl(entry.ratingFaceUrl),
      ])
      if (stickerData) entry.stickerUrl = stickerData
      if (faceData) entry.ratingFaceUrl = faceData
    })
  )

  const charMeta = getCharacter(assembled.characterId)
  const [characterSvgText, characterSideSvgText] = await Promise.all([
    assetUrlToSvgText(charMeta.svg),
    charMeta.sideSvg && charMeta.sideSvg !== charMeta.svg
      ? assetUrlToSvgText(charMeta.sideSvg)
      : Promise.resolve(undefined),
  ])

  return {
    chapter: chapter as unknown as Chapter,
    frozen: resolvedFrozen as unknown as ChapterExportPayload['frozen'],
    photos: photos as unknown as ChapterExportPayload['photos'],
    assembled,
    photoDataUrls,
    characterSvgText,
    characterSideSvgText: characterSideSvgText || characterSvgText,
    dailyEntries,
  }
}

export type { ChapterFrozenV4, V3ChapterPhoto as ChapterPhoto }
