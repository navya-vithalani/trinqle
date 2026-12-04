import type { TrinqleDB } from '../db'
import { db as defaultDb } from '../db'
import {
  WORDS_LIBRARY_ID,
  WORDS_LIBRARY_NAME,
  getFixedScaleDivisions,
  type FormPack,
  type Section,
  type Question,
  type Part,
  type Library,
  type Item,
} from '../types'
import { validateFormPack } from './validator'
import { generateUUIDv7 } from '../../core/ids'
import { isActiveOnDate } from '../../core/effectiveDating'
import { createSafetySnapshot, defaultSnapshotsDb, type SnapshotsDB } from '../../core/snapshots'

export interface ImportSummary {
  sectionsAdded: number
  questionsAdded: number
  partsAdded: number
  librariesAdded: number
  itemsAdded: number
}

export async function importFormPack(
  pack: FormPack,
  mode: 'merge' | 'replace' = 'replace',
  db: TrinqleDB = defaultDb
): Promise<ImportSummary> {
  const validation = validateFormPack(pack)
  if (!validation.valid) {
    throw new Error(`Invalid form pack:\n${validation.errors.join('\n')}`)
  }

  const now = Date.now()
  const summary: ImportSummary = {
    sectionsAdded: 0,
    questionsAdded: 0,
    partsAdded: 0,
    librariesAdded: 0,
    itemsAdded: 0,
  }

  await db.transaction('rw', [db.sections, db.questions, db.parts, db.libraries, db.items, db.settings], async () => {
    if (mode === 'replace') {
      const wordsItems = await db.items.where('libraryId').equals(WORDS_LIBRARY_ID).toArray()
      await db.sections.clear()
      await db.questions.clear()
      await db.parts.clear()
      await db.libraries.clear()
      await db.items.clear()
      if (wordsItems.length > 0) {
        await db.items.bulkPut(wordsItems)
      }
    }

    // Always ensure reserved Words library exists
    const existingWords = await db.libraries.get(WORDS_LIBRARY_ID)
    if (!existingWords) {
      await db.libraries.put({
        id: WORDS_LIBRARY_ID,
        name: WORDS_LIBRARY_NAME,
        createdAt: now,
        updatedAt: now,
      })
    }

    // 1. Process Libraries and Items
    for (const libDef of pack.libraries) {
      const existingLib = await db.libraries.get(libDef.id)
      if (!existingLib) {
        const lib: Library = {
          id: libDef.id,
          name: libDef.name,
          createdAt: now,
          updatedAt: now,
        }
        await db.libraries.put(lib)
        summary.librariesAdded++
      }

      for (const itemName of libDef.items) {
        const existingItem = await db.items
          .where('libraryId')
          .equals(libDef.id)
          .and((i) => i.name.toLowerCase() === itemName.toLowerCase() && !i.deletedAt)
          .first()

        if (!existingItem) {
          const item: Item = {
            id: generateUUIDv7(now),
            libraryId: libDef.id,
            name: itemName,
            createdAt: now,
            updatedAt: now,
          }
          await db.items.put(item)
          summary.itemsAdded++
        }
      }
    }

    // 2. Process Sections
    for (const secDef of pack.sections) {
      const existingSec = await db.sections.get(secDef.id)
      if (!existingSec || mode === 'replace') {
        const sec: Section = {
          id: secDef.id,
          name: secDef.name,
          icon: secDef.icon || 'folder',
          order: secDef.order ?? 0,
          createdAt: now,
          updatedAt: now,
        }
        await db.sections.put(sec)
        summary.sectionsAdded++
      }
    }

    // 3. Process Questions and Parts
    for (const qDef of pack.questions) {
      const existingQ = await db.questions.get(qDef.id)
      if (!existingQ || mode === 'replace') {
        const q: Question = {
          id: qDef.id,
          sectionId: qDef.sectionId,
          parentId: qDef.parentId,
          label: qDef.label,
          icon: qDef.icon,
          order: qDef.order ?? 0,
          repeats: qDef.repeats ?? false,
          showWhen: qDef.showWhen,
          createdAt: now,
          updatedAt: now,
        }
        await db.questions.put(q)
        summary.questionsAdded++
      }

      for (const pDef of qDef.parts) {
        const existingP = await db.parts.get(pDef.id)
        if (!existingP || mode === 'replace') {
          const rawCfg = { ...(pDef.config ?? {}) } as Record<string, unknown>
          if (pDef.kind === 'scale') {
            rawCfg.divisions = getFixedScaleDivisions(
              typeof rawCfg.display === 'string' ? rawCfg.display : undefined
            )
          }
          const p: Part = {
            id: pDef.id,
            questionId: qDef.id,
            kind: pDef.kind,
            label: pDef.label,
            order: pDef.order ?? 0,
            level: pDef.level ?? 'core',
            gate: pDef.gate,
            showWhen: pDef.showWhen,
            showOnCycle: pDef.showOnCycle,
            showInCalendar: pDef.showInCalendar,
            config: rawCfg as unknown as Part['config'],
            createdAt: now,
            updatedAt: now,
          }
          await db.parts.put(p)
          summary.partsAdded++
        }
      }
    }

    // 4. Store aliases in settings if present
    if (pack.aliases) {
      await db.settings.put({
        key: 'form_aliases',
        value: pack.aliases,
      })
    }
  })

  return summary
}

export interface EditorPackImportPreview {
  mode: 'merge' | 'override'
  effectiveDate: string
  retiringPartsCount: number
  sectionsToAdd: number
  questionsToAdd: number
  partsToAdd: number
  itemsToAdd: number
  summaryLines: string[]
}

function remapShowWhen(
  rule: Question['showWhen'] | Part['showWhen'],
  partIdMap: Map<string, string>
): Question['showWhen'] | Part['showWhen'] {
  if (!rule) return undefined
  if (!rule.partId) return { ...rule }
  const mappedPartId = partIdMap.get(rule.partId) || rule.partId
  return { ...rule, partId: mappedPartId }
}

/**
 * Computes a plain-language preview of what importing a form pack inside the Form Editor will change.
 */
export async function previewFormPackEditorImport(
  pack: FormPack,
  mode: 'merge' | 'override',
  effectiveDate: string,
  db: TrinqleDB = defaultDb
): Promise<EditorPackImportPreview> {
  const validation = validateFormPack(pack)
  if (!validation.valid) {
    throw new Error(`Invalid form pack:\n${validation.errors.join('\n')}`)
  }

  const [allSecs, allQs, allParts, allLibs, allItems] = await Promise.all([
    db.sections.filter((s) => !s.deletedAt).toArray(),
    db.questions.filter((q) => !q.deletedAt).toArray(),
    db.parts.filter((p) => !p.deletedAt).toArray(),
    db.libraries.filter((l) => !l.deletedAt && !l.retired).toArray(),
    db.items.filter((i) => !i.deletedAt && !i.retired).toArray(),
  ])

  const activeSecs = allSecs.filter((s) => isActiveOnDate(s, effectiveDate))
  const activeQs = allQs.filter((q) => isActiveOnDate(q, effectiveDate))
  const activeParts = allParts.filter((p) => isActiveOnDate(p, effectiveDate))

  const libById = new Map(allLibs.map((l) => [l.id, l]))
  const libByName = new Map(allLibs.map((l) => [l.name.trim().toLowerCase(), l]))

  let itemsToAdd = 0
  for (const libDef of pack.libraries) {
    const matchedLib = libById.get(libDef.id) || libByName.get(libDef.name.trim().toLowerCase())
    const existingItemNames = new Set(
      matchedLib
        ? allItems
            .filter((i) => i.libraryId === matchedLib.id)
            .map((i) => i.name.trim().toLowerCase())
        : []
    )
    for (const itemName of libDef.items) {
      if (!existingItemNames.has(itemName.trim().toLowerCase())) {
        itemsToAdd++
        existingItemNames.add(itemName.trim().toLowerCase())
      }
    }
  }

  if (mode === 'override') {
    const sectionsToAdd = pack.sections.length
    const questionsToAdd = pack.questions.length
    const partsToAdd = pack.questions.reduce((acc, q) => acc + q.parts.length, 0)
    const retiringPartsCount = activeParts.length
    const summaryLines = [
      `Takes a safety snapshot before importing.`,
      `Retires ${retiringPartsCount} current part(s) from ${effectiveDate} (past answers stay preserved).`,
      `Adds ${sectionsToAdd} section(s), ${questionsToAdd} question(s), and ${partsToAdd} part(s) from "${pack.name}".`,
    ]
    if (itemsToAdd > 0) summaryLines.push(`Adds ${itemsToAdd} new library item(s).`)
    return {
      mode,
      effectiveDate,
      retiringPartsCount,
      sectionsToAdd,
      questionsToAdd,
      partsToAdd,
      itemsToAdd,
      summaryLines,
    }
  }

  // Merge: naive dedupe (sections by name, questions by label in section, parts by label+kind)
  const secIdToMatchedId = new Map<string, string>()
  const activeSecByName = new Map(activeSecs.map((s) => [s.name.trim().toLowerCase(), s]))
  let sectionsToAdd = 0
  for (const secDef of pack.sections) {
    const match = activeSecByName.get(secDef.name.trim().toLowerCase())
    if (match) {
      secIdToMatchedId.set(secDef.id, match.id)
    } else {
      sectionsToAdd++
      secIdToMatchedId.set(secDef.id, `new_${secDef.id}`)
    }
  }

  let questionsToAdd = 0
  let partsToAdd = 0
  const qIdToMatchedId = new Map<string, string>()

  const orderedPackQs = [
    ...pack.questions.filter((q) => !q.parentId),
    ...pack.questions.filter((q) => Boolean(q.parentId)),
  ]
  for (const qDef of orderedPackQs) {
    const targetSecId = secIdToMatchedId.get(qDef.sectionId) || qDef.sectionId
    const targetParentId = qDef.parentId ? qIdToMatchedId.get(qDef.parentId) || qDef.parentId : undefined
    const matchedQ = activeQs.find(
      (aq) =>
        aq.sectionId === targetSecId &&
        (aq.parentId || undefined) === (targetParentId || undefined) &&
        aq.label.trim().toLowerCase() === qDef.label.trim().toLowerCase()
    )
    if (matchedQ) {
      qIdToMatchedId.set(qDef.id, matchedQ.id)
      const qActiveParts = activeParts.filter((p) => p.questionId === matchedQ.id)
      for (const pDef of qDef.parts) {
        const partExists = qActiveParts.some(
          (ap) =>
            ap.kind === pDef.kind &&
            ap.label.trim().toLowerCase() === pDef.label.trim().toLowerCase()
        )
        if (!partExists) partsToAdd++
      }
    } else {
      questionsToAdd++
      qIdToMatchedId.set(qDef.id, `new_${qDef.id}`)
      partsToAdd += qDef.parts.length
    }
  }

  const summaryLines = [
    `Takes a safety snapshot before merging.`,
    sectionsToAdd + questionsToAdd + partsToAdd === 0
      ? `All sections, questions, and parts in "${pack.name}" already exist in your form.`
      : `Merges ${sectionsToAdd} new section(s), ${questionsToAdd} new question(s), and ${partsToAdd} new part(s) from ${effectiveDate} (duplicates skipped).`,
  ]
  if (itemsToAdd > 0) summaryLines.push(`Adds ${itemsToAdd} new library item(s).`)

  return {
    mode,
    effectiveDate,
    retiringPartsCount: 0,
    sectionsToAdd,
    questionsToAdd,
    partsToAdd,
    itemsToAdd,
    summaryLines,
  }
}

/**
 * Imports a form pack inside the Form Editor with either Merge (naive dedupe) or
 * Override (retire current schema from `effectiveDate` and add imported items cleanly).
 * Always captures a full safety snapshot before applying changes.
 */
export async function importFormPackInEditor(
  pack: FormPack,
  mode: 'merge' | 'override',
  effectiveDate: string,
  db: TrinqleDB = defaultDb,
  snapshotDb: SnapshotsDB = defaultSnapshotsDb
): Promise<ImportSummary> {
  const validation = validateFormPack(pack)
  if (!validation.valid) {
    throw new Error(`Invalid form pack:\n${validation.errors.join('\n')}`)
  }

  await createSafetySnapshot(
    'before_import_replace',
    `Before Form Editor ${mode === 'override' ? 'Override' : 'Merge'} (${pack.name})`,
    db,
    snapshotDb
  )

  const now = Date.now()
  const summary: ImportSummary = {
    sectionsAdded: 0,
    questionsAdded: 0,
    partsAdded: 0,
    librariesAdded: 0,
    itemsAdded: 0,
  }

  await db.transaction(
    'rw',
    [db.sections, db.questions, db.parts, db.libraries, db.items, db.settings],
    async () => {
      // Ensure reserved Words library exists
      const existingWords = await db.libraries.get(WORDS_LIBRARY_ID)
      if (!existingWords) {
        await db.libraries.put({
          id: WORDS_LIBRARY_ID,
          name: WORDS_LIBRARY_NAME,
          createdAt: now,
          updatedAt: now,
        })
      }

      // 1. Libraries & Items (merge by id/name regardless of merge vs override so historical chips stay valid)
      const allLibs = await db.libraries.filter((l) => !l.deletedAt).toArray()
      const allItems = await db.items.filter((i) => !i.deletedAt).toArray()
      const libIdMap = new Map<string, string>()

      for (const libDef of pack.libraries) {
        let targetLib =
          allLibs.find((l) => l.id === libDef.id && !l.retired) ||
          allLibs.find(
            (l) => !l.retired && l.name.trim().toLowerCase() === libDef.name.trim().toLowerCase()
          )

        if (!targetLib) {
          const newId =
            libDef.id === WORDS_LIBRARY_ID
              ? WORDS_LIBRARY_ID
              : allLibs.some((l) => l.id === libDef.id)
                ? generateUUIDv7(now)
                : libDef.id
          targetLib = {
            id: newId,
            name: libDef.name,
            createdAt: now,
            updatedAt: now,
          }
          await db.libraries.put(targetLib)
          allLibs.push(targetLib)
          summary.librariesAdded++
        }

        libIdMap.set(libDef.id, targetLib.id)

        for (const itemName of libDef.items) {
          const exists = allItems.some(
            (i) =>
              i.libraryId === targetLib.id &&
              !i.retired &&
              i.name.trim().toLowerCase() === itemName.trim().toLowerCase()
          )
          if (!exists) {
            const created: Item = {
              id: generateUUIDv7(now),
              libraryId: targetLib.id,
              name: itemName,
              createdAt: now,
              updatedAt: now,
            }
            await db.items.put(created)
            allItems.push(created)
            summary.itemsAdded++
          }
        }
      }

      const existingSecs = await db.sections.filter((s) => !s.deletedAt).toArray()
      const existingQs = await db.questions.filter((q) => !q.deletedAt).toArray()
      const existingParts = await db.parts.filter((p) => !p.deletedAt).toArray()

      const activeSecs = existingSecs.filter((s) => isActiveOnDate(s, effectiveDate))
      const activeQs = existingQs.filter((q) => isActiveOnDate(q, effectiveDate))
      const activeParts = existingParts.filter((p) => isActiveOnDate(p, effectiveDate))

      if (mode === 'override') {
        // Retire active items from effectiveDate onwards; historical dates keep intact snapshots
        for (const sec of activeSecs) {
          await db.sections.put({ ...sec, validTo: effectiveDate, updatedAt: now })
        }
        for (const q of activeQs) {
          await db.questions.put({ ...q, validTo: effectiveDate, updatedAt: now })
        }
        for (const p of activeParts) {
          await db.parts.put({ ...p, validTo: effectiveDate, updatedAt: now })
        }

        const sectionIdMap = new Map<string, string>()
        for (let i = 0; i < pack.sections.length; i++) {
          const secDef = pack.sections[i]
          const newSecId = generateUUIDv7(now + i)
          sectionIdMap.set(secDef.id, newSecId)
          await db.sections.put({
            id: newSecId,
            name: secDef.name,
            icon: secDef.icon || 'Folder',
            order: secDef.order ?? i,
            validFrom: effectiveDate,
            createdAt: now,
            updatedAt: now,
          })
          summary.sectionsAdded++
        }

        const questionIdMap = new Map<string, string>()
        const partIdMap = new Map<string, string>()

        // Pre-allocate new part & question IDs so cross-references inside showWhen remap accurately
        pack.questions.forEach((qDef, idx) => {
          questionIdMap.set(qDef.id, generateUUIDv7(now + idx))
          qDef.parts.forEach((pDef, pIdx) => {
            partIdMap.set(pDef.id, generateUUIDv7(now + idx * 100 + pIdx))
          })
        })

        for (let i = 0; i < pack.questions.length; i++) {
          const qDef = pack.questions[i]
          const newQId = questionIdMap.get(qDef.id)!
          const targetSecId = sectionIdMap.get(qDef.sectionId) || qDef.sectionId
          const targetParentId = qDef.parentId ? questionIdMap.get(qDef.parentId) : undefined

          await db.questions.put({
            id: newQId,
            sectionId: targetSecId,
            parentId: targetParentId,
            label: qDef.label,
            icon: qDef.icon,
            order: qDef.order ?? i,
            repeats: qDef.repeats ?? false,
            showWhen: remapShowWhen(qDef.showWhen, partIdMap),
            validFrom: effectiveDate,
            createdAt: now,
            updatedAt: now,
          })
          summary.questionsAdded++

          for (let pIdx = 0; pIdx < qDef.parts.length; pIdx++) {
            const pDef = qDef.parts[pIdx]
            const newPartId = partIdMap.get(pDef.id)!
            const cfg = { ...(pDef.config || {}) } as Record<string, unknown>
            if (pDef.kind === 'library' && typeof cfg.libraryId === 'string') {
              cfg.libraryId = libIdMap.get(cfg.libraryId) || cfg.libraryId
            } else if (pDef.kind === 'scale') {
              cfg.divisions = getFixedScaleDivisions(
                typeof cfg.display === 'string' ? cfg.display : undefined
              )
            }

            await db.parts.put({
              id: newPartId,
              questionId: newQId,
              kind: pDef.kind,
              label: pDef.label,
              order: pDef.order ?? pIdx,
              level: pDef.level ?? 'core',
              gate: pDef.gate,
              showWhen: remapShowWhen(pDef.showWhen, partIdMap),
              showOnCycle: pDef.showOnCycle,
              showInCalendar: pDef.showInCalendar,
              config: cfg,
              validFrom: effectiveDate,
              createdAt: now,
              updatedAt: now,
            })
            summary.partsAdded++
          }
        }
      } else {
        // Merge: naive dedupe (section by name, question by label in section, part by label+kind)
        const sectionIdMap = new Map<string, string>()
        let nextSecOrder = activeSecs.reduce((m, s) => Math.max(m, s.order + 1), 0)

        for (const secDef of pack.sections) {
          const matchedSec = activeSecs.find(
            (as) => as.name.trim().toLowerCase() === secDef.name.trim().toLowerCase()
          )
          if (matchedSec) {
            sectionIdMap.set(secDef.id, matchedSec.id)
          } else {
            const newSecId = generateUUIDv7(now)
            const newSec: Section = {
              id: newSecId,
              name: secDef.name,
              icon: secDef.icon || 'Folder',
              order: nextSecOrder++,
              validFrom: effectiveDate,
              createdAt: now,
              updatedAt: now,
            }
            await db.sections.put(newSec)
            activeSecs.push(newSec)
            sectionIdMap.set(secDef.id, newSecId)
            summary.sectionsAdded++
          }
        }

        const orderedPackQs = [
          ...pack.questions.filter((q) => !q.parentId),
          ...pack.questions.filter((q) => Boolean(q.parentId)),
        ]
        const questionIdMap = new Map<string, string>()
        const partIdMap = new Map<string, string>()

        // Pre-resolve question and part IDs for remapping showWhen
        for (const qDef of orderedPackQs) {
          const targetSecId = sectionIdMap.get(qDef.sectionId) || qDef.sectionId
          const targetParentId = qDef.parentId
            ? questionIdMap.get(qDef.parentId) || qDef.parentId
            : undefined
          const matchedQ = activeQs.find(
            (aq) =>
              aq.sectionId === targetSecId &&
              (aq.parentId || undefined) === (targetParentId || undefined) &&
              aq.label.trim().toLowerCase() === qDef.label.trim().toLowerCase()
          )

          if (matchedQ) {
            questionIdMap.set(qDef.id, matchedQ.id)
            const qParts = activeParts.filter((p) => p.questionId === matchedQ.id)
            for (const pDef of qDef.parts) {
              const matchedP = qParts.find(
                (ap) =>
                  ap.kind === pDef.kind &&
                  ap.label.trim().toLowerCase() === pDef.label.trim().toLowerCase()
              )
              partIdMap.set(pDef.id, matchedP ? matchedP.id : generateUUIDv7(now))
            }
          } else {
            const newQId = generateUUIDv7(now)
            questionIdMap.set(qDef.id, newQId)
            for (const pDef of qDef.parts) {
              partIdMap.set(pDef.id, generateUUIDv7(now))
            }
          }
        }

        for (const qDef of orderedPackQs) {
          const targetSecId = sectionIdMap.get(qDef.sectionId) || qDef.sectionId
          const targetParentId = qDef.parentId
            ? questionIdMap.get(qDef.parentId) || qDef.parentId
            : undefined
          const resolvedQId = questionIdMap.get(qDef.id)!
          const existingQ = activeQs.find((aq) => aq.id === resolvedQId)

          if (!existingQ) {
            const nextQOrder = activeQs
              .filter((aq) => aq.sectionId === targetSecId)
              .reduce((m, aq) => Math.max(m, aq.order + 1), 0)

            const createdQ: Question = {
              id: resolvedQId,
              sectionId: targetSecId,
              parentId: targetParentId,
              label: qDef.label,
              icon: qDef.icon,
              order: nextQOrder,
              repeats: qDef.repeats ?? false,
              showWhen: remapShowWhen(qDef.showWhen, partIdMap),
              validFrom: effectiveDate,
              createdAt: now,
              updatedAt: now,
            }
            await db.questions.put(createdQ)
            activeQs.push(createdQ)
            summary.questionsAdded++
          }

          const currentQParts = activeParts.filter((p) => p.questionId === resolvedQId)
          let nextPartOrder = currentQParts.reduce((m, p) => Math.max(m, p.order + 1), 0)

          for (const pDef of qDef.parts) {
            const alreadyMatched = currentQParts.some(
              (ap) =>
                ap.kind === pDef.kind &&
                ap.label.trim().toLowerCase() === pDef.label.trim().toLowerCase()
            )
            if (!alreadyMatched) {
              const cfg = { ...(pDef.config || {}) } as Record<string, unknown>
              if (pDef.kind === 'library' && typeof cfg.libraryId === 'string') {
                cfg.libraryId = libIdMap.get(cfg.libraryId) || cfg.libraryId
              } else if (pDef.kind === 'scale') {
                cfg.divisions = getFixedScaleDivisions(
                  typeof cfg.display === 'string' ? cfg.display : undefined
                )
              }
              const createdP: Part = {
                id: partIdMap.get(pDef.id) || generateUUIDv7(now),
                questionId: resolvedQId,
                kind: pDef.kind,
                label: pDef.label,
                order: nextPartOrder++,
                level: pDef.level ?? 'core',
                gate: pDef.gate,
                showWhen: remapShowWhen(pDef.showWhen, partIdMap),
                showOnCycle: pDef.showOnCycle,
                showInCalendar: pDef.showInCalendar,
                config: cfg,
                validFrom: effectiveDate,
                createdAt: now,
                updatedAt: now,
              }
              await db.parts.put(createdP)
              activeParts.push(createdP)
              currentQParts.push(createdP)
              summary.partsAdded++
            }
          }
        }
      }

      if (pack.aliases) {
        await db.settings.put({
          key: 'form_aliases',
          value: pack.aliases,
        })
      }
    }
  )

  return summary
}
