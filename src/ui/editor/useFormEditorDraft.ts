import { useState, useEffect, useCallback, useMemo, useRef } from 'react'
import { arrayMove } from '@dnd-kit/sortable'
import type { DragEndEvent, DragOverEvent } from '@dnd-kit/core'
import type { Section, Question, Part, Library, Item, PartLevel } from '../../data/types'
import { FormRepository, DayRepository, LibraryRepository } from '../../data/repositories'
import { formatDate, logicalDate } from '../../core/logicalDay'
import { loadAppSettings } from '../../core/settings'
import { generateUUIDv7 } from '../../core/ids'
import {
  cloneDraftSnapshot,
  computeEditEffectiveDate,
  computeDraftDiff,
  commitFormDraft,
  isPartMoveAllowed,
  canConvertToSubQuestion,
  normalizeQuestionGateParts,
  type FormDraftSnapshot,
  type DraftDiffResult,
} from './draftEngine'

const MAX_UNDO_HISTORY = 50
const TYPING_COALESCE_MS = 1200

export function useFormEditorDraft(isOpen: boolean, onClose: () => void, onSaved?: () => void) {
  const [baseline, setBaseline] = useState<FormDraftSnapshot>({
    sections: [],
    questions: [],
    parts: [],
  })
  const [draft, setDraft] = useState<FormDraftSnapshot>({
    sections: [],
    questions: [],
    parts: [],
  })
  const [undoStack, setUndoStack] = useState<FormDraftSnapshot[]>([])
  const [redoStack, setRedoStack] = useState<FormDraftSnapshot[]>([])
  const draftRef = useRef<FormDraftSnapshot>(draft)
  draftRef.current = draft
  const lastCoalesceRef = useRef<{ key: string; at: number } | null>(null)
  const [libraries, setLibraries] = useState<Library[]>([])
  const [itemsByLibrary, setItemsByLibrary] = useState<Record<string, Item[]>>({})
  const [effectiveDate, setEffectiveDate] = useState<string>(() => formatDate(new Date()))
  const [activeSectionId, setActiveSectionId] = useState<string>('')
  const [loading, setLoading] = useState(true)
  const [notice, setNotice] = useState<string | null>(null)
  const [cycleModuleEnabled, setCycleModuleEnabled] = useState(false)
  const [trackingExtrasEnabled, setTrackingExtrasEnabled] = useState(false)

  // Sheet / Modal controls
  const [editingPartId, setEditingPartId] = useState<string | null>(null)
  const [editingQuestionId, setEditingQuestionId] = useState<string | null>(null)
  const [pendingSubConfirm, setPendingSubConfirm] = useState<{
    childId: string
    parentId: string
  } | null>(null)
  const [saveSummaryOpen, setSaveSummaryOpen] = useState(false)
  const [exitGuardOpen, setExitGuardOpen] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [hoveredSectionId, setHoveredSectionId] = useState<string | null>(null)
  const [hoveredNestId, setHoveredNestId] = useState<string | null>(null)

  const formRepo = useMemo(() => new FormRepository(), [])
  const dayRepo = useMemo(() => new DayRepository(), [])
  const libRepo = useMemo(() => new LibraryRepository(), [])

  const loadDraftFromDb = useCallback(async () => {
    setLoading(true)
    try {
      const [settings, libs, allItems] = await Promise.all([
        loadAppSettings(),
        libRepo.getLibraries(),
        libRepo.getAllItems(),
      ])

      const todayStr = logicalDate(
        new Date(),
        undefined,
        settings.formWindowEnd,
        settings.formWindowStart
      )
      const effDate = await computeEditEffectiveDate(todayStr, dayRepo)
      const snap = await formRepo.getSnapshot(effDate)

      const snapshot: FormDraftSnapshot = {
        sections: snap.sections.slice().sort((a, b) => a.order - b.order),
        questions: snap.questions.slice().sort((a, b) => a.order - b.order),
        parts: snap.parts.slice().sort((a, b) => a.order - b.order),
      }

      const groupedItems: Record<string, Item[]> = {}
      for (const item of allItems) {
        if (item.retired || item.deletedAt) continue
        if (!groupedItems[item.libraryId]) groupedItems[item.libraryId] = []
        groupedItems[item.libraryId].push(item)
      }

      setBaseline(cloneDraftSnapshot(snapshot))
      setDraft(cloneDraftSnapshot(snapshot))
      setUndoStack([])
      setRedoStack([])
      lastCoalesceRef.current = null
      setLibraries(libs)
      setItemsByLibrary(groupedItems)
      setEffectiveDate(effDate)
      setCycleModuleEnabled(Boolean(settings.modules?.cycle))
      setTrackingExtrasEnabled(
        Boolean(
          settings.modules?.trackingExtras?.streaks ||
            settings.modules?.trackingExtras?.targets ||
            settings.modules?.trackingExtras?.addedLater
        )
      )
      setActiveSectionId((prev) =>
        prev && snapshot.sections.some((s) => s.id === prev)
          ? prev
          : snapshot.sections[0]?.id || ''
      )
    } catch (err: unknown) {
      setNotice(err instanceof Error ? err.message : 'Unable to load form definition.')
    } finally {
      setLoading(false)
    }
  }, [dayRepo, formRepo, libRepo])

  const reloadLibraries = useCallback(async () => {
    const [libs, allItems] = await Promise.all([
      libRepo.getLibraries(),
      libRepo.getAllItems(),
    ])
    const grouped: Record<string, Item[]> = {}
    for (const item of allItems) {
      if (item.retired || item.deletedAt) continue
      if (!grouped[item.libraryId]) grouped[item.libraryId] = []
      grouped[item.libraryId].push(item)
    }
    setLibraries(libs)
    setItemsByLibrary(grouped)
  }, [libRepo])

  const createLibrary = useCallback(
    async (name: string): Promise<Library | null> => {
      const trimmed = name.trim()
      if (!trimmed) return null
      const created = await libRepo.createLibrary(trimmed)
      await reloadLibraries()
      return created
    },
    [libRepo, reloadLibraries]
  )

  const applyDraftChange = useCallback(
    (
      updater: (prev: FormDraftSnapshot) => FormDraftSnapshot,
      opts?: { coalesceKey?: string }
    ) => {
      const prev = draftRef.current
      const next = updater(prev)
      if (next === prev) return

      const now = Date.now()
      const coalesceKey = opts?.coalesceKey
      const sameBurst = Boolean(
        coalesceKey &&
          lastCoalesceRef.current?.key === coalesceKey &&
          now - lastCoalesceRef.current.at < TYPING_COALESCE_MS
      )

      if (sameBurst && coalesceKey) {
        lastCoalesceRef.current = { key: coalesceKey, at: now }
      } else {
        setUndoStack((hist) => [...hist.slice(-(MAX_UNDO_HISTORY - 1)), cloneDraftSnapshot(prev)])
        lastCoalesceRef.current = coalesceKey ? { key: coalesceKey, at: now } : null
      }
      setRedoStack([])
      draftRef.current = next
      setDraft(next)
    },
    []
  )

  const undo = useCallback(() => {
    setUndoStack((hist) => {
      if (hist.length === 0) return hist
      const target = hist[hist.length - 1]
      const current = cloneDraftSnapshot(draftRef.current)
      setRedoStack((r) => [...r.slice(-(MAX_UNDO_HISTORY - 1)), current])
      const restored = cloneDraftSnapshot(target)
      draftRef.current = restored
      setDraft(restored)
      lastCoalesceRef.current = null
      setEditingPartId((pid) => (pid && restored.parts.some((p) => p.id === pid) ? pid : null))
      setEditingQuestionId((qid) =>
        qid && restored.questions.some((q) => q.id === qid) ? qid : null
      )
      setActiveSectionId((sid) =>
        sid && restored.sections.some((s) => s.id === sid)
          ? sid
          : restored.sections[0]?.id || ''
      )
      return hist.slice(0, -1)
    })
  }, [])

  const redo = useCallback(() => {
    setRedoStack((hist) => {
      if (hist.length === 0) return hist
      const target = hist[hist.length - 1]
      const current = cloneDraftSnapshot(draftRef.current)
      setUndoStack((u) => [...u.slice(-(MAX_UNDO_HISTORY - 1)), current])
      const restored = cloneDraftSnapshot(target)
      draftRef.current = restored
      setDraft(restored)
      lastCoalesceRef.current = null
      setEditingPartId((pid) => (pid && restored.parts.some((p) => p.id === pid) ? pid : null))
      setEditingQuestionId((qid) =>
        qid && restored.questions.some((q) => q.id === qid) ? qid : null
      )
      setActiveSectionId((sid) =>
        sid && restored.sections.some((s) => s.id === sid)
          ? sid
          : restored.sections[0]?.id || ''
      )
      return hist.slice(0, -1)
    })
  }, [])

  useEffect(() => {
    if (isOpen) {
      setNotice(null)
      setEditingPartId(null)
      setEditingQuestionId(null)
      setSaveSummaryOpen(false)
      setExitGuardOpen(false)
      loadDraftFromDb()
    }
  }, [isOpen, loadDraftFromDb])

  const diff: DraftDiffResult = useMemo(
    () => computeDraftDiff(baseline, draft, effectiveDate),
    [baseline, draft, effectiveDate]
  )

  const addSection = useCallback(
    (name: string) => {
      const now = Date.now()
      const newSec: Section = {
        id: generateUUIDv7(now),
        name,
        icon: 'Folder',
        order: draftRef.current.sections.length,
        createdAt: now,
        updatedAt: now,
      }
      applyDraftChange((prev) => ({
        ...prev,
        sections: [...prev.sections, newSec],
      }))
      setActiveSectionId(newSec.id)
    },
    [applyDraftChange]
  )

  const renameSection = useCallback(
    (sectionId: string, name: string) => {
      applyDraftChange(
        (prev) => ({
          ...prev,
          sections: prev.sections.map((s) => (s.id === sectionId ? { ...s, name } : s)),
        }),
        { coalesceKey: `sec-name:${sectionId}` }
      )
    },
    [applyDraftChange]
  )

  const deleteSection = useCallback(
    (sectionId: string) => {
      applyDraftChange((prev) => {
        const removedQs = new Set(
          prev.questions.filter((q) => q.sectionId === sectionId).map((q) => q.id)
        )
        const nextSections = prev.sections
          .filter((s) => s.id !== sectionId)
          .map((s, idx) => ({ ...s, order: idx }))
        return {
          sections: nextSections,
          questions: prev.questions.filter((q) => q.sectionId !== sectionId),
          parts: prev.parts.filter((p) => !removedQs.has(p.questionId)),
        }
      })
      setActiveSectionId((prevActive) => {
        if (prevActive !== sectionId) return prevActive
        const next = draftRef.current.sections.find((s) => s.id !== sectionId)
        return next?.id || ''
      })
    },
    [applyDraftChange]
  )

  const addQuestion = useCallback(
    (sectionId: string, label = 'New question') => {
      const now = Date.now()
      const secQs = draftRef.current.questions.filter(
        (q) => q.sectionId === sectionId && !q.parentId
      )
      const newQ: Question = {
        id: generateUUIDv7(now),
        sectionId,
        label,
        icon: 'Sparkles',
        order: secQs.length,
        repeats: false,
        createdAt: now,
        updatedAt: now,
      }
      applyDraftChange((prev) => ({
        ...prev,
        questions: [...prev.questions, newQ],
      }))
      setEditingPartId(null)
      setEditingQuestionId(newQ.id)
    },
    [applyDraftChange]
  )

  const addSubQuestion = useCallback(
    (parentQuestionId: string) => {
      const parent = draftRef.current.questions.find((q) => q.id === parentQuestionId)
      if (!parent || parent.parentId) {
        setNotice('Sub-questions can only live inside a top-level question.')
        return
      }
      const now = Date.now()
      const siblings = draftRef.current.questions.filter((q) => q.parentId === parentQuestionId)
      const subQ: Question = {
        id: generateUUIDv7(now),
        sectionId: parent.sectionId,
        parentId: parent.id,
        label: 'Follow-up question',
        icon: 'Sparkles',
        order: siblings.length,
        repeats: parent.repeats,
        createdAt: now,
        updatedAt: now,
      }
      applyDraftChange((prev) => ({
        ...prev,
        questions: [...prev.questions, subQ],
      }))
      setEditingPartId(null)
      setEditingQuestionId(subQ.id)
    },
    [applyDraftChange]
  )

  const addPart = useCallback(
    (questionId: string) => {
      const now = Date.now()
      const qParts = draftRef.current.parts.filter((p) => p.questionId === questionId)
      const newPart: Part = {
        id: generateUUIDv7(now),
        questionId,
        kind: 'yesno',
        label: `Part ${qParts.length + 1}`,
        order: qParts.length,
        level: 'core',
        config: {},
        createdAt: now,
        updatedAt: now,
      }
      applyDraftChange((prev) => ({
        ...prev,
        parts: [...prev.parts, newPart],
      }))
      setEditingQuestionId(null)
      setEditingPartId(newPart.id)
    },
    [applyDraftChange]
  )

  const openPartSheet = useCallback((partId: string | null) => {
    lastCoalesceRef.current = null
    setEditingQuestionId(null)
    setEditingPartId(partId)
  }, [])

  const openQuestionSheet = useCallback((questionId: string | null) => {
    lastCoalesceRef.current = null
    setEditingPartId(null)
    setEditingQuestionId(questionId)
  }, [])

  const updatePartLive = useCallback(
    (updated: Part) => {
      const prevPart = draftRef.current.parts.find((p) => p.id === updated.id)
      const isTextOnlyChange =
        Boolean(prevPart) &&
        prevPart!.kind === updated.kind &&
        prevPart!.level === updated.level &&
        prevPart!.gate === updated.gate &&
        prevPart!.showWhen === updated.showWhen &&
        prevPart!.showOnCycle === updated.showOnCycle &&
        prevPart!.showInCalendar === updated.showInCalendar &&
        JSON.stringify(prevPart!.config) === JSON.stringify(updated.config) &&
        prevPart!.label !== updated.label

      applyDraftChange(
        (prev) => {
          let nextParts = prev.parts.map((p) => (p.id === updated.id ? updated : p))
          if (updated.gate) {
            const res = normalizeQuestionGateParts(
              nextParts,
              prev.questions,
              updated.questionId,
              updated.id
            )
            nextParts = res.parts
            if (res.autoMadeCore) {
              setNotice('Gate was made Core because this question already has Core parts.')
            }
          }
          return { ...prev, parts: nextParts }
        },
        isTextOnlyChange ? { coalesceKey: `part-label:${updated.id}` } : undefined
      )
    },
    [applyDraftChange]
  )

  const deletePartFromDraft = useCallback(
    (partId: string) => {
      applyDraftChange((prev) => ({
        ...prev,
        parts: prev.parts.filter((p) => p.id !== partId),
      }))
      setEditingPartId((prev) => (prev === partId ? null : prev))
    },
    [applyDraftChange]
  )

  const updateQuestionLive = useCallback(
    (updated: Question) => {
      const prevQ = draftRef.current.questions.find((q) => q.id === updated.id)
      const isLabelOnlyChange =
        Boolean(prevQ) &&
        prevQ!.icon === updated.icon &&
        prevQ!.repeats === updated.repeats &&
        prevQ!.showWhen === updated.showWhen &&
        prevQ!.label !== updated.label

      applyDraftChange(
        (prev) => ({
          ...prev,
          questions: prev.questions.map((q) => (q.id === updated.id ? updated : q)),
        }),
        isLabelOnlyChange ? { coalesceKey: `q-label:${updated.id}` } : undefined
      )
    },
    [applyDraftChange]
  )

  const bulkUpdateQuestionParts = useCallback(
    (
      questionId: string,
      patch: Partial<{ level: PartLevel; showOnCycle: boolean; showInCalendar: boolean }>
    ) => {
      applyDraftChange((prev) => ({
        ...prev,
        parts: prev.parts.map((p) =>
          p.questionId === questionId ? { ...p, ...patch } : p
        ),
      }))
      setNotice('Updated all parts inside this question.')
    },
    [applyDraftChange]
  )

  const deleteQuestionFromDraft = useCallback(
    (questionId: string) => {
      applyDraftChange((prev) => {
        const removedIds = new Set(
          prev.questions
            .filter((q) => q.id === questionId || q.parentId === questionId)
            .map((q) => q.id)
        )
        return {
          ...prev,
          questions: prev.questions.filter((q) => !removedIds.has(q.id)),
          parts: prev.parts.filter((p) => !removedIds.has(p.questionId)),
        }
      })
      setEditingQuestionId(null)
    },
    [applyDraftChange]
  )

  const moveQuestionToSection = useCallback(
    (questionId: string, targetSectionId: string) => {
      applyDraftChange((prev) => {
        const targetOrder = prev.questions.filter(
          (q) => q.sectionId === targetSectionId && !q.parentId
        ).length
        const nextQs = prev.questions.map((q) => {
          if (q.id === questionId) {
            return { ...q, sectionId: targetSectionId, parentId: undefined, order: targetOrder }
          }
          if (q.parentId === questionId) {
            return { ...q, sectionId: targetSectionId }
          }
          return q
        })
        const targetSecName = prev.sections.find((s) => s.id === targetSectionId)?.name || 'section'
        setNotice(`Moved question to "${targetSecName}".`)
        return { ...prev, questions: nextQs }
      })
    },
    [applyDraftChange]
  )

  const requestMakeSubQuestion = useCallback(
    (childId: string, parentId: string) => {
      const childQ = draftRef.current.questions.find((q) => q.id === childId)
      const parentQ = draftRef.current.questions.find((q) => q.id === parentId)
      if (!childQ || !parentQ) return
      const check = canConvertToSubQuestion(childQ, parentQ, draftRef.current.questions)
      if (!check.allowed) {
        setNotice(check.reason || 'Cannot convert to sub-question.')
        return
      }
      setPendingSubConfirm({ childId, parentId })
    },
    []
  )

  const confirmMakeSubQuestion = useCallback(() => {
    if (!pendingSubConfirm) return
    const { childId, parentId } = pendingSubConfirm
    applyDraftChange((prev) => {
      const parentQ = prev.questions.find((q) => q.id === parentId)
      if (!parentQ) return prev
      const siblingCount = prev.questions.filter((q) => q.parentId === parentId).length
      return {
        ...prev,
        questions: prev.questions.map((q) =>
          q.id === childId
            ? {
                ...q,
                sectionId: parentQ.sectionId,
                parentId: parentQ.id,
                order: siblingCount,
              }
            : q
        ),
      }
    })
    setPendingSubConfirm(null)
  }, [pendingSubConfirm, applyDraftChange])

  const liftSubQuestionOut = useCallback(
    (subQuestionId: string) => {
      applyDraftChange((prev) => {
        const subQ = prev.questions.find((q) => q.id === subQuestionId)
        if (!subQ) return prev
        const nextOrder = prev.questions.filter(
          (q) => q.sectionId === subQ.sectionId && !q.parentId
        ).length
        return {
          ...prev,
          questions: prev.questions.map((q) =>
            q.id === subQuestionId ? { ...q, parentId: undefined, order: nextOrder } : q
          ),
        }
      })
    },
    [applyDraftChange]
  )

  const handleDragOver = useCallback((event: DragOverEvent) => {
    const activeData = event.active.data.current as { type?: string } | undefined
    const overData = event.over?.data.current as
      | { type?: string; sectionId?: string; questionId?: string }
      | undefined

    if (activeData?.type === 'question' && overData?.type === 'section-tab' && overData.sectionId) {
      setHoveredSectionId(overData.sectionId)
    } else {
      setHoveredSectionId(null)
    }

    if (activeData?.type === 'question' && overData?.type === 'nest-into' && overData.questionId) {
      setHoveredNestId(overData.questionId)
    } else {
      setHoveredNestId(null)
    }
  }, [])

  const handleDragEnd = useCallback(
    (event: DragEndEvent) => {
      setHoveredSectionId(null)
      setHoveredNestId(null)

      const { active, over } = event
      if (!over || active.id === over.id) return

      const activeData = active.data.current as
        | { type: 'section-tab'; sectionId: string }
        | { type: 'question'; questionId: string; sectionId: string; isSub?: boolean }
        | { type: 'part'; partId: string; questionId: string }
        | undefined

      const overData = over.data.current as
        | { type: 'section-tab'; sectionId: string }
        | { type: 'question'; questionId: string; sectionId: string; isSub?: boolean }
        | { type: 'part'; partId: string; questionId: string }
        | { type: 'nest-into'; questionId: string }
        | undefined

      if (!activeData || !overData) return

      // 1. Reorder section tabs by long-press drag
      if (activeData.type === 'section-tab' && overData.type === 'section-tab') {
        applyDraftChange((prev) => {
          const oldIdx = prev.sections.findIndex((s) => s.id === activeData.sectionId)
          const newIdx = prev.sections.findIndex((s) => s.id === overData.sectionId)
          if (oldIdx < 0 || newIdx < 0 || oldIdx === newIdx) return prev
          const moved = arrayMove(prev.sections, oldIdx, newIdx).map((s, idx) => ({
            ...s,
            order: idx,
          }))
          return { ...prev, sections: moved }
        })
        return
      }

      // 2. Question drag interactions
      if (activeData.type === 'question') {
        // Drop onto another section tab -> move to that section
        if (overData.type === 'section-tab' && overData.sectionId !== activeData.sectionId) {
          moveQuestionToSection(activeData.questionId, overData.sectionId)
          return
        }

        // Drop inside another question's nest area -> ask to make sub-question
        if (overData.type === 'nest-into' && overData.questionId !== activeData.questionId) {
          requestMakeSubQuestion(activeData.questionId, overData.questionId)
          return
        }

        // Drop onto another question
        if (overData.type === 'question') {
          const draggedQ = draftRef.current.questions.find((q) => q.id === activeData.questionId)
          const targetQ = draftRef.current.questions.find((q) => q.id === overData.questionId)
          if (!draggedQ || !targetQ) return

          // Dragging a sub-question onto top-level question lifts it back out
          if (draggedQ.parentId && !targetQ.parentId) {
            liftSubQuestionOut(draggedQ.id)
            return
          }

          // Reorder within same level (same section, both top-level or same parent)
          if (
            draggedQ.sectionId === targetQ.sectionId &&
            (draggedQ.parentId || '') === (targetQ.parentId || '')
          ) {
            applyDraftChange((prev) => {
              const siblings = prev.questions
                .filter(
                  (q) =>
                    q.sectionId === draggedQ.sectionId &&
                    (q.parentId || '') === (draggedQ.parentId || '')
                )
                .sort((a, b) => a.order - b.order)
              const oldIdx = siblings.findIndex((q) => q.id === draggedQ.id)
              const newIdx = siblings.findIndex((q) => q.id === targetQ.id)
              if (oldIdx < 0 || newIdx < 0 || oldIdx === newIdx) return prev
              const moved = arrayMove(siblings, oldIdx, newIdx).map((q, idx) => ({
                ...q,
                order: idx,
              }))
              const movedMap = new Map(moved.map((q) => [q.id, q]))
              return {
                ...prev,
                questions: prev.questions.map((q) => movedMap.get(q.id) || q),
              }
            })
          }
        }
        return
      }

      // 3. Part drag interactions
      if (activeData.type === 'part') {
        const targetQuestionId =
          overData.type === 'part' || overData.type === 'question' || overData.type === 'nest-into'
            ? overData.questionId
            : null
        if (!targetQuestionId) return

        // Same question reorder
        if (targetQuestionId === activeData.questionId && overData.type === 'part') {
          applyDraftChange((prev) => {
            const qParts = prev.parts
              .filter((p) => p.questionId === activeData.questionId)
              .sort((a, b) => a.order - b.order)
            const oldIdx = qParts.findIndex((p) => p.id === activeData.partId)
            const newIdx = qParts.findIndex((p) => p.id === overData.partId)
            if (oldIdx < 0 || newIdx < 0 || oldIdx === newIdx) return prev
            const moved = arrayMove(qParts, oldIdx, newIdx).map((p, idx) => ({ ...p, order: idx }))
            const movedMap = new Map(moved.map((p) => [p.id, p]))
            return {
              ...prev,
              parts: prev.parts.map((p) => movedMap.get(p.id) || p),
            }
          })
          return
        }

        // Cross-question move (refuse if repeat settings differ)
        if (targetQuestionId !== activeData.questionId) {
          const srcQ = draftRef.current.questions.find((q) => q.id === activeData.questionId)
          const dstQ = draftRef.current.questions.find((q) => q.id === targetQuestionId)
          if (!srcQ || !dstQ) return

          const check = isPartMoveAllowed(srcQ, dstQ)
          if (!check.allowed) {
            setNotice(check.reason || 'Cannot move part between these questions.')
            return
          }

          applyDraftChange((prev) => {
            const dstOrder = prev.parts.filter((p) => p.questionId === dstQ.id).length
            return {
              ...prev,
              parts: prev.parts.map((p) =>
                p.id === activeData.partId
                  ? { ...p, questionId: dstQ.id, order: dstOrder }
                  : p
              ),
            }
          })
        }
      }
    },
    [applyDraftChange, moveQuestionToSection, requestMakeSubQuestion, liftSubQuestionOut]
  )

  const handleRequestSave = useCallback(() => {
    const blankQ = draft.questions.find((q) => !q.label.trim())
    if (blankQ) {
      setActiveSectionId(blankQ.sectionId)
      setEditingPartId(null)
      setEditingQuestionId(blankQ.id)
      setNotice('Please give every question a non-empty label before saving.')
      return
    }
    const blankPart = draft.parts.find((p) => !p.label.trim())
    if (blankPart) {
      const parentQ = draft.questions.find((q) => q.id === blankPart.questionId)
      if (parentQ) setActiveSectionId(parentQ.sectionId)
      setEditingQuestionId(null)
      setEditingPartId(blankPart.id)
      setNotice('Please give every part a non-empty label before saving.')
      return
    }
    if (!diff.hasChanges) {
      setNotice('No changes to save.')
      return
    }
    setSaveSummaryOpen(true)
  }, [diff.hasChanges, draft.questions, draft.parts])

  const handleConfirmSave = useCallback(async () => {
    setIsSaving(true)
    try {
      await commitFormDraft(baseline, draft, effectiveDate)
      setUndoStack([])
      setRedoStack([])
      lastCoalesceRef.current = null
      setSaveSummaryOpen(false)
      onSaved?.()
      onClose()
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Failed to save changes.')
    } finally {
      setIsSaving(false)
    }
  }, [baseline, draft, effectiveDate, onClose, onSaved])

  const handleRequestExit = useCallback(() => {
    if (diff.hasChanges) {
      setExitGuardOpen(true)
    } else {
      setUndoStack([])
      setRedoStack([])
      onClose()
    }
  }, [diff.hasChanges, onClose])

  return {
    loading,
    baseline,
    draft,
    diff,
    libraries,
    itemsByLibrary,
    effectiveDate,
    activeSectionId,
    setActiveSectionId,
    cycleModuleEnabled,
    trackingExtrasEnabled,
    notice,
    setNotice,
    editingPartId,
    setEditingPartId: openPartSheet,
    editingQuestionId,
    setEditingQuestionId: openQuestionSheet,
    pendingSubConfirm,
    setPendingSubConfirm,
    saveSummaryOpen,
    setSaveSummaryOpen,
    exitGuardOpen,
    setExitGuardOpen,
    isSaving,
    hoveredSectionId,
    hoveredNestId,
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    undo,
    redo,
    loadDraftFromDb,
    reloadLibraries,
    createLibrary,
    addSection,
    renameSection,
    deleteSection,
    addQuestion,
    addSubQuestion,
    addPart,
    updatePartLive,
    deletePartFromDraft,
    updateQuestionLive,
    bulkUpdateQuestionParts,
    deleteQuestionFromDraft,
    moveQuestionToSection,
    requestMakeSubQuestion,
    confirmMakeSubQuestion,
    liftSubQuestionOut,
    handleDragOver,
    handleDragEnd,
    handleRequestSave,
    handleConfirmSave,
    handleRequestExit,
  }
}
