import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Bookmark, ChevronLeft, ChevronRight, Plus, RotateCcw, Trash2 } from 'lucide-react'
import {
  AnswerRepository,
  DraftRepository,
  EntryRepository,
  LibraryRepository,
  StudioRepository,
} from '../../data/repositories'
import type {
  Answer,
  AnswerValue,
  Entry,
  Item,
  Jar,
  JarFormDraftEntry,
  Qubit,
  Trinket,
} from '../../data/types'
import { generateUUIDv7 } from '../../core/ids'
import { validateEntryFields } from '../../core/entryValidation'
import { ensureQotdAutofillItemPersisted, pickAndApplyQotdForDate } from '../../core/qotdEntryHelper'
import { isQubitVisible, isTrinketVisible, type ShowWhenContext } from '../../core/showWhen'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { getQubitBentoSpanClass } from '../../core/bentoSpans'
import { buildDisplayQubitItems } from '../../core/choiceGroup'
import { QubitField } from '../widgets/QubitField'
import { ChoiceGroupWidget } from '../widgets/ChoiceGroupWidget'
import { ScaleWidget } from '../widgets/ScaleWidget'
import { SearchableLibrarySelect } from '../widgets/SearchableLibrarySelect'

export interface JarFormViewHandle {
  isDirty: boolean
  saveJar: () => Promise<boolean>
  saveDraft: () => Promise<boolean>
  discardDraft: () => Promise<void>
}

interface JarFormViewProps {
  jar: Jar
  date: string
  readOnly?: boolean
  showWhenCtx: ShowWhenContext
  onDirtyChange: (dirty: boolean) => void
  handleRef: React.MutableRefObject<JarFormViewHandle | null>
  onSaved?: (msg: string) => void
  onDraftSaved?: (msg: string) => void
}

function isInteractiveSwipeTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  return Boolean(
    target.closest('input, textarea, select, button, a, [role="button"], [data-no-card-swipe]')
  )
}

function isDraftCardUntouched(card: JarFormDraftEntry, trinket: Trinket): boolean {
  const hasAnyAnswer = Object.values(card.answers).some(
    (v) => v !== undefined && v !== null && v !== '' && !(Array.isArray(v) && v.length === 0)
  )
  const hasLabel =
    trinket.label.mode !== 'auto' &&
    Boolean(
      card.label &&
        (('text' in card.label && card.label.text.trim()) ||
          ('itemId' in card.label && card.label.itemId))
    )
  const hasRating = typeof card.rating === 'number'
  return !hasAnyAnswer && !hasLabel && !hasRating && !card.starred
}

interface DraftConflictItem {
  cardLocalId: string
  trinketTitle: string
  liveEntry: Entry
  liveAnswers: Record<string, AnswerValue>
  draftCard: JarFormDraftEntry
}

function getLiveEntriesForFormTrinket(dayEntries: Entry[], trinket: Trinket): Entry[] {
  // Non-repeating trinkets have at most one live entry per date regardless of nesting (`parentEntryId`)
  if (!trinket.repeats) {
    return dayEntries.filter((e) => !e.deletedAt && e.trinketId === trinket.id)
  }
  return dayEntries.filter((e) => !e.deletedAt && e.trinketId === trinket.id && !e.parentEntryId)
}

export const JarFormView: React.FC<JarFormViewProps> = ({
  jar,
  date,
  readOnly = false,
  showWhenCtx,
  onDirtyChange,
  handleRef,
  onSaved,
  onDraftSaved,
}) => {
  const [trinkets, setTrinkets] = useState<Trinket[]>([])
  const [qubitsByTrinket, setQubitsByTrinket] = useState<Map<string, Qubit[]>>(new Map())
  const [itemsById, setItemsById] = useState<Map<string, Item>>(new Map())
  const [draftEntries, setDraftEntries] = useState<JarFormDraftEntry[]>([])
  const [activeCardByTrinket, setActiveCardByTrinket] = useState<Record<string, number>>({})
  const [restoredFromCrashDraft, setRestoredFromCrashDraft] = useState(false)
  const [isDirty, setIsDirty] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const [validationError, setValidationError] = useState<string | null>(null)
  const [pulsingKey, setPulsingKey] = useState<string | null>(null)
  const [conflictPrompt, setConflictPrompt] = useState<DraftConflictItem[] | null>(null)

  const [dragState, setDragState] = useState<{
    trinketId: string
    offsetPx: number
  } | null>(null)
  const swipeRef = useRef<{
    trinketId: string
    startX: number
    startY: number
    cardCount: number
    activeIdx: number
    lockedAxis: 'x' | 'y' | null
  } | null>(null)
  const pulseTimerRef = useRef<number | null>(null)
  const jarRef = useRef(jar)
  jarRef.current = jar
  const hasSavedInboxDraftRef = useRef(false)
  const savedBaselineEntriesRef = useRef<JarFormDraftEntry[] | null>(null)
  const stagedQotdItemsRef = useRef<Map<string, { libraryId: string; item: Item }>>(new Map())
  const needsAutoDraftSaveRef = useRef(false)

  const clearPulse = useCallback(() => {
    setPulsingKey(null)
    setValidationError(null)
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
    setValidationError(message)
    pulseTimerRef.current = window.setTimeout(() => {
      setPulsingKey(null)
      pulseTimerRef.current = null
    }, 2400)
  }, [])

  const markDirty = useCallback(
    (nextDirty: boolean) => {
      setIsDirty(nextDirty)
      onDirtyChange(nextDirty)
    },
    [onDirtyChange]
  )

  const loadForm = useCallback(async () => {
    const studioRepo = new StudioRepository()
    const entryRepo = new EntryRepository()
    const answerRepo = new AnswerRepository()
    const libRepo = new LibraryRepository()
    const draftRepo = new DraftRepository()

    const [rawTrinkets, allQubits, dayEntries, dayAnswers, allItems, existingDraft] =
      await Promise.all([
        studioRepo.getTrinkets(jar.id),
        studioRepo.getQubits(),
        entryRepo.getEntriesForDate(date),
        answerRepo.getAnswersForDate(date),
        libRepo.getAllItems(),
        draftRepo.getDraft(jar.id, date),
      ])

    const visibleTrinkets = rawTrinkets.filter((t) =>
      isTrinketVisible(t, jarRef.current, showWhenCtx)
    )
    setTrinkets(visibleTrinkets)

    const qMap = new Map<string, Qubit[]>()
    for (const q of allQubits) {
      qMap.set(q.trinketId, [...(qMap.get(q.trinketId) ?? []), q])
    }
    setQubitsByTrinket(qMap)
    const itemsMap = new Map(allItems.map((i) => [i.id, i]))
    setItemsById(itemsMap)

    const answerByEntry = new Map<string, Record<string, AnswerValue>>()
    for (const ans of dayAnswers as Answer[]) {
      const rec = answerByEntry.get(ans.entryId) ?? {}
      rec[ans.qubitId] = ans.value
      answerByEntry.set(ans.entryId, rec)
    }

    const visibleTrinketById = new Map(visibleTrinkets.map((t) => [t.id, t]))
    const dayEntryById = new Map(
      (dayEntries as Entry[]).filter((e) => !e.deletedAt).map((e) => [e.id, e])
    )

    if (existingDraft && existingDraft.entries.length > 0 && !readOnly) {
      hasSavedInboxDraftRef.current = Boolean(existingDraft.savedAsDraft)
      savedBaselineEntriesRef.current = existingDraft.savedAsDraft
        ? (existingDraft.savedBaselineEntries ?? existingDraft.entries)
        : null
      const reconciled: JarFormDraftEntry[] = []
      const seenEntryIds = new Set<string>()
      const coveredTrinkets = new Set<string>()

      for (const draftItem of existingDraft.entries) {
        const trinket = visibleTrinketById.get(draftItem.trinketId)
        if (!trinket) {
          reconciled.push(draftItem)
          continue
        }

        if (draftItem.entryId) {
          const liveEntry = dayEntryById.get(draftItem.entryId)
          if (!liveEntry) {
            continue
          }
          seenEntryIds.add(liveEntry.id)
          coveredTrinkets.add(trinket.id)
          const loadedAt = draftItem.loadedUpdatedAt ?? existingDraft.updatedAt
          // Keep user's edits if untouched card vs changed externally; only auto-refresh if draft untouched
          if (liveEntry.updatedAt > loadedAt && !draftItem.deleted && isDraftCardUntouched(draftItem, trinket)) {
            reconciled.push({
              localId: liveEntry.id,
              entryId: liveEntry.id,
              trinketId: trinket.id,
              parentEntryId: liveEntry.parentEntryId,
              label: liveEntry.label,
              labelMeta: liveEntry.labelMeta,
              rating: liveEntry.rating,
              starred: liveEntry.starred,
              answers: { ...(answerByEntry.get(liveEntry.id) ?? {}) },
              loadedUpdatedAt: liveEntry.updatedAt,
            })
          } else {
            reconciled.push({
              ...draftItem,
              loadedUpdatedAt: draftItem.loadedUpdatedAt ?? existingDraft.updatedAt,
            })
          }
        } else if (!trinket.repeats) {
          const liveList = getLiveEntriesForFormTrinket(dayEntries as Entry[], trinket)
          const liveEntry = liveList[0]
          if (liveEntry && !seenEntryIds.has(liveEntry.id) && isDraftCardUntouched(draftItem, trinket)) {
            seenEntryIds.add(liveEntry.id)
            coveredTrinkets.add(trinket.id)
            reconciled.push({
              localId: liveEntry.id,
              entryId: liveEntry.id,
              trinketId: trinket.id,
              parentEntryId: liveEntry.parentEntryId,
              label: liveEntry.label,
              labelMeta: liveEntry.labelMeta,
              rating: liveEntry.rating,
              starred: liveEntry.starred,
              answers: { ...(answerByEntry.get(liveEntry.id) ?? {}) },
              loadedUpdatedAt: liveEntry.updatedAt,
            })
          } else {
            coveredTrinkets.add(trinket.id)
            reconciled.push(draftItem)
          }
        } else {
          coveredTrinkets.add(trinket.id)
          reconciled.push(draftItem)
        }
      }

      // Append any visible saved entries created after the draft or missing from draft
      for (const t of visibleTrinkets) {
        const savedList = getLiveEntriesForFormTrinket(dayEntries as Entry[], t)
        for (const e of savedList) {
          if (!seenEntryIds.has(e.id)) {
            // If an unlinked untouched non-repeating card was added above? Already handled; bind if needed
            const existingUnlinkedIdx = !t.repeats
              ? reconciled.findIndex((c) => c.trinketId === t.id && !c.entryId)
              : -1
            if (existingUnlinkedIdx >= 0 && isDraftCardUntouched(reconciled[existingUnlinkedIdx], t)) {
              reconciled[existingUnlinkedIdx] = {
                localId: e.id,
                entryId: e.id,
                trinketId: t.id,
                parentEntryId: e.parentEntryId,
                label: e.label,
                labelMeta: e.labelMeta,
                rating: e.rating,
                starred: e.starred,
                answers: { ...(answerByEntry.get(e.id) ?? {}) },
                loadedUpdatedAt: e.updatedAt,
              }
              seenEntryIds.add(e.id)
              coveredTrinkets.add(t.id)
              continue
            }
            seenEntryIds.add(e.id)
            coveredTrinkets.add(t.id)
            if (existingUnlinkedIdx < 0 || t.repeats) {
              reconciled.push({
                localId: e.id,
                entryId: e.id,
                trinketId: t.id,
                parentEntryId: e.parentEntryId,
                label: e.label,
                labelMeta: e.labelMeta,
                rating: e.rating,
                starred: e.starred,
                answers: { ...(answerByEntry.get(e.id) ?? {}) },
                loadedUpdatedAt: e.updatedAt,
              })
            }
          }
        }
        if (!coveredTrinkets.has(t.id)) {
          reconciled.push({
            localId: generateUUIDv7(),
            trinketId: t.id,
            answers: {},
          })
        }
      }

      setDraftEntries(reconciled)
      setRestoredFromCrashDraft(true)
      markDirty(!existingDraft.savedAsDraft)
      return
    }

    const built: JarFormDraftEntry[] = []
    for (const t of visibleTrinkets) {
      const savedList = getLiveEntriesForFormTrinket(dayEntries as Entry[], t)
      if (savedList.length > 0) {
        for (const e of savedList) {
            built.push({
              localId: e.id,
              entryId: e.id,
              trinketId: t.id,
              parentEntryId: e.parentEntryId,
              label: e.label,
              labelMeta: e.labelMeta,
              rating: e.rating,
              starred: e.starred,
              answers: { ...(answerByEntry.get(e.id) ?? {}) },
              loadedUpdatedAt: e.updatedAt,
            })
          }
        } else if (t.label.mode === 'auto' && t.label.source === 'qotd') {
          const picked = await pickAndApplyQotdForDate({
            date,
            trinket: t,
            rerollCount: 0,
            qubits: qMap.get(t.id) ?? [],
            itemsById: itemsMap,
            persistNewItem: false,
          })
          const initAns: Record<string, AnswerValue> = {}
          if (picked.autofillItem && picked.autofillQubitId) {
            itemsMap.set(picked.autofillItem.id, picked.autofillItem)
            setItemsById(new Map(itemsMap))
            if (picked.stagedNewItem) {
              stagedQotdItemsRef.current.set(picked.autofillItem.id, {
                libraryId: picked.autofillItem.libraryId,
                item: picked.autofillItem,
              })
            }
            initAns[picked.autofillQubitId] = picked.autofillItem.id
          }
          built.push({
            localId: generateUUIDv7(),
            trinketId: t.id,
            label: { text: picked.labelText },
            labelMeta: picked.labelMeta,
            answers: initAns,
          })
        } else {
          built.push({
            localId: generateUUIDv7(),
            trinketId: t.id,
            answers: {},
          })
        }
    }

    hasSavedInboxDraftRef.current = false
    savedBaselineEntriesRef.current = null
    setDraftEntries(built)
    setRestoredFromCrashDraft(false)
    markDirty(false)
  }, [jar.id, date, readOnly, showWhenCtx, markDirty])

  useEffect(() => {
    needsAutoDraftSaveRef.current = false
    void loadForm()
  }, [loadForm])

  useEffect(() => {
    if (readOnly || !needsAutoDraftSaveRef.current) return
    needsAutoDraftSaveRef.current = false
    void new DraftRepository()
      .saveDraft(jar.id, date, draftEntries, {
        savedAsDraft: hasSavedInboxDraftRef.current,
        savedBaselineEntries: savedBaselineEntriesRef.current ?? undefined,
      })
      .catch(() => {})
  }, [draftEntries, jar.id, date, readOnly])

  const updateEntriesAndAutoSaveDraft = useCallback(
    (updater: (prev: JarFormDraftEntry[]) => JarFormDraftEntry[]) => {
      if (readOnly) return
      clearPulse()
      needsAutoDraftSaveRef.current = true
      setDraftEntries((prev) => updater(prev))
      markDirty(true)
    },
    [readOnly, markDirty, clearPulse]
  )

  const commitValidatedEntries = useCallback(
    async (entriesToCommit: JarFormDraftEntry[]): Promise<boolean> => {
      for (const t of trinkets) {
        const cards = entriesToCommit.filter((c) => c.trinketId === t.id && !c.deleted)
        const trQubits = qubitsByTrinket.get(t.id) ?? []

        for (let idx = 0; idx < cards.length; idx++) {
          const card = cards[idx]
          const visibleQubits = trQubits.filter((q) =>
            isQubitVisible(q, {
              ...showWhenCtx,
              answers: Object.entries(card.answers).map(([qId, val]) => ({
                id: qId,
                entryId: card.entryId ?? card.localId,
                trinketId: t.id,
                qubitId: qId,
                date,
                value: val,
                createdAt: 0,
                updatedAt: 0,
              })),
            })
          )

          const issue = validateEntryFields({
            trinket: t,
            visibleQubits,
            label: card.label,
            rating: card.rating,
            answers: card.answers,
          })

          if (issue) {
            setActiveCardByTrinket((prev) =>
              prev[t.id] === idx ? prev : { ...prev, [t.id]: idx }
            )
            const suffix =
              issue.fieldKind === 'qubit' && issue.qubitId
                ? `qubit:${issue.qubitId}`
                : issue.fieldKind
            const targetKey = `${card.localId}:${suffix}`
            triggerPulse(targetKey, issue.message)

            const scrollFn = () => {
              const el = document.getElementById(`jar-form-${targetKey}`)
              el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
            }
            window.requestAnimationFrame(() => window.setTimeout(scrollFn, 40))
            return false
          }
        }
      }

      // Persist any staged QOTD Theme items only when the Jar form is actually saved
      const persistedEntries: JarFormDraftEntry[] = []
      const itemIdReplacement = new Map<string, string>()
      for (const entryCard of entriesToCommit) {
        if (entryCard.deleted) {
          persistedEntries.push(entryCard)
          continue
        }
        let nextAnswers = entryCard.answers
        let answersMutated = false
        for (const [qId, val] of Object.entries(entryCard.answers)) {
          if (typeof val !== 'string') continue
          const staged = stagedQotdItemsRef.current.get(val)
          if (!staged) continue
          let persistedId = itemIdReplacement.get(val)
          if (!persistedId) {
            const created = await ensureQotdAutofillItemPersisted({
              libraryId: staged.libraryId,
              item: staged.item,
              date,
            })
            persistedId = created.id
            itemIdReplacement.set(val, persistedId)
          }
          if (!answersMutated) {
            nextAnswers = { ...entryCard.answers }
            answersMutated = true
          }
          nextAnswers[qId] = persistedId
        }
        persistedEntries.push(answersMutated ? { ...entryCard, answers: nextAnswers } : entryCard)
      }

      await new DraftRepository().saveJarFormDraftAtomic(jar.id, date, persistedEntries)
      stagedQotdItemsRef.current.clear()
      hasSavedInboxDraftRef.current = false
      savedBaselineEntriesRef.current = null
      needsAutoDraftSaveRef.current = false
      clearPulse()
      markDirty(false)
      setRestoredFromCrashDraft(false)
      setConflictPrompt(null)
      setStatusMsg(`Saved ${jar.title}.`)
      onSaved?.(`Saved ${jar.title}.`)
      await loadForm()
      return true
    },
    [
      trinkets,
      qubitsByTrinket,
      showWhenCtx,
      date,
      jar.id,
      jar.title,
      triggerPulse,
      clearPulse,
      markDirty,
      onSaved,
      loadForm,
    ]
  )

  const handleSaveJar = useCallback(async (): Promise<boolean> => {
    if (readOnly) return false

    // Check for external updates or newly-created live non-repeating entries before committing (A2 / A.5)
    const [latestEntries, latestAnswers] = await Promise.all([
      new EntryRepository().getEntriesForDate(date),
      new AnswerRepository().getAnswersForDate(date),
    ])
    const liveById = new Map(latestEntries.filter((e) => !e.deletedAt).map((e) => [e.id, e]))
    const liveAnsByEntry = new Map<string, Record<string, AnswerValue>>()
    for (const ans of latestAnswers) {
      const rec = liveAnsByEntry.get(ans.entryId) ?? {}
      rec[ans.qubitId] = ans.value
      liveAnsByEntry.set(ans.entryId, rec)
    }

    const trinketById = new Map(trinkets.map((t) => [t.id, t]))
    const nextDraft = [...draftEntries]
    const conflicts: DraftConflictItem[] = []

    for (let i = 0; i < nextDraft.length; i++) {
      const card = nextDraft[i]
      if (card.deleted) continue
      const trinket = trinketById.get(card.trinketId)
      if (!trinket) continue

      if (card.entryId) {
        const live = liveById.get(card.entryId)
        if (live && card.loadedUpdatedAt !== undefined && live.updatedAt > card.loadedUpdatedAt) {
          conflicts.push({
            cardLocalId: card.localId,
            trinketTitle: trinket.title,
            liveEntry: live,
            liveAnswers: liveAnsByEntry.get(live.id) ?? {},
            draftCard: card,
          })
        }
      } else if (!trinket.repeats) {
        const live = getLiveEntriesForFormTrinket(latestEntries, trinket)[0]
        if (live) {
          if (isDraftCardUntouched(card, trinket)) {
            nextDraft[i] = {
              localId: live.id,
              entryId: live.id,
              trinketId: trinket.id,
              parentEntryId: live.parentEntryId,
              label: live.label,
              labelMeta: live.labelMeta,
              rating: live.rating,
              starred: live.starred,
              answers: { ...(liveAnsByEntry.get(live.id) ?? {}) },
              loadedUpdatedAt: live.updatedAt,
            }
          } else {
            conflicts.push({
              cardLocalId: card.localId,
              trinketTitle: trinket.title,
              liveEntry: live,
              liveAnswers: liveAnsByEntry.get(live.id) ?? {},
              draftCard: card,
            })
          }
        }
      }
    }

    if (conflicts.length > 0) {
      setDraftEntries(nextDraft)
      setConflictPrompt(conflicts)
      return false
    }

    return commitValidatedEntries(nextDraft)
  }, [readOnly, date, trinkets, draftEntries, commitValidatedEntries])

  const resolveConflictChoice = async (choice: 'keep_mine' | 'use_saved') => {
    if (!conflictPrompt) return
    const conflictByLocalId = new Map(conflictPrompt.map((c) => [c.cardLocalId, c]))
    const resolved = draftEntries.map((card) => {
      const conf = conflictByLocalId.get(card.localId)
      if (!conf) return card
      if (choice === 'keep_mine') {
        return {
          ...card,
          entryId: conf.liveEntry.id,
          parentEntryId: conf.liveEntry.parentEntryId ?? card.parentEntryId,
          loadedUpdatedAt: conf.liveEntry.updatedAt,
        }
      }
      return {
        localId: conf.liveEntry.id,
        entryId: conf.liveEntry.id,
        trinketId: conf.liveEntry.trinketId,
        parentEntryId: conf.liveEntry.parentEntryId,
        label: conf.liveEntry.label,
        labelMeta: conf.liveEntry.labelMeta,
        rating: conf.liveEntry.rating,
        starred: conf.liveEntry.starred,
        answers: { ...conf.liveAnswers },
        loadedUpdatedAt: conf.liveEntry.updatedAt,
      }
    })
    setDraftEntries(resolved)
    setConflictPrompt(null)
    await commitValidatedEntries(resolved)
  }

  const handleSaveDraft = useCallback(async (): Promise<boolean> => {
    if (readOnly) return false
    needsAutoDraftSaveRef.current = false
    hasSavedInboxDraftRef.current = true
    savedBaselineEntriesRef.current = draftEntries
    await new DraftRepository().saveDraft(jar.id, date, draftEntries, { savedAsDraft: true })
    clearPulse()
    markDirty(false)
    setRestoredFromCrashDraft(false)
    onDraftSaved?.('Draft saved to Inbox')
    return true
  }, [readOnly, jar.id, date, draftEntries, clearPulse, markDirty, onDraftSaved])

  const handleDiscardDraft = useCallback(async () => {
    needsAutoDraftSaveRef.current = false
    const draftRepo = new DraftRepository()
    if (hasSavedInboxDraftRef.current && savedBaselineEntriesRef.current) {
      await draftRepo.saveDraft(jar.id, date, savedBaselineEntriesRef.current, {
        savedAsDraft: true,
      })
    } else {
      await draftRepo.deleteDraft(jar.id, date)
    }
    clearPulse()
    setRestoredFromCrashDraft(false)
    markDirty(false)
    await loadForm()
  }, [jar.id, date, markDirty, loadForm, clearPulse])

  useEffect(() => {
    handleRef.current = {
      isDirty,
      saveJar: handleSaveJar,
      saveDraft: handleSaveDraft,
      discardDraft: handleDiscardDraft,
    }
  }, [handleRef, isDirty, handleSaveJar, handleSaveDraft, handleDiscardDraft])

  const patchCard = (localId: string, patch: Partial<JarFormDraftEntry>) => {
    updateEntriesAndAutoSaveDraft((prev) =>
      prev.map((c) => (c.localId === localId ? { ...c, ...patch } : c))
    )
  }

  return (
    <div className="space-y-4 pb-6">
      {restoredFromCrashDraft && (
        <div className="rounded-2xl border border-[var(--color-accent)] bg-[var(--color-surface)] p-3 flex items-center justify-between gap-2 text-xs">
          <span className="text-[var(--color-ink)] font-semibold">
            Restored unsaved draft from earlier session.
          </span>
          <button
            type="button"
            onClick={() => void handleDiscardDraft()}
            className="px-2.5 py-1 rounded-lg border border-[var(--color-line)] text-[11px] font-semibold text-[var(--color-ink-soft)]"
          >
            Discard draft
          </button>
        </div>
      )}

      {validationError && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--color-danger)]/50 bg-[var(--color-danger)]/10 px-3 py-2 text-xs font-semibold text-[var(--color-danger)]"
        >
          {validationError}
        </div>
      )}

      {statusMsg && !validationError && (
        <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-ink)]">
          {statusMsg}
        </div>
      )}

      {trinkets.length === 0 ? (
        <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 text-center text-xs text-[var(--color-ink-soft)]">
          No visible trinkets in this jar today.
        </div>
      ) : (
        trinkets.map((trinket) => {
          const cards = draftEntries.filter((c) => c.trinketId === trinket.id && !c.deleted)
          const rawIdx = activeCardByTrinket[trinket.id] ?? 0
          const activeIdx = cards.length > 0 ? Math.min(rawIdx, cards.length - 1) : 0
          const trQubits = qubitsByTrinket.get(trinket.id) ?? []

          const addRepeatCard = () => {
            if (!trinket.repeats || readOnly) return
            const fresh: JarFormDraftEntry = {
              localId: generateUUIDv7(),
              trinketId: trinket.id,
              answers: {},
            }
            updateEntriesAndAutoSaveDraft((prev) => [...prev, fresh])
            setActiveCardByTrinket((prev) => ({
              ...prev,
              [trinket.id]: cards.length,
            }))
          }

          const trLabel = trinket.label
          const libItemsForLabel =
            trLabel.mode === 'library'
              ? Array.from(itemsById.values()).filter(
                  (it) => it.libraryId === trLabel.libraryId && !it.retired && !it.deletedAt
                )
              : []

          const currentDragOffset =
            dragState?.trinketId === trinket.id ? dragState.offsetPx : 0

          return (
            <section key={trinket.id} className="space-y-2">
              {/* Trinket Title & Repeating Controls Anchored ABOVE the Swipable Cards */}
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="min-w-0 flex items-baseline gap-2">
                  <h3 className="text-sm font-bold text-[var(--color-ink)] break-words whitespace-normal">
                    {trinket.title}
                  </h3>
                  {trinket.repeats && cards.length > 1 && (
                    <span className="text-[10px] font-semibold text-[var(--color-ink-soft)] shrink-0">
                      Entry {activeIdx + 1} of {cards.length}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1 shrink-0">
                  {trinket.repeats && cards.length > 1 && (
                    <>
                      <button
                        type="button"
                        data-icon-id="jar_prev"
                        disabled={activeIdx === 0}
                        aria-label={`Previous ${trinket.title}`}
                        onClick={() =>
                          setActiveCardByTrinket((prev) => ({
                            ...prev,
                            [trinket.id]: Math.max(0, activeIdx - 1),
                          }))
                        }
                        className="p-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] disabled:opacity-35"
                      >
                        <ChevronLeft size={13} />
                      </button>
                      <button
                        type="button"
                        data-icon-id="jar_next"
                        disabled={activeIdx >= cards.length - 1}
                        aria-label={`Next ${trinket.title}`}
                        onClick={() =>
                          setActiveCardByTrinket((prev) => ({
                            ...prev,
                            [trinket.id]: Math.min(cards.length - 1, activeIdx + 1),
                          }))
                        }
                        className="p-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] disabled:opacity-35"
                      >
                        <ChevronRight size={13} />
                      </button>
                    </>
                  )}
                  {trinket.repeats && !readOnly && cards.length === 1 && (
                    <button
                      type="button"
                      data-icon-id="form_add_section"
                      aria-label="Add another entry"
                      onClick={addRepeatCard}
                      className="p-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                    >
                      <Plus size={12} />
                    </button>
                  )}
                  {trinket.repeats && !readOnly && cards.length > 1 && (
                    <button
                      type="button"
                      onClick={addRepeatCard}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-ink)]"
                    >
                      <Plus size={12} />
                      <span>Add</span>
                    </button>
                  )}
                  {trinket.repeats && !readOnly && cards.length === 0 && (
                    <button
                      type="button"
                      data-icon-id="form_add_section"
                      aria-label="Add another entry"
                      onClick={addRepeatCard}
                      className="p-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                    >
                      <Plus size={12} />
                    </button>
                  )}
                </div>
              </div>

              {/* Horizontally Sliding Cards Viewport */}
              {cards.length > 0 && (
                <div
                  className="overflow-hidden rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)]"
                  onTouchStart={(e) => {
                    if (!trinket.repeats || cards.length <= 1 || e.touches.length !== 1) return
                    if (isInteractiveSwipeTarget(e.target)) return
                    swipeRef.current = {
                      trinketId: trinket.id,
                      startX: e.touches[0].clientX,
                      startY: e.touches[0].clientY,
                      cardCount: cards.length,
                      activeIdx,
                      lockedAxis: null,
                    }
                  }}
                  onTouchMove={(e) => {
                    const st = swipeRef.current
                    if (!st || st.trinketId !== trinket.id || e.touches.length !== 1) return
                    const dx = e.touches[0].clientX - st.startX
                    const dy = e.touches[0].clientY - st.startY
                    if (!st.lockedAxis) {
                      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
                      st.lockedAxis = Math.abs(dx) > Math.abs(dy) * 1.15 ? 'x' : 'y'
                    }
                    if (st.lockedAxis === 'x') {
                      const atLeftEdge = st.activeIdx === 0 && dx > 0
                      const atRightEdge = st.activeIdx >= st.cardCount - 1 && dx < 0
                      const clamped = atLeftEdge || atRightEdge ? dx * 0.28 : dx
                      setDragState({ trinketId: trinket.id, offsetPx: clamped })
                    }
                  }}
                  onTouchEnd={(e) => {
                    const st = swipeRef.current
                    swipeRef.current = null
                    setDragState(null)
                    if (!st || st.trinketId !== trinket.id || st.lockedAxis !== 'x') return
                    if (e.changedTouches.length === 0) return
                    const dx = e.changedTouches[0].clientX - st.startX
                    if (dx < -45 && st.activeIdx < st.cardCount - 1) {
                      setActiveCardByTrinket((prev) => ({
                        ...prev,
                        [trinket.id]: st.activeIdx + 1,
                      }))
                    } else if (dx > 45 && st.activeIdx > 0) {
                      setActiveCardByTrinket((prev) => ({
                        ...prev,
                        [trinket.id]: st.activeIdx - 1,
                      }))
                    }
                  }}
                  onTouchCancel={() => {
                    swipeRef.current = null
                    setDragState(null)
                  }}
                >
                  <div
                    className={`flex ${
                      dragState?.trinketId === trinket.id
                        ? 'transition-none'
                        : 'transition-transform duration-300 ease-out'
                    }`}
                    style={{
                      transform: `translateX(calc(-${activeIdx * 100}% + ${currentDragOffset}px))`,
                    }}
                  >
                    {cards.map((card) => {
                      const visibleQubits = trQubits.filter((q) =>
                        isQubitVisible(q, {
                          ...showWhenCtx,
                          answers: Object.entries(card.answers).map(([qId, val]) => ({
                            id: qId,
                            entryId: card.entryId ?? card.localId,
                            trinketId: trinket.id,
                            qubitId: qId,
                            date,
                            value: val,
                            createdAt: 0,
                            updatedAt: 0,
                          })),
                        })
                      )

                      const labelTargetKey = `${card.localId}:label`
                      const ratingTargetKey = `${card.localId}:rating`

                      return (
                        <div
                          key={card.localId}
                          className="w-full shrink-0 p-4 space-y-3"
                        >
                          {/* Card quick controls (Star & Delete) */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                data-icon-id="entry_star"
                                disabled={readOnly}
                                onClick={() => patchCard(card.localId, { starred: !card.starred })}
                                aria-label={getIconAriaLabel('entry_star', {
                                  active: Boolean(card.starred),
                                })}
                                className={`p-1.5 rounded-lg border ${
                                  card.starred
                                    ? 'border-[var(--color-accent)] text-[var(--color-accent)]'
                                    : 'border-[var(--color-line)] text-[var(--color-ink-soft)]'
                                }`}
                              >
                                <Bookmark
                                  size={13}
                                  className={card.starred ? 'fill-[var(--color-accent)]' : ''}
                                />
                              </button>
                            </div>

                            {!readOnly && (card.entryId || cards.length > 1) && (
                              <button
                                type="button"
                                data-icon-id="entry_delete"
                                aria-label={getIconAriaLabel('entry_delete')}
                                onClick={() => {
                                  if (card.entryId) {
                                    patchCard(card.localId, { deleted: true })
                                  } else {
                                    updateEntriesAndAutoSaveDraft((prev) =>
                                      prev.filter((c) => c.localId !== card.localId)
                                    )
                                  }
                                }}
                                className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)]"
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>

                              {trinket.label.mode === 'text' && (
                                <div id={`jar-form-${labelTargetKey}`} className="pt-0.5 pb-1">
                                  <input
                                    type="text"
                                    disabled={readOnly}
                                    value={card.label && 'text' in card.label ? card.label.text : ''}
                                    placeholder={`Untitled ${trinket.title.toLowerCase()}...`}
                                    onChange={(e) =>
                                      patchCard(card.localId, {
                                        label:
                                          e.target.value.length > 0
                                            ? { text: e.target.value }
                                            : undefined,
                                      })
                                    }
                                    className={`w-full border-0 border-b-2 focus:border-[var(--color-accent)] focus:outline-none bg-transparent px-0 py-1 text-base font-bold text-[var(--color-ink)] placeholder:font-semibold placeholder:text-[var(--color-ink-soft)]/55 ${
                                      pulsingKey === labelTargetKey
                                        ? 'border-[var(--color-danger)] core-label-nudge'
                                        : 'border-[var(--color-line)]'
                                    }`}
                                  />
                                </div>
                              )}

                              {trLabel.mode === 'auto' && trLabel.source === 'qotd' && (
                                <div className="rounded-xl border border-[var(--color-accent)]/35 bg-[var(--color-accent)]/8 p-2.5 flex items-start justify-between gap-2">
                                  <p className="text-xs font-bold text-[var(--color-ink)] break-words whitespace-normal">
                                    {card.label && 'text' in card.label ? card.label.text : 'Question of the Day'}
                                  </p>
                                  {!readOnly && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        void pickAndApplyQotdForDate({
                                          date,
                                          trinket,
                                          rerollCount: (card.labelMeta?.rerolls ?? 0) + 1,
                                          qubits: qubitsByTrinket.get(trinket.id) ?? [],
                                          itemsById,
                                          excludeEntryId: card.entryId,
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
                                          patchCard(card.localId, {
                                            label: { text: picked.labelText },
                                            labelMeta: picked.labelMeta,
                                            answers:
                                              picked.autofillQubitId && picked.autofillItem
                                                ? { ...card.answers, [picked.autofillQubitId]: picked.autofillItem.id }
                                                : card.answers,
                                          })
                                        })
                                      }}
                                      className="shrink-0 inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[10px] font-bold text-[var(--color-ink)]"
                                    >
                                      <RotateCcw size={11} />
                                      <span>Re-roll</span>
                                    </button>
                                  )}
                                </div>
                              )}

                              {trLabel.mode === 'library' && (
                                <div id={`jar-form-${labelTargetKey}`} className="pt-0.5 pb-1">
                                  <SearchableLibrarySelect
                                    compact
                                    libraryId={trLabel.libraryId}
                                    items={libItemsForLabel}
                                    entryDate={date}
                                    value={
                                      card.label && 'itemId' in card.label ? card.label.itemId : ''
                                    }
                                    placeholder={`Choose ${trinket.title.toLowerCase()}...`}
                                    ariaLabel={`${trinket.title} label`}
                                    disabled={readOnly}
                                    pulsing={pulsingKey === labelTargetKey}
                                    onChange={(itemId) =>
                                      patchCard(card.localId, {
                                        label: itemId ? { itemId } : undefined,
                                      })
                                    }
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

                              {trinket.rating.mode === 'scale' && (
                                <div id={`jar-form-${ratingTargetKey}`} className="w-fit">
                                  <ScaleWidget
                                    label="Rating"
                                    compact
                                    isCore
                                    isPulsing={pulsingKey === ratingTargetKey}
                                    value={card.rating}
                                    config={{ display: trinket.rating.display }}
                                    disabled={readOnly}
                                    onChange={(val) => patchCard(card.localId, { rating: val })}
                                  />
                                </div>
                              )}

                              <div className="grid grid-cols-6 gap-2 items-stretch">
                                {buildDisplayQubitItems(visibleQubits).map((item) => {
                                  if (item.type === 'choiceGroup') {
                                    const firstOpt = item.options[0]
                                    const gTargetKey = `${card.localId}:qubit:${firstOpt.id}`
                                    return (
                                      <div
                                        key={`choice-${item.groupId}`}
                                        id={`jar-form-${gTargetKey}`}
                                        className="col-span-6 min-w-0"
                                      >
                                        <ChoiceGroupWidget
                                          meta={item.meta}
                                          options={item.options}
                                          answers={card.answers}
                                          disabled={readOnly}
                                          isPulsing={pulsingKey === gTargetKey}
                                          onBatchChange={(updates) => {
                                            const nextAnswers = { ...card.answers }
                                            for (const [qId, val] of Object.entries(updates)) {
                                              if (val === undefined) delete nextAnswers[qId]
                                              else nextAnswers[qId] = val
                                            }
                                            patchCard(card.localId, { answers: nextAnswers })
                                          }}
                                        />
                                      </div>
                                    )
                                  }

                                  const q = item.qubit
                                  const qTargetKey = `${card.localId}:qubit:${q.id}`
                                  return (
                                    <div
                                      key={q.id}
                                      id={`jar-form-${qTargetKey}`}
                                      className={`${getQubitBentoSpanClass(q.kind)} min-w-0`}
                                    >
                                      <QubitField
                                        qubit={q}
                                        compact
                                        date={date}
                                        isPulsing={pulsingKey === qTargetKey}
                                        value={card.answers[q.id]}
                                        itemsById={itemsById}
                                        disabled={readOnly}
                                        onChange={(val) => {
                                          const nextAnswers = { ...card.answers }
                                          if (val === undefined || val === null) {
                                            delete nextAnswers[q.id]
                                          } else {
                                            nextAnswers[q.id] = val
                                          }
                                          patchCard(card.localId, { answers: nextAnswers })
                                        }}
                                      />
                                    </div>
                                  )
                                })}
                              </div>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* Subtle card indicator dots when repeating */}
              {trinket.repeats && cards.length > 1 && (
                <div className="flex items-center justify-center gap-1.5 pt-0.5">
                  {cards.map((c, idx) => (
                    <button
                      key={c.localId}
                      type="button"
                      aria-label={`Jump to ${trinket.title} entry ${idx + 1}`}
                      onClick={() =>
                        setActiveCardByTrinket((prev) => ({
                          ...prev,
                          [trinket.id]: idx,
                        }))
                      }
                      className={`h-1.5 rounded-full transition-all ${
                        idx === activeIdx
                          ? 'w-4 bg-[var(--color-accent)]'
                          : 'w-1.5 bg-[var(--color-line)]'
                      }`}
                    />
                  ))}
                </div>
              )}
            </section>
          )
        })
      )}
      {conflictPrompt && conflictPrompt.length > 0 && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Entry updated outside form"
        >
          <div className="w-full max-w-sm rounded-3xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">
              Updated outside form
            </h3>
            <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
              {conflictPrompt.map((c) => c.trinketTitle).join(', ')} changed elsewhere since this draft started. Keep your version or use the saved one?
            </p>
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => void resolveConflictChoice('keep_mine')}
                className="w-full py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
              >
                Keep my version
              </button>
              <button
                type="button"
                onClick={() => void resolveConflictChoice('use_saved')}
                className="w-full py-2 rounded-xl border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)]"
              >
                Use the saved one
              </button>
              <button
                type="button"
                onClick={() => setConflictPrompt(null)}
                className="w-full py-1.5 rounded-xl border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
