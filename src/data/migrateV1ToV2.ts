import {
  extractEntryAtFromAnswers,
  migrateLegacyTimeValue,
  parseHHMMToMinutes,
  type TimeAnchor,
  type TimeMigrationRule,
} from '../core/timeValue'
import { CURRENT_SCHEMA_VERSION, type Setting } from './types'

export interface DataV2MigrationSummary {
  jarsConverted: number
  trinketsCleaned: number
  qubitsCleaned: number
  timeAnswersMigrated: number
  timeRuleCounts: Record<string, number>
  unconvertibleTimeAnswers: number
  entriesAtPopulated: number
}

export interface MigrateV1ToV2Input {
  jars: Record<string, unknown>[]
  trinkets: Record<string, unknown>[]
  qubits: Record<string, unknown>[]
  entries: Record<string, unknown>[]
  answers: Record<string, unknown>[]
  settings: Setting[]
}

export interface MigrateV1ToV2Output {
  summary: DataV2MigrationSummary
  jars: Record<string, unknown>[]
  trinkets: Record<string, unknown>[]
  qubits: Record<string, unknown>[]
  entries: Record<string, unknown>[]
  answers: Record<string, unknown>[]
  changedJars: Record<string, unknown>[]
  changedTrinkets: Record<string, unknown>[]
  changedQubits: Record<string, unknown>[]
  changedEntries: Record<string, unknown>[]
  changedAnswers: Record<string, unknown>[]
  schemaSetting: Setting
}

/**
 * Pure v1 -> v2 record converter shared identically by Dexie `db.version(2)` upgrade
 * and Backup v5 -> v6 ZIP restore. Never throws and never leaves invalid TimeValues.
 */
export function migrateV1ToV2Records(input: MigrateV1ToV2Input): MigrateV1ToV2Output {
  const summary: DataV2MigrationSummary = {
    jarsConverted: 0,
    trinketsCleaned: 0,
    qubitsCleaned: 0,
    timeAnswersMigrated: 0,
    timeRuleCounts: {},
    unconvertibleTimeAnswers: 0,
    entriesAtPopulated: 0,
  }

  const dayStartsRow = input.settings.find((s) => s.key === 'day_starts_at')
  const dayStartsRaw = typeof dayStartsRow?.value === 'string' ? dayStartsRow.value : '03:00'
  const dayStartMin = parseHHMMToMinutes(dayStartsRaw) ?? 180
  const now = Date.now()

  // 1. Jars: defaultView -> layout ('tiles' | 'form')
  const changedJars: Record<string, unknown>[] = []
  const jars = input.jars.map((raw) => {
    const hasOld = 'defaultView' in raw
    const existingLayout = raw.layout
    if (!hasOld && (existingLayout === 'tiles' || existingLayout === 'form')) {
      return raw
    }
    const nextLayout =
      existingLayout === 'form' || (existingLayout === undefined && raw.defaultView === 'form')
        ? 'form'
        : 'tiles'
    const next: Record<string, unknown> = { ...raw, layout: nextLayout }
    delete next.defaultView
    changedJars.push(next)
    summary.jarsConverted++
    return next
  })

  // 2. Trinkets: drop legacy `color`
  const changedTrinkets: Record<string, unknown>[] = []
  const trinkets = input.trinkets.map((raw) => {
    if (!('color' in raw)) return raw
    const next = { ...raw }
    delete next.color
    changedTrinkets.push(next)
    summary.trinketsCleaned++
    return next
  })

  // 3. Time qubits: remember OLD default anchor 'startsOnDay' when unset, clean mode/accepts/snapMinutes
  const timeQubitAnchorById = new Map<string, TimeAnchor>()
  const changedQubits: Record<string, unknown>[] = []
  const qubits = input.qubits.map((raw) => {
    const qId = String(raw.id ?? '')
    if (raw.kind !== 'time') return raw
    const rawCfg =
      raw.config && typeof raw.config === 'object' && !Array.isArray(raw.config)
        ? (raw.config as Record<string, unknown>)
        : {}
    const storedAnchor: TimeAnchor | undefined =
      rawCfg.anchor === 'startsOnDay' || rawCfg.anchor === 'endsOnDay'
        ? rawCfg.anchor
        : undefined
    const effectiveOldAnchor: TimeAnchor = storedAnchor ?? 'startsOnDay'
    timeQubitAnchorById.set(qId, effectiveOldAnchor)

    const hasObsolete =
      rawCfg.mode !== undefined ||
      rawCfg.accepts !== undefined ||
      rawCfg.snapMinutes !== undefined ||
      storedAnchor === undefined
    if (!hasObsolete) return raw

    const cleanCfg: Record<string, unknown> = {
      anchor: effectiveOldAnchor,
      ...(rawCfg.tracking !== undefined ? { tracking: rawCfg.tracking } : {}),
    }
    const next = { ...raw, config: cleanCfg }
    changedQubits.push(next)
    summary.qubitsCleaned++
    return next
  })

  // 4. Time answers -> { start?, end?, durationMin? }
  const entryDateById = new Map<string, string>()
  for (const e of input.entries) {
    if (typeof e.id === 'string' && typeof e.date === 'string') {
      entryDateById.set(e.id, e.date)
    }
  }

  const bumpRule = (rule: TimeMigrationRule) => {
    summary.timeRuleCounts[rule] = (summary.timeRuleCounts[rule] ?? 0) + 1
  }

  const changedAnswers: Record<string, unknown>[] = []
  const liveTimeAnswersByEntryId = new Map<string, Array<{ value: unknown; deletedAt?: number }>>()

  const answers = input.answers.map((raw) => {
    const qId = String(raw.qubitId ?? '')
    if (raw.deletedAt || !timeQubitAnchorById.has(qId)) {
      return raw
    }
    const entryId = String(raw.entryId ?? '')
    const entryDate = entryDateById.get(entryId) ?? (typeof raw.date === 'string' ? raw.date : '')
    const anchor = timeQubitAnchorById.get(qId) ?? 'startsOnDay'
    const res = migrateLegacyTimeValue(raw.value, { entryDate, dayStartMin, anchor })
    bumpRule(res.rule)

    if (res.unconvertible || res.value === null) {
      summary.unconvertibleTimeAnswers++
      const softDeleted = { ...raw, deletedAt: now, updatedAt: now }
      changedAnswers.push(softDeleted)
      return softDeleted
    }

    let next = raw
    if (res.rule !== 'already_v2') {
      summary.timeAnswersMigrated++
      next = { ...raw, value: res.value }
      changedAnswers.push(next)
    }

    const bucket = liveTimeAnswersByEntryId.get(entryId) ?? []
    bucket.push({ value: next.value })
    liveTimeAnswersByEntryId.set(entryId, bucket)
    return next
  })

  // 5. Recompute `entries.at` from each entry's own migrated time answers
  const changedEntries: Record<string, unknown>[] = []
  const entries = input.entries.map((raw) => {
    if (raw.deletedAt) return raw
    const entryId = String(raw.id ?? '')
    const ownTimeAnswers = liveTimeAnswersByEntryId.get(entryId) ?? []
    const nextAt = extractEntryAtFromAnswers(ownTimeAnswers)
    const prevAt = typeof raw.at === 'string' ? raw.at : undefined

    if (nextAt !== undefined) {
      summary.entriesAtPopulated++
    }
    if (prevAt === nextAt) return raw

    const next = { ...raw }
    if (nextAt !== undefined) {
      next.at = nextAt
    } else {
      delete next.at
    }
    changedEntries.push(next)
    return next
  })

  return {
    summary,
    jars,
    trinkets,
    qubits,
    entries,
    answers,
    changedJars,
    changedTrinkets,
    changedQubits,
    changedEntries,
    changedAnswers,
    schemaSetting: { key: 'schemaVersion', value: CURRENT_SCHEMA_VERSION },
  }
}
