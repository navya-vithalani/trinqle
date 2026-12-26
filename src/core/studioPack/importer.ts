import type { TrinqleDB } from '../../data/db'
import { db as defaultDb } from '../../data/db'
import {
  MAX_PINNED_CAPTURE_TRINKETS,
  type ChoiceGroupMeta,
  type Jar,
  type JarLayout,
  type Library,
  LibraryQubitConfig,
  NumberAggregate,
  NumberQubitConfig,
  Qubit,
  QubitConfig,
  ShowWhenRule,
  StudioImportFile,
  StudioImportJar,
  StudioImportShowWhenRule,
  Trinket,
  TrinketLabelConfig,
  TrinketRatingConfig,
  type YesNoQubitConfig,
} from '../../data/types'
import { generateUUIDv7 } from '../ids'
import { logicalDateFromBoundary } from '../logicalDay'
import { loadAppSettings } from '../settings'
import { LIMITS, clampText } from '../limits'
import { normalizePartialDate } from '../partialDate'
import { normalizeScaleDisplay } from '../triangles'
import { FactsRepository } from '../../data/repositories/FactsRepository'
import { SearchIndexRepository } from '../../data/repositories/SearchIndexRepository'
import { applyPendingStudioPresets } from '../studioPresets'
import { validateStudioImportFile, type StudioValidationIssue } from './validator'

export type StudioImportMode = 'add' | 'update'

export interface StudioImportPreview {
  valid: boolean
  errors: StudioValidationIssue[]
  warnings: StudioValidationIssue[]
  counts: {
    librariesAdded: number
    librariesUpdated: number
    itemsAdded: number
    jarsAdded: number
    jarsUpdated: number
    trinketsAdded: number
    trinketsUpdated: number
    qubitsAdded: number
    qubitsUpdated: number
    qubitsRejected: number
  }
  qubitErrors: StudioValidationIssue[]
}

export interface StudioImportResult {
  success: boolean
  errors: StudioValidationIssue[]
  qubitErrors: StudioValidationIssue[]
  counts: StudioImportPreview['counts']
}

function normalizeJarLayout(
  jarSpec: Pick<StudioImportJar, 'layout' | 'defaultView'>,
  fallback: JarLayout = 'tiles'
): JarLayout {
  if (jarSpec.layout === 'tiles' || jarSpec.layout === 'form') return jarSpec.layout
  if (jarSpec.defaultView === 'form') return 'form'
  if (jarSpec.defaultView === 'icons') return 'tiles'
  return fallback
}

interface ParsedChoiceOptionSpec {
  optionKey: string
  expandedKey: string
  title: string
}

interface ParsedChoiceQubitSpec {
  groupTitle: string
  mode: ChoiceGroupMeta['mode']
  display: ChoiceGroupMeta['display']
  options: ParsedChoiceOptionSpec[]
}

function parseChoiceQubitSpec(qSpec: {
  key: string
  title: string
  config?: Record<string, unknown>
}): ParsedChoiceQubitSpec {
  const cfg = qSpec.config ?? {}
  const mode: ChoiceGroupMeta['mode'] = cfg.mode === 'multi' ? 'multi' : 'single'
  const rawOptions = Array.isArray(cfg.options) ? cfg.options : []
  const options: ParsedChoiceOptionSpec[] = rawOptions
    .filter(
      (opt): opt is { key: string; title: string } =>
        Boolean(opt) &&
        typeof opt === 'object' &&
        typeof (opt as { key?: unknown }).key === 'string' &&
        typeof (opt as { title?: unknown }).title === 'string'
    )
    .map((opt) => ({
      optionKey: opt.key,
      expandedKey: `${qSpec.key}__${opt.key}`,
      title: opt.title,
    }))
  return {
    groupTitle: qSpec.title,
    mode,
    display: 'row',
    options,
  }
}

function normalizeNumberAggregate(raw: unknown): NumberAggregate | undefined {
  if (raw === 'mean' || raw === 'avg') return 'avg'
  if (raw === 'sum' || raw === 'last') return raw
  return undefined
}

function normalizeQubitKind(rawKind: string): Qubit['kind'] {
  if (rawKind === 'photo' || rawKind === 'video') return 'media'
  return rawKind as Qubit['kind']
}

function mapQubitConfig(
  rawKind: string,
  rawConfig: Record<string, unknown> | undefined,
  libraryIdByKey: Map<string, string>,
  formatVersion = 1
): QubitConfig {
  const kind = normalizeQubitKind(rawKind)
  const cfg = { ...(rawConfig ?? {}) }
  if (kind === 'library') {
    const key = typeof cfg.libraryKey === 'string' ? cfg.libraryKey : ''
    const resolvedId = libraryIdByKey.get(key) || (typeof cfg.libraryId === 'string' ? cfg.libraryId : '')
    delete cfg.libraryKey
    return {
      ...cfg,
      libraryId: resolvedId,
      multi: Boolean(cfg.multi),
      creatable: cfg.creatable !== false,
    }
  }
  if (kind === 'yesno') {
    const rawUnanswered = cfg.unansweredOnSavedDay
    if (rawUnanswered === 'null' || rawUnanswered === 'no' || rawUnanswered === 'yes') {
      return {
        ...cfg,
        unansweredOnSavedDay: rawUnanswered,
        noOnSavedDay: rawUnanswered !== 'null',
      }
    }
    const noDefault = cfg.noOnSavedDay !== false
    return {
      ...cfg,
      unansweredOnSavedDay: noDefault ? 'no' : 'null',
      noOnSavedDay: noDefault,
    }
  }
  if (kind === 'scale') {
    return {
      ...cfg,
      display: normalizeScaleDisplay(typeof cfg.display === 'string' ? cfg.display : undefined),
    }
  }
  if (kind === 'number') {
    const agg = normalizeNumberAggregate(cfg.aggregate)
    return {
      ...cfg,
      ...(agg ? { aggregate: agg } : {}),
    }
  }
  if (kind === 'time') {
    const out: Record<string, unknown> = {
      anchor:
        cfg.anchor === 'startsOnDay' || cfg.anchor === 'endsOnDay'
          ? cfg.anchor
          : formatVersion >= 2
            ? 'endsOnDay'
            : 'startsOnDay',
    }
    if (cfg.tracking !== undefined) out.tracking = cfg.tracking
    return out
  }
  if (kind === 'media') {
    const inferredAllows =
      rawKind === 'photo'
        ? 'photo'
        : rawKind === 'video'
          ? 'video'
          : cfg.allows === 'photo' || cfg.allows === 'video' || cfg.allows === 'both'
            ? cfg.allows
            : 'both'
    const rawMax = typeof cfg.maxSeconds === 'number' ? cfg.maxSeconds : 30
    return {
      ...cfg,
      allows: inferredAllows,
      maxSeconds: Math.min(30, Math.max(1, rawMax)),
    }
  }
  if (kind === 'voice') {
    const rawMax = typeof cfg.maxSeconds === 'number' ? cfg.maxSeconds : 300
    return {
      ...cfg,
      maxSeconds: Math.max(1, rawMax),
    }
  }
  return cfg
}

function resolveShowWhen(
  rule: StudioImportShowWhenRule | undefined,
  qubitIdByKey: Map<string, string>
): ShowWhenRule | undefined {
  if (!rule) return undefined
  const out: ShowWhenRule = {}
  if (rule.weekdays) out.weekdays = [...rule.weekdays]
  if (rule.monthDays) out.monthDays = [...rule.monthDays]
  if (rule.chapterDay) out.chapterDay = { from: rule.chapterDay.from, days: [...rule.chapterDay.days] }
  if (rule.yearDate) out.yearDate = { ...rule.yearDate }
  if (rule.date) out.date = rule.date
  if (rule.cycleActive !== undefined) out.cycleActive = rule.cycleActive
  if (rule.timeWindow) out.timeWindow = { ...rule.timeWindow }
  if (rule.answer) {
    const resolvedQubitId = qubitIdByKey.get(rule.answer.qubitKey)
    if (resolvedQubitId) {
      out.answer = {
        qubitId: resolvedQubitId,
        op: rule.answer.op,
        value: rule.answer.value,
      }
    }
  }
  return Object.keys(out).length > 0 ? out : undefined
}

function checkQubitUpdateCompatibility(
  existing: Qubit,
  incomingKind: Qubit['kind'],
  incomingConfig: QubitConfig,
  path: string
): StudioValidationIssue | null {
  if (existing.kind !== incomingKind) {
    return {
      path,
      message: `Cannot change kind of qubit "${existing.title}" (${existing.kind} -> ${incomingKind})`,
    }
  }
  if (existing.kind === 'library') {
    const oldLib = (existing.config as LibraryQubitConfig).libraryId
    const newLib = (incomingConfig as LibraryQubitConfig).libraryId
    if (oldLib && newLib && oldLib !== newLib) {
      return {
        path,
        message: `Cannot change library of qubit "${existing.title}"`,
      }
    }
  }
  if (existing.kind === 'number') {
    const oldUnit = ((existing.config as NumberQubitConfig).unit || '').trim()
    const newUnit = ((incomingConfig as NumberQubitConfig).unit || '').trim()
    if (oldUnit !== newUnit) {
      return {
        path,
        message: `Cannot change unit of qubit "${existing.title}" (${oldUnit || 'none'} -> ${newUnit || 'none'})`,
      }
    }
  }
  return null
}

async function loadExistingByImportKey(db: TrinqleDB) {
  const [libs, items, jars, trinkets, qubits] = await Promise.all([
    db.libraries.filter((l) => !l.deletedAt).toArray(),
    db.items.filter((i) => !i.deletedAt).toArray(),
    db.jars.filter((j) => !j.deletedAt).toArray(),
    db.trinkets.filter((t) => !t.deletedAt).toArray(),
    db.qubits.filter((q) => !q.deletedAt).toArray(),
  ])

  return {
    libByKey: new Map(libs.filter((l) => l.importKey).map((l) => [l.importKey!, l])),
    itemsByLibId: items.reduce((map, it) => {
      const list = map.get(it.libraryId) ?? []
      list.push(it)
      map.set(it.libraryId, list)
      return map
    }, new Map<string, typeof items>()),
    jarByKey: new Map(jars.filter((j) => j.importKey).map((j) => [j.importKey!, j])),
    trinketByKey: new Map(trinkets.filter((t) => t.importKey).map((t) => [t.importKey!, t])),
    qubitByKey: new Map(qubits.filter((q) => q.importKey).map((q) => [q.importKey!, q])),
    allTrinkets: trinkets,
    allQubits: qubits,
    maxJarOrder: jars.reduce((m, j) => Math.max(m, j.order), 0),
  }
}

export async function previewStudioImport(
  raw: unknown,
  mode: StudioImportMode,
  db: TrinqleDB = defaultDb
): Promise<StudioImportPreview> {
  const validation = validateStudioImportFile(raw)
  const counts: StudioImportPreview['counts'] = {
    librariesAdded: 0,
    librariesUpdated: 0,
    itemsAdded: 0,
    jarsAdded: 0,
    jarsUpdated: 0,
    trinketsAdded: 0,
    trinketsUpdated: 0,
    qubitsAdded: 0,
    qubitsUpdated: 0,
    qubitsRejected: 0,
  }
  const qubitErrors: StudioValidationIssue[] = []

  if (!validation.valid) {
    return {
      valid: false,
      errors: validation.errors,
      warnings: validation.warnings,
      counts,
      qubitErrors,
    }
  }

  const file = raw as StudioImportFile
  const existing = await loadExistingByImportKey(db)
  const libIdByKey = new Map<string, string>()

  for (const lib of file.libraries ?? []) {
    const match = existing.libByKey.get(lib.key)
    if (match) {
      libIdByKey.set(lib.key, match.id)
      if (mode === 'update') counts.librariesUpdated++
      const existingItems = existing.itemsByLibId.get(match.id) ?? []
      const existingNames = new Set(existingItems.map((i) => i.name.trim().toLowerCase()))
      for (const it of lib.items ?? []) {
        if (!existingNames.has(it.name.trim().toLowerCase())) {
          counts.itemsAdded++
        }
      }
    } else {
      libIdByKey.set(lib.key, `preview_${lib.key}`)
      counts.librariesAdded++
      counts.itemsAdded += (lib.items ?? []).length
    }
  }

  (file.jars ?? []).forEach((jar, jIdx) => {
    const jMatch = existing.jarByKey.get(jar.key)
    if (jMatch) {
      if (mode === 'update') counts.jarsUpdated++
    } else {
      counts.jarsAdded++
    }

    jar.trinkets.forEach((tr, tIdx) => {
      const tMatch = existing.trinketByKey.get(tr.key)
      if (tMatch) {
        if (mode === 'update') counts.trinketsUpdated++
      } else {
        counts.trinketsAdded++
      }

      tr.qubits.forEach((q, qIdx) => {
        if (q.kind === 'choice') {
          const parsedChoice = parseChoiceQubitSpec(q)
          parsedChoice.options.forEach((opt) => {
            const qMatch = existing.qubitByKey.get(opt.expandedKey)
            if (!qMatch) {
              counts.qubitsAdded++
            } else if (mode === 'update') {
              const err = checkQubitUpdateCompatibility(
                qMatch,
                'yesno',
                { noOnSavedDay: true },
                `$.jars[${jIdx}].trinkets[${tIdx}].qubits[${qIdx}].options.${opt.optionKey}`
              )
              if (err) {
                counts.qubitsRejected++
                qubitErrors.push(err)
              } else {
                counts.qubitsUpdated++
              }
            }
          })
          return
        }
        const qMatch = existing.qubitByKey.get(q.key)
        if (!qMatch) {
          counts.qubitsAdded++
        } else if (mode === 'update') {
          const mappedCfg = mapQubitConfig(q.kind, q.config, libIdByKey, file.formatVersion ?? 1)
          const err = checkQubitUpdateCompatibility(
            qMatch,
            normalizeQubitKind(q.kind),
            mappedCfg,
            `$.jars[${jIdx}].trinkets[${tIdx}].qubits[${qIdx}]`
          )
          if (err) {
            counts.qubitsRejected++
            qubitErrors.push(err)
          } else {
            counts.qubitsUpdated++
          }
        }
      })
    })
  })

  // Enforce global MAX_PINNED_CAPTURE_TRINKETS across existing + incoming trinkets
  const finalPinnedIds = new Set<string>(
    existing.allTrinkets
      .filter((t) => !t.validTo && t.pinToCapture)
      .map((t) => t.id)
  )
  for (const jarSpec of file.jars ?? []) {
    const isForm = normalizeJarLayout(jarSpec, existing.jarByKey.get(jarSpec.key)?.layout ?? 'tiles') === 'form'
    for (const trSpec of jarSpec.trinkets) {
      const existingTr = existing.trinketByKey.get(trSpec.key)
      const nextPin = isForm ? false : Boolean(trSpec.pinToCapture)
      if (existingTr) {
        if (mode === 'update' && !existingTr.validTo) {
          if (nextPin) finalPinnedIds.add(existingTr.id)
          else finalPinnedIds.delete(existingTr.id)
        }
      } else if (nextPin) {
        finalPinnedIds.add(`new:${trSpec.key}`)
      }
    }
  }
  if (finalPinnedIds.size > MAX_PINNED_CAPTURE_TRINKETS) {
    return {
      valid: false,
      errors: [
        ...validation.errors,
        {
          path: '$.jars',
          message: `Exceeds limit of ${MAX_PINNED_CAPTURE_TRINKETS} Quick Capture trinkets across Studio (${finalPinnedIds.size} total)`,
        },
      ],
      warnings: validation.warnings,
      counts,
      qubitErrors,
    }
  }

  return {
    valid: true,
    errors: validation.errors,
    warnings: validation.warnings,
    counts,
    qubitErrors,
  }
}

export async function importStudioFile(
  raw: unknown,
  options: { mode: StudioImportMode; effectiveDate?: string; applySettings?: boolean },
  db: TrinqleDB = defaultDb
): Promise<StudioImportResult> {
  const preview = await previewStudioImport(raw, options.mode, db)
  if (!preview.valid) {
    return {
      success: false,
      errors: preview.errors,
      qubitErrors: preview.qubitErrors,
      counts: preview.counts,
    }
  }

  const file = raw as StudioImportFile
  const mode = options.mode
  let effectiveDate = options.effectiveDate
  if (!effectiveDate) {
    const curSettings = await loadAppSettings(db).catch(() => null)
    effectiveDate = logicalDateFromBoundary(new Date(), curSettings?.dayStartsAt ?? '03:00')
  }
  const now = Date.now()

  await db.transaction(
    'rw',
    [db.libraries, db.items, db.jars, db.trinkets, db.qubits, db.drafts, db.settings],
    async () => {
      const existing = await loadExistingByImportKey(db)
      const libIdByKey = new Map<string, string>()

      // 1. Libraries & items
      for (const libSpec of file.libraries ?? []) {
        const matchedLib = existing.libByKey.get(libSpec.key)
        let libId: string
        if (matchedLib) {
          libId = matchedLib.id
          if (mode === 'update') {
            const updatedLib: Library = {
              ...matchedLib,
              name: clampText(libSpec.name.trim(), LIMITS.LIBRARY_NAME),
              color: libSpec.color,
              underline: libSpec.underline,
              autoTag: libSpec.autoTag ?? matchedLib.autoTag,
              ...(libSpec.sinceOnEntryCreate !== undefined
                ? { sinceOnEntryCreate: libSpec.sinceOnEntryCreate }
                : {}),
              ...(libSpec.sinceOnManagerCreate !== undefined
                ? { sinceOnManagerCreate: libSpec.sinceOnManagerCreate }
                : {}),
              retired: matchedLib.retired ?? libSpec.retired ?? false,
              updatedAt: now,
            }
            await db.libraries.put(updatedLib)
          }
        } else {
          libId = generateUUIDv7(now)
          await db.libraries.put({
            id: libId,
            name: clampText(libSpec.name.trim(), LIMITS.LIBRARY_NAME),
            color: libSpec.color,
            underline: libSpec.underline,
            autoTag: libSpec.autoTag ?? true,
            ...(libSpec.sinceOnEntryCreate !== undefined
              ? { sinceOnEntryCreate: libSpec.sinceOnEntryCreate }
              : {}),
            ...(libSpec.sinceOnManagerCreate !== undefined
              ? { sinceOnManagerCreate: libSpec.sinceOnManagerCreate }
              : {}),
            ...(libSpec.retired ? { retired: true } : {}),
            importKey: libSpec.key,
            createdAt: now,
            updatedAt: now,
          })
        }
        libIdByKey.set(libSpec.key, libId)

        const existingItems = existing.itemsByLibId.get(libId) ?? []
        const byLowerName = new Map(existingItems.map((i) => [i.name.trim().toLowerCase(), i]))
        for (const itSpec of libSpec.items ?? []) {
          const cleanName = clampText(itSpec.name.trim(), LIMITS.LIBRARY_ITEM_NAME)
          const matchItem = byLowerName.get(cleanName.toLowerCase())
          const cleanAliases = (itSpec.aliases ?? [])
            .map((a) => clampText(a.trim(), LIMITS.LIBRARY_ITEM_NAME))
            .filter(Boolean)
          const cleanSince = normalizePartialDate(itSpec.since)
          if (matchItem) {
            if (mode === 'update' && (cleanAliases.length > 0 || (!matchItem.since && cleanSince))) {
              const mergedAliases = Array.from(new Set([...(matchItem.aliases || []), ...cleanAliases]))
              await db.items.put({
                ...matchItem,
                aliases: mergedAliases,
                ...(!matchItem.since && cleanSince ? { since: cleanSince } : {}),
                updatedAt: now,
              })
            }
          } else {
            const itemId = generateUUIDv7(now)
            await db.items.put({
              id: itemId,
              libraryId: libId,
              name: cleanName,
              aliases: cleanAliases,
              ...(cleanSince ? { since: cleanSince } : {}),
              createdAt: now,
              updatedAt: now,
            })
          }
        }
      }

      // Pre-assign IDs for trinkets and qubits so `children` and `showWhen.answer` resolve cleanly
      const trinketIdByKey = new Map<string, string>()
      const qubitIdByKey = new Map<string, string>()
      const checkInTrinketKeys = new Set<string>()
      for (const jarSpec of file.jars ?? []) {
        const existingJar = existing.jarByKey.get(jarSpec.key)
        const plannedLayout = normalizeJarLayout(jarSpec, existingJar?.layout ?? 'tiles')
        for (const trSpec of jarSpec.trinkets) {
          const existingTr = existing.trinketByKey.get(trSpec.key)
          trinketIdByKey.set(trSpec.key, existingTr?.id ?? generateUUIDv7(now))
          if (plannedLayout === 'form') {
            checkInTrinketKeys.add(trSpec.key)
          }
          for (const qSpec of trSpec.qubits) {
            if (qSpec.kind === 'choice') {
              const parsedChoice = parseChoiceQubitSpec(qSpec)
              for (const opt of parsedChoice.options) {
                const existingQ = existing.qubitByKey.get(opt.expandedKey)
                qubitIdByKey.set(opt.expandedKey, existingQ?.id ?? generateUUIDv7(now))
              }
            } else {
              const existingQ = existing.qubitByKey.get(qSpec.key)
              qubitIdByKey.set(qSpec.key, existingQ?.id ?? generateUUIDv7(now))
            }
          }
        }
      }

      const existingJarsAll = await db.jars.filter((j) => !j.deletedAt).toArray()
      const existingCheckInJarIds = new Set(
        existingJarsAll.filter((j) => j.layout === 'form').map((j) => j.id)
      )

      // 2. Jars, trinkets, qubits
      let nextJarOrder = existing.maxJarOrder
      for (let jIdx = 0; jIdx < (file.jars ?? []).length; jIdx++) {
        const jarSpec = file.jars![jIdx]
        const existingJar = existing.jarByKey.get(jarSpec.key)
        let jarId: string
        let resolvedLayout: JarLayout

        if (existingJar) {
          jarId = existingJar.id
          resolvedLayout =
            mode === 'update' ? normalizeJarLayout(jarSpec, existingJar.layout) : existingJar.layout
          if (mode === 'update') {
            if (existingJar.layout !== resolvedLayout) {
              const staleDrafts = await db.drafts.filter((d) => d.jarId === jarId).toArray()
              if (staleDrafts.length > 0) {
                await db.drafts.bulkDelete(staleDrafts.map((d) => d.id))
              }
            }
            const nextDesc =
              jarSpec.description !== undefined
                ? jarSpec.description.trim()
                  ? clampText(jarSpec.description.trim(), LIMITS.JAR_DESCRIPTION)
                  : undefined
                : existingJar.description
            const updatedJar: Jar = {
              ...existingJar,
              title: clampText(jarSpec.title.trim(), LIMITS.SECTION_NAME),
              description: nextDesc,
              icon: jarSpec.icon || existingJar.icon,
              color: jarSpec.color,
              layout: resolvedLayout,
              showWhen: resolveShowWhen(jarSpec.showWhen, qubitIdByKey),
              validTo: existingJar.validTo ?? null,
              updatedAt: now,
            }
            await db.jars.put(updatedJar)
          }
        } else {
          nextJarOrder++
          jarId = generateUUIDv7(now)
          resolvedLayout = normalizeJarLayout(jarSpec, 'tiles')
          const cleanDesc = jarSpec.description?.trim()
          await db.jars.put({
            id: jarId,
            title: clampText(jarSpec.title.trim(), LIMITS.SECTION_NAME),
            ...(cleanDesc ? { description: clampText(cleanDesc, LIMITS.JAR_DESCRIPTION) } : {}),
            icon: jarSpec.icon || 'Sparkles',
            color: jarSpec.color,
            order: nextJarOrder,
            layout: resolvedLayout,
            showWhen: resolveShowWhen(jarSpec.showWhen, qubitIdByKey),
            importKey: jarSpec.key,
            validFrom: effectiveDate,
            validTo: null,
            createdAt: now,
            updatedAt: now,
          })
        }
        if (resolvedLayout === 'form') existingCheckInJarIds.add(jarId)
        else existingCheckInJarIds.delete(jarId)

        for (let tIdx = 0; tIdx < jarSpec.trinkets.length; tIdx++) {
          const trSpec = jarSpec.trinkets[tIdx]
          const existingTr = existing.trinketByKey.get(trSpec.key)
          const trinketId = trinketIdByKey.get(trSpec.key)!

          let resolvedLabel: TrinketLabelConfig = { mode: 'none' }
          if (trSpec.label?.mode === 'text') {
            resolvedLabel = { mode: 'text' }
          } else if (trSpec.label?.mode === 'library' && trSpec.label.libraryKey) {
            resolvedLabel = {
              mode: 'library',
              libraryId: libIdByKey.get(trSpec.label.libraryKey) || '',
            }
          }

          const resolvedRating: TrinketRatingConfig =
            trSpec.rating?.mode === 'scale' && trSpec.rating.display
              ? { mode: 'scale', display: normalizeScaleDisplay(trSpec.rating.display) }
              : { mode: 'none' }

          const resolvedChildren = (trSpec.children ?? [])
            .filter((k) => !checkInTrinketKeys.has(k))
            .map((k) => trinketIdByKey.get(k))
            .filter((id): id is string => Boolean(id) && id !== trinketId)

          const isCheckIn = resolvedLayout === 'form'
          const sanitizedPin = isCheckIn ? false : (trSpec.pinToCapture ?? false)

          if (existingTr) {
            if (mode === 'update') {
              const updatedTr: Trinket = {
                ...existingTr,
                jarId,
                title: clampText(trSpec.title.trim(), LIMITS.QUESTION_LABEL),
                shape: trSpec.shape ?? existingTr.shape,
                icon: trSpec.icon ?? existingTr.icon,
                order: tIdx + 1,
                repeats: trSpec.repeats ?? existingTr.repeats,
                label: resolvedLabel,
                rating: resolvedRating,
                children: resolvedChildren,
                suggestOnTag: trSpec.suggestOnTag ?? true,
                tagLabel: trSpec.tagLabel ?? existingTr.tagLabel ?? true,
                pinToCapture: sanitizedPin,
                showWhen: resolveShowWhen(trSpec.showWhen, qubitIdByKey),
                validTo: existingTr.validTo ?? null,
                updatedAt: now,
              }
              await db.trinkets.put(updatedTr)
            }
          } else {
            await db.trinkets.put({
              id: trinketId,
              jarId,
              title: clampText(trSpec.title.trim(), LIMITS.QUESTION_LABEL),
              icon: trSpec.icon,
              shape: trSpec.shape,
              order: tIdx + 1,
              repeats: trSpec.repeats ?? true,
              label: resolvedLabel,
              rating: resolvedRating,
              children: resolvedChildren,
              suggestOnTag: trSpec.suggestOnTag ?? true,
              tagLabel: trSpec.tagLabel ?? true,
              pinToCapture: sanitizedPin,
              showWhen: resolveShowWhen(trSpec.showWhen, qubitIdByKey),
              importKey: trSpec.key,
              validFrom: effectiveDate,
              validTo: null,
              createdAt: now,
              updatedAt: now,
            })
          }

          let qubitOrder = 0
          for (let qIdx = 0; qIdx < trSpec.qubits.length; qIdx++) {
            const qSpec = trSpec.qubits[qIdx]
            if (qSpec.kind === 'choice') {
              const parsedChoice = parseChoiceQubitSpec(qSpec)
              const reusedGroupId =
                parsedChoice.options
                  .map((o) => existing.qubitByKey.get(o.expandedKey))
                  .find((q) => q && (q.config as YesNoQubitConfig).choice?.groupId)
                  ?.config
              const groupId =
                (reusedGroupId as YesNoQubitConfig | undefined)?.choice?.groupId ??
                generateUUIDv7(now)
              const choiceMeta: ChoiceGroupMeta = {
                groupId,
                groupTitle: clampText(parsedChoice.groupTitle.trim(), LIMITS.PART_LABEL),
                mode: parsedChoice.mode,
                display: parsedChoice.display,
              }
              const choiceRaw = (qSpec.config ?? {}) as Record<string, unknown>
              const choiceUnanswered =
                choiceRaw.unansweredOnSavedDay === 'null' ||
                choiceRaw.unansweredOnSavedDay === 'no' ||
                choiceRaw.unansweredOnSavedDay === 'yes'
                  ? choiceRaw.unansweredOnSavedDay
                  : 'no'
              const incomingOptionKeys = new Set(parsedChoice.options.map((o) => o.expandedKey))
              if (mode === 'update') {
                for (const prevQ of existing.allQubits) {
                  if (
                    prevQ.kind === 'yesno' &&
                    (prevQ.config as YesNoQubitConfig).choice?.groupId === groupId &&
                    !prevQ.validTo &&
                    (!prevQ.importKey || !incomingOptionKeys.has(prevQ.importKey))
                  ) {
                    const closedIntervals = prevQ.activeIntervals
                      ? prevQ.activeIntervals.map((iv, idx, arr) =>
                          idx === arr.length - 1 && !iv.to ? { ...iv, to: effectiveDate } : iv
                        )
                      : [{ from: prevQ.validFrom, to: effectiveDate }]
                    await db.qubits.put({
                      ...prevQ,
                      validTo: effectiveDate,
                      activeIntervals: closedIntervals,
                      updatedAt: now,
                    })
                  }
                }
              }
              for (const opt of parsedChoice.options) {
                qubitOrder++
                const existingQ = existing.qubitByKey.get(opt.expandedKey)
                const qubitId = qubitIdByKey.get(opt.expandedKey)!
                const choiceConfig: YesNoQubitConfig = {
                  noOnSavedDay: choiceUnanswered !== 'null',
                  unansweredOnSavedDay: choiceUnanswered,
                  choice: choiceMeta,
                }
                if (existingQ) {
                  if (mode === 'update') {
                    const compatErr = checkQubitUpdateCompatibility(
                      existingQ,
                      'yesno',
                      choiceConfig,
                      opt.expandedKey
                    )
                    if (compatErr) continue
                    await db.qubits.put({
                      ...existingQ,
                      trinketId,
                      title: clampText(opt.title.trim(), LIMITS.PART_LABEL),
                      order: qubitOrder,
                      level: qSpec.level,
                      config: choiceConfig,
                      inherit: qSpec.inherit ?? false,
                      showInCalendar: qSpec.showInCalendar,
                      showOnCycle: qSpec.showOnCycle,
                      showWhen: resolveShowWhen(qSpec.showWhen, qubitIdByKey),
                      validTo: existingQ.validTo ?? null,
                      updatedAt: now,
                    })
                  }
                } else {
                  await db.qubits.put({
                    id: qubitId,
                    trinketId,
                    kind: 'yesno',
                    title: clampText(opt.title.trim(), LIMITS.PART_LABEL),
                    order: qubitOrder,
                    level: qSpec.level,
                    config: choiceConfig,
                    inherit: qSpec.inherit ?? false,
                    showInCalendar: qSpec.showInCalendar,
                    showOnCycle: qSpec.showOnCycle,
                    showWhen: resolveShowWhen(qSpec.showWhen, qubitIdByKey),
                    importKey: opt.expandedKey,
                    validFrom: effectiveDate,
                    validTo: null,
                    createdAt: now,
                    updatedAt: now,
                  })
                }
              }
              continue
            }

            qubitOrder++
            const existingQ = existing.qubitByKey.get(qSpec.key)
            const qubitId = qubitIdByKey.get(qSpec.key)!
            const normalizedKind = normalizeQubitKind(qSpec.kind)
            const mappedConfig = mapQubitConfig(
              qSpec.kind,
              qSpec.config,
              libIdByKey,
              file.formatVersion ?? 1
            )
            const defaultInherit = normalizedKind === 'time' || normalizedKind === 'library'

            if (existingQ) {
              if (mode === 'update') {
                const compatErr = checkQubitUpdateCompatibility(existingQ, normalizedKind, mappedConfig, qSpec.key)
                if (compatErr) {
                  // Reject incompatible qubit update without breaking valid updates
                  continue
                }
                const updatedQ: Qubit = {
                  ...existingQ,
                  trinketId,
                  title: clampText(qSpec.title.trim(), LIMITS.PART_LABEL),
                  order: qubitOrder,
                  level: qSpec.level,
                  config: mappedConfig,
                  inherit: qSpec.inherit ?? defaultInherit,
                  showInCalendar: qSpec.showInCalendar,
                  showOnCycle: qSpec.showOnCycle,
                  showWhen: resolveShowWhen(qSpec.showWhen, qubitIdByKey),
                  validTo: existingQ.validTo ?? null,
                  updatedAt: now,
                }
                await db.qubits.put(updatedQ)
              }
            } else {
              await db.qubits.put({
                id: qubitId,
                trinketId,
                kind: normalizedKind,
                title: clampText(qSpec.title.trim(), LIMITS.PART_LABEL),
                order: qubitOrder,
                level: qSpec.level,
                config: mappedConfig,
                inherit: qSpec.inherit ?? defaultInherit,
                showInCalendar: qSpec.showInCalendar,
                showOnCycle: qSpec.showOnCycle,
                showWhen: resolveShowWhen(qSpec.showWhen, qubitIdByKey),
                importKey: qSpec.key,
                validFrom: effectiveDate,
                validTo: null,
                createdAt: now,
                updatedAt: now,
              })
            }
          }
        }
      }

      // Enforce Check-in invariant across any existing trinkets whose jar switched to Check-in
      if (existingCheckInJarIds.size > 0) {
        const allTrinketsNow = await db.trinkets.filter((t) => !t.deletedAt).toArray()
        const allCheckInTrinketIds = new Set(
          allTrinketsNow.filter((t) => existingCheckInJarIds.has(t.jarId)).map((t) => t.id)
        )
        for (const tr of allTrinketsNow) {
          const isCheckIn = existingCheckInJarIds.has(tr.jarId)
          const nextChildren = tr.children.filter((cid) => !allCheckInTrinketIds.has(cid))
          if ((isCheckIn && tr.pinToCapture) || nextChildren.length !== tr.children.length) {
            await db.trinkets.update(tr.id, {
              ...(isCheckIn ? { pinToCapture: false } : {}),
              children: nextChildren,
              updatedAt: now,
            })
          }
        }
      }

      // 3. Aliases (merge on update, set on add)
      if (file.aliases && Object.keys(file.aliases).length > 0) {
        const existingAliasesRec = await db.settings.get('studio_aliases')
        const prevAliases =
          existingAliasesRec?.value && typeof existingAliasesRec.value === 'object'
            ? (existingAliasesRec.value as Record<string, string>)
            : {}
        const nextAliases =
          mode === 'update'
            ? { ...prevAliases, ...file.aliases }
            : { ...file.aliases, ...prevAliases }
        await db.settings.put({ key: 'studio_aliases', value: nextAliases })
      }

      // 4. Settings only when explicitly opted-in via applySettings: true
      if (options.applySettings === true) {
        if (file.settings?.dayStartsAt) {
          await db.settings.put({ key: 'day_starts_at', value: file.settings.dayStartsAt })
        }
        if (file.settings?.dayReview) {
          if (file.settings.dayReview.from) {
            await db.settings.put({ key: 'day_review_start', value: file.settings.dayReview.from })
          }
          if (file.settings.dayReview.to) {
            await db.settings.put({ key: 'day_review_end', value: file.settings.dayReview.to })
          }
          if (file.settings.dayReview.alwaysOpen !== undefined) {
            await db.settings.put({
              key: 'day_review_always_open',
              value: file.settings.dayReview.alwaysOpen,
            })
          }
        }
      }

      // 5. Store pending presets so preset applier executes them right after import
      if (file.presets && file.presets.length > 0) {
        await db.settings.put({ key: 'studio_pending_presets', value: file.presets })
      }
    }
  )

  if (file.presets && file.presets.length > 0) {
    await applyPendingStudioPresets(db, effectiveDate)
  }

  await new FactsRepository(db).rebuildAllFacts()
  await new SearchIndexRepository(db).rebuildAll()

  return {
    success: true,
    errors: [],
    qubitErrors: preview.qubitErrors,
    counts: preview.counts,
  }
}
