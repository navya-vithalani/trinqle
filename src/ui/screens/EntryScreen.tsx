import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ChevronRight,
  GitBranch,
  Link2,
  Plus,
  Star,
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
import {
  getEntryDisplayLabel,
  resolveEffectiveAnswersForEntry,
} from '../../core/inheritance'
import { isQubitVisible, type ShowWhenContext } from '../../core/showWhen'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { QubitField } from '../widgets/QubitField'
import { ScaleWidget } from '../widgets/ScaleWidget'

export interface OpenEntryRequest {
  date: string
  trinketId: string
  entryId?: string
  parentEntryId?: string
}

interface EntryScreenProps {
  date: string
  trinketId: string
  entryId?: string
  parentEntryId?: string
  readOnly?: boolean
  showWhenCtx: ShowWhenContext
  onBack: () => void
  onOpenEntry: (req: OpenEntryRequest) => void
}

export const EntryScreen: React.FC<EntryScreenProps> = ({
  date,
  trinketId,
  entryId,
  parentEntryId,
  readOnly = false,
  showWhenCtx,
  onBack,
  onOpenEntry,
}) => {
  const [trinket, setTrinket] = useState<Trinket | null>(null)
  const [allTrinkets, setAllTrinkets] = useState<Trinket[]>([])
  const [qubits, setQubits] = useState<Qubit[]>([])
  const [allQubits, setAllQubits] = useState<Qubit[]>([])
  const [entry, setEntry] = useState<Entry | null>(null)
  const [parentChain, setParentChain] = useState<Entry[]>([])
  const [children, setChildren] = useState<Entry[]>([])
  const [depth, setDepth] = useState<number>(1)
  const [entriesOnDate, setEntriesOnDate] = useState<Entry[]>([])
  const [entriesById, setEntriesById] = useState<Map<string, Entry>>(new Map())
  const [answersByEntryId, setAnswersByEntryId] = useState<Map<string, Answer[]>>(new Map())
  const [itemsById, setItemsById] = useState<Map<string, Item>>(new Map())
  const [relatedEntries, setRelatedEntries] = useState<RelatedEntrySummary[]>([])

  // Editable draft state
  const [labelText, setLabelText] = useState('')
  const [labelItemId, setLabelItemId] = useState('')
  const [rating, setRating] = useState<number | undefined>(undefined)
  const [starred, setStarred] = useState(false)
  const [gateOpen, setGateOpen] = useState(true)
  const [values, setValues] = useState<Record<string, AnswerValue>>({})

  // Sub-sheets
  const [addInsideOpen, setAddInsideOpen] = useState(false)
  const [linkPickerOpen, setLinkPickerOpen] = useState(false)
  const [linkTargetId, setLinkTargetId] = useState('')
  const [linkLabel, setLinkLabel] = useState('')
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [saving, setSaving] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    const studioRepo = new StudioRepository()
    const entryRepo = new EntryRepository()
    const answerRepo = new AnswerRepository()
    const libRepo = new LibraryRepository()
    const linkRepo = new EntryLinkRepository()

    const [
      tr,
      activeTrinkets,
      trinketQubits,
      everyQubit,
      dayEntries,
      dayAnswers,
      allItems,
      loadedEntry,
    ] = await Promise.all([
      studioRepo.getTrinketById(trinketId),
      studioRepo.getTrinkets(),
      studioRepo.getQubits(trinketId),
      studioRepo.getQubits(undefined, { includeRetired: true }),
      entryRepo.getEntriesForDate(date),
      answerRepo.getAnswersForDate(date),
      libRepo.getAllItems(),
      entryId ? entryRepo.getEntryById(entryId) : Promise.resolve(undefined),
    ])

    setTrinket(tr ?? null)
    setAllTrinkets(activeTrinkets)
    setQubits(trinketQubits)
    setAllQubits(everyQubit)
    setEntriesOnDate(dayEntries)

    const eMap = new Map(dayEntries.map((e) => [e.id, e]))
    if (loadedEntry && !eMap.has(loadedEntry.id)) {
      eMap.set(loadedEntry.id, loadedEntry)
    }
    setEntriesById(eMap)

    const aMap = new Map<string, Answer[]>()
    for (const ans of dayAnswers) {
      aMap.set(ans.entryId, [...(aMap.get(ans.entryId) ?? []), ans])
    }
    setAnswersByEntryId(aMap)
    setItemsById(new Map(allItems.map((i) => [i.id, i])))

    // Parent breadcrumb chain
    const chain: Entry[] = []
    let cursorParentId = loadedEntry?.parentEntryId ?? parentEntryId
    while (cursorParentId) {
      const p = eMap.get(cursorParentId) ?? (await entryRepo.getEntryById(cursorParentId))
      if (!p || chain.some((x) => x.id === p.id)) break
      chain.unshift(p)
      if (!eMap.has(p.id)) eMap.set(p.id, p)
      cursorParentId = p.parentEntryId
    }
    setParentChain(chain)

    if (loadedEntry) {
      setEntry(loadedEntry)
      setRating(loadedEntry.rating)
      setStarred(Boolean(loadedEntry.starred))
      if (loadedEntry.label && 'text' in loadedEntry.label) {
        setLabelText(loadedEntry.label.text)
        setLabelItemId('')
      } else if (loadedEntry.label && 'itemId' in loadedEntry.label) {
        setLabelItemId(loadedEntry.label.itemId)
        setLabelText('')
      } else {
        setLabelText('')
        setLabelItemId('')
      }

      const ownAnswers = aMap.get(loadedEntry.id) ?? []
      const nextValues: Record<string, AnswerValue> = {}
      for (const ans of ownAnswers) {
        nextValues[ans.qubitId] = ans.value
      }
      setValues(nextValues)
      setGateOpen(!tr?.gated || ownAnswers.length > 0 || loadedEntry.rating !== undefined)

      const [childList, relList, d] = await Promise.all([
        entryRepo.getChildren(loadedEntry.id),
        linkRepo.getRelatedEntries(loadedEntry.id),
        entryRepo.getEntryDepth(loadedEntry.id),
      ])
      setChildren(childList)
      setRelatedEntries(relList)
      setDepth(d)
    } else {
      setEntry(null)
      setChildren([])
      setRelatedEntries([])
      setDepth(chain.length + 1)
      setLabelText('')
      setLabelItemId('')
      setRating(undefined)
      setStarred(false)
      setValues({})
      setGateOpen(!tr?.gated)
    }
  }, [date, trinketId, entryId, parentEntryId])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const trinketsById = useMemo(
    () => new Map(allTrinkets.map((t) => [t.id, t])),
    [allTrinkets]
  )
  const qubitsById = useMemo(
    () => new Map(allQubits.map((q) => [q.id, q])),
    [allQubits]
  )

  // Compute read-time inheritance for unset fields
  const inheritedMap = useMemo(() => {
    const virtualEntry: Entry = entry ?? {
      id: '__draft__',
      date,
      trinketId,
      instance: 1,
      parentEntryId,
      createdAt: 0,
      updatedAt: 0,
    }
    const mergedAnswers = new Map(answersByEntryId)
    const ownVirtual: Answer[] = []
    for (const [qId, val] of Object.entries(values)) {
      ownVirtual.push({
        id: qId,
        entryId: virtualEntry.id,
        trinketId,
        qubitId: qId,
        date,
        value: val,
        createdAt: 0,
        updatedAt: 0,
      })
    }
    mergedAnswers.set(virtualEntry.id, ownVirtual)

    return resolveEffectiveAnswersForEntry({
      entry: virtualEntry,
      qubits,
      entriesById,
      answersByEntryId: mergedAnswers,
      qubitsById,
      trinketsById,
      itemsById,
    })
  }, [
    entry,
    date,
    trinketId,
    parentEntryId,
    answersByEntryId,
    values,
    qubits,
    entriesById,
    qubitsById,
    trinketsById,
    itemsById,
  ])

  const visibleQubits = useMemo(() => {
    const virtualAnswers: Answer[] = qubits
      .map((q) => {
        const val = values[q.id] ?? inheritedMap.get(q.id)?.value
        if (val === undefined) return null
        return {
          id: q.id,
          entryId: entry?.id ?? '__draft__',
          trinketId,
          qubitId: q.id,
          date,
          value: val,
          createdAt: 0,
          updatedAt: 0,
        }
      })
      .filter((a): a is Answer => a !== null)
    return qubits.filter((q) =>
      isQubitVisible(q, {
        ...showWhenCtx,
        answers: virtualAnswers,
      })
    )
  }, [qubits, values, inheritedMap, showWhenCtx, entry?.id, trinketId, date])

  const persistEntry = async (): Promise<Entry> => {
    const entryRepo = new EntryRepository()
    const answerRepo = new AnswerRepository()

    let label: EntryLabelValue | undefined
    if (trinket?.label.mode === 'text' && labelText.trim()) {
      label = { text: labelText.trim() }
    } else if (trinket?.label.mode === 'library' && labelItemId) {
      label = { itemId: labelItemId }
    }

    let saved: Entry
    if (entry) {
      saved = await entryRepo.updateEntry(entry.id, {
        label,
        rating,
        starred,
      })
    } else {
      saved = await entryRepo.createEntry({
        date,
        trinketId,
        parentEntryId,
        label,
        rating,
        starred,
      })
    }

    await answerRepo.replaceEntryAnswers(saved.id, values)
    setEntry(saved)
    return saved
  }

  const handleSave = async () => {
    if (readOnly) return
    setSaving(true)
    try {
      const saved = await persistEntry()
      setStatusMsg('Entry saved.')
      if (!entryId) {
        onOpenEntry({ date, trinketId, entryId: saved.id, parentEntryId })
      } else {
        await loadData()
      }
    } finally {
      setSaving(false)
    }
  }

  const handleDelete = async () => {
    if (!entry || readOnly) return
    await new EntryRepository().softDeleteEntry(entry.id)
    onBack()
  }

  const handleAddChild = async (childTrinketId: string) => {
    if (readOnly) return
    const parent = entry ?? (await persistEntry())
    setAddInsideOpen(false)
    onOpenEntry({
      date,
      trinketId: childTrinketId,
      parentEntryId: parent.id,
    })
  }

  const handleLinkEntry = async () => {
    if (readOnly || !linkTargetId) return
    const current = entry ?? (await persistEntry())
    await new EntryLinkRepository().linkEntries({
      fromEntryId: current.id,
      toEntryId: linkTargetId,
      label: linkLabel.trim() || undefined,
    })
    setLinkPickerOpen(false)
    setLinkTargetId('')
    setLinkLabel('')
    await loadData()
  }

  const labelLibraryItems = useMemo(() => {
    if (trinket?.label.mode !== 'library') return []
    const libId = trinket.label.libraryId
    return Array.from(itemsById.values()).filter(
      (it) => it.libraryId === libId && !it.retired && !it.deletedAt
    )
  }, [trinket, itemsById])

  const suggestedFirstIds = useMemo(
    () => new Set(trinket?.children ?? []),
    [trinket?.children]
  )
  const childCandidates = useMemo(() => {
    const suggested = allTrinkets.filter((t) => suggestedFirstIds.has(t.id))
    const rest = allTrinkets.filter((t) => !suggestedFirstIds.has(t.id))
    return [...suggested, ...rest]
  }, [allTrinkets, suggestedFirstIds])

  const linkableEntries = useMemo(
    () =>
      entriesOnDate.filter(
        (e) =>
          e.id !== entry?.id &&
          !relatedEntries.some((rel) => rel.entry.id === e.id)
      ),
    [entriesOnDate, entry?.id, relatedEntries]
  )

  return (
    <div className="space-y-4 pb-8">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            data-icon-id="back_arrow"
            onClick={onBack}
            aria-label={getIconAriaLabel('back_arrow')}
            className="p-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] shrink-0"
          >
            <ArrowLeft size={16} />
          </button>
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-[var(--color-ink)] truncate">
              {trinket?.title || 'Entry'} {entry ? `#${entry.instance}` : '(New)'}
            </h1>
            {readOnly && (
              <p className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
                Closed day · Read-only
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-icon-id="entry_star"
            disabled={readOnly}
            onClick={() => setStarred((s) => !s)}
            aria-pressed={starred}
            aria-label={getIconAriaLabel('entry_star', { active: starred })}
            className={`p-2 rounded-full border transition-colors ${
              starred
                ? 'border-[var(--color-star)] bg-[var(--color-surface)] text-[var(--color-star)]'
                : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
            }`}
          >
            <Star size={16} className={starred ? 'fill-[var(--color-star)]' : ''} />
          </button>

          {entry && !readOnly && (
            <button
              type="button"
              data-icon-id="entry_delete"
              onClick={() => setConfirmDelete(true)}
              aria-label={getIconAriaLabel('entry_delete')}
              className="p-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]"
            >
              <Trash2 size={16} />
            </button>
          )}
        </div>
      </div>

      {/* Parent breadcrumb */}
      {parentChain.length > 0 && (
        <div className="flex flex-wrap items-center gap-1 text-xs text-[var(--color-ink-soft)]">
          <span>Inside:</span>
          {parentChain.map((p) => {
            const pTr = trinketsById.get(p.trinketId)
            return (
              <React.Fragment key={p.id}>
                <button
                  type="button"
                  onClick={() =>
                    onOpenEntry({ date: p.date, trinketId: p.trinketId, entryId: p.id })
                  }
                  className="underline font-semibold text-[var(--color-accent)]"
                >
                  {getEntryDisplayLabel(p, pTr, itemsById)}
                </button>
                <ChevronRight size={12} />
              </React.Fragment>
            )
          })}
          <span className="font-semibold text-[var(--color-ink)]">
            {trinket?.title} (level {depth}/{MAX_ENTRY_NESTING_DEPTH})
          </span>
        </div>
      )}

      {statusMsg && (
        <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-ink)]">
          {statusMsg}
        </div>
      )}

      {confirmDelete && (
        <div className="rounded-2xl border border-[var(--color-danger)] bg-[var(--color-surface)] p-3.5 space-y-2">
          <p className="text-xs font-bold text-[var(--color-ink)]">
            Delete this entry{children.length > 0 ? ` and ${children.length} nested entry(s)` : ''}?
          </p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setConfirmDelete(false)}
              className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleDelete()}
              className="px-3 py-1.5 rounded-xl bg-[var(--color-danger)] text-[var(--color-on-accent,white)] text-xs font-bold"
            >
              Delete
            </button>
          </div>
        </div>
      )}

      {/* Label & Rating card */}
      {(trinket?.label.mode !== 'none' || trinket?.rating.mode === 'scale') && (
        <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3">
          {trinket?.label.mode === 'text' && (
            <label className="block text-xs font-semibold text-[var(--color-ink-soft)]">
              Label
              <input
                type="text"
                disabled={readOnly}
                value={labelText}
                placeholder={`Name this ${trinket.title.toLowerCase()}...`}
                onChange={(e) => setLabelText(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-sm text-[var(--color-ink)]"
              />
            </label>
          )}

          {trinket?.label.mode === 'library' && (
            <label className="block text-xs font-semibold text-[var(--color-ink-soft)]">
              Label
              <select
                disabled={readOnly}
                value={labelItemId}
                onChange={(e) => setLabelItemId(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-sm text-[var(--color-ink)]"
              >
                <option value="">Choose...</option>
                {labelLibraryItems.map((it) => (
                  <option key={it.id} value={it.id}>
                    {it.name}
                  </option>
                ))}
              </select>
            </label>
          )}

          {trinket?.label.mode === 'auto' && (
            <div className="rounded-xl border border-dashed border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs text-[var(--color-ink-soft)]">
              Question of the Day prompt: Placeholder until phase 3
            </div>
          )}

          {trinket?.rating.mode === 'scale' && (
            <ScaleWidget
              label="Rating"
              value={rating}
              config={{ display: trinket.rating.display }}
              disabled={readOnly}
              onChange={(val) => setRating(val)}
            />
          )}
        </div>
      )}

      {/* Gated toggle */}
      {trinket?.gated && (
        <label className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] px-4 py-3 text-xs font-semibold text-[var(--color-ink)]">
          <span>Done / occurred on this day</span>
          <input
            type="checkbox"
            disabled={readOnly}
            checked={gateOpen}
            onChange={(e) => setGateOpen(e.target.checked)}
          />
        </label>
      )}

      {/* Qubits */}
      {gateOpen && (
        <div className="space-y-3">
          {visibleQubits.length === 0 ? (
            <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-xs text-[var(--color-ink-soft)]">
              No active qubits inside this trinket.
            </div>
          ) : (
            visibleQubits.map((q) => {
              const eff = inheritedMap.get(q.id)
              return (
                <div
                  key={q.id}
                  className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3"
                >
                  <QubitField
                    qubit={q}
                    value={values[q.id]}
                    inheritedValue={eff?.inheritedFrom ? eff.value : undefined}
                    inheritedFromLabel={eff?.inheritedFrom?.label}
                    itemsById={itemsById}
                    disabled={readOnly}
                    onChange={(next) => {
                      setValues((prev) => {
                        const copy = { ...prev }
                        if (next === undefined || next === null) delete copy[q.id]
                        else copy[q.id] = next
                        return copy
                      })
                    }}
                  />
                </div>
              )
            })
          )}
        </div>
      )}

      {!readOnly && (
        <button
          type="button"
          disabled={saving}
          onClick={() => void handleSave()}
          className="w-full py-3 rounded-2xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-sm font-bold disabled:opacity-45 shadow-sm"
        >
          {saving ? 'Saving...' : entry ? 'Save changes' : 'Save entry'}
        </button>
      )}

      {/* Nested entries (depth <= 3) */}
      <section className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <GitBranch size={15} className="text-[var(--color-accent)]" />
            <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--color-ink-soft)]">
              Inside this entry
            </h2>
          </div>
          {!readOnly && depth < MAX_ENTRY_NESTING_DEPTH && (
            <button
              type="button"
              onClick={() => setAddInsideOpen((p) => !p)}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
            >
              <Plus size={13} />
              <span>Add inside</span>
            </button>
          )}
        </div>

        {depth >= MAX_ENTRY_NESTING_DEPTH && (
          <p className="text-[11px] text-[var(--color-ink-soft)]">
            Maximum nesting depth ({MAX_ENTRY_NESTING_DEPTH}) reached.
          </p>
        )}

        {addInsideOpen && !readOnly && (
          <div className="flex flex-wrap gap-1.5 pt-1">
            {childCandidates.map((cand) => {
              const nonRepeatTaken =
                !cand.repeats && entriesOnDate.some((e) => e.trinketId === cand.id)
              const suggested = suggestedFirstIds.has(cand.id)
              return (
                <button
                  key={cand.id}
                  type="button"
                  disabled={nonRepeatTaken}
                  onClick={() => void handleAddChild(cand.id)}
                  className={`px-2.5 py-1 rounded-full text-xs border transition-colors ${
                    suggested
                      ? 'border-[var(--color-accent)] bg-[var(--color-bg)] font-semibold text-[var(--color-ink)]'
                      : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                  } disabled:opacity-40`}
                >
                  {cand.title}
                  {nonRepeatTaken ? ' (already logged)' : ''}
                </button>
              )
            })}
          </div>
        )}

        {children.length === 0 ? (
          <p className="text-xs text-[var(--color-ink-soft)]">No nested entries yet.</p>
        ) : (
          <div className="space-y-1.5">
            {children.map((ch) => {
              const chTrinket = trinketsById.get(ch.trinketId)
              return (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() =>
                    onOpenEntry({
                      date: ch.date,
                      trinketId: ch.trinketId,
                      entryId: ch.id,
                    })
                  }
                  className="w-full flex items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-left"
                >
                  <span className="text-xs font-semibold text-[var(--color-ink)]">
                    {getEntryDisplayLabel(ch, chTrinket, itemsById)}
                  </span>
                  <ChevronRight size={14} className="text-[var(--color-ink-soft)]" />
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* Related entries (non-nesting cross-references) */}
      <section className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <Link2 size={15} className="text-[var(--color-accent)]" />
            <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--color-ink-soft)]">
              Related entries
            </h2>
          </div>
          {!readOnly && linkableEntries.length > 0 && (
            <button
              type="button"
              onClick={() => {
                setLinkTargetId(linkableEntries[0]?.id ?? '')
                setLinkPickerOpen((p) => !p)
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
            >
              <Plus size={13} />
              <span>Link entry</span>
            </button>
          )}
        </div>

        {linkPickerOpen && !readOnly && (
          <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 space-y-2">
            <select
              value={linkTargetId}
              onChange={(e) => setLinkTargetId(e.target.value)}
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
            >
              {linkableEntries.map((cand) => (
                <option key={cand.id} value={cand.id}>
                  {getEntryDisplayLabel(cand, trinketsById.get(cand.trinketId), itemsById)}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={linkLabel}
              placeholder="Optional note (e.g. triggered by, followed)"
              onChange={(e) => setLinkLabel(e.target.value)}
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setLinkPickerOpen(false)}
                className="px-2.5 py-1 rounded-lg border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleLinkEntry()}
                className="px-3 py-1 rounded-lg bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
              >
                Link
              </button>
            </div>
          </div>
        )}

        {relatedEntries.length === 0 ? (
          <p className="text-xs text-[var(--color-ink-soft)]">
            No related entries linked. Cross-links help group entries for Search without nesting.
          </p>
        ) : (
          <div className="space-y-1.5">
            {relatedEntries.map(({ link, entry: other }) => {
              const otherTrinket = trinketsById.get(other.trinketId)
              return (
                <div
                  key={link.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onOpenEntry({
                        date: other.date,
                        trinketId: other.trinketId,
                        entryId: other.id,
                      })
                    }
                    className="text-left min-w-0 flex-1"
                  >
                    <p className="text-xs font-semibold text-[var(--color-ink)] truncate">
                      {getEntryDisplayLabel(other, otherTrinket, itemsById)}
                    </p>
                    {link.label && (
                      <p className="text-[10px] text-[var(--color-ink-soft)]">{link.label}</p>
                    )}
                  </button>
                  {!readOnly && (
                    <button
                      type="button"
                      data-icon-id="entry_unlink"
                      aria-label={getIconAriaLabel('entry_unlink')}
                      onClick={async () => {
                        await new EntryLinkRepository().unlinkEntries(link.id)
                        await loadData()
                      }}
                      className="p-1 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)]"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </div>
  )
}
