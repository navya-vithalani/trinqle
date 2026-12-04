import type {
  Section,
  Question,
  Part,
  LibraryConfig,
  PartLevel,
} from '../../data/types'
import { DayRepository, FormRepository } from '../../data/repositories'
import { addDays } from '../../core/logicalDay'
import { generateUUIDv7 } from '../../core/ids'

export interface FormDraftSnapshot {
  sections: Section[]
  questions: Question[]
  parts: Part[]
}

export interface MoveCheckResult {
  allowed: boolean
  reason?: string
}

export interface DraftDiffResult {
  hasChanges: boolean
  effectiveDate: string
  typeChangeWarnings: string[]
  summaryLines: string[]
  retiredSectionIds: string[]
  upsertedSections: Section[]
  retiredQuestionIds: string[]
  upsertedQuestions: Question[]
  retiredPartIds: string[]
  newTrackerReplacements: Array<{
    oldPart: Part
    replacementPart: Part
  }>
  upsertedParts: Part[]
}

export function cloneDraftSnapshot(snapshot: FormDraftSnapshot): FormDraftSnapshot {
  return {
    sections: snapshot.sections.map((s) => ({ ...s })),
    questions: snapshot.questions.map((q) => ({
      ...q,
      showWhen: q.showWhen ? structuredClone(q.showWhen) : undefined,
    })),
    parts: snapshot.parts.map((p) => ({
      ...p,
      config: structuredClone(p.config || {}),
      showWhen: p.showWhen ? structuredClone(p.showWhen) : undefined,
    })),
  }
}

/**
 * Determines the effective date from which form edits apply:
 * todayLogicalDate if today is not yet saved, or tomorrow if today is already saved.
 */
export async function computeEditEffectiveDate(
  todayLogicalDate: string,
  dayRepo: DayRepository = new DayRepository()
): Promise<string> {
  const existingToday = await dayRepo.getDay(todayLogicalDate)
  return existingToday ? addDays(todayLogicalDate, 1) : todayLogicalDate
}

/**
 * A part may move between questions only if both share the same repeat setting
 * (answers are keyed by part and session instance).
 */
export function isPartMoveAllowed(
  sourceQuestion: Question,
  targetQuestion: Question
): MoveCheckResult {
  if (Boolean(sourceQuestion.repeats) !== Boolean(targetQuestion.repeats)) {
    return {
      allowed: false,
      reason:
        'Repeating questions store answers per session, so parts cannot move between repeating and non-repeating questions.',
    }
  }
  return { allowed: true }
}

/**
 * Checks whether `childQuestion` can become a sub-question inside `targetParent`:
 * - Only 1 level of nesting is permitted (neither target already a sub-question nor child already having sub-questions).
 * - Repeat settings must match because sub-questions share session instances with their parent.
 */
export function canConvertToSubQuestion(
  childQuestion: Question,
  targetParent: Question,
  allQuestions: Question[]
): MoveCheckResult {
  if (childQuestion.id === targetParent.id) {
    return { allowed: false, reason: 'A question cannot be nested inside itself.' }
  }
  if (targetParent.parentId) {
    return {
      allowed: false,
      reason: 'Only one level of sub-question nesting is allowed.',
    }
  }
  if (allQuestions.some((q) => q.parentId === childQuestion.id)) {
    return {
      allowed: false,
      reason: 'A question with sub-questions cannot be placed inside another question.',
    }
  }
  if (Boolean(childQuestion.repeats) !== Boolean(targetParent.repeats)) {
    return {
      allowed: false,
      reason:
        'Cannot convert: repeating questions and single-entry questions store sessions differently.',
    }
  }
  return { allowed: true }
}

/**
 * Normalizes gate ownership inside a question:
 * - At most 1 gate per question.
 * - If any sibling part or child sub-question part is `core`, the gate part is forced to `core`.
 */
export function normalizeQuestionGateParts(
  parts: Part[],
  questions: Question[],
  questionId: string,
  gatePartId: string | null
): { parts: Part[]; autoMadeCore: boolean } {
  const childQuestionIds = new Set(
    questions.filter((q) => q.parentId === questionId).map((q) => q.id)
  )

  const hasOtherCore = parts.some(
    (p) =>
      p.id !== gatePartId &&
      p.level === 'core' &&
      (p.questionId === questionId || childQuestionIds.has(p.questionId))
  )

  let autoMadeCore = false
  const nextParts = parts.map((p) => {
    if (p.questionId !== questionId) return p
    if (p.id === gatePartId) {
      const targetLevel: PartLevel = hasOtherCore ? 'core' : p.level
      if (hasOtherCore && p.level !== 'core') autoMadeCore = true
      return { ...p, gate: true, level: targetLevel }
    }
    return p.gate ? { ...p, gate: undefined } : p
  })

  return { parts: nextParts, autoMadeCore }
}

export function isKindOrLibraryChanged(basePart: Part, draftPart: Part): boolean {
  if (basePart.kind !== draftPart.kind) return true
  if (basePart.kind === 'library' && draftPart.kind === 'library') {
    const baseLib = (basePart.config as Partial<LibraryConfig> | undefined)?.libraryId || ''
    const draftLib = (draftPart.config as Partial<LibraryConfig> | undefined)?.libraryId || ''
    return baseLib !== draftLib
  }
  return false
}

function stableJson(value: unknown): string {
  if (value === undefined) return 'undefined'
  if (value === null || typeof value !== 'object') return JSON.stringify(value)
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`
  const obj = value as Record<string, unknown>
  const keys = Object.keys(obj).sort()
  return `{${keys
    .filter((k) => obj[k] !== undefined)
    .map((k) => `${JSON.stringify(k)}:${stableJson(obj[k])}`)
    .join(',')}}`
}

function hasSectionChanged(base: Section, cur: Section): boolean {
  return base.name !== cur.name || base.icon !== cur.icon || base.order !== cur.order
}

function hasQuestionNonOrderChanged(base: Question, cur: Question): boolean {
  return (
    base.sectionId !== cur.sectionId ||
    (base.parentId || undefined) !== (cur.parentId || undefined) ||
    base.label !== cur.label ||
    (base.icon || undefined) !== (cur.icon || undefined) ||
    Boolean(base.repeats) !== Boolean(cur.repeats) ||
    stableJson(base.showWhen) !== stableJson(cur.showWhen)
  )
}

function hasQuestionChanged(base: Question, cur: Question): boolean {
  return base.order !== cur.order || hasQuestionNonOrderChanged(base, cur)
}

function hasPartNonOrderMetadataChanged(base: Part, cur: Part): boolean {
  return (
    base.questionId !== cur.questionId ||
    base.label !== cur.label ||
    base.level !== cur.level ||
    Boolean(base.gate) !== Boolean(cur.gate) ||
    Boolean(base.showOnCycle) !== Boolean(cur.showOnCycle) ||
    Boolean(base.showInCalendar) !== Boolean(cur.showInCalendar) ||
    stableJson(base.showWhen) !== stableJson(cur.showWhen) ||
    stableJson(base.config) !== stableJson(cur.config)
  )
}

function hasPartMetadataChanged(base: Part, cur: Part): boolean {
  return base.order !== cur.order || hasPartNonOrderMetadataChanged(base, cur)
}

/**
 * Computes a deterministic diff and plain-language summary between the persisted baseline
 * and the in-memory working draft, ready to review before committing.
 */
export function computeDraftDiff(
  baseline: FormDraftSnapshot,
  draft: FormDraftSnapshot,
  effectiveDate: string
): DraftDiffResult {
  const baseSecMap = new Map(baseline.sections.map((s) => [s.id, s]))
  const draftSecMap = new Map(draft.sections.map((s) => [s.id, s]))
  const baseQMap = new Map(baseline.questions.map((q) => [q.id, q]))
  const draftQMap = new Map(draft.questions.map((q) => [q.id, q]))
  const basePartMap = new Map(baseline.parts.map((p) => [p.id, p]))
  const draftPartMap = new Map(draft.parts.map((p) => [p.id, p]))

  const retiredSectionIds: string[] = []
  const upsertedSections: Section[] = []
  const retiredQuestionIds: string[] = []
  const upsertedQuestions: Question[] = []
  const retiredPartIds: string[] = []
  const upsertedParts: Part[] = []
  const newTrackerReplacements: Array<{ oldPart: Part; replacementPart: Part }> = []
  const typeChangeWarnings: string[] = []
  const summaryLines: string[] = []

  // Sections
  for (const baseSec of baseline.sections) {
    if (!draftSecMap.has(baseSec.id)) {
      retiredSectionIds.push(baseSec.id)
      summaryLines.push(`Delete section "${baseSec.name}"`)
    }
  }
  for (const curSec of draft.sections) {
    const baseSec = baseSecMap.get(curSec.id)
    if (!baseSec) {
      upsertedSections.push({ ...curSec, validFrom: effectiveDate })
      summaryLines.push(`Add section "${curSec.name}"`)
    } else if (hasSectionChanged(baseSec, curSec)) {
      upsertedSections.push(curSec)
      if (baseSec.name !== curSec.name) {
        summaryLines.push(`Rename section "${baseSec.name}" to "${curSec.name}"`)
      } else {
        summaryLines.push(`Reorder section "${curSec.name}"`)
      }
    }
  }

  // Questions
  for (const baseQ of baseline.questions) {
    if (!draftQMap.has(baseQ.id)) {
      retiredQuestionIds.push(baseQ.id)
      summaryLines.push(`Delete question "${baseQ.label}"`)
    }
  }
  for (const curQ of draft.questions) {
    const baseQ = baseQMap.get(curQ.id)
    if (!baseQ) {
      upsertedQuestions.push({ ...curQ, validFrom: effectiveDate })
      summaryLines.push(
        curQ.parentId
          ? `Add sub-question "${curQ.label}"`
          : `Add question "${curQ.label}"`
      )
    } else if (hasQuestionChanged(baseQ, curQ)) {
      upsertedQuestions.push(curQ)
      if (!baseQ.parentId && curQ.parentId) {
        summaryLines.push(`Turn "${curQ.label}" into a sub-question`)
      } else if (baseQ.parentId && !curQ.parentId) {
        summaryLines.push(`Make "${curQ.label}" a standalone question`)
      } else if (baseQ.sectionId !== curQ.sectionId) {
        const destName = draftSecMap.get(curQ.sectionId)?.name || 'another section'
        summaryLines.push(`Move "${curQ.label}" to "${destName}"`)
      } else if (baseQ.label !== curQ.label) {
        summaryLines.push(`Update question "${baseQ.label}" to "${curQ.label}"`)
      } else if (hasQuestionNonOrderChanged(baseQ, curQ)) {
        summaryLines.push(`Update question "${curQ.label}"`)
      }
    }
  }

  // Parts (track kind/library changes requiring new part ID + retiring old part)
  const replacedPartIdMap = new Map<string, string>()

  for (const basePart of baseline.parts) {
    if (!draftPartMap.has(basePart.id)) {
      retiredPartIds.push(basePart.id)
      summaryLines.push(`Delete part "${basePart.label}"`)
    }
  }

  const now = Date.now()
  let seq = 0
  for (const curPart of draft.parts) {
    const basePart = basePartMap.get(curPart.id)
    if (!basePart) {
      upsertedParts.push({ ...curPart, validFrom: effectiveDate })
      summaryLines.push(`Add ${curPart.kind} part "${curPart.label}"`)
    } else if (isKindOrLibraryChanged(basePart, curPart)) {
      const replacementPart: Part = {
        ...curPart,
        id: generateUUIDv7(now + ++seq),
        validFrom: effectiveDate,
        validTo: undefined,
        createdAt: now,
        updatedAt: now,
      }
      replacedPartIdMap.set(basePart.id, replacementPart.id)
      newTrackerReplacements.push({ oldPart: basePart, replacementPart })
      typeChangeWarnings.push(
        `Type change on "${curPart.label}" (${basePart.kind} → ${curPart.kind}) starts a new tracker; old answers stay with the previous one.`
      )
    } else if (hasPartMetadataChanged(basePart, curPart)) {
      upsertedParts.push(curPart)
      if (basePart.questionId !== curPart.questionId) {
        const destQ = draftQMap.get(curPart.questionId)?.label
        summaryLines.push(
          destQ ? `Move part "${curPart.label}" to "${destQ}"` : `Move part "${curPart.label}"`
        )
      } else if (hasPartNonOrderMetadataChanged(basePart, curPart)) {
        summaryLines.push(`Update part "${curPart.label}"`)
      }
    }
  }

  // Remap any showWhen referencing a part ID that was replaced by a kind/library change
  if (replacedPartIdMap.size > 0) {
    for (const q of upsertedQuestions) {
      if (q.showWhen?.partId && replacedPartIdMap.has(q.showWhen.partId)) {
        q.showWhen = { ...q.showWhen, partId: replacedPartIdMap.get(q.showWhen.partId)! }
      }
    }
    for (const p of upsertedParts) {
      if (p.showWhen?.partId && replacedPartIdMap.has(p.showWhen.partId)) {
        p.showWhen = { ...p.showWhen, partId: replacedPartIdMap.get(p.showWhen.partId)! }
      }
    }
    for (const { replacementPart } of newTrackerReplacements) {
      if (
        replacementPart.showWhen?.partId &&
        replacedPartIdMap.has(replacementPart.showWhen.partId)
      ) {
        replacementPart.showWhen = {
          ...replacementPart.showWhen,
          partId: replacedPartIdMap.get(replacementPart.showWhen.partId)!,
        }
      }
    }
  }

  const hasChanges =
    retiredSectionIds.length > 0 ||
    upsertedSections.length > 0 ||
    retiredQuestionIds.length > 0 ||
    upsertedQuestions.length > 0 ||
    retiredPartIds.length > 0 ||
    upsertedParts.length > 0 ||
    newTrackerReplacements.length > 0

  return {
    hasChanges,
    effectiveDate,
    typeChangeWarnings,
    summaryLines,
    retiredSectionIds,
    upsertedSections,
    retiredQuestionIds,
    upsertedQuestions,
    retiredPartIds,
    newTrackerReplacements,
    upsertedParts,
  }
}

/**
 * Commits an entire Form Editor draft in one atomic IndexedDB transaction via FormRepository.
 */
export async function commitFormDraft(
  baseline: FormDraftSnapshot,
  draft: FormDraftSnapshot,
  effectiveDate: string,
  formRepo: FormRepository = new FormRepository()
): Promise<DraftDiffResult> {
  const diff = computeDraftDiff(baseline, draft, effectiveDate)
  if (!diff.hasChanges) return diff
  await formRepo.commitDraftDiff(diff)
  return diff
}
