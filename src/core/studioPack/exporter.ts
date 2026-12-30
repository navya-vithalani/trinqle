import type { TrinqleDB } from '../../data/db'
import { db as defaultDb } from '../../data/db'
import {
  WORDS_LIBRARY_ID,
  type ChoiceOption,
  type ChoiceQubitConfig,
  type LibraryQubitConfig,
  type ShowWhenRule,
  type StudioImportFile,
  type StudioImportJar,
  type StudioImportLibrary,
  type StudioImportQubit,
  type StudioImportShowWhenRule,
  type StudioImportTrinket,
  type TimeQubitConfig,
} from '../../data/types'
import { getChoiceConfig } from '../choice'
import { isValidPartialDate } from '../partialDate'
import { isValidStudioKey, slugifyStudioKey } from '../studioKeys'

function serializeShowWhen(
  rule: ShowWhenRule | undefined,
  qubitKeyById: Map<string, string>,
  choiceOptionKeyByOptionId: Map<string, string>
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
    // Translate choice option references `{ qubitId: choiceQubitId, op: 'in', value: [optId] }` back to `"choiceKey__optionKey"`
    if (
      rule.answer.op === 'in' &&
      Array.isArray(rule.answer.value) &&
      rule.answer.value.length === 1 &&
      typeof rule.answer.value[0] === 'string' &&
      choiceOptionKeyByOptionId.has(rule.answer.value[0])
    ) {
      out.answer = {
        qubitKey: choiceOptionKeyByOptionId.get(rule.answer.value[0])!,
        op: 'eq',
        value: true,
      }
    } else {
      const qKey = qubitKeyById.get(rule.answer.qubitId)
      if (qKey) {
        out.answer = {
          qubitKey: qKey,
          op: rule.answer.op,
          value: rule.answer.value,
        }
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

  const libUpdates: Array<{ id: string; importKey: string }> = []
  const jarUpdates: Array<{ id: string; importKey: string }> = []
  const trinketUpdates: Array<{ id: string; importKey: string }> = []
  const qubitUpdates: Array<{ id: string; importKey: string; config?: ChoiceQubitConfig }> = []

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
      isValidStudioKey(lib.importKey) && !usedLibKeys.has(lib.importKey)
        ? (usedLibKeys.add(lib.importKey), lib.importKey)
        : slugifyStudioKey(lib.name, 'lib', usedLibKeys)
    if (lib.importKey !== key) {
      libUpdates.push({ id: lib.id, importKey: key })
    }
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
  const jarKeyById = new Map<string, string>()
  const trinketKeyById = new Map<string, string>()
  const qubitKeyById = new Map<string, string>()
  const choiceOptionKeyByOptionId = new Map<string, string>()
  const choiceOptionExportKeyByOptionId = new Map<string, string>()

  for (const jar of jars) {
    const key =
      isValidStudioKey(jar.importKey) && !usedJarKeys.has(jar.importKey)
        ? (usedJarKeys.add(jar.importKey), jar.importKey)
        : slugifyStudioKey(jar.importKey || jar.title, 'jar', usedJarKeys)
    if (jar.importKey !== key) {
      jarUpdates.push({ id: jar.id, importKey: key })
    }
    jarKeyById.set(jar.id, key)
  }

  for (const tr of trinkets) {
    const key =
      isValidStudioKey(tr.importKey) && !usedTrinketKeys.has(tr.importKey)
        ? (usedTrinketKeys.add(tr.importKey), tr.importKey)
        : slugifyStudioKey(tr.importKey || tr.title, 'trinket', usedTrinketKeys)
    if (tr.importKey !== key) {
      trinketUpdates.push({ id: tr.id, importKey: key })
    }
    trinketKeyById.set(tr.id, key)
  }

  for (const q of qubits) {
    const isChoice = q.kind === 'choice'
    const key =
      isValidStudioKey(q.importKey) &&
      !usedQubitKeys.has(q.importKey) &&
      (!isChoice || !q.importKey.includes('__'))
        ? (usedQubitKeys.add(q.importKey), q.importKey)
        : slugifyStudioKey(q.importKey || q.title, isChoice ? 'choice' : 'qubit', usedQubitKeys, isChoice)
    qubitKeyById.set(q.id, key)

    let updatedChoiceCfg: ChoiceQubitConfig | undefined
    if (isChoice) {
      const cfg = getChoiceConfig(q)!
      const usedOptKeys = new Set<string>()
      let optsChanged = false
      const nextOptions: ChoiceOption[] = cfg.options.map((opt) => {
        const optKey =
          isValidStudioKey(opt.importKey) && !opt.importKey.includes('__') && !usedOptKeys.has(opt.importKey)
            ? (usedOptKeys.add(opt.importKey), opt.importKey)
            : slugifyStudioKey(opt.title, 'option', usedOptKeys, true)
        if (opt.importKey !== optKey) optsChanged = true
        const expandedKey = `${key}__${optKey}`
        choiceOptionKeyByOptionId.set(opt.id, expandedKey)
        choiceOptionExportKeyByOptionId.set(opt.id, optKey)
        return { ...opt, importKey: optKey }
      })
      if (optsChanged) {
        updatedChoiceCfg = { ...cfg, options: nextOptions }
      }
    }

    if (q.importKey !== key || updatedChoiceCfg) {
      qubitUpdates.push({ id: q.id, importKey: key, ...(updatedChoiceCfg ? { config: updatedChoiceCfg } : {}) })
    }
  }

  // Persist generated importKeys back to DB so export -> Update import never duplicates hand-made items
  if (libUpdates.length > 0 || jarUpdates.length > 0 || trinketUpdates.length > 0 || qubitUpdates.length > 0) {
    const now = Date.now()
    await db.transaction('rw', [db.libraries, db.jars, db.trinkets, db.qubits], async () => {
      for (const u of libUpdates) await db.libraries.update(u.id, { importKey: u.importKey, updatedAt: now })
      for (const u of jarUpdates) await db.jars.update(u.id, { importKey: u.importKey, updatedAt: now })
      for (const u of trinketUpdates) await db.trinkets.update(u.id, { importKey: u.importKey, updatedAt: now })
      for (const u of qubitUpdates) {
        await db.qubits.update(u.id, {
          importKey: u.importKey,
          ...(u.config ? { config: u.config } : {}),
          updatedAt: now,
        })
      }
    })
  }

  const exportedJars: StudioImportJar[] = jars.map((jar) => {
    const jarKey = jarKeyById.get(jar.id)!
    const jarTrinkets = trinkets.filter((t) => t.jarId === jar.id)

    const exportedTrinkets: StudioImportTrinket[] = jarTrinkets
      .filter((tr) => tr.label.mode !== 'auto')
      .map((tr) => {
        const trQubits = qubits
          .filter((q) => q.trinketId === tr.id)
          .sort((a, b) => a.order - b.order)
        const exportedQubits: StudioImportQubit[] = trQubits.map((q) => {
          let cfg: Record<string, unknown> = { ...(q.config as Record<string, unknown>) }
          if (q.kind === 'choice') {
            const cCfg = getChoiceConfig(q)!
            cfg = {
              mode: cCfg.mode,
              display: cCfg.display,
              unansweredOnSavedDay: cCfg.unansweredOnSavedDay ?? 'no',
              options: cCfg.options
                .filter((opt) => !opt.retired)
                .map((opt) => ({
                  key: choiceOptionExportKeyByOptionId.get(opt.id) || 'option',
                  title: opt.title,
                })),
            }
          } else if (q.kind === 'library') {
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
            ...(q.showInCalendar !== undefined ? { showInCalendar: q.showInCalendar } : {}),
            ...(q.showOnCycle !== undefined ? { showOnCycle: q.showOnCycle } : {}),
            ...(q.showWhen
              ? { showWhen: serializeShowWhen(q.showWhen, qubitKeyById, choiceOptionKeyByOptionId) }
              : {}),
            config: cfg,
          }
        })

        const label =
          tr.label.mode === 'library'
            ? { mode: 'library' as const, libraryKey: libKeyById.get(tr.label.libraryId) || '' }
            : tr.label.mode === 'text'
              ? { mode: 'text' as const }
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
          children: tr.children
            .map((cid) => trinketKeyById.get(cid))
            .filter((k): k is string => Boolean(k)),
          ...(tr.showWhen
            ? { showWhen: serializeShowWhen(tr.showWhen, qubitKeyById, choiceOptionKeyByOptionId) }
            : {}),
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
      ...(jar.showWhen
        ? { showWhen: serializeShowWhen(jar.showWhen, qubitKeyById, choiceOptionKeyByOptionId) }
        : {}),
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
    },
    ...(aliases && Object.keys(aliases).length > 0 ? { aliases } : {}),
    libraries: exportedLibraries,
    jars: exportedJars,
    presets: [],
  }
}
