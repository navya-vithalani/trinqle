import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import { generateUUIDv7 } from './ids'
import { LIMITS, clampText } from './limits'
import type { ColorKey } from './colors'
import { formatQotdThemeLabel, listQotdThemes } from './qotd'
import { logicalDateFromBoundary } from './logicalDay'
import { DEFAULT_APP_SETTINGS } from './settings'
import type {
  Jar,
  Library,
  Qubit,
  QubitConfig,
  QubitKind,
  QubitLevel,
  ShowWhenRule,
  StudioImportPreset,
  Trinket,
  TrinketLabelConfig,
  TrinketRatingConfig,
  TrinketShape,
} from '../data/types'

export type PresetId =
  | 'qotd'
  | 'gratitude'
  | 'sleep-log'
  | 'mood-check-in'
  | 'photo-moment'
  | 'weekly-review'

export interface StudioPresetDefinition {
  id: PresetId
  title: string
  subtitle: string
  description: string
  icon: string
  color: ColorKey
  shape: TrinketShape
  kind: 'locked_auto' | 'editable'
  defaultJarKey: string
  defaultJarTitle: string
  defaultJarIcon: string
  defaultJarColor: ColorKey
  tags: string[]
}

export const BUILT_IN_PRESETS: StudioPresetDefinition[] = [
  {
    id: 'qotd',
    title: 'Question of the Day',
    subtitle: 'Auto-picked daily prompt with re-roll & theme tracking',
    description:
      'Draws a fresh reflection prompt each day without repeating within the chapter, lets you re-roll if it misses, and auto-tags your prompt theme.',
    icon: 'HelpCircle',
    color: 'amber',
    shape: 'square',
    kind: 'locked_auto',
    defaultJarKey: 'reflection',
    defaultJarTitle: 'Reflection',
    defaultJarIcon: 'Moon',
    defaultJarColor: 'cobalt',
    tags: ['Auto prompt', 'Daily', 'QOTD themes'],
  },
  {
    id: 'gratitude',
    title: 'Gratitude',
    subtitle: 'Short daily gratitude note & people who helped',
    description: 'Two light prompts for noticing good things and anyone who brightened your day.',
    icon: 'Sparkles',
    color: 'gold',
    shape: 'star',
    kind: 'editable',
    defaultJarKey: 'reflection',
    defaultJarTitle: 'Reflection',
    defaultJarIcon: 'Moon',
    defaultJarColor: 'cobalt',
    tags: ['Reflection', 'Editable'],
  },
  {
    id: 'sleep-log',
    title: 'Sleep',
    subtitle: 'Bedtime, wake time, duration & rested rating',
    description: 'Tracks sleep timing (anchored to the morning it ends on) plus a star quality rating.',
    icon: 'Moon',
    color: 'cobalt',
    shape: 'blob',
    kind: 'editable',
    defaultJarKey: 'sleep',
    defaultJarTitle: 'Sleep',
    defaultJarIcon: 'Moon',
    defaultJarColor: 'cobalt',
    tags: ['Time range', 'Rating', 'Editable'],
  },
  {
    id: 'mood-check-in',
    title: 'Mood Check-in',
    subtitle: 'Quick faces mood, energy scale & one-line note',
    description: 'Repeatable check-in you can open anytime for quick emotional pulse tracking.',
    icon: 'Heart',
    color: 'lavender',
    shape: 'circle',
    kind: 'editable',
    defaultJarKey: 'check-in',
    defaultJarTitle: 'Check-in',
    defaultJarIcon: 'Heart',
    defaultJarColor: 'lavender',
    tags: ['Mood', 'Energy', 'Editable'],
  },
  {
    id: 'photo-moment',
    title: 'Photo Moment',
    subtitle: 'Capture a titled photo moment with short caption',
    description: 'Pairs photo memories with a label and caption, ready for your Archive & Storybook.',
    icon: 'Camera',
    color: 'coral',
    shape: 'diamond',
    kind: 'editable',
    defaultJarKey: 'moments',
    defaultJarTitle: 'Moments',
    defaultJarIcon: 'Sparkles',
    defaultJarColor: 'amber',
    tags: ['Photos', 'Storybook', 'Editable'],
  },
  {
    id: 'weekly-review',
    title: 'Weekly Review',
    subtitle: 'Sunday check-in for highlights & what to carry forward',
    description: 'Appears automatically on Sundays to pause and summarize your week cleanly.',
    icon: 'Calendar',
    color: 'teal',
    shape: 'hexagon',
    kind: 'editable',
    defaultJarKey: 'reflection',
    defaultJarTitle: 'Reflection',
    defaultJarIcon: 'Moon',
    defaultJarColor: 'cobalt',
    tags: ['Sundays', 'Reflection', 'Editable'],
  },
]

interface PresetQubitBlueprint {
  importKey: string
  title: string
  kind: QubitKind
  level: QubitLevel
  config: QubitConfig
  inherit?: boolean
}

interface PresetBlueprint {
  trinketImportKey: string
  title: string
  icon: string
  color: ColorKey
  shape: TrinketShape
  repeats: boolean
  label: TrinketLabelConfig
  rating: TrinketRatingConfig
  suggestOnTag: boolean
  showWhen?: ShowWhenRule
  qubits: PresetQubitBlueprint[]
}

export interface ApplyPresetResult {
  presetId: PresetId
  jar: Jar
  trinket: Trinket
  created: boolean
}

async function resolveOrCreateTargetJar(
  def: StudioPresetDefinition,
  targetJarId: string | undefined,
  effectiveDate: string,
  db: TrinqleDB,
  now: number
): Promise<Jar> {
  const activeJars = await db.jars.filter((j) => !j.deletedAt && j.validTo === null).toArray()
  if (targetJarId) {
    const chosen = activeJars.find((j) => j.id === targetJarId)
    if (chosen) return chosen
  }
  const byKey = activeJars.find((j) => j.importKey === def.defaultJarKey)
  if (byKey) return byKey
  const byTitle = activeJars.find(
    (j) => j.title.trim().toLowerCase() === def.defaultJarTitle.trim().toLowerCase()
  )
  if (byTitle) return byTitle

  const maxOrder = activeJars.reduce((m, j) => Math.max(m, j.order), 0)
  const jar: Jar = {
    id: generateUUIDv7(now),
    title: def.defaultJarTitle,
    icon: def.defaultJarIcon,
    color: def.defaultJarColor,
    order: maxOrder + 1,
    defaultView: 'icons',
    importKey: def.defaultJarKey,
    validFrom: effectiveDate,
    validTo: null,
    createdAt: now,
    updatedAt: now,
  }
  await db.jars.put(jar)
  return jar
}

async function ensureQotdThemesLibrary(db: TrinqleDB, now: number): Promise<Library> {
  const existingLibs = await db.libraries.filter((l) => !l.deletedAt && !l.retired).toArray()
  let lib =
    existingLibs.find((l) => l.importKey === 'qotd-themes') ??
    existingLibs.find((l) => l.name.trim().toLowerCase() === 'qotd themes')
  if (!lib) {
    lib = {
      id: generateUUIDv7(now),
      name: 'QOTD themes',
      color: 'lavender',
      underline: 'dotted',
      autoTag: false,
      importKey: 'qotd-themes',
      createdAt: now,
      updatedAt: now,
    }
    await db.libraries.put(lib)
  }

  const existingItems = await db.items
    .where('libraryId')
    .equals(lib.id)
    .filter((i) => !i.deletedAt)
    .toArray()
  const existingNames = new Set(existingItems.map((i) => i.name.trim().toLowerCase()))

  const themes = listQotdThemes()
  for (const theme of themes) {
    const label = formatQotdThemeLabel(theme.id)
    if (!existingNames.has(label.toLowerCase())) {
      await db.items.put({
        id: generateUUIDv7(now),
        libraryId: lib.id,
        name: label,
        aliases: theme.id !== label.toLowerCase() ? [theme.id] : [],
        createdAt: now,
        updatedAt: now,
      })
      existingNames.add(label.toLowerCase())
    }
  }
  return lib
}

async function buildBlueprint(
  def: StudioPresetDefinition,
  db: TrinqleDB,
  now: number
): Promise<PresetBlueprint> {
  if (def.id === 'qotd') {
    const qotdLib = await ensureQotdThemesLibrary(db, now)
    return {
      trinketImportKey: 'qotd',
      title: 'Question of the Day',
      icon: def.icon,
      color: def.color,
      shape: def.shape,
      repeats: false,
      label: { mode: 'auto', source: 'qotd' },
      rating: { mode: 'none' },
      suggestOnTag: false,
      qubits: [
        {
          importKey: 'qotd.theme',
          title: 'Theme',
          kind: 'library',
          level: 'extra',
          config: {
            libraryId: qotdLib.id,
            multi: false,
            creatable: true,
            autofill: 'labelSource.theme',
          },
          inherit: false,
        },
        {
          importKey: 'qotd.answer',
          title: 'Answer',
          kind: 'text',
          level: 'core',
          config: { multiline: true, maxLength: 2000, tags: true },
          inherit: false,
        },
      ],
    }
  }

  if (def.id === 'gratitude') {
    const libs = await db.libraries.filter((l) => !l.deletedAt && !l.retired).toArray()
    const peopleLib =
      libs.find((l) => l.importKey === 'people') ??
      libs.find((l) => l.name.trim().toLowerCase() === 'people')
    const qubits: PresetQubitBlueprint[] = [
      {
        importKey: 'preset.gratitude.good-things',
        title: 'Good things today',
        kind: 'text',
        level: 'core',
        config: { multiline: true, maxLength: 1000, tags: true },
      },
      peopleLib
        ? {
            importKey: 'preset.gratitude.who',
            title: 'People to appreciate',
            kind: 'library',
            level: 'extra',
            config: { libraryId: peopleLib.id, multi: true, creatable: true },
          }
        : {
            importKey: 'preset.gratitude.note',
            title: 'Why it mattered',
            kind: 'text',
            level: 'extra',
            config: { multiline: false, maxLength: 300, tags: true },
          },
    ]
    return {
      trinketImportKey: 'preset.gratitude',
      title: 'Gratitude',
      icon: def.icon,
      color: def.color,
      shape: def.shape,
      repeats: true,
      label: { mode: 'none' },
      rating: { mode: 'none' },
      suggestOnTag: false,
      qubits,
    }
  }

  if (def.id === 'sleep-log') {
    return {
      trinketImportKey: 'preset.sleep-log',
      title: 'Sleep',
      icon: def.icon,
      color: def.color,
      shape: def.shape,
      repeats: false,
      label: { mode: 'none' },
      rating: { mode: 'scale', display: 'stars' },
      suggestOnTag: false,
      qubits: [
        {
          importKey: 'preset.sleep-log.asleep',
          title: 'Asleep',
          kind: 'time',
          level: 'core',
          config: {
            mode: 'range',
            accepts: ['start', 'end', 'duration'],
            anchor: 'endsOnDay',
            snapMinutes: 15,
            tracking: { mode: 'duration', op: 'gte', minutes: 450 },
          },
          inherit: false,
        },
        {
          importKey: 'preset.sleep-log.rested',
          title: 'Rested feeling',
          kind: 'scale',
          level: 'extra',
          config: { display: 'blocks', showValue: true },
        },
      ],
    }
  }

  if (def.id === 'mood-check-in') {
    return {
      trinketImportKey: 'preset.mood-check-in',
      title: 'Check-in',
      icon: def.icon,
      color: def.color,
      shape: def.shape,
      repeats: true,
      label: { mode: 'text' },
      rating: { mode: 'none' },
      suggestOnTag: false,
      qubits: [
        {
          importKey: 'preset.mood-check-in.mood',
          title: 'Mood',
          kind: 'scale',
          level: 'core',
          config: { display: 'faces', showValue: false },
        },
        {
          importKey: 'preset.mood-check-in.energy',
          title: 'Energy',
          kind: 'scale',
          level: 'extra',
          config: { display: 'blocks', showValue: true },
        },
        {
          importKey: 'preset.mood-check-in.note',
          title: 'Quick thought',
          kind: 'text',
          level: 'extra',
          config: { multiline: false, maxLength: 300, tags: true },
        },
      ],
    }
  }

  if (def.id === 'photo-moment') {
    return {
      trinketImportKey: 'preset.photo-moment',
      title: 'Photo Moment',
      icon: def.icon,
      color: def.color,
      shape: def.shape,
      repeats: true,
      label: { mode: 'text' },
      rating: { mode: 'none' },
      suggestOnTag: true,
      qubits: [
        {
          importKey: 'preset.photo-moment.photos',
          title: 'Photo',
          kind: 'media',
          level: 'core',
          config: { allows: 'photo', maxPhotos: 4 },
        },
        {
          importKey: 'preset.photo-moment.caption',
          title: 'Caption',
          kind: 'text',
          level: 'extra',
          config: { multiline: true, maxLength: 500, tags: true },
        },
      ],
    }
  }

  // weekly-review
  return {
    trinketImportKey: 'preset.weekly-review',
    title: 'Weekly Review',
    icon: def.icon,
    color: def.color,
    shape: def.shape,
    repeats: false,
    label: { mode: 'text' },
    rating: { mode: 'scale', display: 'stars' },
    suggestOnTag: false,
    showWhen: { weekdays: [0] },
    qubits: [
      {
        importKey: 'preset.weekly-review.highlight',
        title: 'Highlight of the week',
        kind: 'text',
        level: 'core',
        config: { multiline: true, maxLength: 1000, tags: true },
      },
      {
        importKey: 'preset.weekly-review.carry-forward',
        title: 'Carry forward next week',
        kind: 'text',
        level: 'extra',
        config: { multiline: true, maxLength: 1000, tags: true },
      },
    ],
  }
}

export async function applyStudioPreset(params: {
  id: PresetId
  jarId?: string
  jarKey?: string
  options?: Record<string, unknown>
  effectiveDate?: string
  db?: TrinqleDB
}): Promise<ApplyPresetResult> {
  const db = params.db ?? defaultDb
  const def = BUILT_IN_PRESETS.find((p) => p.id === params.id)
  if (!def) {
    throw new Error(`Unknown preset: ${String(params.id)}`)
  }
  const effectiveDate =
    params.effectiveDate ?? logicalDateFromBoundary(new Date(), DEFAULT_APP_SETTINGS.dayStartsAt)
  const effectiveDef: StudioPresetDefinition = params.jarKey
    ? { ...def, defaultJarKey: params.jarKey }
    : def

  return db.transaction(
    'rw',
    [db.jars, db.trinkets, db.qubits, db.libraries, db.items, db.settings],
    async () => {
      const now = Date.now()
      if (effectiveDef.id === 'qotd' && Array.isArray(params.options?.themes)) {
        await db.settings.put({
          key: 'studio_qotd_themes',
          value: params.options.themes.filter((t): t is string => typeof t === 'string'),
        })
      }

      const jar = await resolveOrCreateTargetJar(effectiveDef, params.jarId, effectiveDate, db, now)
      const blueprint = await buildBlueprint(effectiveDef, db, now)

      const activeTrinketsInJar = await db.trinkets
        .where('jarId')
        .equals(jar.id)
        .filter((t) => !t.deletedAt && t.validTo === null)
        .toArray()

      // Keep QOTD unique by importKey; allow multiple installs of editable presets if title differs or jar differs,
      // while avoiding accidental duplicate when identical importKey already exists in that jar.
      const existing = activeTrinketsInJar.find(
        (t) =>
          t.importKey === blueprint.trinketImportKey ||
          (effectiveDef.id === 'qotd' && t.label.mode === 'auto' && t.label.source === 'qotd')
      )
      if (existing) {
        return { presetId: effectiveDef.id, jar, trinket: existing, created: false }
      }

      const maxOrder = activeTrinketsInJar.reduce((m, t) => Math.max(m, t.order), 0)
      const trinketId = generateUUIDv7(now)
      const trinket: Trinket = {
        id: trinketId,
        jarId: jar.id,
        title: clampText(blueprint.title, LIMITS.SECTION_NAME),
        icon: blueprint.icon,
        color: blueprint.color,
        shape: blueprint.shape,
        order: maxOrder + 1,
        repeats: blueprint.repeats,
        label: blueprint.label,
        rating: blueprint.rating,
        children: [],
        suggestOnTag: blueprint.suggestOnTag,
        showWhen: blueprint.showWhen,
        importKey: blueprint.trinketImportKey,
        validFrom: effectiveDate,
        validTo: null,
        createdAt: now,
        updatedAt: now,
      }
      await db.trinkets.put(trinket)

      for (let i = 0; i < blueprint.qubits.length; i++) {
        const qb = blueprint.qubits[i]
        const qubit: Qubit = {
          id: generateUUIDv7(now),
          trinketId,
          kind: qb.kind,
          title: clampText(qb.title, LIMITS.PART_LABEL),
          order: i + 1,
          level: qb.level,
          config: qb.config,
          inherit: Boolean(qb.inherit),
          importKey: qb.importKey,
          validFrom: effectiveDate,
          validTo: null,
          createdAt: now,
          updatedAt: now,
        }
        await db.qubits.put(qubit)
      }

      return { presetId: effectiveDef.id, jar, trinket, created: true }
    }
  )
}

export async function applyPendingStudioPresets(
  db: TrinqleDB = defaultDb,
  effectiveDate?: string
): Promise<ApplyPresetResult[]> {
  const pendingRec = await db.settings.get('studio_pending_presets')
  const rawList = Array.isArray(pendingRec?.value)
    ? (pendingRec.value as StudioImportPreset[])
    : []
  if (rawList.length === 0) return []

  const results: ApplyPresetResult[] = []
  for (const spec of rawList) {
    if (!spec || typeof spec.id !== 'string') continue
    if (!BUILT_IN_PRESETS.some((p) => p.id === spec.id)) continue
    const applied = await applyStudioPreset({
      id: spec.id as PresetId,
      jarKey: spec.jarKey,
      options: spec.options,
      effectiveDate,
      db,
    })
    results.push(applied)
  }
  await db.settings.delete('studio_pending_presets')
  return results
}

export async function loadSelectedQotdThemes(db: TrinqleDB = defaultDb): Promise<string[]> {
  const rec = await db.settings.get('studio_qotd_themes')
  if (!rec || !Array.isArray(rec.value)) return []
  return rec.value.filter((v): v is string => typeof v === 'string')
}

export async function saveSelectedQotdThemes(
  themes: string[],
  db: TrinqleDB = defaultDb
): Promise<void> {
  await db.settings.put({
    key: 'studio_qotd_themes',
    value: Array.from(new Set(themes.filter((t) => typeof t === 'string' && t.trim().length > 0))),
  })
}
