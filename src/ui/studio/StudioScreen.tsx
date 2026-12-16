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
  rectSortingStrategy,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  ArrowLeft,
  Edit2,
  GripVertical,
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

interface SortableJarTileProps {
  jar: Jar
  trinketCount: number
  shapeClass: string
  onOpen: () => void
}

const SortableJarAppTile: React.FC<SortableJarTileProps> = ({
  jar,
  trinketCount,
  shapeClass,
  onOpen,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `jar:${jar.id}`,
    data: { type: 'jar', jarId: jar.id },
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.55 : 1,
    zIndex: isDragging ? 20 : undefined,
  }

  const Icon = resolveStudioIconComponent(jar.icon)
  const swatch = getColorSwatch(jar.color)

  return (
    <div ref={setNodeRef} style={style} className="flex flex-col items-center gap-1.5 relative">
      <div className="relative flex flex-col items-center gap-1.5">
        <button
          type="button"
          onClick={onOpen}
          className="flex flex-col items-center gap-1.5 text-center transition-transform active:scale-95"
        >
          <span
            className={`w-14 h-14 ${shapeClass} flex items-center justify-center border-2 border-[var(--color-line)] shadow-sm`}
            style={{ backgroundColor: swatch?.hex ?? 'var(--color-surface)' }}
          >
            <Icon size={24} className="text-[var(--color-ink)]" />
          </span>
          <span className="max-w-[96px]">
            <span className="block text-xs font-bold text-[var(--color-ink)] leading-tight line-clamp-2">
              {jar.title}
            </span>
            <span className="block text-[10px] text-[var(--color-ink-soft)]">
              {trinketCount} trinket{trinketCount === 1 ? '' : 's'}
            </span>
          </span>
        </button>

        {/* Subtle lift handle in top-right corner for reordering jars */}
        <button
          type="button"
          data-icon-id="form_drag_reorder"
          aria-label={`Reorder ${jar.title}`}
          {...attributes}
          {...listeners}
          className="absolute -top-1.5 -right-1.5 w-6 h-6 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] flex items-center justify-center shadow-xs touch-none cursor-grab active:cursor-grabbing"
        >
          <GripVertical size={12} />
        </button>
      </div>
    </div>
  )
}

export const StudioScreen: React.FC<StudioScreenProps> = ({
  onBack,
  initialTab = 'jars',
  initialOpenImport = false,
  initialSample,
}) => {
  const [themeId] = useSetting('themeId')
  const draft = useStudioDraft()

  const [tab, setTab] = useState<StudioTab>(initialTab)
  const [selectedJarId, setSelectedJarId] = useState<string | null>(null)
  const [jarViewMode, setJarViewMode] = useState<JarDefaultView>('icons')
  const [isolatedTrinketId, setIsolatedTrinketId] = useState<string | null>(null)
  const [selectedTrinketId, setSelectedTrinketId] = useState<string | null>(null)
  const [selectedQubitId, setSelectedQubitId] = useState<string | null>(null)

  const [jarModalOpen, setJarModalOpen] = useState(false)
  const [editingJar, setEditingJar] = useState<Jar | null>(null)
  const [importModalOpen, setImportModalOpen] = useState(initialOpenImport)
  const [summaryModalOpen, setSummaryModalOpen] = useState(false)
  const [unsavedExitOpen, setUnsavedExitOpen] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 140, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  useEffect(() => {
    if (selectedJarId && !draft.activeJars.some((j) => j.id === selectedJarId)) {
      setSelectedJarId(null)
      setIsolatedTrinketId(null)
    }
  }, [draft.activeJars, selectedJarId])

  useEffect(() => {
    if (!banner) return
    const t = window.setTimeout(() => setBanner(null), 2600)
    return () => window.clearTimeout(t)
  }, [banner])

  const selectedJar = useMemo(
    () => (selectedJarId ? draft.activeJars.find((j) => j.id === selectedJarId) ?? null : null),
    [draft.activeJars, selectedJarId]
  )

  const jarTrinkets = useMemo(
    () =>
      selectedJar ? draft.activeTrinkets.filter((t) => t.jarId === selectedJar.id) : [],
    [draft.activeTrinkets, selectedJar]
  )

  const isolatedTrinket = useMemo(
    () =>
      isolatedTrinketId ? jarTrinkets.find((t) => t.id === isolatedTrinketId) ?? null : null,
    [jarTrinkets, isolatedTrinketId]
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
    if (tab === 'jars' && isolatedTrinketId) {
      setIsolatedTrinketId(null)
      return
    }
    if (tab === 'jars' && selectedJarId) {
      setSelectedJarId(null)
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

  const handleJarDragEnd = (event: DragEndEvent) => {
    const { active, over } = event
    if (!over || active.id === over.id) return
    const activeJarId = (active.data.current as { jarId?: string } | undefined)?.jarId
    const overJarId = (over.data.current as { jarId?: string } | undefined)?.jarId
    if (!activeJarId || !overJarId) return
    const ids = draft.activeJars.map((j) => j.id)
    const oldIdx = ids.indexOf(activeJarId)
    const newIdx = ids.indexOf(overJarId)
    if (oldIdx >= 0 && newIdx >= 0 && oldIdx !== newIdx) {
      draft.reorderJars(arrayMove(ids, oldIdx, newIdx))
    }
  }

  const handleFormDragEnd = (event: DragEndEvent) => {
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
      setJarViewMode(created.defaultView)
      setIsolatedTrinketId(null)
      setBanner(`Added jar "${created.title}" to draft`)
    }
  }

  const handleConfirmSummarySave = async () => {
    setErrorBanner(null)
    try {
      await draft.applySave()
      setSummaryModalOpen(false)
      setSelectedQubitId(null)
      setSelectedTrinketId(null)
      setBanner('Studio changes saved.')
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to save studio changes.')
    }
  }

  const iconShapeClass = getAppIconShapeClass(themeId)
  const meaningConflictIds = useMemo(
    () => new Set(draft.meaningConflictById.keys()),
    [draft.meaningConflictById]
  )

  const sheetOpen = Boolean(selectedQubit || selectedTrinket)

  return (
    <div className={`space-y-4 ${sheetOpen ? 'pb-80' : 'pb-24'}`}>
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
              Edit layout cleanly · Past answers preserved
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

      {errorBanner && (
        <div className="rounded-2xl border border-[var(--color-danger)]/50 bg-[var(--color-danger)]/10 px-3 py-2 text-xs font-semibold text-[var(--color-danger)]">
          {errorBanner}
        </div>
      )}

      {/* Top Level Tabs: Jars | Libraries | Retired */}
      <div className="grid grid-cols-3 gap-1.5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-1">
        {(
          [
            { id: 'jars', label: `Jars (${draft.activeJars.length})` },
            { id: 'libraries', label: `Libraries (${draft.libraries.length})` },
            {
              id: 'retired',
              label: `Retired (${
                draft.retiredJars.length +
                draft.retiredTrinkets.length +
                draft.retiredQubits.length
              })`,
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

      {/* JARS VIEW */}
      {tab === 'jars' && (
        <div className="space-y-3">
          {draft.loading ? (
            <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)]">
              Loading Studio...
            </div>
          ) : !selectedJar ? (
            /* Home-Style App-Icon Jar Grid with Drag Reordering */
            <div className="space-y-3">
              {draft.activeJars.length === 0 ? (
                <div className="sticker-card p-6 text-center space-y-3">
                  <p className="text-sm font-bold text-[var(--color-ink)]">No jars yet</p>
                  <p className="text-xs text-[var(--color-ink-soft)]">
                    Create your first Jar or import the Starter Studio JSON.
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
                <div className="rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3">
                  <p className="text-[11px] text-[var(--color-ink-soft)]">
                    Tap a jar to edit its trinkets, or lift via the corner handle to reorder jars.
                  </p>

                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleJarDragEnd}
                  >
                    <SortableContext
                      items={draft.activeJars.map((j) => `jar:${j.id}`)}
                      strategy={rectSortingStrategy}
                    >
                      <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-3 gap-y-5 pt-1">
                        {draft.activeJars.map((jar) => (
                          <SortableJarAppTile
                            key={jar.id}
                            jar={jar}
                            shapeClass={iconShapeClass}
                            trinketCount={
                              draft.activeTrinkets.filter((t) => t.jarId === jar.id).length
                            }
                            onOpen={() => {
                              setSelectedQubitId(null)
                              setSelectedTrinketId(null)
                              setIsolatedTrinketId(null)
                              setSelectedJarId(jar.id)
                              setJarViewMode(jar.defaultView)
                            }}
                          />
                        ))}

                        {/* + Add New Jar Tile */}
                        <button
                          type="button"
                          onClick={() => {
                            setEditingJar(null)
                            setJarModalOpen(true)
                          }}
                          className="flex flex-col items-center gap-1.5 text-center transition-transform active:scale-95"
                        >
                          <span
                            className={`w-14 h-14 ${iconShapeClass} flex items-center justify-center border-2 border-dashed border-[var(--color-accent)] bg-[var(--color-bg)] text-[var(--color-accent)]`}
                          >
                            <Plus size={22} />
                          </span>
                          <span className="text-xs font-bold text-[var(--color-accent)]">
                            Add jar
                          </span>
                        </button>
                      </div>
                    </SortableContext>
                  </DndContext>
                </div>
              )}
            </div>
          ) : (
            /* Selected Jar Editor View */
            <div className="space-y-3">
              {/* Jar Header Bar */}
              <div className="flex items-center justify-between gap-2 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2">
                <div className="flex items-center gap-1.5 min-w-0">
                  <button
                    type="button"
                    data-icon-id="back_arrow"
                    onClick={() => {
                      setSelectedQubitId(null)
                      setSelectedTrinketId(null)
                      setIsolatedTrinketId(null)
                      setSelectedJarId(null)
                    }}
                    className="p-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] shrink-0"
                    aria-label="Back to jars grid"
                  >
                    <ArrowLeft size={13} />
                  </button>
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
                    className="p-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] shrink-0"
                  >
                    <Edit2 size={12} />
                  </button>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <div className="flex items-center rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5">
                    <button
                      type="button"
                      aria-label="Studio icons view"
                      onClick={() => {
                        setSelectedQubitId(null)
                        setSelectedTrinketId(null)
                        setIsolatedTrinketId(null)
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
                      onClick={() => {
                        setIsolatedTrinketId(null)
                        setJarViewMode('form')
                      }}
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
                      setSelectedQubitId(null)
                      setSelectedTrinketId(created.id)
                      if (jarViewMode === 'icons') {
                        setIsolatedTrinketId(created.id)
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
                  >
                    <Plus size={13} />
                    <span>Trinket</span>
                  </button>
                </div>
              </div>

              {jarTrinkets.length === 0 ? (
                <div className="sticker-card p-6 text-center space-y-2">
                  <p className="text-xs text-[var(--color-ink-soft)]">
                    No trinkets in {selectedJar.title} yet.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      const created = draft.createTrinket(selectedJar.id)
                      setIsolatedTrinketId(created.id)
                      setSelectedTrinketId(created.id)
                    }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-accent)]"
                  >
                    <Plus size={13} />
                    <span>Add first trinket</span>
                  </button>
                </div>
              ) : jarViewMode === 'icons' ? (
                isolatedTrinket ? (
                  /* Isolated Single Trinket Bento Editor (not dumped into full form list!) */
                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedQubitId(null)
                        setSelectedTrinketId(null)
                        setIsolatedTrinketId(null)
                      }}
                      className="inline-flex items-center gap-1 text-xs font-bold text-[var(--color-accent)]"
                    >
                      <ArrowLeft size={13} />
                      <span>All trinkets in {selectedJar.title}</span>
                    </button>

                    <DndContext
                      sensors={sensors}
                      collisionDetection={closestCenter}
                      onDragEnd={handleFormDragEnd}
                    >
                      <SortableContext
                        items={[`trinket:${isolatedTrinket.id}`]}
                        strategy={verticalListSortingStrategy}
                      >
                        <EditorTrinketBox
                          trinket={isolatedTrinket}
                          qubits={qubitsByTrinket.get(isolatedTrinket.id) ?? []}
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
                      </SortableContext>
                    </DndContext>
                  </div>
                ) : (
                  /* Trinket App Icons Grid */
                  <div className="rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4">
                    <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-3 gap-y-5">
                      {jarTrinkets.map((t: Trinket) => {
                        const TIcon = resolveStudioIconComponent(t.icon)
                        const swatch = getColorSwatch(t.color ?? 'amber')
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => {
                              setIsolatedTrinketId(t.id)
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
                )
              ) : (
                /* Form View: All Trinkets of Jar in Bento Editor */
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragEnd={handleFormDragEnd}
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
              Nothing retired yet. Retiring sets an end date while keeping historical answers.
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

      {/* Non-Blocking Bottom-Anchored Sheets */}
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
          if (isolatedTrinketId === tId) setIsolatedTrinketId(null)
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
        onRetire={(qId) => {
          draft.retireQubit(qId)
          setSelectedQubitId(null)
        }}
        onClose={() => setSelectedQubitId(null)}
      />

      {/* Full-Width 50/50 Bottom Bar (replaces bottom Navbar inside Studio) */}
      <footer className="fixed bottom-0 inset-x-0 z-30 border-t-2 border-[var(--color-line)] bg-[var(--color-surface)] pb-[env(safe-area-inset-bottom)]">
        <div className="max-w-[440px] mx-auto grid grid-cols-2">
          <button
            type="button"
            disabled={!draft.diff.hasChanges}
            onClick={() => {
              draft.discardDraft()
              setSelectedQubitId(null)
              setSelectedTrinketId(null)
              setErrorBanner(null)
              setBanner('Draft edits discarded.')
            }}
            className="h-14 text-xs font-bold text-[var(--color-ink-soft)] border-r border-[var(--color-line)] disabled:opacity-45 hover:bg-[var(--color-bg)] transition-colors"
          >
            Discard
          </button>

          <button
            type="button"
            disabled={!draft.diff.hasChanges}
            onClick={() => setSummaryModalOpen(true)}
            className={`h-14 text-xs font-bold transition-colors disabled:opacity-45 ${
              draft.diff.hasChanges
                ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                : 'text-[var(--color-ink-soft)]'
            }`}
          >
            Save{draft.diff.hasChanges ? ` (${draft.diff.summaryLines.length + draft.diff.meaningChangeWarnings.length})` : ''}
          </button>
        </div>
      </footer>

      {/* Jar Settings Modal */}
      {jarModalOpen && (
        <JarEditorModal
          key={editingJar?.id ?? 'new-jar'}
          isOpen={jarModalOpen}
          initialJar={editingJar}
          showCycleOption={draft.cycleEnabled}
          onClose={() => setJarModalOpen(false)}
          onSave={handleSaveJarModal}
          onRetire={(jId) => {
            draft.retireJar(jId)
            setSelectedJarId(null)
          }}
        />
      )}

      {/* Detailed Change Summary Modal */}
      <StudioChangeSummaryModal
        isOpen={summaryModalOpen}
        diff={draft.diff}
        isSaving={draft.saving}
        onConfirmSave={() => void handleConfirmSummarySave()}
        onCancel={() => setSummaryModalOpen(false)}
      />

      {/* Unsaved Exit Prompt */}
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
              Review &amp; save your pending edits, or discard before leaving?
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
