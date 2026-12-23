import type { TrinqleDB } from '../../data/db'
import { db as defaultDb } from '../../data/db'
import {
  DEFAULT_TRINKET_SHAPE,
  type Jar,
  type Library,
  LibraryQubitConfig,
  NumberAggregate,
  NumberQubitConfig,
  Qubit,
  QubitConfig,
  ShowWhenRule,
  StudioImportFile,
  StudioImportShowWhenRule,
  Trinket,
  TrinketLabelConfig,
  TrinketRatingConfig,
} from '../../data/types'
import { generateUUIDv7 } from '../ids'
import { formatDate } from '../logicalDay'
import { LIMITS, clampText } from '../limits'
import { normalizeScaleDisplay } from '../triangles'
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
  libraryIdByKey: Map<string, string>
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
    return {
      ...cfg,
      noOnSavedDay: cfg.noOnSavedDay !== false,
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
    return {
      ...cfg,
      mode: cfg.mode === 'point' ? 'point' : 'range',
    }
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
        const qMatch = existing.qubitByKey.get(q.key)
        if (!qMatch) {
          counts.qubitsAdded++
        } else if (mode === 'update') {
          const mappedCfg = mapQubitConfig(q.kind, q.config, libIdByKey)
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
  options: { mode: StudioImportMode; effectiveDate?: string },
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
  const effectiveDate = options.effectiveDate || formatDate(new Date())
  const now = Date.now()

  await db.transaction(
    'rw',
    [db.libraries, db.items, db.jars, db.trinkets, db.qubits, db.settings],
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
              retired: false,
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
          if (matchItem) {
            if (mode === 'update' && cleanAliases.length > 0) {
              const mergedAliases = Array.from(new Set([...(matchItem.aliases || []), ...cleanAliases]))
              await db.items.put({ ...matchItem, aliases: mergedAliases, updatedAt: now })
            }
          } else {
            const itemId = generateUUIDv7(now)
            await db.items.put({
              id: itemId,
              libraryId: libId,
              name: cleanName,
              aliases: cleanAliases,
              createdAt: now,
              updatedAt: now,
            })
          }
        }
      }

      // Pre-assign IDs for trinkets and qubits so `children` and `showWhen.answer` resolve cleanly
      const trinketIdByKey = new Map<string, string>()
      const qubitIdByKey = new Map<string, string>()
      for (const jarSpec of file.jars ?? []) {
        for (const trSpec of jarSpec.trinkets) {
          const existingTr = existing.trinketByKey.get(trSpec.key)
          trinketIdByKey.set(trSpec.key, existingTr?.id ?? generateUUIDv7(now))
          for (const qSpec of trSpec.qubits) {
            const existingQ = existing.qubitByKey.get(qSpec.key)
            qubitIdByKey.set(qSpec.key, existingQ?.id ?? generateUUIDv7(now))
          }
        }
      }

      // 2. Jars, trinkets, qubits
      let nextJarOrder = existing.maxJarOrder
      for (let jIdx = 0; jIdx < (file.jars ?? []).length; jIdx++) {
        const jarSpec = file.jars![jIdx]
        const existingJar = existing.jarByKey.get(jarSpec.key)
        let jarId: string

        if (existingJar) {
          jarId = existingJar.id
          if (mode === 'update') {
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
              defaultView: jarSpec.defaultView ?? existingJar.defaultView,
              showWhen: resolveShowWhen(jarSpec.showWhen, qubitIdByKey),
              validTo: null,
              updatedAt: now,
            }
            await db.jars.put(updatedJar)
          }
        } else {
          nextJarOrder++
          jarId = generateUUIDv7(now)
          const cleanDesc = jarSpec.description?.trim()
          await db.jars.put({
            id: jarId,
            title: clampText(jarSpec.title.trim(), LIMITS.SECTION_NAME),
            ...(cleanDesc ? { description: clampText(cleanDesc, LIMITS.JAR_DESCRIPTION) } : {}),
            icon: jarSpec.icon || 'Sparkles',
            color: jarSpec.color,
            order: nextJarOrder,
            defaultView: jarSpec.defaultView ?? 'icons',
            showWhen: resolveShowWhen(jarSpec.showWhen, qubitIdByKey),
            importKey: jarSpec.key,
            validFrom: effectiveDate,
            validTo: null,
            createdAt: now,
            updatedAt: now,
          })
        }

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
            .map((k) => trinketIdByKey.get(k))
            .filter((id): id is string => Boolean(id))

          if (existingTr) {
            if (mode === 'update') {
              const updatedTr: Trinket = {
                ...existingTr,
                jarId,
                title: clampText(trSpec.title.trim(), LIMITS.QUESTION_LABEL),
                ...(trSpec.color ? { color: trSpec.color } : {}),
                shape: trSpec.shape ?? existingTr.shape ?? DEFAULT_TRINKET_SHAPE,
                icon: trSpec.icon ?? existingTr.icon,
                order: tIdx + 1,
                repeats: trSpec.repeats,
                label: resolvedLabel,
                rating: resolvedRating,
                children: resolvedChildren,
                suggestOnTag: trSpec.suggestOnTag ?? true,
                tagLabel: trSpec.tagLabel ?? existingTr.tagLabel ?? true,
                pinToCapture: trSpec.pinToCapture ?? false,
                showWhen: resolveShowWhen(trSpec.showWhen, qubitIdByKey),
                validTo: null,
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
              ...(trSpec.color ? { color: trSpec.color } : {}),
              shape: trSpec.shape ?? DEFAULT_TRINKET_SHAPE,
              order: tIdx + 1,
              repeats: trSpec.repeats,
              label: resolvedLabel,
              rating: resolvedRating,
              children: resolvedChildren,
              suggestOnTag: trSpec.suggestOnTag ?? true,
              tagLabel: trSpec.tagLabel ?? true,
              pinToCapture: trSpec.pinToCapture ?? false,
              showWhen: resolveShowWhen(trSpec.showWhen, qubitIdByKey),
              importKey: trSpec.key,
              validFrom: effectiveDate,
              validTo: null,
              createdAt: now,
              updatedAt: now,
            })
          }

          for (let qIdx = 0; qIdx < trSpec.qubits.length; qIdx++) {
            const qSpec = trSpec.qubits[qIdx]
            const existingQ = existing.qubitByKey.get(qSpec.key)
            const qubitId = qubitIdByKey.get(qSpec.key)!
            const normalizedKind = normalizeQubitKind(qSpec.kind)
            const mappedConfig = mapQubitConfig(qSpec.kind, qSpec.config, libIdByKey)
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
                  order: qIdx + 1,
                  level: qSpec.level,
                  config: mappedConfig,
                  inherit: qSpec.inherit ?? defaultInherit,
                  showInCalendar: qSpec.showInCalendar,
                  showOnCycle: qSpec.showOnCycle,
                  showWhen: resolveShowWhen(qSpec.showWhen, qubitIdByKey),
                  validTo: null,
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
                order: qIdx + 1,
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

      // 4. Settings if provided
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

      // 5. Store pending presets so preset applier executes them right after import
      if (file.presets && file.presets.length > 0) {
        await db.settings.put({ key: 'studio_pending_presets', value: file.presets })
      }
    }
  )

  if (file.presets && file.presets.length > 0) {
    await applyPendingStudioPresets(db, effectiveDate)
  }

  return {
    success: true,
    errors: [],
    qubitErrors: preview.qubitErrors,
    counts: preview.counts,
  }
}
