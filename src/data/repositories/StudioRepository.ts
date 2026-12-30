import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import {
  MAX_PINNED_CAPTURE_TRINKETS,
  type ChoiceQubitConfig,
  type Jar,
  type JarLayout,
  type LibraryQubitConfig,
  type NumberQubitConfig,
  type Qubit,
  type QubitConfig,
  type QubitKind,
  type QubitLevel,
  type ShowWhenRule,
  type Trinket,
  type TrinketLabelConfig,
} from '../types'
import { generateUUIDv7 } from '../../core/ids'
import { logicalDateFromBoundary } from '../../core/logicalDay'
import { SETTING_DB_KEYS } from '../../core/settings'
import type { ColorKey } from '../../core/colors'
import { scheduleFullFactsRebuild } from './FactsRepository'
import { scheduleFullSearchIndexRebuild } from './SearchIndexRepository'
import {
  pickRandomJarColor,
  pickRandomStudioIcon,
  pickRandomTrinketShape,
} from '../../core/studioDefaults'
import { LIMITS, clampText } from '../../core/limits'
import { fillBlankChoiceOptionTitles, MAX_CHOICE_OPTIONS } from '../../core/choice'
import { isValidStudioKey, slugifyStudioKey } from '../../core/studioKeys'
import { closeActiveIntervals, reopenActiveIntervals } from '../../core/effectiveDating'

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

  /**
   * Executes a multi-table Studio save/library commit inside one atomic Dexie transaction.
   */
  async runAtomicTransaction<T>(fn: () => Promise<T>): Promise<T> {
    await this.db.refreshChapterGuardCache()
    return this.db.transaction(
      'rw',
      [
        this.db.libraries,
        this.db.items,
        this.db.jars,
        this.db.trinkets,
        this.db.qubits,
        this.db.drafts,
        this.db.answerLinks,
        this.db.answers,
        this.db.entries,
        this.db.entryLinks,
        this.db.spans,
        this.db.days,
        this.db.chapters,
        this.db.settings,
      ],
      fn
    )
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
    icon?: string
    color?: ColorKey
    order?: number
    layout?: JarLayout
    showWhen?: ShowWhenRule
    importKey?: string
    validFrom?: string
  }): Promise<Jar> {
    const now = Date.now()
    const existing = await this.getJars({ includeRetired: true })
    const activeJars = existing.filter((j) => !j.validTo)
    const maxOrder = existing.reduce((max, j) => Math.max(max, j.order), 0)
    const validFrom = params.validFrom || (await this.getLogicalTodayStr())
    const cleanDesc = params.description?.trim()
    const resolvedIcon = params.icon || pickRandomStudioIcon(activeJars.map((j) => j.icon))
    const resolvedColor = params.color || pickRandomJarColor(activeJars.map((j) => j.color))
    const resolvedTitle = clampText(params.title.trim() || `Jar ${activeJars.length + 1}`, LIMITS.SECTION_NAME)
    const usedJarKeys = new Set(existing.map((j) => j.importKey).filter((k): k is string => Boolean(k)))
    const resolvedImportKey = isValidStudioKey(params.importKey)
      ? params.importKey
      : slugifyStudioKey(resolvedTitle, 'jar', usedJarKeys)
    const jar: Jar = {
      id: params.id || generateUUIDv7(now),
      title: resolvedTitle,
      ...(cleanDesc ? { description: clampText(cleanDesc, LIMITS.JAR_DESCRIPTION) } : {}),
      icon: resolvedIcon,
      color: resolvedColor,
      order: params.order ?? maxOrder + 1,
      layout: params.layout ?? 'tiles',
      showWhen: params.showWhen,
      importKey: resolvedImportKey,
      validFrom,
      validTo: null,
      activeIntervals: [{ from: validFrom, to: null }],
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
        'title' | 'description' | 'icon' | 'color' | 'order' | 'layout' | 'showWhen' | 'importKey'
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
    const now = Date.now()
    const updated: Jar = {
      ...existing,
      ...patch,
      title: patch.title !== undefined ? clampText(patch.title, LIMITS.SECTION_NAME) : existing.title,
      description: nextDesc,
      updatedAt: now,
    }

    const layoutChanged = patch.layout !== undefined && patch.layout !== existing.layout
    if (!layoutChanged) {
      await this.db.jars.put(updated)
      return updated
    }

    await this.db.transaction('rw', [this.db.jars, this.db.trinkets, this.db.drafts], async () => {
      await this.db.jars.put(updated)
      await this.db.drafts.where('jarId').equals(jarId).delete()

      if (updated.layout === 'form') {
        const allTrinkets = await this.db.trinkets.toArray()
        const checkInTrinketIds = new Set(
          allTrinkets.filter((t) => !t.deletedAt && t.jarId === jarId).map((t) => t.id)
        )
        const allJars = await this.db.jars.toArray()
        const formJarIds = new Set(
          allJars
            .filter((j) => !j.deletedAt && (j.id === jarId ? updated.layout : j.layout) === 'form')
            .map((j) => j.id)
        )
        const allCheckInTrinketIds = new Set(
          allTrinkets.filter((t) => !t.deletedAt && formJarIds.has(t.jarId)).map((t) => t.id)
        )
        for (const tr of allTrinkets) {
          if (tr.deletedAt) continue
          const inJar = checkInTrinketIds.has(tr.id)
          const filteredChildren = tr.children.filter((cid) => !allCheckInTrinketIds.has(cid))
          const childrenChanged = filteredChildren.length !== tr.children.length
          if ((inJar && tr.pinToCapture) || childrenChanged) {
            await this.db.trinkets.update(tr.id, {
              ...(inJar ? { pinToCapture: false } : {}),
              children: filteredChildren,
              updatedAt: now,
            })
          }
        }
      }
    })
    scheduleFullFactsRebuild(this.db)
    scheduleFullSearchIndexRebuild(this.db)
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
    const now = Date.now()
    await this.db.transaction('rw', [this.db.jars, this.db.trinkets, this.db.qubits], async () => {
      const jar = await this.db.jars.get(jarId)
      if (!jar || jar.deletedAt) return
      await this.db.jars.put({
        ...jar,
        validTo: endDate,
        activeIntervals: closeActiveIntervals(jar.activeIntervals, jar.validFrom, endDate),
        updatedAt: now,
      })
      const childTrinkets = await this.db.trinkets.where('jarId').equals(jarId).toArray()
      for (const tr of childTrinkets) {
        if (tr.deletedAt || tr.validTo) continue
        await this.db.trinkets.put({
          ...tr,
          validTo: endDate,
          activeIntervals: closeActiveIntervals(tr.activeIntervals, tr.validFrom, endDate),
          pinToCapture: false,
          updatedAt: now,
        })
        const childQubits = await this.db.qubits.where('trinketId').equals(tr.id).toArray()
        for (const q of childQubits) {
          if (q.deletedAt || q.validTo) continue
          await this.db.qubits.put({
            ...q,
            validTo: endDate,
            activeIntervals: closeActiveIntervals(q.activeIntervals, q.validFrom, endDate),
            updatedAt: now,
          })
        }
      }
    })
    scheduleFullFactsRebuild(this.db)
  }

  async restoreJar(jarId: string, reopenDate?: string): Promise<void> {
    const effDate = reopenDate || (await this.getLogicalTodayStr())
    const jar = await this.db.jars.get(jarId)
    if (!jar || jar.deletedAt) return
    await this.db.jars.put({
      ...jar,
      validTo: null,
      activeIntervals: reopenActiveIntervals(jar.activeIntervals, jar.validFrom, jar.validTo, effDate),
      updatedAt: Date.now(),
    })
    scheduleFullFactsRebuild(this.db)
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
    shape?: Trinket['shape']
    order?: number
    repeats?: boolean
    label?: TrinketLabelConfig
    children?: string[]
    suggestOnTag?: boolean
    tagLabel?: boolean
    pinToCapture?: boolean
    showWhen?: ShowWhenRule
    importKey?: string
    validFrom?: string
  }): Promise<Trinket> {
    const targetJar = await this.getJarById(params.jarId)
    if (targetJar?.layout === 'form' && params.pinToCapture) {
      throw new Error('Check-in jar trinkets cannot be pinned to quick capture')
    }
    if (params.pinToCapture) {
      await this.assertPinLimitAvailable(params.id)
    }
    const allJars = await this.getJars({ includeRetired: true })
    const formJarIds = new Set(allJars.filter((j) => j.layout === 'form').map((j) => j.id))
    const allTrinkets = await this.getTrinkets(undefined, { includeRetired: true })
    const checkInTrinketIds = new Set(
      allTrinkets.filter((t) => formJarIds.has(t.jarId)).map((t) => t.id)
    )
    const now = Date.now()
    const existing = await this.getTrinkets(params.jarId, { includeRetired: true })
    const maxOrder = existing.reduce((max, t) => Math.max(max, t.order), 0)
    const validFrom = params.validFrom || (await this.getLogicalTodayStr())
    const activeInJar = existing.filter((t) => !t.validTo)
    const resolvedIcon =
      params.icon ??
      pickRandomStudioIcon(activeInJar.map((t) => t.icon).filter((i): i is string => Boolean(i)))
    const resolvedShape =
      params.shape ??
      pickRandomTrinketShape(
        activeInJar.map((t) => t.shape).filter((s): s is NonNullable<Trinket['shape']> => Boolean(s))
      )
    const resolvedTitle = clampText(params.title.trim() || `Trinket ${activeInJar.length + 1}`, LIMITS.QUESTION_LABEL)
    const usedTrinketKeys = new Set(allTrinkets.map((t) => t.importKey).filter((k): k is string => Boolean(k)))
    const resolvedImportKey = isValidStudioKey(params.importKey)
      ? params.importKey
      : slugifyStudioKey(resolvedTitle, 'trinket', usedTrinketKeys)
    const trinket: Trinket = {
      id: params.id || generateUUIDv7(now),
      jarId: params.jarId,
      title: resolvedTitle,
      icon: resolvedIcon,
      shape: resolvedShape,
      order: params.order ?? maxOrder + 1,
      repeats: params.repeats ?? true,
      label: params.label ?? { mode: 'none' },
      children: (params.children ?? []).filter((cid) => !checkInTrinketIds.has(cid)),
      suggestOnTag: params.suggestOnTag ?? true,
      tagLabel:
        params.label?.mode === 'auto'
          ? false
          : params.tagLabel ?? true,
      pinToCapture: targetJar?.layout === 'form' ? false : (params.pinToCapture ?? false),
      showWhen: params.showWhen,
      importKey: resolvedImportKey,
      validFrom,
      validTo: null,
      activeIntervals: [{ from: validFrom, to: null }],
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
        | 'shape'
        | 'order'
        | 'repeats'
        | 'label'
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
    const targetJarId = patch.jarId ?? existing.jarId
    const targetJar = await this.getJarById(targetJarId)
    const movingIntoCheckIn =
      Boolean(patch.jarId && patch.jarId !== existing.jarId) && targetJar?.layout === 'form'

    if (!movingIntoCheckIn && targetJar?.layout === 'form' && patch.pinToCapture) {
      throw new Error('Check-in jar trinkets cannot be pinned to quick capture')
    }
    const nextPin = movingIntoCheckIn ? false : patch.pinToCapture
    if (nextPin && !existing.pinToCapture) {
      await this.assertPinLimitAvailable(trinketId)
    }

    const allJars = await this.getJars({ includeRetired: true })
    const formJarIds = new Set(allJars.filter((j) => j.layout === 'form').map((j) => j.id))
    const allTrinkets = await this.getTrinkets(undefined, { includeRetired: true })
    const checkInTrinketIds = new Set(
      allTrinkets
        .filter((t) => {
          const effJarId = t.id === trinketId ? targetJarId : t.jarId
          return formJarIds.has(effJarId)
        })
        .map((t) => t.id)
    )
    const now = Date.now()
    const filteredChildren = (patch.children ?? existing.children).filter(
      (cid) => !checkInTrinketIds.has(cid)
    )
    const updated: Trinket = {
      ...existing,
      ...patch,
      ...(movingIntoCheckIn ? { pinToCapture: false } : {}),
      children: filteredChildren,
      title: patch.title !== undefined ? clampText(patch.title, LIMITS.QUESTION_LABEL) : existing.title,
      updatedAt: now,
    }

    if (movingIntoCheckIn) {
      await this.db.transaction('rw', [this.db.trinkets], async () => {
        await this.db.trinkets.put(updated)
        for (const other of allTrinkets) {
          if (other.id === trinketId) continue
          const cleaned = other.children.filter((cid) => !checkInTrinketIds.has(cid))
          if (cleaned.length !== other.children.length) {
            await this.db.trinkets.update(other.id, { children: cleaned, updatedAt: now })
          }
        }
      })
    } else {
      await this.db.trinkets.put(updated)
    }
    scheduleFullFactsRebuild(this.db)
    scheduleFullSearchIndexRebuild(this.db)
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
    const now = Date.now()
    await this.db.transaction('rw', [this.db.trinkets, this.db.qubits], async () => {
      const tr = await this.db.trinkets.get(trinketId)
      if (!tr || tr.deletedAt) return
      await this.db.trinkets.put({
        ...tr,
        validTo: endDate,
        activeIntervals: closeActiveIntervals(tr.activeIntervals, tr.validFrom, endDate),
        pinToCapture: false,
        updatedAt: now,
      })
      const childQubits = await this.db.qubits.where('trinketId').equals(trinketId).toArray()
      for (const q of childQubits) {
        if (q.deletedAt || q.validTo) continue
        await this.db.qubits.put({
          ...q,
          validTo: endDate,
          activeIntervals: closeActiveIntervals(q.activeIntervals, q.validFrom, endDate),
          updatedAt: now,
        })
      }
    })
    scheduleFullFactsRebuild(this.db)
  }

  async restoreTrinket(trinketId: string, reopenDate?: string): Promise<void> {
    const effDate = reopenDate || (await this.getLogicalTodayStr())
    const tr = await this.db.trinkets.get(trinketId)
    if (!tr || tr.deletedAt) return
    await this.db.trinkets.put({
      ...tr,
      validTo: null,
      activeIntervals: reopenActiveIntervals(tr.activeIntervals, tr.validFrom, tr.validTo, effDate),
      updatedAt: Date.now(),
    })
    scheduleFullFactsRebuild(this.db)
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
    showInCalendar?: boolean
    showOnCycle?: boolean
    showWhen?: ShowWhenRule
    importKey?: string
    validFrom?: string
  }): Promise<Qubit> {
    const now = Date.now()
    const [existing, allQubits] = await Promise.all([
      this.getQubits(params.trinketId, { includeRetired: true }),
      this.getQubits(undefined, { includeRetired: true }),
    ])
    const activeInTrinket = existing.filter((q) => !q.validTo)
    const maxOrder = existing.reduce((max, q) => Math.max(max, q.order), 0)
    const validFrom = params.validFrom || (await this.getLogicalTodayStr())
    const baseCfg = (params.config ?? {}) as Record<string, unknown>
    const resolvedConfig: QubitConfig =
      params.kind === 'yesno'
        ? (() => {
            const rawMode = baseCfg.unansweredOnSavedDay
            const mode =
              rawMode === 'null' || rawMode === 'no' || rawMode === 'yes'
                ? rawMode
                : baseCfg.noOnSavedDay === false
                  ? 'null'
                  : 'no'
            return {
              ...baseCfg,
              unansweredOnSavedDay: mode,
              noOnSavedDay: mode !== 'null',
            }
          })()
        : params.kind === 'choice'
          ? (() => {
              const rawOpts = Array.isArray(baseCfg.options)
                ? (baseCfg.options as ChoiceQubitConfig['options'])
                : []
              const filled = fillBlankChoiceOptionTitles(rawOpts).slice(0, MAX_CHOICE_OPTIONS)
              const usedOptKeys = new Set<string>()
              const normalizedOpts = filled.map((opt) => {
                const optKey = isValidStudioKey(opt.importKey) && !opt.importKey.includes('__')
                  ? (usedOptKeys.add(opt.importKey), opt.importKey)
                  : slugifyStudioKey(opt.title, 'option', usedOptKeys, true)
                return {
                  ...opt,
                  id: opt.id || generateUUIDv7(now),
                  importKey: optKey,
                }
              })
              return {
                mode: baseCfg.mode === 'multi' ? 'multi' : 'single',
                display: baseCfg.display === 'dropdown' ? 'dropdown' : 'buttons',
                options: normalizedOpts,
                unansweredOnSavedDay: baseCfg.unansweredOnSavedDay === 'null' ? 'null' : 'no',
              } satisfies ChoiceQubitConfig
            })()
          : params.kind === 'text'
            ? {
                ...baseCfg,
                multiline: baseCfg.multiline !== false,
                tags: baseCfg.tags !== false,
              }
            : (params.config ?? {})
    const resolvedTitle = clampText(params.title.trim() || `Qubit ${activeInTrinket.length + 1}`, LIMITS.PART_LABEL)
    const usedQubitKeys = new Set(allQubits.map((q) => q.importKey).filter((k): k is string => Boolean(k)))
    const resolvedImportKey = isValidStudioKey(params.importKey)
      ? params.importKey
      : slugifyStudioKey(resolvedTitle, 'qubit', usedQubitKeys, params.kind === 'choice')
    const qubit: Qubit = {
      id: params.id || generateUUIDv7(now),
      trinketId: params.trinketId,
      kind: params.kind,
      title: resolvedTitle,
      order: params.order ?? maxOrder + 1,
      level: params.level ?? 'extra',
      config: resolvedConfig,
      showInCalendar: params.showInCalendar,
      showOnCycle: params.showOnCycle,
      showWhen: params.showWhen,
      importKey: resolvedImportKey,
      validFrom,
      validTo: null,
      activeIntervals: [{ from: validFrom, to: null }],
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
    scheduleFullFactsRebuild(this.db)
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
      activeIntervals: closeActiveIntervals(oldQubit.activeIntervals, oldQubit.validFrom, effDate),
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
      showInCalendar: replacement.showInCalendar ?? oldQubit.showInCalendar,
      showOnCycle: replacement.showOnCycle ?? oldQubit.showOnCycle,
      showWhen: replacement.showWhen,
      validFrom: effDate,
      validTo: null,
      activeIntervals: [{ from: effDate, to: null }],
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
    const q = await this.db.qubits.get(qubitId)
    if (!q || q.deletedAt) return
    await this.db.qubits.put({
      ...q,
      validTo: endDate,
      activeIntervals: closeActiveIntervals(q.activeIntervals, q.validFrom, endDate),
      updatedAt: Date.now(),
    })
    scheduleFullFactsRebuild(this.db)
  }

  async restoreQubit(qubitId: string, reopenDate?: string): Promise<void> {
    const effDate = reopenDate || (await this.getLogicalTodayStr())
    const q = await this.db.qubits.get(qubitId)
    if (!q || q.deletedAt) return
    await this.db.qubits.put({
      ...q,
      validTo: null,
      activeIntervals: reopenActiveIntervals(q.activeIntervals, q.validFrom, q.validTo, effDate),
      updatedAt: Date.now(),
    })
    scheduleFullFactsRebuild(this.db)
  }

  async softDeleteQubit(qubitId: string): Promise<void> {
    await this.db.qubits.update(qubitId, { deletedAt: Date.now(), updatedAt: Date.now() })
  }
}
