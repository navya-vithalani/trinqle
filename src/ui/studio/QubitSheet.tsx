import React, { useState } from 'react'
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
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import {
  Archive,
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Plus,
  Trash2,
} from 'lucide-react'
import {
  getYesNoUnansweredMode,
  type ChoiceGroupMode,
  type Item,
  type Library,
  type LibraryQubitConfig,
  type MediaAllows,
  type MediaQubitConfig,
  type NumberAggregate,
  type NumberQubitConfig,
  type Qubit,
  type QubitConfig,
  type QubitKind,
  type QubitLevel,
  type QubitTracking,
  type ScaleDisplayType,
  type ScaleQubitConfig,
  type ShowWhenRule,
  type TextQubitConfig,
  type TimeQubitConfig,
  type Trinket,
  type VoiceQubitConfig,
  type YesNoQubitConfig,
  type YesNoUnansweredMode,
} from '../../data/types'
import {
  findChoiceTitleValidationError,
  getChoiceMeta,
  MAX_CHOICE_OPTIONS,
  MIN_CHOICE_OPTIONS,
} from '../../core/choiceGroup'
import { LIMITS } from '../../core/limits'
import { OverlayBottomSheet } from './OverlayBottomSheet'
import { ShowWhenEditor } from './ShowWhenEditor'

const QUBIT_KINDS: Array<{ kind: QubitKind | 'choice'; label: string }> = [
  { kind: 'yesno', label: 'Yes / No' },
  { kind: 'choice', label: 'Choice' },
  { kind: 'scale', label: 'Scale' },
  { kind: 'number', label: 'Number' },
  { kind: 'time', label: 'Time' },
  { kind: 'media', label: 'Media' },
  { kind: 'voice', label: 'Voice' },
  { kind: 'link', label: 'Link' },
  { kind: 'library', label: 'Library' },
  { kind: 'text', label: 'Text' },
]

interface QubitSheetProps {
  isOpen: boolean
  qubit: Qubit | null
  originalQubit: Qubit | null
  meaningConflictReason: string | null
  trinket: Trinket | null
  sameTrinketQubits: Qubit[]
  libraries: Library[]
  itemsByLibrary: Record<string, Item[]>
  cycleModuleEnabled: boolean
  onOpenLibraryManager: () => void
  onCreateLibrary: (name: string) => Promise<Library | null>
  onChange: (updated: Qubit) => void
  onRetire: (qubitId: string) => void
  onConvertToChoice?: (qubitId: string) => void
  onUpdateChoiceGroup?: (
    groupId: string,
    patch: {
      groupTitle?: string
      mode?: ChoiceGroupMode
      level?: QubitLevel
      inherit?: boolean
      showOnCycle?: boolean
      showWhen?: ShowWhenRule
      unansweredOnSavedDay?: YesNoUnansweredMode
    }
  ) => void
  onUpdateChoiceOptionTitle?: (optionId: string, title: string) => void
  onAddChoiceOption?: (groupId: string) => void
  onRemoveChoiceOption?: (groupId: string, optionId: string) => void
  onReorderChoiceOptions?: (groupId: string, orderedIds: string[]) => void
  onRetireChoiceGroup?: (groupId: string) => void
  variant?: 'bottom' | 'center'
  onDone?: () => void
  onClose: () => void
}

interface SortableChoiceOptionRowProps {
  opt: Qubit
  index: number
  total: number
  hasEmptyTitle?: boolean
  choiceOptions: Qubit[]
  groupId: string
  onUpdateTitle?: (optionId: string, title: string) => void
  onReorder?: (groupId: string, orderedIds: string[]) => void
  onRemove?: (groupId: string, optionId: string) => void
}

const SortableChoiceOptionRow: React.FC<SortableChoiceOptionRowProps> = ({
  opt,
  index,
  total,
  hasEmptyTitle,
  choiceOptions,
  groupId,
  onUpdateTitle,
  onReorder,
  onRemove,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: opt.id,
  })

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  return (
    <div ref={setNodeRef} style={style} className="flex items-center gap-1">
      <button
        type="button"
        data-icon-id="form_drag_reorder"
        aria-label={`Drag option ${opt.title || index + 1}`}
        {...attributes}
        {...listeners}
        className="p-1 text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] touch-none cursor-grab active:cursor-grabbing shrink-0"
      >
        <GripVertical size={13} />
      </button>
      <input
        type="text"
        aria-label={`Option ${index + 1} title`}
        maxLength={LIMITS.PART_LABEL}
        value={opt.title}
        placeholder={`Option ${index + 1} title...`}
        onChange={(e) => onUpdateTitle?.(opt.id, e.target.value)}
        className={`flex-1 min-w-0 rounded-xl border bg-[var(--color-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--color-ink)] ${
          hasEmptyTitle ? 'border-[var(--color-danger)]' : 'border-[var(--color-line)]'
        }`}
      />
      <button
        type="button"
        data-icon-id="studio_move_up"
        aria-label={`Move ${opt.title} up`}
        disabled={index === 0}
        onClick={() => {
          const next = choiceOptions.map((o) => o.id)
          ;[next[index - 1], next[index]] = [next[index], next[index - 1]]
          onReorder?.(groupId, next)
        }}
        className="p-1 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] disabled:opacity-35 shrink-0"
      >
        <ArrowUp size={12} />
      </button>
      <button
        type="button"
        data-icon-id="studio_move_down"
        aria-label={`Move ${opt.title} down`}
        disabled={index === total - 1}
        onClick={() => {
          const next = choiceOptions.map((o) => o.id)
          ;[next[index], next[index + 1]] = [next[index + 1], next[index]]
          onReorder?.(groupId, next)
        }}
        className="p-1 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] disabled:opacity-35 shrink-0"
      >
        <ArrowDown size={12} />
      </button>
      <button
        type="button"
        data-icon-id="entry_delete"
        aria-label={`Remove ${opt.title}`}
        disabled={total <= MIN_CHOICE_OPTIONS}
        onClick={() => onRemove?.(groupId, opt.id)}
        className="p-1 rounded-lg border border-[var(--color-line)] text-[var(--color-danger)] disabled:opacity-35 shrink-0"
      >
        <Trash2 size={12} />
      </button>
    </div>
  )
}

export const QubitSheet: React.FC<QubitSheetProps> = ({
  isOpen,
  qubit,
  originalQubit,
  meaningConflictReason,
  trinket,
  sameTrinketQubits,
  libraries,
  itemsByLibrary,
  cycleModuleEnabled,
  onOpenLibraryManager,
  onCreateLibrary,
  onChange,
  onRetire,
  onConvertToChoice,
  onUpdateChoiceGroup,
  onUpdateChoiceOptionTitle,
  onAddChoiceOption,
  onRemoveChoiceOption,
  onReorderChoiceOptions,
  onRetireChoiceGroup,
  variant = 'bottom',
  onDone,
  onClose,
}) => {
  const [creatingLib, setCreatingLib] = useState(false)
  const [newLibName, setNewLibName] = useState('')
  const [savingLib, setSavingLib] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const choiceOptionSensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 140, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  if (!qubit || !trinket) return null

  const choiceMeta = getChoiceMeta(qubit)
  const choiceOptions = choiceMeta
    ? sameTrinketQubits
        .filter((q) => !q.validTo && !q.deletedAt && getChoiceMeta(q)?.groupId === choiceMeta.groupId)
        .sort((a, b) => a.order - b.order)
    : []
  const choiceTitleIssue = choiceMeta ? findChoiceTitleValidationError(choiceOptions) : null

  const patch = (fields: Partial<Qubit>) => {
    if (choiceMeta && onUpdateChoiceGroup) {
      if (fields.title !== undefined) {
        onUpdateChoiceGroup(choiceMeta.groupId, { groupTitle: fields.title })
      }
      if (fields.level !== undefined) {
        onUpdateChoiceGroup(choiceMeta.groupId, { level: fields.level })
      }
      if (fields.inherit !== undefined) {
        onUpdateChoiceGroup(choiceMeta.groupId, { inherit: fields.inherit })
      }
      if (fields.showOnCycle !== undefined) {
        onUpdateChoiceGroup(choiceMeta.groupId, { showOnCycle: fields.showOnCycle })
      }
      if ('showWhen' in fields) {
        onUpdateChoiceGroup(choiceMeta.groupId, { showWhen: fields.showWhen })
      }
      if (fields.config && 'unansweredOnSavedDay' in fields.config) {
        const uMode = (fields.config as YesNoQubitConfig).unansweredOnSavedDay
        if (uMode) onUpdateChoiceGroup(choiceMeta.groupId, { unansweredOnSavedDay: uMode })
      }
      return
    }
    onChange({ ...qubit, ...fields })
  }

  const patchConfig = (cfgPatch: Record<string, unknown>) => {
    patch({ config: { ...qubit.config, ...cfgPatch } as QubitConfig })
  }

  const switchKind = (nextKind: QubitKind | 'choice') => {
    if (nextKind === 'choice') {
      if (!choiceMeta) {
        onConvertToChoice?.(qubit.id)
      }
      return
    }
    if (choiceMeta) return
    let nextCfg: QubitConfig = {}
    if (nextKind === 'yesno') nextCfg = { noOnSavedDay: true, unansweredOnSavedDay: 'no' }
    else if (nextKind === 'scale') nextCfg = { display: 'triangles' }
    else if (nextKind === 'time') nextCfg = { anchor: 'endsOnDay' }
    else if (nextKind === 'media') nextCfg = { allows: 'both', maxSeconds: 30 }
    else if (nextKind === 'voice') nextCfg = { maxSeconds: 300 }
    else if (nextKind === 'text') nextCfg = { multiline: true, tags: true }
    else if (nextKind === 'library') {
      nextCfg = {
        libraryId: libraries[0]?.id ?? '',
        multi: false,
        creatable: true,
      }
    }
    patch({
      kind: nextKind,
      config: nextCfg,
      inherit: nextKind === 'time' || nextKind === 'library' ? qubit.inherit : false,
    })
  }

  const scaleCfg = qubit.config as Partial<ScaleQubitConfig>
  const timeCfg = qubit.config as Partial<TimeQubitConfig>
  const mediaCfg = qubit.config as Partial<MediaQubitConfig>
  const numberCfg = qubit.config as Partial<NumberQubitConfig>
  const libCfg = qubit.config as Partial<LibraryQubitConfig>
  const textCfg = qubit.config as Partial<TextQubitConfig>
  const voiceCfg = qubit.config as Partial<VoiceQubitConfig>
  const yesNoCfg = qubit.config as Partial<YesNoQubitConfig>
  const trackingCfg = (qubit.config as { tracking?: QubitTracking }).tracking

  const headerActions = (
    <div className="flex items-center gap-1.5">
      {/* Segmented toggle for Level (Core | Extra) */}
      <div className="inline-flex rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5">
        {(['core', 'extra'] as const).map((lvl) => {
          const active = qubit.level === lvl
          return (
            <button
              key={lvl}
              type="button"
              aria-pressed={active}
              onClick={() => patch({ level: lvl })}
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold capitalize transition-colors ${
                active
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                  : 'text-[var(--color-ink-soft)]'
              }`}
            >
              {lvl}
            </button>
          )
        })}
      </div>

      {/* Distinct explicit Retire control */}
      {variant !== 'center' && (
        <button
          type="button"
          data-icon-id="studio_retire"
          onClick={() => {
            if (choiceMeta && onRetireChoiceGroup) {
              onRetireChoiceGroup(choiceMeta.groupId)
            } else {
              onRetire(qubit.id)
            }
          }}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-semibold text-[var(--color-danger)]"
        >
          <Archive size={11} />
          <span>Retire</span>
        </button>
      )}
    </div>
  )

  return (
    <OverlayBottomSheet
      isOpen={isOpen}
      title={
        variant === 'center'
          ? choiceMeta
            ? `New Choice · ${trinket.title}`
            : `New Qubit · ${trinket.title}`
          : choiceMeta
            ? `Choice · ${trinket.title}`
            : `Qubit · ${trinket.title}`
      }
      headerActions={headerActions}
      scrollTargetId={`editor-qubit-tile-${qubit.id}`}
      variant={variant}
      onDone={
        onDone
          ? () => {
              if (choiceTitleIssue) return
              onDone()
            }
          : undefined
      }
      onClose={onClose}
    >
      {/* Row 1: Title + Kind Dropdown on the right */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          aria-label={choiceMeta ? 'Choice question title' : 'Qubit title'}
          maxLength={LIMITS.PART_LABEL}
          value={choiceMeta ? choiceMeta.groupTitle : qubit.title}
          onChange={(e) => patch({ title: e.target.value })}
          placeholder={choiceMeta ? 'Choice question title...' : 'Qubit title...'}
          className={`flex-1 min-w-0 rounded-xl border bg-[var(--color-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)] ${
            choiceTitleIssue?.emptyGroupTitle
              ? 'border-[var(--color-danger)]'
              : 'border-[var(--color-line)]'
          }`}
        />

        <select
          aria-label="Qubit kind"
          value={choiceMeta ? 'choice' : qubit.kind}
          disabled={Boolean(choiceMeta)}
          onChange={(e) => switchKind(e.target.value as QubitKind | 'choice')}
          className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1.5 text-xs font-semibold text-[var(--color-ink)] shrink-0 max-w-[42%] disabled:opacity-70"
        >
          {QUBIT_KINDS.map((opt) => (
            <option key={opt.kind} value={opt.kind}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

      {choiceMeta && onUpdateChoiceGroup && (
        <div className="pt-2 border-t border-[var(--color-line)] space-y-2.5 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[var(--color-ink-soft)]">Selection</span>
            <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5" role="group" aria-label="Choice mode">
              {(
                [
                  { id: 'single', label: 'Pick one' },
                  { id: 'multi', label: 'Pick several' },
                ] as const
              ).map((m) => {
                const active = choiceMeta.mode === m.id
                return (
                  <button
                    key={m.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => onUpdateChoiceGroup(choiceMeta.groupId, { mode: m.id })}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
                      active
                        ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                        : 'text-[var(--color-ink-soft)]'
                    }`}
                  >
                    {m.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <span className="font-semibold text-[var(--color-ink-soft)]">
                Options ({choiceOptions.length}/{MAX_CHOICE_OPTIONS})
              </span>
              <button
                type="button"
                disabled={choiceOptions.length >= MAX_CHOICE_OPTIONS}
                onClick={() => onAddChoiceOption?.(choiceMeta.groupId)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] disabled:opacity-40"
              >
                <Plus size={12} />
                <span>Add option</span>
              </button>
            </div>
            <DndContext
              sensors={choiceOptionSensors}
              collisionDetection={closestCenter}
              onDragEnd={(event: DragEndEvent) => {
                if (!onReorderChoiceOptions) return
                const { active, over } = event
                if (!over || active.id === over.id) return
                const ids = choiceOptions.map((o) => o.id)
                const oldIdx = ids.indexOf(String(active.id))
                const newIdx = ids.indexOf(String(over.id))
                if (oldIdx < 0 || newIdx < 0) return
                onReorderChoiceOptions(choiceMeta.groupId, arrayMove(ids, oldIdx, newIdx))
              }}
            >
              <SortableContext
                items={choiceOptions.map((o) => o.id)}
                strategy={verticalListSortingStrategy}
              >
                <div className="space-y-1.5">
                  {choiceOptions.map((opt, idx) => (
                    <SortableChoiceOptionRow
                      key={opt.id}
                      opt={opt}
                      index={idx}
                      total={choiceOptions.length}
                      hasEmptyTitle={choiceTitleIssue?.emptyOptionIds.includes(opt.id)}
                      choiceOptions={choiceOptions}
                      groupId={choiceMeta.groupId}
                      onUpdateTitle={onUpdateChoiceOptionTitle}
                      onReorder={onReorderChoiceOptions}
                      onRemove={onRemoveChoiceOption}
                    />
                  ))}
                </div>
              </SortableContext>
            </DndContext>
            {choiceTitleIssue && (
              <p role="alert" className="text-[11px] font-semibold text-[var(--color-danger)]">
                {choiceTitleIssue.message}
              </p>
            )}
          </div>
        </div>
      )}

      {meaningConflictReason && originalQubit && (
        <div className="rounded-xl border border-[var(--color-warn)]/60 bg-[var(--color-warn)]/12 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
          <span className="font-semibold text-[var(--color-ink)] break-words min-w-0 flex-1">
            Retires old &amp; creates new on Save (clears dependent rules)
          </span>
          <button
            type="button"
            onClick={() => onChange({ ...originalQubit })}
            className="shrink-0 font-bold text-[var(--color-accent)] underline"
          >
            Revert
          </button>
        </div>
      )}

      {/* Divider: Kind-specific settings */}
      {!choiceMeta && qubit.kind !== 'link' && (
        <div className="pt-2 border-t border-[var(--color-line)] space-y-2">
          {qubit.kind === 'scale' && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--color-ink-soft)]">Appearance</span>
              <select
                aria-label="Scale appearance"
                value={scaleCfg.display ?? 'triangles'}
                onChange={(e) =>
                  patchConfig({ display: e.target.value as ScaleDisplayType })
                }
                className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--color-ink)]"
              >
                <option value="triangles">Triangles (7)</option>
                <option value="stars">Stars (5)</option>
                <option value="blocks">Blocks (10)</option>
                <option value="slider">Slider (10)</option>
              </select>
            </div>
          )}

          {qubit.kind === 'media' && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--color-ink-soft)]">Allows (30s cap)</span>
              <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 shrink-0">
                {(
                  [
                    { id: 'both', label: 'Both' },
                    { id: 'photo', label: 'Photo' },
                    { id: 'video', label: 'Video' },
                  ] as const
                ).map((opt) => {
                  const active = (mediaCfg.allows ?? 'both') === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        patchConfig({ allows: opt.id as MediaAllows, maxSeconds: 30 })
                      }
                      className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold transition-colors ${
                        active
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                          : 'text-[var(--color-ink-soft)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>
          )}

          {qubit.kind === 'number' && (
            <div className="grid grid-cols-3 gap-1.5">
              <input
                type="text"
                aria-label="Number unit"
                value={numberCfg.unit ?? ''}
                placeholder="Unit (km, min)"
                onChange={(e) => patchConfig({ unit: e.target.value })}
                className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1 text-xs text-[var(--color-ink)]"
              />
              <input
                type="number"
                aria-label="Minimum"
                value={numberCfg.min ?? ''}
                placeholder="Min"
                onChange={(e) =>
                  patchConfig({ min: e.target.value === '' ? undefined : Number(e.target.value) })
                }
                className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1 text-xs text-[var(--color-ink)]"
              />
              <input
                type="number"
                aria-label="Maximum"
                value={numberCfg.max ?? ''}
                placeholder="Max"
                onChange={(e) =>
                  patchConfig({ max: e.target.value === '' ? undefined : Number(e.target.value) })
                }
                className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1 text-xs text-[var(--color-ink)]"
              />
            </div>
          )}

          {qubit.kind === 'library' && (
            <div className="space-y-1.5">
              <div className="flex items-center gap-1.5">
                <select
                  aria-label="Pick library"
                  value={libCfg.libraryId ?? ''}
                  onChange={(e) => patchConfig({ libraryId: e.target.value })}
                  className="flex-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--color-ink)]"
                >
                  {!libCfg.libraryId && <option value="">Select a library...</option>}
                  {libraries.map((lib) => (
                    <option key={lib.id} value={lib.id}>
                      {lib.name} ({itemsByLibrary[lib.id]?.length ?? 0})
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  data-icon-id="form_add_section"
                  aria-label="New library"
                  onClick={() => setCreatingLib((p) => !p)}
                  className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-accent)]"
                  title="New library"
                >
                  <Plus size={12} />
                </button>
                <button
                  type="button"
                  data-icon-id="form_manage_libraries"
                  aria-label="Manage libraries"
                  onClick={onOpenLibraryManager}
                  className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)]"
                  title="Manage libraries"
                >
                  <BookOpen size={12} />
                </button>
              </div>

              {!libCfg.libraryId && (
                <p role="alert" className="text-[11px] font-semibold text-[var(--color-danger)]">
                  Select or create a library before saving this qubit.
                </p>
              )}

              {creatingLib && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={newLibName}
                    placeholder="New library..."
                    onChange={(e) => setNewLibName(e.target.value)}
                    className="flex-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1 text-xs"
                  />
                  <button
                    type="button"
                    disabled={savingLib || !newLibName.trim()}
                    onClick={async () => {
                      setSavingLib(true)
                      try {
                        const lib = await onCreateLibrary(newLibName.trim())
                        if (lib) {
                          patchConfig({ libraryId: lib.id })
                          setNewLibName('')
                          setCreatingLib(false)
                        }
                      } finally {
                        setSavingLib(false)
                      }
                    }}
                    className="px-2.5 py-1 rounded-lg bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
                  >
                    Add
                  </button>
                </div>
              )}

              <label className="inline-flex items-center gap-1.5 text-xs text-[var(--color-ink)]">
                <input
                  type="checkbox"
                  checked={Boolean(libCfg.multi)}
                  onChange={(e) => patchConfig({ multi: e.target.checked })}
                />
                <span>Allow multiple items</span>
              </label>
            </div>
          )}

          {qubit.kind === 'text' && (
            <div className="flex items-center gap-4 text-xs text-[var(--color-ink)]">
              <label className="inline-flex items-center gap-1.5">
                <input
                  type="checkbox"
                  checked={textCfg.multiline !== false}
                  onChange={(e) => patchConfig({ multiline: e.target.checked })}
                />
                <span>Multiline</span>
              </label>
            </div>
          )}

          {qubit.kind === 'voice' && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-[var(--color-ink-soft)]">Max seconds (≤300)</span>
              <input
                type="number"
                min={10}
                max={300}
                value={voiceCfg.maxSeconds ?? 300}
                onChange={(e) =>
                  patchConfig({
                    maxSeconds: Math.min(300, Math.max(10, Number(e.target.value || 300))),
                  })
                }
                className="w-20 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1 text-xs text-right text-[var(--color-ink)]"
              />
            </div>
          )}
        </div>
      )}

      {/* Advanced settings (includes Daily summary, Day anchor, targets, General flags, and ShowWhen) */}
      <div className="pt-2 border-t border-[var(--color-line)]">
        <button
          type="button"
          aria-expanded={showAdvanced}
          onClick={() => setShowAdvanced((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] font-bold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
        >
          {showAdvanced ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <span>Advanced settings</span>
        </button>

        {showAdvanced && (
          <div className="mt-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)]/60 p-2.5 space-y-2.5 text-xs">
            {qubit.kind === 'yesno' && (
              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--color-ink-soft)]">
                    Unanswered on saved day
                  </span>
                  <div
                    role="group"
                    aria-label="Unanswered on saved day"
                    className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5 shrink-0"
                  >
                    {(
                      choiceMeta && choiceMeta.mode === 'single'
                        ? ([
                            { id: 'null', label: 'Unanswered' },
                            { id: 'no', label: 'No' },
                          ] as const)
                        : ([
                            { id: 'null', label: 'Unanswered' },
                            { id: 'no', label: 'No' },
                            { id: 'yes', label: 'Yes' },
                          ] as const)
                    ).map((opt) => {
                      const active = getYesNoUnansweredMode(yesNoCfg) === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            if (choiceMeta && onUpdateChoiceGroup) {
                              onUpdateChoiceGroup(choiceMeta.groupId, {
                                unansweredOnSavedDay: opt.id,
                              })
                            } else {
                              patchConfig({
                                unansweredOnSavedDay: opt.id,
                                noOnSavedDay: opt.id !== 'null',
                              })
                            }
                          }}
                          className={`px-2 py-0.5 rounded-lg text-[11px] font-bold transition-colors ${
                            active
                              ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                              : 'text-[var(--color-ink-soft)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
                {choiceMeta && choiceMeta.mode === 'single' && (
                  <p className="text-[10px] text-[var(--color-ink-soft)]">
                    Pick-one choices allow Unanswered or No so every option cannot default to Yes at once.
                  </p>
                )}
              </div>
            )}

            {!choiceMeta && qubit.kind === 'text' && (
              <div className="space-y-2">
                <label className="inline-flex items-center gap-1.5 text-[var(--color-ink)]">
                  <input
                    type="checkbox"
                    checked={textCfg.tags !== false}
                    onChange={(e) => patchConfig({ tags: e.target.checked })}
                  />
                  <span>Allow tagging &amp; auto-tagging</span>
                </label>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--color-ink-soft)]">Max characters</span>
                  <input
                    type="number"
                    min={10}
                    max={LIMITS.LONG_TEXT}
                    value={textCfg.maxLength ?? ''}
                    placeholder="Default"
                    onChange={(e) =>
                      patchConfig({
                        maxLength: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    className="w-24 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-right text-[var(--color-ink)]"
                  />
                </div>
              </div>
            )}

            {!choiceMeta && qubit.kind === 'media' && (
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--color-ink-soft)]">Max photos per entry</span>
                <input
                  type="number"
                  min={1}
                  max={20}
                  value={mediaCfg.maxPhotos ?? ''}
                  placeholder="Unlimited"
                  onChange={(e) =>
                    patchConfig({
                      maxPhotos: e.target.value ? Number(e.target.value) : undefined,
                    })
                  }
                  className="w-24 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-right text-[var(--color-ink)]"
                />
              </div>
            )}

            {!choiceMeta && qubit.kind === 'library' && (
              <div className="space-y-2">
                <label className="inline-flex items-center gap-1.5 text-[var(--color-ink)]">
                  <input
                    type="checkbox"
                    checked={libCfg.creatable !== false}
                    onChange={(e) => patchConfig({ creatable: e.target.checked })}
                  />
                  <span>Allow creating new items inline</span>
                </label>
                {libCfg.multi && (
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--color-ink-soft)]">Max selections</span>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={libCfg.max ?? ''}
                      placeholder="Unlimited"
                      onChange={(e) =>
                        patchConfig({
                          max: e.target.value ? Number(e.target.value) : undefined,
                        })
                      }
                      className="w-24 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-right text-[var(--color-ink)]"
                    />
                  </div>
                )}
              </div>
            )}

            {!choiceMeta && qubit.kind === 'number' && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--color-ink-soft)]">Daily summary</span>
                  <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5 shrink-0">
                    {(
                      [
                        { id: 'sum', label: 'Sum' },
                        { id: 'avg', label: 'Avg' },
                        { id: 'last', label: 'Last' },
                      ] as const
                    ).map((opt) => {
                      const active = (numberCfg.aggregate ?? 'sum') === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() =>
                            patchConfig({ aggregate: opt.id as NumberAggregate })
                          }
                          className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold transition-colors ${
                            active
                              ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                              : 'text-[var(--color-ink-soft)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--color-ink-soft)]">Step increment</span>
                  <input
                    type="number"
                    step="any"
                    min={0.01}
                    value={numberCfg.step ?? ''}
                    placeholder="Any"
                    onChange={(e) =>
                      patchConfig({
                        step: e.target.value ? Number(e.target.value) : undefined,
                      })
                    }
                    className="w-24 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-right text-[var(--color-ink)]"
                  />
                </div>
                <label className="inline-flex items-center gap-1.5 text-[var(--color-ink)]">
                  <input
                    type="checkbox"
                    checked={Boolean(numberCfg.zeroOnSavedDay)}
                    onChange={(e) => patchConfig({ zeroOnSavedDay: e.target.checked })}
                  />
                  <span>Treat unfilled saved day as 0 in aggregates</span>
                </label>
              </div>
            )}

            {!choiceMeta && qubit.kind === 'time' && (
              <div className="space-y-2">
                <div className="space-y-1">
                  <span className="font-semibold text-[var(--color-ink-soft)] block">Day anchor</span>
                  <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5" role="group" aria-label="Time anchor">
                    {(
                      [
                        { value: 'startsOnDay', label: 'Starts on day' },
                        { value: 'endsOnDay', label: 'Ends on day' },
                      ] as const
                    ).map((opt) => {
                      const active = (timeCfg.anchor ?? 'endsOnDay') === opt.value
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          aria-pressed={active}
                          onClick={() => patchConfig({ anchor: opt.value })}
                          className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                            active
                              ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                              : 'text-[var(--color-ink-soft)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            )}

            {!choiceMeta &&
              (qubit.kind === 'yesno' ||
                qubit.kind === 'scale' ||
                qubit.kind === 'number' ||
                qubit.kind === 'time') && (
                <div className="pt-1.5 border-t border-[var(--color-line)] space-y-1.5">
                  <span className="font-semibold text-[var(--color-ink-soft)] block">
                    Optional target (off by default)
                  </span>
                  {qubit.kind === 'yesno' && (
                    <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5" role="group" aria-label="Yes/No target">
                      {(
                        [
                          { value: '', label: 'No target' },
                          { value: 'yes', label: 'Aim for Yes' },
                          { value: 'no', label: 'Aim for No' },
                        ] as const
                      ).map((opt) => {
                        const currentVal = yesNoCfg.tracking?.mode === 'yesno' ? yesNoCfg.tracking.want : ''
                        const active = currentVal === opt.value
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            aria-pressed={active}
                            onClick={() =>
                              patchConfig({
                                tracking: opt.value
                                  ? { mode: 'yesno', want: opt.value }
                                  : undefined,
                              })
                            }
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                              active
                                ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                                : 'text-[var(--color-ink-soft)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        )
                      })}
                    </div>
                  )}
                  {(qubit.kind === 'scale' || qubit.kind === 'number') && (
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="Comparison operator"
                        value={trackingCfg?.mode === 'compare' ? trackingCfg.op : ''}
                        onChange={(e) => {
                          const op = e.target.value as 'gte' | 'lte' | 'eq' | ''
                          patchConfig({
                            tracking: op
                              ? {
                                  mode: 'compare',
                                  op,
                                  value:
                                    trackingCfg?.mode === 'compare' ? trackingCfg.value : 1,
                                }
                              : undefined,
                          })
                        }}
                        className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
                      >
                        <option value="">No target</option>
                        <option value="gte">At least (≥)</option>
                        <option value="lte">At most (≤)</option>
                        <option value="eq">Equals (=)</option>
                      </select>
                      {trackingCfg?.mode === 'compare' && (
                        <input
                          type="number"
                          aria-label="Target value"
                          value={trackingCfg.value}
                          onChange={(e) =>
                            patchConfig({
                              tracking: {
                                mode: 'compare',
                                op: trackingCfg.op,
                                value: Number(e.target.value || 0),
                              },
                            })
                          }
                          className="w-20 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-right text-[var(--color-ink)]"
                        />
                      )}
                    </div>
                  )}
                  {qubit.kind === 'time' && (
                    <div className="flex items-center gap-1.5">
                      <select
                        aria-label="Time duration operator"
                        value={trackingCfg?.mode === 'duration' ? trackingCfg.op : ''}
                        onChange={(e) => {
                          const op = e.target.value as 'gte' | 'lte' | 'eq' | ''
                          patchConfig({
                            tracking: op
                              ? {
                                  mode: 'duration',
                                  op,
                                  minutes:
                                    trackingCfg?.mode === 'duration' ? trackingCfg.minutes : 60,
                                }
                              : undefined,
                          })
                        }}
                        className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
                      >
                        <option value="">No duration target</option>
                        <option value="gte">At least (≥ min)</option>
                        <option value="lte">At most (≤ min)</option>
                        <option value="eq">Equals (= min)</option>
                      </select>
                      {trackingCfg?.mode === 'duration' && (
                        <input
                          type="number"
                          min={1}
                          max={1440}
                          aria-label="Target minutes"
                          value={trackingCfg.minutes}
                          onChange={(e) =>
                            patchConfig({
                              tracking: {
                                mode: 'duration',
                                op: trackingCfg.op,
                                minutes: Number(e.target.value || 0),
                              },
                            })
                          }
                          className="w-20 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-right text-[var(--color-ink)]"
                        />
                      )}
                    </div>
                  )}
                </div>
              )}

            {/* General Flags + Master Show When (moved inside Advanced settings per A8) */}
            <div className="pt-1.5 border-t border-[var(--color-line)] space-y-2">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-ink)]">
                <label className="inline-flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={qubit.inherit}
                    onChange={(e) => patch({ inherit: e.target.checked })}
                  />
                  <span>Inherit from parent</span>
                </label>
                {!choiceMeta && (
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={Boolean(qubit.showInCalendar)}
                      onChange={(e) => patch({ showInCalendar: e.target.checked })}
                    />
                    <span>Show in calendar</span>
                  </label>
                )}
                {cycleModuleEnabled && (
                  <label className="inline-flex items-center gap-1.5">
                    <input
                      type="checkbox"
                      checked={Boolean(qubit.showOnCycle)}
                      onChange={(e) => patch({ showOnCycle: e.target.checked })}
                    />
                    <span>Show in cycle page</span>
                  </label>
                )}
              </div>

              <ShowWhenEditor
                value={qubit.showWhen}
                targetKind="qubit"
                candidateQubits={sameTrinketQubits.filter((q) =>
                  choiceMeta
                    ? getChoiceMeta(q)?.groupId !== choiceMeta.groupId
                    : q.id !== qubit.id
                )}
                itemsByLibrary={itemsByLibrary}
                showCycleOption={cycleModuleEnabled}
                onChange={(rule) => patch({ showWhen: rule })}
              />
            </div>
          </div>
        )}
      </div>
    </OverlayBottomSheet>
  )
}
