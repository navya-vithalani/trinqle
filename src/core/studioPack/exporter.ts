import type { TrinqleDB } from '../../data/db'
import { db as defaultDb } from '../../data/db'
import {
  WORDS_LIBRARY_ID,
  type LibraryQubitConfig,
  type Qubit,
  type ShowWhenRule,
  type StudioImportFile,
  type StudioImportJar,
  type StudioImportLibrary,
  type StudioImportQubit,
  type StudioImportShowWhenRule,
  type StudioImportTrinket,
  type TimeQubitConfig,
} from '../../data/types'
import { buildDisplayQubitItems, getChoiceMeta } from '../choiceGroup'
import { isValidPartialDate } from '../partialDate'

const KEY_RE = /^[A-Za-z0-9_-]{1,40}$/

function isValidStudioKey(k: string | undefined): k is string {
  return typeof k === 'string' && KEY_RE.test(k)
}

function slugifyKey(raw: string, fallbackPrefix: string, used: Set<string>, stripDoubleUnderscore = false): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const sanitized = stripDoubleUnderscore ? cleaned.replace(/_{2,}/g, '-') : cleaned
  const base = sanitized.slice(0, 34) || fallbackPrefix
  let cand = base
  let n = 2
  while (used.has(cand)) {
    const suffix = `-${n}`
    cand = `${base.slice(0, 40 - suffix.length)}${suffix}`
    n++
  }
  used.add(cand)
  return cand
}

function inferKnownGroupPrefix(members: Qubit[]): string | null {
  const importKeys = members
    .map((m) => m.importKey)
    .filter((k): k is string => typeof k === 'string' && k.length > 0)
  if (importKeys.length === 0) return null
  const firstIdx = importKeys[0].indexOf('__')
  if (firstIdx <= 0) return null
  const candidate = importKeys[0].slice(0, firstIdx)
  if (importKeys.every((k) => k.startsWith(`${candidate}__`))) {
    return candidate
  }
  return null
}

function serializeShowWhen(
  rule: ShowWhenRule | undefined,
  qubitKeyById: Map<string, string>
): StudioImportShowWhenRule | undefined {
  if (!rule) return undefined
  const out: StudioImportShowWhenRule = {}
  if (rule.weekdays) out.weekdays = [...rule.weekdays]
  if (rule.monthDays) out.monthDays = [...rule.monthDays]
  if (rule.chapterDay) out.chapterDay = { from: rule.chapterDay.from, days: [...rule.chapterDay.days] }
  if (rule.yearDate) out.yearDate = { ...rule.yearDate }
  if (rule.date) out.date = rule.date
  if (rule.cycleActive !== undefined) out.cycleActive = rule.cycleActive
  if (rule.timeWindow) out.timeWindow = { ...rule.timeWindow }
  if (rule.answer) {
    const qKey = qubitKeyById.get(rule.answer.qubitId)
    if (qKey) {
      out.answer = {
        qubitKey: qKey,
        op: rule.answer.op,
        value: rule.answer.value,
      }
    }
  }
  return Object.keys(out).length > 0 ? out : undefined
}

export async function exportStudioFile(
  db: TrinqleDB = defaultDb,
  meta?: StudioImportFile['meta']
): Promise<StudioImportFile> {
  const [allLibs, items, jars, trinkets, qubits, aliasesRow, dayStartsRow, revFromRow, revToRow, revAlwaysRow] =
    await Promise.all([
      db.libraries.filter((l) => !l.deletedAt && l.id !== WORDS_LIBRARY_ID).toArray(),
      db.items.filter((i) => !i.deletedAt && !i.retired).toArray(),
      db.jars.orderBy('order').filter((j) => !j.deletedAt && !j.validTo).toArray(),
      db.trinkets.orderBy('order').filter((t) => !t.deletedAt && !t.validTo).toArray(),
      db.qubits.orderBy('order').filter((q) => !q.deletedAt && !q.validTo).toArray(),
      db.settings.get('studio_aliases'),
      db.settings.get('day_starts_at'),
      db.settings.get('day_review_start'),
      db.settings.get('day_review_end'),
      db.settings.get('day_review_always_open'),
    ])

  const referencedLibIds = new Set<string>()
  for (const tr of trinkets) {
    if (tr.label.mode === 'library' && tr.label.libraryId) {
      referencedLibIds.add(tr.label.libraryId)
    }
  }
  for (const q of qubits) {
    if (q.kind === 'library') {
      const libId = (q.config as LibraryQubitConfig).libraryId
      if (libId) referencedLibIds.add(libId)
    }
  }
  const libs = allLibs.filter((l) => !l.retired || referencedLibIds.has(l.id))

  const usedLibKeys = new Set<string>()
  const libKeyById = new Map<string, string>()
  const itemsByLib = new Map<string, typeof items>()
  for (const it of items) {
    const arr = itemsByLib.get(it.libraryId) ?? []
    arr.push(it)
    itemsByLib.set(it.libraryId, arr)
  }

  const exportedLibraries: StudioImportLibrary[] = libs.map((lib) => {
    const key =
      lib.importKey && !usedLibKeys.has(lib.importKey)
        ? (usedLibKeys.add(lib.importKey), lib.importKey)
        : slugifyKey(lib.name, 'lib', usedLibKeys)
    libKeyById.set(lib.id, key)
    return {
      key,
      name: lib.name,
      color: lib.color,
      underline: lib.underline,
      autoTag: lib.autoTag,
      ...(lib.sinceOnEntryCreate !== undefined
        ? { sinceOnEntryCreate: lib.sinceOnEntryCreate }
        : {}),
      ...(lib.sinceOnManagerCreate !== undefined
        ? { sinceOnManagerCreate: lib.sinceOnManagerCreate }
        : {}),
      ...(lib.retired ? { retired: true } : {}),
      items: (itemsByLib.get(lib.id) ?? []).map((it) => ({
        name: it.name,
        aliases: [...(it.aliases ?? [])],
        ...(isValidPartialDate(it.since) ? { since: it.since } : {}),
      })),
    }
  })

  const usedJarKeys = new Set<string>()
  const usedTrinketKeys = new Set<string>()
  const usedQubitKeys = new Set<string>()
  const trinketKeyById = new Map<string, string>()
  const qubitKeyById = new Map<string, string>()

  for (const tr of trinkets) {
    const key =
      isValidStudioKey(tr.importKey) && !usedTrinketKeys.has(tr.importKey)
        ? (usedTrinketKeys.add(tr.importKey), tr.importKey)
        : slugifyKey(tr.importKey || tr.title, 'trinket', usedTrinketKeys)
    trinketKeyById.set(tr.id, key)
  }
  for (const q of qubits) {
    if (getChoiceMeta(q)) continue
    const key =
      isValidStudioKey(q.importKey) && !usedQubitKeys.has(q.importKey)
        ? (usedQubitKeys.add(q.importKey), q.importKey)
        : slugifyKey(q.importKey || q.title, 'qubit', usedQubitKeys)
    qubitKeyById.set(q.id, key)
  }

  // Group choice members by choice.groupId and strip known group key prefix cleanly (never splitting on __ blindly)
  const choiceGroupMembersById = new Map<string, Qubit[]>()
  for (const q of qubits) {
    const meta = getChoiceMeta(q)
    if (!meta) continue
    const arr = choiceGroupMembersById.get(meta.groupId) ?? []
    arr.push(q)
    choiceGroupMembersById.set(meta.groupId, arr)
  }
  const choiceGroupKeyById = new Map<string, string>()
  const choiceOptionKeyByQubitId = new Map<string, string>()
  for (const [groupId, members] of choiceGroupMembersById.entries()) {
    const firstMeta = getChoiceMeta(members[0])!
    const knownPrefix = inferKnownGroupPrefix(members)
    const groupKey =
      isValidStudioKey(knownPrefix ?? undefined) && !usedQubitKeys.has(knownPrefix!) && !knownPrefix!.includes('__')
        ? (usedQubitKeys.add(knownPrefix!), knownPrefix!)
        : slugifyKey(firstMeta.groupTitle, 'choice', usedQubitKeys, true)
    choiceGroupKeyById.set(groupId, groupKey)

    const usedOptionKeys = new Set<string>()
    const knownPrefixWithSep = `${groupKey}__`
    for (const member of members) {
      let optKey: string
      if (
        member.importKey &&
        member.importKey.startsWith(knownPrefixWithSep) &&
        !member.importKey.slice(knownPrefixWithSep.length).includes('__') &&
        isValidStudioKey(member.importKey.slice(knownPrefixWithSep.length))
      ) {
        const candidate = member.importKey.slice(knownPrefixWithSep.length)
        const candExpanded = `${groupKey}__${candidate}`
        if (!usedOptionKeys.has(candidate) && !usedQubitKeys.has(candExpanded)) {
          usedOptionKeys.add(candidate)
          optKey = candidate
        } else {
          do {
            optKey = slugifyKey(member.title, 'option', usedOptionKeys, true)
          } while (usedQubitKeys.has(`${groupKey}__${optKey}`))
        }
      } else {
        do {
          optKey = slugifyKey(member.title, 'option', usedOptionKeys, true)
        } while (usedQubitKeys.has(`${groupKey}__${optKey}`))
      }
      choiceOptionKeyByQubitId.set(member.id, optKey)
      const expandedKey = `${groupKey}__${optKey}`
      usedQubitKeys.add(expandedKey)
      qubitKeyById.set(member.id, expandedKey)
    }
  }

  const exportedJars: StudioImportJar[] = jars.map((jar) => {
    const jarKey =
      isValidStudioKey(jar.importKey) && !usedJarKeys.has(jar.importKey)
        ? (usedJarKeys.add(jar.importKey), jar.importKey)
        : slugifyKey(jar.importKey || jar.title, 'jar', usedJarKeys)
    const jarTrinkets = trinkets.filter((t) => t.jarId === jar.id)

    const exportedTrinkets: StudioImportTrinket[] = jarTrinkets
      .filter((tr) => tr.label.mode !== 'auto')
      .map((tr) => {
        const trQubits = qubits.filter((q) => q.trinketId === tr.id)
        const displayItems = buildDisplayQubitItems(trQubits)
        const exportedQubits: StudioImportQubit[] = displayItems.map((item) => {
          if (item.type === 'choiceGroup') {
            const first = item.options[0]
            const groupKey = choiceGroupKeyById.get(item.groupId) || 'choice'
            return {
              key: groupKey,
              title: item.meta.groupTitle,
              kind: 'choice',
              level: first.level,
              inherit: first.inherit,
              ...(first.showInCalendar !== undefined ? { showInCalendar: first.showInCalendar } : {}),
              ...(first.showOnCycle !== undefined ? { showOnCycle: first.showOnCycle } : {}),
              ...(first.showWhen ? { showWhen: serializeShowWhen(first.showWhen, qubitKeyById) } : {}),
              config: {
                mode: item.meta.mode,
                display: item.meta.display,
                unansweredOnSavedDay:
                  ((first.config as Record<string, unknown>).unansweredOnSavedDay as
                    | 'no'
                    | 'null'
                    | undefined) ??
                  ((first.config as Record<string, unknown>).noOnSavedDay === false ? 'null' : 'no'),
                options: item.options.map((m) => ({
                  key: choiceOptionKeyByQubitId.get(m.id) || 'option',
                  title: m.title,
                })),
              },
            }
          }
          const q = item.qubit
          let cfg: Record<string, unknown> = { ...(q.config as Record<string, unknown>) }
          if (q.kind === 'library') {
            const libId = (q.config as LibraryQubitConfig).libraryId
            delete cfg.libraryId
            cfg.libraryKey = libKeyById.get(libId) || ''
          } else if (q.kind === 'time') {
            const tCfg = q.config as TimeQubitConfig
            cfg = {
              anchor: tCfg.anchor === 'startsOnDay' ? 'startsOnDay' : 'endsOnDay',
              ...(tCfg.tracking !== undefined ? { tracking: tCfg.tracking } : {}),
            }
          }
          return {
            key: qubitKeyById.get(q.id)!,
            title: q.title,
            kind: q.kind,
            level: q.level,
            inherit: q.inherit,
            ...(q.showInCalendar !== undefined ? { showInCalendar: q.showInCalendar } : {}),
            ...(q.showOnCycle !== undefined ? { showOnCycle: q.showOnCycle } : {}),
            ...(q.showWhen ? { showWhen: serializeShowWhen(q.showWhen, qubitKeyById) } : {}),
            config: cfg,
          }
        })

        const label =
          tr.label.mode === 'library'
            ? { mode: 'library' as const, libraryKey: libKeyById.get(tr.label.libraryId) || '' }
            : tr.label.mode === 'text'
              ? { mode: 'text' as const }
              : { mode: 'none' as const }

        const rating =
          tr.rating.mode === 'scale'
            ? { mode: 'scale' as const, display: tr.rating.display }
            : { mode: 'none' as const }

        return {
          key: trinketKeyById.get(tr.id)!,
          title: tr.title,
          ...(tr.icon ? { icon: tr.icon } : {}),
          ...(tr.shape ? { shape: tr.shape } : {}),
          repeats: tr.repeats,
          ...(tr.pinToCapture ? { pinToCapture: true } : {}),
          ...(tr.suggestOnTag !== undefined ? { suggestOnTag: tr.suggestOnTag } : {}),
          ...(tr.tagLabel !== undefined ? { tagLabel: tr.tagLabel } : {}),
          label,
          rating,
          children: tr.children
            .map((cid) => trinketKeyById.get(cid))
            .filter((k): k is string => Boolean(k)),
          ...(tr.showWhen ? { showWhen: serializeShowWhen(tr.showWhen, qubitKeyById) } : {}),
          qubits: exportedQubits,
        }
      })

    return {
      key: jarKey,
      title: jar.title,
      ...(jar.description ? { description: jar.description } : {}),
      icon: jar.icon,
      color: jar.color,
      layout: jar.layout,
      ...(jar.showWhen ? { showWhen: serializeShowWhen(jar.showWhen, qubitKeyById) } : {}),
      trinkets: exportedTrinkets,
    }
  })

  const aliases =
    aliasesRow?.value && typeof aliasesRow.value === 'object'
      ? (aliasesRow.value as Record<string, string>)
      : undefined

  return {
    format: 'trinqle-studio',
    formatVersion: 2,
    meta: meta ?? { name: 'Exported Studio', description: 'Exported from Trinqle' },
    settings: {
      dayStartsAt: typeof dayStartsRow?.value === 'string' ? dayStartsRow.value : '03:00',
      dayReview: {
        from: typeof revFromRow?.value === 'string' ? revFromRow.value : '21:00',
        to: typeof revToRow?.value === 'string' ? revToRow.value : '03:00',
        alwaysOpen: Boolean(revAlwaysRow?.value),
      },
      capture: { videoMaxSeconds: 30 },
    },
    ...(aliases && Object.keys(aliases).length > 0 ? { aliases } : {}),
    libraries: exportedLibraries,
    jars: exportedJars,
    presets: [],
  }
}
