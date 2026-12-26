import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import type {
  Answer,
  Chapter,
  ChapterFrozenV4,
  ChapterPhoto,
  ChoiceGroupMeta,
  Day,
  DayRating,
  Entry,
  FrozenV4DayCard,
  FrozenV4DayLine,
  Insight,
  Item,
  Jar,
  Library,
  Qubit,
  Span,
  Trinket,
  UnderlineStyle,
  V4BookSectionKind,
  YesNoQubitConfig,
} from '../data/types'
import { FactsRepository } from '../data/repositories/FactsRepository'
import { ChapterRepository } from '../data/repositories/ChapterRepository'
import { BookPickRepository } from '../data/repositories/V2Repositories'
import { getTheme } from '../themes/registry'
import { DAY_RATING_LABELS, getColorSwatch, type ColorKey } from './colors'
import { buildDayHighlightSentence } from './highlights'
import { getEntryDisplayLabel } from './inheritance'
import { listDaysBetween, logicalDateFromBoundary } from './logicalDay'
import { getStickerById, RATING_FACE_STICKERS } from './stickers'
import { formatDateForUser, formatTimeByPreference, loadAppSettings, type DateFormatPreset } from './settings'
import { formatTimeValueDisplay, normalizeDayClockSegments, type TimeValue } from './timeValue'
import { buildFrozenSnapshotV4, collectChapterMediaRefsV4, DEFAULT_V4_BOOK_SECTIONS } from './freezeV4'
import type { AssembledBook, BookRenderedPage, BookTocEntry } from './bookPagination'
import type { ChapterDailyEntry } from './bookChapterData'

export interface V4TaggedSpanView {
  start: number
  end: number
  quote: string
  tagName: string
  color: ColorKey
  underline: UnderlineStyle
}

export interface V4MomentItem {
  id: string
  date: string
  jarId: string
  jarTitle: string
  jarColor: ColorKey
  trinketTitle: string
  labelText: string
  rating?: number
  starred?: boolean
  answerSummaries: Array<{
    label: string
    valueText: string
    spans: V4TaggedSpanView[]
  }>
  taggedPassages: Array<{
    quote: string
    tagName: string
    color: ColorKey
    underline: UnderlineStyle
  }>
}

export interface V4ReadingEntryNode {
  entryId: string
  depth: number
  trinketTitle: string
  labelText: string
  rating?: number
  starred?: boolean
  answers: Array<{
    label: string
    valueText: string
    spans: V4TaggedSpanView[]
  }>
}

export interface V4ReadingJarGroup {
  jarId: string
  jarTitle: string
  jarColor: ColorKey
  entries: V4ReadingEntryNode[]
}

export interface V4ReadingDayGroup {
  date: string
  title?: string
  dayRating?: DayRating
  highlightSentence?: string
  wordText?: string
  colorKey?: ColorKey
  stickerId?: string
  jarGroups: V4ReadingJarGroup[]
}

export interface CompiledV4BookChart {
  id: string
  title: string
  kind: 'line' | 'bar'
  points: Array<{ date: string; value: number | null }>
  summary: {
    count: number
    mean?: number
    min?: number
    max?: number
  }
}

export const V4_BOOK_SECTION_LABELS: Record<V4BookSectionKind, string> = {
  cover: 'Book Cover',
  overview: 'Chapter Overview',
  moments: 'Moments',
  days_highlights: 'Great & Tough Days',
  reading_view: 'Reading View',
  day_lines: 'Day Lines',
  charts: 'Charts',
  insights: 'Insights',
  photos: 'Photos & Media',
  back_cover: 'Back Cover',
}

function formatAnswerValueForV4Book(
  qubit: Qubit | undefined,
  rawVal: Answer['value'],
  itemsById: Map<string, Item>,
  timeFormat: '12h' | '24h'
): string {
  if (rawVal === null || rawVal === undefined) return ''
  if (!qubit) return String(rawVal)
  if (qubit.kind === 'yesno') {
    const choice = (qubit.config as Partial<YesNoQubitConfig>)?.choice as ChoiceGroupMeta | undefined
    if (choice) {
      return rawVal === true ? `${choice.groupTitle}: ${qubit.title}` : ''
    }
    return rawVal === true ? 'Yes' : 'No'
  }
  if (qubit.kind === 'scale') {
    return typeof rawVal === 'number' ? `${rawVal} / 10` : ''
  }
  if (qubit.kind === 'number') {
    const unit = (qubit.config as { unit?: string })?.unit?.trim()
    return unit ? `${String(rawVal)} ${unit}` : String(rawVal)
  }
  if (qubit.kind === 'time' && typeof rawVal === 'object' && !Array.isArray(rawVal)) {
    const formatted = formatTimeValueDisplay(rawVal as TimeValue, timeFormat)
    return formatted || ''
  }
  if (qubit.kind === 'library') {
    const ids = Array.isArray(rawVal) ? rawVal : [String(rawVal)]
    return ids
      .map((id) => itemsById.get(String(id))?.name || String(id))
      .filter(Boolean)
      .join(', ')
  }
  if (qubit.kind === 'media' && typeof rawVal === 'object' && !Array.isArray(rawVal) && 'mediaIds' in rawVal) {
    const count = rawVal.mediaIds?.length ?? 0
    return count > 0 ? `${count} media item${count === 1 ? '' : 's'}` : ''
  }
  if (qubit.kind === 'link' && typeof rawVal === 'object' && !Array.isArray(rawVal) && 'url' in rawVal) {
    return rawVal.title?.trim() || rawVal.url
  }
  if (qubit.kind === 'voice') return 'Voice note'
  return typeof rawVal === 'string' ? rawVal : String(rawVal)
}

function buildSpansForSource(
  sourceType: Span['sourceType'],
  sourceId: string,
  spans: Span[],
  itemsById: Map<string, Item>,
  librariesById: Map<string, Library>
): V4TaggedSpanView[] {
  return spans
    .filter((s) => !s.deletedAt && !s.rejected && s.sourceType === sourceType && s.sourceId === sourceId)
    .sort((a, b) => a.start - b.start)
    .map((s) => {
      const item = itemsById.get(s.itemId)
      const lib = item ? librariesById.get(item.libraryId) : undefined
      return {
        start: s.start,
        end: s.end,
        quote: s.quote,
        tagName: item?.name || 'Tag',
        color: lib?.color || 'teal',
        underline: lib?.underline || 'solid',
      }
    })
}

function compileChartsFromFrozenFacts(frozen: ChapterFrozenV4): CompiledV4BookChart[] {
  const sortedFacts = [...frozen.facts]
    .filter((f) => !f.practice && !f.legacy)
    .sort((a, b) => a.date.localeCompare(b.date))
  const qubitsById = new Map(frozen.studioSnapshot.qubits.map((q) => [q.id, q]))
  const out: CompiledV4BookChart[] = []

  const chartSpecs =
    frozen.charts.length > 0
      ? frozen.charts
      : frozen.studioSnapshot.qubits
          .filter((q) => !q.deletedAt && (q.kind === 'scale' || q.kind === 'number' || q.kind === 'time'))
          .slice(0, 4)
          .map((q) => ({
            id: `auto-${q.id}`,
            title: q.title,
            cardType: q.kind,
            spec: { metricKey: `qubit:${q.id}` },
          }))

  const normalizeDashboardChartMetricKey = (rawKey: string): string => {
    if (rawKey === 'v3:day_rating') return 'dayRating'
    if (rawKey.startsWith('v3:trinket:') && rawKey.endsWith(':rating')) {
      return rawKey.slice(3)
    }
    if (rawKey.startsWith('v3:qubit:')) {
      const rest = rawKey.slice('v3:qubit:'.length)
      if (rest.endsWith(':start')) return `qubit:${rest.slice(0, -':start'.length)}:startOffsetMin`
      if (rest.endsWith(':duration')) return `qubit:${rest.slice(0, -':duration'.length)}`
      return `qubit:${rest}`
    }
    return rawKey
  }

  for (const ch of chartSpecs) {
    const spec = ch.spec as {
      metricKey?: unknown
      chartKey?: unknown
      mode?: unknown
      chartMode?: unknown
      displayMode?: unknown
    }
    const rawSpecKey =
      typeof spec.metricKey === 'string'
        ? spec.metricKey
        : typeof spec.chartKey === 'string'
          ? spec.chartKey
          : undefined
    const metricKey = rawSpecKey ? normalizeDashboardChartMetricKey(rawSpecKey) : undefined
    const qId = metricKey?.startsWith('qubit:') ? metricKey.slice(6).split(':')[0] : undefined
    const q = qId ? qubitsById.get(qId) : undefined

    const resolvedKey = metricKey || (ch.id.startsWith('qubit:') ? ch.id : 'dayRating')
    const points = sortedFacts.map((f) => {
      const raw =
        resolvedKey === 'dayRating'
          ? f.dayRatingScore ?? f.metrics.dayRating
          : f.metrics[resolvedKey]
      const val =
        typeof raw === 'number' && Number.isFinite(raw)
          ? raw
          : typeof raw === 'boolean'
            ? raw
              ? 1
              : 0
            : null
      return { date: f.date, value: val }
    })

    const finite = points
      .map((p) => p.value)
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))

    if (finite.length === 0 && ch.spec && !metricKey) {
      continue
    }

    const modeHint = spec.chartMode ?? spec.mode ?? spec.displayMode
    const kind: 'line' | 'bar' =
      modeHint === 'line'
        ? 'line'
        : modeHint === 'bar' || q?.kind === 'number' || q?.kind === 'yesno'
          ? 'bar'
          : 'line'

    const mean =
      finite.length > 0
        ? Math.round((finite.reduce((a, b) => a + b, 0) / finite.length) * 100) / 100
        : undefined
    out.push({
      id: ch.id,
      title: ch.title || q?.title || 'Metric Trend',
      kind,
      points,
      summary: {
        count: finite.length,
        mean,
        min: finite.length > 0 ? Math.min(...finite) : undefined,
        max: finite.length > 0 ? Math.max(...finite) : undefined,
      },
    })
  }
  return out
}

export function assembleV4BookFromFrozen(
  frozen: ChapterFrozenV4,
  photos: ChapterPhoto[] = [],
  options: {
    overrideThemeId?: string
    timeFormat?: '12h' | '24h'
  } = {}
): AssembledBook {
  const { overrideThemeId, timeFormat = '12h' } = options
  const theme = getTheme(overrideThemeId || frozen.bookThemeId || frozen.themeId)
  const title = frozen.title || 'New Chapter'

  const jarsById = new Map<string, Jar>(frozen.studioSnapshot.jars.map((j) => [j.id, j]))
  const trinketsById = new Map<string, Trinket>(frozen.studioSnapshot.trinkets.map((t) => [t.id, t]))
  const qubitsById = new Map<string, Qubit>(frozen.studioSnapshot.qubits.map((q) => [q.id, q]))
  const librariesById = new Map<string, Library>(
    frozen.studioSnapshot.libraries.map((l) => [l.id, l])
  )
  const itemsById = new Map<string, Item>(frozen.studioSnapshot.items.map((i) => [i.id, i]))

  const answersByEntry = new Map<string, Answer[]>()
  for (const a of frozen.answers) {
    if (a.deletedAt) continue
    answersByEntry.set(a.entryId, [...(answersByEntry.get(a.entryId) ?? []), a])
  }

  const pickedMomentIds = new Set(
    frozen.picks.filter((p) => !p.deletedAt && p.type === 'moment').map((p) => String(p.ref))
  )
  const pickedSpanIds = new Set(
    frozen.picks
      .filter((p) => !p.deletedAt && p.type === 'tagged_passage')
      .map((p) => String(p.ref))
  )
  const pickedDayDates = new Set(
    frozen.picks
      .filter((p) => !p.deletedAt && (p.type === 'day' || p.type === 'highlight'))
      .map((p) => String(p.ref))
  )
  const pickedPhotoIds = new Set(
    frozen.picks.filter((p) => !p.deletedAt && p.type === 'photo').map((p) => String(p.ref))
  )

  // Build cover photo data URL or blob
  const coverMediaRef =
    frozen.mediaRefs.find((m) => m.isCover && (m.dataUrl || m.thumbDataUrl)) ||
    frozen.mediaRefs.find((m) => m.kind === 'chapter_photo' && (m.dataUrl || m.thumbDataUrl))
  const coverPhotoBlob = (photos.find((p) => p.isCover) || photos[0])?.blob

  // 1. Build Moments (picked moments OR starred entries, enriched with tagged spans)
  const candidateMomentEntries = frozen.entries
    .filter((e) => !e.deletedAt && (pickedMomentIds.size > 0 ? pickedMomentIds.has(e.id) : Boolean(e.starred)))
    .sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt)

  const momentsList: V4MomentItem[] = candidateMomentEntries.map((entry) => {
    const tr = trinketsById.get(entry.trinketId)
    const jar = tr ? jarsById.get(tr.jarId) : undefined
    const entAns = answersByEntry.get(entry.id) ?? []
    const answerSummaries = entAns
      .map((a) => {
        const q = qubitsById.get(a.qubitId)
        const valueText = formatAnswerValueForV4Book(q, a.value, itemsById, timeFormat)
        const ansSpans = buildSpansForSource('answer', a.id, frozen.spans, itemsById, librariesById)
        return {
          label: q?.title || 'Answer',
          valueText,
          spans: ansSpans,
        }
      })
      .filter((x) => x.valueText.length > 0)

    const entryLabelSpans = buildSpansForSource(
      'entryLabel',
      entry.id,
      frozen.spans,
      itemsById,
      librariesById
    )
    const taggedPassages = [
      ...entryLabelSpans,
      ...answerSummaries.flatMap((s) => s.spans),
    ].map((sp) => ({
      quote: sp.quote,
      tagName: sp.tagName,
      color: sp.color,
      underline: sp.underline,
    }))

    return {
      id: entry.id,
      date: entry.date,
      jarId: jar?.id || '',
      jarTitle: jar?.title || 'Journal',
      jarColor: jar?.color || 'rose',
      trinketTitle: tr?.title || 'Moment',
      labelText: getEntryDisplayLabel(entry, tr, itemsById),
      rating: entry.rating,
      starred: entry.starred,
      answerSummaries,
      taggedPassages,
    }
  })

  // Also allow standalone picked tagged passages not already in candidateMomentEntries
  const extraTaggedSpans = frozen.spans.filter(
    (s) =>
      !s.deletedAt &&
      !s.rejected &&
      pickedSpanIds.has(s.id)
  )
  for (const sp of extraTaggedSpans) {
    const item = itemsById.get(sp.itemId)
    const lib = item ? librariesById.get(item.libraryId) : undefined
    const alreadyShown = momentsList.some((m) =>
      m.taggedPassages.some((tp) => tp.quote === sp.quote) && m.date === sp.date
    )
    if (!alreadyShown) {
      momentsList.push({
        id: `span-${sp.id}`,
        date: sp.date,
        jarId: '',
        jarTitle: 'Tagged Passage',
        jarColor: lib?.color || 'teal',
        trinketTitle: item?.name || 'Tag',
        labelText: sp.quote,
        answerSummaries: [],
        taggedPassages: [
          {
            quote: sp.quote,
            tagName: item?.name || 'Tag',
            color: lib?.color || 'teal',
            underline: lib?.underline || 'solid',
          },
        ],
      })
    }
  }

  // 2. Great & Tough Days (picked or auto bestDays + toughDays)
  const dayCards: Array<FrozenV4DayCard & { bucket: 'great' | 'tough' | 'picked' }> = []
  if (pickedDayDates.size > 0) {
    for (const d of frozen.days) {
      if (!pickedDayDates.has(d.date)) continue
      dayCards.push({
        date: d.date,
        title: d.title,
        dayRating: d.dayRating,
        highlightSentence: d.highlightSentence || d.highlight || '',
        stickerId: d.stickerId,
        wordText: d.wordText,
        colorKey: d.colorKey,
        bucket:
          d.dayRating && d.dayRating >= 4
            ? 'great'
            : d.dayRating && d.dayRating <= 2
              ? 'tough'
              : 'picked',
      })
    }
  } else {
    for (const b of frozen.bestDays) dayCards.push({ ...b, bucket: 'great' })
    for (const t of frozen.toughDays) dayCards.push({ ...t, bucket: 'tough' })
  }

  // 3. Reading View (chronological days grouped by Jar, with nested entries indented)
  const entriesByDate = new Map<string, Entry[]>()
  for (const e of frozen.entries) {
    if (e.deletedAt) continue
    entriesByDate.set(e.date, [...(entriesByDate.get(e.date) ?? []), e])
  }
  const daysByDate = new Map(frozen.days.map((d) => [d.date, d]))
  const allDatesSorted = Array.from(
    new Set([
      ...frozen.days.map((d) => d.date),
      ...Array.from(entriesByDate.keys()),
    ])
  ).sort((a, b) => a.localeCompare(b))

  const readingDays: V4ReadingDayGroup[] = []
  for (const dateStr of allDatesSorted) {
    const dayRec = daysByDate.get(dateStr)
    const dayEntries = [...(entriesByDate.get(dateStr) ?? [])].sort(
      (a, b) => a.instance - b.instance || a.createdAt - b.createdAt
    )
    if (!dayRec && dayEntries.length === 0) continue

    const childrenByParent = new Map<string, Entry[]>()
    const roots: Entry[] = []
    for (const e of dayEntries) {
      if (e.parentEntryId && dayEntries.some((p) => p.id === e.parentEntryId)) {
        childrenByParent.set(e.parentEntryId, [...(childrenByParent.get(e.parentEntryId) ?? []), e])
      } else {
        roots.push(e)
      }
    }

    const flattenTree = (root: Entry, depth: number): V4ReadingEntryNode[] => {
      const tr = trinketsById.get(root.trinketId)
      const entAns = answersByEntry.get(root.id) ?? []
      const answersFormatted = entAns
        .map((a) => {
          const q = qubitsById.get(a.qubitId)
          const valueText = formatAnswerValueForV4Book(q, a.value, itemsById, timeFormat)
          const spans = buildSpansForSource('answer', a.id, frozen.spans, itemsById, librariesById)
          return {
            label: q?.title || 'Answer',
            valueText,
            spans,
          }
        })
        .filter((x) => x.valueText.length > 0)

      const node: V4ReadingEntryNode = {
        entryId: root.id,
        depth,
        trinketTitle: tr?.title || 'Moment',
        labelText: getEntryDisplayLabel(root, tr, itemsById),
        rating: root.rating,
        starred: root.starred,
        answers: answersFormatted,
      }
      const childNodes = (childrenByParent.get(root.id) ?? []).flatMap((child) =>
        flattenTree(child, depth + 1)
      )
      return [node, ...childNodes]
    }

    const jarBuckets = new Map<string, V4ReadingJarGroup>()
    for (const root of roots) {
      const tr = trinketsById.get(root.trinketId)
      const jar = tr ? jarsById.get(tr.jarId) : undefined
      const jarId = jar?.id || 'other'
      if (!jarBuckets.has(jarId)) {
        jarBuckets.set(jarId, {
          jarId,
          jarTitle: jar?.title || 'Journal',
          jarColor: jar?.color || 'rose',
          entries: [],
        })
      }
      jarBuckets.get(jarId)!.entries.push(...flattenTree(root, 0))
    }

    readingDays.push({
      date: dateStr,
      title: dayRec?.title,
      dayRating: dayRec?.dayRating,
      highlightSentence: dayRec?.highlightSentence || dayRec?.highlight,
      wordText: dayRec?.wordText,
      colorKey: dayRec?.colorKey,
      stickerId: dayRec?.stickerId,
      jarGroups: Array.from(jarBuckets.values()),
    })
  }

  // 4. Compiled Charts from Facts + Media Refs
  const compiledCharts = compileChartsFromFrozenFacts(frozen)
  const displayMedia = frozen.mediaRefs.filter(
    (m) =>
      Boolean(m.dataUrl || m.thumbDataUrl || m.kind === 'chapter_photo') &&
      (pickedPhotoIds.size === 0 || pickedPhotoIds.has(m.id)) &&
      !m.isCover
  )

  // Assemble pages honoring chapter section order
  const requestedSections: V4BookSectionKind[] =
    frozen.pageList && frozen.pageList.length > 0
      ? frozen.pageList
      : [...DEFAULT_V4_BOOK_SECTIONS]
  const bodySections = requestedSections.filter(
    (s) => s !== 'cover' && s !== 'overview' && s !== 'back_cover'
  )

  const unnumbered: Array<Omit<BookRenderedPage, 'pageNumber'>> = []
  unnumbered.push({
    id: 'cover',
    section: 'cover',
    title,
    data: {
      title,
      summary: frozen.summary,
      startDate: frozen.startDate,
      endDate: frozen.endDate,
      characterId: frozen.characterId,
      coverPhoto: photos.find((p) => p.isCover) || photos[0],
      coverDataUrl: coverMediaRef?.dataUrl || coverMediaRef?.thumbDataUrl,
      bookSkin: theme.book,
    },
  })

  const overviewPageIndex = unnumbered.length
  unnumbered.push({
    id: 'v4-overview',
    section: 'v4_overview',
    title: 'Chapter Overview',
    data: {
      title,
      summary: frozen.summary,
      startDate: frozen.startDate,
      endDate: frozen.endDate,
      characterId: frozen.characterId,
      overviewStats: frozen.overviewStats,
      tocEntries: [] as BookTocEntry[],
    },
  })

  const tocSections: Array<{ section: V4BookSectionKind; label: string; pageIndex: number }> = []

  for (const sec of bodySections) {
    if (sec === 'moments' && momentsList.length > 0) {
      tocSections.push({ section: 'moments', label: 'Moments', pageIndex: unnumbered.length })
      for (let i = 0; i < momentsList.length; i += 3) {
        unnumbered.push({
          id: `v4-moments-${i}`,
          section: 'v4_moments',
          title: i === 0 ? 'Moments' : 'Moments (continued)',
          data: { items: momentsList.slice(i, i + 3) },
        })
      }
    } else if (sec === 'days_highlights' && dayCards.length > 0) {
      tocSections.push({
        section: 'days_highlights',
        label: 'Great & Tough Days',
        pageIndex: unnumbered.length,
      })
      for (let i = 0; i < dayCards.length; i += 4) {
        unnumbered.push({
          id: `v4-days-${i}`,
          section: 'v4_days_highlights',
          title: i === 0 ? 'Great & Tough Days' : 'Great & Tough Days (continued)',
          data: { cards: dayCards.slice(i, i + 4) },
        })
      }
    } else if (sec === 'reading_view' && readingDays.length > 0) {
      tocSections.push({
        section: 'reading_view',
        label: 'Reading View',
        pageIndex: unnumbered.length,
      })
      // Keep ~1 day or split large days cleanly (~4 root+child entries per page)
      let pageBatch: V4ReadingDayGroup[] = []
      let batchCount = 0
      const flushReading = (idx: number) => {
        if (pageBatch.length === 0) return
        unnumbered.push({
          id: `v4-reading-${idx}`,
          section: 'v4_reading_view',
          title: unnumbered.some((p) => p.section === 'v4_reading_view')
            ? 'Reading View (continued)'
            : 'Reading View',
          data: { dayGroups: pageBatch },
        })
        pageBatch = []
        batchCount = 0
      }
      readingDays.forEach((rd, idx) => {
        const entryTotal = rd.jarGroups.reduce((sum, g) => sum + g.entries.length, 0) || 1
        if (batchCount > 0 && batchCount + entryTotal > 5) {
          flushReading(idx)
        }
        pageBatch.push(rd)
        batchCount += entryTotal
      })
      flushReading(readingDays.length)
    } else if (sec === 'day_lines' && frozen.dayLines.length > 0) {
      tocSections.push({ section: 'day_lines', label: 'Day Lines', pageIndex: unnumbered.length })
      for (let i = 0; i < frozen.dayLines.length; i += 8) {
        unnumbered.push({
          id: `v4-daylines-${i}`,
          section: 'v4_day_lines',
          title: i === 0 ? 'Day Lines' : 'Day Lines (continued)',
          data: { dayLines: frozen.dayLines.slice(i, i + 8) },
        })
      }
    } else if (sec === 'charts' && compiledCharts.length > 0) {
      tocSections.push({ section: 'charts', label: 'Charts', pageIndex: unnumbered.length })
      for (let i = 0; i < compiledCharts.length; i += 2) {
        unnumbered.push({
          id: `v4-charts-${i}`,
          section: 'v4_charts',
          title: i === 0 ? 'Charts' : 'Charts (continued)',
          data: { charts: compiledCharts.slice(i, i + 2) },
        })
      }
    } else if (sec === 'insights' && frozen.insights.length > 0) {
      tocSections.push({ section: 'insights', label: 'Insights', pageIndex: unnumbered.length })
      for (let i = 0; i < frozen.insights.length; i += 3) {
        unnumbered.push({
          id: `v4-insights-${i}`,
          section: 'v4_insights',
          title: i === 0 ? 'Insights' : 'Insights (continued)',
          data: { insights: frozen.insights.slice(i, i + 3) },
        })
      }
    } else if (sec === 'photos' && displayMedia.length > 0) {
      tocSections.push({ section: 'photos', label: 'Photos & Media', pageIndex: unnumbered.length })
      for (let i = 0; i < displayMedia.length; i += 2) {
        unnumbered.push({
          id: `v4-photos-${i}`,
          section: 'v4_photos',
          title: i === 0 ? 'Photos & Media' : 'Photos & Media (continued)',
          data: { media: displayMedia.slice(i, i + 2) },
        })
      }
    }
  }

  unnumbered.push({
    id: 'back_cover',
    section: 'back_cover',
    title: 'Back Cover',
    data: {
      title,
      startDate: frozen.startDate,
      endDate: frozen.endDate,
      openingQuote: frozen.openingQuote,
      closingQuote: frozen.closingQuote,
      backCoverText: frozen.backCoverText,
      characterId: frozen.characterId,
      bookSkin: theme.book,
    },
  })

  // Assign pageNumbers (cover & back_cover stay null; inner pages 1..N)
  let pageNum = 0
  const pages: BookRenderedPage[] = unnumbered.map((p) => {
    if (p.section === 'cover' || p.section === 'back_cover') {
      return { ...p, pageNumber: null }
    }
    pageNum += 1
    return { ...p, pageNumber: pageNum }
  })

  // Hydrate TOC page numbers on overview page
  const tocEntries: BookTocEntry[] = tocSections.map((t) => ({
    section: t.section,
    label: t.label,
    pageIndex: t.pageIndex,
    pageNumber: pages[t.pageIndex]?.pageNumber ?? 1,
  }))
  if (pages[overviewPageIndex]) {
    ;(pages[overviewPageIndex].data as { tocEntries: BookTocEntry[] }).tocEntries = tocEntries
  }

  return {
    chapterId: frozen.chapterId,
    title,
    summary: frozen.summary,
    startDate: frozen.startDate,
    endDate: frozen.endDate,
    theme,
    characterId: frozen.characterId,
    backCoverText: frozen.backCoverText,
    coverPhotoBlob,
    innerPageCount: pageNum,
    pages,
  }
}

export async function assembleV4BookFromLive(
  chapterId: string,
  options: {
    db?: TrinqleDB
    overrideThemeId?: string
  } = {}
): Promise<{
  chapter: Chapter
  frozenDraft: ChapterFrozenV4
  photos: ChapterPhoto[]
  assembled: AssembledBook
}> {
  const db = options.db ?? defaultDb
  const chapterRepo = new ChapterRepository(db)
  const chapter = await chapterRepo.getChapterById(chapterId)
  if (!chapter) {
    throw new Error(`Chapter ${chapterId} not found`)
  }

  const settings = await loadAppSettings(db)
  const todayStr = logicalDateFromBoundary(new Date(), settings.dayStartsAt)
  const resolvedEnd =
    chapter.endDate ||
    (todayStr >= chapter.startDate && todayStr < chapter.plannedEndDate
      ? todayStr
      : chapter.plannedEndDate)
  const dates = listDaysBetween(chapter.startDate, resolvedEnd)
  await new FactsRepository(db).rebuildFactsForDates(dates)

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
    photos,
  ] = await Promise.all([
    db.days.toArray(),
    db.entries.toArray(),
    db.answers.toArray(),
    db.entryLinks.toArray(),
    db.spans.toArray(),
    db.captures.toArray(),
    db.facts.toArray(),
    db.insights.toArray(),
    db.bookPicks.where('chapterId').equals(chapter.id).toArray(),
    db.savedCharts.toArray(),
    db.jars.toArray(),
    db.trinkets.toArray(),
    db.qubits.toArray(),
    db.libraries.toArray(),
    db.items.toArray(),
    db.media.toArray(),
    chapterRepo.getChapterPhotos(chapter.id),
  ])

  const dateSet = new Set(dates)
  const mediaRefs = await collectChapterMediaRefsV4({
    entries: entries.filter((e) => !e.deletedAt && !e.practice && dateSet.has(e.date)),
    answers: answers.filter((a) => !a.deletedAt && !a.practice && dateSet.has(a.date)),
    captures: captures.filter((c) => !c.deletedAt && !c.practice && dateSet.has(c.date)),
    mediaRecords,
    chapterPhotos: photos,
  })

  const frozenDraft = buildFrozenSnapshotV4({
    chapter,
    endDate: resolvedEnd,
    todayLogicalDate: todayStr,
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
    dayStartsAt: settings.dayStartsAt,
  })

  const assembled = assembleV4BookFromFrozen(frozenDraft, photos, {
    overrideThemeId: options.overrideThemeId,
    timeFormat: settings.timeFormat,
  })

  return { chapter, frozenDraft, photos, assembled }
}

export function buildV4DailyEntriesForPrint(params: {
  frozen: ChapterFrozenV4
  dateFormat: DateFormatPreset
  timeFormat: '12h' | '24h'
}): ChapterDailyEntry[] {
  const { frozen, dateFormat, timeFormat } = params
  const jarsById = new Map(frozen.studioSnapshot.jars.map((j) => [j.id, j]))
  const trinketsById = new Map(frozen.studioSnapshot.trinkets.map((t) => [t.id, t]))
  const qubitsById = new Map(frozen.studioSnapshot.qubits.map((q) => [q.id, q]))
  const itemsById = new Map(frozen.studioSnapshot.items.map((i) => [i.id, i]))
  const faceMap = Object.fromEntries(RATING_FACE_STICKERS.map((f) => [f.rating, f.url])) as Record<
    number,
    string
  >

  const answersByEntry = new Map<string, Answer[]>()
  const answersByDate = new Map<string, Answer[]>()
  const dayByDate = new Map(frozen.days.filter((d) => !d.deletedAt).map((d) => [d.date, d]))
  const allDates = Array.from(
    new Set([
      ...frozen.days.filter((d) => !d.deletedAt).map((d) => d.date),
      ...frozen.entries.filter((e) => !e.deletedAt).map((e) => e.date),
      ...frozen.captures.filter((c) => !c.deletedAt).map((c) => c.date),
    ])
  ).sort()

  for (const a of frozen.answers) {
    if (a.deletedAt) continue
    answersByEntry.set(a.entryId, [...(answersByEntry.get(a.entryId) ?? []), a])
    answersByDate.set(a.date, [...(answersByDate.get(a.date) ?? []), a])
  }
  const dayLineByDate = new Map<string, FrozenV4DayLine>()
  for (const dl of frozen.dayLines) {
    dayLineByDate.set(dl.date, dl)
  }

  return allDates.map((date) => {
    const day = dayByDate.get(date)
    const sticker = day?.stickerId ? getStickerById(day.stickerId) : undefined
    const swatch = getColorSwatch(day?.colorKey)
    const dayEntries = frozen.entries
      .filter((e) => !e.deletedAt && e.date === date)
      .sort((a, b) => a.instance - b.instance || a.createdAt - b.createdAt)

    const jarGroups = new Map<string, ChapterDailyEntry['sections'][number]>()
    for (const e of dayEntries) {
      const tr = trinketsById.get(e.trinketId)
      const jar = tr ? jarsById.get(tr.jarId) : undefined
      const jarId = jar?.id || 'other'
      if (!jarGroups.has(jarId)) {
        jarGroups.set(jarId, {
          id: jarId,
          name: jar?.title || 'Journal',
          questions: [],
        })
      }
      const entAns = answersByEntry.get(e.id) ?? []
      const parts = entAns
        .map((a) => {
          const q = qubitsById.get(a.qubitId)
          const val = formatAnswerValueForV4Book(q, a.value, itemsById, timeFormat)
          return {
            label: q?.title || 'Answer',
            valueText: val,
            isLong: val.length > 72 || val.includes('\n'),
          }
        })
        .filter((p) => p.valueText.length > 0)

      jarGroups.get(jarId)!.questions.push({
        prompt: `${tr?.title || 'Moment'}${getEntryDisplayLabel(e, tr, itemsById) ? ` · ${getEntryDisplayLabel(e, tr, itemsById)}` : ''}`,
        sessions: [{ instance: e.instance, parts, subQuestions: [] }],
      })
    }

    const dl = dayLineByDate.get(date)
    const dayLines = (dl?.sessions ?? []).flatMap((s) => {
      const rangeLabel = formatTimeByPreference(
        `${String(Math.floor(((s.startOffsetMin % 1440) + 1440) % 1440 / 60)).padStart(2, '0')}:${String(((s.startOffsetMin % 60) + 60) % 60).padStart(2, '0')}`,
        timeFormat
      )
      return normalizeDayClockSegments(s.startOffsetMin, s.endOffsetMin).map((seg) => ({
        partId: s.key,
        label: s.label,
        questionLabel: `${s.trinketTitle}: ${s.label}`,
        colorIndex: s.colorIndex,
        startMinutes: seg.startMin,
        endMinutes: seg.endMin,
        rangeLabel,
      }))
    })

    return {
      date,
      formattedDate: formatDateForUser(date, { preset: dateFormat }),
      title: day?.title,
      highlights:
        day?.highlightSentence ||
        day?.highlight ||
        buildDayHighlightSentence({
          date,
          entries: dayEntries,
          captures: frozen.captures.filter((c) => !c.deletedAt && c.date === date),
          trinketsById,
          itemsById,
          answers: answersByDate.get(date) ?? [],
          qubits: frozen.studioSnapshot.qubits,
        }) ||
        undefined,
      dayRating: day?.dayRating,
      ratingLabel: day?.dayRating ? DAY_RATING_LABELS[day.dayRating] : undefined,
      ratingFaceUrl: day?.dayRating ? faceMap[day.dayRating] : undefined,
      word: day?.wordText,
      colorLabel: swatch?.label,
      colorHex: swatch?.hex,
      stickerName: sticker?.name,
      stickerUrl: sticker?.url,
      backfilled: day?.backfilled,
      dayLines,
      sections: Array.from(jarGroups.values()),
    }
  })
}

export interface StorybookBuilderContextData {
  chapter: Chapter
  entries: Entry[]
  spans: Span[]
  days: Day[]
  insights: Insight[]
  savedCharts: import('../data/types').SavedChart[]
  picks: import('../data/types').BookPick[]
  chapterPhotos: ChapterPhoto[]
  mediaRecords: import('../data/types').MediaRecord[]
  jarsById: Map<string, Jar>
  trinketsById: Map<string, Trinket>
  itemsById: Map<string, Item>
  librariesById: Map<string, Library>
}

export async function loadStorybookBuilderContext(
  chapterId: string,
  db: TrinqleDB = defaultDb
): Promise<StorybookBuilderContextData | null> {
  const chRepo = new ChapterRepository(db)
  const chapter = await chRepo.getChapterById(chapterId)
  if (!chapter) return null

  const endDate = chapter.endDate || chapter.plannedEndDate
  const [
    entries,
    spans,
    days,
    insights,
    savedCharts,
    picks,
    chapterPhotos,
    mediaRecords,
    jars,
    trinkets,
    items,
    libraries,
  ] = await Promise.all([
    db.entries
      .filter((e) => !e.deletedAt && !e.practice && e.date >= chapter.startDate && e.date <= endDate)
      .toArray(),
    db.spans
      .filter(
        (s) =>
          !s.deletedAt &&
          !s.practice &&
          !s.rejected &&
          s.date >= chapter.startDate &&
          s.date <= endDate
      )
      .toArray(),
    db.days
      .filter((d) => !d.deletedAt && !d.practice && d.date >= chapter.startDate && d.date <= endDate)
      .toArray(),
    db.insights.filter((i) => !i.deletedAt && i.status !== 'discarded').toArray(),
    db.savedCharts.filter((c) => !c.deletedAt).toArray(),
    new BookPickRepository(db).getByChapter(chapterId),
    chRepo.getChapterPhotos(chapterId),
    db.media.filter((m) => !m.deletedAt && (m.kind === 'photo' || m.kind === 'video')).toArray(),
    db.jars.filter((j) => !j.deletedAt).toArray(),
    db.trinkets.filter((t) => !t.deletedAt).toArray(),
    db.items.filter((i) => !i.deletedAt).toArray(),
    db.libraries.filter((l) => !l.deletedAt).toArray(),
  ])

  return {
    chapter,
    entries,
    spans,
    days,
    insights,
    savedCharts,
    picks,
    chapterPhotos,
    mediaRecords,
    jarsById: new Map(jars.map((j) => [j.id, j])),
    trinketsById: new Map(trinkets.map((t) => [t.id, t])),
    itemsById: new Map(items.map((i) => [i.id, i])),
    librariesById: new Map(libraries.map((l) => [l.id, l])),
  }
}

export async function toggleV4BookPick(params: {
  chapterId: string
  type: 'moment' | 'photo' | 'tagged_passage' | 'day' | 'chart' | 'insight'
  ref: unknown
  max?: number
  db?: TrinqleDB
}): Promise<{ picked: boolean; limitReached?: boolean }> {
  const db = params.db ?? defaultDb
  const pickRepo = new BookPickRepository(db)
  const existing = await pickRepo.getByChapter(params.chapterId)
  const sameType = existing.filter((p) => p.type === params.type)
  const serializedRef = JSON.stringify(params.ref)
  const match = sameType.find((p) => JSON.stringify(p.ref) === serializedRef)
  if (match) {
    await pickRepo.removePick(match.id)
    return { picked: false }
  }
  if (params.max !== undefined && sameType.length >= params.max) {
    return { picked: false, limitReached: true }
  }
  await pickRepo.addPick({
    chapterId: params.chapterId,
    type: params.type,
    ref: params.ref,
  })
  return { picked: true }
}
