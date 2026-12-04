import type { Transaction } from 'dexie'
import type { TrinqleDB } from './db'
import { db as defaultDb } from './db'
import {
  CURRENT_SCHEMA_VERSION,
  WORDS_LIBRARY_ID,
  WORDS_LIBRARY_NAME,
  getFixedScaleDivisions,
  type AnswerLink,
  type Chapter,
  type LibraryConfig,
  type ReflectionBlock,
  type ScaleConfig,
  type ScaleDisplayType,
  type ShowWhenRule,
} from './types'
import { generateUUIDv7 } from '../core/ids'
import { legacyRatingToDayRating } from '../core/colors'
import { LIMITS, clampText } from '../core/limits'

const MIGRATION_FLAG_KEY = 'migration_lib_ids_v1'

interface LegacySectionRow {
  id: string
  scope?: 'daily' | 'weekly' | 'chapterEnd'
  [key: string]: unknown
}

interface LegacyQuestionRow {
  id: string
  sectionId: string
  special?: string
  schedule?: { weekdays?: number[]; chapterEnd?: boolean }
  showWhen?: ShowWhenRule
  [key: string]: unknown
}

interface LegacyPartRow {
  id: string
  kind: string
  config?: {
    min?: number
    max?: number
    step?: number
    display?: string
    divisions?: number
    icon?: string
    [key: string]: unknown
  }
  [key: string]: unknown
}

interface LegacyDayRow {
  date: string
  oneliner?: string
  highlights?: string
  overallRating?: number
  dayRating?: 1 | 2 | 3 | 4 | 5
  memorability?: number
  mode?: string
  expandedMore?: boolean
  filledAt?: number
  editedAt?: number
  updatedAt?: number
  [key: string]: unknown
}

interface LegacyChapterRow {
  id: string
  title?: string
  summary?: string
  startDate: string
  plannedEndDate: string
  endDate?: string
  status: 'open' | 'closed'
  themeId: string
  characterId: string
  customPrompts?: Array<{ id: string; label: string; type?: string }>
  photos?: Blob[]
  frozen?: Record<string, unknown>
  reflections?: Chapter['reflections']
  createdAt?: number
  updatedAt?: number
  [key: string]: unknown
}

interface LegacyChapterAnswerRow {
  id: string
  chapterId: string
  promptId: string
  value: unknown
  createdAt?: number
  updatedAt?: number
  deletedAt?: number
}

/**
 * Full Dexie v1 -> v2 schema & content upgrade.
 * Converts live tables to v2 shapes, preserves closed chapters' frozen payloads untouched
 * (moving them into `chapterFrozen` with `schemaVersion: 1`), moves photos to `chapterPhotos`,
 * and migrates `chapterAnswers` + `customPrompts` into `chapter.reflections`.
 */
export async function runV1ToV2Upgrade(tx: Transaction): Promise<void> {
  const now = Date.now()

  // 1. Sections: capture old scope for questions, then strip `scope`
  const oldSectionScope = new Map<string, string>()
  const sectionsTable = tx.table('sections')
  const sections = (await sectionsTable.toArray()) as LegacySectionRow[]
  for (const sec of sections) {
    if (sec.scope) {
      oldSectionScope.set(sec.id, sec.scope)
    }
    const { scope: _removedScope, ...rest } = sec
    await sectionsTable.put(rest)
  }

  // 2. Questions: convert `schedule` / section `scope` -> `showWhen`, strip `schedule` and `special`
  const questionsTable = tx.table('questions')
  const questions = (await questionsTable.toArray()) as LegacyQuestionRow[]
  for (const q of questions) {
    let showWhen = q.showWhen
    const secScope = oldSectionScope.get(q.sectionId)
    if (!showWhen) {
      if (q.schedule?.weekdays && q.schedule.weekdays.length > 0) {
        showWhen = { weekdays: q.schedule.weekdays }
      } else if (secScope === 'weekly') {
        showWhen = { weekdays: [0] }
      } else if (q.schedule?.chapterEnd || secScope === 'chapterEnd') {
        showWhen = { chapterDay: { from: 'end', days: [1] } }
      }
    }
    const { schedule: _removedSched, special: _removedSpecial, ...rest } = q
    await questionsTable.put({
      ...rest,
      ...(showWhen ? { showWhen } : {}),
    })
  }

  // 3. Parts: convert scale config (`min`/`max`/`step` -> `display`/`divisions`)
  const partsTable = tx.table('parts')
  const parts = (await partsTable.toArray()) as LegacyPartRow[]
  const scaleRescaleMap = new Map<string, { min: number; max: number }>()
  for (const p of parts) {
    if (p.kind === 'scale') {
      const cfg = p.config || {}
      const min = typeof cfg.min === 'number' ? cfg.min : 0
      const max = typeof cfg.max === 'number' ? cfg.max : 10
      const display: ScaleDisplayType =
        cfg.display === 'stars' ||
        cfg.display === 'slider' ||
        cfg.display === 'blocks' ||
        cfg.display === 'faces'
          ? cfg.display
          : 'slider'

      const divisions = getFixedScaleDivisions(display)

      if (max > min && (min !== 0 || max !== 10)) {
        scaleRescaleMap.set(p.id, { min, max })
      }

      const nextConfig: ScaleConfig = {
        display: display as ScaleConfig['display'],
        divisions,
        ...(cfg.icon ? { icon: String(cfg.icon) } : {}),
      }
      await partsTable.put({
        ...p,
        config: nextConfig,
      })
    }
  }

  // 4. Answers: rescale non-0..10 scales and ensure createdAt is present
  const answersTable = tx.table('answers')
  const answers = (await answersTable.toArray()) as Array<{
    id: string
    partId: string
    value: unknown
    createdAt?: number
    updatedAt?: number
    [key: string]: unknown
  }>
  for (const ans of answers) {
    let nextValue = ans.value
    const bounds = scaleRescaleMap.get(ans.partId)
    if (bounds && typeof ans.value === 'number' && Number.isFinite(ans.value)) {
      const ratio = (ans.value - bounds.min) / (bounds.max - bounds.min)
      nextValue = Math.round(Math.min(10, Math.max(0, ratio * 10)) * 100) / 100
    }
    await answersTable.put({
      ...ans,
      value: nextValue,
      createdAt: ans.createdAt ?? ans.updatedAt ?? now,
    })
  }

  // 5. Days: convert oneliner -> highlights, overallRating -> dayRating, drop removed fields
  const daysTable = tx.table('days')
  const days = (await daysTable.toArray()) as LegacyDayRow[]
  for (const d of days) {
    const highlights = d.highlights ?? d.oneliner
    const dayRating = d.dayRating ?? legacyRatingToDayRating(d.overallRating)
    const updatedAt = d.updatedAt ?? d.editedAt ?? d.filledAt ?? now
    const {
      oneliner: _ol,
      overallRating: _or,
      memorability: _mem,
      mode: _mode,
      expandedMore: _em,
      ...rest
    } = d
    await daysTable.put({
      ...rest,
      ...(highlights !== undefined ? { highlights } : {}),
      ...(dayRating !== undefined ? { dayRating } : {}),
      updatedAt,
    })
  }

  // 6. Libraries: ensure reserved Words library exists
  const libsTable = tx.table('libraries')
  const wordsLib = await libsTable.get(WORDS_LIBRARY_ID)
  if (!wordsLib) {
    await libsTable.put({
      id: WORDS_LIBRARY_ID,
      name: WORDS_LIBRARY_NAME,
      createdAt: now,
      updatedAt: now,
    })
  }

  // 7. Read legacy chapterAnswers before Dexie drops the store after upgrade()
  const chapterAnswersByChapter = new Map<string, LegacyChapterAnswerRow[]>()
  try {
    const caTable = tx.table('chapterAnswers')
    const allCa = (await caTable.toArray()) as LegacyChapterAnswerRow[]
    for (const ca of allCa) {
      if (ca.deletedAt) continue
      const list = chapterAnswersByChapter.get(ca.chapterId) || []
      list.push(ca)
      chapterAnswersByChapter.set(ca.chapterId, list)
    }
  } catch {
    // Store may not exist in synthetic fixtures
  }

  const partLabelMap = new Map(parts.map((p) => [p.id, String((p as { label?: string }).label || p.id)]))

  // 8. Chapters: move photos -> chapterPhotos, frozen -> chapterFrozen (v1 preserved), customPrompts/chapterAnswers -> reflections
  const chaptersTable = tx.table('chapters')
  const chapterPhotosTable = tx.table('chapterPhotos')
  const chapterFrozenTable = tx.table('chapterFrozen')
  const chapters = (await chaptersTable.toArray()) as LegacyChapterRow[]

  for (const ch of chapters) {
    // Move photos into chapterPhotos
    if (Array.isArray(ch.photos) && ch.photos.length > 0) {
      for (let i = 0; i < ch.photos.length; i++) {
        const blob = ch.photos[i]
        if (blob instanceof Blob && blob.size > 0) {
          await chapterPhotosTable.put({
            id: generateUUIDv7(now + i),
            chapterId: ch.id,
            blob,
            order: i,
            isCover: i === 0,
            createdAt: now,
            updatedAt: now,
          })
        }
      }
    }

    // Move frozen into chapterFrozen preserving its legacy v1 format intact (read via version-aware reader)
    if (ch.frozen && typeof ch.frozen === 'object') {
      await chapterFrozenTable.put({
        chapterId: ch.id,
        schemaVersion: 1,
        rendererVersion: 1,
        legacyFrozen: ch.frozen,
        title: ch.title,
        summary: ch.summary,
        startDate: ch.startDate,
        endDate: ch.endDate || ch.plannedEndDate,
        themeId: ch.themeId,
        characterId: ch.characterId,
      })
    }

    // Convert customPrompts + chapterAnswers into reflections blocks
    let reflections = ch.reflections
    if (!reflections) {
      const blocks: ReflectionBlock[] = []
      const promptLabels = new Map<string, string>()
      for (const cp of ch.customPrompts || []) {
        promptLabels.set(cp.id, cp.label)
      }
      const chAnswers = chapterAnswersByChapter.get(ch.id) || []
      chAnswers.forEach((ca, idx) => {
        const textVal =
          ca.value === null || ca.value === undefined ? '' : String(ca.value).trim()
        if (!textVal) return
        const title = promptLabels.get(ca.promptId) || partLabelMap.get(ca.promptId) || 'Reflection'
        blocks.push({
          id: ca.id || generateUUIDv7(now + idx),
          kind: 'custom',
          title: clampText(title, LIMITS.REFLECTION_TITLE),
          text: clampText(textVal, LIMITS.REFLECTION_TEXT),
          order: idx,
          createdAt: ca.createdAt ?? now,
          updatedAt: ca.updatedAt ?? now,
        })
      })
      if (blocks.length > 0) {
        reflections = { version: 1, blocks: blocks.slice(0, LIMITS.MAX_REFLECTION_BLOCKS) }
      }
    }

    const { customPrompts: _cp, photos: _ph, frozen: _fr, ...rest } = ch
    await chaptersTable.put({
      ...rest,
      ...(reflections ? { reflections } : {}),
    })
  }

  // 9. Runs & Insights: remove windowLabel & windows, rename evidenceDays.oneliner -> highlights, add kind
  const runsTable = tx.table('runs')
  const runs = (await runsTable.toArray()) as Array<{
    id: string
    windowLabel?: string
    [key: string]: unknown
  }>
  for (const r of runs) {
    const { windowLabel: _wl, ...rest } = r
    await runsTable.put(rest)
  }

  const insightsTable = tx.table('insights')
  const insights = (await insightsTable.toArray()) as Array<{
    id: string
    windows?: unknown
    kind?: 'numeric' | 'text' | 'target'
    payload?: {
      facts?: string[]
      evidenceDays?: Array<{ date: string; title?: string; oneliner?: string; highlights?: string }>
    }
    [key: string]: unknown
  }>
  for (const ins of insights) {
    const { windows: _w, ...rest } = ins
    const evidenceDays = (ins.payload?.evidenceDays || []).map((ed) => {
      const { oneliner, ...edRest } = ed
      return {
        ...edRest,
        ...(ed.highlights !== undefined
          ? { highlights: ed.highlights }
          : oneliner !== undefined
            ? { highlights: oneliner }
            : {}),
      }
    })
    await insightsTable.put({
      ...rest,
      kind: ins.kind || 'numeric',
      payload: {
        facts: ins.payload?.facts || [],
        evidenceDays,
      },
    })
  }

  // 10. Settings: record schemaVersion = 2
  const settingsTable = tx.table('settings')
  await settingsTable.put({
    key: 'schemaVersion',
    value: CURRENT_SCHEMA_VERSION,
  })
}

/**
 * Idempotently migrates legacy library answers that stored item names (or plain strings)
 * instead of Item.id arrays, and ensures corresponding AnswerLink rows exist.
 */
export async function migrateLegacyLibraryAnswersIfNeeded(
  db: TrinqleDB = defaultDb
): Promise<number> {
  const done = await db.settings.get(MIGRATION_FLAG_KEY)
  if (done?.value === true) return 0

  const parts = await db.parts.filter((p) => !p.deletedAt && p.kind === 'library').toArray()
  if (parts.length === 0) {
    await db.settings.put({ key: MIGRATION_FLAG_KEY, value: true })
    return 0
  }

  const partMap = new Map(parts.map((p) => [p.id, p]))
  const allItems = await db.items.filter((i) => !i.deletedAt).toArray()
  const itemById = new Map(allItems.map((i) => [i.id, i]))

  // libraryId -> lowercased name -> Item
  const itemByLibAndName = new Map<string, Map<string, string>>()
  for (const it of allItems) {
    let inner = itemByLibAndName.get(it.libraryId)
    if (!inner) {
      inner = new Map()
      itemByLibAndName.set(it.libraryId, inner)
    }
    if (!inner.has(it.name.toLowerCase())) {
      inner.set(it.name.toLowerCase(), it.id)
    }
  }

  const libAnswers = await db.answers
    .filter((a) => !a.deletedAt && partMap.has(a.partId))
    .toArray()

  let migratedCount = 0
  const now = Date.now()

  await db.runBypassingClosedGuard(() =>
    db.transaction('rw', [db.answers, db.answerLinks, db.items, db.settings], async () => {
    for (const ans of libAnswers) {
      const part = partMap.get(ans.partId)
      if (!part) continue
      const libId = (part.config as LibraryConfig)?.libraryId || ''
      const rawList: string[] = Array.isArray(ans.value)
        ? ans.value.map(String)
        : typeof ans.value === 'string' && ans.value.trim()
          ? [ans.value.trim()]
          : []

      if (rawList.length === 0) continue

      const resolvedIds: string[] = []
      let changed = !Array.isArray(ans.value)

      for (const token of rawList) {
        if (itemById.has(token)) {
          resolvedIds.push(token)
          continue
        }
        const byName = libId ? itemByLibAndName.get(libId)?.get(token.toLowerCase()) : undefined
        if (byName) {
          resolvedIds.push(byName)
          changed = true
        } else if (libId) {
          const newId = generateUUIDv7(now)
          await db.items.put({
            id: newId,
            libraryId: libId,
            name: token,
            createdAt: now,
            updatedAt: now,
          })
          itemById.set(newId, {
            id: newId,
            libraryId: libId,
            name: token,
            createdAt: now,
            updatedAt: now,
          })
          let inner = itemByLibAndName.get(libId)
          if (!inner) {
            inner = new Map()
            itemByLibAndName.set(libId, inner)
          }
          inner.set(token.toLowerCase(), newId)
          resolvedIds.push(newId)
          changed = true
        } else {
          resolvedIds.push(token)
        }
      }

      if (changed) {
        await db.answers.put({
          ...ans,
          value: resolvedIds,
          updatedAt: now,
        })
        migratedCount++
      }

      const existingLinks = await db.answerLinks.where('answerId').equals(ans.id).toArray()
      const validIdsSet = new Set(resolvedIds)
      const needsLinkRewrite =
        existingLinks.length !== resolvedIds.length ||
        existingLinks.some((l) => !validIdsSet.has(l.itemId))

      if (needsLinkRewrite) {
        await db.answerLinks.where('answerId').equals(ans.id).delete()
        const newLinks: AnswerLink[] = resolvedIds.map((itemId) => ({
          id: generateUUIDv7(now),
          answerId: ans.id,
          date: ans.date,
          libraryId: libId,
          itemId,
          createdAt: now,
          updatedAt: now,
        }))
        if (newLinks.length > 0) {
          await db.answerLinks.bulkPut(newLinks)
        }
      }
    }

    await db.settings.put({ key: MIGRATION_FLAG_KEY, value: true })
  })
  )

  return migratedCount
}

const SCALE_DIVISIONS_FLAG_KEY = 'migration_scale_divisions_v2'

/**
 * Idempotently snaps all scale parts to fixed divisions (slider: 10, blocks: 10, stars: 5, faces: 5)
 * while keeping existing 0..10 normalized answers intact (only clamping out-of-bounds values >10 or <0).
 */
export async function normalizeScaleDivisionsIfNeeded(
  db: TrinqleDB = defaultDb
): Promise<{ partsUpdated: number; answersAdjusted: number }> {
  const done = await db.settings.get(SCALE_DIVISIONS_FLAG_KEY)
  if (done?.value === true) return { partsUpdated: 0, answersAdjusted: 0 }

  const parts = await db.parts.filter((p) => !p.deletedAt && p.kind === 'scale').toArray()
  let partsUpdated = 0
  let answersAdjusted = 0
  const now = Date.now()

  await db.runBypassingClosedGuard(() =>
    db.transaction('rw', [db.parts, db.answers, db.settings], async () => {
      for (const part of parts) {
        const cfg = (part.config || {}) as Partial<ScaleConfig>
        const display: ScaleDisplayType =
          cfg.display === 'stars' ||
          cfg.display === 'slider' ||
          cfg.display === 'blocks' ||
          cfg.display === 'faces'
            ? cfg.display
            : 'slider'
        const fixedDivisions = getFixedScaleDivisions(display)

        if (cfg.display !== display || cfg.divisions !== fixedDivisions) {
          const partAnswers = await db.answers.where('partId').equals(part.id).toArray()
          const maxRaw = partAnswers.reduce((acc, a) => {
            if (typeof a.value === 'number' && Number.isFinite(a.value)) {
              return Math.max(acc, a.value)
            }
            return acc
          }, 0)

          if (maxRaw > 10) {
            const divisor = typeof cfg.divisions === 'number' && cfg.divisions > 10 ? cfg.divisions : maxRaw
            for (const ans of partAnswers) {
              if (typeof ans.value === 'number' && Number.isFinite(ans.value)) {
                const rescaled = Math.round(Math.min(10, Math.max(0, (ans.value / divisor) * 10)) * 100) / 100
                if (rescaled !== ans.value) {
                  await db.answers.put({ ...ans, value: rescaled, updatedAt: now })
                  answersAdjusted++
                }
              }
            }
          } else {
            for (const ans of partAnswers) {
              if (typeof ans.value === 'number' && Number.isFinite(ans.value) && ans.value < 0) {
                await db.answers.put({ ...ans, value: 0, updatedAt: now })
                answersAdjusted++
              }
            }
          }

          await db.parts.put({
            ...part,
            config: {
              ...cfg,
              display,
              divisions: fixedDivisions,
            } as ScaleConfig,
            updatedAt: now,
          })
          partsUpdated++
        }
      }
      await db.settings.put({ key: SCALE_DIVISIONS_FLAG_KEY, value: true })
    })
  )

  return { partsUpdated, answersAdjusted }
}
