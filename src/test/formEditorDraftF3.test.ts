import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { TrinqleDB } from '../data/db'
import { SnapshotsDB } from '../core/snapshots'
import { DayRepository, FormRepository } from '../data/repositories'
import type { FormPack } from '../data/types'
import {
  cloneDraftSnapshot,
  computeEditEffectiveDate,
  computeDraftDiff,
  commitFormDraft,
  isPartMoveAllowed,
  canConvertToSubQuestion,
  normalizeQuestionGateParts,
} from '../ui/editor/draftEngine'
import {
  previewFormPackEditorImport,
  importFormPackInEditor,
} from '../data/formPack/importer'

describe('Feature 3: Form Editor Draft, Effective Dating & Import Engine', () => {
  let testDb: TrinqleDB
  let snapDb: SnapshotsDB
  let formRepo: FormRepository
  let dayRepo: DayRepository

  beforeEach(async () => {
    const suffix = `${Date.now()}_${Math.random()}`
    testDb = new TrinqleDB(`test_f3_${suffix}`)
    snapDb = new SnapshotsDB(`test_f3_snaps_${suffix}`)
    formRepo = new FormRepository(testDb)
    dayRepo = new DayRepository(testDb)
  })

  it('computes effectiveDate as today when today is unsaved and tomorrow when today is saved', async () => {
    expect(await computeEditEffectiveDate('2026-11-29', dayRepo)).toBe('2026-11-29')

    const now = Date.now()
    await dayRepo.saveDay(
      {
        date: '2026-11-29',
        chapterId: 'ch1',
        title: 'Done tonight',
        backfilled: false,
        filledAt: now,
        updatedAt: now,
        tz: 'UTC',
      },
      [],
      []
    )
    expect(await computeEditEffectiveDate('2026-11-29', dayRepo)).toBe('2026-11-30')
  })

  it('enforces part move repeat guard and 1-level sub-question nesting rules', async () => {
    const sec = await formRepo.createSection({ name: 'Day' })
    const qSingle = await formRepo.createQuestion({ sectionId: sec.id, label: 'Single', repeats: false })
    const qRepeat = await formRepo.createQuestion({ sectionId: sec.id, label: 'Repeat', repeats: true })
    const qSingle2 = await formRepo.createQuestion({ sectionId: sec.id, label: 'Single 2', repeats: false })
    const qAlreadyParent = await formRepo.createQuestion({ sectionId: sec.id, label: 'Parent', repeats: false })
    const qChild = await formRepo.createQuestion({
      sectionId: sec.id,
      parentId: qAlreadyParent.id,
      label: 'Existing Sub',
      repeats: false,
    })

    const repeatCheck = isPartMoveAllowed(qSingle, qRepeat)
    expect(repeatCheck.allowed).toBe(false)
    expect(repeatCheck.reason).toContain('Repeating')

    expect(isPartMoveAllowed(qSingle, qSingle2).allowed).toBe(true)

    const all = [qSingle, qRepeat, qSingle2, qAlreadyParent, qChild]
    expect(canConvertToSubQuestion(qSingle, qChild, all).allowed).toBe(false) // 1-level limit
    expect(canConvertToSubQuestion(qAlreadyParent, qSingle, all).allowed).toBe(false) // parent with children
    expect(canConvertToSubQuestion(qRepeat, qSingle, all).allowed).toBe(false) // repeat mismatch
    expect(canConvertToSubQuestion(qSingle, qSingle2, all).allowed).toBe(true)
  })

  it('auto-promotes gate part to core when sibling core parts exist', async () => {
    const sec = await formRepo.createSection({ name: 'Health' })
    const q = await formRepo.createQuestion({ sectionId: sec.id, label: 'Workout' })
    const gatePart = await formRepo.createPart({
      questionId: q.id,
      kind: 'yesno',
      label: 'Worked out?',
      level: 'extra',
    })
    const coreSibling = await formRepo.createPart({
      questionId: q.id,
      kind: 'number',
      label: 'Minutes',
      level: 'core',
    })

    const { parts, autoMadeCore } = normalizeQuestionGateParts(
      [gatePart, coreSibling],
      [q],
      q.id,
      gatePart.id
    )
    expect(autoMadeCore).toBe(true)
    expect(parts.find((p) => p.id === gatePart.id)?.gate).toBe(true)
    expect(parts.find((p) => p.id === gatePart.id)?.level).toBe('core')
  })

  it('commits draft atomically, creates new part id on kind change, and keeps past retired parts visible', async () => {
    const sec = await formRepo.createSection({ name: 'Mood', validFrom: '2026-11-01' })
    const q = await formRepo.createQuestion({ sectionId: sec.id, label: 'Check', validFrom: '2026-11-01' })
    const p = await formRepo.createPart({
      questionId: q.id,
      kind: 'yesno',
      label: 'Felt calm',
      level: 'core',
      validFrom: '2026-11-01',
    })
    const pDelete = await formRepo.createPart({
      questionId: q.id,
      kind: 'text',
      label: 'Temporary Note',
      level: 'extra',
      validFrom: '2026-11-01',
    })

    const baseline = await formRepo.getSnapshot('2026-11-29')
    const draft = cloneDraftSnapshot(baseline)

    // Change kind of `p` from yesno -> scale & remove `pDelete`
    draft.parts = draft.parts
      .filter((item) => item.id !== pDelete.id)
      .map((item) =>
        item.id === p.id
          ? { ...item, kind: 'scale', config: { display: 'stars', divisions: 5 } }
          : item
      )

    const diff = computeDraftDiff(baseline, draft, '2026-11-29')
    expect(diff.hasChanges).toBe(true)
    expect(diff.newTrackerReplacements.length).toBe(1)
    expect(diff.typeChangeWarnings.some((l) => l.includes('starts a new tracker'))).toBe(true)
    expect(diff.summaryLines.some((l) => l === 'Delete part "Temporary Note"')).toBe(true)
    expect(diff.summaryLines.every((l) => !l.includes('2026'))).toBe(true)

    await commitFormDraft(baseline, draft, '2026-11-29', formRepo)

    // Yesterday (2026-11-28) still sees original yesno part + retired Temporary Note
    const yesterdaySnap = await formRepo.getSnapshot('2026-11-28')
    expect(yesterdaySnap.parts.some((item) => item.id === p.id && item.kind === 'yesno')).toBe(true)
    expect(yesterdaySnap.parts.some((item) => item.id === pDelete.id)).toBe(true)

    // Today (2026-11-29) sees ONLY the new replacement scale part with new ID
    const todaySnap = await formRepo.getSnapshot('2026-11-29')
    expect(todaySnap.parts.some((item) => item.id === p.id)).toBe(false)
    expect(todaySnap.parts.some((item) => item.id === pDelete.id)).toBe(false)
    const replacement = todaySnap.parts.find((item) => item.label === 'Felt calm')
    expect(replacement?.id).toBeDefined()
    expect(replacement?.id).not.toBe(p.id)
    expect(replacement?.kind).toBe('scale')
  })

  it('merges with naive dedupe, overrides with effective dating, and records safety snapshots', async () => {
    const sec = await formRepo.createSection({ name: 'Daily', validFrom: '2026-11-01' })
    const q = await formRepo.createQuestion({ sectionId: sec.id, label: 'Energy', validFrom: '2026-11-01' })
    const existingPart = await formRepo.createPart({
      questionId: q.id,
      kind: 'scale',
      label: 'Level',
      validFrom: '2026-11-01',
    })

    const incomingPack: FormPack = {
      formatVersion: 2,
      kind: 'form-pack',
      name: 'Test Merge Pack',
      libraries: [],
      sections: [
        { id: 'ext_sec_daily', name: 'daily', icon: 'Folder', order: 0 }, // duplicate by name (case-insensitive)
        { id: 'ext_sec_new', name: 'Evening', icon: 'Moon', order: 1 },
      ],
      questions: [
        {
          id: 'ext_q_energy',
          sectionId: 'ext_sec_daily',
          label: 'energy', // duplicate by label inside section
          order: 0,
          repeats: false,
          parts: [
            { id: 'ext_p_dup', kind: 'scale', label: 'level', order: 0, level: 'core', config: {} },
            { id: 'ext_p_new', kind: 'yesno', label: 'Nap', order: 1, level: 'extra', config: {} },
          ],
        },
        {
          id: 'ext_q_bed',
          sectionId: 'ext_sec_new',
          label: 'Bedtime',
          order: 0,
          repeats: false,
          parts: [
            { id: 'ext_p_bed', kind: 'timerange', label: 'Sleep', order: 0, level: 'core', config: {} },
          ],
        },
      ],
    }

    const mergePreview = await previewFormPackEditorImport(incomingPack, 'merge', '2026-11-29', testDb)
    expect(mergePreview.sectionsToAdd).toBe(1)
    expect(mergePreview.questionsToAdd).toBe(1)
    expect(mergePreview.partsToAdd).toBe(2)

    await importFormPackInEditor(incomingPack, 'merge', '2026-11-29', testDb, snapDb)
    const afterMerge = await formRepo.getSnapshot('2026-11-29')
    expect(afterMerge.sections.length).toBe(2)
    expect(afterMerge.parts.some((p) => p.label === 'Nap')).toBe(true)
    expect(afterMerge.parts.filter((p) => p.label.toLowerCase() === 'level').length).toBe(1)

    // Verify safety snapshot was saved
    const snapsAfterMerge = await snapDb.snapshots.toArray()
    expect(snapsAfterMerge.length).toBe(1)

    // Override from 2026-11-30 retires active parts from 2026-11-30 onwards, keeping 2026-11-29 intact
    await importFormPackInEditor(incomingPack, 'override', '2026-11-30', testDb, snapDb)
    const on29 = await formRepo.getSnapshot('2026-11-29')
    expect(on29.parts.some((p) => p.id === existingPart.id)).toBe(true)
    const on30 = await formRepo.getSnapshot('2026-11-30')
    expect(on30.parts.some((p) => p.id === existingPart.id)).toBe(false)
    expect(on30.parts.length).toBe(3)

    const snapsAfterOverride = await snapDb.snapshots.toArray()
    expect(snapsAfterOverride.length).toBe(2)
  })

  it('omits summary entries for same-container reorders while keeping cross-container moves', async () => {
    const secA = await formRepo.createSection({ name: 'Morning', order: 0, validFrom: '2026-11-01' })
    const secB = await formRepo.createSection({ name: 'Evening', order: 1, validFrom: '2026-11-01' })
    const q1 = await formRepo.createQuestion({ sectionId: secA.id, label: 'Sleep', order: 0, validFrom: '2026-11-01' })
    const q2 = await formRepo.createQuestion({ sectionId: secA.id, label: 'Mood', order: 1, validFrom: '2026-11-01' })
    const p1 = await formRepo.createPart({ questionId: q1.id, kind: 'yesno', label: 'Rested', order: 0, validFrom: '2026-11-01' })
    const p2 = await formRepo.createPart({ questionId: q1.id, kind: 'yesno', label: 'Early', order: 1, validFrom: '2026-11-01' })

    const baseline = await formRepo.getSnapshot('2026-11-29')
    const draftSameContainer = cloneDraftSnapshot(baseline)
    // Reorder q1/q2 within secA and p1/p2 within q1
    draftSameContainer.questions = draftSameContainer.questions.map((q) =>
      q.id === q1.id ? { ...q, order: 1 } : q.id === q2.id ? { ...q, order: 0 } : q
    )
    draftSameContainer.parts = draftSameContainer.parts.map((p) =>
      p.id === p1.id ? { ...p, order: 1 } : p.id === p2.id ? { ...p, order: 0 } : p
    )

    const reorderDiff = computeDraftDiff(baseline, draftSameContainer, '2026-11-29')
    expect(reorderDiff.hasChanges).toBe(true)
    expect(reorderDiff.summaryLines).toEqual([])

    const draftCrossMove = cloneDraftSnapshot(baseline)
    draftCrossMove.questions = draftCrossMove.questions.map((q) =>
      q.id === q2.id ? { ...q, sectionId: secB.id } : q
    )
    draftCrossMove.parts = draftCrossMove.parts.map((p) =>
      p.id === p2.id ? { ...p, questionId: q2.id } : p
    )
    const moveDiff = computeDraftDiff(baseline, draftCrossMove, '2026-11-29')
    expect(moveDiff.summaryLines).toContain('Move "Mood" to "Evening"')
    expect(moveDiff.summaryLines).toContain('Move part "Early" to "Mood"')
  })
})
