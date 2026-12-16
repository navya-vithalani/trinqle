import React, { useCallback, useEffect, useRef, useState } from 'react'
import { Bookmark, ChevronLeft, ChevronRight, Plus, Trash2 } from 'lucide-react'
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
import { isQubitVisible, isTrinketVisible, type ShowWhenContext } from '../../core/showWhen'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { getQubitBentoSpanClass } from '../../core/bentoSpans'
import { QubitField } from '../widgets/QubitField'
import { ScaleWidget } from '../widgets/ScaleWidget'

export interface JarFormViewHandle {
  isDirty: boolean
  saveJar: () => Promise<void>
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
}

export const JarFormView: React.FC<JarFormViewProps> = ({
  jar,
  date,
  readOnly = false,
  showWhenCtx,
  onDirtyChange,
  handleRef,
  onSaved,
}) => {
  const [trinkets, setTrinkets] = useState<Trinket[]>([])
  const [qubitsByTrinket, setQubitsByTrinket] = useState<Map<string, Qubit[]>>(new Map())
  const [itemsById, setItemsById] = useState<Map<string, Item>>(new Map())
  const [draftEntries, setDraftEntries] = useState<JarFormDraftEntry[]>([])
  const [activeCardByTrinket, setActiveCardByTrinket] = useState<Record<string, number>>({})
  const [restoredFromCrashDraft, setRestoredFromCrashDraft] = useState(false)
  const [isDirty, setIsDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)
  const jarRef = useRef(jar)
  jarRef.current = jar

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
    setItemsById(new Map(allItems.map((i) => [i.id, i])))

    if (existingDraft && existingDraft.entries.length > 0 && !readOnly) {
      setDraftEntries(existingDraft.entries)
      setRestoredFromCrashDraft(true)
      markDirty(true)
      return
    }

    // Build initial cards from saved DB entries (or 1 starter card per visible trinket)
    const answerByEntry = new Map<string, Record<string, AnswerValue>>()
    for (const ans of dayAnswers as Answer[]) {
      const rec = answerByEntry.get(ans.entryId) ?? {}
      rec[ans.qubitId] = ans.value
      answerByEntry.set(ans.entryId, rec)
    }

    const built: JarFormDraftEntry[] = []
    for (const t of visibleTrinkets) {
      const savedList = (dayEntries as Entry[]).filter((e) => e.trinketId === t.id && !e.parentEntryId)
      if (savedList.length > 0) {
        for (const e of savedList) {
          built.push({
            localId: e.id,
            entryId: e.id,
            trinketId: t.id,
            gatedOn: t.gated ? true : undefined,
            label: e.label,
            rating: e.rating,
            starred: e.starred,
            answers: { ...(answerByEntry.get(e.id) ?? {}) },
          })
        }
      } else {
        built.push({
          localId: generateUUIDv7(),
          trinketId: t.id,
          gatedOn: !t.gated,
          answers: {},
        })
      }
    }

    setDraftEntries(built)
    setRestoredFromCrashDraft(false)
    markDirty(false)
  }, [jar.id, date, readOnly, showWhenCtx, markDirty])

  useEffect(() => {
    void loadForm()
  }, [loadForm])

  const updateEntriesAndAutoSaveDraft = useCallback(
    (updater: (prev: JarFormDraftEntry[]) => JarFormDraftEntry[]) => {
      if (readOnly) return
      setDraftEntries((prev) => {
        const next = updater(prev)
        void new DraftRepository().saveDraft(jar.id, date, next)
        return next
      })
      markDirty(true)
    },
    [jar.id, date, readOnly, markDirty]
  )

  const handleSaveJar = useCallback(async () => {
    if (readOnly) return
    setSaving(true)
    try {
      await new DraftRepository().saveJarFormDraftAtomic(jar.id, date, draftEntries)
      markDirty(false)
      setRestoredFromCrashDraft(false)
      setStatusMsg(`Saved ${jar.title}.`)
      onSaved?.(`Saved ${jar.title}.`)
      await loadForm()
    } finally {
      setSaving(false)
    }
  }, [jar.id, jar.title, date, draftEntries, readOnly, markDirty, onSaved, loadForm])

  const handleDiscardDraft = useCallback(async () => {
    await new DraftRepository().deleteDraft(jar.id, date)
    setRestoredFromCrashDraft(false)
    markDirty(false)
    await loadForm()
  }, [jar.id, date, markDirty, loadForm])

  useEffect(() => {
    handleRef.current = {
      isDirty,
      saveJar: handleSaveJar,
      discardDraft: handleDiscardDraft,
    }
  }, [handleRef, isDirty, handleSaveJar, handleDiscardDraft])

  const patchCard = (localId: string, patch: Partial<JarFormDraftEntry>) => {
    updateEntriesAndAutoSaveDraft((prev) =>
      prev.map((c) => (c.localId === localId ? { ...c, ...patch } : c))
    )
  }

  return (
    <div className="space-y-4 pb-8">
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

      {statusMsg && (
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
          const card = cards[activeIdx]
          const trQubits = qubitsByTrinket.get(trinket.id) ?? []

          const addRepeatCard = () => {
            if (!trinket.repeats || readOnly) return
            const fresh: JarFormDraftEntry = {
              localId: generateUUIDv7(),
              trinketId: trinket.id,
              gatedOn: !trinket.gated,
              answers: {},
            }
            updateEntriesAndAutoSaveDraft((prev) => [...prev, fresh])
            setActiveCardByTrinket((prev) => ({
              ...prev,
              [trinket.id]: cards.length,
            }))
          }

          const visibleQubits = card
            ? trQubits.filter((q) =>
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
            : []

          const trLabel = trinket.label
          const libItemsForLabel =
            trLabel.mode === 'library'
              ? Array.from(itemsById.values()).filter(
                  (it) => it.libraryId === trLabel.libraryId && !it.retired && !it.deletedAt
                )
              : []

          return (
            <section
              key={trinket.id}
              className="rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3"
            >
              {/* Trinket header + swipeable repeating strip */}
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <h3 className="text-sm font-bold text-[var(--color-ink)] truncate">
                    {trinket.title}
                  </h3>
                  {trinket.repeats && (
                    <p className="text-[10px] text-[var(--color-ink-soft)]">
                      Entry {activeIdx + 1} of {Math.max(1, cards.length)}
                    </p>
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
                        className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] disabled:opacity-35"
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
                        className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] disabled:opacity-35"
                      >
                        <ChevronRight size={13} />
                      </button>
                    </>
                  )}
                  {trinket.repeats && !readOnly && (
                    <button
                      type="button"
                      onClick={addRepeatCard}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)]"
                    >
                      <Plus size={12} />
                      <span>Add</span>
                    </button>
                  )}
                </div>
              </div>

              {card && (
                <div className="space-y-3">
                  {/* Card quick controls (Star & remove repeat card) */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        data-icon-id="entry_star"
                        disabled={readOnly}
                        onClick={() => patchCard(card.localId, { starred: !card.starred })}
                        aria-label={getIconAriaLabel('entry_star', { active: Boolean(card.starred) })}
                        className={`p-1.5 rounded-lg border ${
                          card.starred
                            ? 'border-[var(--color-accent)] text-[var(--color-accent)]'
                            : 'border-[var(--color-line)] text-[var(--color-ink-soft)]'
                        }`}
                      >
                        <Bookmark size={13} className={card.starred ? 'fill-[var(--color-accent)]' : ''} />
                      </button>
                      {trinket.gated && (
                        <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--color-ink)]">
                          <input
                            type="checkbox"
                            disabled={readOnly}
                            checked={card.gatedOn !== false}
                            onChange={(e) => patchCard(card.localId, { gatedOn: e.target.checked })}
                          />
                          <span>Occurred today</span>
                        </label>
                      )}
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

                  {/* Label */}
                  {trinket.label.mode === 'text' && (
                    <div className="pt-0.5 pb-1">
                      <input
                        type="text"
                        disabled={readOnly}
                        value={card.label && 'text' in card.label ? card.label.text : ''}
                        placeholder={`Untitled ${trinket.title.toLowerCase()}...`}
                        onChange={(e) =>
                          patchCard(card.localId, {
                            label: e.target.value.trim() ? { text: e.target.value } : undefined,
                          })
                        }
                        className="w-full border-0 border-b-2 border-[var(--color-line)] focus:border-[var(--color-accent)] focus:outline-none bg-transparent px-0 py-1 text-base font-bold text-[var(--color-ink)] placeholder:font-semibold placeholder:text-[var(--color-ink-soft)]/55"
                      />
                    </div>
                  )}

                  {trinket.label.mode === 'library' && (
                    <div className="pt-0.5 pb-1">
                      <select
                        disabled={readOnly}
                        value={card.label && 'itemId' in card.label ? card.label.itemId : ''}
                        onChange={(e) =>
                          patchCard(card.localId, {
                            label: e.target.value ? { itemId: e.target.value } : undefined,
                          })
                        }
                        className="w-full border-0 border-b-2 border-[var(--color-line)] focus:border-[var(--color-accent)] focus:outline-none bg-transparent px-0 py-1 text-base font-bold text-[var(--color-ink)]"
                      >
                        <option value="">Choose {trinket.title.toLowerCase()}...</option>
                        {libItemsForLabel.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  )}

                  {trinket.rating.mode === 'scale' && (
                    <div className="w-fit">
                      <ScaleWidget
                        label="Rating"
                        compact
                        value={card.rating}
                        config={{ display: trinket.rating.display }}
                        disabled={readOnly}
                        onChange={(val) => patchCard(card.localId, { rating: val })}
                      />
                    </div>
                  )}

                  {(card.gatedOn !== false || !trinket.gated) && (
                    <div className="grid grid-cols-6 gap-2 items-stretch">
                      {visibleQubits.map((q) => (
                        <div key={q.id} className={`${getQubitBentoSpanClass(q.kind)} min-w-0`}>
                          <QubitField
                            qubit={q}
                            compact
                            value={card.answers[q.id]}
                            itemsById={itemsById}
                            disabled={readOnly}
                            onChange={(val) => {
                              const nextAnswers = { ...card.answers }
                              if (val === undefined || val === null) delete nextAnswers[q.id]
                              else nextAnswers[q.id] = val
                              patchCard(card.localId, { answers: nextAnswers })
                            }}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>
          )
        })
      )}

      {!readOnly && (
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSaveJar()}
          className="w-full py-3 rounded-2xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-sm font-bold disabled:opacity-45 shadow-sm"
        >
          {saving ? 'Saving jar...' : 'Save jar'}
        </button>
      )}
    </div>
  )
}
