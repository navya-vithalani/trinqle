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
  LayoutGrid,
  Plus,
  Redo2,
  RotateCcw,
  Undo2,
  Upload,
  X,
} from 'lucide-react'
import type { Qubit } from '../../data/types'
import { getAppIconShapeClass } from '../../core/appIconShape'
import { getColorSwatch } from '../../core/colors'
import { getIconAriaLabel } from '../../core/iconRegistry'
import {
  reorderQubitsWithChoiceBlock,
} from '../../core/choiceGroup'
import { resolveStudioIconComponent } from '../../core/questionIcons'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import { EditorTrinketBox } from './EditorTrinketBox'
import { JarEditorModal } from './JarEditorModal'
import { LibraryManagerView } from './LibraryManagerView'
import { QubitSheet } from './QubitSheet'
import { StudioChangeSummaryModal } from './StudioChangeSummaryModal'
import { StudioGalleryModal } from './StudioGalleryModal'
import { StudioImportExportModal } from './StudioImportExportModal'
import { TrinketSheet } from './TrinketSheet'
import { useStudioDraft } from './useStudioDraft'

interface StudioScreenProps {
  onBack?: () => void
  initialTab?: 'jars' | 'libraries' | 'retired'
  initialOpenImport?: boolean
  initialSample?: 'starter'
  initialOpenGallery?: boolean
}

type StudioTab = 'jars' | 'libraries'

export const StudioScreen: React.FC<StudioScreenProps> = ({
  onBack,
  initialTab = 'jars',
  initialOpenImport = false,
  initialSample,
  initialOpenGallery = false,
}) => {
  const [themeId] = useSetting('themeId')
  const draft = useStudioDraft()

  const [tab, setTab] = useState<StudioTab>(initialTab === 'libraries' ? 'libraries' : 'jars')
  const [showRetiredView, setShowRetiredView] = useState<boolean>(initialTab === 'retired')
  const [isEditMode, setIsEditMode] = useState<boolean>(false)

  const [selectedJarId, setSelectedJarId] = useState<string | null>(null)
  const [editingJarId, setEditingJarId] = useState<string | null>(null)
  const [selectedTrinketId, setSelectedTrinketId] = useState<string | null>(null)
  const [selectedQubitId, setSelectedQubitId] = useState<string | null>(null)
  const [creatingItem, setCreatingItem] = useState<{
    kind: 'jar' | 'trinket' | 'qubit'
    id: string
  } | null>(null)

  const [importModalOpen, setImportModalOpen] = useState(initialOpenImport)
  const [galleryModalOpen, setGalleryModalOpen] = useState(initialOpenGallery)
  const [summaryModalOpen, setSummaryModalOpen] = useState(false)
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false)
  const [unsavedExitOpen, setUnsavedExitOpen] = useState(false)
  const [banner, setBanner] = useState<string | null>(null)
  const [errorBanner, setErrorBanner] = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 140, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  useEffect(() => {
    if (draft.activeJars.length === 0) {
      setSelectedJarId(null)
      return
    }
    if (!selectedJarId || !draft.activeJars.some((j) => j.id === selectedJarId)) {
      setSelectedJarId(draft.activeJars[0].id)
    }
  }, [draft.activeJars, selectedJarId])

  // Clear dangling selection/creation state after Undo, Redo, or Discard
  useEffect(() => {
    if (editingJarId && !draft.activeJars.some((j) => j.id === editingJarId)) {
      setEditingJarId(null)
    }
    if (selectedTrinketId && !draft.activeTrinkets.some((t) => t.id === selectedTrinketId)) {
      setSelectedTrinketId(null)
    }
    if (selectedQubitId && !draft.activeQubits.some((q) => q.id === selectedQubitId)) {
      setSelectedQubitId(null)
    }
    if (creatingItem) {
      const exists =
        creatingItem.kind === 'jar'
          ? draft.activeJars.some((j) => j.id === creatingItem.id)
          : creatingItem.kind === 'trinket'
            ? draft.activeTrinkets.some((t) => t.id === creatingItem.id)
            : draft.activeQubits.some((q) => q.id === creatingItem.id)
      if (!exists) setCreatingItem(null)
    }
  }, [
    draft.activeJars,
    draft.activeTrinkets,
    draft.activeQubits,
    editingJarId,
    selectedTrinketId,
    selectedQubitId,
    creatingItem,
  ])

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
    () => (selectedJar ? draft.activeTrinkets.filter((t) => t.jarId === selectedJar.id) : []),
    [draft.activeTrinkets, selectedJar]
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

  const retiredCount =
    draft.retiredJars.length + draft.retiredTrinkets.length + draft.retiredQubits.length

  const showEditControls = isEditMode || draft.diff.hasChanges

  const handleExitToProfile = () => {
    if (draft.diff.hasChanges) {
      setUnsavedExitOpen(true)
      return
    }
    onBack?.()
  }

  const handleRequestBack = () => {
    if (selectedQubitId || selectedTrinketId || editingJarId) {
      setSelectedQubitId(null)
      setSelectedTrinketId(null)
      setEditingJarId(null)
      return
    }
    if (showRetiredView) {
      setShowRetiredView(false)
      return
    }
    handleExitToProfile()
  }

  useBackLayer(Boolean(onBack), handleRequestBack, { scrollLock: false })
  useBackLayer(discardConfirmOpen, () => setDiscardConfirmOpen(false), { scrollLock: true })
  useBackLayer(unsavedExitOpen, () => setUnsavedExitOpen(false), { scrollLock: true })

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
      const reorderedIds = reorderQubitsWithChoiceBlock(
        trQubits,
        String(active.id),
        String(over.id)
      )
      draft.reorderQubits(activeData.trinketId, reorderedIds)
    }
  }

  const openSaveSummary = () => {
    const errors = draft.diff.validationErrors ?? []
    if (errors.length > 0) {
      setErrorBanner(errors[0])
      const badQubit = draft.activeQubits.find(
        (q) => q.kind === 'library' && !(q.config as { libraryId?: string }).libraryId
      )
      if (badQubit) {
        const tr = draft.activeTrinkets.find((t) => t.id === badQubit.trinketId)
        if (tr) setSelectedJarId(tr.jarId)
        setSelectedQubitId(badQubit.id)
        setIsEditMode(true)
      }
      return
    }
    setErrorBanner(null)
    setSummaryModalOpen(true)
  }

  const handleConfirmSummarySave = async () => {
    setErrorBanner(null)
    try {
      await draft.applySave()
      setSummaryModalOpen(false)
      setEditingJarId(null)
      setSelectedQubitId(null)
      setSelectedTrinketId(null)
      setCreatingItem(null)
      setIsEditMode(false)
      setBanner('Studio changes saved.')
    } catch (err) {
      setErrorBanner(err instanceof Error ? err.message : 'Unable to save studio changes.')
    }
  }

  const handleDiscardEdits = () => {
    draft.discardDraft()
    setDiscardConfirmOpen(false)
    setEditingJarId(null)
    setSelectedQubitId(null)
    setSelectedTrinketId(null)
    setCreatingItem(null)
    setErrorBanner(null)
    setIsEditMode(false)
    setBanner('Draft edits discarded.')
  }

  const iconShapeClass = getAppIconShapeClass(themeId)
  const meaningConflictIds = useMemo(
    () => new Set(draft.meaningConflictById.keys()),
    [draft.meaningConflictById]
  )

  const editingJar = useMemo(
    () => (editingJarId ? draft.activeJars.find((j) => j.id === editingJarId) ?? null : null),
    [draft.activeJars, editingJarId]
  )

  const sheetOpen = Boolean(selectedQubit || selectedTrinket || editingJar)
  const changeCount =
    draft.diff.summaryLines.length +
    draft.diff.meaningChangeWarnings.length +
    (draft.diff.jarLayoutWarnings?.length ?? 0)

  return (
    <div className={`space-y-3 pt-[env(safe-area-inset-top)] ${sheetOpen ? 'pb-80' : 'pb-6'}`}>
      {/* Top Studio Header */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {onBack && (
            <button
              type="button"
              data-icon-id="back_arrow"
              aria-label={getIconAriaLabel('back_arrow')}
              onClick={handleExitToProfile}
              className="p-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] shrink-0"
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <div className="min-w-0">
            <h1 className="text-lg font-bold text-[var(--color-ink)] break-words whitespace-normal">
              Studio
            </h1>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {showEditControls ? (
            <>
              <button
                type="button"
                data-icon-id="form_undo"
                disabled={!draft.canUndo}
                aria-label={getIconAriaLabel('form_undo')}
                title="Undo"
                onClick={draft.undo}
                className="p-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] disabled:opacity-35"
              >
                <Undo2 size={15} />
              </button>

              <button
                type="button"
                data-icon-id="form_redo"
                disabled={!draft.canRedo}
                aria-label={getIconAriaLabel('form_redo')}
                title="Redo"
                onClick={draft.redo}
                className="p-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] disabled:opacity-35"
              >
                <Redo2 size={15} />
              </button>

              <button
                type="button"
                data-icon-id="form_cancel_action"
                aria-label="Discard"
                title="Discard"
                onClick={() => setDiscardConfirmOpen(true)}
                className="p-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
              >
                <X size={15} />
              </button>

              <button
                type="button"
                data-icon-id="studio_save"
                disabled={!draft.diff.hasChanges}
                aria-label={draft.diff.hasChanges ? `Save (${changeCount})` : 'Save'}
                title={draft.diff.hasChanges ? `Save (${changeCount})` : 'Save'}
                onClick={openSaveSummary}
                className="relative p-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] disabled:opacity-40"
              >
                <Check size={15} />
                {draft.diff.hasChanges && (
                  <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[var(--color-ink)] text-[var(--color-surface)] text-[9px] font-bold flex items-center justify-center">
                    {changeCount}
                  </span>
                )}
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                data-icon-id="form_import_pack"
                onClick={() => setImportModalOpen(true)}
                aria-label="Import or Export Studio"
                title="Import or Export Studio"
                className="p-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]"
              >
                <Upload size={15} />
              </button>

              <button
                type="button"
                data-icon-id="studio_retire"
                onClick={() => {
                  setEditingJarId(null)
                  setSelectedQubitId(null)
                  setSelectedTrinketId(null)
                  setShowRetiredView((v) => !v)
                }}
                aria-pressed={showRetiredView}
                aria-label="Retired"
                title="Retired"
                className={`relative p-2 rounded-xl border transition-colors ${
                  showRetiredView
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                    : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                }`}
              >
                <Archive size={15} />
              </button>

              <button
                type="button"
                data-icon-id="studio_gallery"
                onClick={() => setGalleryModalOpen(true)}
                aria-label="Gallery"
                title="Gallery"
                className="p-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]"
              >
                <LayoutGrid size={15} />
              </button>

              <button
                type="button"
                data-icon-id="studio_edit_item"
                aria-pressed={isEditMode}
                aria-label="Edit Mode"
                title="Edit Mode"
                onClick={() => {
                  setShowRetiredView(false)
                  setEditingJarId(null)
                  setSelectedQubitId(null)
                  setSelectedTrinketId(null)
                  setIsEditMode(true)
                }}
                className="p-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]"
              >
                <Edit2 size={15} />
              </button>
            </>
          )}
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

      {/* RETIRED ITEMS VIEW */}
      {showRetiredView ? (
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-[var(--color-ink)]">Retired Items</h2>
            <button
              type="button"
              onClick={() => setShowRetiredView(false)}
              className="inline-flex items-center gap-1 text-xs font-bold text-[var(--color-accent)]"
            >
              <ArrowLeft size={13} />
              <span>Back to Studio</span>
            </button>
          </div>

          {retiredCount === 0 ? (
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
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--color-ink)] break-words whitespace-normal">
                      Jar: {j.title}
                    </p>
                    <p className="text-[11px] text-[var(--color-ink-soft)]">Retired {j.validTo}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      draft.restoreJar(j.id)
                      setIsEditMode(true)
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)] shrink-0"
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
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--color-ink)] break-words whitespace-normal">
                      Trinket: {t.title}
                    </p>
                    <p className="text-[11px] text-[var(--color-ink-soft)]">Retired {t.validTo}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      draft.restoreTrinket(t.id)
                      setIsEditMode(true)
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)] shrink-0"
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
                  <div className="min-w-0">
                    <p className="text-xs font-bold text-[var(--color-ink)] break-words whitespace-normal">
                      Qubit: {q.title} ({q.kind})
                    </p>
                    <p className="text-[11px] text-[var(--color-ink-soft)]">Retired {q.validTo}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      draft.restoreQubit(q.id)
                      setIsEditMode(true)
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)] shrink-0"
                  >
                    <RotateCcw size={12} />
                    <span>Restore</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Two Top-Level Studio Toggles Only: Jars | Libraries */}
          <div className="grid grid-cols-2 gap-1.5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-1">
            {(
              [
                { id: 'jars', label: `Jars (${draft.activeJars.length})` },
                { id: 'libraries', label: `Libraries (${draft.libraries.length})` },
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

          {/* JARS VIEW (Strict Form View with Horizontal Jar Tabs) */}
          {tab === 'jars' && (
            <div className="space-y-3">
              {draft.loading ? (
                <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)]">
                  Loading Studio...
                </div>
              ) : draft.activeJars.length === 0 ? (
                <div className="sticker-card p-6 text-center space-y-3">
                  <p className="text-sm font-bold text-[var(--color-ink)]">No jars yet</p>
                  <div className="flex flex-wrap justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setIsEditMode(true)
                        const created = draft.createJar()
                        setSelectedJarId(created.id)
                        setSelectedTrinketId(null)
                        setSelectedQubitId(null)
                        setEditingJarId(created.id)
                        setCreatingItem({ kind: 'jar', id: created.id })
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
                    <button
                      type="button"
                      onClick={() => setGalleryModalOpen(true)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)]"
                    >
                      <LayoutGrid size={14} />
                      <span>Gallery</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
                  {/* Horizontal Jar Tabs */}
                  <div
                    role="tablist"
                    aria-label="Jars"
                    className="flex items-center gap-1.5 overflow-x-auto pb-1"
                  >
                    {draft.activeJars.map((jar) => {
                      const active = selectedJar?.id === jar.id
                      const Icon = resolveStudioIconComponent(jar.icon)
                      const swatch = getColorSwatch(jar.color)
                      return (
                        <button
                          key={jar.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => {
                            setEditingJarId(null)
                            setSelectedQubitId(null)
                            setSelectedTrinketId(null)
                            setSelectedJarId(jar.id)
                          }}
                          className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 rounded-2xl border text-xs font-bold transition-colors ${
                            active
                              ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)]'
                              : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                          }`}
                        >
                          <span
                            className={`w-5 h-5 ${iconShapeClass} flex items-center justify-center border border-[var(--color-line)] shrink-0`}
                            style={{ backgroundColor: swatch?.hex ?? 'var(--color-surface)' }}
                          >
                            <Icon size={11} className="text-[var(--color-ink)]" />
                          </span>
                          <span className="whitespace-nowrap">{jar.title}</span>
                        </button>
                      )
                    })}

                    {isEditMode && (
                      <button
                        type="button"
                        onClick={() => {
                          const created = draft.createJar()
                          setSelectedJarId(created.id)
                          setSelectedTrinketId(null)
                          setSelectedQubitId(null)
                          setEditingJarId(created.id)
                          setCreatingItem({ kind: 'jar', id: created.id })
                        }}
                        className="shrink-0 inline-flex items-center gap-1 px-3 py-2 rounded-2xl border border-dashed border-[var(--color-accent)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-accent)]"
                      >
                        <Plus size={13} />
                        <span>Add jar</span>
                      </button>
                    )}
                  </div>

                  {/* Selected Jar Summary & Strictly Form View */}
                  {selectedJar && (
                    <div className="space-y-3">
                      <div
                        id={`studio-jar-card-${selectedJar.id}`}
                        role={isEditMode ? 'button' : undefined}
                        tabIndex={isEditMode ? 0 : undefined}
                        onClick={
                          isEditMode
                            ? () => {
                                setSelectedQubitId(null)
                                setSelectedTrinketId(null)
                                setEditingJarId((cur) =>
                                  cur === selectedJar.id ? null : selectedJar.id
                                )
                              }
                            : undefined
                        }
                        onKeyDown={
                          isEditMode
                            ? (e) => {
                                if (e.key === 'Enter' || e.key === ' ') {
                                  e.preventDefault()
                                  setSelectedQubitId(null)
                                  setSelectedTrinketId(null)
                                  setEditingJarId((cur) =>
                                    cur === selectedJar.id ? null : selectedJar.id
                                  )
                                }
                              }
                            : undefined
                        }
                        className={`rounded-2xl border bg-[var(--color-surface)] px-3.5 py-2.5 flex items-center justify-between gap-2 transition-colors ${
                          isEditMode && editingJarId === selectedJar.id
                            ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/25 cursor-pointer'
                            : isEditMode
                              ? 'border-[var(--color-line)] hover:border-[var(--color-accent)] cursor-pointer'
                              : 'border-[var(--color-line)]'
                        }`}
                      >
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <h2 className="text-sm font-bold text-[var(--color-ink)] break-words whitespace-normal">
                              {selectedJar.title}
                            </h2>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)]">
                              {selectedJar.layout === 'form' ? 'Check-in jar' : 'Moments jar'}
                            </span>
                            <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)]">
                              {jarTrinkets.length} trinket{jarTrinkets.length === 1 ? '' : 's'}
                            </span>
                          </div>
                          {selectedJar.description && (
                            <p className="text-[11px] text-[var(--color-ink-soft)] mt-0.5 break-words whitespace-normal">
                              {selectedJar.description}
                            </p>
                          )}
                        </div>

                        {isEditMode && (
                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation()
                                const created = draft.createTrinket(selectedJar.id)
                                setEditingJarId(null)
                                setSelectedQubitId(null)
                                setSelectedTrinketId(created.id)
                                setCreatingItem({ kind: 'trinket', id: created.id })
                              }}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
                            >
                              <Plus size={13} />
                              <span>Trinket</span>
                            </button>
                          </div>
                        )}
                      </div>

                      {jarTrinkets.length === 0 ? (
                        <div className="sticker-card p-6 text-center space-y-2">
                          <p className="text-xs text-[var(--color-ink-soft)]">
                            No trinkets in {selectedJar.title} yet.
                          </p>
                          {isEditMode && (
                            <button
                              type="button"
                              onClick={() => {
                                const created = draft.createTrinket(selectedJar.id)
                                setSelectedQubitId(null)
                                setSelectedTrinketId(created.id)
                                setCreatingItem({ kind: 'trinket', id: created.id })
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-accent)]"
                            >
                              <Plus size={13} />
                              <span>Add first trinket</span>
                            </button>
                          )}
                        </div>
                      ) : (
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
                                  jarColor={selectedJar.color}
                                  qubits={qubitsByTrinket.get(t.id) ?? []}
                                  selectedTrinketId={isEditMode ? selectedTrinketId : null}
                                  selectedQubitId={isEditMode ? selectedQubitId : null}
                                  meaningConflictIds={meaningConflictIds}
                                  readOnly={!isEditMode}
                                  onSelectTrinket={(tId) => {
                                    if (!isEditMode) return
                                    setEditingJarId(null)
                                    setSelectedQubitId(null)
                                    setSelectedTrinketId((cur) => (cur === tId ? null : tId))
                                  }}
                                  onSelectQubit={(qId) => {
                                    if (!isEditMode) return
                                    setEditingJarId(null)
                                    setSelectedTrinketId(null)
                                    setSelectedQubitId((cur) => (cur === qId ? null : qId))
                                  }}
                                  onAddQubit={(tId) => {
                                    if (!isEditMode) return
                                    const createdQ = draft.createQubit(tId, 'yesno')
                                    setEditingJarId(null)
                                    setSelectedTrinketId(null)
                                    setSelectedQubitId(createdQ.id)
                                    setCreatingItem({ kind: 'qubit', id: createdQ.id })
                                  }}
                                />
                              ))}
                            </div>
                          </SortableContext>
                        </DndContext>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* LIBRARIES TAB */}
          {tab === 'libraries' && (
            <LibraryManagerView
              readOnly={!isEditMode}
              stagedLibraries={draft.libraries}
              stagedRetiredLibraries={draft.retiredLibraries}
              stagedItems={draft.allItems}
              stagedEffectiveDate={draft.effectiveDate}
              onStageCreateLibrary={draft.createLibrary}
              onStageUpdateLibrary={draft.updateLibrary}
              onStageRetireLibrary={draft.retireLibrary}
              onStageRestoreLibrary={draft.restoreLibrary}
              onStageCreateItem={draft.createItem}
              onStageUpdateItem={draft.updateItem}
              onStageRetireItem={draft.retireItem}
              onStageRestoreItem={draft.restoreItem}
              onStageMergeItems={draft.stageMergeItems}
            />
          )}
        </>
      )}

      {/* Bottom Drawer (edit) or Centered Modal (create new item) */}
      <TrinketSheet
        isOpen={isEditMode && Boolean(selectedTrinket)}
        trinket={selectedTrinket}
        jars={draft.activeJars}
        allTrinkets={draft.activeTrinkets}
        libraries={draft.libraries}
        itemsByLibrary={draft.itemsByLibrary}
        pinnedCountOtherThanCurrent={
          draft.activeTrinkets.filter((t) => t.pinToCapture && t.id !== selectedTrinket?.id).length
        }
        cycleModuleEnabled={draft.cycleEnabled}
        variant={
          creatingItem?.kind === 'trinket' && creatingItem.id === selectedTrinket?.id
            ? 'center'
            : 'bottom'
        }
        onDone={
          creatingItem?.kind === 'trinket' && creatingItem.id === selectedTrinket?.id
            ? () => {
                setCreatingItem(null)
                setSelectedTrinketId(null)
              }
            : undefined
        }
        onChange={draft.updateTrinket}
        onRetire={(tId) => {
          draft.retireTrinket(tId)
          setSelectedTrinketId(null)
          if (creatingItem?.kind === 'trinket' && creatingItem.id === tId) {
            setCreatingItem(null)
          }
        }}
        onClose={() => {
          if (creatingItem?.kind === 'trinket' && selectedTrinket?.id === creatingItem.id) {
            draft.retireTrinket(creatingItem.id)
            setCreatingItem(null)
          }
          setSelectedTrinketId(null)
        }}
      />

      <QubitSheet
        isOpen={isEditMode && Boolean(selectedQubit && selectedQubitTrinket)}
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
        variant={
          creatingItem?.kind === 'qubit' && creatingItem.id === selectedQubit?.id
            ? 'center'
            : 'bottom'
        }
        onDone={
          creatingItem?.kind === 'qubit' && creatingItem.id === selectedQubit?.id
            ? () => {
                setCreatingItem(null)
                setSelectedQubitId(null)
              }
            : undefined
        }
        onOpenLibraryManager={() => {
          setSelectedQubitId(null)
          setCreatingItem(null)
          setTab('libraries')
        }}
        onCreateLibrary={async (name) => {
          const lib = draft.createLibrary({ name })
          return lib
        }}
        onChange={draft.updateQubit}
        onRetire={(qId) => {
          draft.retireQubit(qId)
          setSelectedQubitId(null)
          if (creatingItem?.kind === 'qubit' && creatingItem.id === qId) {
            setCreatingItem(null)
          }
        }}
        onConvertToChoice={(qId) => {
          const firstId = draft.convertQubitToChoice(qId)
          if (firstId) {
            setSelectedQubitId(firstId)
            if (creatingItem?.kind === 'qubit' && creatingItem.id === qId) {
              setCreatingItem({ kind: 'qubit', id: firstId })
            }
          }
        }}
        onUpdateChoiceGroup={draft.updateChoiceGroup}
        onUpdateChoiceOptionTitle={draft.updateChoiceOptionTitle}
        onAddChoiceOption={draft.addChoiceOption}
        onRemoveChoiceOption={(gId, optId) => {
          const fallbackOpt = draft.activeQubits
            .filter(
              (q) =>
                q.id !== optId &&
                q.kind === 'yesno' &&
                (q.config as { choice?: { groupId?: string } })?.choice?.groupId === gId
            )
            .sort((a, b) => a.order - b.order)[0]
          draft.removeChoiceOption(gId, optId)
          if (fallbackOpt && selectedQubitId === optId) {
            setSelectedQubitId(fallbackOpt.id)
          }
          if (fallbackOpt && creatingItem?.kind === 'qubit' && creatingItem.id === optId) {
            setCreatingItem({ kind: 'qubit', id: fallbackOpt.id })
          }
        }}
        onReorderChoiceOptions={draft.reorderChoiceOptions}
        onRetireChoiceGroup={(gId) => {
          draft.retireChoiceGroup(gId)
          setSelectedQubitId(null)
          if (creatingItem?.kind === 'qubit') {
            setCreatingItem(null)
          }
        }}
        onClose={() => {
          if (creatingItem?.kind === 'qubit' && selectedQubit?.id === creatingItem.id) {
            const choiceMeta =
              selectedQubit.kind === 'yesno' &&
              selectedQubit.config &&
              'choice' in selectedQubit.config
                ? (selectedQubit.config as { choice?: { groupId?: string } }).choice
                : undefined
            if (choiceMeta?.groupId) {
              draft.retireChoiceGroup(choiceMeta.groupId)
            } else {
              draft.retireQubit(selectedQubit.id)
            }
            setCreatingItem(null)
          }
          setSelectedQubitId(null)
        }}
      />

      {/* Jar Sheet (bottom when editing, centered with Done when creating) */}
      <JarEditorModal
        isOpen={isEditMode && Boolean(editingJar)}
        jar={editingJar}
        originalJar={
          editingJar ? draft.original.jars.find((j) => j.id === editingJar.id) ?? null : null
        }
        showCycleOption={draft.cycleEnabled}
        isNewJar={Boolean(editingJar && !draft.original.jars.some((j) => j.id === editingJar.id))}
        variant={
          creatingItem?.kind === 'jar' && creatingItem.id === editingJar?.id
            ? 'center'
            : 'bottom'
        }
        onDone={
          creatingItem?.kind === 'jar' && creatingItem.id === editingJar?.id
            ? () => {
                setCreatingItem(null)
                setEditingJarId(null)
              }
            : undefined
        }
        onChange={draft.updateJar}
        onRetire={(jId) => {
          draft.retireJar(jId)
          setEditingJarId(null)
          setSelectedJarId(null)
          if (creatingItem?.kind === 'jar' && creatingItem.id === jId) {
            setCreatingItem(null)
          }
        }}
        onClose={() => {
          if (creatingItem?.kind === 'jar' && editingJar?.id === creatingItem.id) {
            draft.retireJar(creatingItem.id)
            setCreatingItem(null)
          }
          setEditingJarId(null)
        }}
      />

      {/* Detailed Change Summary Modal */}
      <StudioChangeSummaryModal
        isOpen={summaryModalOpen}
        diff={draft.diff}
        isSaving={draft.saving}
        onConfirmSave={() => void handleConfirmSummarySave()}
        onCancel={() => setSummaryModalOpen(false)}
      />

      {/* Discard Edit Confirmation */}
      {discardConfirmOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/45 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Discard studio edits confirmation"
            className="w-full max-w-xs rounded-[var(--radius-xl)] bg-[var(--color-surface)] border border-[var(--color-line)] p-5 shadow-2xl space-y-3"
          >
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Discard studio edits?</h3>
            <p className="text-xs text-[var(--color-ink-soft)]">
              {draft.diff.hasChanges
                ? `Discard ${changeCount} unsaved studio ${changeCount === 1 ? 'change' : 'changes'} and exit Edit Mode?`
                : 'Exit Edit Mode?'}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setDiscardConfirmOpen(false)}
                className="flex-1 py-2 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
              >
                Keep editing
              </button>
              <button
                type="button"
                onClick={handleDiscardEdits}
                className="flex-1 py-2 rounded-xl bg-[var(--color-danger)] text-[var(--color-on-danger,var(--color-on-accent,var(--color-surface)))] text-xs font-bold"
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Unsaved Exit Prompt */}
      {unsavedExitOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/45">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Unsaved studio changes"
            className="w-full max-w-xs rounded-3xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl"
          >
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Unsaved studio draft</h3>
            <p className="text-xs text-[var(--color-ink-soft)]">
              Review &amp; save your pending edits, or discard before leaving?
            </p>
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setUnsavedExitOpen(false)
                  openSaveSummary()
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
                  setIsEditMode(false)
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

      {/* Studio Preset Gallery */}
      <StudioGalleryModal
        isOpen={galleryModalOpen}
        activeJars={draft.activeJars}
        activeTrinkets={draft.activeTrinkets}
        selectedJarId={selectedJarId}
        effectiveDate={draft.effectiveDate}
        onClose={() => setGalleryModalOpen(false)}
        onImported={async (msg, nextJarId) => {
          setBanner(msg)
          await draft.reload()
          if (nextJarId) {
            setTab('jars')
            setSelectedJarId(nextJarId)
          }
        }}
      />
    </div>
  )
}
