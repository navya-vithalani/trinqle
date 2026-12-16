import React, { useEffect, useMemo, useState } from 'react'
import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import {
  Archive,
  ArrowLeft,
  Check,
  Edit2,
  FolderKanban,
  LayoutGrid,
  List,
  Plus,
  Redo2,
  RotateCcw,
  Undo2,
  Upload,
} from 'lucide-react'
import { LibraryRepository } from '../../data/repositories'
import type { Jar, JarDefaultView, Qubit, Trinket } from '../../data/types'
import { getAppIconShapeClass } from '../../core/appIconShape'
import { getColorSwatch } from '../../core/colors'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { resolveStudioIconComponent } from '../../core/questionIcons'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import { EditorTrinketBox } from './EditorTrinketBox'
import { JarEditorModal, type JarDraftInput } from './JarEditorModal'
import { LibraryManagerView } from './LibraryManagerView'
import { QubitSheet } from './QubitSheet'
import { StudioChangeSummaryModal } from './StudioChangeSummaryModal'
import { StudioImportExportModal } from './StudioImportExportModal'
import { TrinketSheet } from './TrinketSheet'
import { useStudioDraft } from './useStudioDraft'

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
  const [themeId] = useSetting('themeId')
  const draft = useStudioDraft()

  const [tab, setTab] = useState<StudioTab>(initialTab)
  const [selectedJarId, setSelectedJarId] = useState<string>('')
  const [jarViewMode, setJarViewMode] = useState<JarDefaultView>('form')
  const [selectedTrinketId, setSelectedTrinketId] = useState<string | null>(null)
  const [selectedQubitId, setSelectedQubitId] = useState<string | null>(null)

  const [jarModalOpen, setJarModalOpen] = useState(false)
  const [editingJar, setEditingJar] = useState<Jar | null>(null)
  const [importModalOpen, setImportModalOpen] = useState(initialOpenImport)
  const [summaryModalOpen, setSummaryModalOpen] = useState(false)
  const [unsavedExitOpen, setUnsavedExitOpen] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 140, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  // Keep selected Jar valid when activeJars load/change
  useEffect(() => {
    if (draft.activeJars.length === 0) {
      setSelectedJarId('')
      return
    }
    if (!draft.activeJars.some((j) => j.id === selectedJarId)) {
      const first = draft.activeJars[0]
      setSelectedJarId(first.id)
      setJarViewMode(first.defaultView === 'icons' ? 'icons' : 'form')
    }
  }, [draft.activeJars, selectedJarId])

  useEffect(() => {
    if (!banner) return
    const t = window.setTimeout(() => setBanner(null), 2600)
    return () => window.clearTimeout(t)
  }, [banner])

  const selectedJar = useMemo(
    () => draft.activeJars.find((j) => j.id === selectedJarId) ?? null,
    [draft.activeJars, selectedJarId]
  )

  const jarTrinkets = useMemo(
    () => draft.activeTrinkets.filter((t) => t.jarId === selectedJar?.id),
    [draft.activeTrinkets, selectedJar?.id]
  )

  const qubitsByTrinket = useMemo(() => {
    const map = new Map<string, Qubit[]>()
    for (const q of draft.activeQubits) {
      map.set(q.trinketId, [...(map.get(q.trinketId) ?? []), q])
    }
    return map
  }, [draft.activeQubits])

  const origQubitsById = useMemo(
    () => new Map(draft.original.qubits.map((q) => [q.id, q])),
    [draft.original.qubits]
  )

  const selectedTrinket = useMemo(
    () => draft.activeTrinkets.find((t) => t.id === selectedTrinketId) ?? null,
    [draft.activeTrinkets, selectedTrinketId]
  )

  const selectedQubit = useMemo(
    () => draft.activeQubits.find((q) => q.id === selectedQubitId) ?? null,
    [draft.activeQubits, selectedQubitId]
  )

  const selectedQubitTrinket = useMemo(
    () =>
      selectedQubit
        ? draft.activeTrinkets.find((t) => t.id === selectedQubit.trinketId) ?? null
        : null,
    [draft.activeTrinkets, selectedQubit]
  )

  const handleRequestBack = () => {
    if (selectedQubitId || selectedTrinketId) {
      setSelectedQubitId(null)
      setSelectedTrinketId(null)
      return
    }
    if (draft.diff.hasChanges) {
      setUnsavedExitOpen(true)
      return
    }
    onBack?.()
  }

  useBackLayer(
    Boolean(onBack) && !jarModalOpen && !importModalOpen && !summaryModalOpen && !unsavedExitOpen,
    handleRequestBack,
    { scrollLock: false }
  )
  useBackLayer(unsavedExitOpen, () => setUnsavedExitOpen(false), { scrollLock: true })

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id || !selectedJar) return

    const activeData = active.data.current as
      | { type?: 'trinket' | 'qubit'; trinketId?: string; qubitId?: string }
      | undefined
    const overData = over.data.current as
      | { type?: 'trinket' | 'qubit'; trinketId?: string; qubitId?: string }
      | undefined

    if (activeData?.type === 'trinket' && overData?.type === 'trinket') {
      const ids = jarTrinkets.map((t) => t.id)
      const oldIdx = ids.indexOf(activeData.trinketId ?? '')
      const newIdx = ids.indexOf(overData.trinketId ?? '')
      if (oldIdx >= 0 && newIdx >= 0 && oldIdx !== newIdx) {
        draft.reorderTrinkets(selectedJar.id, arrayMove(ids, oldIdx, newIdx))
      }
      return
    }

    if (
      activeData?.type === 'qubit' &&
      overData?.type === 'qubit' &&
      activeData.trinketId &&
      activeData.trinketId === overData.trinketId
    ) {
      const trQubits = qubitsByTrinket.get(activeData.trinketId) ?? []
      const ids = trQubits.map((q) => q.id)
      const oldIdx = ids.indexOf(activeData.qubitId ?? '')
      const newIdx = ids.indexOf(overData.qubitId ?? '')
      if (oldIdx >= 0 && newIdx >= 0 && oldIdx !== newIdx) {
        draft.reorderQubits(activeData.trinketId, arrayMove(ids, oldIdx, newIdx))
      }
    }
  }

  const handleSaveJarModal = async (input: JarDraftInput) => {
    if (editingJar) {
      draft.updateJar(editingJar.id, input)
      setBanner(`Updated jar "${input.title}" in draft`)
    } else {
      const created = draft.createJar(input)
      setSelectedJarId(created.id)
      setJarViewMode(created.defaultView === 'icons' ? 'icons' : 'form')
      setBanner(`Added jar "${created.title}" to draft`)
    }
  }

  const iconShapeClass = getAppIconShapeClass(themeId)
  const meaningConflictIds = useMemo(
    () => new Set(draft.meaningConflictById.keys()),
    [draft.meaningConflictById]
  )

  const sheetOpen = Boolean(selectedQubit || selectedTrinket)

  return (
    <div
      className={`space-y-4 ${
        sheetOpen ? 'pb-80' : draft.diff.hasChanges ? 'pb-28' : 'pb-16'
      }`}
    >
      {/* Top Studio Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {onBack && (
            <button
              type="button"
              data-icon-id="back_arrow"
              aria-label={getIconAriaLabel('back_arrow')}
              onClick={handleRequestBack}
              className="p-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] shrink-0"
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-[var(--color-ink)] truncate">Studio</h1>
            <p className="text-[11px] text-[var(--color-ink-soft)] truncate">
              Bento builder · Changes review in summary before saving
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            data-icon-id="form_undo"
            disabled={!draft.canUndo}
            aria-label={getIconAriaLabel('form_undo')}
            onClick={draft.undo}
            className="p-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] disabled:opacity-35"
          >
            <Undo2 size={14} />
          </button>
          <button
            type="button"
            data-icon-id="form_redo"
            disabled={!draft.canRedo}
            aria-label={getIconAriaLabel('form_redo')}
            onClick={draft.redo}
            className="p-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] disabled:opacity-35"
          >
            <Redo2 size={14} />
          </button>
          <button
            type="button"
            data-icon-id="form_import_pack"
            onClick={() => setImportModalOpen(true)}
            aria-label="Import or Export Studio"
            className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-ink)]"
          >
            <Upload size={13} />
            <span className="hidden sm:inline">Import/Export</span>
          </button>
        </div>
      </div>

      {banner && (
        <div className="rounded-2xl border border-[var(--color-accent)]/40 bg-[var(--color-accent)]/10 px-3 py-2 text-xs font-semibold text-[var(--color-ink)]">
          {banner}
        </div>
      )}

      {/* Top Level Studio Tabs: Jars | Libraries | Retired */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-1">
        {(
          [
            { id: 'jars', label: `Jars (${draft.activeJars.length})`, icon: FolderKanban },
            { id: 'libraries', label: `Libraries (${draft.libraries.length})`, icon: FolderKanban },
            {
              id: 'retired',
              label: `Retired (${
                draft.retiredJars.length +
                draft.retiredTrinkets.length +
                draft.retiredQubits.length
              })`,
              icon: Archive,
            },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setSelectedQubitId(null)
              setSelectedTrinketId(null)
              setTab(t.id)
            }}
            className={`py-2 rounded-xl text-xs font-bold transition-colors ${
              tab === t.id
                ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                : 'text-[var(--color-ink-soft)]'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* JARS BENTO STUDIO */}
      {tab === 'jars' && (
        <div className="space-y-3">
          {/* Jar Selector Strip */}
          <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
            {draft.activeJars.map((jar) => {
              const Icon = resolveStudioIconComponent(jar.icon)
              const swatch = getColorSwatch(jar.color)
              const active = jar.id === selectedJar?.id
              return (
                <button
                  key={jar.id}
                  type="button"
                  onClick={() => {
                    setSelectedQubitId(null)
                    setSelectedTrinketId(null)
                    setSelectedJarId(jar.id)
                    setJarViewMode(jar.defaultView === 'icons' ? 'icons' : 'form')
                  }}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full border text-xs font-bold transition-colors ${
                    active
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                      : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                  }`}
                >
                  <span
                    className="w-5 h-5 rounded-full border border-[var(--color-line)] flex items-center justify-center shrink-0"
                    style={{ backgroundColor: swatch?.hex }}
                  >
                    <Icon size={11} className="text-[var(--color-ink)]" />
                  </span>
                  <span>{jar.title}</span>
                </button>
              )
            })}

            <button
              type="button"
              onClick={() => {
                setEditingJar(null)
                setJarModalOpen(true)
              }}
              className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-full border border-dashed border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-accent)]"
            >
              <Plus size={13} />
              <span>Jar</span>
            </button>
          </div>

          {draft.loading ? (
            <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)]">
              Loading Studio...
            </div>
          ) : !selectedJar ? (
            <div className="sticker-card p-6 text-center space-y-3">
              <p className="text-sm font-bold text-[var(--color-ink)]">No jars yet</p>
              <p className="text-xs text-[var(--color-ink-soft)]">
                Create your first Jar or import the Starter Studio pack to get started.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setEditingJar(null)
                    setJarModalOpen(true)
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
                >
                  <Plus size={14} />
                  <span>New Jar</span>
                </button>
                <button
                  type="button"
                  onClick={() => setImportModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)]"
                >
                  <Upload size={14} />
                  <span>Import Starter</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Jar Header Bar: Jar Settings + Icons/Form Editor View Toggle */}
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="text-sm font-bold text-[var(--color-ink)] truncate">
                    {selectedJar.title}
                  </h2>
                  <button
                    type="button"
                    data-icon-id="form_question_options"
                    aria-label={`Edit ${selectedJar.title} jar`}
                    onClick={() => {
                      setEditingJar(selectedJar)
                      setJarModalOpen(true)
                    }}
                    className="p-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                  >
                    <Edit2 size={12} />
                  </button>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {/* Icons | Form View Switch */}
                  <div className="flex items-center rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5">
                    <button
                      type="button"
                      aria-label="Studio icons view"
                      onClick={() => {
                        setSelectedQubitId(null)
                        setSelectedTrinketId(null)
                        setJarViewMode('icons')
                      }}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold transition-colors ${
                        jarViewMode === 'icons'
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                          : 'text-[var(--color-ink-soft)]'
                      }`}
                    >
                      <LayoutGrid size={12} />
                      <span>Icons</span>
                    </button>
                    <button
                      type="button"
                      aria-label="Studio form view"
                      onClick={() => setJarViewMode('form')}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-full text-[11px] font-bold transition-colors ${
                        jarViewMode === 'form'
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                          : 'text-[var(--color-ink-soft)]'
                      }`}
                    >
                      <List size={12} />
                      <span>Form</span>
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      const created = draft.createTrinket(selectedJar.id)
                      setJarViewMode('form')
                      setSelectedQubitId(null)
                      setSelectedTrinketId(created.id)
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
                  >
                    <Plus size={13} />
                    <span>Trinket</span>
                  </button>
                </div>
              </div>

              {/* ICONS VIEW OR V2 BENTO FORM EDITOR VIEW */}
              {jarTrinkets.length === 0 ? (
                <div className="sticker-card p-6 text-center space-y-2">
                  <p className="text-xs text-[var(--color-ink-soft)]">
                    No trinkets in {selectedJar.title} yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const created = draft.createTrinket(selectedJar.id)
                      setJarViewMode('form')
                      setSelectedTrinketId(created.id)
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-accent)]"
                  >
                    <Plus size={13} />
                    <span>Add first trinket</span>
                  </button>
                </div>
              ) : jarViewMode === 'icons' ? (
                <div className="rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
                  <p className="text-[11px] text-[var(--color-ink-soft)] mb-3">
                    Tap any trinket icon to open and edit it in V2 Bento Form view.
                  </p>
                  <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-3 gap-y-5">
                    {jarTrinkets.map((t: Trinket) => {
                      const TIcon = resolveStudioIconComponent(t.icon)
                      const swatch = getColorSwatch(t.color ?? selectedJar.color)
                      return (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => {
                            setJarViewMode('form')
                            setSelectedQubitId(null)
                            setSelectedTrinketId(t.id)
                          }}
                          className="flex flex-col items-center gap-1.5 text-center transition-transform active:scale-95"
                        >
                          <span
                            className={`w-14 h-14 ${iconShapeClass} flex items-center justify-center border-2 border-[var(--color-line)] shadow-sm`}
                            style={{ backgroundColor: swatch?.hex }}
                          >
                            <TIcon size={24} className="text-[var(--color-ink)]" />
                          </span>
                          <span className="text-xs font-bold text-[var(--color-ink)] leading-tight line-clamp-2 max-w-[96px]">
                            {t.title}
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              ) : (
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleDragEnd}
                >
                  <SortableContext
                    items={jarTrinkets.map((t) => `trinket:${t.id}`)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="space-y-3">
                      {jarTrinkets.map((t) => (
                        <EditorTrinketBox
                          key={t.id}
                          trinket={t}
                          jarColorKey={selectedJar.color}
                          qubits={qubitsByTrinket.get(t.id) ?? []}
                          selectedTrinketId={selectedTrinketId}
                          selectedQubitId={selectedQubitId}
                          meaningConflictIds={meaningConflictIds}
                          onSelectTrinket={(tId) => {
                            setSelectedQubitId(null)
                            setSelectedTrinketId((cur) => (cur === tId ? null : tId))
                          }}
                          onSelectQubit={(qId) => {
                            setSelectedTrinketId(null)
                            setSelectedQubitId((cur) => (cur === qId ? null : qId))
                          }}
                          onAddQubit={(tId) => {
                            const createdQ = draft.createQubit(tId, 'yesno')
                            setSelectedTrinketId(null)
                            setSelectedQubitId(createdQ.id)
                          }}
                        />
                      ))}
                    </div>
                  </SortableContext>
                </DndContext>
              )}
            </div>
          )}
        </div>
      )}

      {/* LIBRARIES TAB */}
      {tab === 'libraries' && <LibraryManagerView onChanged={draft.refreshLibraries} />}

      {/* RETIRED TAB */}
      {tab === 'retired' && (
        <div className="space-y-3">
          {draft.retiredJars.length === 0 &&
          draft.retiredTrinkets.length === 0 &&
          draft.retiredQubits.length === 0 ? (
            <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)]">
              Nothing retired yet. Retiring sets an end date while keeping all historical answers.
            </div>
          ) : (
            <div className="space-y-2">
              {draft.retiredJars.map((j) => (
                <div
                  key={j.id}
                  className="sticker-card p-3 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-bold text-[var(--color-ink)]">Jar: {j.title}</p>
                    <p className="text-[11px] text-[var(--color-ink-soft)]">
                      Retired {j.validTo}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => draft.restoreJar(j.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
                  >
                    <RotateCcw size={12} />
                    <span>Restore</span>
                  </button>
                </div>
              ))}
              {draft.retiredTrinkets.map((t) => (
                <div
                  key={t.id}
                  className="sticker-card p-3 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-bold text-[var(--color-ink)]">
                      Trinket: {t.title}
                    </p>
                    <p className="text-[11px] text-[var(--color-ink-soft)]">
                      Retired {t.validTo}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => draft.restoreTrinket(t.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
                  >
                    <RotateCcw size={12} />
                    <span>Restore</span>
                  </button>
                </div>
              ))}
              {draft.retiredQubits.map((q) => (
                <div
                  key={q.id}
                  className="sticker-card p-3 flex items-center justify-between gap-2"
                >
                  <div>
                    <p className="text-xs font-bold text-[var(--color-ink)]">
                      Qubit: {q.title} ({q.kind})
                    </p>
                    <p className="text-[11px] text-[var(--color-ink-soft)]">
                      Retired {q.validTo}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => draft.restoreQubit(q.id)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
                  >
                    <RotateCcw size={12} />
                    <span>Restore</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Non-blocking 1/3 Screen Bottom Sheets for Trinket & Qubit */}
      <TrinketSheet
        isOpen={Boolean(selectedTrinket)}
        trinket={selectedTrinket}
        jars={draft.activeJars}
        allTrinkets={draft.activeTrinkets}
        libraries={draft.libraries}
        itemsByLibrary={draft.itemsByLibrary}
        pinnedCountOtherThanCurrent={
          draft.activeTrinkets.filter((t) => t.pinToCapture && t.id !== selectedTrinket?.id).length
        }
        cycleModuleEnabled={draft.cycleEnabled}
        onChange={draft.updateTrinket}
        onRetire={(tId) => {
          draft.retireTrinket(tId)
          setSelectedTrinketId(null)
        }}
        onClose={() => setSelectedTrinketId(null)}
      />

      <QubitSheet
        isOpen={Boolean(selectedQubit && selectedQubitTrinket)}
        qubit={selectedQubit}
        originalQubit={selectedQubit ? origQubitsById.get(selectedQubit.id) ?? null : null}
        meaningConflictReason={
          selectedQubit ? draft.meaningConflictById.get(selectedQubit.id) ?? null : null
        }
        trinket={selectedQubitTrinket}
        sameTrinketQubits={
          selectedQubitTrinket ? qubitsByTrinket.get(selectedQubitTrinket.id) ?? [] : []
        }
        libraries={draft.libraries}
        itemsByLibrary={draft.itemsByLibrary}
        cycleModuleEnabled={draft.cycleEnabled}
        onOpenLibraryManager={() => {
          setSelectedQubitId(null)
          setTab('libraries')
        }}
        onCreateLibrary={async (name) => {
          const lib = await new LibraryRepository().createLibrary({ name })
          await draft.refreshLibraries()
          return lib
        }}
        onChange={draft.updateQubit}
        onRetireAndReplace={(oldId, replacement) => {
          const created = draft.retireAndReplaceQubit(oldId, replacement)
          setSelectedQubitId(created.id)
          setBanner('Created replacement qubit while retiring old one cleanly.')
        }}
        onRetire={(qId) => {
          draft.retireQubit(qId)
          setSelectedQubitId(null)
        }}
        onClose={() => setSelectedQubitId(null)}
      />

      {/* Sticky Footer Draft Save / Discard Bar */}
      {tab === 'jars' && draft.diff.hasChanges && (
        <div className="fixed bottom-0 inset-x-0 z-30 border-t-2 border-[var(--color-line)] bg-[var(--color-surface)]/95 backdrop-blur-md px-4 py-2.5 pb-[calc(0.65rem+env(safe-area-inset-bottom))]">
          <div className="max-w-md mx-auto flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                draft.discardDraft()
                setSelectedQubitId(null)
                setSelectedTrinketId(null)
                setBanner('Studio draft edits discarded.')
              }}
              className="px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink-soft)]"
            >
              Discard ({draft.diff.summaryLines.length})
            </button>
            <button
              type="button"
              onClick={() => setSummaryModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold shadow-sm"
            >
              <Check size={14} />
              <span>Save studio ({draft.diff.summaryLines.length})</span>
            </button>
          </div>
        </div>
      )}

      {/* Jar Settings Modal */}
      {jarModalOpen && (
        <JarEditorModal
          key={editingJar?.id ?? 'new-jar'}
          isOpen={jarModalOpen}
          initialJar={editingJar}
          showCycleOption={draft.cycleEnabled}
          onClose={() => setJarModalOpen(false)}
          onSave={handleSaveJarModal}
        />
      )}

      {/* Save Change Summary Modal */}
      <StudioChangeSummaryModal
        isOpen={summaryModalOpen}
        diff={draft.diff}
        isSaving={draft.saving}
        onConfirmSave={async () => {
          await draft.applySave()
          setSummaryModalOpen(false)
          setBanner('Studio changes saved.')
        }}
        onCancel={() => setSummaryModalOpen(false)}
      />

      {/* Unsaved Exit Guard */}
      {unsavedExitOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/45"
          role="dialog"
          aria-modal="true"
          aria-label="Unsaved studio changes"
        >
          <div className="w-full max-w-xs rounded-3xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Unsaved studio draft</h3>
            <p className="text-xs text-[var(--color-ink-soft)]">
              You have {draft.diff.summaryLines.length} pending studio change(s). Review &amp;
              save, or discard before leaving?
            </p>
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setUnsavedExitOpen(false)
                  setSummaryModalOpen(true)
                }}
                className="w-full py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
              >
                Review &amp; Save
              </button>
              <button
                type="button"
                onClick={() => {
                  draft.discardDraft()
                  setUnsavedExitOpen(false)
                  onBack?.()
                }}
                className="w-full py-2 rounded-xl border border-[var(--color-danger)]/50 text-[var(--color-danger)] text-xs font-bold"
              >
                Discard &amp; Exit
              </button>
              <button
                type="button"
                onClick={() => setUnsavedExitOpen(false)}
                className="w-full py-1.5 rounded-xl border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
              >
                Keep editing
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Studio JSON Import & Export */}
      <StudioImportExportModal
        isOpen={importModalOpen}
        initialSample={initialSample}
        onClose={() => setImportModalOpen(false)}
        onImported={async (msg) => {
          setBanner(msg)
          await draft.reload()
        }}
      />
    </div>
  )
}
