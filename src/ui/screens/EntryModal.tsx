import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  Bookmark,
  ChevronRight,
  GitBranch,
  Link2,
  Trash2,
  X,
} from 'lucide-react'
import {
  AnswerRepository,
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
  type Entry,
  type EntryLabelValue,
  type Item,
  type Qubit,
  type Trinket,
} from '../../data/types'
import { generateUUIDv7 } from '../../core/ids'
import { getEntryDisplayLabel, resolveEffectiveAnswersForEntry } from '../../core/inheritance'
import { isQubitVisible, type ShowWhenContext } from '../../core/showWhen'
import { formatDateForUser } from '../../core/settings'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { resolveStudioIconComponent } from '../../core/questionIcons'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import { getQubitBentoSpanClass } from '../../core/bentoSpans'
import { QubitField } from '../widgets/QubitField'
import { ScaleWidget } from '../widgets/ScaleWidget'

export interface OpenEntryRequest {
  date: string
  trinketId: string
  entryId?: string
  parentEntryId?: string
}

interface EntryDraftNode {
  localId: string
  entryId?: string
  trinketId: string
  starred: boolean
  gatedOn: boolean
  labelText: string
  labelItemId: string
  rating?: number
  answers: Record<string, AnswerValue>
  linksToAdd: Array<{ targetEntryId: string; label?: string }>
  deleted?: boolean
  children: EntryDraftNode[]
}

interface EntryModalProps {
  isOpen: boolean
  date: string
  trinketId: string
  entryId?: string
  parentEntryId?: string
  readOnly?: boolean
  showWhenCtx: ShowWhenContext
  onClose: () => void
  onSaved?: (msg: string) => void
  onOpenLinkedEntry?: (req: OpenEntryRequest) => void
}

function getNodeAtPath(root: EntryDraftNode, path: number[]): EntryDraftNode {
  let cur = root
  for (const idx of path) {
    if (cur.children[idx]) cur = cur.children[idx]
  }
  return cur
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
  readOnly = false,
  showWhenCtx,
  onClose,
  onSaved,
  onOpenLinkedEntry,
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
  const [baseDepth, setBaseDepth] = useState<number>(1)
  const [externalParentLabel, setExternalParentLabel] = useState<string>('')

  const [rootDraft, setRootDraft] = useState<EntryDraftNode | null>(null)
  const [initialSnapshot, setInitialSnapshot] = useState<string>('')
  const [stackIndices, setStackIndices] = useState<number[]>([])

  const [addInsideOpen, setAddInsideOpen] = useState(false)
  const [linkPickerOpen, setLinkPickerOpen] = useState(false)
  const [linkTargetId, setLinkTargetId] = useState('')
  const [linkLabel, setLinkLabel] = useState('')
  const [discardPromptOpen, setDiscardPromptOpen] = useState(false)
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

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

    const [everyTrinket, everyQubit, dayEntries, recent, dayAnswers, allItems, loadedEntry] =
      await Promise.all([
        studioRepo.getTrinkets(undefined, { includeRetired: true }),
        studioRepo.getQubits(undefined, { includeRetired: true }),
        entryRepo.getEntriesForDate(date),
        entryRepo.getRecentEntries(60),
        answerRepo.getAnswersForDate(date),
        libRepo.getAllItems(),
        entryId ? entryRepo.getEntryById(entryId) : Promise.resolve(undefined),
      ])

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

    // Build parent chain if opened cleanly inside a parent or editing a persisted child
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
      const tr = trMap.get(ent.trinketId)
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
        gatedOn: !tr?.gated || ownAnswers.length > 0 || ent.rating !== undefined,
        labelText: ent.label && 'text' in ent.label ? ent.label.text : '',
        labelItemId: ent.label && 'itemId' in ent.label ? ent.label.itemId : '',
        rating: ent.rating,
        answers: valMap,
        linksToAdd: [],
        children: childNodes,
      }
    }

    let nextRoot: EntryDraftNode
    if (loadedEntry) {
      nextRoot = await buildNodeFromPersisted(loadedEntry)
    } else {
      const targetTr = trMap.get(trinketId)
      nextRoot = {
        localId: generateUUIDv7(),
        trinketId,
        starred: false,
        gatedOn: !targetTr?.gated,
        labelText: '',
        labelItemId: '',
        answers: {},
        linksToAdd: [],
        children: [],
      }
    }

    setEntriesById(eMap)
    setAnswersByEntryId(aMap)
    setRelatedByEntryId(relMap)
    setRootDraft(nextRoot)
    setInitialSnapshot(JSON.stringify(nextRoot))
    setStackIndices([])
    setAddInsideOpen(false)
    setLinkPickerOpen(false)
    setDiscardPromptOpen(false)
    setConfirmDeleteOpen(false)
    setErrorMsg(null)
  }, [isOpen, date, trinketId, entryId, parentEntryId])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const currentNode = useMemo(
    () => (rootDraft ? getNodeAtPath(rootDraft, stackIndices) : null),
    [rootDraft, stackIndices]
  )
  const parentNode = useMemo(
    () =>
      rootDraft && stackIndices.length > 0
        ? getNodeAtPath(rootDraft, stackIndices.slice(0, -1))
        : null,
    [rootDraft, stackIndices]
  )
  const currentTrinket = currentNode ? trinketsById.get(currentNode.trinketId) ?? null : null
  const parentTrinket = parentNode ? trinketsById.get(parentNode.trinketId) ?? null : null
  const currentQubits = useMemo(
    () =>
      (currentNode ? qubitsByTrinket.get(currentNode.trinketId) ?? [] : []).filter(
        (q) => !q.validTo && !q.deletedAt
      ),
    [currentNode, qubitsByTrinket]
  )

  const currentDepth = baseDepth + stackIndices.length
  const canNestMore = currentDepth < MAX_ENTRY_NESTING_DEPTH
  const isChildView = stackIndices.length > 0
  const isDirty = useMemo(
    () => Boolean(rootDraft && JSON.stringify(rootDraft) !== initialSnapshot),
    [rootDraft, initialSnapshot]
  )

  const patchCurrentNode = useCallback(
    (updater: (node: EntryDraftNode) => EntryDraftNode) => {
      setRootDraft((prev) => (prev ? updateNodeAtPath(prev, stackIndices, updater) : prev))
    },
    [stackIndices]
  )

  const handleCloseAttempt = useCallback(() => {
    if (addInsideOpen) {
      setAddInsideOpen(false)
      return
    }
    if (linkPickerOpen) {
      setLinkPickerOpen(false)
      return
    }
    if (isChildView) {
      setStackIndices((prev) => prev.slice(0, -1))
      return
    }
    if (!readOnly && isDirty) {
      setDiscardPromptOpen(true)
      return
    }
    onClose()
  }, [addInsideOpen, linkPickerOpen, isChildView, readOnly, isDirty, onClose])

  useBackLayer(isOpen, handleCloseAttempt, { scrollLock: true })
  useBackLayer(discardPromptOpen, () => setDiscardPromptOpen(false), { scrollLock: true })

  // Compute read-time parent inheritance across virtual parent chain + persisted entries
  const inheritedMap = useMemo(() => {
    if (!rootDraft || !currentNode) return new Map()
    const mergedEntries = new Map(entriesById)
    const mergedAnswers = new Map(answersByEntryId)

    let walked: EntryDraftNode = rootDraft
    let prevEntryId: string | undefined = parentEntryId

    for (let i = 0; i <= stackIndices.length; i++) {
      const nodeId = walked.entryId ?? `__draft_${walked.localId}`
      mergedEntries.set(nodeId, {
        id: nodeId,
        date,
        trinketId: walked.trinketId,
        instance: 1,
        parentEntryId: prevEntryId,
        rating: walked.rating,
        starred: walked.starred,
        createdAt: 0,
        updatedAt: 0,
      })
      const nodeAnswers: Answer[] = Object.entries(walked.answers).map(([qId, val]) => ({
        id: `${nodeId}_${qId}`,
        entryId: nodeId,
        trinketId: walked.trinketId,
        qubitId: qId,
        date,
        value: val,
        createdAt: 0,
        updatedAt: 0,
      }))
      mergedAnswers.set(nodeId, nodeAnswers)

      prevEntryId = nodeId
      if (i < stackIndices.length) {
        walked = walked.children[stackIndices[i]]
      }
    }

    const activeVirtualId = currentNode.entryId ?? `__draft_${currentNode.localId}`
    const activeVirtualEntry = mergedEntries.get(activeVirtualId)!
    return resolveEffectiveAnswersForEntry({
      entry: activeVirtualEntry,
      qubits: currentQubits,
      entriesById: mergedEntries,
      answersByEntryId: mergedAnswers,
      qubitsById,
      trinketsById,
      itemsById,
    })
  }, [
    rootDraft,
    currentNode,
    stackIndices,
    parentEntryId,
    date,
    entriesById,
    answersByEntryId,
    currentQubits,
    qubitsById,
    trinketsById,
    itemsById,
  ])

  const visibleQubits = useMemo(() => {
    if (!currentNode) return []
    const virtualAnswers: Answer[] = currentQubits
      .map((q) => {
        const val = currentNode.answers[q.id] ?? inheritedMap.get(q.id)?.value
        if (val === undefined) return null
        return {
          id: q.id,
          entryId: currentNode.entryId ?? currentNode.localId,
          trinketId: currentNode.trinketId,
          qubitId: q.id,
          date,
          value: val,
          createdAt: 0,
          updatedAt: 0,
        }
      })
      .filter((a): a is Answer => a !== null)

    return currentQubits.filter((q) =>
      isQubitVisible(q, {
        ...showWhenCtx,
        answers: virtualAnswers,
      })
    )
  }, [currentNode, currentQubits, inheritedMap, showWhenCtx, date])

  // Sub-entry candidates: repeatable trinkets OR non-repeatable trinkets with NO entry today
  const nestedTrinketCandidates = useMemo(() => {
    if (!currentTrinket || !rootDraft) return []
    const usedToday = new Set(entriesOnDate.filter((e) => !e.deletedAt).map((e) => e.trinketId))
    collectDraftTrinketIds(rootDraft, usedToday)

    const allowedIds =
      currentTrinket.children.length > 0 ? new Set(currentTrinket.children) : null

    return allTrinkets.filter((cand) => {
      if (cand.validTo || cand.deletedAt) return false
      if (allowedIds && !allowedIds.has(cand.id)) return false
      if (!cand.repeats && usedToday.has(cand.id)) return false
      return true
    })
  }, [currentTrinket, rootDraft, allTrinkets, entriesOnDate])

  // Existing past/today entries available to link cleanly
  const linkableEntries = useMemo(() => {
    if (!currentNode) return []
    const persistedRelatedIds = new Set(
      (currentNode.entryId ? relatedByEntryId.get(currentNode.entryId) ?? [] : []).map(
        (r) => r.entry.id
      )
    )
    const stagedLinkIds = new Set(currentNode.linksToAdd.map((l) => l.targetEntryId))
    const seen = new Set<string>()
    const merged: Entry[] = []
    for (const e of [...entriesOnDate, ...recentEntries]) {
      if (e.deletedAt || seen.has(e.id)) continue
      if (e.id === currentNode.entryId) continue
      if (persistedRelatedIds.has(e.id) || stagedLinkIds.has(e.id)) continue
      seen.add(e.id)
      merged.push(e)
    }
    return merged
  }, [currentNode, entriesOnDate, recentEntries, relatedByEntryId])

  const saveTreeRecursive = async (
    node: EntryDraftNode,
    nodeParentId: string | undefined,
    entryRepo: EntryRepository,
    answerRepo: AnswerRepository,
    linkRepo: EntryLinkRepository,
    trMap: Map<string, Trinket>
  ): Promise<void> => {
    if (node.deleted) {
      if (node.entryId) {
        await entryRepo.softDeleteEntry(node.entryId)
      }
      return
    }

    const tr = trMap.get(node.trinketId)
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

    const shouldPersistAnswers = !tr?.gated || node.gatedOn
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

    for (const l of node.linksToAdd) {
      await linkRepo.linkEntries({
        fromEntryId: saved.id,
        toEntryId: l.targetEntryId,
        label: l.label,
      })
    }

    for (const child of node.children) {
      await saveTreeRecursive(child, saved.id, entryRepo, answerRepo, linkRepo, trMap)
    }
  }

  const handleSaveRoot = async () => {
    if (!rootDraft || readOnly || saving) return
    setSaving(true)
    setErrorMsg(null)
    try {
      const entryRepo = new EntryRepository()
      const answerRepo = new AnswerRepository()
      const linkRepo = new EntryLinkRepository()
      await saveTreeRecursive(
        rootDraft,
        parentEntryId,
        entryRepo,
        answerRepo,
        linkRepo,
        trinketsById
      )
      setDiscardPromptOpen(false)
      onSaved?.('Entry saved')
      onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save entry')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteCurrentNode = async () => {
    if (!currentNode || readOnly) return
    if (isChildView) {
      const removedIndex = stackIndices[stackIndices.length - 1]
      setRootDraft((prev) => {
        if (!prev) return prev
        return updateNodeAtPath(prev, stackIndices.slice(0, -1), (parent) => {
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
      setStackIndices((prev) => prev.slice(0, -1))
      setConfirmDeleteOpen(false)
      return
    }

    if (currentNode.entryId) {
      await new EntryRepository().softDeleteEntry(currentNode.entryId)
      setConfirmDeleteOpen(false)
      onSaved?.('Entry moved to Trash')
      onClose()
    }
  }

  const handleAddInsidePick = (childTrinket: Trinket) => {
    if (!currentNode || !canNestMore) return
    const nextIdx = currentNode.children.length
    const freshChild: EntryDraftNode = {
      localId: generateUUIDv7(),
      trinketId: childTrinket.id,
      starred: false,
      gatedOn: !childTrinket.gated,
      labelText: '',
      labelItemId: '',
      answers: {},
      linksToAdd: [],
      children: [],
    }
    patchCurrentNode((node) => ({
      ...node,
      children: [...node.children, freshChild],
    }))
    setAddInsideOpen(false)
    setStackIndices((prev) => [...prev, nextIdx])
  }

  const handleConfirmLink = () => {
    if (!linkTargetId) return
    const trimmed = linkLabel.trim() || undefined
    patchCurrentNode((node) => ({
      ...node,
      linksToAdd: [...node.linksToAdd, { targetEntryId: linkTargetId, label: trimmed }],
    }))
    setLinkLabel('')
    setLinkPickerOpen(false)
  }

  if (!isOpen || !currentNode || !currentTrinket) return null

  const labelCfg = currentTrinket.label
  const labelItems =
    labelCfg.mode === 'library'
      ? Array.from(itemsById.values()).filter(
          (it) => it.libraryId === labelCfg.libraryId && !it.retired && !it.deletedAt
        )
      : []

  const visibleChildren = currentNode.children
    .map((child, idx) => ({ child, idx }))
    .filter(({ child }) => !child.deleted)

  const persistedRelated = currentNode.entryId
    ? relatedByEntryId.get(currentNode.entryId) ?? []
    : []

  const parentBannerLabel = isChildView && parentNode && parentTrinket
    ? parentNode.labelText.trim()
      ? `${parentTrinket.title} · ${parentNode.labelText.trim()}`
      : parentNode.labelItemId
        ? `${parentTrinket.title} · ${itemsById.get(parentNode.labelItemId)?.name ?? ''}`
        : parentTrinket.title
    : externalParentLabel

  const hasLabelInput = currentTrinket.label.mode !== 'none'

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-[var(--color-ink)]/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={`${currentTrinket.title} entry modal`}
    >
      <div
        className={`w-full ${
          isChildView ? 'max-w-[416px] max-h-[86vh] ring-2 ring-[var(--color-accent)]/35' : 'max-w-md max-h-[92vh]'
        } bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] flex flex-col overflow-hidden shadow-2xl transition-all`}
      >
        {/* Fixed Header */}
        <header className="shrink-0 border-b-2 border-[var(--color-line)] bg-[var(--color-bg)] px-4 py-2.5 space-y-2">
          {parentBannerLabel && (
            <div className="flex items-center justify-between gap-2 text-[10px] font-bold text-[var(--color-accent)]">
              <span className="inline-flex items-center gap-1 truncate">
                <GitBranch size={11} className="shrink-0" />
                <span className="truncate">Inside: {parentBannerLabel}</span>
              </span>
              <span className="shrink-0 text-[var(--color-ink-soft)]">
                Level {currentDepth}/{MAX_ENTRY_NESTING_DEPTH}
              </span>
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            {hasLabelInput ? (
              <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] truncate">
                {currentTrinket.title}
              </span>
            ) : (
              <h2 className="text-base font-bold text-[var(--color-ink)] truncate">
                {currentTrinket.title}
              </h2>
            )}

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                data-icon-id="entry_star"
                disabled={readOnly}
                aria-label={getIconAriaLabel('entry_star', { active: currentNode.starred })}
                onClick={() => patchCurrentNode((n) => ({ ...n, starred: !n.starred }))}
                className={`p-1.5 rounded-full border transition-colors ${
                  currentNode.starred
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 text-[var(--color-accent)]'
                    : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
                }`}
              >
                <Bookmark size={14} className={currentNode.starred ? 'fill-[var(--color-accent)]' : ''} />
              </button>

              {!readOnly && (currentNode.entryId || isChildView) && (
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

          {currentTrinket.label.mode === 'text' && (
            <div className="pt-0.5 pb-1">
              <input
                type="text"
                disabled={readOnly}
                value={currentNode.labelText}
                placeholder={`Untitled ${currentTrinket.title.toLowerCase()}...`}
                onChange={(e) =>
                  patchCurrentNode((n) => ({ ...n, labelText: e.target.value }))
                }
                className="w-full border-0 border-b-2 border-[var(--color-line)] focus:border-[var(--color-accent)] focus:outline-none bg-transparent px-0 py-1 text-lg font-bold text-[var(--color-ink)] placeholder:font-semibold placeholder:text-[var(--color-ink-soft)]/55"
              />
            </div>
          )}

          {currentTrinket.label.mode === 'library' && (
            <div className="pt-0.5 pb-1">
              <select
                disabled={readOnly}
                value={currentNode.labelItemId}
                aria-label={`${currentTrinket.title} label`}
                onChange={(e) =>
                  patchCurrentNode((n) => ({ ...n, labelItemId: e.target.value }))
                }
                className="w-full border-0 border-b-2 border-[var(--color-line)] focus:border-[var(--color-accent)] focus:outline-none bg-transparent px-0 py-1 text-lg font-bold text-[var(--color-ink)]"
              >
                <option value="">Choose {currentTrinket.title.toLowerCase()}...</option>
                {labelItems.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {currentTrinket.rating.mode === 'scale' && (
            <div className="pt-1 w-fit">
              <ScaleWidget
                label="Rating"
                compact
                value={currentNode.rating}
                config={{ display: currentTrinket.rating.display }}
                disabled={readOnly}
                onChange={(val) => patchCurrentNode((n) => ({ ...n, rating: val }))}
              />
            </div>
          )}

          {confirmDeleteOpen && (
            <div className="rounded-xl border border-[var(--color-danger)]/50 bg-[var(--color-danger)]/10 p-2.5 flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--color-danger)]">
                {isChildView ? 'Remove this sub-entry?' : 'Move this entry to Trash?'}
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
                  onClick={() => void handleDeleteCurrentNode()}
                  className="px-2.5 py-1 rounded-lg bg-[var(--color-danger)] text-[var(--color-on-accent,var(--color-surface))] text-[11px] font-bold"
                >
                  {isChildView ? 'Remove' : 'Trash'}
                </button>
              </div>
            </div>
          )}
        </header>

        {/* Scrollable Middle Bento Fields */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
          {errorMsg && (
            <div className="rounded-xl border border-[var(--color-danger)]/50 bg-[var(--color-danger)]/10 px-3 py-2 text-xs text-[var(--color-danger)]">
              {errorMsg}
            </div>
          )}

          {currentTrinket.gated && (
            <label className="flex items-center justify-between rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-ink)]">
              <span>Occurred today?</span>
              <input
                type="checkbox"
                disabled={readOnly}
                checked={currentNode.gatedOn}
                onChange={(e) =>
                  patchCurrentNode((n) => ({ ...n, gatedOn: e.target.checked }))
                }
              />
            </label>
          )}

          {currentTrinket.gated && !currentNode.gatedOn ? (
            <div className="rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-bg)] p-4 text-center text-xs text-[var(--color-ink-soft)]">
              Gated off — toggle &quot;Occurred today?&quot; above to reveal qubits.
            </div>
          ) : visibleQubits.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-bg)] p-4 text-center text-xs text-[var(--color-ink-soft)]">
              No active qubits for this trinket.
            </div>
          ) : (
            <div className="grid grid-cols-6 gap-2 items-stretch">
              {visibleQubits.map((q) => {
                const inh = inheritedMap.get(q.id)
                const ownVal = currentNode.answers[q.id]
                const spanClass = getQubitBentoSpanClass(q.kind)
                return (
                  <div key={q.id} className={`${spanClass} flex flex-col gap-1 min-w-0`}>
                    <QubitField
                      qubit={q}
                      compact
                      value={ownVal}
                      inheritedValue={ownVal === undefined ? inh?.value : undefined}
                      inheritedFromLabel={
                        ownVal === undefined ? inh?.inheritedFrom?.label : undefined
                      }
                      itemsById={itemsById}
                      date={date}
                      disabled={readOnly}
                      onChange={(val) =>
                        patchCurrentNode((n) => {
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

          {/* Linked entries list */}
          {(persistedRelated.length > 0 || currentNode.linksToAdd.length > 0) && (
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
                      {!readOnly && (
                        <button
                          type="button"
                          data-icon-id="entry_unlink"
                          aria-label={getIconAriaLabel('entry_unlink')}
                          onClick={async () => {
                            await new EntryLinkRepository().unlinkEntries(link.id)
                            setRelatedByEntryId((prev) => {
                              const next = new Map(prev)
                              const existing = next.get(currentNode.entryId!) ?? []
                              next.set(
                                currentNode.entryId!,
                                existing.filter((x) => x.link.id !== link.id)
                              )
                              return next
                            })
                          }}
                          className="text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
                        >
                          <X size={11} />
                        </button>
                      )}
                    </div>
                  )
                })}

                {currentNode.linksToAdd.map((staged, idx) => {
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
                            patchCurrentNode((n) => ({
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

          {/* Inline Add-Inside Sub-Entry Trinket Picker */}
          {addInsideOpen && !readOnly && (
            <div className="rounded-2xl border-2 border-[var(--color-accent)]/40 bg-[var(--color-bg)] p-3 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-[var(--color-ink)]">
                  Add sub-entry inside {currentTrinket.title}
                </p>
                <button
                  type="button"
                  onClick={() => setAddInsideOpen(false)}
                  className="text-[11px] font-semibold text-[var(--color-ink-soft)]"
                >
                  Close
                </button>
              </div>
              {nestedTrinketCandidates.length === 0 ? (
                <p className="text-[11px] text-[var(--color-ink-soft)]">
                  No eligible repeatable or unlogged trinkets available for today.
                </p>
              ) : (
                <div className="grid grid-cols-2 gap-1.5 max-h-40 overflow-y-auto">
                  {nestedTrinketCandidates.map((cand) => {
                    const CIcon = resolveStudioIconComponent(cand.icon)
                    return (
                      <button
                        key={cand.id}
                        type="button"
                        onClick={() => handleAddInsidePick(cand)}
                        className="flex items-center gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2 text-left text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
                      >
                        <CIcon size={14} className="text-[var(--color-accent)] shrink-0" />
                        <span className="truncate">{cand.title}</span>
                      </button>
                    )
                  })}
                </div>
              )}
            </div>
          )}

          {/* Inline Link Existing Entry Picker */}
          {linkPickerOpen && !readOnly && (
            <div className="rounded-2xl border-2 border-[var(--color-accent)]/40 bg-[var(--color-bg)] p-3 space-y-2">
              <div className="flex items-center justify-between">
                <p className="text-xs font-bold text-[var(--color-ink)]">
                  Link existing entry
                </p>
                <button
                  type="button"
                  onClick={() => setLinkPickerOpen(false)}
                  className="text-[11px] font-semibold text-[var(--color-ink-soft)]"
                >
                  Close
                </button>
              </div>
              {linkableEntries.length === 0 ? (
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
                    {linkableEntries.map((cand) => {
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
                      onClick={handleConfirmLink}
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

        {/* Fixed Footer */}
        <footer className="shrink-0 border-t-2 border-[var(--color-line)] bg-[var(--color-bg)] px-4 py-2.5 space-y-2">
          {visibleChildren.length > 0 && (
            <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
              {visibleChildren.map(({ child, idx }) => {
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
                    onClick={() => {
                      setAddInsideOpen(false)
                      setLinkPickerOpen(false)
                      setStackIndices((prev) => [...prev, idx])
                    }}
                    className="shrink-0 inline-flex items-center gap-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
                  >
                    <CIcon size={12} className="text-[var(--color-accent)]" />
                    <span className="max-w-[140px] truncate">{childTitle}</span>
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
                    disabled={!canNestMore}
                    title={
                      canNestMore
                        ? 'Add nested sub-entry inside'
                        : `Max ${MAX_ENTRY_NESTING_DEPTH} nesting levels`
                    }
                    onClick={() => {
                      setLinkPickerOpen(false)
                      setAddInsideOpen((p) => !p)
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold ${
                      addInsideOpen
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
                      setAddInsideOpen(false)
                      if (!linkTargetId && linkableEntries[0]) {
                        setLinkTargetId(linkableEntries[0].id)
                      }
                      setLinkPickerOpen((p) => !p)
                    }}
                    className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border text-[11px] font-semibold ${
                      linkPickerOpen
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

            {isChildView ? (
              <button
                type="button"
                onClick={() => {
                  setAddInsideOpen(false)
                  setLinkPickerOpen(false)
                  setStackIndices((prev) => prev.slice(0, -1))
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold shadow-xs active:scale-95"
              >
                <ArrowLeft size={14} />
                <span>Back to parent</span>
              </button>
            ) : !readOnly ? (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleSaveRoot()}
                className="px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold shadow-xs disabled:opacity-45 active:scale-95"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            ) : null}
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
              You have unsaved edits in {currentTrinket.title}
              {visibleChildren.length > 0 ? ' (including nested sub-entries)' : ''}.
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
