import type {
  Answer,
  AnswerValue,
  BookPick,
  Capture,
  Chapter,
  ChapterFrozenV4,
  ChapterPhoto,
  Day,
  DayRating,
  Entry,
  EntryLink,
  FactRow,
  FrozenV4ChartSnapshot,
  FrozenV4DayCard,
  FrozenV4DayLine,
  FrozenV4DayRecord,
  FrozenV4JarCount,
  FrozenV4MediaRef,
  FrozenV4StarredEntry,
  Insight,
  Item,
  Jar,
  Library,
  MediaAnswerValue,
  MediaRecord,
  Qubit,
  SavedChart,
  Span,
  TimeQubitConfig,
  Trinket,
  V4BookSectionKind,
} from '../data/types'
import { getTheme } from '../themes/registry'
import { getEntryDisplayLabel } from './inheritance'
import { buildDayHighlightSentence } from './highlights'
import { addDays, listDaysBetween } from './logicalDay'
import { calculateChapterDuration } from './chapters'
import { blobToBase64, getDefaultMediaFileAdapter, type MediaFileAdapter } from './media/mediaFileStore'
import { compressPhoto } from './photoCompression'

export const CURRENT_V4_FROZEN_SCHEMA_VERSION = 4 as const
export const CURRENT_V4_RENDERER_VERSION = 2

export const DEFAULT_V4_BOOK_SECTIONS: readonly V4BookSectionKind[] = [
  'cover',
  'overview',
  'moments',
  'days_highlights',
  'reading_view',
  'day_lines',
  'charts',
  'insights',
  'photos',
  'back_cover',
] as const

export function isChapterFrozenV4(value: unknown): value is ChapterFrozenV4 {
  return Boolean(
    value &&
      typeof value === 'object' &&
      (value as { schemaVersion?: unknown }).schemaVersion === 4
  )
}

function deepClone<T>(val: T): T {
  return JSON.parse(JSON.stringify(val)) as T
}

function isEffectiveDuringRange(
  rec: { validFrom: string; validTo?: string | null; deletedAt?: number },
  startDate: string,
  endDate: string
): boolean {
  if (rec.deletedAt) return false
  if (rec.validFrom > endDate) return false
  if (rec.validTo && rec.validTo <= startDate) return false
  return true
}

function extractMediaIds(val: AnswerValue | undefined): string[] {
  if (!val || typeof val !== 'object' || Array.isArray(val)) return []
  if ('mediaIds' in val && Array.isArray((val as MediaAnswerValue).mediaIds)) {
    return (val as MediaAnswerValue).mediaIds.filter(
      (id) => typeof id === 'string' && id.length > 0
    )
  }
  return []
}

async function encodeBlobAsDataUrl(blob: Blob, fallbackMime: string): Promise<string | undefined> {
  try {
    const base64 = await blobToBase64(blob)
    if (!base64) return undefined
    const mime = blob.type || fallbackMime || 'application/octet-stream'
    return `data:${mime};base64,${base64}`
  } catch {
    return undefined
  }
}

async function tryCompressPhotoToDataUrl(blob: Blob): Promise<string | undefined> {
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    (typeof navigator !== 'undefined' && /jsdom/i.test(navigator.userAgent))
  ) {
    return undefined
  }
  try {
    const compressed = await Promise.race([
      compressPhoto(blob, 1200, 0.82),
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 1500)),
    ])
    if (compressed && compressed.dataUrl && compressed.dataUrl !== 'data:image/jpeg;base64,mock') {
      return compressed.dataUrl
    }
  } catch {
    // Fall back to direct base64 encoding
  }
  return undefined
}

export async function collectChapterMediaRefsV4(params: {
  entries: Entry[]
  answers: Answer[]
  captures: Capture[]
  mediaRecords: MediaRecord[]
  chapterPhotos: ChapterPhoto[]
  mediaAdapter?: MediaFileAdapter
}): Promise<FrozenV4MediaRef[]> {
  const { entries, answers, captures, mediaRecords, chapterPhotos, mediaAdapter } = params
  const entryIds = new Set(entries.filter((e) => !e.deletedAt).map((e) => e.id))
  const referencedIds = new Set<string>()

  for (const a of answers) {
    if (a.deletedAt || !entryIds.has(a.entryId)) continue
    for (const mid of extractMediaIds(a.value)) {
      referencedIds.add(mid)
    }
  }
  for (const c of captures) {
    if (!c.deletedAt && c.mediaId) {
      referencedIds.add(c.mediaId)
    }
  }

  const adapter = mediaAdapter ?? getDefaultMediaFileAdapter()
  const out: FrozenV4MediaRef[] = []

  for (const photo of chapterPhotos) {
    if (photo.deletedAt) continue
    const dataUrl =
      (await tryCompressPhotoToDataUrl(photo.blob)) ??
      (await encodeBlobAsDataUrl(photo.blob, photo.blob.type || 'image/jpeg'))
    out.push({
      id: photo.id,
      kind: 'chapter_photo',
      mime: photo.blob.type || 'image/jpeg',
      caption: photo.caption,
      isCover: photo.isCover,
      order: photo.order,
      dataUrl,
      thumbDataUrl: dataUrl,
    })
  }

  for (const rec of mediaRecords) {
    if (rec.deletedAt || !referencedIds.has(rec.id)) continue
    let dataUrl: string | undefined
    let thumbDataUrl: string | undefined

    const mainBlob = await adapter.readFile(rec.path).catch(() => null)
    if (rec.thumbPath) {
      const thumbBlob = await adapter.readFile(rec.thumbPath).catch(() => null)
      if (thumbBlob) {
        thumbDataUrl = await encodeBlobAsDataUrl(thumbBlob, 'image/jpeg')
      }
    }

    if (mainBlob) {
      if (rec.kind === 'photo') {
        dataUrl =
          (await tryCompressPhotoToDataUrl(mainBlob)) ??
          (await encodeBlobAsDataUrl(mainBlob, rec.mime))
        if (!thumbDataUrl) thumbDataUrl = dataUrl
      } else {
        // Keep thumbnails for video stills cleanly; embed smaller audio/video up to 2MB
        if (mainBlob.size <= 2 * 1024 * 1024) {
          dataUrl = await encodeBlobAsDataUrl(mainBlob, rec.mime)
        }
      }
    }

    out.push({
      id: rec.id,
      kind: rec.kind,
      mime: rec.mime,
      width: rec.width,
      height: rec.height,
      durationSec: rec.durationSec,
      caption: rec.caption,
      dataUrl,
      thumbDataUrl,
    })
  }

  return out
}

export function listUnsavedChapterDates(params: {
  startDate: string
  endDate: string
  days: Day[]
  maxDate?: string
}): string[] {
  const { startDate, endDate, days, maxDate } = params
  const cap = maxDate && maxDate < endDate ? maxDate : endDate
  if (cap < startDate) return []
  const savedSet = new Set(
    days
      .filter((d) => !d.deletedAt && !d.practice && typeof d.savedAt === 'number' && d.savedAt > 0)
      .map((d) => d.date)
  )
  return listDaysBetween(startDate, cap).filter((d) => !savedSet.has(d))
}

function buildDayLinesFromFacts(params: {
  facts: FactRow[]
  trinketsById: Map<string, Trinket>
  qubitsById: Map<string, Qubit>
}): FrozenV4DayLine[] {
  const { facts, trinketsById, qubitsById } = params
  const timeQubits = Array.from(qubitsById.values())
    .filter((q) => !q.deletedAt && q.kind === 'time')
    .sort((a, b) => a.id.localeCompare(b.id))
  const colorIndexByQubit = new Map<string, number>()
  timeQubits.forEach((q, idx) => colorIndexByQubit.set(q.id, idx))

  const sortedFacts = [...facts]
    .filter((f) => !f.practice && !f.legacy)
    .sort((a, b) => a.date.localeCompare(b.date))

  const out: FrozenV4DayLine[] = []
  for (const fact of sortedFacts) {
    const sessions: FrozenV4DayLine['sessions'] = []
    if (fact.mergedTimeIntervals) {
      for (const [qubitId, intervals] of Object.entries(fact.mergedTimeIntervals)) {
        const q = qubitsById.get(qubitId)
        if (!q || !Array.isArray(intervals) || intervals.length === 0) continue
        const tr = trinketsById.get(q.trinketId)
        const cfg = q.config as Partial<TimeQubitConfig> | undefined
        const isPoint = Boolean(cfg?.anchor && intervals.every((iv) => iv.endOffsetMin === iv.startOffsetMin))
        for (const iv of intervals) {
          sessions.push({
            key: `qubit:${qubitId}`,
            label: q.title,
            trinketTitle: tr?.title || 'Moment',
            startOffsetMin: iv.startOffsetMin,
            endOffsetMin: iv.endOffsetMin,
            isPoint: isPoint || iv.endOffsetMin <= iv.startOffsetMin,
            colorIndex: colorIndexByQubit.get(qubitId) ?? 0,
          })
        }
      }
    }
    if (fact.timePoints) {
      for (const [qubitId, points] of Object.entries(fact.timePoints)) {
        const q = qubitsById.get(qubitId)
        if (!q || !Array.isArray(points) || points.length === 0) continue
        const tr = trinketsById.get(q.trinketId)
        for (const pt of points) {
          sessions.push({
            key: `point:${qubitId}`,
            label: q.title,
            trinketTitle: tr?.title || 'Moment',
            startOffsetMin: pt,
            endOffsetMin: pt,
            isPoint: true,
            colorIndex: colorIndexByQubit.get(qubitId) ?? 0,
          })
        }
      }
    }
    if (sessions.length > 0) {
      sessions.sort((a, b) => a.startOffsetMin - b.startOffsetMin)
      out.push({ date: fact.date, sessions })
    }
  }
  return out
}

export interface ChapterClosingSummaryV4 {
  chapterId: string
  startDate: string
  endDate: string
  totalDays: number
  savedDaysCount: number
  unsavedDaysCount: number
  unsavedDates: string[]
  entriesCount: number
  daysPerRating: Record<DayRating, number>
  avgDayRating?: number
  jarCounts: FrozenV4JarCount[]
  bestDays: FrozenV4DayCard[]
  toughDays: FrozenV4DayCard[]
  starredEntries: FrozenV4StarredEntry[]
  dayLines: FrozenV4DayLine[]
  resolvedDays: FrozenV4DayRecord[]
}

export function computeChapterClosingSummaryV4(params: {
  chapter: Chapter
  endDate?: string
  todayLogicalDate?: string
  days: Day[]
  entries: Entry[]
  answers: Answer[]
  captures: Capture[]
  facts: FactRow[]
  jars: Jar[]
  trinkets: Trinket[]
  qubits: Qubit[]
  items: Item[]
  dayStartsAt?: string
}): ChapterClosingSummaryV4 {
  const {
    chapter,
    endDate,
    todayLogicalDate,
    days,
    entries,
    answers,
    captures,
    facts,
    jars,
    trinkets,
    qubits,
    items,
    dayStartsAt = '03:00',
  } = params

  const resolvedEndDate = endDate || chapter.endDate || chapter.plannedEndDate
  const totalDays = calculateChapterDuration(chapter.startDate, resolvedEndDate)
  const chapterDates = listDaysBetween(chapter.startDate, resolvedEndDate)
  const chapterDateSet = new Set(chapterDates)

  const jarsById = new Map(jars.map((j) => [j.id, j]))
  const trinketsById = new Map(trinkets.map((t) => [t.id, t]))
  const qubitsById = new Map(qubits.map((q) => [q.id, q]))
  const itemsById = new Map(items.map((i) => [i.id, i]))

  const chEntries = entries.filter(
    (e) => !e.deletedAt && !e.practice && chapterDateSet.has(e.date)
  )
  const chAnswers = answers.filter(
    (a) => !a.deletedAt && !a.practice && chapterDateSet.has(a.date)
  )
  const chCaptures = captures.filter(
    (c) => !c.deletedAt && !c.practice && chapterDateSet.has(c.date)
  )

  const entriesByDate = new Map<string, Entry[]>()
  for (const e of chEntries) {
    entriesByDate.set(e.date, [...(entriesByDate.get(e.date) ?? []), e])
  }
  const answersByDate = new Map<string, Answer[]>()
  for (const a of chAnswers) {
    answersByDate.set(a.date, [...(answersByDate.get(a.date) ?? []), a])
  }
  const capturesByDate = new Map<string, Capture[]>()
  for (const c of chCaptures) {
    capturesByDate.set(c.date, [...(capturesByDate.get(c.date) ?? []), c])
  }

  const chDays = days
    .filter((d) => !d.deletedAt && !d.practice && chapterDateSet.has(d.date))
    .sort((a, b) => a.date.localeCompare(b.date))

  const unsavedDates = listUnsavedChapterDates({
    startDate: chapter.startDate,
    endDate: resolvedEndDate,
    days: chDays,
    maxDate: todayLogicalDate,
  })
  const savedDaysCount = chDays.filter(
    (d) => typeof d.savedAt === 'number' && d.savedAt > 0
  ).length

  const daysPerRating: Record<DayRating, number> = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 }
  let ratingSum = 0
  let ratingCount = 0
  for (const d of chDays) {
    if (d.dayRating && d.dayRating >= 1 && d.dayRating <= 5) {
      daysPerRating[d.dayRating] += 1
      ratingSum += d.dayRating
      ratingCount += 1
    }
  }

  const dayByDate = new Map(chDays.map((d) => [d.date, d]))
  const allDates = Array.from(
    new Set([
      ...chDays.map((d) => d.date),
      ...chEntries.map((e) => e.date),
      ...chCaptures.map((c) => c.date),
    ])
  ).sort()

  const resolvedDays: FrozenV4DayRecord[] = allDates.map((date) => {
    const existing = dayByDate.get(date)
    const d: Day = existing ?? {
      date,
      chapterId: chapter.id,
      tz: 'UTC',
      updatedAt: Date.now(),
    }
    const dayHighlight =
      d.highlight?.trim() ||
      buildDayHighlightSentence({
        date: d.date,
        entries: entriesByDate.get(d.date) ?? [],
        captures: capturesByDate.get(d.date) ?? [],
        trinketsById,
        itemsById,
        answers: answersByDate.get(d.date) ?? [],
        qubits,
        dayStartsAt,
      }) ||
      ''
    return {
      ...deepClone(d),
      highlightSentence: dayHighlight,
      wordText: d.wordItemId ? itemsById.get(d.wordItemId)?.name : undefined,
    }
  })

  const jarCountMap = new Map<string, number>()
  for (const e of chEntries) {
    const tr = trinketsById.get(e.trinketId)
    if (!tr) continue
    jarCountMap.set(tr.jarId, (jarCountMap.get(tr.jarId) ?? 0) + 1)
  }
  const jarCounts: FrozenV4JarCount[] = Array.from(jarCountMap.entries())
    .map(([jarId, count]) => {
      const jar = jarsById.get(jarId)
      return {
        jarId,
        title: jar?.title || 'Jar',
        color: jar?.color || 'rose',
        count,
      }
    })
    .sort((a, b) => b.count - a.count)

  const toDayCard = (d: FrozenV4DayRecord): FrozenV4DayCard => ({
    date: d.date,
    title: d.title,
    dayRating: d.dayRating,
    highlightSentence: d.highlightSentence || d.highlight || '',
    stickerId: d.stickerId,
    wordText: d.wordText,
    colorKey: d.colorKey,
  })

  const bestDays = resolvedDays
    .filter((d) => d.dayRating === 5 || d.dayRating === 4)
    .sort((a, b) => (b.dayRating ?? 0) - (a.dayRating ?? 0) || b.date.localeCompare(a.date))
    .slice(0, 6)
    .map(toDayCard)

  const toughDays = resolvedDays
    .filter((d) => d.dayRating === 1 || d.dayRating === 2)
    .sort((a, b) => (a.dayRating ?? 5) - (b.dayRating ?? 5) || b.date.localeCompare(a.date))
    .slice(0, 6)
    .map(toDayCard)

  const starredEntries: FrozenV4StarredEntry[] = chEntries
    .filter((e) => e.starred)
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)
    .map((e) => {
      const tr = trinketsById.get(e.trinketId)
      const jar = tr ? jarsById.get(tr.jarId) : undefined
      return {
        entryId: e.id,
        date: e.date,
        jarId: jar?.id || '',
        jarTitle: jar?.title || 'Jar',
        trinketId: e.trinketId,
        trinketTitle: tr?.title || 'Moment',
        labelText: getEntryDisplayLabel(e, tr, itemsById),
        rating: e.rating,
      }
    })

  const chFacts = facts.filter((f) => !f.practice && !f.legacy && chapterDateSet.has(f.date))
  const dayLines = buildDayLinesFromFacts({
    facts: chFacts,
    trinketsById,
    qubitsById,
  })

  return {
    chapterId: chapter.id,
    startDate: chapter.startDate,
    endDate: resolvedEndDate,
    totalDays,
    savedDaysCount,
    unsavedDaysCount: unsavedDates.length,
    unsavedDates,
    entriesCount: chEntries.length,
    daysPerRating,
    avgDayRating: ratingCount > 0 ? Math.round((ratingSum / ratingCount) * 100) / 100 : undefined,
    jarCounts,
    bestDays,
    toughDays,
    starredEntries,
    dayLines,
    resolvedDays,
  }
}

export function buildFrozenSnapshotV4(params: {
  chapter: Chapter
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
  days: Day[]
  entries: Entry[]
  answers: Answer[]
  entryLinks: EntryLink[]
  spans: Span[]
  captures: Capture[]
  facts: FactRow[]
  insights: Insight[]
  picks: BookPick[]
  savedCharts: SavedChart[]
  jars: Jar[]
  trinkets: Trinket[]
  qubits: Qubit[]
  libraries: Library[]
  items: Item[]
  mediaRefs: FrozenV4MediaRef[]
  dayStartsAt?: string
  frozenAt?: number
}): ChapterFrozenV4 {
  const {
    chapter,
    endDate,
    todayLogicalDate,
    title,
    summary,
    backCoverText,
    bookThemeId,
    characterId,
    openingQuote,
    closingQuote,
    pageList,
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
    dayStartsAt = '03:00',
    frozenAt = Date.now(),
  } = params

  const resolvedEndDate = endDate || chapter.endDate || chapter.plannedEndDate
  const chapterDates = new Set(listDaysBetween(chapter.startDate, resolvedEndDate))

  const chEntries = entries.filter((e) => !e.deletedAt && !e.practice && chapterDates.has(e.date))
  const chEntryIds = new Set(chEntries.map((e) => e.id))
  const chAnswers = answers.filter((a) => !a.deletedAt && !a.practice && chapterDates.has(a.date))
  const chEntryLinks = entryLinks.filter(
    (l) => !l.deletedAt && !l.practice && (chEntryIds.has(l.fromEntryId) || chapterDates.has(l.fromDate))
  )
  const chSpans = spans.filter((s) => !s.deletedAt && !s.practice && chapterDates.has(s.date))
  const chCaptures = captures.filter((c) => !c.deletedAt && !c.practice && chapterDates.has(c.date))
  const chFacts = facts.filter((f) => !f.practice && !f.legacy && chapterDates.has(f.date))

  const usedTrinketIds = new Set(chEntries.map((e) => e.trinketId))
  const usedQubitIds = new Set(chAnswers.map((a) => a.qubitId))

  const snapTrinkets = trinkets.filter(
    (t) => usedTrinketIds.has(t.id) || isEffectiveDuringRange(t, chapter.startDate, resolvedEndDate)
  )
  const usedJarIds = new Set(snapTrinkets.map((t) => t.jarId))
  const snapJars = jars.filter(
    (j) => usedJarIds.has(j.id) || isEffectiveDuringRange(j, chapter.startDate, resolvedEndDate)
  )
  const snapQubits = qubits.filter(
    (q) => usedQubitIds.has(q.id) || isEffectiveDuringRange(q, chapter.startDate, resolvedEndDate)
  )

  const summaryData = computeChapterClosingSummaryV4({
    chapter,
    endDate: resolvedEndDate,
    todayLogicalDate: todayLogicalDate ?? resolvedEndDate,
    days,
    entries: chEntries,
    answers: chAnswers,
    captures: chCaptures,
    facts: chFacts,
    jars: snapJars,
    trinkets: snapTrinkets,
    qubits: snapQubits,
    items,
    dayStartsAt,
  })

  const activePicks = picks.filter((p) => !p.deletedAt && p.chapterId === chapter.id)
  const pickedChartSpecs = activePicks
    .filter((p) => p.type === 'chart' && p.ref && typeof p.ref === 'object')
    .map((p, idx) => {
      const refObj = p.ref as Record<string, unknown>
      return {
        id: typeof refObj.id === 'string' ? refObj.id : p.id || `chart-${idx}`,
        title: typeof refObj.title === 'string' ? refObj.title : `Chart ${idx + 1}`,
        cardType: typeof refObj.cardType === 'string' ? refObj.cardType : 'metric',
        spec: refObj,
      } satisfies FrozenV4ChartSnapshot
    })

  const fallbackSavedCharts: FrozenV4ChartSnapshot[] =
    pickedChartSpecs.length > 0
      ? pickedChartSpecs
      : savedCharts
          .filter((c) => !c.deletedAt && (c.starred || c.onHome))
          .slice(0, 6)
          .map((c) => ({
            id: c.id,
            title: c.title || 'Chart',
            cardType: String((c.spec as { cardType?: unknown }).cardType ?? 'metric'),
            spec: deepClone(c.spec),
          }))

  const pickedInsightIds = new Set(
    activePicks.filter((p) => p.type === 'insight').map((p) => String(p.ref))
  )
  const usableInsights = insights
    .filter((i) => !i.deletedAt && i.status !== 'discarded')
    .sort((a, b) => b.score - a.score)
  const snapInsights =
    pickedInsightIds.size > 0
      ? usableInsights.filter((i) => pickedInsightIds.has(i.id))
      : usableInsights.slice(0, 12)

  const resolvedThemeId = bookThemeId || chapter.bookThemeId || chapter.themeId
  const theme = getTheme(resolvedThemeId)

  const daysFilled = summaryData.resolvedDays.length
  const totalDays = Math.max(1, summaryData.totalDays)

  return {
    chapterId: chapter.id,
    schemaVersion: CURRENT_V4_FROZEN_SCHEMA_VERSION,
    rendererVersion: CURRENT_V4_RENDERER_VERSION,
    frozenAt,
    title: title ?? chapter.title,
    summary: summary ?? chapter.summary,
    startDate: chapter.startDate,
    endDate: resolvedEndDate,
    themeId: chapter.themeId,
    characterId: characterId ?? chapter.characterId,
    bookThemeId: bookThemeId ?? chapter.bookThemeId,
    backCoverText: backCoverText ?? chapter.backCoverText,
    pageList: pageList ?? (chapter.bookPageList as V4BookSectionKind[] | undefined) ?? [...DEFAULT_V4_BOOK_SECTIONS],
    openingQuote: openingQuote ?? chapter.openingQuote,
    closingQuote: closingQuote ?? chapter.closingQuote,
    studioSnapshot: {
      jars: deepClone(snapJars),
      trinkets: deepClone(snapTrinkets),
      qubits: deepClone(snapQubits),
      libraries: deepClone(libraries.filter((l) => !l.deletedAt)),
      items: deepClone(items.filter((i) => !i.deletedAt)),
    },
    days: summaryData.resolvedDays,
    entries: deepClone(chEntries),
    answers: deepClone(chAnswers),
    entryLinks: deepClone(chEntryLinks),
    spans: deepClone(chSpans),
    captures: deepClone(chCaptures),
    facts: deepClone(chFacts),
    insights: deepClone(snapInsights),
    picks: deepClone(activePicks),
    mediaRefs: deepClone(mediaRefs),
    overviewStats: {
      daysFilled,
      savedDaysCount: summaryData.savedDaysCount,
      unsavedDaysCount: summaryData.unsavedDaysCount,
      unsavedDates: summaryData.unsavedDates,
      totalDays,
      completionRate: Math.round((daysFilled / totalDays) * 100),
      avgDayRating: summaryData.avgDayRating,
      entriesCount: summaryData.entriesCount,
      daysPerRating: summaryData.daysPerRating,
      jarCounts: summaryData.jarCounts,
    },
    bestDays: summaryData.bestDays,
    toughDays: summaryData.toughDays,
    starredEntries: summaryData.starredEntries,
    dayLines: summaryData.dayLines,
    charts: fallbackSavedCharts,
    themeTokens: deepClone(theme.tokens as unknown as Record<string, unknown>),
  }
}

export function normalizeChapterEndDate(
  startDate: string,
  endDate: string
): string {
  return endDate < startDate ? addDays(startDate, 0) : endDate
}
