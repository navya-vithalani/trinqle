import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import {
  AnswerRepository,
  CaptureRepository,
  ChapterRepository,
  CycleRepository,
  DayRepository,
  EntryRepository,
  LibraryRepository,
  MediaRepository,
  SpanRepository,
  StudioRepository,
} from '../data/repositories'
import type {
  Answer,
  Capture,
  Chapter,
  Day,
  Entry,
  Item,
  Jar,
  Library,
  MediaRecord,
  Qubit,
  Span,
  Trinket,
} from '../data/types'
import { getDefaultMediaFileAdapter } from './media'
import { addDays, parseDate } from './logicalDay'
import { buildDayHighlightSentence } from './highlights'
import { loadAppSettings } from './settings'

export interface DayPageMediaAsset {
  mediaId: string
  kind: MediaRecord['kind']
  url: string
  thumbUrl?: string
  fullUrl?: string
  caption?: string
}

export interface DayPageFilterOptions {
  jars: Jar[]
  trinkets: Trinket[]
  tags: Array<{ id: string; name: string }>
}

export interface DayPageBundle {
  date: string
  day: Day | null
  chapter: Chapter | null
  readOnly: boolean
  highlightSentence: string
  entries: Entry[]
  answers: Answer[]
  answersByEntryId: Map<string, Answer[]>
  captures: Capture[]
  spansBySourceKey: Map<string, Span[]>
  jars: Jar[]
  jarsById: Map<string, Jar>
  trinketsById: Map<string, Trinket>
  qubitsById: Map<string, Qubit>
  qubitsByTrinketId: Map<string, Qubit[]>
  librariesById: Map<string, Library>
  itemsById: Map<string, Item>
  mediaAssetsById: Map<string, DayPageMediaAsset>
  dayStartsAt: string
  cycleActive: boolean
}

export function getWeekStripDates(
  anchorDate: string,
  weekStart: 'Monday' | 'Sunday'
): string[] {
  const dt = parseDate(anchorDate)
  const dow = dt.getDay() // 0=Sun..6=Sat
  const offset = weekStart === 'Sunday' ? dow : (dow + 6) % 7
  const start = addDays(anchorDate, -offset)
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export async function loadArchiveSearchFilterOptions(
  db: TrinqleDB = defaultDb
): Promise<DayPageFilterOptions> {
  const [jars, trinkets, items] = await Promise.all([
    new StudioRepository(db).getJars({ includeRetired: true }),
    new StudioRepository(db).getTrinkets(undefined, { includeRetired: true }),
    new LibraryRepository(db).getAllItems(),
  ])
  const tags = items
    .filter((i) => !i.deletedAt && !i.mergedInto)
    .map((i) => ({ id: i.id, name: i.name }))
    .sort((a, b) => a.name.localeCompare(b.name))
  return { jars, trinkets, tags }
}

export async function loadDayPageBundle(
  date: string,
  db: TrinqleDB = defaultDb
): Promise<DayPageBundle> {
  const [
    day,
    chapter,
    entries,
    answers,
    captures,
    spans,
    jars,
    trinkets,
    qubits,
    libraries,
    items,
    mediaRecords,
    cycles,
    settings,
  ] = await Promise.all([
    new DayRepository(db).getDay(date),
    new ChapterRepository(db).getChapterForDate(date),
    new EntryRepository(db).getEntriesForDate(date),
    new AnswerRepository(db).getAnswersForDate(date),
    new CaptureRepository(db).listCaptures({ status: 'all', date }),
    new SpanRepository(db).getSpansForDate(date),
    new StudioRepository(db).getJars({ includeRetired: true }),
    new StudioRepository(db).getTrinkets(undefined, { includeRetired: true }),
    new StudioRepository(db).getQubits(undefined, { includeRetired: true }),
    new LibraryRepository(db).getAllLibraries(),
    new LibraryRepository(db).getAllItems(),
    new MediaRepository(db).listAll(),
    new CycleRepository(db).getAllCycles(),
    loadAppSettings(db),
  ])
  const cycleActive = cycles.some(
    (c) => !c.deletedAt && c.startDate <= date && (!c.endDate || c.endDate >= date)
  )

  const liveEntries = entries.filter((e) => !e.deletedAt)
  const liveAnswers = answers.filter((a) => !a.deletedAt)
  const liveCaptures = captures.filter((c) => !c.deletedAt)
  const readOnly = chapter?.status === 'closed'

  const answersByEntryId = new Map<string, Answer[]>()
  for (const a of liveAnswers) {
    const list = answersByEntryId.get(a.entryId) ?? []
    list.push(a)
    answersByEntryId.set(a.entryId, list)
  }

  const spansBySourceKey = new Map<string, Span[]>()
  for (const sp of spans) {
    if (sp.deletedAt || sp.rejected) continue
    const k = `${sp.sourceType}:${sp.sourceId}`
    const list = spansBySourceKey.get(k) ?? []
    list.push(sp)
    spansBySourceKey.set(k, list)
  }

  const jarsById = new Map(jars.map((j) => [j.id, j]))
  const trinketsById = new Map(trinkets.map((t) => [t.id, t]))
  const qubitsById = new Map(qubits.map((q) => [q.id, q]))
  const qubitsByTrinketId = new Map<string, Qubit[]>()
  for (const q of qubits) {
    const list = qubitsByTrinketId.get(q.trinketId) ?? []
    list.push(q)
    qubitsByTrinketId.set(q.trinketId, list)
  }
  for (const list of qubitsByTrinketId.values()) list.sort((a, b) => a.order - b.order)

  const librariesById = new Map(libraries.map((l) => [l.id, l]))
  const itemsById = new Map(items.map((i) => [i.id, i]))

  // Hydrate referenced media blobs lazily for this day
  const neededMediaIds = new Set<string>()
  for (const c of liveCaptures) {
    if (c.mediaId) neededMediaIds.add(c.mediaId)
  }
  for (const a of liveAnswers) {
    if (a.value && typeof a.value === 'object' && 'mediaIds' in a.value) {
      for (const id of (a.value as { mediaIds: string[] }).mediaIds) {
        neededMediaIds.add(id)
      }
    }
  }

  const mediaAssetsById = new Map<string, DayPageMediaAsset>()
  if (neededMediaIds.size > 0 && typeof URL !== 'undefined') {
    const adapter = getDefaultMediaFileAdapter()
    const mediaById = new Map(mediaRecords.map((m) => [m.id, m]))
    for (const id of neededMediaIds) {
      const rec = mediaById.get(id)
      if (!rec) continue
      const fullBlob = rec.path ? await adapter.readFile(rec.path).catch(() => null) : null
      const thumbBlob =
        rec.thumbPath && rec.thumbPath !== rec.path
          ? await adapter.readFile(rec.thumbPath).catch(() => null)
          : null
      const fullUrl = fullBlob ? URL.createObjectURL(fullBlob) : undefined
      const thumbUrl = thumbBlob ? URL.createObjectURL(thumbBlob) : fullUrl
      const primaryUrl = thumbUrl || fullUrl
      if (primaryUrl) {
        mediaAssetsById.set(id, {
          mediaId: id,
          kind: rec.kind,
          url: primaryUrl,
          thumbUrl,
          fullUrl: fullUrl || primaryUrl,
          caption: rec.caption,
        })
      }
    }
  }

  const highlightSentence = buildDayHighlightSentence({
    date,
    entries: liveEntries,
    captures: liveCaptures,
    trinketsById,
    itemsById,
    answers: liveAnswers,
    qubits,
    dayStartsAt: settings.dayStartsAt,
  })

  return {
    date,
    day: day ?? null,
    chapter: chapter ?? null,
    readOnly,
    highlightSentence: highlightSentence ?? '',
    entries: liveEntries,
    answers: liveAnswers,
    answersByEntryId,
    captures: liveCaptures,
    spansBySourceKey,
    jars,
    jarsById,
    trinketsById,
    qubitsById,
    qubitsByTrinketId,
    librariesById,
    itemsById,
    mediaAssetsById,
    dayStartsAt: settings.dayStartsAt,
    cycleActive,
  }
}
