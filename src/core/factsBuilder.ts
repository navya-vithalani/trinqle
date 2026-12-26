import type { TrinqleDB } from '../data/db'
import {
  resolveYesNoDefaultBoolean,
  type Answer,
  type AnswerLink,
  type AnswerValue,
  type Capture,
  type Chapter,
  type Cycle,
  type Day,
  type Entry,
  type FactRow,
  type FactTimeInterval,
  type Item,
  type Jar,
  type NumberQubitConfig,
  type Qubit,
  type Span,
  type Trinket,
} from '../data/types'
import { isActiveOnDate, resolveCanonicalItemId } from './effectiveDating'
import { resolveEffectiveAnswersForEntry } from './inheritance'
import { SETTING_DB_KEYS } from './settings'
import { isQubitVisible, isTrinketVisible, type ShowWhenContext } from './showWhen'
import { deriveTimeValue, getDateTimeLogicalOffsetMinutes, parseHHMMToMinutes, type TimeValue } from './timeValue'

/**
 * Increment whenever FactRow derivation changes so startup rebuilds stale cached rows.
 */
export const FACTS_BUILDER_VERSION = 2

export interface FactsBuildContext {
  chapters: Chapter[]
  cycles: Cycle[]
  jars: Jar[]
  jarsById: Map<string, Jar>
  trinkets: Trinket[]
  trinketsById: Map<string, Trinket>
  qubits: Qubit[]
  qubitsById: Map<string, Qubit>
  qubitsByTrinketId: Map<string, Qubit[]>
  itemsById: Map<string, Item>
  dayStartsAtMinutes: number
}

export interface DateFactInputs {
  day?: Day
  entries: Entry[]
  answers: Answer[]
  answerLinks: AnswerLink[]
  captures: Capture[]
  spans: Span[]
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function isNonEmptyAnswer(val: AnswerValue | undefined): boolean {
  if (val === null || val === undefined) return false
  if (typeof val === 'string') return val.trim().length > 0
  if (Array.isArray(val)) return val.length > 0
  if (typeof val === 'object') {
    if ('mediaIds' in val) return val.mediaIds.length > 0
    if ('url' in val) return val.url.trim().length > 0
    return Boolean(val.start || val.end || val.durationMin !== undefined)
  }
  return true
}

/**
 * Merges overlapping or contiguous [startOffsetMin, endOffsetMin] intervals.
 */
export function mergeTimeIntervals(intervals: FactTimeInterval[]): FactTimeInterval[] {
  const valid = intervals
    .filter(
      (i) =>
        Number.isFinite(i.startOffsetMin) &&
        Number.isFinite(i.endOffsetMin) &&
        i.endOffsetMin > i.startOffsetMin
    )
    .map((i) => ({ startOffsetMin: i.startOffsetMin, endOffsetMin: i.endOffsetMin }))

  if (valid.length <= 1) return valid

  valid.sort((a, b) => a.startOffsetMin - b.startOffsetMin || a.endOffsetMin - b.endOffsetMin)
  const merged: FactTimeInterval[] = [{ ...valid[0] }]
  for (let idx = 1; idx < valid.length; idx++) {
    const next = valid[idx]
    const last = merged[merged.length - 1]
    if (next.startOffsetMin <= last.endOffsetMin) {
      if (next.endOffsetMin > last.endOffsetMin) {
        last.endOffsetMin = next.endOffsetMin
      }
    } else {
      merged.push({ ...next })
    }
  }
  return merged
}

export async function loadFactsBuildContext(db: TrinqleDB): Promise<FactsBuildContext> {
  const [chaptersRaw, cyclesRaw, jarsRaw, trinketsRaw, qubitsRaw, itemsRaw, dayStartRec] = await Promise.all([
    db.chapters.filter((c) => !c.deletedAt).toArray(),
    db.cycles.filter((c) => !c.deletedAt).toArray(),
    db.jars.filter((j) => !j.deletedAt).toArray(),
    db.trinkets.filter((t) => !t.deletedAt).toArray(),
    db.qubits.filter((q) => !q.deletedAt).toArray(),
    db.items.filter((i) => !i.deletedAt).toArray(),
    db.settings.get(SETTING_DB_KEYS.dayStartsAt),
  ])

  const chapters = chaptersRaw.sort((a, b) => a.startDate.localeCompare(b.startDate))
  const cycles = cyclesRaw.sort((a, b) => a.startDate.localeCompare(b.startDate))
  const jarsById = new Map(jarsRaw.map((j) => [j.id, j]))
  const trinketsById = new Map(trinketsRaw.map((t) => [t.id, t]))
  const qubitsById = new Map(qubitsRaw.map((q) => [q.id, q]))
  const qubitsByTrinketId = new Map<string, Qubit[]>()
  for (const q of qubitsRaw) {
    const list = qubitsByTrinketId.get(q.trinketId) ?? []
    list.push(q)
    qubitsByTrinketId.set(q.trinketId, list)
  }
  for (const list of qubitsByTrinketId.values()) {
    list.sort((a, b) => a.order - b.order)
  }
  const itemsById = new Map(itemsRaw.map((i) => [i.id, i]))
  const rawDayStart = typeof dayStartRec?.value === 'string' ? dayStartRec.value : '03:00'
  const dayStartsAtMinutes = parseHHMMToMinutes(rawDayStart) ?? 180

  return {
    chapters,
    cycles,
    jars: jarsRaw,
    jarsById,
    trinkets: trinketsRaw,
    trinketsById,
    qubits: qubitsRaw,
    qubitsById,
    qubitsByTrinketId,
    itemsById,
    dayStartsAtMinutes,
  }
}

function findChapterForDate(date: string, day: Day | undefined, chapters: Chapter[]): Chapter | undefined {
  if (day?.chapterId) {
    const direct = chapters.find((c) => c.id === day.chapterId)
    if (direct) return direct
  }
  return chapters.find((c) => {
    const end = c.endDate || c.plannedEndDate
    return date >= c.startDate && date <= end
  })
}

function normalizeTimeIntervalForDate(
  val: TimeValue,
  date: string,
  dayStartsAtMinutes: number
): { interval?: FactTimeInterval; lonePointOffsetMin?: number; durationOnlyMin?: number } {
  const derived = deriveTimeValue(val)
  if (derived.shape === 'range' && val.start && val.end) {
    const s = getDateTimeLogicalOffsetMinutes(val.start, date, dayStartsAtMinutes)
    const e = getDateTimeLogicalOffsetMinutes(val.end, date, dayStartsAtMinutes)
    if (s !== null && e !== null && e > s) {
      return { interval: { startOffsetMin: s, endOffsetMin: e } }
    }
    if (s !== null && derived.durationMin !== undefined && derived.durationMin > 0) {
      return { interval: { startOffsetMin: s, endOffsetMin: s + derived.durationMin } }
    }
  }
  if (derived.shape === 'point' && val.start) {
    const s = getDateTimeLogicalOffsetMinutes(val.start, date, dayStartsAtMinutes)
    if (s !== null) {
      return { lonePointOffsetMin: s }
    }
  }
  if (derived.shape === 'duration' && typeof derived.durationMin === 'number' && Number.isFinite(derived.durationMin)) {
    return { durationOnlyMin: Math.max(0, derived.durationMin) }
  }
  return {}
}

/**
 * Pure deterministic FactRow computation for one logical date.
 * Returns `null` when the date has no live Day, Entry, or Capture records.
 */
export function buildFactRowForDate(
  date: string,
  inputs: DateFactInputs,
  ctx: FactsBuildContext,
  now = Date.now()
): FactRow | null {
  const day = inputs.day && !inputs.day.deletedAt ? inputs.day : undefined
  const rawEntries = inputs.entries.filter((e) => !e.deletedAt)
  const rawCaptures = inputs.captures.filter((c) => !c.deletedAt)

  if (!day && rawEntries.length === 0 && rawCaptures.length === 0) {
    return null
  }

  const chapter = findChapterForDate(date, day, ctx.chapters)
  const saved = Boolean(day?.savedAt)
  const legacy = Boolean(chapter?.legacy)
  const hasAnyNonPractice =
    (day && !day.practice) ||
    rawEntries.some((e) => !e.practice) ||
    rawCaptures.some((c) => !c.practice)
  const practice = day
    ? Boolean(day.practice)
    : !hasAnyNonPractice && (rawEntries.some((e) => e.practice) || rawCaptures.some((c) => c.practice))
  const entries = practice ? rawEntries : rawEntries.filter((e) => !e.practice)
  const captures = practice ? rawCaptures : rawCaptures.filter((c) => !c.practice)

  const dayRatingScore =
    typeof day?.dayRating === 'number' && Number.isFinite(day.dayRating)
      ? round2((day.dayRating - 1) * 2.5)
      : null

  const chapterBounds = chapter
    ? { startDate: chapter.startDate, endDate: chapter.endDate || chapter.plannedEndDate }
    : undefined

  const entriesById = new Map(entries.map((e) => [e.id, e]))
  const entryIds = new Set(entries.map((e) => e.id))
  const liveOwnAnswers = inputs.answers.filter((a) => !a.deletedAt && entryIds.has(a.entryId))
  const ownAnswersByEntryId = new Map<string, Answer[]>()
  for (const a of liveOwnAnswers) {
    const list = ownAnswersByEntryId.get(a.entryId) ?? []
    list.push(a)
    ownAnswersByEntryId.set(a.entryId, list)
  }
  const ownAnswerIds = new Set(liveOwnAnswers.map((a) => a.id))
  const captureIds = new Set(captures.map((c) => c.id))

  const cycleActive = (ctx.cycles ?? []).some(
    (c) => !c.deletedAt && c.startDate <= date && (!c.endDate || c.endDate >= date)
  )

  const baseShowWhenCtx: ShowWhenContext = {
    date,
    ignoreTimeWindow: true,
    answers: liveOwnAnswers,
    cycleActive,
    chapterBounds,
    dayStartsAt: undefined,
  }

  const dayItemIds = new Set<string>()
  if (day?.wordItemId) {
    dayItemIds.add(resolveCanonicalItemId(day.wordItemId, ctx.itemsById))
  }

  // Own library answerLinks for live answers on this date
  for (const link of inputs.answerLinks) {
    if (link.deletedAt || !ownAnswerIds.has(link.answerId)) continue
    dayItemIds.add(resolveCanonicalItemId(link.itemId, ctx.itemsById))
  }

  // Spans grouped cleanly by valid owning source
  const entrySpansByEntryId = new Map<string, Span[]>()
  const answerSpansByAnswerId = new Map<string, Span[]>()
  for (const sp of inputs.spans) {
    if (sp.deletedAt || sp.rejected) continue
    if (sp.sourceType === 'entryLabel' && entryIds.has(sp.sourceId)) {
      const list = entrySpansByEntryId.get(sp.sourceId) ?? []
      list.push(sp)
      entrySpansByEntryId.set(sp.sourceId, list)
      dayItemIds.add(resolveCanonicalItemId(sp.itemId, ctx.itemsById))
    } else if (sp.sourceType === 'answer' && ownAnswerIds.has(sp.sourceId)) {
      const list = answerSpansByAnswerId.get(sp.sourceId) ?? []
      list.push(sp)
      answerSpansByAnswerId.set(sp.sourceId, list)
      dayItemIds.add(resolveCanonicalItemId(sp.itemId, ctx.itemsById))
    } else if (
      (sp.sourceType === 'capture' || sp.sourceType === 'captureTranscript') &&
      captureIds.has(sp.sourceId)
    ) {
      dayItemIds.add(resolveCanonicalItemId(sp.itemId, ctx.itemsById))
    }
  }

  // Time collectors per qubit
  const rawIntervalsByQubit = new Map<string, FactTimeInterval[]>()
  const pointsByQubit = new Map<string, number[]>()
  const startCandidatesByQubit = new Map<string, number[]>()
  const durationOnlySumByQubit = new Map<string, number>()
  const hasDurationOnlyByQubit = new Set<string>()
  const seenDurationSourcesByQubit = new Set<string>()

  const entryRows: FactRow['entryRows'] = []

  // Sort entries deterministically
  const sortedEntries = [...entries].sort(
    (a, b) => a.instance - b.instance || a.createdAt - b.createdAt || a.id.localeCompare(b.id)
  )

  for (const entry of sortedEntries) {
    const trQubits = (ctx.qubitsByTrinketId.get(entry.trinketId) ?? []).filter(
      (q) => !q.validFrom || date >= q.validFrom
    )
    const ownAnswers = ownAnswersByEntryId.get(entry.id) ?? []
    const ownAnswerByQubit = new Map(ownAnswers.map((a) => [a.qubitId, a]))
    const effective = resolveEffectiveAnswersForEntry({
      entry,
      qubits: trQubits,
      entriesById,
      answersByEntryId: ownAnswersByEntryId,
      qubitsById: ctx.qubitsById,
      trinketsById: ctx.trinketsById,
      itemsById: ctx.itemsById,
    })

    // Build effective answer list so `showWhen.answer` sees resolved answers on this entry
    const effectiveAnswersForShowWhen: Answer[] = [...ownAnswers]
    for (const [qId, eff] of effective.entries()) {
      if (!ownAnswerByQubit.has(qId) && eff.value !== undefined) {
        effectiveAnswersForShowWhen.push({
          id: `eff:${entry.id}:${qId}`,
          entryId: entry.id,
          date,
          trinketId: entry.trinketId,
          qubitId: qId,
          value: eff.value,
          createdAt: entry.createdAt,
          updatedAt: entry.updatedAt,
        })
      }
    }

    const entryShowWhenCtx: ShowWhenContext = {
      ...baseShowWhenCtx,
      answers: effectiveAnswersForShowWhen,
    }

    const entryValues: Record<string, number | boolean | null> = {}
    const entryItemIds = new Set<string>()

    if (entry.label && 'itemId' in entry.label && entry.label.itemId) {
      const canonical = resolveCanonicalItemId(entry.label.itemId, ctx.itemsById)
      entryItemIds.add(canonical)
      dayItemIds.add(canonical)
    }
    for (const sp of entrySpansByEntryId.get(entry.id) ?? []) {
      const canonical = resolveCanonicalItemId(sp.itemId, ctx.itemsById)
      entryItemIds.add(canonical)
      dayItemIds.add(canonical)
    }

    for (const q of trQubits) {
      const eff = effective.get(q.id)
      const val = eff?.value
      const ownAns = ownAnswerByQubit.get(q.id)
      if (ownAns) {
        for (const sp of answerSpansByAnswerId.get(ownAns.id) ?? []) {
          const canonical = resolveCanonicalItemId(sp.itemId, ctx.itemsById)
          entryItemIds.add(canonical)
          dayItemIds.add(canonical)
        }
      }

      const visible = isQubitVisible(q, entryShowWhenCtx)

      if (q.kind === 'yesno') {
        if (typeof val === 'boolean') {
          entryValues[q.id] = val
        } else if (saved && visible && isActiveOnDate(q, date)) {
          entryValues[q.id] = resolveYesNoDefaultBoolean(q.config)
        } else {
          entryValues[q.id] = null
        }
      } else if (q.kind === 'scale') {
        entryValues[q.id] = typeof val === 'number' && Number.isFinite(val) ? round2(val) : null
      } else if (q.kind === 'number') {
        if (typeof val === 'number' && Number.isFinite(val)) {
          entryValues[q.id] = round2(val)
        } else if (
          saved &&
          visible &&
          isActiveOnDate(q, date) &&
          (q.config as Partial<NumberQubitConfig>).zeroOnSavedDay === true
        ) {
          entryValues[q.id] = 0
        } else {
          entryValues[q.id] = null
        }
      } else if (q.kind === 'time') {
        if (val && typeof val === 'object' && !Array.isArray(val) && !('mediaIds' in val) && !('url' in val)) {
          const parsed = normalizeTimeIntervalForDate(val as TimeValue, date, ctx.dayStartsAtMinutes)
          if (parsed.interval) {
            const list = rawIntervalsByQubit.get(q.id) ?? []
            list.push(parsed.interval)
            rawIntervalsByQubit.set(q.id, list)
            const starts = startCandidatesByQubit.get(q.id) ?? []
            starts.push(parsed.interval.startOffsetMin)
            startCandidatesByQubit.set(q.id, starts)
            entryValues[q.id] = parsed.interval.endOffsetMin - parsed.interval.startOffsetMin
          } else if (parsed.lonePointOffsetMin !== undefined) {
            const pts = pointsByQubit.get(q.id) ?? []
            pts.push(parsed.lonePointOffsetMin)
            pointsByQubit.set(q.id, pts)
            const starts = startCandidatesByQubit.get(q.id) ?? []
            starts.push(parsed.lonePointOffsetMin)
            startCandidatesByQubit.set(q.id, starts)
            entryValues[q.id] = null
          } else if (parsed.durationOnlyMin !== undefined) {
            entryValues[q.id] = parsed.durationOnlyMin
            const sourceKey = `${q.id}::${eff?.inheritedFrom?.entryId ?? entry.id}`
            if (!seenDurationSourcesByQubit.has(sourceKey)) {
              seenDurationSourcesByQubit.add(sourceKey)
              hasDurationOnlyByQubit.add(q.id)
              durationOnlySumByQubit.set(
                q.id,
                (durationOnlySumByQubit.get(q.id) ?? 0) + parsed.durationOnlyMin
              )
            }
          } else {
            entryValues[q.id] = null
          }
        } else {
          entryValues[q.id] = null
        }
      } else if (q.kind === 'library') {
        const rawIds = Array.isArray(val)
          ? val
          : typeof val === 'string' && val.trim()
            ? [val]
            : []
        const canonicalIds = Array.from(
          new Set(rawIds.filter(Boolean).map((id) => resolveCanonicalItemId(String(id), ctx.itemsById)))
        )
        for (const id of canonicalIds) {
          entryItemIds.add(id)
          dayItemIds.add(id)
        }
        entryValues[q.id] = canonicalIds.length > 0 ? canonicalIds.length : null
      } else {
        // text, voice, media, link -> answered boolean or null
        entryValues[q.id] = isNonEmptyAnswer(val) ? true : null
      }
    }

    entryRows.push({
      entryId: entry.id,
      trinketId: entry.trinketId,
      ...(entry.parentEntryId ? { parentEntryId: entry.parentEntryId } : {}),
      ...(typeof entry.rating === 'number' && Number.isFinite(entry.rating)
        ? { rating: round2(entry.rating) }
        : {}),
      values: entryValues,
      itemIds: Array.from(entryItemIds).sort(),
    })
  }

  // Build day-level metrics
  const metrics: Record<string, number | boolean | null> = {
    dayRating: dayRatingScore,
    entryCount: entries.length,
    captureCount: captures.length,
  }

  const mergedTimeIntervals: Record<string, FactTimeInterval[]> = {}
  const timePoints: Record<string, number[]> = {}

  const entryRowsByTrinket = new Map<string, FactRow['entryRows']>()
  for (const er of entryRows) {
    const list = entryRowsByTrinket.get(er.trinketId) ?? []
    list.push(er)
    entryRowsByTrinket.set(er.trinketId, list)
  }

  // Include trinkets used on this day OR active & visible on a saved day
  const candidateTrinkets: Trinket[] = []
  for (const t of ctx.trinkets) {
    const used = entryRowsByTrinket.has(t.id)
    if (used) {
      candidateTrinkets.push(t)
      continue
    }
    if (saved && isTrinketVisible(t, ctx.jarsById.get(t.jarId), baseShowWhenCtx)) {
      candidateTrinkets.push(t)
    }
  }

  for (const t of candidateTrinkets) {
    const tRows = entryRowsByTrinket.get(t.id) ?? []
    metrics[`trinket:${t.id}:count`] = tRows.length > 0 ? tRows.length : saved ? 0 : null

    if (t.rating?.mode === 'scale') {
      const ratings = tRows
        .map((r) => r.rating)
        .filter((r): r is number => typeof r === 'number' && Number.isFinite(r))
      metrics[`trinket:${t.id}:rating`] =
        ratings.length > 0
          ? round2(ratings.reduce((acc, r) => acc + r, 0) / ratings.length)
          : null
    }

    const trQubits = (ctx.qubitsByTrinketId.get(t.id) ?? []).filter(
      (q) =>
        isActiveOnDate(q, date) ||
        tRows.some((r) => r.values[q.id] !== null && r.values[q.id] !== undefined)
    )

    for (const q of trQubits) {
      if (q.kind === 'yesno') {
        const vals = tRows
          .map((r) => r.values[q.id])
          .filter((v): v is boolean => typeof v === 'boolean')
        if (vals.length > 0) {
          metrics[`qubit:${q.id}`] = vals.some(Boolean)
        } else {
          // Per architecture §14.1, zero-entry trinket leaves yesno null (no fabricated entry).
          metrics[`qubit:${q.id}`] = null
        }
      } else if (q.kind === 'scale') {
        const vals = tRows
          .map((r) => r.values[q.id])
          .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
        metrics[`qubit:${q.id}`] =
          vals.length > 0
            ? round2(vals.reduce((acc, v) => acc + v, 0) / vals.length)
            : null
      } else if (q.kind === 'number') {
        const vals = tRows
          .map((r) => r.values[q.id])
          .filter((v): v is number => typeof v === 'number' && Number.isFinite(v))
        if (vals.length > 0) {
          const agg = (q.config as Partial<NumberQubitConfig>).aggregate ?? 'sum'
          if (agg === 'last') {
            metrics[`qubit:${q.id}`] = round2(vals[vals.length - 1])
          } else if (agg === 'avg') {
            const total = vals.reduce((acc, v) => acc + v, 0)
            metrics[`qubit:${q.id}`] = round2(total / vals.length)
          } else {
            const total = vals.reduce((acc, v) => acc + v, 0)
            metrics[`qubit:${q.id}`] = round2(total)
          }
        } else if (
          saved &&
          (q.config as Partial<NumberQubitConfig>).zeroOnSavedDay === true &&
          isTrinketVisible(t, ctx.jarsById.get(t.jarId), baseShowWhenCtx) &&
          isQubitVisible(q, baseShowWhenCtx)
        ) {
          metrics[`qubit:${q.id}`] = 0
        } else {
          metrics[`qubit:${q.id}`] = null
        }
      } else if (q.kind === 'time') {
        const merged = mergeTimeIntervals(rawIntervalsByQubit.get(q.id) ?? [])
        if (merged.length > 0) {
          mergedTimeIntervals[q.id] = merged
        }
        const pts = Array.from(new Set(pointsByQubit.get(q.id) ?? [])).sort((a, b) => a - b)
        if (pts.length > 0) {
          timePoints[q.id] = pts
        }
        const intervalMin = merged.reduce(
          (sum, seg) => sum + (seg.endOffsetMin - seg.startOffsetMin),
          0
        )
        const durationOnly = durationOnlySumByQubit.get(q.id) ?? 0
        const hasDuration = merged.length > 0 || hasDurationOnlyByQubit.has(q.id)
        metrics[`qubit:${q.id}`] = hasDuration ? round2(intervalMin + durationOnly) : null

        const starts = startCandidatesByQubit.get(q.id) ?? []
        metrics[`qubit:${q.id}:startOffsetMin`] =
          starts.length > 0 ? Math.min(...starts) : null
        metrics[`qubit:${q.id}:endOffsetMin`] =
          merged.length > 0 ? Math.max(...merged.map((m) => m.endOffsetMin)) : null
      } else if (q.kind === 'library') {
        // Count unique canonical items selected for this specific library qubit across entries on this date
        const uniqueItems = new Set<string>()
        for (const row of tRows) {
          const ownOrInherited = resolveEffectiveAnswersForEntry({
            entry: entriesById.get(row.entryId)!,
            qubits: [q],
            entriesById,
            answersByEntryId: ownAnswersByEntryId,
            qubitsById: ctx.qubitsById,
            trinketsById: ctx.trinketsById,
            itemsById: ctx.itemsById,
          }).get(q.id)?.value
          const ids = Array.isArray(ownOrInherited)
            ? ownOrInherited
            : typeof ownOrInherited === 'string' && ownOrInherited
              ? [ownOrInherited]
              : []
          for (const rawId of ids) {
            if (rawId) uniqueItems.add(resolveCanonicalItemId(String(rawId), ctx.itemsById))
          }
        }
        metrics[`qubit:${q.id}`] = uniqueItems.size > 0 ? uniqueItems.size : null
      } else {
        const anyAnswered = tRows.some((r) => r.values[q.id] === true)
        metrics[`qubit:${q.id}`] = anyAnswered ? true : null
      }
    }
  }

  return {
    date,
    ...(chapter ? { chapterId: chapter.id } : {}),
    saved,
    ...(practice ? { practice: true } : {}),
    ...(legacy ? { legacy: true } : {}),
    dayRatingScore,
    metrics,
    itemIds: Array.from(dayItemIds).sort(),
    ...(Object.keys(mergedTimeIntervals).length > 0 ? { mergedTimeIntervals } : {}),
    ...(Object.keys(timePoints).length > 0 ? { timePoints } : {}),
    entryRows,
    builderVersion: FACTS_BUILDER_VERSION,
    updatedAt: now,
  }
}
