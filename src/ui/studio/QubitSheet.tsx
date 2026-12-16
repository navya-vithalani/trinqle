import React, { useState } from 'react'
import { AlertTriangle, BookOpen, Plus, Trash2 } from 'lucide-react'
import type {
  Item,
  Library,
  LibraryQubitConfig,
  MediaAllows,
  MediaQubitConfig,
  NumberQubitConfig,
  Qubit,
  QubitConfig,
  QubitKind,
  QubitLevel,
  ScaleDisplayType,
  ScaleQubitConfig,
  TextQubitConfig,
  TimeQubitConfig,
  TimeQubitMode,
  Trinket,
  VoiceQubitConfig,
} from '../../data/types'
import { LIMITS } from '../../core/limits'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { OverlayBottomSheet } from './OverlayBottomSheet'
import { ShowWhenEditor } from './ShowWhenEditor'

const QUBIT_KINDS: Array<{ kind: QubitKind; label: string }> = [
  { kind: 'yesno', label: 'Yes / No' },
  { kind: 'scale', label: 'Scale' },
  { kind: 'number', label: 'Number' },
  { kind: 'time', label: 'Time' },
  { kind: 'media', label: 'Media' },
  { kind: 'voice', label: 'Voice' },
  { kind: 'link', label: 'Link' },
  { kind: 'library', label: 'Library' },
  { kind: 'text', label: 'Text' },
]

const SCALE_OPTIONS: Array<{ disp: ScaleDisplayType; label: string; hint: string }> = [
  { disp: 'triangles', label: 'Triangles', hint: '7' },
  { disp: 'stars', label: 'Stars', hint: '5' },
  { disp: 'blocks', label: 'Blocks', hint: '10' },
  { disp: 'slider', label: 'Slider', hint: '10' },
]

const TIME_MODES: Array<{ mode: TimeQubitMode; label: string }> = [
  { mode: 'range', label: 'Range' },
  { mode: 'point', label: 'Point' },
]

const MEDIA_ALLOW_OPTIONS: Array<{ allows: MediaAllows; label: string }> = [
  { allows: 'both', label: 'Photo & Video' },
  { allows: 'photo', label: 'Photo only' },
  { allows: 'video', label: 'Video only' },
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
  onRetireAndReplace: (oldQubitId: string, replacement: Qubit) => void
  onRetire: (qubitId: string) => void
  onClose: () => void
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
  onRetireAndReplace,
  onRetire,
  onClose,
}) => {
  const [creatingLib, setCreatingLib] = useState(false)
  const [newLibName, setNewLibName] = useState('')
  const [savingLib, setSavingLib] = useState(false)

  if (!qubit || !trinket) return null

  const patch = (fields: Partial<Qubit>) => {
    onChange({ ...qubit, ...fields })
  }

  const patchConfig = (cfgPatch: Record<string, unknown>) => {
    patch({ config: { ...qubit.config, ...cfgPatch } as QubitConfig })
  }

  const switchKind = (nextKind: QubitKind) => {
    let nextCfg: QubitConfig = {}
    if (nextKind === 'scale') nextCfg = { display: 'triangles' }
    else if (nextKind === 'time') nextCfg = { mode: 'range', snapMinutes: 5 }
    else if (nextKind === 'media') nextCfg = { allows: 'both', maxSeconds: 30 }
    else if (nextKind === 'voice') nextCfg = { maxSeconds: 300 }
    else if (nextKind === 'text') nextCfg = { multiline: true, tags: false }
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

  return (
    <OverlayBottomSheet
      isOpen={isOpen}
      title={`Qubit · ${trinket.title}`}
      scrollTargetId={`editor-qubit-tile-${qubit.id}`}
      headerActions={
        <button
          type="button"
          data-icon-id="form_delete_item"
          aria-label={getIconAriaLabel('form_delete_item')}
          onClick={() => onRetire(qubit.id)}
          className="p-1 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
          title="Retire qubit"
        >
          <Trash2 size={13} />
        </button>
      }
      onClose={onClose}
    >
      {meaningConflictReason && originalQubit && (
        <div className="rounded-xl border border-[var(--color-warn)]/60 bg-[var(--color-warn)]/12 p-2.5 space-y-2 text-[11px]">
          <div className="flex items-start gap-1.5 font-semibold text-[var(--color-ink)]">
            <AlertTriangle size={14} className="text-[var(--color-warn)] shrink-0 mt-0.5" />
            <span>{meaningConflictReason}</span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onRetireAndReplace(originalQubit.id, qubit)}
              className="px-2.5 py-1 rounded-lg bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] font-bold"
            >
              Retire &amp; create new
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...originalQubit })}
              className="px-2.5 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] font-semibold text-[var(--color-ink-soft)]"
            >
              Revert change
            </button>
          </div>
        </div>
      )}

      {/* Title & Level */}
      <div className="grid grid-cols-3 gap-2 items-end">
        <label className="col-span-2 block text-[11px] font-semibold text-[var(--color-ink-soft)]">
          Title
          <input
            type="text"
            maxLength={LIMITS.PART_LABEL}
            value={qubit.title}
            onChange={(e) => patch({ title: e.target.value })}
            className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)]"
          />
        </label>

        <div className="space-y-1">
          <span className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
            Level
          </span>
          <div className="grid grid-cols-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 text-[11px] font-bold">
            {(['core', 'extra'] as QubitLevel[]).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => patch({ level: lvl })}
                className={`py-1 rounded-lg capitalize ${
                  qubit.level === lvl
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                    : 'text-[var(--color-ink-soft)]'
                }`}
              >
                {lvl}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Kind Picker */}
      <div className="space-y-1">
        <span className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
          Kind
        </span>
        <div className="grid grid-cols-3 gap-1">
          {QUBIT_KINDS.map((opt) => (
            <button
              key={opt.kind}
              type="button"
              onClick={() => switchKind(opt.kind)}
              className={`px-2 py-1.5 rounded-xl border text-[11px] font-semibold transition-colors ${
                qubit.kind === opt.kind
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-accent)] font-bold'
                  : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Kind-specific Config */}
      {qubit.kind === 'scale' && (
        <div className="space-y-1">
          <span className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
            Scale appearance
          </span>
          <div className="grid grid-cols-4 gap-1">
            {SCALE_OPTIONS.map((opt) => (
              <button
                key={opt.disp}
                type="button"
                onClick={() => patchConfig({ display: opt.disp })}
                className={`px-2 py-1.5 rounded-xl border text-[11px] font-semibold ${
                  (scaleCfg.display ?? 'triangles') === opt.disp
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-accent)] font-bold'
                    : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                }`}
              >
                {opt.label} ({opt.hint})
              </button>
            ))}
          </div>
        </div>
      )}

      {qubit.kind === 'time' && (
        <div className="grid grid-cols-2 gap-2">
          <div className="space-y-1">
            <span className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
              Time mode
            </span>
            <div className="grid grid-cols-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 text-[11px] font-bold">
              {TIME_MODES.map((m) => (
                <button
                  key={m.mode}
                  type="button"
                  onClick={() => patchConfig({ mode: m.mode })}
                  className={`py-1 rounded-lg ${
                    (timeCfg.mode ?? 'range') === m.mode
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                      : 'text-[var(--color-ink-soft)]'
                  }`}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>

          <label className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
            Clock snap
            <select
              value={timeCfg.snapMinutes ?? 5}
              onChange={(e) => patchConfig({ snapMinutes: Number(e.target.value) })}
              className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1.5 text-xs text-[var(--color-ink)]"
            >
              {[1, 5, 10, 15, 30].map((s) => (
                <option key={s} value={s}>
                  {s} min
                </option>
              ))}
            </select>
          </label>
        </div>
      )}

      {qubit.kind === 'media' && (
        <div className="space-y-1">
          <span className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
            Allowed media (30s video cap)
          </span>
          <div className="grid grid-cols-3 gap-1">
            {MEDIA_ALLOW_OPTIONS.map((opt) => (
              <button
                key={opt.allows}
                type="button"
                onClick={() => patchConfig({ allows: opt.allows, maxSeconds: 30 })}
                className={`px-2 py-1.5 rounded-xl border text-[11px] font-semibold ${
                  (mediaCfg.allows ?? 'both') === opt.allows
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-accent)] font-bold'
                    : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {qubit.kind === 'number' && (
        <div className="grid grid-cols-3 gap-2">
          <label className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
            Unit
            <input
              type="text"
              value={numberCfg.unit ?? ''}
              placeholder="min, pp..."
              onChange={(e) => patchConfig({ unit: e.target.value })}
              className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1 text-xs text-[var(--color-ink)]"
            />
          </label>
          <label className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
            Min
            <input
              type="number"
              value={numberCfg.min ?? ''}
              onChange={(e) =>
                patchConfig({ min: e.target.value === '' ? undefined : Number(e.target.value) })
              }
              className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1 text-xs text-[var(--color-ink)]"
            />
          </label>
          <label className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
            Max
            <input
              type="number"
              value={numberCfg.max ?? ''}
              onChange={(e) =>
                patchConfig({ max: e.target.value === '' ? undefined : Number(e.target.value) })
              }
              className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1 text-xs text-[var(--color-ink)]"
            />
          </label>
        </div>
      )}

      {qubit.kind === 'library' && (
        <div className="space-y-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[var(--color-ink-soft)]">Library</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setCreatingLib((p) => !p)}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--color-accent)]"
              >
                <Plus size={11} />
                <span>New</span>
              </button>
              <button
                type="button"
                onClick={onOpenLibraryManager}
                className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--color-ink-soft)]"
              >
                <BookOpen size={11} />
                <span>Manage</span>
              </button>
            </div>
          </div>

          {creatingLib && (
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={newLibName}
                placeholder="Library name..."
                onChange={(e) => setNewLibName(e.target.value)}
                className="flex-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs"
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
                className="px-2.5 py-1 rounded-lg bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold disabled:opacity-45"
              >
                Add
              </button>
            </div>
          )}

          <select
            value={libCfg.libraryId ?? ''}
            onChange={(e) => patchConfig({ libraryId: e.target.value })}
            className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
          >
            {libraries.map((lib) => (
              <option key={lib.id} value={lib.id}>
                {lib.name} ({itemsByLibrary[lib.id]?.length ?? 0})
              </option>
            ))}
          </select>

          <label className="flex items-center justify-between text-xs text-[var(--color-ink)]">
            <span>Allow multiple items</span>
            <input
              type="checkbox"
              checked={Boolean(libCfg.multi)}
              onChange={(e) => patchConfig({ multi: e.target.checked })}
            />
          </label>
        </div>
      )}

      {qubit.kind === 'text' && (
        <div className="flex flex-wrap items-center gap-4 text-xs text-[var(--color-ink)]">
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={textCfg.multiline !== false}
              onChange={(e) => patchConfig({ multiline: e.target.checked })}
            />
            <span>Multiline</span>
          </label>
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={Boolean(textCfg.tags)}
              onChange={(e) => patchConfig({ tags: e.target.checked })}
            />
            <span>Tag words to Words library</span>
          </label>
        </div>
      )}

      {qubit.kind === 'voice' && (
        <label className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
          Max duration (seconds, up to 300s)
          <input
            type="number"
            min={10}
            max={300}
            value={voiceCfg.maxSeconds ?? 300}
            onChange={(e) =>
              patchConfig({ maxSeconds: Math.min(300, Math.max(10, Number(e.target.value || 300))) })
            }
            className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1 text-xs text-[var(--color-ink)]"
          />
        </label>
      )}

      {/* Behavior Flags */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--color-ink)]">
        <label className="inline-flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={qubit.inherit}
            onChange={(e) => patch({ inherit: e.target.checked })}
          />
          <span>Inherit from parent</span>
        </label>
        <label className="inline-flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={qubit.showInCalendar}
            onChange={(e) => patch({ showInCalendar: e.target.checked })}
          />
          <span>Show in calendar</span>
        </label>
        {cycleModuleEnabled && (
          <label className="inline-flex items-center gap-1.5">
            <input
              type="checkbox"
              checked={qubit.showOnCycle}
              onChange={(e) => patch({ showOnCycle: e.target.checked })}
            />
            <span>Show on cycle</span>
          </label>
        )}
      </div>

      {/* Show When */}
      <ShowWhenEditor
        value={qubit.showWhen}
        targetKind="qubit"
        candidateQubits={sameTrinketQubits.filter((q) => q.id !== qubit.id)}
        itemsByLibrary={itemsByLibrary}
        showCycleOption={cycleModuleEnabled}
        onChange={(rule) => patch({ showWhen: rule })}
      />
    </OverlayBottomSheet>
  )
}
