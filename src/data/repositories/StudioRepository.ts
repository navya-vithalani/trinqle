import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import {
  DEFAULT_TRINKET_SHAPE,
  MAX_PINNED_CAPTURE_TRINKETS,
  type Jar,
  type JarDefaultView,
  type LibraryQubitConfig,
  type NumberQubitConfig,
  type Qubit,
  type QubitConfig,
  type QubitKind,
  type QubitLevel,
  type ShowWhenRule,
  type Trinket,
  type TrinketLabelConfig,
  type TrinketRatingConfig,
} from '../types'
import { generateUUIDv7 } from '../../core/ids'
import { logicalDateFromBoundary } from '../../core/logicalDay'
import { SETTING_DB_KEYS } from '../../core/settings'
import type { ColorKey } from '../../core/colors'
import { LIMITS, clampText } from '../../core/limits'

export class QubitMeaningChangeError extends Error {
  readonly code = 'QUBIT_MEANING_CHANGE'
  constructor(message: string) {
    super(message)
    this.name = 'QubitMeaningChangeError'
  }
}

export class StudioRepository {
  constructor(private db: TrinqleDB = defaultDb) {}

  private async getLogicalTodayStr(): Promise<string> {
    const rec = await this.db.settings.get(SETTING_DB_KEYS.dayStartsAt)
    const boundary = typeof rec?.value === 'string' ? rec.value : '03:00'
    return logicalDateFromBoundary(new Date(), boundary)
  }

  // --- JARS ---

  async getJars(options: { includeRetired?: boolean } = {}): Promise<Jar[]> {
    const all = await this.db.jars.orderBy('order').toArray()
    return all.filter((j) => !j.deletedAt && (options.includeRetired || !j.validTo))
  }

  async getRetiredJars(): Promise<Jar[]> {
    const all = await this.db.jars.orderBy('order').toArray()
    return all.filter((j) => !j.deletedAt && Boolean(j.validTo))
  }

  async getJarById(id: string): Promise<Jar | undefined> {
    const jar = await this.db.jars.get(id)
    return jar && !jar.deletedAt ? jar : undefined
  }

  async getJarByImportKey(importKey: string): Promise<Jar | undefined> {
    const list = await this.db.jars.where('importKey').equals(importKey).toArray()
    return list.find((j) => !j.deletedAt)
  }

  async createJar(params: {
    id?: string
    title: string
    description?: string
    icon: string
    color: ColorKey
    order?: number
    defaultView?: JarDefaultView
    showWhen?: ShowWhenRule
    importKey?: string
    validFrom?: string
  }): Promise<Jar> {
    const now = Date.now()
    const existing = await this.getJars({ includeRetired: true })
    const maxOrder = existing.reduce((max, j) => Math.max(max, j.order), 0)
    const validFrom = params.validFrom || (await this.getLogicalTodayStr())
    const cleanDesc = params.description?.trim()
    const jar: Jar = {
      id: params.id || generateUUIDv7(now),
      title: clampText(params.title.trim() || 'Untitled jar', LIMITS.SECTION_NAME),
      ...(cleanDesc ? { description: clampText(cleanDesc, LIMITS.JAR_DESCRIPTION) } : {}),
      icon: params.icon || 'Sparkles',
      color: params.color || 'amber',
      order: params.order ?? maxOrder + 1,
      defaultView: params.defaultView ?? 'icons',
      showWhen: params.showWhen,
      importKey: params.importKey,
      validFrom,
      validTo: null,
      createdAt: now,
      updatedAt: now,
    }
    await this.db.jars.put(jar)
    return jar
  }

  async updateJar(
    jarId: string,
    patch: Partial<
      Pick<
        Jar,
        'title' | 'description' | 'icon' | 'color' | 'order' | 'defaultView' | 'showWhen' | 'importKey'
      >
    >
  ): Promise<Jar> {
    const existing = await this.getJarById(jarId)
    if (!existing) throw new Error(`Jar ${jarId} not found`)
    const nextDesc =
      patch.description !== undefined
        ? patch.description.trim()
          ? clampText(patch.description.trim(), LIMITS.JAR_DESCRIPTION)
          : undefined
        : existing.description
    const updated: Jar = {
      ...existing,
      ...patch,
      title: patch.title !== undefined ? clampText(patch.title, LIMITS.SECTION_NAME) : existing.title,
      description: nextDesc,
      updatedAt: Date.now(),
    }
    await this.db.jars.put(updated)
    return updated
  }

  async reorderJars(orderedIds: string[]): Promise<void> {
    const now = Date.now()
    await this.db.transaction('rw', this.db.jars, async () => {
      for (let i = 0; i < orderedIds.length; i++) {
        await this.db.jars.update(orderedIds[i], { order: i + 1, updatedAt: now })
      }
    })
  }

  async retireJar(jarId: string, validTo?: string): Promise<void> {
    const endDate = validTo || (await this.getLogicalTodayStr())
    await this.db.jars.update(jarId, { validTo: endDate, updatedAt: Date.now() })
  }

  async restoreJar(jarId: string): Promise<void> {
    await this.db.jars.update(jarId, { validTo: null, updatedAt: Date.now() })
  }

  async softDeleteJar(jarId: string): Promise<void> {
    const now = Date.now()
    await this.db.transaction('rw', [this.db.jars, this.db.trinkets, this.db.qubits], async () => {
      await this.db.jars.update(jarId, { deletedAt: now, updatedAt: now })
      const trinkets = await this.db.trinkets.where('jarId').equals(jarId).toArray()
      for (const tr of trinkets) {
        await this.db.trinkets.update(tr.id, { deletedAt: now, updatedAt: now })
        const qubits = await this.db.qubits.where('trinketId').equals(tr.id).toArray()
        for (const q of qubits) {
          await this.db.qubits.update(q.id, { deletedAt: now, updatedAt: now })
        }
      }
    })
  }

  // --- TRINKETS ---

  async getTrinkets(
    jarId?: string,
    options: { includeRetired?: boolean } = {}
  ): Promise<Trinket[]> {
    const base = jarId
      ? await this.db.trinkets.where('jarId').equals(jarId).sortBy('order')
      : await this.db.trinkets.orderBy('order').toArray()
    return base.filter((t) => !t.deletedAt && (options.includeRetired || !t.validTo))
  }

  async getRetiredTrinkets(jarId?: string): Promise<Trinket[]> {
    const base = jarId
      ? await this.db.trinkets.where('jarId').equals(jarId).sortBy('order')
      : await this.db.trinkets.orderBy('order').toArray()
    return base.filter((t) => !t.deletedAt && Boolean(t.validTo))
  }

  async getTrinketById(id: string): Promise<Trinket | undefined> {
    const tr = await this.db.trinkets.get(id)
    return tr && !tr.deletedAt ? tr : undefined
  }

  async getTrinketByImportKey(importKey: string): Promise<Trinket | undefined> {
    const list = await this.db.trinkets.where('importKey').equals(importKey).toArray()
    return list.find((t) => !t.deletedAt)
  }

  async getPinnedCaptureTrinkets(): Promise<Trinket[]> {
    const all = await this.getTrinkets()
    return all.filter((t) => Boolean(t.pinToCapture)).slice(0, MAX_PINNED_CAPTURE_TRINKETS)
  }

  private async assertPinLimitAvailable(excludeTrinketId?: string): Promise<void> {
    const pinned = await this.getTrinkets()
    const count = pinned.filter((t) => t.pinToCapture && t.id !== excludeTrinketId).length
    if (count >= MAX_PINNED_CAPTURE_TRINKETS) {
      throw new Error(`At most ${MAX_PINNED_CAPTURE_TRINKETS} trinkets can be pinned to quick capture`)
    }
  }

  async createTrinket(params: {
    id?: string
    jarId: string
    title: string
    icon?: string
    color?: Jar['color']
    shape?: Trinket['shape']
    order?: number
    repeats?: boolean
    label?: TrinketLabelConfig
    rating?: TrinketRatingConfig
    children?: string[]
    suggestOnTag?: boolean
    tagLabel?: boolean
    pinToCapture?: boolean
    showWhen?: ShowWhenRule
    importKey?: string
    validFrom?: string
  }): Promise<Trinket> {
    if (params.pinToCapture) {
      await this.assertPinLimitAvailable(params.id)
    }
    const now = Date.now()
    const existing = await this.getTrinkets(params.jarId, { includeRetired: true })
    const maxOrder = existing.reduce((max, t) => Math.max(max, t.order), 0)
    const validFrom = params.validFrom || (await this.getLogicalTodayStr())
    const trinket: Trinket = {
      id: params.id || generateUUIDv7(now),
      jarId: params.jarId,
      title: clampText(params.title.trim() || 'Untitled trinket', LIMITS.QUESTION_LABEL),
      icon: params.icon,
      color: params.color ?? 'amber',
      shape: params.shape ?? DEFAULT_TRINKET_SHAPE,
      order: params.order ?? maxOrder + 1,
      repeats: params.repeats ?? false,
      label: params.label ?? { mode: 'none' },
      rating: params.rating ?? { mode: 'none' },
      children: params.children ?? [],
      suggestOnTag: params.suggestOnTag ?? true,
      tagLabel:
        params.label?.mode === 'auto'
          ? false
          : params.tagLabel ?? true,
      pinToCapture: params.pinToCapture ?? false,
      showWhen: params.showWhen,
      importKey: params.importKey,
      validFrom,
      validTo: null,
      createdAt: now,
      updatedAt: now,
    }
    await this.db.trinkets.put(trinket)
    return trinket
  }

  async updateTrinket(
    trinketId: string,
    patch: Partial<
      Pick<
        Trinket,
        | 'jarId'
        | 'title'
        | 'icon'
        | 'color'
        | 'shape'
        | 'order'
        | 'repeats'
        | 'label'
        | 'rating'
        | 'children'
        | 'suggestOnTag'
        | 'tagLabel'
        | 'pinToCapture'
        | 'showWhen'
        | 'importKey'
      >
    >
  ): Promise<Trinket> {
    const existing = await this.getTrinketById(trinketId)
    if (!existing) throw new Error(`Trinket ${trinketId} not found`)
    if (patch.pinToCapture && !existing.pinToCapture) {
      await this.assertPinLimitAvailable(trinketId)
    }
    const updated: Trinket = {
      ...existing,
      ...patch,
      title: patch.title !== undefined ? clampText(patch.title, LIMITS.QUESTION_LABEL) : existing.title,
      updatedAt: Date.now(),
    }
    await this.db.trinkets.put(updated)
    return updated
  }

  async reorderTrinkets(jarId: string, orderedIds: string[]): Promise<void> {
    const now = Date.now()
    await this.db.transaction('rw', this.db.trinkets, async () => {
      for (let i = 0; i < orderedIds.length; i++) {
        await this.db.trinkets.update(orderedIds[i], { jarId, order: i + 1, updatedAt: now })
      }
    })
  }

  async retireTrinket(trinketId: string, validTo?: string): Promise<void> {
    const endDate = validTo || (await this.getLogicalTodayStr())
    await this.db.trinkets.update(trinketId, {
      validTo: endDate,
      pinToCapture: false,
      updatedAt: Date.now(),
    })
  }

  async restoreTrinket(trinketId: string): Promise<void> {
    await this.db.trinkets.update(trinketId, { validTo: null, updatedAt: Date.now() })
  }

  async softDeleteTrinket(trinketId: string): Promise<void> {
    const now = Date.now()
    await this.db.transaction('rw', [this.db.trinkets, this.db.qubits], async () => {
      await this.db.trinkets.update(trinketId, { deletedAt: now, pinToCapture: false, updatedAt: now })
      const qubits = await this.db.qubits.where('trinketId').equals(trinketId).toArray()
      for (const q of qubits) {
        await this.db.qubits.update(q.id, { deletedAt: now, updatedAt: now })
      }
    })
  }

  // --- QUBITS ---

  async getQubits(
    trinketId?: string,
    options: { includeRetired?: boolean } = {}
  ): Promise<Qubit[]> {
    const base = trinketId
      ? await this.db.qubits.where('trinketId').equals(trinketId).sortBy('order')
      : await this.db.qubits.orderBy('order').toArray()
    return base.filter((q) => !q.deletedAt && (options.includeRetired || !q.validTo))
  }

  async getRetiredQubits(trinketId?: string): Promise<Qubit[]> {
    const base = trinketId
      ? await this.db.qubits.where('trinketId').equals(trinketId).sortBy('order')
      : await this.db.qubits.orderBy('order').toArray()
    return base.filter((q) => !q.deletedAt && Boolean(q.validTo))
  }

  async getQubitById(id: string): Promise<Qubit | undefined> {
    const q = await this.db.qubits.get(id)
    return q && !q.deletedAt ? q : undefined
  }

  async getQubitByImportKey(importKey: string): Promise<Qubit | undefined> {
    const list = await this.db.qubits.where('importKey').equals(importKey).toArray()
    return list.find((q) => !q.deletedAt)
  }

  async createQubit(params: {
    id?: string
    trinketId: string
    kind: QubitKind
    title: string
    order?: number
    level?: QubitLevel
    config?: QubitConfig
    inherit?: boolean
    showInCalendar?: boolean
    showOnCycle?: boolean
    showWhen?: ShowWhenRule
    importKey?: string
    validFrom?: string
  }): Promise<Qubit> {
    const now = Date.now()
    const existing = await this.getQubits(params.trinketId, { includeRetired: true })
    const maxOrder = existing.reduce((max, q) => Math.max(max, q.order), 0)
    const defaultInherit = params.kind === 'time' || params.kind === 'library'
    const validFrom = params.validFrom || (await this.getLogicalTodayStr())
    const baseCfg = (params.config ?? {}) as Record<string, unknown>
    const resolvedConfig: QubitConfig =
      params.kind === 'yesno'
        ? { ...baseCfg, noOnSavedDay: baseCfg.noOnSavedDay !== false }
        : params.kind === 'text'
          ? {
              ...baseCfg,
              multiline: baseCfg.multiline !== false,
              tags: baseCfg.tags !== false,
            }
          : (params.config ?? {})
    const qubit: Qubit = {
      id: params.id || generateUUIDv7(now),
      trinketId: params.trinketId,
      kind: params.kind,
      title: clampText(params.title.trim() || 'Untitled qubit', LIMITS.PART_LABEL),
      order: params.order ?? maxOrder + 1,
      level: params.level ?? 'extra',
      config: resolvedConfig,
      inherit: params.inherit ?? defaultInherit,
      showInCalendar: params.showInCalendar,
      showOnCycle: params.showOnCycle,
      showWhen: params.showWhen,
      importKey: params.importKey,
      validFrom,
      validTo: null,
      createdAt: now,
      updatedAt: now,
    }
    await this.db.qubits.put(qubit)
    return qubit
  }

  /**
   * Validates that an in-place qubit edit does not change its meaning (kind, library, or unit).
   */
  assertNoMeaningChange(existing: Qubit, nextKind?: QubitKind, nextConfig?: QubitConfig): void {
    if (nextKind && nextKind !== existing.kind) {
      throw new QubitMeaningChangeError(
        `Cannot change qubit "${existing.title}" from ${existing.kind} to ${nextKind}. Retire this qubit and create a new one instead.`
      )
    }
    if (existing.kind === 'library' && nextConfig) {
      const oldLib = (existing.config as LibraryQubitConfig).libraryId
      const newLib = (nextConfig as LibraryQubitConfig).libraryId
      if (newLib && oldLib && newLib !== oldLib) {
        throw new QubitMeaningChangeError(
          `Cannot change the library of "${existing.title}". Retire this qubit and create a new one instead.`
        )
      }
    }
    if (existing.kind === 'number' && nextConfig) {
      const oldUnit = ((existing.config as NumberQubitConfig).unit || '').trim()
      const newUnit = ((nextConfig as NumberQubitConfig).unit || '').trim()
      if (newUnit !== oldUnit) {
        throw new QubitMeaningChangeError(
          `Cannot change the unit of "${existing.title}" (${oldUnit || 'none'} -> ${newUnit || 'none'}). Retire this qubit and create a new one instead.`
        )
      }
    }
  }

  async updateQubit(
    qubitId: string,
    patch: Partial<
      Pick<
        Qubit,
        | 'title'
        | 'kind'
        | 'order'
        | 'level'
        | 'config'
        | 'inherit'
        | 'showInCalendar'
        | 'showOnCycle'
        | 'showWhen'
        | 'importKey'
      >
    >
  ): Promise<Qubit> {
    const existing = await this.getQubitById(qubitId)
    if (!existing) throw new Error(`Qubit ${qubitId} not found`)
    this.assertNoMeaningChange(existing, patch.kind, patch.config)

    const updated: Qubit = {
      ...existing,
      ...patch,
      kind: existing.kind,
      title: patch.title !== undefined ? clampText(patch.title, LIMITS.PART_LABEL) : existing.title,
      updatedAt: Date.now(),
    }
    await this.db.qubits.put(updated)
    return updated
  }

  /**
   * Retires an existing qubit and creates a fresh qubit in its place (when changing kind, library, or unit).
   */
  async retireAndCreateNewQubit(
    oldQubitId: string,
    replacement: {
      title: string
      kind: QubitKind
      level?: QubitLevel
      config?: QubitConfig
      inherit?: boolean
      showInCalendar?: boolean
      showOnCycle?: boolean
      showWhen?: ShowWhenRule
    },
    effectiveDate?: string
  ): Promise<{ retired: Qubit; created: Qubit }> {
    const effDate = effectiveDate || (await this.getLogicalTodayStr())
    const oldQubit = await this.getQubitById(oldQubitId)
    if (!oldQubit) throw new Error(`Qubit ${oldQubitId} not found`)

    const now = Date.now()
    const retired: Qubit = {
      ...oldQubit,
      validTo: effDate,
      importKey: undefined,
      updatedAt: now,
    }
    const created: Qubit = {
      id: generateUUIDv7(now + 1),
      trinketId: oldQubit.trinketId,
      kind: replacement.kind,
      title: clampText(replacement.title.trim() || oldQubit.title, LIMITS.PART_LABEL),
      order: oldQubit.order,
      level: replacement.level ?? oldQubit.level,
      config: replacement.config ?? {},
      inherit: replacement.inherit ?? (replacement.kind === 'time' || replacement.kind === 'library'),
      showInCalendar: replacement.showInCalendar ?? oldQubit.showInCalendar,
      showOnCycle: replacement.showOnCycle ?? oldQubit.showOnCycle,
      showWhen: replacement.showWhen,
      validFrom: effDate,
      validTo: null,
      createdAt: now,
      updatedAt: now,
    }

    await this.db.transaction('rw', this.db.qubits, async () => {
      await this.db.qubits.put(retired)
      await this.db.qubits.put(created)

      const siblings = await this.db.qubits
        .where('trinketId')
        .equals(oldQubit.trinketId)
        .filter((q) => !q.deletedAt && !q.validTo && q.id !== oldQubitId)
        .toArray()

      for (const sib of siblings) {
        if (sib.showWhen?.answer?.qubitId === oldQubitId) {
          const restRule: ShowWhenRule = { ...sib.showWhen }
          delete restRule.answer
          const nextShowWhen = Object.keys(restRule).length > 0 ? restRule : undefined
          await this.db.qubits.update(sib.id, {
            showWhen: nextShowWhen,
            updatedAt: now,
          })
        }
      }
    })

    return { retired, created }
  }

  async reorderQubits(trinketId: string, orderedIds: string[]): Promise<void> {
    const now = Date.now()
    await this.db.transaction('rw', this.db.qubits, async () => {
      for (let i = 0; i < orderedIds.length; i++) {
        await this.db.qubits.update(orderedIds[i], { trinketId, order: i + 1, updatedAt: now })
      }
    })
  }

  async retireQubit(qubitId: string, validTo?: string): Promise<void> {
    const endDate = validTo || (await this.getLogicalTodayStr())
    await this.db.qubits.update(qubitId, { validTo: endDate, updatedAt: Date.now() })
  }

  async restoreQubit(qubitId: string): Promise<void> {
    await this.db.qubits.update(qubitId, { validTo: null, updatedAt: Date.now() })
  }

  async softDeleteQubit(qubitId: string): Promise<void> {
    await this.db.qubits.update(qubitId, { deletedAt: Date.now(), updatedAt: Date.now() })
  }
}
