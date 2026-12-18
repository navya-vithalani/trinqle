/**
 * PLACEHOLDER MODULE UNTIL PHASE 5.
 * Provides basic current-chapter summary charts and SavedChart Home pinning
 * so Dashboard and Home Pinned Charts function end-to-end before Phase 5's
 * full Chart Compiler and Explore engine arrive.
 */

import {
  AnswerRepository,
  ChapterRepository,
  DayRepository,
  EntryRepository,
  LibraryRepository,
  SavedChartRepository,
  StudioRepository,
} from '../data/repositories'
import type {
  Chapter,
  LibraryQubitConfig,
  NumberQubitConfig,
  SavedChart,
  YesNoQubitConfig,
} from '../data/types'
import { deriveTimeValue } from './timeValue'
import { MAX_HOME_CHARTS } from './limits'

export type BasicChartCategory =
  | 'overview'
  | 'time'
  | 'ratings'
  | 'numbers'
  | 'habits'
  | 'libraries'

export interface BasicChartPoint {
  label: string
  value: number
  date?: string
}

export interface BasicDashboardCard {
  key: string
  viewFocus: 'questions' | 'libraries'
  categories: BasicChartCategory[]
  title: string
  subtitle: string
  summaryText: string
  unit?: string
  points: BasicChartPoint[]
  maxVal: number
  savedChartId?: string
  starred: boolean
  onHome: boolean
  homeOrder?: number
  spec: Record<string, unknown>
}

export interface BasicDashboardSnapshot {
  chapter: Chapter | null
  startDate: string
  endDate: string
  cards: BasicDashboardCard[]
  homeCards: BasicDashboardCard[]
}

function getSpecKey(spec: Record<string, unknown> | undefined): string {
  return typeof spec?.key === 'string' ? spec.key : ''
}

function shortDateLabel(date: string): string {
  const parts = date.split('-')
  return parts.length === 3 ? `${parts[1]}/${parts[2]}` : date
}

export async function loadBasicDashboardData(todayDate: string): Promise<BasicDashboardSnapshot> {
  const chapterRepo = new ChapterRepository()
  const dayRepo = new DayRepository()
  const entryRepo = new EntryRepository()
  const answerRepo = new AnswerRepository()
  const studioRepo = new StudioRepository()
  const libraryRepo = new LibraryRepository()
  const savedChartRepo = new SavedChartRepository()

  const [openChapter, allDays, allEntries, trinkets, qubits, libraries, allItems, savedCharts] =
    await Promise.all([
      chapterRepo.getOpenChapter(),
      dayRepo.getAllDays(),
      entryRepo.getAllEntries(),
      studioRepo.getTrinkets(undefined, { includeRetired: true }),
      studioRepo.getQubits(undefined, { includeRetired: true }),
      libraryRepo.getAllLibraries(),
      libraryRepo.getAllItems(),
      savedChartRepo.getAll(),
    ])

  const startDate = openChapter?.startDate ?? todayDate
  const endDate = openChapter?.plannedEndDate ?? todayDate
  const isPractice = !openChapter

  // Current chapter scope only (matches AGENTS.md screen scoping rule)
  const scopedDays = allDays
    .filter((d) => {
      if (d.deletedAt) return false
      if (isPractice) return d.date <= todayDate
      return !d.practice && d.date >= startDate && d.date <= endDate
    })
    .sort((a, b) => a.date.localeCompare(b.date))

  const scopedEntries = allEntries.filter((e) => {
    if (e.deletedAt) return false
    if (isPractice) return e.date <= todayDate
    return !e.practice && e.date >= startDate && e.date <= endDate
  })

  const scopedEntryIds = new Set(scopedEntries.map((e) => e.id))
  const entryDatePairs = await Promise.all(
    Array.from(new Set(scopedEntries.map((e) => e.date))).map((date) =>
      answerRepo.getAnswersForDate(date)
    )
  )
  const scopedAnswers = entryDatePairs
    .flat()
    .filter((a) => !a.deletedAt && scopedEntryIds.has(a.entryId))

  const savedByKey = new Map<string, SavedChart>()
  for (const sc of savedCharts) {
    const key = getSpecKey(sc.spec)
    if (key) savedByKey.set(key, sc)
  }

  const cards: BasicDashboardCard[] = []
  const attachSavedMeta = (
    key: string,
    base: Omit<BasicDashboardCard, 'key' | 'savedChartId' | 'starred' | 'onHome' | 'homeOrder' | 'spec'>,
    extraSpec: Record<string, unknown> = {}
  ): BasicDashboardCard => {
    const existing = savedByKey.get(key)
    return {
      key,
      ...base,
      savedChartId: existing?.id,
      starred: existing?.starred ?? false,
      onHome: existing?.onHome ?? false,
      homeOrder: existing?.homeOrder,
      spec: existing?.spec ?? { key, placeholderPhase: 5, ...extraSpec },
    }
  }

  // 1. Day rating trend card
  const ratedDays = scopedDays.filter((d) => typeof d.dayRating === 'number')
  if (ratedDays.length > 0) {
    const avg =
      ratedDays.reduce((acc, d) => acc + (d.dayRating ?? 0), 0) / ratedDays.length
    const key = 'basic:day_rating'
    cards.push(
      attachSavedMeta(key, {
        viewFocus: 'questions',
        categories: ['overview', 'ratings'],
        title: 'Day Rating',
        subtitle: `${ratedDays.length} rated ${ratedDays.length === 1 ? 'day' : 'days'}`,
        summaryText: `Avg ${avg.toFixed(1)} / 5`,
        points: ratedDays.slice(-14).map((d) => ({
          label: shortDateLabel(d.date),
          value: d.dayRating ?? 0,
          date: d.date,
        })),
        maxVal: 5,
      })
    )
  }

  // Index answers cleanly by qubitId -> date -> values
  const answersByQubit = new Map<string, typeof scopedAnswers>()
  for (const a of scopedAnswers) {
    const list = answersByQubit.get(a.qubitId) ?? []
    list.push(a)
    answersByQubit.set(a.qubitId, list)
  }

  const entriesByTrinket = new Map<string, typeof scopedEntries>()
  for (const e of scopedEntries) {
    const list = entriesByTrinket.get(e.trinketId) ?? []
    list.push(e)
    entriesByTrinket.set(e.trinketId, list)
  }

  const trinketById = new Map(trinkets.map((t) => [t.id, t]))

  // 2. Qubit charts
  for (const q of qubits) {
    if (q.deletedAt) continue
    const trinket = trinketById.get(q.trinketId)
    if (!trinket || trinket.deletedAt) continue
    const qAnswers = answersByQubit.get(q.id) ?? []

    if (q.kind === 'scale' || q.kind === 'number') {
      const nums = qAnswers
        .filter((a): a is typeof a & { value: number } => typeof a.value === 'number' && Number.isFinite(a.value))
        .sort((a, b) => a.date.localeCompare(b.date))
      if (nums.length === 0) continue

      const avg = nums.reduce((acc, a) => acc + a.value, 0) / nums.length
      const maxSeen = Math.max(...nums.map((a) => a.value), q.kind === 'scale' ? 10 : 1)
      const unit =
        q.kind === 'number' && 'unit' in q.config && typeof (q.config as NumberQubitConfig).unit === 'string'
          ? (q.config as NumberQubitConfig).unit
          : undefined
      const key = `basic:qubit:${q.id}`
      cards.push(
        attachSavedMeta(
          key,
          {
            viewFocus: 'questions',
            categories: q.kind === 'scale' ? ['overview', 'ratings'] : ['overview', 'numbers'],
            title: q.title,
            subtitle: `${trinket.title} · ${nums.length} ${nums.length === 1 ? 'log' : 'logs'}`,
            summaryText: `Avg ${avg.toFixed(1)}${unit ? ` ${unit}` : ''}`,
            unit,
            points: nums.slice(-12).map((a) => ({
              label: shortDateLabel(a.date),
              value: a.value,
              date: a.date,
            })),
            maxVal: maxSeen,
          },
          { qubitId: q.id, kind: q.kind }
        )
      )
    } else if (q.kind === 'yesno') {
      const trEntries = entriesByTrinket.get(q.trinketId) ?? []
      if (trEntries.length === 0) continue
      const yesNoCfg = q.config as YesNoQubitConfig
      const noOnSaved = yesNoCfg?.noOnSavedDay !== false
      const answerByEntry = new Map(qAnswers.map((a) => [a.entryId, a.value]))
      let yesCount = 0
      let noCount = 0
      const dailyPoints: BasicChartPoint[] = []

      for (const ent of [...trEntries].sort((a, b) => a.date.localeCompare(b.date))) {
        const raw = answerByEntry.get(ent.id)
        if (raw === true) {
          yesCount += 1
          dailyPoints.push({ label: shortDateLabel(ent.date), value: 1, date: ent.date })
        } else if (raw === false || (raw == null && noOnSaved)) {
          noCount += 1
          dailyPoints.push({ label: shortDateLabel(ent.date), value: 0, date: ent.date })
        }
      }
      const total = yesCount + noCount
      if (total === 0) continue
      const pct = Math.round((yesCount / total) * 100)
      const key = `basic:qubit:${q.id}`
      cards.push(
        attachSavedMeta(
          key,
          {
            viewFocus: 'questions',
            categories: ['overview', 'habits'],
            title: q.title,
            subtitle: `${trinket.title} · ${yesCount}/${total} Yes`,
            summaryText: `${pct}% Yes`,
            points: dailyPoints.slice(-14),
            maxVal: 1,
          },
          { qubitId: q.id, kind: 'yesno' }
        )
      )
    } else if (q.kind === 'time') {
      const durations: Array<{ date: string; minutes: number }> = []
      for (const a of qAnswers) {
        if (a.value && typeof a.value === 'object' && !Array.isArray(a.value)) {
          const derived = deriveTimeValue(a.value as Record<string, unknown>)
          if (typeof derived.durationMin === 'number' && derived.durationMin > 0) {
            durations.push({ date: a.date, minutes: derived.durationMin })
          }
        }
      }
      if (durations.length === 0) continue
      durations.sort((a, b) => a.date.localeCompare(b.date))
      const avgMin = Math.round(
        durations.reduce((acc, d) => acc + d.minutes, 0) / durations.length
      )
      const key = `basic:qubit:${q.id}`
      cards.push(
        attachSavedMeta(
          key,
          {
            viewFocus: 'questions',
            categories: ['overview', 'time'],
            title: q.title,
            subtitle: `${trinket.title} · ${durations.length} sessions`,
            summaryText: `Avg ${avgMin}m`,
            unit: 'm',
            points: durations.slice(-12).map((d) => ({
              label: shortDateLabel(d.date),
              value: d.minutes,
              date: d.date,
            })),
            maxVal: Math.max(...durations.map((d) => d.minutes), 30),
          },
          { qubitId: q.id, kind: 'time' }
        )
      )
    }
  }

  // 3. Library usage cards
  const itemById = new Map(allItems.map((it) => [it.id, it]))
  const libCounts = new Map<string, Map<string, number>>()

  for (const ent of scopedEntries) {
    if (ent.label && 'itemId' in ent.label) {
      const tr = trinketById.get(ent.trinketId)
      const libId = tr?.label.mode === 'library' ? tr.label.libraryId : undefined
      if (libId) {
        const counts = libCounts.get(libId) ?? new Map<string, number>()
        counts.set(ent.label.itemId, (counts.get(ent.label.itemId) ?? 0) + 1)
        libCounts.set(libId, counts)
      }
    }
  }

  for (const q of qubits) {
    if (q.kind !== 'library' || q.deletedAt) continue
    const libId = (q.config as LibraryQubitConfig)?.libraryId
    if (!libId) continue
    const qAnswers = answersByQubit.get(q.id) ?? []
    const counts = libCounts.get(libId) ?? new Map<string, number>()
    for (const a of qAnswers) {
      if (Array.isArray(a.value)) {
        for (const id of a.value) {
          if (typeof id === 'string') {
            counts.set(id, (counts.get(id) ?? 0) + 1)
          }
        }
      }
    }
    if (counts.size > 0) libCounts.set(libId, counts)
  }

  for (const lib of libraries) {
    if (lib.deletedAt || lib.retired) continue
    const counts = libCounts.get(lib.id)
    if (!counts || counts.size === 0) continue
    const sorted = Array.from(counts.entries())
      .sort((a, b) => b[1] - a[1])
      .slice(0, 6)
    const maxCount = Math.max(...sorted.map(([, c]) => c), 1)
    const totalMentions = Array.from(counts.values()).reduce((a, b) => a + b, 0)
    const key = `basic:library:${lib.id}`
    cards.push(
      attachSavedMeta(
        key,
        {
          viewFocus: 'libraries',
          categories: ['libraries', 'overview'],
          title: lib.name,
          subtitle: `${sorted.length} top items · ${totalMentions} uses`,
          summaryText: `Top: ${itemById.get(sorted[0][0])?.name ?? sorted[0][0]}`,
          points: sorted.map(([itemId, cnt]) => ({
            label: itemById.get(itemId)?.name ?? itemId,
            value: cnt,
          })),
          maxVal: maxCount,
        },
        { libraryId: lib.id }
      )
    )
  }

  // Sort starred charts first, preserving discovery order
  cards.sort((a, b) => Number(b.starred) - Number(a.starred))

  const homeCards = cards
    .filter((c) => c.onHome)
    .sort((a, b) => (a.homeOrder ?? 999) - (b.homeOrder ?? 999))
    .slice(0, MAX_HOME_CHARTS)

  return { chapter: openChapter ?? null, startDate, endDate, cards, homeCards }
}

export async function toggleBasicChartStar(card: BasicDashboardCard): Promise<void> {
  await new SavedChartRepository().saveChart({
    id: card.savedChartId,
    kind: 'premade',
    title: card.title,
    spec: card.spec,
    starred: !card.starred,
    onHome: card.onHome,
    homeOrder: card.homeOrder,
  })
}

export async function toggleBasicChartPinHome(
  card: BasicDashboardCard
): Promise<{ ok: boolean; pinned: boolean; reason?: string }> {
  const repo = new SavedChartRepository()
  const currentlyPinned = await repo.getHomeCharts()
  const nextPin = !card.onHome

  if (nextPin && currentlyPinned.length >= MAX_HOME_CHARTS) {
    return {
      ok: false,
      pinned: false,
      reason: `Home allows up to ${MAX_HOME_CHARTS} pinned charts. Unpin one first.`,
    }
  }

  const nextOrder = nextPin
    ? Math.max(-1, ...currentlyPinned.map((c) => c.homeOrder ?? 0)) + 1
    : undefined

  await repo.saveChart({
    id: card.savedChartId,
    kind: 'premade',
    title: card.title,
    spec: card.spec,
    starred: card.starred,
    onHome: nextPin,
    homeOrder: nextOrder,
  })

  return { ok: true, pinned: nextPin }
}

export async function unpinBasicHomeChart(savedChartId: string): Promise<void> {
  const repo = new SavedChartRepository()
  const all = await repo.getHomeCharts()
  const match = all.find((c) => c.id === savedChartId)
  if (!match) return
  await repo.saveChart({
    id: match.id,
    kind: match.kind,
    title: match.title,
    spec: match.spec,
    starred: match.starred,
    onHome: false,
    homeOrder: undefined,
  })
}
