import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Archive,
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Edit2,
  Plus,
  RotateCcw,
  Upload,
} from 'lucide-react'
import {
  LibraryRepository,
  StudioRepository,
} from '../../data/repositories'
import {
  WORDS_LIBRARY_ID,
  type Item,
  type Jar,
  type Library,
  type Qubit,
  type Trinket,
} from '../../data/types'
import { getColorSwatch } from '../../core/colors'
import { resolveStudioIconComponent } from '../../core/questionIcons'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { loadAppSettings } from '../../core/settings'
import { JarEditorModal, type JarDraftInput } from './JarEditorModal'
import { TrinketEditorModal, type TrinketDraftInput } from './TrinketEditorModal'
import { QubitEditorModal, type QubitDraftInput } from './QubitEditorModal'
import { LibraryManagerView } from './LibraryManagerView'
import { StudioImportExportModal } from './StudioImportExportModal'

interface StudioScreenProps {
  onBack?: () => void
  initialTab?: 'jars' | 'libraries' | 'retired'
  initialOpenImport?: boolean
  initialSample?: 'starter' | 'analytic'
}

type StudioTab = 'jars' | 'libraries' | 'retired'

export const StudioScreen: React.FC<StudioScreenProps> = ({
  onBack,
  initialTab = 'jars',
  initialOpenImport = false,
  initialSample,
}) => {
  const [tab, setTab] = useState<StudioTab>(initialTab)
  const [jars, setJars] = useState<Jar[]>([])
  const [trinkets, setTrinkets] = useState<Trinket[]>([])
  const [qubits, setQubits] = useState<Qubit[]>([])
  const [retiredJars, setRetiredJars] = useState<Jar[]>([])
  const [retiredTrinkets, setRetiredTrinkets] = useState<Trinket[]>([])
  const [retiredQubits, setRetiredQubits] = useState<Qubit[]>([])
  const [libraries, setLibraries] = useState<Library[]>([])
  const [itemsByLibrary, setItemsByLibrary] = useState<Record<string, Item[]>>({})
  const [cycleEnabled, setCycleEnabled] = useState(false)

  const [selectedJarId, setSelectedJarId] = useState<string>('')
  const [selectedTrinketId, setSelectedTrinketId] = useState<string>('')
  const [dragJarId, setDragJarId] = useState<string | null>(null)

  const [jarModalOpen, setJarModalOpen] = useState(false)
  const [editingJar, setEditingJar] = useState<Jar | null>(null)
  const [trinketModalOpen, setTrinketModalOpen] = useState(false)
  const [editingTrinket, setEditingTrinket] = useState<Trinket | null>(null)
  const [qubitModalOpen, setQubitModalOpen] = useState(false)
  const [editingQubit, setEditingQubit] = useState<Qubit | null>(null)
  const [importModalOpen, setImportModalOpen] = useState(initialOpenImport)
  const [banner, setBanner] = useState<string | null>(null)

  const loadAll = useCallback(async () => {
    const studioRepo = new StudioRepository()
    const libRepo = new LibraryRepository()
    await libRepo.ensureWordsLibrary()

    const [
      activeJars,
      activeTrinkets,
      activeQubits,
      retJars,
      retTrinkets,
      retQubits,
      activeLibs,
      allItems,
      settings,
    ] = await Promise.all([
      studioRepo.getJars(),
      studioRepo.getTrinkets(),
      studioRepo.getQubits(),
      studioRepo.getRetiredJars(),
      studioRepo.getRetiredTrinkets(),
      studioRepo.getRetiredQubits(),
      libRepo.getLibraries(),
      libRepo.getAllItems(),
      loadAppSettings(),
    ])

    setJars(activeJars)
    setTrinkets(activeTrinkets)
    setQubits(activeQubits)
    setRetiredJars(retJars)
    setRetiredTrinkets(retTrinkets)
    setRetiredQubits(retQubits)
    setLibraries(activeLibs)
    setCycleEnabled(Boolean(settings.modules.cycle))

    const byLib: Record<string, Item[]> = {}
    for (const item of allItems) {
      if (item.retired) continue
      byLib[item.libraryId] = [...(byLib[item.libraryId] ?? []), item]
    }
    setItemsByLibrary(byLib)

    setSelectedJarId((prev) =>
      prev && activeJars.some((j) => j.id === prev) ? prev : activeJars[0]?.id ?? ''
    )
  }, [])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const jarTrinkets = useMemo(
    () => trinkets.filter((t) => t.jarId === selectedJarId),
    [trinkets, selectedJarId]
  )

  useEffect(() => {
    setSelectedTrinketId((prev) =>
      prev && jarTrinkets.some((t) => t.id === prev) ? prev : jarTrinkets[0]?.id ?? ''
    )
  }, [jarTrinkets])

  const trinketQubits = useMemo(
    () => qubits.filter((q) => q.trinketId === selectedTrinketId),
    [qubits, selectedTrinketId]
  )

  const reorderList = async (
    kind: 'jar' | 'trinket' | 'qubit',
    ids: string[],
    fromIdx: number,
    toIdx: number
  ) => {
    if (fromIdx < 0 || toIdx < 0 || fromIdx >= ids.length || toIdx >= ids.length || fromIdx === toIdx) {
      return
    }
    const next = [...ids]
    const [moved] = next.splice(fromIdx, 1)
    next.splice(toIdx, 0, moved)
    const repo = new StudioRepository()
    if (kind === 'jar') await repo.reorderJars(next)
    else if (kind === 'trinket' && selectedJarId) await repo.reorderTrinkets(selectedJarId, next)
    else if (kind === 'qubit' && selectedTrinketId) await repo.reorderQubits(selectedTrinketId, next)
    await loadAll()
  }

  const handleSaveJar = async (input: JarDraftInput) => {
    const repo = new StudioRepository()
    if (editingJar) {
      await repo.updateJar(editingJar.id, input)
      setBanner(`Updated jar "${input.title}".`)
    } else {
      const created = await repo.createJar(input)
      setSelectedJarId(created.id)
      setBanner(`Created jar "${input.title}".`)
    }
    await loadAll()
  }

  const handleSaveTrinket = async (input: TrinketDraftInput) => {
    if (!selectedJarId) return
    const repo = new StudioRepository()
    if (editingTrinket) {
      await repo.updateTrinket(editingTrinket.id, input)
      setBanner(`Updated trinket "${input.title}".`)
    } else {
      const created = await repo.createTrinket({
        jarId: selectedJarId,
        ...input,
      })
      setSelectedTrinketId(created.id)
      setBanner(`Created trinket "${input.title}".`)
    }
    await loadAll()
  }

  const handleSaveQubit = async (input: QubitDraftInput) => {
    if (!selectedTrinketId) return
    const repo = new StudioRepository()
    if (editingQubit) {
      await repo.updateQubit(editingQubit.id, input)
      setBanner(`Updated qubit "${input.title}".`)
    } else {
      await repo.createQubit({
        trinketId: selectedTrinketId,
        ...input,
      })
      setBanner(`Created qubit "${input.title}".`)
    }
    await loadAll()
  }

  const handleRetireAndCreateQubit = async (input: QubitDraftInput) => {
    if (!editingQubit) return
    const repo = new StudioRepository()
    await repo.retireAndCreateNewQubit(editingQubit.id, input)
    setBanner(`Retired old "${editingQubit.title}" and created new "${input.title}".`)
    await loadAll()
  }

  const activeLibrariesNonWords = libraries.filter((l) => l.id !== WORDS_LIBRARY_ID)
  const pinnedCountOther = trinkets.filter(
    (t) => t.pinToCapture && t.id !== editingTrinket?.id
  ).length

  return (
    <div className="space-y-4 pb-8">
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {onBack && (
            <button
              type="button"
              data-icon-id="back_arrow"
              onClick={onBack}
              aria-label={getIconAriaLabel('back_arrow')}
              className="p-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]"
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <div>
            <h1 className="text-xl font-bold text-[var(--color-ink)]">Studio</h1>
            <p className="text-xs text-[var(--color-ink-soft)]">
              Shape jars, trinkets, qubits, and personal libraries.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => setImportModalOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
        >
          <Upload size={14} />
          <span>Import / Export</span>
        </button>
      </div>

      {/* Tabs */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-1">
        {(
          [
            ['jars', `Studio (${jars.length})`],
            ['libraries', `Libraries (${libraries.length})`],
            [
              'retired',
              `Retired (${retiredJars.length + retiredTrinkets.length + retiredQubits.length})`,
            ],
          ] as Array<[StudioTab, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`py-2 px-2 rounded-xl text-xs font-bold transition-colors ${
              tab === key
                ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                : 'text-[var(--color-ink-soft)]'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {banner && (
        <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3.5 py-2 text-xs text-[var(--color-ink)]">
          {banner}
        </div>
      )}

      {tab === 'libraries' && (
        <LibraryManagerView onChanged={() => void loadAll()} />
      )}

      {tab === 'retired' && (
        <div className="space-y-4">
          {retiredJars.length === 0 &&
          retiredTrinkets.length === 0 &&
          retiredQubits.length === 0 ? (
            <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 text-center text-xs text-[var(--color-ink-soft)]">
              Nothing retired yet. Retiring keeps all historical answers intact.
            </div>
          ) : (
            <>
              {retiredJars.map((jar) => (
                <div
                  key={jar.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3.5"
                >
                  <div>
                    <p className="text-xs font-bold text-[var(--color-ink)]">Jar: {jar.title}</p>
                    <p className="text-[11px] text-[var(--color-ink-soft)]">
                      Retired from {jar.validTo}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await new StudioRepository().restoreJar(jar.id)
                      setBanner(`Restored jar "${jar.title}".`)
                      await loadAll()
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
                  >
                    <RotateCcw size={13} />
                    <span>Restore</span>
                  </button>
                </div>
              ))}
              {retiredTrinkets.map((t) => (
                <div
                  key={t.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3.5"
                >
                  <div>
                    <p className="text-xs font-bold text-[var(--color-ink)]">Trinket: {t.title}</p>
                    <p className="text-[11px] text-[var(--color-ink-soft)]">
                      Retired from {t.validTo}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await new StudioRepository().restoreTrinket(t.id)
                      setBanner(`Restored trinket "${t.title}".`)
                      await loadAll()
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
                  >
                    <RotateCcw size={13} />
                    <span>Restore</span>
                  </button>
                </div>
              ))}
              {retiredQubits.map((q) => (
                <div
                  key={q.id}
                  className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3.5"
                >
                  <div>
                    <p className="text-xs font-bold text-[var(--color-ink)]">
                      Qubit: {q.title} ({q.kind})
                    </p>
                    <p className="text-[11px] text-[var(--color-ink-soft)]">
                      Retired from {q.validTo}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await new StudioRepository().restoreQubit(q.id)
                      setBanner(`Restored qubit "${q.title}".`)
                      await loadAll()
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
                  >
                    <RotateCcw size={13} />
                    <span>Restore</span>
                  </button>
                </div>
              ))}
            </>
          )}
        </div>
      )}

      {tab === 'jars' && (
        <div className="space-y-4">
          {/* Jars list */}
          <section className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--color-ink)]">Jars</h2>
              <button
                type="button"
                onClick={() => {
                  setEditingJar(null)
                  setJarModalOpen(true)
                }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
              >
                <Plus size={13} />
                <span>Add jar</span>
              </button>
            </div>

            {jars.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-soft)]">
                Your Studio is empty. Create a jar or import a Starter Studio above.
              </p>
            ) : (
              <div className="space-y-2">
                {jars.map((jar, idx) => {
                  const Icon = resolveStudioIconComponent(jar.icon)
                  const selected = jar.id === selectedJarId
                  return (
                    <div
                      key={jar.id}
                      draggable
                      onDragStart={() => setDragJarId(jar.id)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (!dragJarId || dragJarId === jar.id) return
                        const from = jars.findIndex((j) => j.id === dragJarId)
                        void reorderList(
                          'jar',
                          jars.map((j) => j.id),
                          from,
                          idx
                        )
                        setDragJarId(null)
                      }}
                      className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 transition-colors ${
                        selected
                          ? 'border-[var(--color-accent)] bg-[var(--color-bg)]'
                          : 'border-[var(--color-line)] bg-[var(--color-bg)]/60'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedJarId(jar.id)}
                        className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                      >
                        <span
                          className="w-8 h-8 rounded-full flex items-center justify-center shrink-0 border border-[var(--color-line)]"
                          style={{ backgroundColor: getColorSwatch(jar.color)?.hex }}
                        >
                          <Icon size={15} className="text-[var(--color-ink)]" />
                        </span>
                        <div className="min-w-0">
                          <p className="text-xs font-bold text-[var(--color-ink)] truncate">
                            {jar.title}
                          </p>
                          <p className="text-[10px] text-[var(--color-ink-soft)]">
                            {trinkets.filter((t) => t.jarId === jar.id).length} trinkets ·{' '}
                            {jar.defaultView === 'form' ? 'Form view' : 'Icons view'}
                          </p>
                        </div>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          data-icon-id="studio_move_up"
                          disabled={idx === 0}
                          aria-label={getIconAriaLabel('studio_move_up', { subject: jar.title })}
                          onClick={() =>
                            void reorderList(
                              'jar',
                              jars.map((j) => j.id),
                              idx,
                              idx - 1
                            )
                          }
                          className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] disabled:opacity-35"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          data-icon-id="studio_move_down"
                          disabled={idx === jars.length - 1}
                          aria-label={getIconAriaLabel('studio_move_down', { subject: jar.title })}
                          onClick={() =>
                            void reorderList(
                              'jar',
                              jars.map((j) => j.id),
                              idx,
                              idx + 1
                            )
                          }
                          className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] disabled:opacity-35"
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          data-icon-id="studio_edit_item"
                          aria-label={getIconAriaLabel('studio_edit_item', { subject: jar.title })}
                          onClick={() => {
                            setEditingJar(jar)
                            setJarModalOpen(true)
                          }}
                          className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)]"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          type="button"
                          data-icon-id="studio_retire"
                          aria-label={getIconAriaLabel('studio_retire', { subject: jar.title })}
                          onClick={async () => {
                            await new StudioRepository().retireJar(jar.id)
                            setBanner(`Retired jar "${jar.title}". Past entries stay intact.`)
                            await loadAll()
                          }}
                          className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)]"
                        >
                          <Archive size={13} />
                        </button>
                      </div>
                    </div>
                  )
                })}
              </div>
            )}
          </section>

          {/* Trinkets in selected Jar */}
          {selectedJarId && (
            <section className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[var(--color-ink)]">
                  Trinkets in {jars.find((j) => j.id === selectedJarId)?.title}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setEditingTrinket(null)
                    setTrinketModalOpen(true)
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
                >
                  <Plus size={13} />
                  <span>Add trinket</span>
                </button>
              </div>

              {jarTrinkets.length === 0 ? (
                <p className="text-xs text-[var(--color-ink-soft)]">
                  No trinkets inside this jar yet.
                </p>
              ) : (
                <div className="space-y-2">
                  {jarTrinkets.map((trinket, idx) => {
                    const TIcon = resolveStudioIconComponent(trinket.icon)
                    const selected = trinket.id === selectedTrinketId
                    return (
                      <div
                        key={trinket.id}
                        className={`flex items-center justify-between gap-2 rounded-xl border p-2.5 ${
                          selected
                            ? 'border-[var(--color-accent)] bg-[var(--color-bg)]'
                            : 'border-[var(--color-line)] bg-[var(--color-bg)]/60'
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedTrinketId(trinket.id)}
                          className="flex items-center gap-2 flex-1 min-w-0 text-left"
                        >
                          <TIcon size={15} className="text-[var(--color-ink)] shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[var(--color-ink)] truncate">
                              {trinket.title}
                            </p>
                            <p className="text-[10px] text-[var(--color-ink-soft)]">
                              {qubits.filter((q) => q.trinketId === trinket.id).length} qubits ·{' '}
                              {trinket.repeats ? 'Repeats' : 'Single/day'}
                              {trinket.gated ? ' · Gated' : ''}
                            </p>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            data-icon-id="studio_move_up"
                            disabled={idx === 0}
                            aria-label={getIconAriaLabel('studio_move_up', { subject: trinket.title })}
                            onClick={() =>
                              void reorderList(
                                'trinket',
                                jarTrinkets.map((t) => t.id),
                                idx,
                                idx - 1
                              )
                            }
                            className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] disabled:opacity-35"
                          >
                            <ArrowUp size={13} />
                          </button>
                          <button
                            type="button"
                            data-icon-id="studio_move_down"
                            disabled={idx === jarTrinkets.length - 1}
                            aria-label={getIconAriaLabel('studio_move_down', { subject: trinket.title })}
                            onClick={() =>
                              void reorderList(
                                'trinket',
                                jarTrinkets.map((t) => t.id),
                                idx,
                                idx + 1
                              )
                            }
                            className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] disabled:opacity-35"
                          >
                            <ArrowDown size={13} />
                          </button>
                          <button
                            type="button"
                            data-icon-id="studio_edit_item"
                            aria-label={getIconAriaLabel('studio_edit_item', { subject: trinket.title })}
                            onClick={() => {
                              setEditingTrinket(trinket)
                              setTrinketModalOpen(true)
                            }}
                            className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)]"
                          >
                            <Edit2 size={13} />
                          </button>
                          <button
                            type="button"
                            data-icon-id="studio_retire"
                            aria-label={getIconAriaLabel('studio_retire', { subject: trinket.title })}
                            onClick={async () => {
                              await new StudioRepository().retireTrinket(trinket.id)
                              setBanner(`Retired trinket "${trinket.title}".`)
                              await loadAll()
                            }}
                            className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)]"
                          >
                            <Archive size={13} />
                          </button>
                        </div>
                      </div>
                    )
                  })}
                </div>
              )}
            </section>
          )}

          {/* Qubits in selected Trinket */}
          {selectedTrinketId && (
            <section className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-[var(--color-ink)]">
                  Qubits in {jarTrinkets.find((t) => t.id === selectedTrinketId)?.title}
                </h2>
                <button
                  type="button"
                  onClick={() => {
                    setEditingQubit(null)
                    setQubitModalOpen(true)
                  }}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
                >
                  <Plus size={13} />
                  <span>Add qubit</span>
                </button>
              </div>

              {trinketQubits.length === 0 ? (
                <p className="text-xs text-[var(--color-ink-soft)]">
                  No qubits inside this trinket yet. Add one to capture data points.
                </p>
              ) : (
                <div className="space-y-2">
                  {trinketQubits.map((qubit, idx) => (
                    <div
                      key={qubit.id}
                      className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-2.5"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--color-ink)] truncate">
                          {qubit.title}
                        </p>
                        <p className="text-[10px] text-[var(--color-ink-soft)]">
                          {qubit.kind} · {qubit.level}
                          {qubit.inherit ? ' · inherits' : ''}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          data-icon-id="studio_move_up"
                          disabled={idx === 0}
                          aria-label={getIconAriaLabel('studio_move_up', { subject: qubit.title })}
                          onClick={() =>
                            void reorderList(
                              'qubit',
                              trinketQubits.map((q) => q.id),
                              idx,
                              idx - 1
                            )
                          }
                          className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] disabled:opacity-35"
                        >
                          <ArrowUp size={13} />
                        </button>
                        <button
                          type="button"
                          data-icon-id="studio_move_down"
                          disabled={idx === trinketQubits.length - 1}
                          aria-label={getIconAriaLabel('studio_move_down', { subject: qubit.title })}
                          onClick={() =>
                            void reorderList(
                              'qubit',
                              trinketQubits.map((q) => q.id),
                              idx,
                              idx + 1
                            )
                          }
                          className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] disabled:opacity-35"
                        >
                          <ArrowDown size={13} />
                        </button>
                        <button
                          type="button"
                          data-icon-id="studio_edit_item"
                          aria-label={getIconAriaLabel('studio_edit_item', { subject: qubit.title })}
                          onClick={() => {
                            setEditingQubit(qubit)
                            setQubitModalOpen(true)
                          }}
                          className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)]"
                        >
                          <Edit2 size={13} />
                        </button>
                        <button
                          type="button"
                          data-icon-id="studio_retire"
                          aria-label={getIconAriaLabel('studio_retire', { subject: qubit.title })}
                          onClick={async () => {
                            await new StudioRepository().retireQubit(qubit.id)
                            setBanner(`Retired qubit "${qubit.title}".`)
                            await loadAll()
                          }}
                          className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)]"
                        >
                          <Archive size={13} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}
        </div>
      )}

      {jarModalOpen && (
        <JarEditorModal
          key={editingJar?.id ?? 'new-jar'}
          isOpen={jarModalOpen}
          initialJar={editingJar}
          showCycleOption={cycleEnabled}
          onClose={() => setJarModalOpen(false)}
          onSave={handleSaveJar}
        />
      )}

      {trinketModalOpen && (
        <TrinketEditorModal
          key={editingTrinket?.id ?? 'new-trinket'}
          isOpen={trinketModalOpen}
          initialTrinket={editingTrinket}
          allTrinkets={trinkets}
          libraries={activeLibrariesNonWords.length ? activeLibrariesNonWords : libraries}
          pinnedCountOther={pinnedCountOther}
          showCycleOption={cycleEnabled}
          onClose={() => setTrinketModalOpen(false)}
          onSave={handleSaveTrinket}
        />
      )}

      {qubitModalOpen && (
        <QubitEditorModal
          key={editingQubit?.id ?? 'new-qubit'}
          isOpen={qubitModalOpen}
          initialQubit={editingQubit}
          siblingQubits={trinketQubits}
          libraries={activeLibrariesNonWords.length ? activeLibrariesNonWords : libraries}
          itemsByLibrary={itemsByLibrary}
          showCycleOption={cycleEnabled}
          onClose={() => setQubitModalOpen(false)}
          onSave={handleSaveQubit}
          onRetireAndCreate={handleRetireAndCreateQubit}
        />
      )}

      <StudioImportExportModal
        isOpen={importModalOpen}
        initialSample={initialSample}
        onClose={() => setImportModalOpen(false)}
        onImported={(msg) => {
          setBanner(msg)
          void loadAll()
        }}
      />
    </div>
  )
}
