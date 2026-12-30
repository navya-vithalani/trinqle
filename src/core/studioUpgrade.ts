// TEMP(v3.0.0 -> v3.0.1): Entire module converts legacy v3.0.0 Studio structures
// (grouped yesno choice qubits, trinket/entry ratings, Qubit.inherit) to v3.0.1 format.
// Remove this file, its App.tsx startup call, its backupV5.ts restore call,
// `STUDIO_UPGRADE_V301_SETTING_KEY`, and the `before_schema_upgrade` snapshot usage
// once all devices and backups have upgraded past v3.0.0.
import { db as defaultDb, type TrinqleDB } from '../data/db'
import type {
  Answer,
  ChoiceOption,
  ChoiceQubitConfig,
  Entry,
  Qubit,
  ShowWhenRule,
  Trinket,
} from '../data/types'
import { generateUUIDv7 } from './ids'
import { createSafetySnapshot, defaultSnapshotsDb, type SnapshotsDB } from './snapshots'
import { isValidStudioKey, slugifyStudioKey } from './studioKeys'

export const STUDIO_UPGRADE_V301_SETTING_KEY = 'studio_upgrade_v301_done'

interface LegacyChoiceGroupMeta {
  groupId: string
  groupTitle: string
  mode?: string
  display?: string
}

interface LegacyQubit extends Record<string, unknown> {
  id: string
  trinketId: string
  kind: string
  title: string
  order: number
  level: 'core' | 'extra'
  config?: Record<string, unknown>
  inherit?: boolean
  showInCalendar?: boolean
  showOnCycle?: boolean
  showWhen?: ShowWhenRule
  importKey?: string
  validFrom: string
  validTo?: string | null
  activeIntervals?: Array<{ from: string; to?: string | null }>
  createdAt: number
  updatedAt: number
  deletedAt?: number
}

interface LegacyTrinket extends Record<string, unknown> {
  id: string
  rating?: unknown
}

interface LegacyEntry extends Record<string, unknown> {
  id: string
  rating?: unknown
}

function getLegacyChoiceMeta(q: LegacyQubit): LegacyChoiceGroupMeta | null {
  if (q.kind !== 'yesno') return null
  const cfg = q.config
  if (!cfg || typeof cfg !== 'object') return null
  const ch = (cfg as { choice?: unknown }).choice
  if (!ch || typeof ch !== 'object') return null
  const meta = ch as Partial<LegacyChoiceGroupMeta>
  if (typeof meta.groupId !== 'string' || !meta.groupId) return null
  return {
    groupId: meta.groupId,
    groupTitle: typeof meta.groupTitle === 'string' && meta.groupTitle.trim() ? meta.groupTitle : q.title,
    mode: meta.mode,
    display: meta.display,
  }
}

function inferGroupPrefix(members: LegacyQubit[]): string | null {
  const keys = members
    .map((m) => m.importKey)
    .filter((k): k is string => typeof k === 'string' && k.length > 0)
  if (keys.length === 0) return null
  const idx = keys[0].indexOf('__')
  if (idx <= 0) return null
  const candidate = keys[0].slice(0, idx)
  if (isValidStudioKey(candidate) && !candidate.includes('__') && keys.every((k) => k.startsWith(`${candidate}__`))) {
    return candidate
  }
  return null
}

function stripKey<T extends Record<string, unknown>>(obj: T, key: string): T {
  if (!(key in obj)) return obj
  const copy = { ...obj }
  delete copy[key]
  return copy
}

export interface StudioUpgradeTransformResult {
  changed: boolean
  convertedChoiceGroups: number
  strippedRatings: number
  strippedInherits: number
  qubits: Qubit[]
  trinkets: Trinket[]
  entries: Entry[]
  answers: Answer[]
  deletedQubitIds: string[]
  deletedAnswerIds: string[]
}

/**
 * Pure conversion applied both by the one-time DB upgrade on app open
 * and when restoring a v3.0.0 backup or snapshot:
 * 1. Converts grouped `yesno` choice qubits into single `kind: 'choice'` qubits
 *    (keeping each option's `id` equal to the old option qubit's `id` so facts/charts/showWhen stay valid).
 * 2. Rewrites `showWhen.answer` references pointing at converted option IDs to `{ qubitId: choiceQubitId, op: 'in', value: [optId] }`.
 * 3. Combines legacy `yesno` answers for converted groups into `string[]` option-ID arrays.
 * 4. Strips `Trinket.rating`, `Entry.rating`, and `Qubit.inherit`.
 */
export function convertLegacyStudioTablesV301(input: {
  qubits: unknown[]
  trinkets: unknown[]
  entries?: unknown[]
  answers?: unknown[]
}): StudioUpgradeTransformResult {
  const rawQubits = (input.qubits ?? []) as LegacyQubit[]
  const rawTrinkets = (input.trinkets ?? []) as LegacyTrinket[]
  const rawEntries = (input.entries ?? []) as LegacyEntry[]
  const rawAnswers = (input.answers ?? []) as Answer[]

  let changed = false
  let convertedChoiceGroups = 0
  let strippedRatings = 0
  let strippedInherits = 0

  // 1. Group legacy choice members by (trinketId, groupId) preserving order
  const groups = new Map<string, { meta: LegacyChoiceGroupMeta; members: LegacyQubit[] }>()
  for (const q of rawQubits) {
    const meta = getLegacyChoiceMeta(q)
    if (!meta) continue
    const key = `${q.trinketId}::${meta.groupId}`
    const existing = groups.get(key)
    if (existing) {
      existing.members.push(q)
    } else {
      groups.set(key, { meta, members: [q] })
    }
  }

  // Track mapping oldOptionQubitId -> { choiceQubitId, optionId }
  const oldOptionToChoice = new Map<string, { choiceQubitId: string; optionId: string }>()
  const deletedQubitIds: string[] = []
  const newChoiceQubitsByFirstId = new Map<string, Qubit>()
  const memberIdsToSkip = new Set<string>()
  const usedQubitKeys = new Set<string>(
    rawQubits
      .filter((q) => !getLegacyChoiceMeta(q) && typeof q.importKey === 'string')
      .map((q) => q.importKey!)
  )

  for (const { meta, members } of groups.values()) {
    changed = true
    convertedChoiceGroups++
    const sorted = [...members].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
    const first = sorted[0]
    const choiceQubitId = first.id
    const prefix = inferGroupPrefix(sorted)
    const choiceImportKey =
      prefix && !usedQubitKeys.has(prefix)
        ? (usedQubitKeys.add(prefix), prefix)
        : undefined

    const usedOptKeys = new Set<string>()
    const options: ChoiceOption[] = sorted.map((m) => {
      let optKey: string | undefined
      if (prefix && m.importKey && m.importKey.startsWith(`${prefix}__`)) {
        const rest = m.importKey.slice(prefix.length + 2)
        if (isValidStudioKey(rest) && !rest.includes('__') && !usedOptKeys.has(rest)) {
          optKey = rest
          usedOptKeys.add(rest)
        }
      }
      if (!optKey) {
        optKey = slugifyStudioKey(m.title, 'opt', usedOptKeys, true)
      }
      oldOptionToChoice.set(m.id, { choiceQubitId, optionId: m.id })
      if (m.id !== first.id) {
        memberIdsToSkip.add(m.id)
        deletedQubitIds.push(m.id)
      }
      return {
        id: m.id,
        title: m.title,
        importKey: optKey,
        ...(m.validTo ? { retired: true } : {}),
      }
    })

    const firstCfg = first.config ?? {}
    const unanswered: 'no' | 'null' =
      firstCfg.unansweredOnSavedDay === 'null' || firstCfg.noOnSavedDay === false ? 'null' : 'no'
    const config: ChoiceQubitConfig = {
      mode: meta.mode === 'multi' ? 'multi' : 'single',
      display: meta.display === 'dropdown' ? 'dropdown' : 'buttons',
      options,
      unansweredOnSavedDay: unanswered,
    }

    const anyMemberActive = sorted.some((m) => !m.validTo)
    let mergedIntervals = first.activeIntervals
    if (anyMemberActive && Array.isArray(mergedIntervals) && mergedIntervals.length > 0) {
      const hasOpenInterval = mergedIntervals.some((iv) => !iv.to)
      if (!hasOpenInterval) {
        const activeFrom =
          sorted.find((m) => !m.validTo)?.validFrom || first.validFrom
        mergedIntervals = [...mergedIntervals, { from: activeFrom, to: null }]
      }
    }

    const base: Record<string, unknown> = {
      ...stripKey(first, 'inherit'),
      id: choiceQubitId,
      kind: 'choice',
      title: meta.groupTitle,
      config,
      ...(choiceImportKey ? { importKey: choiceImportKey } : {}),
      validTo: anyMemberActive ? null : first.validTo ?? null,
      ...(mergedIntervals ? { activeIntervals: mergedIntervals } : {}),
      updatedAt: Math.max(...sorted.map((m) => m.updatedAt || 0), first.updatedAt || Date.now()),
    }
    if ('inherit' in first) strippedInherits++
    newChoiceQubitsByFirstId.set(first.id, base as unknown as Qubit)
  }

  const rewriteShowWhen = (rule: ShowWhenRule | undefined): ShowWhenRule | undefined => {
    if (!rule?.answer) return rule
    const mapped = oldOptionToChoice.get(rule.answer.qubitId)
    if (!mapped) return rule
    changed = true
    return {
      ...rule,
      answer: {
        qubitId: mapped.choiceQubitId,
        op: 'in',
        value: [mapped.optionId],
      },
    }
  }

  const outQubits: Qubit[] = []
  for (const q of rawQubits) {
    if (memberIdsToSkip.has(q.id)) continue
    const replaced = newChoiceQubitsByFirstId.get(q.id)
    if (replaced) {
      outQubits.push({
        ...replaced,
        ...(replaced.showWhen ? { showWhen: rewriteShowWhen(replaced.showWhen) } : {}),
      })
      continue
    }
    let next: LegacyQubit = q
    if ('inherit' in next) {
      next = stripKey(next, 'inherit')
      strippedInherits++
      changed = true
    }
    if (next.showWhen?.answer && oldOptionToChoice.has(next.showWhen.answer.qubitId)) {
      next = { ...next, showWhen: rewriteShowWhen(next.showWhen) }
    }
    outQubits.push(next as unknown as Qubit)
  }

  const outTrinkets: Trinket[] = rawTrinkets.map((t) => {
    let next: LegacyTrinket = t
    if ('rating' in next) {
      next = stripKey(next, 'rating')
      strippedRatings++
      changed = true
    }
    const sw = next.showWhen as ShowWhenRule | undefined
    if (sw?.answer && oldOptionToChoice.has(sw.answer.qubitId)) {
      next = { ...next, showWhen: rewriteShowWhen(sw) }
    }
    return next as unknown as Trinket
  })

  const outEntries: Entry[] = rawEntries.map((e) => {
    if ('rating' in e) {
      strippedRatings++
      changed = true
      return stripKey(e, 'rating') as unknown as Entry
    }
    return e as unknown as Entry
  })

  // Merge legacy yesno answers for converted choice groups into single `string[]` Answer records
  const outAnswers: Answer[] = []
  const deletedAnswerIds: string[] = []
  const choiceAnswersByEntry = new Map<
    string,
    { base: Answer; hasLiveSource: boolean; selectedIds: string[]; sourceIds: string[] }
  >()

  for (const ans of rawAnswers) {
    const mapped = oldOptionToChoice.get(ans.qubitId)
    if (!mapped) {
      outAnswers.push(ans)
      continue
    }
    changed = true
    const key = `${ans.entryId}::${mapped.choiceQubitId}`
    let bucket = choiceAnswersByEntry.get(key)
    const isLive = !ans.deletedAt
    if (!bucket) {
      bucket = {
        base: {
          ...ans,
          id: ans.qubitId === mapped.choiceQubitId ? ans.id : generateUUIDv7(ans.createdAt || Date.now()),
          qubitId: mapped.choiceQubitId,
          value: [],
        },
        hasLiveSource: isLive,
        selectedIds: [],
        sourceIds: [],
      }
      choiceAnswersByEntry.set(key, bucket)
    } else {
      if (ans.qubitId === mapped.choiceQubitId) {
        bucket.base = { ...ans, qubitId: mapped.choiceQubitId, value: [] }
        bucket.hasLiveSource = bucket.hasLiveSource || isLive
      } else if (isLive && !bucket.hasLiveSource) {
        const keepId = bucket.base.id
        bucket.base = { ...ans, id: keepId, qubitId: mapped.choiceQubitId, value: [] }
        bucket.hasLiveSource = true
      }
    }
    bucket.sourceIds.push(ans.id)
    if (isLive && ans.value === true && !bucket.selectedIds.includes(mapped.optionId)) {
      bucket.selectedIds.push(mapped.optionId)
    }
  }

  for (const bucket of choiceAnswersByEntry.values()) {
    const updatedId = bucket.base.id
    for (const srcId of bucket.sourceIds) {
      if (srcId !== updatedId && !deletedAnswerIds.includes(srcId)) {
        deletedAnswerIds.push(srcId)
      }
    }
    const cleanBase: Answer = { ...bucket.base }
    if (bucket.hasLiveSource || bucket.selectedIds.length > 0) {
      delete cleanBase.deletedAt
    }
    outAnswers.push({
      ...cleanBase,
      value: bucket.selectedIds.length > 0 ? bucket.selectedIds : null,
      updatedAt: Date.now(),
    })
  }

  return {
    changed,
    convertedChoiceGroups,
    strippedRatings,
    strippedInherits,
    qubits: outQubits,
    trinkets: outTrinkets,
    entries: outEntries,
    answers: outAnswers,
    deletedQubitIds,
    deletedAnswerIds: Array.from(new Set(deletedAnswerIds)),
  }
}

export function needsLegacyStudioUpgradeV301(input: {
  qubits: unknown[]
  trinkets: unknown[]
  entries?: unknown[]
}): boolean {
  const hasChoiceGroup = (input.qubits as LegacyQubit[]).some((q) => Boolean(getLegacyChoiceMeta(q)))
  if (hasChoiceGroup) return true
  const hasInherit = (input.qubits as LegacyQubit[]).some((q) => 'inherit' in q)
  if (hasInherit) return true
  const hasTrinketRating = (input.trinkets as LegacyTrinket[]).some((t) => 'rating' in t)
  if (hasTrinketRating) return true
  const hasEntryRating = ((input.entries ?? []) as LegacyEntry[]).some((e) => 'rating' in e)
  return hasEntryRating
}

/**
 * Runs the one-time v3.0.1 Studio upgrade on the live DB.
 * Takes a `before_schema_upgrade` safety snapshot BEFORE mutating any table.
 */
export async function runOneTimeStudioUpgradeV301(
  db: TrinqleDB = defaultDb,
  options: { snapshotsDb?: SnapshotsDB; skipSnapshot?: boolean } = {}
): Promise<{ upgraded: boolean; convertedChoiceGroups: number; strippedRatings: number; strippedInherits: number }> {
  const doneRow = await db.settings.get(STUDIO_UPGRADE_V301_SETTING_KEY)
  if (doneRow?.value === true) {
    return { upgraded: false, convertedChoiceGroups: 0, strippedRatings: 0, strippedInherits: 0 }
  }

  const [qubits, trinkets, entries, answers] = await Promise.all([
    db.qubits.toArray(),
    db.trinkets.toArray(),
    db.entries.toArray(),
    db.answers.toArray(),
  ])

  if (!needsLegacyStudioUpgradeV301({ qubits, trinkets, entries })) {
    await db.settings.put({ key: STUDIO_UPGRADE_V301_SETTING_KEY, value: true })
    return { upgraded: false, convertedChoiceGroups: 0, strippedRatings: 0, strippedInherits: 0 }
  }

  if (!options.skipSnapshot) {
    await createSafetySnapshot('before_schema_upgrade', 'Before v3.0.1 Studio upgrade', {
      db,
      snapshotsDb: options.snapshotsDb ?? defaultSnapshotsDb,
    })
  }

  const result = convertLegacyStudioTablesV301({ qubits, trinkets, entries, answers })

  await db.transaction(
    'rw',
    [db.qubits, db.trinkets, db.entries, db.answers, db.settings],
    async () => {
      db.bypassClosedGuardForCurrentTx()
      if (result.deletedQubitIds.length > 0) {
        await db.qubits.bulkDelete(result.deletedQubitIds)
      }
      if (result.qubits.length > 0) {
        await db.qubits.bulkPut(result.qubits)
      }
      if (result.trinkets.length > 0) {
        await db.trinkets.bulkPut(result.trinkets)
      }
      if (result.entries.length > 0) {
        await db.entries.bulkPut(result.entries)
      }
      if (result.deletedAnswerIds.length > 0) {
        await db.answers.bulkDelete(result.deletedAnswerIds)
      }
      if (result.answers.length > 0) {
        await db.answers.bulkPut(result.answers)
      }
      await db.settings.put({ key: STUDIO_UPGRADE_V301_SETTING_KEY, value: true })
    }
  )

  return {
    upgraded: result.changed,
    convertedChoiceGroups: result.convertedChoiceGroups,
    strippedRatings: result.strippedRatings,
    strippedInherits: result.strippedInherits,
  }
}
