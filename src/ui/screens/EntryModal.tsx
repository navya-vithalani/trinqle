import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  Bookmark,
  ChevronRight,
  GitBranch,
  Link2,
  RotateCcw,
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
  MediaRepository,
  SpanRepository,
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
  type DraftSpanItem,
  type Entry,
  type EntryDraftPayload,
  type EntryLabelValue,
  type Item,
  type Jar,
  type Library,
  type Qubit,
  type TextQubitConfig,
  type Trinket,
} from '../../data/types'
import { generateUUIDv7 } from '../../core/ids'
import {
  buildInheritedMapForNodeChain,
  getVisibleQubitsForNode,
  validateEntryFields,
  type EntryDraftNode,
} from '../../core/entryValidation'
import { getEntryDisplayLabel, resolveEffectiveAnswersForEntry } from '../../core/inheritance'
import { getColorSwatch } from '../../core/colors'
import { ensureQotdAutofillItemPersisted, pickAndApplyQotdForDate } from '../../core/qotdEntryHelper'
import { type ShowWhenContext } from '../../core/showWhen'
import { isActiveOnDate } from '../../core/effectiveDating'
import { applyTagToEntryQubit, executeTagToEntryShortcut } from '../../core/tagActions'
import { deleteMedia } from '../../core/media'
import { reanchorRangesOnTextEdit } from '../../core/spanReanchor'
import { formatDateForUser } from '../../core/settings'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { resolveStudioIconComponent } from '../../core/questionIcons'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import { useVisualViewportInset } from '../hooks/useVisualViewportInset'
import { getQubitBentoSpanClass } from '../../core/bentoSpans'
import { buildChoiceInheritedValues, buildDisplayQubitItems } from '../../core/choiceGroup'
import { type RangeBracket, type RangeSelection } from '../components/WordRangeSelector'
import { TaggableTextField } from '../tagging/TaggableTextField'
import { applyAutoTagAndReanchor } from '../tagging/tagHighlightHelper'
import { QubitField } from '../widgets/QubitField'
import { ChoiceGroupWidget } from '../widgets/ChoiceGroupWidget'
import { type TextFieldTaggingProps } from '../widgets/TextWidget'
import { ScaleWidget } from '../widgets/ScaleWidget'
import { SearchableLibrarySelect } from '../widgets/SearchableLibrarySelect'
import {
  InlineSubEntryCard,
  type OpenEntryRequestLink,
} from './InlineSubEntryCard'

import {
  collectDraftNodeMediaIds,
  collectDraftTrinketIds,
  getNodeAtPath,
  pathsEqual,
  updateNodeAtPath,
} from './entryDraftHelpers'
import {
  MakeEntryFromSpanDialog,
  UnsavedEntryChangesDialog,
  type MakeEntrySpanReq,
} from './EntryModalDialogs'

export type OpenEntryRequest = OpenEntryRequestLink & {
  resumeDraft?: EntryDraftPayload
}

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
  onSavedEntry?: (entryId: string) => void
  onOpenLinkedEntry?: (req: OpenEntryRequest) => void
  onOpenCapture?: (captureId: string) => void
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
  onSavedEntry,
  onOpenLinkedEntry,
  onOpenCapture,
}) => {
  const [dateFormat] = useSetting('dateFormat')
  const { maxModalHeight } = useVisualViewportInset(isOpen)
  const [allJars, setAllJars] = useState<Jar[]>([])
  const [allTrinkets, setAllTrinkets] = useState<Trinket[]>([])
  const [allQubits, setAllQubits] = useState<Qubit[]>([])
  const [entriesOnDate, setEntriesOnDate] = useState<Entry[]>([])
  const [recentEntries, setRecentEntries] = useState<Entry[]>([])
  const [entriesById, setEntriesById] = useState<Map<string, Entry>>(new Map())
  const [answersByEntryId, setAnswersByEntryId] = useState<Map<string, Answer[]>>(new Map())
  const [itemsById, setItemsById] = useState<Map<string, Item>>(new Map())
  const [libraries, setLibraries] = useState<Library[]>([])
  const [relatedByEntryId, setRelatedByEntryId] = useState<Map<string, RelatedEntrySummary[]>>(
    new Map()
  )
  const [makeEntrySpanReq, setMakeEntrySpanReq] = useState<MakeEntrySpanReq | null>(null)
  const [makeSpanTrinketId, setMakeSpanTrinketId] = useState('')
  const [makeSpanLabelText, setMakeSpanLabelText] = useState('')
  const [makeSpanTextQubitId, setMakeSpanTextQubitId] = useState('')
  const [nestedMakeEntryReq, setNestedMakeEntryReq] = useState<{
    sourcePath: number[]
    sourceType: 'answer' | 'entryLabel'
    sourceKey: string
    range: RangeSelection
    trinketId: string
    initialLabelText?: string
    initialAnswers?: Record<string, AnswerValue>
  } | null>(null)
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
  const [restoredFromCrashDraft, setRestoredFromCrashDraft] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [pulsingKey, setPulsingKey] = useState<string | null>(null)
  const pulseTimerRef = useRef<number | null>(null)
  const initialMediaIdsRef = useRef<Set<string>>(new Set())
  const sessionCreatedMediaIdsRef = useRef<Set<string>>(new Set())
  const autoDraftIdRef = useRef<string | null>(null)
  const isInboxDraftRef = useRef<boolean>(false)
  const savedBaselineNodeRef = useRef<EntryDraftNode | null>(null)
  const needsAutoDraftSaveRef = useRef<boolean>(false)
  const stagedQotdItemsRef = useRef<Map<string, { libraryId: string; item: Item }>>(new Map())
  const lastAnchoredTextByKeyRef = useRef<Map<string, string>>(new Map())
  const droppedLinksUndoBySourceRef = useRef<Map<string, string[]>>(new Map())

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

  const jarsById = useMemo(
    () => new Map(allJars.map((j) => [j.id, j])),
    [allJars]
  )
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
    const spanRepo = new SpanRepository()

    const resolvedAttachCtx = resumeDraft?.captureAttachContext ?? captureAttachContext
    setActiveAttachCtx(resolvedAttachCtx)
    setActiveDraftId(resumeDraft?.draftId ?? null)

    const [
      everyJar,
      everyTrinket,
      everyQubit,
      dayEntries,
      recent,
      dayAnswers,
      allLibs,
      allItems,
      loadedEntry,
      openChapter,
      capLinks,
      pendingCap,
      allEntryDrafts,
    ] = await Promise.all([
      studioRepo.getJars({ includeRetired: true }),
      studioRepo.getTrinkets(undefined, { includeRetired: true }),
      studioRepo.getQubits(undefined, { includeRetired: true }),
      entryRepo.getEntriesForDate(date),
      entryRepo.getRecentEntries(60),
      answerRepo.getAnswersForDate(date),
      libRepo.getAllLibraries(),
      libRepo.getAllItems(),
      entryId ? entryRepo.getEntryById(entryId) : Promise.resolve(undefined),
      chapterRepo.getOpenChapter(),
      entryId ? capRepo.getLinksForEntry(entryId) : Promise.resolve([]),
      resolvedAttachCtx ? capRepo.getCaptureById(resolvedAttachCtx.captureId) : Promise.resolve(undefined),
      new DraftRepository().listEntryDrafts().catch(() => []),
    ])
    setIsPracticeMode(!openChapter)
    setPendingCaptureMeta(pendingCap ?? null)
    setLibraries(allLibs)
    setAllJars(everyJar)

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

      const [persistedChildren, relList, labelSpans, answerSpansList] = await Promise.all([
        entryRepo.getChildren(ent.id),
        linkRepo.getRelatedEntries(ent.id),
        spanRepo.getSpansForSource('entryLabel', ent.id, { includeRejected: true }),
        Promise.all(
          ownAnswers.map((ans) =>
            spanRepo
              .getSpansForSource('answer', ans.id, { includeRejected: true })
              .then((list) => [ans.qubitId, list] as const)
          )
        ),
      ])
      relMap.set(ent.id, relList)

      const stagedSpansBySource: Record<string, DraftSpanItem[]> = {}
      if (labelSpans.length > 0) {
        stagedSpansBySource.entryLabel = labelSpans.map((sp) => ({
          id: sp.id,
          start: sp.start,
          end: sp.end,
          quote: sp.quote,
          itemId: sp.itemId,
          rating: sp.rating,
          auto: sp.auto,
          rejected: sp.rejected,
        }))
      }
      for (const [qId, spList] of answerSpansList) {
        if (spList.length > 0) {
          stagedSpansBySource[`qubit:${qId}`] = spList.map((sp) => ({
            id: sp.id,
            start: sp.start,
            end: sp.end,
            quote: sp.quote,
            itemId: sp.itemId,
            rating: sp.rating,
            auto: sp.auto,
            rejected: sp.rejected,
          }))
        }
      }

      const childNodes = await Promise.all(persistedChildren.map(buildNodeFromPersisted))
      return {
        localId: ent.id,
        entryId: ent.id,
        trinketId: ent.trinketId,
        starred: Boolean(ent.starred),
        labelText: ent.label && 'text' in ent.label ? ent.label.text : '',
        labelItemId: ent.label && 'itemId' in ent.label ? ent.label.itemId : '',
        labelMeta: ent.labelMeta,
        rating: ent.rating,
        answers: valMap,
        stagedSpansBySource,
        linksToAdd: [],
        linksToRemove: [],
        children: childNodes,
      }
    }

    const targetTrForSingleCheck = trMap.get(trinketId)
    const matchingDraft =
      !resumeDraft && !parentEntryId
        ? allEntryDrafts.find(
            (d) =>
              d.date === date &&
              d.trinketId === trinketId &&
              !d.parentEntryId &&
              ((loadedEntry && d.entryId === loadedEntry.id) ||
                (!loadedEntry &&
                  targetTrForSingleCheck &&
                  !targetTrForSingleCheck.repeats &&
                  !d.entryId))
          )
        : undefined
    const existingSingleSavedEntry =
      !resumeDraft && !loadedEntry && !parentEntryId && targetTrForSingleCheck && !targetTrForSingleCheck.repeats
        ? dayEntries.find((e) => !e.deletedAt && e.trinketId === trinketId)
        : undefined

    stagedQotdItemsRef.current.clear()
    droppedLinksUndoBySourceRef.current.clear()
    sessionCreatedMediaIdsRef.current = new Set()

    let nextRoot: EntryDraftNode
    let nextInitialSnapshot: string
    let nextRestoredBanner = false
    if (resumeDraft) {
      isInboxDraftRef.current = resumeDraft.savedAsDraft !== false
      autoDraftIdRef.current = resumeDraft.draftId
      savedBaselineNodeRef.current = (resumeDraft.savedBaselineNode ??
        resumeDraft.node) as EntryDraftNode
      nextRoot = resumeDraft.node
      nextRestoredBanner = Boolean(
        resumeDraft.savedBaselineNode &&
          JSON.stringify(resumeDraft.savedBaselineNode) !== JSON.stringify(resumeDraft.node)
      )
      if (loadedEntry) {
        await buildNodeFromPersisted(loadedEntry)
      }
      nextInitialSnapshot = nextRestoredBanner ? '' : JSON.stringify(nextRoot)
    } else if (matchingDraft) {
      setActiveDraftId(matchingDraft.draftId)
      autoDraftIdRef.current = matchingDraft.draftId
      isInboxDraftRef.current = matchingDraft.savedAsDraft !== false
      savedBaselineNodeRef.current =
        matchingDraft.savedBaselineNode
          ? (matchingDraft.savedBaselineNode as EntryDraftNode)
          : matchingDraft.savedAsDraft !== false
            ? (matchingDraft.node as EntryDraftNode)
            : null
      if (!resolvedAttachCtx && matchingDraft.captureAttachContext) {
        setActiveAttachCtx(matchingDraft.captureAttachContext)
      }
      nextRoot = matchingDraft.node
      const backedEntry = loadedEntry ?? existingSingleSavedEntry
      let backedNode: EntryDraftNode | null = null
      if (backedEntry) {
        backedNode = await buildNodeFromPersisted(backedEntry)
      }
      nextRestoredBanner =
        matchingDraft.savedAsDraft === false || Boolean(matchingDraft.savedBaselineNode)
      nextInitialSnapshot = backedNode && !isInboxDraftRef.current ? JSON.stringify(backedNode) : ''
    } else if (loadedEntry || existingSingleSavedEntry) {
      isInboxDraftRef.current = false
      autoDraftIdRef.current = null
      savedBaselineNodeRef.current = null
      const targetSaved = (loadedEntry ?? existingSingleSavedEntry)!
      nextRoot = await buildNodeFromPersisted(targetSaved)
      if (initialLabelText && !nextRoot.labelText.trim() && trMap.get(targetSaved.trinketId)?.label.mode === 'text') {
        nextRoot = { ...nextRoot, labelText: initialLabelText }
      }
      if (initialAnswers) {
        const mergedAns = { ...nextRoot.answers }
        const mergedSpans = { ...(nextRoot.stagedSpansBySource ?? {}) }
        for (const [qId, val] of Object.entries(initialAnswers)) {
          if (mergedAns[qId] === undefined) {
            mergedAns[qId] = val as AnswerValue
            if (
              resolvedAttachCtx?.usedTextQubitId === qId &&
              resolvedAttachCtx.copiedSpans?.length &&
              !mergedSpans[`qubit:${qId}`]?.length
            ) {
              mergedSpans[`qubit:${qId}`] = resolvedAttachCtx.copiedSpans.map((sp) => ({
                id: generateUUIDv7(),
                start: sp.start,
                end: sp.end,
                quote: sp.quote,
                itemId: sp.itemId,
                rating: sp.rating,
                auto: sp.auto,
                rejected: sp.rejected,
              }))
            }
          }
        }
        nextRoot = { ...nextRoot, answers: mergedAns, stagedSpansBySource: mergedSpans }
      }
      nextInitialSnapshot = JSON.stringify(nextRoot)
    } else {
      isInboxDraftRef.current = false
      autoDraftIdRef.current = null
      savedBaselineNodeRef.current = null
      const targetTr = trMap.get(trinketId)
      const targetQubits = (everyQubit as Qubit[]).filter((q) => q.trinketId === trinketId)
      let initLabelText = initialLabelText ?? ''
      let initLabelMeta = undefined
      const initAnswers: Record<string, AnswerValue> = initialAnswers ? { ...initialAnswers } : {}

      if (targetTr?.label.mode === 'auto' && targetTr.label.source === 'qotd') {
        const picked = await pickAndApplyQotdForDate({
          date,
          trinket: targetTr,
          rerollCount: 0,
          qubits: targetQubits,
          itemsById: iMap,
          persistNewItem: false,
        })
        initLabelText = picked.labelText
        initLabelMeta = picked.labelMeta
        if (picked.autofillItem && picked.autofillQubitId) {
          iMap.set(picked.autofillItem.id, picked.autofillItem)
          setItemsById(new Map(iMap))
          if (picked.stagedNewItem) {
            stagedQotdItemsRef.current.set(picked.autofillItem.id, {
              libraryId: picked.autofillItem.libraryId,
              item: picked.autofillItem,
            })
          }
          if (!initAnswers[picked.autofillQubitId]) {
            initAnswers[picked.autofillQubitId] = picked.autofillItem.id
          }
        }
      }

      const initStagedSpans: Record<string, DraftSpanItem[]> = {}
      if (resolvedAttachCtx?.usedTextQubitId && resolvedAttachCtx.copiedSpans?.length) {
        initStagedSpans[`qubit:${resolvedAttachCtx.usedTextQubitId}`] =
          resolvedAttachCtx.copiedSpans.map((sp) => ({
            id: generateUUIDv7(),
            start: sp.start,
            end: sp.end,
            quote: sp.quote,
            itemId: sp.itemId,
            rating: sp.rating,
            auto: sp.auto,
            rejected: sp.rejected,
          }))
      }

      nextRoot = {
        localId: generateUUIDv7(),
        trinketId,
        starred: false,
        labelText: initLabelText,
        labelItemId: '',
        labelMeta: initLabelMeta,
        answers: initAnswers,
        stagedSpansBySource: initStagedSpans,
        linksToAdd: [],
        linksToRemove: [],
        children: [],
      }
      nextInitialSnapshot = JSON.stringify(nextRoot)
    }

    const seedAnchoredMap = new Map<string, string>()
    const recordAnchorTexts = (n: EntryDraftNode) => {
      seedAnchoredMap.set(`${n.localId}:entryLabel`, n.labelText)
      for (const [qId, val] of Object.entries(n.answers)) {
        if (typeof val === 'string') {
          seedAnchoredMap.set(`${n.localId}:qubit:${qId}`, val)
        }
      }
      for (const ch of n.children) recordAnchorTexts(ch)
    }
    recordAnchorTexts(nextRoot)
    lastAnchoredTextByKeyRef.current = seedAnchoredMap

    setEntriesById(eMap)
    setAnswersByEntryId(aMap)
    setRelatedByEntryId(relMap)
    setRootDraft(nextRoot)
    setRestoredFromCrashDraft(nextRestoredBanner)
    initialMediaIdsRef.current = collectDraftNodeMediaIds(nextRoot)
    setInitialSnapshot(nextInitialSnapshot)
    needsAutoDraftSaveRef.current = false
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

  useEffect(() => {
    if (!rootDraft || readOnly) return
    const currentMedia = collectDraftNodeMediaIds(rootDraft)
    for (const id of currentMedia) {
      if (!initialMediaIdsRef.current.has(id)) {
        sessionCreatedMediaIdsRef.current.add(id)
      }
    }
    if (!needsAutoDraftSaveRef.current) return
    needsAutoDraftSaveRef.current = false
    const timer = window.setTimeout(() => {
      const draftId = activeDraftId ?? autoDraftIdRef.current ?? generateUUIDv7()
      autoDraftIdRef.current = draftId
      void new DraftRepository()
        .saveEntryDraft({
          draftId,
          date,
          trinketId: rootDraft.trinketId,
          entryId: rootDraft.entryId,
          parentEntryId,
          captureAttachContext: activeAttachCtx,
          node: rootDraft,
          savedAsDraft: isInboxDraftRef.current,
          savedBaselineNode: isInboxDraftRef.current
            ? savedBaselineNodeRef.current ?? undefined
            : undefined,
          updatedAt: Date.now(),
        })
        .catch(() => {})
    }, 250)
    return () => window.clearTimeout(timer)
  }, [rootDraft, readOnly, activeDraftId, date, parentEntryId, activeAttachCtx])

  const patchNode = useCallback(
    (path: number[], updater: (node: EntryDraftNode) => EntryDraftNode) => {
      clearPulse()
      needsAutoDraftSaveRef.current = true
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

  useBackLayer(
    isOpen &&
      !discardPromptOpen &&
      !confirmDeleteOpen &&
      makeEntrySpanReq === null &&
      nestedMakeEntryReq === null,
    handleCloseAttempt,
    { scrollLock: true }
  )
  useBackLayer(discardPromptOpen, () => setDiscardPromptOpen(false), { scrollLock: true })
  useBackLayer(confirmDeleteOpen, () => setConfirmDeleteOpen(false), { scrollLock: true })
  useBackLayer(makeEntrySpanReq !== null && !nestedMakeEntryReq, () => setMakeEntrySpanReq(null), {
    scrollLock: true,
  })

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
      const jarLayoutById = new Map(allJars.map((j) => [j.id, j.layout]))
      return allTrinkets
        .filter((cand) => {
          if (cand.deletedAt || !isActiveOnDate(cand, date)) return false
          if (cand.id === targetTr.id) return false
          if (jarLayoutById.get(cand.jarId) === 'form') return false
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
    [rootDraft, trinketsById, entriesOnDate, allTrinkets, allJars, date]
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
      (q) => !q.deletedAt && (isActiveOnDate(q, date) || q.id in node.answers)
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

    for (const child of node.children) {
      const childErr = validateTreeRecursive(child, [...chain, child])
      if (childErr) return childErr
    }
    return null
  }

  const saveTreeRecursive = async (
    node: EntryDraftNode,
    nodeParentId: string | undefined,
    entryRepo: EntryRepository,
    answerRepo: AnswerRepository,
    linkRepo: EntryLinkRepository,
    spanRepo: SpanRepository,
    trMap: Map<string, Trinket>,
    libsList: Library[],
    itemsList: Item[]
  ): Promise<string | undefined> => {
    if (node.deleted) {
      if (node.entryId) {
        await entryRepo.softDeleteEntry(node.entryId)
      }
      return undefined
    }

    const tr = trMap.get(node.trinketId)

    let label: EntryLabelValue | undefined
    if ((tr?.label.mode === 'text' || tr?.label.mode === 'auto') && node.labelText.trim()) {
      label = { text: node.labelText.trim() }
    } else if (tr?.label.mode === 'library' && node.labelItemId) {
      label = { itemId: node.labelItemId }
    }

    const saved = node.entryId
      ? await entryRepo.updateEntry(node.entryId, {
          label,
          labelMeta: node.labelMeta,
          rating: node.rating,
          starred: node.starred,
        })
      : await entryRepo.createEntry({
          date,
          trinketId: node.trinketId,
          parentEntryId: nodeParentId,
          label,
          labelMeta: node.labelMeta,
          rating: node.rating,
          starred: node.starred,
        })

    const trQubits = qubitsByTrinket.get(node.trinketId) ?? []
    const valuesByQubitId: Record<string, AnswerValue | undefined> = {}
    for (const q of trQubits) {
      const val = node.answers[q.id]
      valuesByQubitId[q.id] = val ?? undefined
    }
    for (const [qId, val] of Object.entries(node.answers)) {
      if (!(qId in valuesByQubitId)) {
        valuesByQubitId[qId] = val ?? undefined
      }
    }

    // Persist any staged QOTD Theme items only when the entry is saved
    for (const [qId, val] of Object.entries(valuesByQubitId)) {
      if (typeof val !== 'string') continue
      const staged = stagedQotdItemsRef.current.get(val)
      if (!staged) continue
      const persisted = await ensureQotdAutofillItemPersisted({
        libraryId: staged.libraryId,
        item: staged.item,
        date,
      })
      valuesByQubitId[qId] = persisted.id
    }

    const savedAnswerIdByQubit = await answerRepo.replaceEntryAnswers(saved.id, valuesByQubitId)

    // Commit staged spans & auto-tags for text entry label (excluded when label mode is 'auto')
    if (tr?.label.mode === 'text' && tr.tagLabel !== false && label && 'text' in label) {
      const rawStaged = node.stagedSpansBySource?.entryLabel ?? []
      const lastAnchoredLabel =
        lastAnchoredTextByKeyRef.current.get(`${node.localId}:entryLabel`) ?? label.text
      const { nextSpans } = applyAutoTagAndReanchor({
        previousText: lastAnchoredLabel,
        nextText: label.text,
        currentSpans: rawStaged,
        libraries: libsList,
        items: itemsList,
      })
      await spanRepo.syncDraftSpansForSource({
        sourceType: 'entryLabel',
        sourceId: saved.id,
        date,
        draftSpans: nextSpans,
      })
      if (lastAnchoredLabel !== label.text && node.entryId) {
        const labelRelTargets = (relatedByEntryId.get(node.entryId) ?? [])
          .filter(
            ({ link }) =>
              Boolean(link.range) &&
              link.sourceType === 'entryLabel' &&
              (link.sourceId === node.entryId || link.sourceId === 'entryLabel')
          )
          .map(({ link }) => ({
            id: link.id,
            start: link.range!.start,
            end: link.range!.end,
            quote: link.quote ?? lastAnchoredLabel.slice(link.range!.start, link.range!.end),
          }))
        if (labelRelTargets.length > 0) {
          const res = reanchorRangesOnTextEdit(lastAnchoredLabel, label.text, labelRelTargets)
          for (const s of res.shifted) {
            await linkRepo.updateSpanLinkRange(s.id, { start: s.start, end: s.end }, s.quote)
          }
          for (const d of res.dropped) {
            if (!(node.linksToRemove ?? []).includes(d.id)) {
              await linkRepo.unlinkEntries(d.id)
            }
          }
        }
      }
    } else if (node.entryId) {
      await spanRepo.syncDraftSpansForSource({
        sourceType: 'entryLabel',
        sourceId: saved.id,
        date,
        draftSpans: [],
      })
    }

    // Commit staged spans & auto-tags for each text qubit answer
    for (const q of trQubits) {
      if (q.kind !== 'text') continue
      const ansId = savedAnswerIdByQubit[q.id]
      const rawVal = valuesByQubitId[q.id]
      if (!ansId || typeof rawVal !== 'string' || !rawVal.trim()) continue
      if ((q.config as TextQubitConfig).tags === false) {
        await spanRepo.syncDraftSpansForSource({
          sourceType: 'answer',
          sourceId: ansId,
          date,
          draftSpans: [],
        })
        continue
      }
      const rawStaged = node.stagedSpansBySource?.[`qubit:${q.id}`] ?? []
      const lastAnchoredAnswer =
        lastAnchoredTextByKeyRef.current.get(`${node.localId}:qubit:${q.id}`) ?? rawVal
      const { nextSpans } = applyAutoTagAndReanchor({
        previousText: lastAnchoredAnswer,
        nextText: rawVal,
        currentSpans: rawStaged,
        libraries: libsList,
        items: itemsList,
      })
      await spanRepo.syncDraftSpansForSource({
        sourceType: 'answer',
        sourceId: ansId,
        date,
        draftSpans: nextSpans,
      })
      if (lastAnchoredAnswer !== rawVal && node.entryId) {
        const persistedAnsId = (answersByEntryId.get(node.entryId) ?? []).find(
          (a) => a.qubitId === q.id
        )?.id
        const sourceKey = `qubit:${q.id}`
        const ansRelTargets = (relatedByEntryId.get(node.entryId) ?? [])
          .filter(
            ({ link }) =>
              Boolean(link.range) &&
              link.sourceType === 'answer' &&
              (link.sourceId === persistedAnsId || link.sourceId === sourceKey)
          )
          .map(({ link }) => ({
            id: link.id,
            start: link.range!.start,
            end: link.range!.end,
            quote: link.quote ?? lastAnchoredAnswer.slice(link.range!.start, link.range!.end),
          }))
        if (ansRelTargets.length > 0) {
          const res = reanchorRangesOnTextEdit(lastAnchoredAnswer, rawVal, ansRelTargets)
          for (const s of res.shifted) {
            await linkRepo.updateSpanLinkRange(s.id, { start: s.start, end: s.end }, s.quote)
          }
          for (const d of res.dropped) {
            if (!(node.linksToRemove ?? []).includes(d.id)) {
              await linkRepo.unlinkEntries(d.id)
            }
          }
        }
      }
    }

    for (const rmId of node.linksToRemove ?? []) {
      await linkRepo.unlinkEntries(rmId)
    }

    for (const l of node.linksToAdd) {
      let resolvedSourceId = l.sourceId
      if (l.sourceType === 'entryLabel') {
        resolvedSourceId = saved.id
      } else if (l.sourceType === 'answer' && l.sourceId?.startsWith('qubit:')) {
        resolvedSourceId = savedAnswerIdByQubit[l.sourceId.slice(6)]
      }
      await linkRepo.linkEntries({
        fromEntryId: saved.id,
        toEntryId: l.targetEntryId,
        label: l.label,
        sourceType: l.sourceType,
        sourceId: resolvedSourceId,
        range: l.range,
        quote: l.quote,
      })
    }

    for (const child of node.children) {
      await saveTreeRecursive(
        child,
        saved.id,
        entryRepo,
        answerRepo,
        linkRepo,
        spanRepo,
        trMap,
        libsList,
        itemsList
      )
    }
    return saved.id
  }

  const handleSaveEntryDraft = async () => {
    if (!rootDraft || readOnly || saving) return
    setSaving(true)
    clearPulse()
    try {
      needsAutoDraftSaveRef.current = false
      isInboxDraftRef.current = true
      savedBaselineNodeRef.current = rootDraft
      const draftId = activeDraftId ?? autoDraftIdRef.current ?? generateUUIDv7()
      autoDraftIdRef.current = draftId
      await new DraftRepository().saveEntryDraft({
        draftId,
        date,
        trinketId: rootDraft.trinketId,
        entryId: rootDraft.entryId,
        parentEntryId,
        captureAttachContext: activeAttachCtx,
        node: rootDraft,
        savedAsDraft: true,
        updatedAt: Date.now(),
      })
      setActiveDraftId(draftId)
      setRestoredFromCrashDraft(false)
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

    setSaving(true)
    clearPulse()
    try {
      const entryRepo = new EntryRepository()
      const answerRepo = new AnswerRepository()
      const linkRepo = new EntryLinkRepository()
      const spanRepo = new SpanRepository()
      const itemsList = Array.from(itemsById.values())
      let savedRootId: string | undefined
      await entryRepo.runWriteTransaction(async () => {
        savedRootId = await saveTreeRecursive(
          rootDraft,
          parentEntryId,
          entryRepo,
          answerRepo,
          linkRepo,
          spanRepo,
          trinketsById,
          libraries,
          itemsList
        )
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
        const draftToClear = activeDraftId ?? autoDraftIdRef.current
        if (draftToClear) {
          await new DraftRepository().deleteEntryDraft(draftToClear)
        }
      })
      stagedQotdItemsRef.current.clear()
      needsAutoDraftSaveRef.current = false
      const savedMediaIds = collectDraftNodeMediaIds(rootDraft)
      const mediaRepo = new MediaRepository()
      const cleanupCandidates = new Set<string>([
        ...initialMediaIdsRef.current,
        ...sessionCreatedMediaIdsRef.current,
      ])
      for (const removedId of cleanupCandidates) {
        if (!savedMediaIds.has(removedId)) {
          const stillReferenced = await mediaRepo.isMediaReferenced(removedId).catch(() => true)
          if (!stillReferenced) {
            void deleteMedia(removedId).catch(() => {})
          }
        }
      }
      sessionCreatedMediaIdsRef.current.clear()
      setDiscardPromptOpen(false)
      if (savedRootId) onSavedEntry?.(savedRootId)
      onSaved?.('Entry saved')
      onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save entry')
    } finally {
      setSaving(false)
    }
  }

  const handleDeleteRootEntry = async () => {
    if (!rootDraft?.entryId || readOnly || saving) return
    setSaving(true)
    clearPulse()
    try {
      await new EntryRepository().softDeleteEntry(rootDraft.entryId)
      const draftToClear = activeDraftId ?? autoDraftIdRef.current
      if (draftToClear) {
        await new DraftRepository().deleteEntryDraft(draftToClear)
      }
      needsAutoDraftSaveRef.current = false
      setConfirmDeleteOpen(false)
      onSaved?.('Entry moved to Trash')
      onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to delete entry')
    } finally {
      setSaving(false)
    }
  }

  const handleAddInsidePick = (targetPath: number[], childTrinket: Trinket) => {
    const freshChild: EntryDraftNode = {
      localId: generateUUIDv7(),
      trinketId: childTrinket.id,
      starred: false,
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
    setLinkTargetId('')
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
  const rootLabelTargetKey = `${rootDraft.localId}:label`
  const rootRatingTargetKey = `${rootDraft.localId}:rating`

  const buildTextTaggingForNode = (params: {
    node: EntryDraftNode
    path: number[]
    sourceKey: string
    text: string
    allowTagging: boolean
    qubit?: Qubit
    visibleQubits: Qubit[]
    inheritedMap: ReturnType<typeof resolveEffectiveAnswersForEntry>
    persistedRelated: RelatedEntrySummary[]
  }): TextFieldTaggingProps => {
    const {
      node,
      path,
      sourceKey,
      allowTagging,
      visibleQubits,
      inheritedMap,
      persistedRelated: nodePersistedRel,
    } = params
    const sourceType: 'answer' | 'entryLabel' =
      sourceKey === 'entryLabel' ? 'entryLabel' : 'answer'
    const persistedAnsId = node.entryId
      ? (answersByEntryId.get(node.entryId) ?? []).find(
          (a) => sourceKey === `qubit:${a.qubitId}`
        )?.id
      : undefined
    const persistedSourceId = sourceKey === 'entryLabel' ? node.entryId : persistedAnsId

    const brackets: RangeBracket[] = []
    for (const { link, entry: other } of nodePersistedRel) {
      if (!link.range) continue
      const matchesSource =
        link.sourceType === sourceType &&
        (link.sourceId === persistedSourceId || link.sourceId === sourceKey)
      if (!matchesSource) continue
      const otherTr = trinketsById.get(other.trinketId)
      const otherJar = otherTr ? jarsById.get(otherTr.jarId) : undefined
      brackets.push({
        id: link.id,
        start: link.range.start,
        end: link.range.end,
        label: getEntryDisplayLabel(other, otherTr, itemsById),
        subtitle: link.quote ? `"${link.quote}"` : undefined,
        colorHex: getColorSwatch(otherJar?.color ?? 'amber')?.hex,
        onClick: () =>
          onOpenLinkedEntry?.({
            date: other.date,
            trinketId: other.trinketId,
            entryId: other.id,
          }),
        onUnlink: !readOnly
          ? () =>
              patchNode(path, (n) => ({
                ...n,
                linksToRemove: n.linksToRemove?.includes(link.id)
                  ? n.linksToRemove
                  : [...(n.linksToRemove ?? []), link.id],
              }))
          : undefined,
      })
    }

    node.linksToAdd.forEach((staged, idx) => {
      if (!staged.range) return
      const matchesSource =
        staged.sourceType === sourceType && staged.sourceId === sourceKey
      if (!matchesSource) return
      const other = entriesById.get(staged.targetEntryId)
      const otherTr = other ? trinketsById.get(other.trinketId) : undefined
      const otherJar = otherTr ? jarsById.get(otherTr.jarId) : undefined
      brackets.push({
        id: `staged_${idx}`,
        start: staged.range.start,
        end: staged.range.end,
        label: other ? getEntryDisplayLabel(other, otherTr, itemsById) : 'Linked entry',
        subtitle: staged.quote ? `"${staged.quote}"` : undefined,
        colorHex: getColorSwatch(otherJar?.color ?? 'amber')?.hex,
        onClick: other
          ? () =>
              onOpenLinkedEntry?.({
                date: other.date,
                trinketId: other.trinketId,
                entryId: other.id,
              })
          : undefined,
        onUnlink: !readOnly
          ? () =>
              patchNode(path, (n) => ({
                ...n,
                linksToAdd: n.linksToAdd.filter((_, i) => i !== idx),
              }))
          : undefined,
      })
    })

    const inheritedValMap = new Map<string, AnswerValue>()
    for (const [qId, eff] of inheritedMap.entries()) {
      if (eff.value !== undefined) inheritedValMap.set(qId, eff.value)
    }

    const relatedForShortcut: Entry[] = [
      ...nodePersistedRel.map((r) => r.entry),
      ...node.children
        .filter((c) => !c.deleted)
        .map(
          (c) =>
            ({
              id: c.entryId ?? c.localId,
              date,
              trinketId: c.trinketId,
              instance: 1,
              label: c.labelItemId
                ? { itemId: c.labelItemId }
                : c.labelText.trim()
                  ? { text: c.labelText.trim() }
                  : undefined,
              createdAt: 0,
              updatedAt: 0,
            }) as Entry
        ),
    ]

    return {
      allowTagging,
      spans: node.stagedSpansBySource?.[sourceKey] ?? [],
      onChangeSpans: (nextSpans) =>
        patchNode(path, (n) => ({
          ...n,
          stagedSpansBySource: {
            ...(n.stagedSpansBySource ?? {}),
            [sourceKey]: nextSpans,
          },
        })),
      brackets,
      libraries,
      items: Array.from(itemsById.values()),
      allTrinkets: allTrinkets.filter((t) => !t.deletedAt && isActiveOnDate(t, date)),
      qubits: visibleQubits,
      answersByQubitId: node.answers,
      inheritedValuesByQubitId: inheritedValMap,
      relatedEntries: relatedForShortcut,
      dateEntries: entriesOnDate,
      date,
      excludeEntryId: node.entryId,
      isDraftOrUnfiled: !node.entryId,
      isClosedChapter: readOnly,
      onItemMutated: (it) =>
        setItemsById((prev) => {
          const next = new Map(prev)
          next.set(it.id, it)
          return next
        }),
      onMakeEntry: (range) => {
        const eligible = allTrinkets.filter((t) => !t.deletedAt && isActiveOnDate(t, date))
        const firstTr = eligible[0]
        setMakeSpanTrinketId(firstTr?.id ?? '')
        setMakeSpanLabelText(range.quote.slice(0, 80))
        setMakeEntrySpanReq({ path, sourceType, sourceKey, range })
      },
      onLinkExistingEntry: (range, target) => {
        patchNode(path, (n) => ({
          ...n,
          linksToAdd: [
            ...n.linksToAdd,
            {
              targetEntryId: target.id,
              sourceType,
              sourceId: sourceKey,
              range: { start: range.start, end: range.end },
              quote: range.quote,
            },
          ],
        }))
      },
      onAddToQubit: node.entryId
        ? async (tag, opt) => {
            const updatedIds = await applyTagToEntryQubit({
              entryId: node.entryId!,
              qubit: opt.qubit,
              itemId: tag.itemId,
              currentAnswers: node.answers,
            })
            patchNode(path, (n) => ({
              ...n,
              answers: { ...n.answers, [opt.qubit.id]: updatedIds },
            }))
            onSaved?.(`${opt.buttonLabel} updated`)
          }
        : undefined,
      onTagToEntryShortcut: node.entryId
        ? async (tag, sc) => {
            const created = await executeTagToEntryShortcut({
              date,
              trinketId: sc.trinket.id,
              itemId: tag.itemId,
              range: { start: tag.start, end: tag.end },
              quote: tag.quote,
              entryContext: {
                fromEntryId: node.entryId!,
                sourceType,
                sourceId: persistedSourceId || node.entryId!,
              },
            })
            const newRel: RelatedEntrySummary = {
              link: {
                id: generateUUIDv7(),
                fromEntryId: node.entryId!,
                toEntryId: created.id,
                fromDate: date,
                sourceType,
                sourceId: persistedSourceId || node.entryId!,
                range: { start: tag.start, end: tag.end },
                quote: tag.quote,
                createdAt: Date.now(),
                updatedAt: Date.now(),
              },
              entry: created,
              direction: 'outgoing',
            }
            setEntriesById((prev) => new Map(prev).set(created.id, created))
            setEntriesOnDate((prev) => [...prev, created])
            setRelatedByEntryId((prev) => {
              const next = new Map(prev)
              next.set(node.entryId!, [...(next.get(node.entryId!) ?? []), newRel])
              return next
            })
            onSaved?.(`Created ${sc.buttonLabel}`)
          }
        : undefined,
      onReanchorText: (prevText, nextText) => {
        lastAnchoredTextByKeyRef.current.set(`${node.localId}:${sourceKey}`, nextText)
        if (!node.entryId) return
        const targets = nodePersistedRel
          .filter(
            ({ link }) =>
              Boolean(link.range) &&
              link.sourceType === sourceType &&
              (link.sourceId === persistedSourceId || link.sourceId === sourceKey)
          )
          .map(({ link }) => ({
            id: link.id,
            start: link.range!.start,
            end: link.range!.end,
            quote: link.quote ?? prevText.slice(link.range!.start, link.range!.end),
          }))
        if (targets.length === 0) return
        const res = reanchorRangesOnTextEdit(prevText, nextText, targets)
        const linkRepo = new EntryLinkRepository()
        for (const s of res.shifted) {
          void linkRepo.updateSpanLinkRange(s.id, { start: s.start, end: s.end }, s.quote)
        }
        if (res.dropped.length > 0) {
          const droppedIds = res.dropped.map((d) => d.id)
          droppedLinksUndoBySourceRef.current.set(`${node.localId}:${sourceKey}`, droppedIds)
          patchNode(path, (n) => ({
            ...n,
            linksToRemove: Array.from(
              new Set([...(n.linksToRemove ?? []), ...droppedIds])
            ),
          }))
        } else {
          droppedLinksUndoBySourceRef.current.delete(`${node.localId}:${sourceKey}`)
        }
      },
      onUndoTextRestore: (restoredText) => {
        lastAnchoredTextByKeyRef.current.set(`${node.localId}:${sourceKey}`, restoredText)
        const droppedIds = droppedLinksUndoBySourceRef.current.get(`${node.localId}:${sourceKey}`)
        if (!droppedIds?.length) return
        droppedLinksUndoBySourceRef.current.delete(`${node.localId}:${sourceKey}`)
        const droppedSet = new Set(droppedIds)
        patchNode(path, (n) => ({
          ...n,
          linksToRemove: (n.linksToRemove ?? []).filter((id) => !droppedSet.has(id)),
        }))
      },
    }
  }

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
    <>
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-[var(--color-ink)]/55 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`${rootTrinket.title} entry modal`}
        className="w-full max-w-md max-h-[92dvh] bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] flex flex-col overflow-hidden shadow-2xl"
        style={{ maxHeight: maxModalHeight }}
      >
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
                  title="No active chapter yet — saved as Practice"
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

          {rootTrinket.label.mode === 'text' && (
            <div id={`entry-field-${rootLabelTargetKey}`} className="pt-0.5 pb-1">
              {rootTrinket.tagLabel !== false ? (
                <TaggableTextField
                  text={rootDraft.labelText}
                  onChangeText={(nextVal) =>
                    patchNode([], (n) => ({ ...n, labelText: nextVal }))
                  }
                  multiline={false}
                  disabled={readOnly}
                  placeholder={`Untitled ${rootTrinket.title.toLowerCase()}...`}
                  ariaLabel={`${rootTrinket.title} label`}
                  inputClassName={`w-full border-0 border-b-2 focus:border-[var(--color-accent)] focus:outline-none bg-transparent px-0 py-1 text-lg font-bold text-[var(--color-ink)] placeholder:font-semibold placeholder:text-[var(--color-ink-soft)]/55 ${
                    pulsingKey === rootLabelTargetKey
                      ? 'border-[var(--color-danger)] core-label-nudge'
                      : 'border-[var(--color-line)]'
                  }`}
                  {...buildTextTaggingForNode({
                    node: rootDraft,
                    path: [],
                    sourceKey: 'entryLabel',
                    text: rootDraft.labelText,
                    allowTagging: true,
                    visibleQubits: rootVisibleQubits,
                    inheritedMap: rootInheritedMap,
                    persistedRelated,
                  })}
                />
              ) : (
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
              )}
            </div>
          )}

          {labelCfg.mode === 'auto' && labelCfg.source === 'qotd' && (
            <div className="rounded-2xl border border-[var(--color-accent)]/35 bg-[var(--color-accent)]/8 p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <p className="text-sm font-bold text-[var(--color-ink)] break-words whitespace-normal leading-snug">
                  {rootDraft.labelText || 'Question of the Day'}
                </p>
                {!readOnly && (
                  <button
                    type="button"
                    onClick={() => {
                      void pickAndApplyQotdForDate({
                        date,
                        trinket: rootTrinket,
                        rerollCount: (rootDraft.labelMeta?.rerolls ?? 0) + 1,
                        qubits: rootQubits,
                        itemsById,
                        excludeEntryId: rootDraft.entryId,
                        persistNewItem: false,
                      }).then((picked) => {
                        if (picked.autofillItem) {
                          if (picked.stagedNewItem) {
                            stagedQotdItemsRef.current.set(picked.autofillItem.id, {
                              libraryId: picked.autofillItem.libraryId,
                              item: picked.autofillItem,
                            })
                          }
                          setItemsById((prev) => {
                            const next = new Map(prev)
                            next.set(picked.autofillItem!.id, picked.autofillItem!)
                            return next
                          })
                        }
                        patchNode([], (n) => ({
                          ...n,
                          labelText: picked.labelText,
                          labelMeta: picked.labelMeta,
                          answers:
                            picked.autofillQubitId && picked.autofillItem
                              ? { ...n.answers, [picked.autofillQubitId]: picked.autofillItem.id }
                              : n.answers,
                        }))
                      })
                    }}
                    className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-ink)]"
                  >
                    <RotateCcw size={12} />
                    <span>Re-roll</span>
                  </button>
                )}
              </div>
            </div>
          )}

          {labelCfg.mode === 'library' && (
            <div id={`entry-field-${rootLabelTargetKey}`} className="pt-0.5 pb-1">
              <SearchableLibrarySelect
                libraryId={labelCfg.libraryId}
                items={labelItems}
                value={rootDraft.labelItemId}
                entryDate={date}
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

          {rootTrinket.rating.mode === 'scale' && (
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
                  className="px-2.5 py-1 rounded-lg bg-[var(--color-danger)] text-[var(--color-on-danger,var(--color-on-accent,var(--color-surface)))] text-[11px] font-bold"
                >
                  Trash
                </button>
              </div>
            </div>
          )}
        </header>

        {/* Scrollable Middle Bento Fields & Inline Sub-Entries */}
        <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3 space-y-3">
          {restoredFromCrashDraft && !readOnly && (
            <div className="rounded-2xl border border-[var(--color-accent)] bg-[var(--color-surface)] p-3 flex items-center justify-between gap-2 text-xs">
              <span className="text-[var(--color-ink)] font-semibold">
                Restored unsaved edits from earlier session.
              </span>
              <button
                type="button"
                onClick={async () => {
                  needsAutoDraftSaveRef.current = false
                  const draftRepo = new DraftRepository()
                  if (isInboxDraftRef.current && savedBaselineNodeRef.current) {
                    await draftRepo.saveEntryDraft({
                      draftId: activeDraftId ?? autoDraftIdRef.current ?? generateUUIDv7(),
                      date,
                      trinketId: rootDraft.trinketId,
                      entryId: rootDraft.entryId,
                      parentEntryId,
                      captureAttachContext: activeAttachCtx,
                      node: savedBaselineNodeRef.current,
                      savedAsDraft: true,
                      updatedAt: Date.now(),
                    })
                  } else if (autoDraftIdRef.current) {
                    await draftRepo.deleteEntryDraft(autoDraftIdRef.current)
                  }
                  await loadData()
                }}
                className="px-2.5 py-1 rounded-lg border border-[var(--color-line)] text-[11px] font-semibold text-[var(--color-ink-soft)] shrink-0"
              >
                Discard edits
              </button>
            </div>
          )}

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

          {rootVisibleQubits.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-bg)] p-4 text-center text-xs text-[var(--color-ink-soft)]">
              No active qubits for this trinket.
            </div>
          ) : (
            <div className="grid grid-cols-6 gap-2 items-stretch">
              {buildDisplayQubitItems(rootVisibleQubits).map((item) => {
                if (item.type === 'choiceGroup') {
                  const firstOpt = item.options[0]
                  const gTargetKey = `${rootDraft.localId}:qubit:${firstOpt.id}`
                  return (
                    <div
                      key={`choice-${item.groupId}`}
                      id={`entry-field-${gTargetKey}`}
                      className="col-span-6 flex flex-col gap-1 min-w-0"
                    >
                      <ChoiceGroupWidget
                        meta={item.meta}
                        options={item.options}
                        answers={rootDraft.answers}
                        inheritedValues={buildChoiceInheritedValues(item.options, rootInheritedMap)}
                        disabled={readOnly}
                        isPulsing={pulsingKey === gTargetKey}
                        onBatchChange={(updates) =>
                          patchNode([], (n) => {
                            const nextAnswers = { ...n.answers }
                            for (const [qId, val] of Object.entries(updates)) {
                              if (val === undefined) delete nextAnswers[qId]
                              else nextAnswers[qId] = val
                            }
                            return { ...n, answers: nextAnswers }
                          })
                        }
                      />
                    </div>
                  )
                }
                const q = item.qubit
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
                      textTagging={
                        q.kind === 'text'
                          ? buildTextTaggingForNode({
                              node: rootDraft,
                              path: [],
                              sourceKey: `qubit:${q.id}`,
                              text: typeof ownVal === 'string' ? ownVal : '',
                              allowTagging: (q.config as TextQubitConfig).tags !== false,
                              qubit: q,
                              visibleQubits: rootVisibleQubits,
                              inheritedMap: rootInheritedMap,
                              persistedRelated,
                            })
                          : undefined
                      }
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
          {visibleRootChildren.length > 0 && (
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
                  jarsById={jarsById}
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
                  buildTextTagging={buildTextTaggingForNode}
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
                    disabled={!canNestOnRoot}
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

      <UnsavedEntryChangesDialog
        open={discardPromptOpen}
        trinketTitle={rootTrinket.title}
        hasChildren={visibleRootChildren.length > 0}
        rootDraft={rootDraft}
        initialMediaIds={initialMediaIdsRef.current}
        sessionMediaIds={sessionCreatedMediaIdsRef.current}
        onSave={() => void handleSaveRoot()}
        onSaveDraft={() => void handleSaveEntryDraft()}
        onDiscardClose={() => {
          needsAutoDraftSaveRef.current = false
          const draftId = activeDraftId ?? autoDraftIdRef.current
          if (draftId) {
            const draftRepo = new DraftRepository()
            if (isInboxDraftRef.current && savedBaselineNodeRef.current) {
              void draftRepo
                .saveEntryDraft({
                  draftId,
                  date,
                  trinketId: rootDraft.trinketId,
                  entryId: rootDraft.entryId,
                  parentEntryId,
                  captureAttachContext: activeAttachCtx,
                  node: savedBaselineNodeRef.current,
                  savedAsDraft: true,
                  updatedAt: Date.now(),
                })
                .catch(() => {})
            } else if (!isInboxDraftRef.current) {
              void draftRepo.deleteEntryDraft(draftId).catch(() => {})
            }
          }
          setDiscardPromptOpen(false)
          onClose()
        }}
        onKeepEditing={() => setDiscardPromptOpen(false)}
      />

      {!readOnly && (
        <MakeEntryFromSpanDialog
          req={makeEntrySpanReq}
          date={date}
          allTrinkets={allTrinkets}
          entriesOnDate={entriesOnDate}
          qubitsByTrinket={qubitsByTrinket}
          selectedTrinketId={makeSpanTrinketId}
          selectedTextQubitId={makeSpanTextQubitId}
          labelText={makeSpanLabelText}
          onChangeTrinketId={setMakeSpanTrinketId}
          onChangeTextQubitId={setMakeSpanTextQubitId}
          onChangeLabelText={setMakeSpanLabelText}
          onClose={() => setMakeEntrySpanReq(null)}
          onConfirmOpenEntry={({ trinketId: chosenTrId, initialLabelText: prefillLbl, initialAnswers: prefillAns }) => {
            if (!makeEntrySpanReq) return
            setNestedMakeEntryReq({
              sourcePath: makeEntrySpanReq.path,
              sourceType: makeEntrySpanReq.sourceType,
              sourceKey: makeEntrySpanReq.sourceKey,
              range: makeEntrySpanReq.range,
              trinketId: chosenTrId,
              initialLabelText: prefillLbl,
              initialAnswers: prefillAns,
            })
            setMakeEntrySpanReq(null)
          }}
        />
      )}
    </div>

    {nestedMakeEntryReq && !readOnly && (
      <div className="relative z-[95]">
        <EntryModal
          isOpen
          date={date}
          trinketId={nestedMakeEntryReq.trinketId}
          initialLabelText={nestedMakeEntryReq.initialLabelText}
          initialAnswers={nestedMakeEntryReq.initialAnswers}
          showWhenCtx={showWhenCtx}
          onClose={() => setNestedMakeEntryReq(null)}
          onSavedEntry={(createdId) => {
            void new EntryRepository().getEntryById(createdId).then((ent) => {
              if (ent) {
                setEntriesById((prev) => new Map(prev).set(ent.id, ent))
                setEntriesOnDate((prev) => [...prev, ent])
              }
            })
            patchNode(nestedMakeEntryReq.sourcePath, (n) => ({
              ...n,
              linksToAdd: [
                ...n.linksToAdd,
                {
                  targetEntryId: createdId,
                  sourceType: nestedMakeEntryReq.sourceType,
                  sourceId: nestedMakeEntryReq.sourceKey,
                  range: {
                    start: nestedMakeEntryReq.range.start,
                    end: nestedMakeEntryReq.range.end,
                  },
                  quote: nestedMakeEntryReq.range.quote,
                },
              ],
            }))
          }}
          onSaved={(msg) => onSaved?.(msg)}
          onOpenLinkedEntry={onOpenLinkedEntry}
          onOpenCapture={onOpenCapture}
        />
      </div>
    )}
    </>
  )
}
