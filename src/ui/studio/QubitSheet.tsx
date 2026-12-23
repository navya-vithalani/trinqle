import React, { useState } from 'react'
import { Archive, BookOpen, ChevronDown, ChevronRight, Plus } from 'lucide-react'
import type {
  Item,
  Library,
  LibraryQubitConfig,
  MediaAllows,
  MediaQubitConfig,
  NumberAggregate,
  NumberQubitConfig,
  Qubit,
  QubitConfig,
  QubitKind,
  QubitTracking,
  ScaleDisplayType,
  ScaleQubitConfig,
  TextQubitConfig,
  TimeAcceptField,
  TimeQubitConfig,
  TimeQubitMode,
  Trinket,
  VoiceQubitConfig,
  YesNoQubitConfig,
} from '../../data/types'
import { LIMITS } from '../../core/limits'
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
  onRetire,
  onClose,
}) => {
  const [creatingLib, setCreatingLib] = useState(false)
  const [newLibName, setNewLibName] = useState('')
  const [savingLib, setSavingLib] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)

  if (!qubit || !trinket) return null

  const patch = (fields: Partial<Qubit>) => {
    onChange({ ...qubit, ...fields })
  }

  const patchConfig = (cfgPatch: Record<string, unknown>) => {
    patch({ config: { ...qubit.config, ...cfgPatch } as QubitConfig })
  }

  const switchKind = (nextKind: QubitKind) => {
    let nextCfg: QubitConfig = {}
    if (nextKind === 'yesno') nextCfg = { noOnSavedDay: true }
    else if (nextKind === 'scale') nextCfg = { display: 'triangles' }
    else if (nextKind === 'time') nextCfg = { mode: 'range', snapMinutes: 5 }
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
      <button
        type="button"
        data-icon-id="studio_retire"
        onClick={() => onRetire(qubit.id)}
        className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-semibold text-[var(--color-danger)]"
      >
        <Archive size={11} />
        <span>Retire</span>
      </button>
    </div>
  )

  return (
    <OverlayBottomSheet
      isOpen={isOpen}
      title={`Qubit · ${trinket.title}`}
      headerActions={headerActions}
      scrollTargetId={`editor-qubit-tile-${qubit.id}`}
      onClose={onClose}
    >
      {/* Row 1: Title + Kind Dropdown on the right */}
      <div className="flex items-center gap-2">
        <input
          type="text"
          aria-label="Qubit title"
          maxLength={LIMITS.PART_LABEL}
          value={qubit.title}
          onChange={(e) => patch({ title: e.target.value })}
          placeholder="Qubit title..."
          className="flex-1 min-w-0 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)]"
        />

        <select
          aria-label="Qubit kind"
          value={qubit.kind}
          onChange={(e) => switchKind(e.target.value as QubitKind)}
          className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1.5 text-xs font-semibold text-[var(--color-ink)] shrink-0 max-w-[42%]"
        >
          {QUBIT_KINDS.map((opt) => (
            <option key={opt.kind} value={opt.kind}>
              {opt.label}
            </option>
          ))}
        </select>
      </div>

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
      {qubit.kind !== 'link' && (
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

          {qubit.kind === 'time' && (
            <div className="flex items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-[var(--color-ink-soft)]">Mode</span>
                <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5">
                  {(['range', 'point'] as const).map((tm) => {
                    const active = (timeCfg.mode ?? 'range') === tm
                    return (
                      <button
                        key={tm}
                        type="button"
                        aria-pressed={active}
                        onClick={() => patchConfig({ mode: tm satisfies TimeQubitMode })}
                        className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold capitalize transition-colors ${
                          active
                            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                            : 'text-[var(--color-ink-soft)]'
                        }`}
                      >
                        {tm}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="flex items-center gap-1.5">
                <span className="font-semibold text-[var(--color-ink-soft)]">Snap</span>
                <select
                  aria-label="Clock snap"
                  value={timeCfg.snapMinutes ?? 5}
                  onChange={(e) => patchConfig({ snapMinutes: Number(e.target.value) })}
                  className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1 text-xs font-semibold text-[var(--color-ink)]"
                >
                  {[1, 5, 10, 15, 30].map((s) => (
                    <option key={s} value={s}>
                      {s}m
                    </option>
                  ))}
                </select>
              </div>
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
            <div className="space-y-2">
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

              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-semibold text-[var(--color-ink-soft)]">Daily summary</span>
                <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 shrink-0">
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

          {qubit.kind !== 'voice' && (
            <div className="pt-1">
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
                <div className="mt-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)]/60 p-2.5 space-y-2 text-xs">
                  {qubit.kind === 'yesno' && (
                    <label className="inline-flex items-center gap-1.5 text-[var(--color-ink)]">
                      <input
                        type="checkbox"
                        checked={yesNoCfg.noOnSavedDay !== false}
                        onChange={(e) => patchConfig({ noOnSavedDay: e.target.checked })}
                      />
                      <span>Unanswered becomes No on saved day</span>
                    </label>
                  )}

                  {qubit.kind === 'text' && (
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

                  {qubit.kind === 'media' && (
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

                  {qubit.kind === 'library' && (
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

                  {qubit.kind === 'number' && (
                    <div className="space-y-2">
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

                  {qubit.kind === 'time' && (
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
                            const active = (timeCfg.anchor ?? 'startsOnDay') === opt.value
                            return (
                              <button
                                key={opt.value}
                                type="button"
                                aria-pressed={active}
                                onClick={() => patchConfig({ anchor: opt.value })}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors ${
                                  active
                                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                                    : 'text-[var(--color-ink-soft)]'
                                }`}
                              >
                                {opt.label}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                      <div className="space-y-1">
                        <span className="font-semibold text-[var(--color-ink-soft)] block">Accepted inputs</span>
                        <div className="flex flex-wrap gap-2">
                          {(['start', 'end', 'duration', 'at'] as TimeAcceptField[]).map((fld) => {
                            const current = timeCfg.accepts ?? []
                            const checked = current.includes(fld)
                            return (
                              <label key={fld} className="inline-flex items-center gap-1 text-[11px] capitalize">
                                <input
                                  type="checkbox"
                                  checked={checked}
                                  onChange={(e) => {
                                    const next = e.target.checked
                                      ? [...current, fld]
                                      : current.filter((f) => f !== fld)
                                    patchConfig({ accepts: next.length > 0 ? next : undefined })
                                  }}
                                />
                                <span>{fld}</span>
                              </label>
                            )
                          })}
                        </div>
                      </div>
                    </div>
                  )}

                  {(qubit.kind === 'yesno' ||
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
                                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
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
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* Divider: General Flags + Master Show When */}
      <div className="pt-2 border-t border-[var(--color-line)] space-y-2">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-ink)]">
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
              checked={Boolean(qubit.showInCalendar)}
              onChange={(e) => patch({ showInCalendar: e.target.checked })}
            />
            <span>Show in calendar</span>
          </label>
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
          candidateQubits={sameTrinketQubits.filter((q) => q.id !== qubit.id)}
          itemsByLibrary={itemsByLibrary}
          showCycleOption={cycleModuleEnabled}
          onChange={(rule) => patch({ showWhen: rule })}
        />
      </div>
    </OverlayBottomSheet>
  )
}
