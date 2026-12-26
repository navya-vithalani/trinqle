import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import {
  ChapterRepository,
  CycleRepository,
  DayRepository,
  LibraryRepository,
  StudioRepository,
} from '../data/repositories'
import {
  resolveYesNoDefaultBoolean,
  type Answer,
  type AnswerValue,
  type Chapter,
  type Cycle,
  type Entry,
  type Item,
  type LinkAnswerValue,
  type NumberQubitConfig,
  type Qubit,
  type Span,
  type Trinket,
} from '../data/types'
import { resolveCanonicalItemId } from './effectiveDating'
import { getEntryDisplayLabel, resolveEffectiveAnswersForEntry } from './inheritance'
import { loadAppSettings } from './settings'
import { isQubitVisible } from './showWhen'
import { deriveTimeValue, parseLocalDateTime, type TimeValue } from './timeValue'

export type TimeOfDayPeriod = 'all' | 'morning' | 'afternoon' | 'evening' | 'night'

export type QubitFilterCriterion =
  | { kind: 'yesno'; value: 'all' | 'yes' | 'no' }
  | { kind: 'scale'; min?: number }
  | { kind: 'number'; min?: number; max?: number }
  | { kind: 'time'; minDurationMin?: number; maxDurationMin?: number; period?: TimeOfDayPeriod }
  | { kind: 'text'; contains?: string }
  | { kind: 'link'; contains?: string }
  | { kind: 'library'; itemId?: string }

export interface TrinketHistoryFilter {
  dateFrom?: string
  dateTo?: string
  tagOrItemId?: string
  minRating?: number
  qubitFilters?: Record<string, QubitFilterCriterion>
}

export interface TrinketHistoryRecord {
  entry: Entry
  displayLabel: string
  daySaved: boolean
  effectiveValues: Record<string, AnswerValue | undefined>
  canonicalItemIds: string[]
  textFragments: string[]
}

export interface TrinketHistorySummary {
  totalEntries: number
  distinctDays: number
  avgRating: number | null
  qubitStats: Array<{
    qubitId: string
    label: string
    summary: string
  }>
}

export interface LoadedTrinketHistory {
  trinket: Trinket | null
  qubits: Qubit[]
  items: Item[]
  itemsById: Map<string, Item>
  records: TrinketHistoryRecord[]
  availableItems: Array<{ id: string; name: string }>
}

export function classifyLocalHourPeriod(hour: number): Exclude<TimeOfDayPeriod, 'all'> {
  if (hour >= 5 && hour < 12) return 'morning'
  if (hour >= 12 && hour < 17) return 'afternoon'
  if (hour >= 17 && hour < 21) return 'evening'
  return 'night'
}

export function buildTrinketHistoryRecords(params: {
  trinket: Trinket
  entries: Entry[]
  allEntriesById: Map<string, Entry>
  answersByEntryId: Map<string, Answer[]>
  trinketQubits: Qubit[]
  qubitsById: Map<string, Qubit>
  trinketsById: Map<string, Trinket>
  itemsById: Map<string, Item>
  savedDates: Set<string>
  spansBySourceKey: Map<string, Span[]>
  chapters?: Chapter[]
  cycles?: Cycle[]
  dayStartsAt?: string
}): TrinketHistoryRecord[] {
  const {
    trinket,
    entries,
    allEntriesById,
    answersByEntryId,
    trinketQubits,
    qubitsById,
    trinketsById,
    itemsById,
    savedDates,
    spansBySourceKey,
    chapters = [],
    cycles = [],
    dayStartsAt = '03:00',
  } = params

  const sorted = [...entries]
    .filter((e) => !e.deletedAt && e.trinketId === trinket.id)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)

  return sorted.map((entry) => {
    const resolved = resolveEffectiveAnswersForEntry({
      entry,
      qubits: trinketQubits,
      entriesById: allEntriesById,
      answersByEntryId,
      qubitsById,
      trinketsById,
      itemsById,
    })

    const effectiveValues: Record<string, AnswerValue | undefined> = {}
    const itemIdSet = new Set<string>()
    const textFragments: string[] = []
    const daySaved = savedDates.has(entry.date)

    if (entry.label) {
      if ('itemId' in entry.label && entry.label.itemId) {
        itemIdSet.add(resolveCanonicalItemId(entry.label.itemId, itemsById))
      } else if ('text' in entry.label && entry.label.text.trim()) {
        textFragments.push(entry.label.text.trim().toLowerCase())
      }
    }
    for (const sp of spansBySourceKey.get(`entryLabel:${entry.id}`) ?? []) {
      if (!sp.deletedAt && !sp.rejected) {
        itemIdSet.add(resolveCanonicalItemId(sp.itemId, itemsById))
      }
    }

    const ownAnswers = answersByEntryId.get(entry.id) ?? []
    const ownByQubit = new Map(ownAnswers.map((a) => [a.qubitId, a]))
    const chForDay = chapters.find(
      (c) => !c.deletedAt && entry.date >= c.startDate && entry.date <= (c.endDate || c.plannedEndDate)
    )
    const cycleActiveOnDay = cycles.some(
      (cy) => !cy.deletedAt && entry.date >= cy.startDate && (!cy.endDate || entry.date <= cy.endDate)
    )

    for (const q of trinketQubits) {
      let val = resolved.get(q.id)?.value
      const visibleOnEntry = isQubitVisible(q, {
        date: entry.date,
        dayStartsAt,
        cycleActive: cycleActiveOnDay,
        chapterBounds: chForDay
          ? { startDate: chForDay.startDate, endDate: chForDay.endDate || chForDay.plannedEndDate }
          : undefined,
        answers: ownAnswers,
        ignoreTimeWindow: true,
      })
      if (val === undefined && daySaved && visibleOnEntry) {
        if (q.kind === 'yesno') {
          const defaultVal = resolveYesNoDefaultBoolean(q.config)
          if (defaultVal !== null) {
            val = defaultVal
          }
        } else if (q.kind === 'number' && (q.config as NumberQubitConfig).zeroOnSavedDay) {
          val = 0
        }
      }
      effectiveValues[q.id] = val

      if (q.kind === 'library' && val !== undefined) {
        const rawIds = Array.isArray(val) ? val : [String(val)]
        for (const rawId of rawIds) {
          if (rawId) itemIdSet.add(resolveCanonicalItemId(String(rawId), itemsById))
        }
      } else if (q.kind === 'text' && typeof val === 'string' && val.trim()) {
        textFragments.push(val.trim().toLowerCase())
      }

      const ownAns = ownByQubit.get(q.id)
      if (ownAns) {
        for (const sp of spansBySourceKey.get(`answer:${ownAns.id}`) ?? []) {
          if (!sp.deletedAt && !sp.rejected) {
            itemIdSet.add(resolveCanonicalItemId(sp.itemId, itemsById))
          }
        }
      }
    }

    return {
      entry,
      displayLabel: getEntryDisplayLabel(entry, trinket, itemsById),
      daySaved,
      effectiveValues,
      canonicalItemIds: Array.from(itemIdSet),
      textFragments,
    }
  })
}

export async function loadTrinketHistoryData(
  trinketId: string,
  db: TrinqleDB = defaultDb
): Promise<LoadedTrinketHistory> {
  const [openChapter, allChapters, trinkets, allQubits, items, days, cycles, settings, directEntries] =
    await Promise.all([
      new ChapterRepository(db).getOpenChapter(),
      new ChapterRepository(db).getAllChapters(),
      new StudioRepository(db).getTrinkets(undefined, { includeRetired: true }),
      new StudioRepository(db).getQubits(undefined, { includeRetired: true }),
      new LibraryRepository(db).getAllItems(),
      new DayRepository(db).getAllDays(),
      new CycleRepository(db).getAllCycles(),
      loadAppSettings(db),
      db.entries.where('trinketId').equals(trinketId).filter((e) => !e.deletedAt).toArray(),
    ])

  const practiceMode = !openChapter
  const trinket = trinkets.find((t) => !t.deletedAt && t.id === trinketId) ?? null
  const itemsById = new Map(items.filter((i) => !i.deletedAt).map((i) => [i.id, i]))
  if (!trinket) {
    return {
      trinket: null,
      qubits: [],
      items: [],
      itemsById,
      records: [],
      availableItems: [],
    }
  }

  const scopedDirectEntries = directEntries.filter((e) => Boolean(e.practice) === practiceMode)
  const scopedEntryMap = new Map<string, Entry>(scopedDirectEntries.map((e) => [e.id, e]))

  let frontier = scopedDirectEntries
    .map((e) => e.parentEntryId)
    .filter((id): id is string => typeof id === 'string' && id.length > 0 && !scopedEntryMap.has(id))
  while (frontier.length > 0) {
    const parents = await db.entries
      .where('id')
      .anyOf(Array.from(new Set(frontier)))
      .filter((e) => !e.deletedAt && Boolean(e.practice) === practiceMode)
      .toArray()
    frontier = []
    for (const p of parents) {
      if (!scopedEntryMap.has(p.id)) {
        scopedEntryMap.set(p.id, p)
        if (p.parentEntryId && !scopedEntryMap.has(p.parentEntryId)) {
          frontier.push(p.parentEntryId)
        }
      }
    }
  }

  const scopedEntries = Array.from(scopedEntryMap.values())
  const relevantEntryIds = Array.from(scopedEntryMap.keys())
  const scopedAnswers =
    relevantEntryIds.length > 0
      ? await db.answers
          .where('entryId')
          .anyOf(relevantEntryIds)
          .filter((a) => !a.deletedAt && Boolean(a.practice) === practiceMode)
          .toArray()
      : []

  const spanKeys: [Span['sourceType'], string][] = [
    ...relevantEntryIds.map((id) => ['entryLabel', id] as [Span['sourceType'], string]),
    ...scopedAnswers.map((a) => ['answer', a.id] as [Span['sourceType'], string]),
  ]
  const scopedSpans =
    spanKeys.length > 0
      ? await db.spans
          .where('[sourceType+sourceId]')
          .anyOf(spanKeys)
          .filter((s) => !s.deletedAt && !s.rejected && Boolean(s.practice) === practiceMode)
          .toArray()
      : []

  const savedDates = new Set(
    days.filter((d) => !d.deletedAt && Boolean(d.practice) === practiceMode && Boolean(d.savedAt)).map((d) => d.date)
  )

  const allEntriesById = new Map(scopedEntries.map((e) => [e.id, e]))
  const answersByEntryId = new Map<string, Answer[]>()
  for (const a of scopedAnswers) {
    const arr = answersByEntryId.get(a.entryId) ?? []
    arr.push(a)
    answersByEntryId.set(a.entryId, arr)
  }

  const spansBySourceKey = new Map<string, Span[]>()
  for (const sp of scopedSpans) {
    const k = `${sp.sourceType}:${sp.sourceId}`
    const arr = spansBySourceKey.get(k) ?? []
    arr.push(sp)
    spansBySourceKey.set(k, arr)
  }

  const trinketQubits = allQubits
    .filter((q) => !q.deletedAt && q.trinketId === trinket.id)
    .sort((a, b) => a.order - b.order)

  const records = buildTrinketHistoryRecords({
    trinket,
    entries: scopedEntries.filter((e) => e.trinketId === trinket.id),
    allEntriesById,
    answersByEntryId,
    trinketQubits,
    qubitsById: new Map(allQubits.filter((q) => !q.deletedAt).map((q) => [q.id, q])),
    trinketsById: new Map(trinkets.filter((t) => !t.deletedAt).map((t) => [t.id, t])),
    itemsById,
    savedDates,
    spansBySourceKey,
    chapters: allChapters.filter((c) => !c.legacy && !c.imported),
    cycles,
    dayStartsAt: settings.dayStartsAt,
  })

  const usedItemIds = new Set<string>()
  for (const r of records) {
    for (const id of r.canonicalItemIds) usedItemIds.add(id)
  }
  const availableItems = Array.from(usedItemIds)
    .map((id) => ({ id, name: itemsById.get(id)?.name || id }))
    .sort((a, b) => a.name.localeCompare(b.name))

  return {
    trinket,
    qubits: trinketQubits,
    items: Array.from(itemsById.values()),
    itemsById,
    records,
    availableItems,
  }
}

function matchesQubitFilter(
  val: AnswerValue | undefined,
  crit: QubitFilterCriterion,
  itemsById?: Map<string, Item>
): boolean {
  if (crit.kind === 'yesno') {
    if (crit.value === 'all') return true
    if (crit.value === 'yes') return val === true
    return val === false
  }

  if (crit.kind === 'scale') {
    if (crit.min === undefined) return true
    return typeof val === 'number' && Number.isFinite(val) && val >= crit.min
  }

  if (crit.kind === 'number') {
    if (crit.min === undefined && crit.max === undefined) return true
    if (typeof val !== 'number' || !Number.isFinite(val)) return false
    if (crit.min !== undefined && val < crit.min) return false
    if (crit.max !== undefined && val > crit.max) return false
    return true
  }

  if (crit.kind === 'time') {
    const hasDurMin = crit.minDurationMin !== undefined
    const hasDurMax = crit.maxDurationMin !== undefined
    const hasPeriod = crit.period !== undefined && crit.period !== 'all'
    if (!hasDurMin && !hasDurMax && !hasPeriod) return true
    if (!val || typeof val !== 'object' || Array.isArray(val) || 'mediaIds' in val || 'url' in val) {
      return false
    }
    const derived = deriveTimeValue(val as TimeValue)
    if (derived.shape === 'empty') return false
    if (hasDurMin || hasDurMax) {
      if (typeof derived.durationMin !== 'number') return false
      if (hasDurMin && derived.durationMin < crit.minDurationMin!) return false
      if (hasDurMax && derived.durationMin > crit.maxDurationMin!) return false
    }
    if (hasPeriod) {
      const startDt = parseLocalDateTime((val as TimeValue).start)
      if (!startDt) return false
      if (classifyLocalHourPeriod(startDt.hour) !== crit.period) return false
    }
    return true
  }

  if (crit.kind === 'text') {
    const needle = crit.contains?.trim().toLowerCase()
    if (!needle) return true
    return typeof val === 'string' && val.toLowerCase().includes(needle)
  }

  if (crit.kind === 'link') {
    const needle = crit.contains?.trim().toLowerCase()
    if (!needle) return true
    if (!val || typeof val !== 'object' || !('url' in val)) return false
    const link = val as LinkAnswerValue
    return (
      link.url.toLowerCase().includes(needle) ||
      Boolean(link.title && link.title.toLowerCase().includes(needle))
    )
  }

  if (crit.kind === 'library') {
    if (!crit.itemId) return true
    const rawIds = Array.isArray(val) ? val : typeof val === 'string' && val ? [val] : []
    return rawIds.some((rawId) =>
      itemsById ? resolveCanonicalItemId(String(rawId), itemsById) === crit.itemId : rawId === crit.itemId
    )
  }

  return true
}

/**
 * Applies all filters strictly combined with AND semantics.
 */
export function filterTrinketHistoryRecords(
  records: TrinketHistoryRecord[],
  filter: TrinketHistoryFilter,
  itemsById?: Map<string, Item>
): TrinketHistoryRecord[] {
  const dateFrom = filter.dateFrom?.trim() || undefined
  const dateTo = filter.dateTo?.trim() || undefined
  const tagId = filter.tagOrItemId || undefined
  const minRating = typeof filter.minRating === 'number' ? filter.minRating : undefined
  const qFilters = filter.qubitFilters ? Object.entries(filter.qubitFilters) : []

  return records.filter((rec) => {
    if (dateFrom && rec.entry.date < dateFrom) return false
    if (dateTo && rec.entry.date > dateTo) return false
    if (tagId && !rec.canonicalItemIds.includes(tagId)) return false
    if (minRating !== undefined) {
      if (typeof rec.entry.rating !== 'number' || rec.entry.rating < minRating) return false
    }
    for (const [qubitId, crit] of qFilters) {
      if (!matchesQubitFilter(rec.effectiveValues[qubitId], crit, itemsById)) return false
    }
    return true
  })
}

export function summarizeTrinketHistory(
  filteredRecords: TrinketHistoryRecord[],
  qubits: Qubit[]
): TrinketHistorySummary {
  const totalEntries = filteredRecords.length
  const distinctDays = new Set(filteredRecords.map((r) => r.entry.date)).size
  const ratings = filteredRecords
    .map((r) => r.entry.rating)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
  const avgRating =
    ratings.length > 0
      ? Math.round((ratings.reduce((a, b) => a + b, 0) / ratings.length) * 10) / 10
      : null

  const qubitStats: TrinketHistorySummary['qubitStats'] = []
  for (const q of qubits) {
    const vals = filteredRecords.map((r) => r.effectiveValues[q.id]).filter((v) => v !== undefined && v !== null)
    if (vals.length === 0) continue

    if (q.kind === 'yesno') {
      const yes = vals.filter((v) => v === true).length
      const pct = Math.round((yes / vals.length) * 100)
      qubitStats.push({ qubitId: q.id, label: q.title, summary: `${pct}% Yes (${yes}/${vals.length})` })
    } else if (q.kind === 'scale' || q.kind === 'number') {
      const nums = vals.filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
      if (nums.length > 0) {
        const avg = (nums.reduce((a, b) => a + b, 0) / nums.length).toFixed(1)
        const unit = q.kind === 'scale' ? '/10' : (q.config as { unit?: string }).unit || ''
        qubitStats.push({
          qubitId: q.id,
          label: q.title,
          summary: `Avg ${avg}${unit ? ` ${unit}` : ''}`,
        })
      }
    } else if (q.kind === 'time') {
      const durs = vals
        .map((v) =>
          v && typeof v === 'object' && !Array.isArray(v) && !('mediaIds' in v) && !('url' in v)
            ? deriveTimeValue(v as TimeValue).durationMin
            : undefined
        )
        .filter((d): d is number => typeof d === 'number')
      if (durs.length > 0) {
        const avgMin = Math.round(durs.reduce((a, b) => a + b, 0) / durs.length)
        qubitStats.push({ qubitId: q.id, label: q.title, summary: `Avg ${avgMin} min` })
      }
    }
  }

  return { totalEntries, distinctDays, avgRating, qubitStats: qubitStats.slice(0, 4) }
}
