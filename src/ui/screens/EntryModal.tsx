import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Bookmark,
  ChevronRight,
  GitBranch,
  Link2,
  Trash2,
  X,
} from 'lucide-react'
import {
  AnswerRepository,
  CaptureRepository,
  ChapterRepository,
  DraftRepository,
  EntryLinkRepository,
  EntryRepository,
  LibraryRepository,
  StudioRepository,
  type RelatedEntrySummary,
} from '../../data/repositories'
import {
  MAX_ENTRY_NESTING_DEPTH,
  type Answer,
  type AnswerValue,
  type Capture,
  type CaptureAttachContext,
  type CaptureLink,
  type Entry,
  type EntryDraftPayload,
  type EntryLabelValue,
  type Item,
  type Qubit,
  type Trinket,
} from '../../data/types'
import { generateUUIDv7 } from '../../core/ids'
import {
  buildInheritedMapForNodeChain,
  getVisibleQubitsForNode,
  validateEntryFields,
  type EntryDraftNode,
} from '../../core/entryValidation'
import { getEntryDisplayLabel } from '../../core/inheritance'
import { type ShowWhenContext } from '../../core/showWhen'
import { isActiveOnDate } from '../../core/effectiveDating'
import { formatDateForUser } from '../../core/settings'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { resolveStudioIconComponent } from '../../core/questionIcons'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import { getQubitBentoSpanClass } from '../../core/bentoSpans'
import { QubitField } from '../widgets/QubitField'
import { ScaleWidget } from '../widgets/ScaleWidget'
import { SearchableLibrarySelect } from '../widgets/SearchableLibrarySelect'
import {
  InlineSubEntryCard,
  type OpenEntryRequestLink,
} from './InlineSubEntryCard'

export type OpenEntryRequest = OpenEntryRequestLink

interface EntryModalProps {
  isOpen: boolean
  date: string
  trinketId: string
  entryId?: string
  parentEntryId?: string
  initialLabelText?: string
  initialAnswers?: Record<string, AnswerValue>
  captureAttachContext?: CaptureAttachContext
  resumeDraft?: EntryDraftPayload
  readOnly?: boolean
  showWhenCtx: ShowWhenContext
  onClose: () => void
  onSaved?: (msg: string) => void
  onOpenLinkedEntry?: (req: OpenEntryRequest) => void
  onOpenCapture?: (captureId: string) => void
}

function getNodeAtPath(root: EntryDraftNode, path: number[]): EntryDraftNode {
  let cur = root
  for (const idx of path) {
    if (cur.children[idx]) cur = cur.children[idx]
  }
  return cur
}

function pathsEqual(a: number[] | null, b: number[] | null): boolean {
  if (!a || !b) return false
  if (a.length !== b.length) return false
  return a.every((v, idx) => v === b[idx])
}

function updateNodeAtPath(
  root: EntryDraftNode,
  path: number[],
  updater: (node: EntryDraftNode) => EntryDraftNode
): EntryDraftNode {
  if (path.length === 0) return updater(root)
  const [head, ...rest] = path
  const nextChildren = root.children.map((child, idx) =>
    idx === head ? updateNodeAtPath(child, rest, updater) : child
  )
  return { ...root, children: nextChildren }
}

function collectDraftTrinketIds(node: EntryDraftNode, acc: Set<string>): void {
  if (!node.deleted) {
    acc.add(node.trinketId)
    for (const child of node.children) {
      collectDraftTrinketIds(child, acc)
    }
  }
}

export const EntryModal: React.FC<EntryModalProps> = ({
  isOpen,
  date,
  trinketId,
  entryId,
  parentEntryId,
  initialLabelText,
  initialAnswers,
  captureAttachContext,
  resumeDraft,
  readOnly = false,
  showWhenCtx,
  onClose,
  onSaved,
  onOpenLinkedEntry,
  onOpenCapture,
}) => {
  const [dateFormat] = useSetting('dateFormat')
  const [allTrinkets, setAllTrinkets] = useState<Trinket[]>([])
  const [allQubits, setAllQubits] = useState<Qubit[]>([])
  const [entriesOnDate, setEntriesOnDate] = useState<Entry[]>([])
  const [recentEntries, setRecentEntries] = useState<Entry[]>([])
  const [entriesById, setEntriesById] = useState<Map<string, Entry>>(new Map())
  const [answersByEntryId, setAnswersByEntryId] = useState<Map<string, Answer[]>>(new Map())
  const [itemsById, setItemsById] = useState<Map<string, Item>>(new Map())
  const [relatedByEntryId, setRelatedByEntryId] = useState<Map<string, RelatedEntrySummary[]>>(
    new Map()
  )
  const [captureAttachments, setCaptureAttachments] = useState<
    Array<{ link: CaptureLink; capture: Capture }>
  >([])
  const [pendingCaptureMeta, setPendingCaptureMeta] = useState<Capture | null>(null)
  const [baseDepth, setBaseDepth] = useState<number>(1)
  const [externalParentLabel, setExternalParentLabel] = useState<string>('')
  const [isPracticeMode, setIsPracticeMode] = useState<boolean>(false)

  const [rootDraft, setRootDraft] = useState<EntryDraftNode | null>(null)
  const [activeDraftId, setActiveDraftId] = useState<string | null>(null)
  const [activeAttachCtx, setActiveAttachCtx] = useState<CaptureAttachContext | undefined>(
    undefined
  )
  const [initialSnapshot, setInitialSnapshot] = useState<string>('')

  const [addInsidePath, setAddInsidePath] = useState<number[] | null>(null)
  const [linkPickerPath, setLinkPickerPath] = useState<number[] | null>(null)
  const [linkTargetId, setLinkTargetId] = useState('')
  const [linkLabel, setLinkLabel] = useState('')
  const [discardPromptOpen, setDiscardPromptOpen] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [pulsingKey, setPulsingKey] = useState<string | null>(null)
  const pulseTimerRef = useRef<number | null>(null)

  const clearPulse = useCallback(() => {
    setPulsingKey(null)
    setErrorMsg(null)
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current)
      pulseTimerRef.current = null
    }
  }, [])

  useEffect(() => {
    return () => {
      if (pulseTimerRef.current !== null) {
        window.clearTimeout(pulseTimerRef.current)
      }
    }
  }, [])

  const triggerPulse = useCallback((key: string, message: string) => {
    if (pulseTimerRef.current !== null) window.clearTimeout(pulseTimerRef.current)
    setPulsingKey(key)
    setErrorMsg(message)
    pulseTimerRef.current = window.setTimeout(() => {
      setPulsingKey(null)
      pulseTimerRef.current = null
    }, 2400)
  }, [])

  const trinketsById = useMemo(
    () => new Map(allTrinkets.map((t) => [t.id, t])),
    [allTrinkets]
  )
  const qubitsById = useMemo(
    () => new Map(allQubits.map((q) => [q.id, q])),
    [allQubits]
  )
  const qubitsByTrinket = useMemo(() => {
    const map = new Map<string, Qubit[]>()
    for (const q of allQubits) {
      map.set(q.trinketId, [...(map.get(q.trinketId) ?? []), q])
    }
    return map
  }, [allQubits])

  const loadData = useCallback(async () => {
    if (!isOpen) return
    const studioRepo = new StudioRepository()
    const entryRepo = new EntryRepository()
    const answerRepo = new AnswerRepository()
    const linkRepo = new EntryLinkRepository()
    const libRepo = new LibraryRepository()
    const chapterRepo = new ChapterRepository()
    const capRepo = new CaptureRepository()

    const resolvedAttachCtx = resumeDraft?.captureAttachContext ?? captureAttachContext
    setActiveAttachCtx(resolvedAttachCtx)
    setActiveDraftId(resumeDraft?.draftId ?? null)

    const [
      everyTrinket,
      everyQubit,
      dayEntries,
      recent,
      dayAnswers,
      allItems,
      loadedEntry,
      openChapter,
      capLinks,
      pendingCap,
    ] = await Promise.all([
      studioRepo.getTrinkets(undefined, { includeRetired: true }),
      studioRepo.getQubits(undefined, { includeRetired: true }),
      entryRepo.getEntriesForDate(date),
      entryRepo.getRecentEntries(60),
      answerRepo.getAnswersForDate(date),
      libRepo.getAllItems(),
      entryId ? entryRepo.getEntryById(entryId) : Promise.resolve(undefined),
      chapterRepo.getOpenChapter(),
      entryId ? capRepo.getLinksForEntry(entryId) : Promise.resolve([]),
      resolvedAttachCtx ? capRepo.getCaptureById(resolvedAttachCtx.captureId) : Promise.resolve(undefined),
    ])
    setIsPracticeMode(!openChapter)
    setPendingCaptureMeta(pendingCap ?? null)

    const attList: Array<{ link: CaptureLink; capture: Capture }> = []
    for (const l of capLinks) {
      const cap = await capRepo.getCaptureById(l.captureId)
      if (cap) attList.push({ link: l, capture: cap })
    }
    setCaptureAttachments(attList)

    setAllTrinkets(everyTrinket)
    setAllQubits(everyQubit)
    setEntriesOnDate(dayEntries)
    setRecentEntries(recent)

    const eMap = new Map<string, Entry>()
    for (const e of [...recent, ...dayEntries]) eMap.set(e.id, e)
    if (loadedEntry) eMap.set(loadedEntry.id, loadedEntry)

    const aMap = new Map<string, Answer[]>()
    for (const ans of dayAnswers) {
      aMap.set(ans.entryId, [...(aMap.get(ans.entryId) ?? []), ans])
    }
    const iMap = new Map(allItems.map((i) => [i.id, i]))
    setItemsById(iMap)

    const trMap = new Map(everyTrinket.map((t) => [t.id, t]))

    const chain: Entry[] = []
    let cursorParent = loadedEntry?.parentEntryId ?? parentEntryId
    while (cursorParent) {
      const p = eMap.get(cursorParent) ?? (await entryRepo.getEntryById(cursorParent))
      if (!p || chain.some((x) => x.id === p.id)) break
      chain.unshift(p)
      eMap.set(p.id, p)
      cursorParent = p.parentEntryId
    }
    setBaseDepth(chain.length + 1)
    if (chain.length > 0) {
      const immediateParent = chain[chain.length - 1]
      setExternalParentLabel(
        getEntryDisplayLabel(immediateParent, trMap.get(immediateParent.trinketId), iMap)
      )
    } else {
      setExternalParentLabel('')
    }

    const relMap = new Map<string, RelatedEntrySummary[]>()

    const buildNodeFromPersisted = async (ent: Entry): Promise<EntryDraftNode> => {
      const ownAnswers =
        aMap.get(ent.id) ?? (await answerRepo.getAnswersForEntry(ent.id))
      if (!aMap.has(ent.id)) aMap.set(ent.id, ownAnswers)

      const valMap: Record<string, AnswerValue> = {}
      for (const ans of ownAnswers) {
        valMap[ans.qubitId] = ans.value
      }

      const [persistedChildren, relList] = await Promise.all([
        entryRepo.getChildren(ent.id),
        linkRepo.getRelatedEntries(ent.id),
      ])
      relMap.set(ent.id, relList)

      const childNodes = await Promise.all(persistedChildren.map(buildNodeFromPersisted))
      return {
        localId: ent.id,
        entryId: ent.id,
        trinketId: ent.trinketId,
        starred: Boolean(ent.starred),
        gatedOn: true,
        labelText: ent.label && 'text' in ent.label ? ent.label.text : '',
        labelItemId: ent.label && 'itemId' in ent.label ? ent.label.itemId : '',
        rating: ent.rating,
        answers: valMap,
        linksToAdd: [],
        linksToRemove: [],
        children: childNodes,
      }
    }

    let nextRoot: EntryDraftNode
    if (resumeDraft) {
      nextRoot = resumeDraft.node
      if (loadedEntry) {
        await buildNodeFromPersisted(loadedEntry)
      }
    } else if (loadedEntry) {
      nextRoot = await buildNodeFromPersisted(loadedEntry)
    } else {
      const targetTr = trMap.get(trinketId)
      nextRoot = {
        localId: generateUUIDv7(),
        trinketId,
        starred: false,
        gatedOn: targetTr?.gated ? undefined : true,
        labelText: initialLabelText ?? '',
        labelItemId: '',
        answers: initialAnswers ? { ...initialAnswers } : {},
        linksToAdd: [],
        linksToRemove: [],
        children: [],
      }
    }

    setEntriesById(eMap)
    setAnswersByEntryId(aMap)
    setRelatedByEntryId(relMap)
    setRootDraft(nextRoot)
    setInitialSnapshot(resumeDraft ? '' : JSON.stringify(nextRoot))
    setAddInsidePath(null)
    setLinkPickerPath(null)
    setDiscardPromptOpen(false)
    setConfirmDeleteOpen(false)
    clearPulse()
  }, [
    isOpen,
    date,
    trinketId,
    entryId,
    parentEntryId,
    initialLabelText,
    initialAnswers,
    captureAttachContext,
    resumeDraft,
    clearPulse,
  ])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const rootTrinket = rootDraft ? trinketsById.get(rootDraft.trinketId) ?? null : null
  const rootQubits = useMemo(
    () =>
      (rootDraft ? qubitsByTrinket.get(rootDraft.trinketId) ?? [] : []).filter(
        (q) =>
          !q.deletedAt &&
          (isActiveOnDate(q, date) || (rootDraft ? q.id in rootDraft.answers : false))
      ),
    [rootDraft, qubitsByTrinket, date]
  )

  const canNestOnRoot = baseDepth < MAX_ENTRY_NESTING_DEPTH
  const isDirty = useMemo(
    () => Boolean(rootDraft && JSON.stringify(rootDraft) !== initialSnapshot),
    [rootDraft, initialSnapshot]
  )

  const patchNode = useCallback(
    (path: number[], updater: (node: EntryDraftNode) => EntryDraftNode) => {
      clearPulse()
      setRootDraft((prev) => (prev ? updateNodeAtPath(prev, path, updater) : prev))
    },
    [clearPulse]
  )

  const handleRemoveSubEntry = useCallback(
    (path: number[]) => {
      if (readOnly || path.length === 0) return
      clearPulse()
      const removedIndex = path[path.length - 1]
      setRootDraft((prev) => {
        if (!prev) return prev
        return updateNodeAtPath(prev, path.slice(0, -1), (parent) => {
          const updatedChildren = parent.children
            .map((ch, idx) =>
              idx === removedIndex
                ? ch.entryId
                  ? { ...ch, deleted: true }
                  : null
                : ch
            )
            .filter((x): x is EntryDraftNode => x !== null)
          return { ...parent, children: updatedChildren }
        })
      })
      setAddInsidePath(null)
      setLinkPickerPath(null)
    },
    [readOnly, clearPulse]
  )

  const handleCloseAttempt = useCallback(() => {
    if (addInsidePath) {
      setAddInsidePath(null)
      return
    }
    if (linkPickerPath) {
      setLinkPickerPath(null)
      return
    }
    if (!readOnly && isDirty) {
      setDiscardPromptOpen(true)
      return
    }
    onClose()
  }, [addInsidePath, linkPickerPath, readOnly, isDirty, onClose])

  useBackLayer(isOpen, handleCloseAttempt, { scrollLock: true })
  useBackLayer(discardPromptOpen, () => setDiscardPromptOpen(false), { scrollLock: true })

  const rootInheritedMap = useMemo(() => {
    if (!rootDraft) return new Map()
    return buildInheritedMapForNodeChain({
      chain: [rootDraft],
      date,
      parentEntryId,
      entriesById,
      answersByEntryId,
      currentQubits: rootQubits,
      qubitsById,
      trinketsById,
      itemsById,
    })
  }, [
    rootDraft,
    date,
    parentEntryId,
    entriesById,
    answersByEntryId,
    rootQubits,
    qubitsById,
    trinketsById,
    itemsById,
  ])

  const rootVisibleQubits = useMemo(() => {
    if (!rootDraft) return []
    return getVisibleQubitsForNode({
      node: rootDraft,
      currentQubits: rootQubits,
      inheritedMap: rootInheritedMap,
      showWhenCtx,
      date,
    })
  }, [rootDraft, rootQubits, rootInheritedMap, showWhenCtx, date])

  const getCandidatesForPath = useCallback(
    (path: number[] | null) => {
      if (!path || !rootDraft) return []
      const targetNode = getNodeAtPath(rootDraft, path)
      const targetTr = trinketsById.get(targetNode.trinketId)
      if (!targetTr) return []
      const usedToday = new Set(entriesOnDate.filter((e) => !e.deletedAt).map((e) => e.trinketId))
      collectDraftTrinketIds(rootDraft, usedToday)

      const suggestedOrder = new Map(targetTr.children.map((id, idx) => [id, idx]))
      return allTrinkets
        .filter((cand) => {
          if (cand.validTo || cand.deletedAt) return false
          if (cand.id === targetTr.id) return false
          if (!cand.repeats && usedToday.has(cand.id)) return false
          return true
        })
        .sort((a, b) => {
          const aIdx = suggestedOrder.get(a.id)
          const bIdx = suggestedOrder.get(b.id)
          if (aIdx !== undefined && bIdx !== undefined) return aIdx - bIdx
          if (aIdx !== undefined) return -1
          if (bIdx !== undefined) return 1
          return a.order - b.order
        })
    },
    [rootDraft, trinketsById, entriesOnDate, allTrinkets]
  )

  const getLinkableForPath = useCallback(
    (path: number[] | null) => {
      if (!path || !rootDraft) return []
      const targetNode = getNodeAtPath(rootDraft, path)
      const persistedRelatedIds = new Set(
        (targetNode.entryId ? relatedByEntryId.get(targetNode.entryId) ?? [] : []).map(
          (r) => r.entry.id
        )
      )
      const stagedLinkIds = new Set(targetNode.linksToAdd.map((l) => l.targetEntryId))
      const seen = new Set<string>()
      const merged: Entry[] = []
      for (const e of [...entriesOnDate, ...recentEntries]) {
        if (e.deletedAt || seen.has(e.id)) continue
        if (e.id === targetNode.entryId) continue
        if (persistedRelatedIds.has(e.id) || stagedLinkIds.has(e.id)) continue
        seen.add(e.id)
        merged.push(e)
      }
      return merged
    },
    [rootDraft, entriesOnDate, recentEntries, relatedByEntryId]
  )

  const validateTreeRecursive = (
    node: EntryDraftNode,
    chain: EntryDraftNode[]
  ): { targetKey: string; message: string } | null => {
    if (node.deleted) return null
    const tr = trinketsById.get(node.trinketId)
    if (!tr) return null

    const trQubits = (qubitsByTrinket.get(node.trinketId) ?? []).filter(
      (q) => !q.validTo && !q.deletedAt
    )
    const inhMap = buildInheritedMapForNodeChain({
      chain,
      date,
      parentEntryId,
      entriesById,
      answersByEntryId,
      currentQubits: trQubits,
      qubitsById,
      trinketsById,
      itemsById,
    })
    const visQubits = getVisibleQubitsForNode({
      node,
      currentQubits: trQubits,
      inheritedMap: inhMap,
      showWhenCtx,
      date,
    })

    const inheritedValues = new Map<string, AnswerValue>()
    for (const [qId, eff] of inhMap.entries()) {
      if (eff.value !== undefined) inheritedValues.set(qId, eff.value)
    }

    let label: EntryLabelValue | undefined
    if (tr.label.mode === 'text' && node.labelText.trim()) {
      label = { text: node.labelText.trim() }
    } else if (tr.label.mode === 'library' && node.labelItemId) {
      label = { itemId: node.labelItemId }
    }

    const issue = validateEntryFields({
      trinket: tr,
      visibleQubits: visQubits,
      gatedOn: node.gatedOn,
      label,
      rating: node.rating,
      answers: node.answers,
      inheritedValues,
    })

    if (issue) {
      const suffix =
        issue.fieldKind === 'qubit' && issue.qubitId
          ? `qubit:${issue.qubitId}`
          : issue.fieldKind
      return {
        targetKey: `${node.localId}:${suffix}`,
        message: issue.message,
      }
    }

    if (!tr.gated || node.gatedOn === true) {
      for (const child of node.children) {
        const childErr = validateTreeRecursive(child, [...chain, child])
        if (childErr) return childErr
      }
    }
    return null
  }

  const saveTreeRecursive = async (
    node: EntryDraftNode,
    nodeParentId: string | undefined,
    entryRepo: EntryRepository,
    answerRepo: AnswerRepository,
    linkRepo: EntryLinkRepository,
    trMap: Map<string, Trinket>
  ): Promise<string | undefined> => {
    if (node.deleted) {
      if (node.entryId) {
        await entryRepo.softDeleteEntry(node.entryId)
      }
      return undefined
    }

    const tr = trMap.get(node.trinketId)
    if (tr?.gated && node.gatedOn === false) {
      if (node.entryId) {
        await entryRepo.softDeleteEntry(node.entryId)
      }
      return undefined
    }

    let label: EntryLabelValue | undefined
    if (tr?.label.mode === 'text' && node.labelText.trim()) {
      label = { text: node.labelText.trim() }
    } else if (tr?.label.mode === 'library' && node.labelItemId) {
      label = { itemId: node.labelItemId }
    }

    const saved = node.entryId
      ? await entryRepo.updateEntry(node.entryId, {
          label,
          rating: node.rating,
          starred: node.starred,
        })
      : await entryRepo.createEntry({
          date,
          trinketId: node.trinketId,
          parentEntryId: nodeParentId,
          label,
          rating: node.rating,
          starred: node.starred,
        })

    const shouldPersistAnswers = !tr?.gated || node.gatedOn === true
    const trQubits = qubitsByTrinket.get(node.trinketId) ?? []
    const valuesByQubitId: Record<string, AnswerValue | undefined> = {}
    for (const q of trQubits) {
      const val = shouldPersistAnswers ? node.answers[q.id] : undefined
      valuesByQubitId[q.id] = val ?? undefined
    }
    for (const [qId, val] of Object.entries(node.answers)) {
      if (!(qId in valuesByQubitId)) {
        valuesByQubitId[qId] = shouldPersistAnswers ? (val ?? undefined) : undefined
      }
    }

    await answerRepo.replaceEntryAnswers(saved.id, valuesByQubitId)

    for (const rmId of node.linksToRemove ?? []) {
      await linkRepo.unlinkEntries(rmId)
    }

    for (const l of node.linksToAdd) {
      await linkRepo.linkEntries({
        fromEntryId: saved.id,
        toEntryId: l.targetEntryId,
        label: l.label,
      })
    }

    if (shouldPersistAnswers) {
      for (const child of node.children) {
        await saveTreeRecursive(child, saved.id, entryRepo, answerRepo, linkRepo, trMap)
      }
    }
    return saved.id
  }

  const handleSaveEntryDraft = async () => {
    if (!rootDraft || readOnly || saving) return
    setSaving(true)
    clearPulse()
    try {
      const draftId = activeDraftId ?? generateUUIDv7()
      await new DraftRepository().saveEntryDraft({
        draftId,
        date,
        trinketId: rootDraft.trinketId,
        entryId: rootDraft.entryId,
        parentEntryId,
        captureAttachContext: activeAttachCtx,
        node: rootDraft,
        updatedAt: Date.now(),
      })
      setActiveDraftId(draftId)
      setDiscardPromptOpen(false)
      onSaved?.('Draft saved to Inbox')
      onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save draft')
    } finally {
      setSaving(false)
    }
  }

  const handleSaveRoot = async () => {
    if (!rootDraft || !rootTrinket || readOnly || saving) return

    const validationIssue = validateTreeRecursive(rootDraft, [rootDraft])
    if (validationIssue) {
      setDiscardPromptOpen(false)
      triggerPulse(validationIssue.targetKey, validationIssue.message)
      window.requestAnimationFrame(() => {
        document
          .getElementById(`entry-field-${validationIssue.targetKey}`)
          ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
      })
      return
    }

    if (rootTrinket.gated && rootDraft.gatedOn === false) {
      setSaving(true)
      clearPulse()
      try {
        if (rootDraft.entryId) {
          await new EntryRepository().softDeleteEntry(rootDraft.entryId)
        }
        if (activeDraftId) {
          await new DraftRepository().deleteEntryDraft(activeDraftId)
        }
        setDiscardPromptOpen(false)
        onSaved?.(`Marked ${rootTrinket.title} as No`)
        onClose()
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Unable to save entry')
      } finally {
        setSaving(false)
      }
      return
    }

    setSaving(true)
    clearPulse()
    try {
      const entryRepo = new EntryRepository()
      const answerRepo = new AnswerRepository()
      const linkRepo = new EntryLinkRepository()
      let savedRootId: string | undefined
      await entryRepo.runWriteTransaction(async () => {
        savedRootId = await saveTreeRecursive(
          rootDraft,
          parentEntryId,
          entryRepo,
          answerRepo,
          linkRepo,
          trinketsById
        )
      })
      if (savedRootId && activeAttachCtx) {
        const capRepo = new CaptureRepository()
        const usedQId = activeAttachCtx.usedMediaQubitId || activeAttachCtx.usedTextQubitId
        let usedAnswerId: string | undefined
        if (usedQId) {
          const ansList = await answerRepo.getAnswersForEntry(savedRootId)
          usedAnswerId = ansList.find((a) => a.qubitId === usedQId)?.id
        }
        await capRepo.attachToEntry({
          captureId: activeAttachCtx.captureId,
          entryId: savedRootId,
          usedAnswerId,
          range: activeAttachCtx.range,
          markFiled: activeAttachCtx.mode === 'file',
        })
        if (activeAttachCtx.mode === 'file' && activeAttachCtx.moveExistingChildren) {
          await capRepo.moveUnfiledCaptureEntriesUnderParent(
            activeAttachCtx.captureId,
            savedRootId
          )
        }
      }
      if (activeDraftId) {
        await new DraftRepository().deleteEntryDraft(activeDraftId)
      }
      setDiscardPromptOpen(false)
      onSaved?.('Entry saved')
      onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save entry')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteRootEntry = async () => {
    if (!rootDraft?.entryId || readOnly) return
    await new EntryRepository().softDeleteEntry(rootDraft.entryId)
    setConfirmDeleteOpen(false)
    onSaved?.('Entry moved to Trash')
    onClose()
  }

  const handleAddInsidePick = (targetPath: number[], childTrinket: Trinket) => {
    const freshChild: EntryDraftNode = {
      localId: generateUUIDv7(),
      trinketId: childTrinket.id,
      starred: false,
      gatedOn: childTrinket.gated ? undefined : true,
      labelText: '',
      labelItemId: '',
      answers: {},
      linksToAdd: [],
      linksToRemove: [],
      children: [],
    }
    patchNode(targetPath, (node) => ({
      ...node,
      children: [...node.children, freshChild],
    }))
    setAddInsidePath(null)
    window.requestAnimationFrame(() => {
      document
        .getElementById(`entry-node-${freshChild.localId}`)
        ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    })
  }

  const handleConfirmLink = (targetPath: number[]) => {
    if (!linkTargetId) return
    const trimmed = linkLabel.trim() || undefined
    patchNode(targetPath, (node) => ({
      ...node,
      linksToAdd: [...node.linksToAdd, { targetEntryId: linkTargetId, label: trimmed }],
    }))
    setLinkLabel('')
    setLinkPickerPath(null)
  }

  if (!isOpen || !rootDraft || !rootTrinket) return null

  const labelCfg = rootTrinket.label
  const labelItems =
    labelCfg.mode === 'library'
      ? Array.from(itemsById.values()).filter(
          (it) => it.libraryId === labelCfg.libraryId && !it.retired && !it.deletedAt
        )
      : []

  const visibleRootChildren = rootDraft.children
    .map((child, idx) => ({ child, idx }))
    .filter(({ child }) => !child.deleted)

  const persistedRelated = rootDraft.entryId
    ? (relatedByEntryId.get(rootDraft.entryId) ?? []).filter(
        ({ link }) => !(rootDraft.linksToRemove ?? []).includes(link.id)
      )
    : []

  const hasLabelInput = rootTrinket.label.mode !== 'none'
  const isRootGateOpen = !rootTrinket.gated || rootDraft.gatedOn === true
  const rootGateTargetKey = `${rootDraft.localId}:gate`
  const rootLabelTargetKey = `${rootDraft.localId}:label`
  const rootRatingTargetKey = `${rootDraft.localId}:rating`

  const renderInlinePickers = (path: number[], _depth: number) => {
    const showAdd = pathsEqual(addInsidePath, path)
    const showLink = pathsEqual(linkPickerPath, path)
    if (!showAdd && !showLink) return null
    const targetNode = getNodeAtPath(rootDraft, path)
    const targetTrinket = trinketsById.get(targetNode.trinketId)
    const candidates = showAdd ? getCandidatesForPath(path) : []
    const linkables = showLink ? getLinkableForPath(path) : []

    return (
      <div className="space-y-2">
        {showAdd && !readOnly && (
          <div className="rounded-2xl border-2 border-[var(--color-accent)]/40 bg-[var(--color-bg)] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[var(--color-ink)]">
                Add sub-entry inside {targetTrinket?.title ?? 'entry'}
              </p>
              <button
                type="button"
                onClick={() => setAddInsidePath(null)}
                className="text-[11px] font-semibold text-[var(--color-ink-soft)]"
              >
                Close
              </button>
            </div>
            {candidates.length === 0 ? (
              <p className="text-[11px] text-[var(--color-ink-soft)]">
                No eligible repeatable or unlogged trinkets available for today.
              </p>
            ) : (
              <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                {candidates.map((cand) => {
                  const CIcon = resolveStudioIconComponent(cand.icon)
                  return (
                    <button
                      key={cand.id}
                      type="button"
                      onClick={() => handleAddInsidePick(path, cand)}
                      className="flex items-center gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2 text-left text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
                    >
                      <CIcon size={14} className="text-[var(--color-accent)] shrink-0" />
                      <span className="break-words whitespace-normal">{cand.title}</span>
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        )}

        {showLink && !readOnly && (
          <div className="rounded-2xl border-2 border-[var(--color-accent)]/40 bg-[var(--color-bg)] p-3 space-y-2">
            <div className="flex items-center justify-between">
              <p className="text-xs font-bold text-[var(--color-ink)]">Link existing entry</p>
              <button
                type="button"
                onClick={() => setLinkPickerPath(null)}
                className="text-[11px] font-semibold text-[var(--color-ink-soft)]"
              >
                Close
              </button>
            </div>
            {linkables.length === 0 ? (
              <p className="text-[11px] text-[var(--color-ink-soft)]">
                No other entries found to link yet.
              </p>
            ) : (
              <>
                <select
                  value={linkTargetId}
                  onChange={(e) => setLinkTargetId(e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                >
                  {linkables.map((cand) => {
                    const tr = trinketsById.get(cand.trinketId)
                    return (
                      <option key={cand.id} value={cand.id}>
                        {formatDateForUser(cand.date, { preset: dateFormat })} ·{' '}
                        {getEntryDisplayLabel(cand, tr, itemsById)}
                      </option>
                    )
                  })}
                </select>
                <input
                  type="text"
                  value={linkLabel}
                  placeholder="Optional note (e.g. triggered by, followed)"
                  onChange={(e) => setLinkLabel(e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                />
                <div className="flex justify-end">
                  <button
                    type="button"
                    onClick={() => handleConfirmLink(path)}
                    className="px-3 py-1 rounded-lg bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
                  >
                    Add link
                  </button>
                </div>
              </>
            )}
          </div>
        )}
      </div>
    )
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-[var(--color-ink)]/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`${rootTrinket.title} entry modal`}
    >
      <div className="w-full max-w-md max-h-[92vh] bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] flex flex-col overflow-hidden shadow-2xl">
        {/* Fixed Header */}
        <header className="shrink-0 border-b-2 border-[var(--color-line)] bg-[var(--color-bg)] px-4 py-2.5 space-y-2">
          {externalParentLabel && (
            <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-[var(--color-accent)]">
              <span className="inline-flex items-center gap-1 break-words whitespace-normal">
                <GitBranch size={11} className="shrink-0" />
                <span className="break-words whitespace-normal">Inside: {externalParentLabel}</span>
              </span>
              <span className="shrink-0 text-[var(--color-ink-soft)]">
                Level {baseDepth}/{MAX_ENTRY_NESTING_DEPTH}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
              {hasLabelInput ? (
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] break-words whitespace-normal">
                  {rootTrinket.title}
                </span>
              ) : (
                <h2 className="text-base font-bold text-[var(--color-ink)] break-words whitespace-normal">
                  {rootTrinket.title}
                </h2>
              )}
              {isPracticeMode && (
                <span
                  title="No active chapter yet — saved as Practice until Phase 3"
                  className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-warn)]/15 border border-[var(--color-warn)]/50 text-[var(--color-warn)] shrink-0"
                >
                  Practice
                </span>
              )}
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-icon-id="entry_star"
                disabled={readOnly}
                aria-label={getIconAriaLabel('entry_star', { active: rootDraft.starred })}
                onClick={() => patchNode([], (n) => ({ ...n, starred: !n.starred }))}
                className={`p-1.5 rounded-full border transition-colors ${
                  rootDraft.starred
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 text-[var(--color-accent)]'
                    : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
                }`}
              >
                <Bookmark size={14} className={rootDraft.starred ? 'fill-[var(--color-accent)]' : ''} />
              </button>

              {!readOnly && rootDraft.entryId && (
                <button
                  type="button"
                  data-icon-id="entry_delete"
                  aria-label={getIconAriaLabel('entry_delete')}
                  onClick={() => setConfirmDeleteOpen((p) => !p)}
                  className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
                >
                  <Trash2 size={14} />
                </button>
              )}

              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close')}
                onClick={handleCloseAttempt}
                className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]"
              >
                <X size={15} />
              </button>
            </div>
          </div>

          {isRootGateOpen && rootTrinket.label.mode === 'text' && (
            <div id={`entry-field-${rootLabelTargetKey}`} className="pt-0.5 pb-1">
              <input
                type="text"
                disabled={readOnly}
                value={rootDraft.labelText}
                placeholder={`Untitled ${rootTrinket.title.toLowerCase()}...`}
                onChange={(e) => patchNode([], (n) => ({ ...n, labelText: e.target.value }))}
                className={`w-full border-0 border-b-2 focus:border-[var(--color-accent)] focus:outline-none bg-transparent px-0 py-1 text-lg font-bold text-[var(--color-ink)] placeholder:font-semibold placeholder:text-[var(--color-ink-soft)]/55 ${
                  pulsingKey === rootLabelTargetKey
                    ? 'border-[var(--color-danger)] core-label-nudge'
                    : 'border-[var(--color-line)]'
                }`}
              />
            </div>
          )}

          {isRootGateOpen && labelCfg.mode === 'library' && (
            <div id={`entry-field-${rootLabelTargetKey}`} className="pt-0.5 pb-1">
              <SearchableLibrarySelect
                libraryId={labelCfg.libraryId}
                items={labelItems}
                value={rootDraft.labelItemId}
                placeholder={`Choose ${rootTrinket.title.toLowerCase()}...`}
                ariaLabel={`${rootTrinket.title} label`}
                disabled={readOnly}
                pulsing={pulsingKey === rootLabelTargetKey}
                onChange={(itemId) => patchNode([], (n) => ({ ...n, labelItemId: itemId }))}
                onItemCreated={(created) =>
                  setItemsById((prev) => {
                    const next = new Map(prev)
                    next.set(created.id, created)
                    return next
                  })
                }
              />
            </div>
          )}

          {isRootGateOpen && rootTrinket.rating.mode === 'scale' && (
            <div id={`entry-field-${rootRatingTargetKey}`} className="pt-1 w-fit">
              <ScaleWidget
                label="Rating"
                compact
                isCore
                isPulsing={pulsingKey === rootRatingTargetKey}
                value={rootDraft.rating}
                config={{ display: rootTrinket.rating.display }}
                disabled={readOnly}
                onChange={(val) => patchNode([], (n) => ({ ...n, rating: val }))}
              />
            </div>
          )}

          {confirmDeleteOpen && (
            <div className="rounded-xl border border-[var(--color-danger)]/50 bg-[var(--color-danger)]/10 p-2.5 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--color-danger)]">
                Move this entry to Trash?
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(false)}
                  className="px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-semibold"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeleteRootEntry()}
                  className="px-2.5 py-1 rounded-lg bg-[var(--color-danger)] text-[var(--color-on-accent,var(--color-surface))] text-[11px] font-bold"
                >
                  Trash
                </button>
              </div>
            </div>
          )}
        </header>

        {/* Scrollable Middle Bento Fields & Inline Sub-Entries */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--color-danger)]/50 bg-[var(--color-danger)]/10 px-3 py-2 flex items-center justify-between gap-2 text-xs font-semibold text-[var(--color-danger)]"
            >
              <span className="min-w-0 flex-1">{errorMsg}</span>
              {!readOnly && (
                <button
                  type="button"
                  onClick={() => void handleSaveEntryDraft()}
                  className="shrink-0 underline font-bold text-[var(--color-accent)]"
                >
                  Save as draft
                </button>
              )}
            </div>
          )}

          {rootTrinket.gated && (
            <div
              id={`entry-field-${rootGateTargetKey}`}
              className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-ink)]"
            >
              <span
                className={`core-label-glow ${
                  pulsingKey === rootGateTargetKey ? 'core-label-nudge' : ''
                }`}
              >
                Occurred today?
              </span>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  disabled={readOnly}
                  aria-pressed={rootDraft.gatedOn === true}
                  onClick={() => patchNode([], (n) => ({ ...n, gatedOn: true }))}
                  className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                    rootDraft.gatedOn === true
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                      : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
                  }`}
                >
                  Yes
                </button>
                <button
                  type="button"
                  disabled={readOnly}
                  aria-pressed={rootDraft.gatedOn === false}
                  onClick={() => patchNode([], (n) => ({ ...n, gatedOn: false }))}
                  className={`px-3 py-1 rounded-full text-xs font-bold border transition-colors ${
                    rootDraft.gatedOn === false
                      ? 'border-[var(--color-ink)] bg-[var(--color-ink)] text-[var(--color-surface)]'
                      : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
                  }`}
                >
                  No
                </button>
              </div>
            </div>
          )}

          {rootTrinket.gated && rootDraft.gatedOn !== true ? (
            <div className="rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-bg)] p-4 text-center text-xs text-[var(--color-ink-soft)]">
              {rootDraft.gatedOn === false
                ? 'Marked as No — inner fields are skipped for this day.'
                : 'Select Yes or No above to continue.'}
            </div>
          ) : rootVisibleQubits.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-bg)] p-4 text-center text-xs text-[var(--color-ink-soft)]">
              No active qubits for this trinket.
            </div>
          ) : (
            <div className="grid grid-cols-6 gap-2 items-stretch">
              {rootVisibleQubits.map((q) => {
                const inh = rootInheritedMap.get(q.id)
                const ownVal = rootDraft.answers[q.id]
                const spanClass = getQubitBentoSpanClass(q.kind)
                const qTargetKey = `${rootDraft.localId}:qubit:${q.id}`
                return (
                  <div
                    key={q.id}
                    id={`entry-field-${qTargetKey}`}
                    className={`${spanClass} flex flex-col gap-1 min-w-0`}
                  >
                    <QubitField
                      qubit={q}
                      compact
                      isPulsing={pulsingKey === qTargetKey}
                      value={ownVal}
                      inheritedValue={ownVal === undefined ? inh?.value : undefined}
                      inheritedFromLabel={
                        ownVal === undefined ? inh?.inheritedFrom?.label : undefined
                      }
                      itemsById={itemsById}
                      date={date}
                      disabled={readOnly}
                      onChange={(val) =>
                        patchNode([], (n) => {
                          const nextAnswers = { ...n.answers }
                          if (val === undefined || val === null) delete nextAnswers[q.id]
                          else nextAnswers[q.id] = val
                          return { ...n, answers: nextAnswers }
                        })
                      }
                    />
                  </div>
                )
              })}
            </div>
          )}

          {/* Root Linked Entries */}
          {(persistedRelated.length > 0 || rootDraft.linksToAdd.length > 0) && (
            <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)]">
                Linked entries
              </p>
              <div className="flex flex-wrap gap-1.5">
                {persistedRelated.map(({ link, entry: other }) => {
                  const otherTr = trinketsById.get(other.trinketId)
                  return (
                    <div
                      key={link.id}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          onOpenLinkedEntry?.({
                            date: other.date,
                            trinketId: other.trinketId,
                            entryId: other.id,
                          })
                        }
                        className="font-semibold text-[var(--color-ink)] hover:text-[var(--color-accent)]"
                      >
                        {getEntryDisplayLabel(other, otherTr, itemsById)}
                        {link.label ? ` · ${link.label}` : ''}
                      </button>
                      {!readOnly && rootDraft.entryId && (
                        <button
                          type="button"
                          data-icon-id="entry_unlink"
                          aria-label={getIconAriaLabel('entry_unlink')}
                          onClick={() =>
                            patchNode([], (n) => ({
                              ...n,
                              linksToRemove: n.linksToRemove?.includes(link.id)
                                ? n.linksToRemove
                                : [...(n.linksToRemove ?? []), link.id],
                            }))
                          }
                          className="text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
                        >
                          <X size={11} />
                        </button>
                      )}
                    </div>
                  )
                })}

                {rootDraft.linksToAdd.map((staged, idx) => {
                  const target = entriesById.get(staged.targetEntryId)
                  const targetTr = target ? trinketsById.get(target.trinketId) : undefined
                  return (
                    <div
                      key={`${staged.targetEntryId}_${idx}`}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--color-accent)]/50 bg-[var(--color-accent)]/10 px-2.5 py-1 text-[11px]"
                    >
                      <span className="font-semibold text-[var(--color-ink)]">
                        {target ? getEntryDisplayLabel(target, targetTr, itemsById) : 'Linked'}
                        {staged.label ? ` · ${staged.label}` : ''}
                      </span>
                      {!readOnly && (
                        <button
                          type="button"
                          data-icon-id="entry_unlink"
                          aria-label={getIconAriaLabel('entry_unlink')}
                          onClick={() =>
                            patchNode([], (n) => ({
                              ...n,
                              linksToAdd: n.linksToAdd.filter((_, i) => i !== idx),
                            }))
                          }
                          className="text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
                        >
                          <X size={11} />
                        </button>
                      )}
                    </div>
                  )
                })}
              </div>
            </div>
          )}

          {/* Attached Captures */}
          {(captureAttachments.length > 0 || pendingCaptureMeta) && (
            <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 space-y-1.5">
              <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)]">
                Attached captures
              </p>
              <div className="flex flex-wrap gap-1.5">
                {captureAttachments.map(({ link, capture: cap }) => {
                  const sourceText = cap.type === 'text' ? cap.text ?? '' : cap.transcript ?? ''
                  const excerpt = link.range ? sourceText.slice(link.range.start, link.range.end) : ''
                  return (
                    <div
                      key={link.id}
                      className="inline-flex items-center gap-1 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1 text-[11px]"
                    >
                      <button
                        type="button"
                        onClick={() => onOpenCapture?.(cap.id)}
                        className="font-semibold text-[var(--color-ink)] hover:text-[var(--color-accent)] text-left break-words whitespace-normal"
                      >
                        {cap.label}
                        {excerpt ? ` · "${excerpt}"` : ''}
                      </button>
                      {!readOnly && (
                        <button
                          type="button"
                          data-icon-id="entry_unlink"
                          aria-label="Detach capture"
                          onClick={async () => {
                            await new CaptureRepository().detachLink(link.id)
                            setCaptureAttachments((prev) =>
                              prev.filter((item) => item.link.id !== link.id)
                            )
                          }}
                          className="text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
                        >
                          <X size={11} />
                        </button>
                      )}
                    </div>
                  )
                })}

                {pendingCaptureMeta && !captureAttachments.some((a) => a.capture.id === pendingCaptureMeta.id) && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[var(--color-accent)]/50 bg-[var(--color-accent)]/10 px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)]">
                    Attaching: {pendingCaptureMeta.label}
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Root Inline Add-Inside & Link Pickers */}
          {renderInlinePickers([], baseDepth)}

          {/* Inline Nested Sub-Entries Section (V2 style nested inside parent container) */}
          {isRootGateOpen && visibleRootChildren.length > 0 && (
            <div className="space-y-2.5 pt-1">
              <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)]">
                <GitBranch size={11} className="text-[var(--color-accent)]" />
                <span>Sub-entries ({visibleRootChildren.length})</span>
              </div>
              {visibleRootChildren.map(({ child, idx }) => (
                <InlineSubEntryCard
                  key={child.localId}
                  node={child}
                  path={[idx]}
                  depth={baseDepth + 1}
                  nodeChain={[rootDraft, child]}
                  parentEntryId={parentEntryId}
                  date={date}
                  readOnly={readOnly}
                  showWhenCtx={showWhenCtx}
                  pulsingKey={pulsingKey}
                  trinketsById={trinketsById}
                  qubitsById={qubitsById}
                  qubitsByTrinket={qubitsByTrinket}
                  itemsById={itemsById}
                  entriesById={entriesById}
                  answersByEntryId={answersByEntryId}
                  relatedByEntryId={relatedByEntryId}
                  onPatchNode={patchNode}
                  onRemoveNode={handleRemoveSubEntry}
                  onOpenAddInside={(p) => {
                    setLinkPickerPath(null)
                    setAddInsidePath((cur) => (pathsEqual(cur, p) ? null : p))
                  }}
                  onOpenLinkPicker={(p) => {
                    setAddInsidePath(null)
                    const linkables = getLinkableForPath(p)
                    if (!linkTargetId && linkables[0]) setLinkTargetId(linkables[0].id)
                    setLinkPickerPath((cur) => (pathsEqual(cur, p) ? null : p))
                  }}
                  onOpenLinkedEntry={onOpenLinkedEntry}
                  onLibraryItemCreated={(created) =>
                    setItemsById((prev) => {
                      const next = new Map(prev)
                      next.set(created.id, created)
                      return next
                    })
                  }
                  renderPickerSlot={renderInlinePickers}
                />
              ))}
            </div>
          )}
        </div>

        {/* Fixed Footer */}
        <footer className="shrink-0 border-t-2 border-[var(--color-line)] bg-[var(--color-bg)] px-4 py-2.5 space-y-2">
          {visibleRootChildren.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {visibleRootChildren.map(({ child }) => {
                const cTrinket = trinketsById.get(child.trinketId)
                const CIcon = resolveStudioIconComponent(cTrinket?.icon)
                const childTitle = child.labelText.trim()
                  ? `${cTrinket?.title ?? 'Sub-entry'}: ${child.labelText.trim()}`
                  : child.labelItemId
                    ? `${cTrinket?.title ?? 'Sub-entry'}: ${itemsById.get(child.labelItemId)?.name ?? ''}`
                    : cTrinket?.title ?? 'Sub-entry'
                return (
                  <button
                    key={child.localId}
                    type="button"
                    onClick={() =>
                      document
                        .getElementById(`entry-node-${child.localId}`)
                        ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
                    }
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
                  >
                    <CIcon size={12} className="text-[var(--color-accent)]" />
                    <span className="max-w-[140px] break-words whitespace-normal">{childTitle}</span>
                    <ChevronRight size={11} className="text-[var(--color-ink-soft)]" />
                  </button>
                )
              })}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              {!readOnly && (
                <>
                  <button
                    type="button"
                    data-icon-id="entry_nest"
                    disabled={!canNestOnRoot || !isRootGateOpen}
                    title={
                      canNestOnRoot
                        ? 'Add nested sub-entry inside'
                        : `Max ${MAX_ENTRY_NESTING_DEPTH} nesting levels`
                    }
                    onClick={() => {
                      setLinkPickerPath(null)
                      setAddInsidePath((p) => (pathsEqual(p, []) ? null : []))
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold ${
                      pathsEqual(addInsidePath, [])
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-accent)]'
                        : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                    } disabled:opacity-40`}
                  >
                    <GitBranch size={13} />
                    <span>Add inside</span>
                  </button>

                  <button
                    type="button"
                    data-icon-id="entry_link"
                    onClick={() => {
                      setAddInsidePath(null)
                      const linkables = getLinkableForPath([])
                      if (!linkTargetId && linkables[0]) {
                        setLinkTargetId(linkables[0].id)
                      }
                      setLinkPickerPath((p) => (pathsEqual(p, []) ? null : []))
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold ${
                      pathsEqual(linkPickerPath, [])
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-accent)]'
                        : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                    }`}
                  >
                    <Link2 size={13} />
                    <span>Link</span>
                  </button>
                </>
              )}
            </div>

            {!readOnly && (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveEntryDraft()}
                  className="px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] disabled:opacity-45"
                >
                  Save draft
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveRoot()}
                  className="px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold shadow-xs disabled:opacity-45 active:scale-95"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            )}
          </div>
        </footer>
      </div>

      {/* Discard or Save Changes Prompt on Root Close */}
      {discardPromptOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-[var(--color-ink)]/45"
          role="dialog"
          aria-modal="true"
          aria-label="Unsaved entry changes"
        >
          <div className="w-full max-w-xs rounded-3xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Save changes?</h3>
            <p className="text-xs text-[var(--color-ink-soft)]">
              You have unsaved edits in {rootTrinket.title}
              {visibleRootChildren.length > 0 ? ' (including nested sub-entries)' : ''}.
            </p>
            <div className="flex flex-col gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => void handleSaveRoot()}
                className="w-full py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
              >
                Save changes
              </button>
              <button
                type="button"
                onClick={() => void handleSaveEntryDraft()}
                className="w-full py-2 rounded-xl border border-[var(--color-accent)]/50 bg-[var(--color-bg)] text-[var(--color-accent)] text-xs font-bold"
              >
                Save as draft
              </button>
              <button
                type="button"
                onClick={() => {
                  setDiscardPromptOpen(false)
                  onClose()
                }}
                className="w-full py-2 rounded-xl border border-[var(--color-danger)]/50 text-[var(--color-danger)] text-xs font-bold"
              >
                Discard changes
              </button>
              <button
                type="button"
                onClick={() => setDiscardPromptOpen(false)}
                className="w-full py-1.5 rounded-xl border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
              >
                Keep editing
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
