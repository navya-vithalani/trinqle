import React, { useState } from 'react'
import { Trash2, BookOpen, ShieldAlert } from 'lucide-react'
import {
  getFixedScaleDivisions,
  type Part,
  type Question,
  type PartKind,
  type PartLevel,
  type PartConfig,
  type PartTracking,
  type ScaleConfig,
  type ScaleDisplayType,
  type NumberConfig,
  type TextConfig,
  type LibraryConfig,
  type ShowWhenRule,
  type Library,
  type Item,
} from '../../data/types'
import { LIMITS } from '../../core/limits'
import { OverlayBottomSheet } from './OverlayBottomSheet'
import { ShowWhenControl } from './ShowWhenControl'

const PART_KINDS: { kind: PartKind; label: string }[] = [
  { kind: 'yesno', label: 'Yes / No' },
  { kind: 'scale', label: 'Scale' },
  { kind: 'number', label: 'Number' },
  { kind: 'timerange', label: 'Time range' },
  { kind: 'text', label: 'Text' },
  { kind: 'library', label: 'Library' },
]

interface PartSheetProps {
  isOpen: boolean
  part: Part | null
  partNumberInQuestion: number
  question: Question | null
  hasOtherCorePartsInQuestion: boolean
  candidateShowWhenParts: Part[]
  libraries: Library[]
  itemsByLibrary: Record<string, Item[]>
  cycleModuleEnabled: boolean
  trackingExtrasEnabled: boolean
  onOpenLibraryManager: () => void
  onCreateLibrary?: (name: string) => Promise<Library | null>
  onChange: (updated: Part) => void
  onDelete: (partId: string) => void
  onClose: () => void
}

const SCALE_FIXED_OPTIONS: { disp: ScaleDisplayType; label: string; hint: string }[] = [
  { disp: 'slider', label: 'Slider', hint: '10' },
  { disp: 'blocks', label: 'Blocks', hint: '10' },
  { disp: 'stars', label: 'Stars', hint: '5' },
  { disp: 'faces', label: 'Faces', hint: '5' },
]

export const PartSheet: React.FC<PartSheetProps> = ({
  isOpen,
  part,
  partNumberInQuestion,
  question,
  hasOtherCorePartsInQuestion,
  candidateShowWhenParts,
  libraries,
  itemsByLibrary,
  cycleModuleEnabled,
  trackingExtrasEnabled,
  onOpenLibraryManager,
  onCreateLibrary,
  onChange,
  onDelete,
  onClose,
}) => {
  const [creatingLib, setCreatingLib] = useState(false)
  const [newLibName, setNewLibName] = useState('')
  const [savingLib, setSavingLib] = useState(false)

  if (!part || !question) return null

  const cfg = (part.config || {}) as Partial<
    ScaleConfig & NumberConfig & TextConfig & LibraryConfig & { tracking?: PartTracking }
  >
  const scaleDisplay = (cfg.display || 'slider') as ScaleDisplayType
  const numberUnit = cfg.unit || ''
  const isLongText = Boolean(cfg.multiline)
  const libraryId = cfg.libraryId || libraries[0]?.id || ''
  const libraryMulti = cfg.multi ?? true

  const gateForcesCore = part.kind === 'yesno' && Boolean(part.gate) && hasOtherCorePartsInQuestion
  const effectiveLevel: PartLevel = gateForcesCore ? 'core' : part.level

  const patchPart = (patch: Partial<Part>) => {
    onChange({ ...part, ...patch })
  }

  const patchConfig = (nextCfg: PartConfig) => {
    onChange({ ...part, config: nextCfg })
  }

  const handleKindSelect = (nextKind: PartKind) => {
    let nextConfig: PartConfig = {}
    if (nextKind === 'scale') {
      nextConfig = { display: 'slider', divisions: 10 }
    } else if (nextKind === 'number') {
      nextConfig = {}
    } else if (nextKind === 'text') {
      nextConfig = { multiline: false }
    } else if (nextKind === 'library') {
      nextConfig = {
        libraryId: libraries[0]?.id || '',
        multi: true,
        creatable: true,
      }
    }
    patchPart({
      kind: nextKind,
      gate: nextKind === 'yesno' ? part.gate : undefined,
      config: nextConfig,
    })
  }

  const toggleLevelPill = () => {
    if (gateForcesCore) return
    patchPart({ level: effectiveLevel === 'core' ? 'extra' : 'core' })
  }

  const tracking = cfg.tracking
  const canHaveTracking =
    trackingExtrasEnabled && part.kind !== 'text' && part.kind !== 'library'

  const headerActions = (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        disabled={gateForcesCore}
        onClick={toggleLevelPill}
        title={
          gateForcesCore
            ? 'Core automatically because another part in this question is Core'
            : 'Tap to switch between Core and Extra'
        }
        className={`px-2.5 py-0.5 rounded-[var(--radius-pill)] text-[11px] font-bold capitalize transition-colors disabled:opacity-70 ${
          effectiveLevel === 'core'
            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
            : 'bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink-soft)]'
        }`}
      >
        {effectiveLevel}
      </button>
      <button
        type="button"
        data-icon-id="form_delete_item"
        onClick={() => onDelete(part.id)}
        aria-label="Delete part"
        title="Delete part"
        className="p-1 rounded-full text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10 active:scale-95"
      >
        <Trash2 size={14} />
      </button>
    </div>
  )

  return (
    <OverlayBottomSheet
      isOpen={isOpen}
      title={`Part ${partNumberInQuestion} of question ${question.label}`}
      headerActions={headerActions}
      scrollTargetId={`editor-part-tile-${part.id}`}
      onClose={onClose}
    >
      <div className="space-y-2">
        {/* Row 1: Label + Kind Dropdown */}
        <div className="flex items-center gap-2">
          <input
            type="text"
            aria-label="Part label"
            value={part.label}
            maxLength={LIMITS.PART_LABEL}
            onChange={(e) => patchPart({ label: e.target.value })}
            placeholder="Part label..."
            className="flex-1 min-w-0 px-2.5 py-1.5 text-xs font-medium rounded-[var(--radius-s)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)]"
          />

          <select
            aria-label="Part kind"
            value={part.kind}
            onChange={(e) => handleKindSelect(e.target.value as PartKind)}
            className="px-2 py-1.5 text-xs font-semibold rounded-[var(--radius-s)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink)] shrink-0 max-w-[45%] truncate"
          >
            {PART_KINDS.map((k) => (
              <option key={k.kind} value={k.kind}>
                {k.label}
              </option>
            ))}
          </select>
        </div>

        {/* Row 2: Compact kind-specific config */}
        {part.kind === 'scale' && (
          <div className="space-y-1">
            <div className="grid grid-cols-4 gap-1">
              {SCALE_FIXED_OPTIONS.map((opt) => (
                <button
                  key={opt.disp}
                  type="button"
                  onClick={() =>
                    patchConfig({
                      ...cfg,
                      display: opt.disp,
                      divisions: getFixedScaleDivisions(opt.disp),
                    })
                  }
                  className={`py-1 px-1 rounded-[var(--radius-s)] text-[11px] font-semibold border flex flex-col items-center leading-tight ${
                    scaleDisplay === opt.disp
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                      : 'bg-[var(--color-bg)] text-[var(--color-ink)] border-[var(--color-line)]'
                  }`}
                >
                  <span>{opt.label}</span>
                  <span className="text-[9px] opacity-80">{opt.hint} steps</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {part.kind === 'number' && (
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-semibold text-[var(--color-ink-soft)] shrink-0">
              Unit
            </span>
            <input
              type="text"
              aria-label="Number unit"
              value={numberUnit}
              maxLength={LIMITS.UNIT_LABEL}
              onChange={(e) =>
                patchConfig({
                  ...cfg,
                  ...(e.target.value.trim() ? { unit: e.target.value } : { unit: undefined }),
                })
              }
              placeholder="e.g. min, km, cups"
              className="flex-1 min-w-0 px-2.5 py-1 text-xs rounded-[var(--radius-s)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink)]"
            />
          </div>
        )}

        {part.kind === 'text' && (
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
              Text size
            </span>
            <div className="flex items-center gap-1 flex-1 justify-end">
              {[
                { label: `Short (${LIMITS.SHORT_TEXT})`, val: false },
                { label: `Long (${LIMITS.LONG_TEXT})`, val: true },
              ].map((opt) => (
                <button
                  key={String(opt.val)}
                  type="button"
                  onClick={() => patchConfig({ ...cfg, multiline: opt.val })}
                  className={`px-2.5 py-1 rounded-[var(--radius-s)] text-[11px] font-semibold border ${
                    isLongText === opt.val
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                      : 'bg-[var(--color-bg)] text-[var(--color-ink)] border-[var(--color-line)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        )}

        {part.kind === 'library' && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 min-w-0">
              <select
                aria-label="Library"
                value={libraryId}
                onChange={(e) => {
                  const val = e.target.value
                  if (val === '__create_new__') {
                    if (onCreateLibrary) {
                      setCreatingLib(true)
                      setNewLibName('')
                    } else {
                      onOpenLibraryManager()
                    }
                    return
                  }
                  patchConfig({
                    libraryId: val,
                    multi: libraryMulti,
                    creatable: cfg.creatable ?? true,
                  })
                }}
                className="flex-1 min-w-0 max-w-full truncate px-2 py-1 text-xs rounded-[var(--radius-s)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink)]"
              >
                {libraries.map((lib) => (
                  <option key={lib.id} value={lib.id}>
                    {lib.name}
                  </option>
                ))}
                <option value="__create_new__">+ Add new library...</option>
              </select>
              <button
                type="button"
                aria-label={`Selection mode: ${libraryMulti ? 'Multi' : 'Single'}`}
                onClick={() =>
                  patchConfig({
                    libraryId,
                    multi: !libraryMulti,
                    creatable: cfg.creatable ?? true,
                  })
                }
                className={`px-2 py-1 rounded-[var(--radius-s)] text-[11px] font-semibold border shrink-0 ${
                  libraryMulti
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                    : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border-[var(--color-line)]'
                }`}
              >
                {libraryMulti ? 'Multi' : 'Single'}
              </button>
              <button
                type="button"
                data-icon-id="form_manage_libraries"
                onClick={onOpenLibraryManager}
                aria-label="Manage libraries"
                className="p-1.5 rounded-[var(--radius-s)] border border-[var(--color-line)] text-[var(--color-accent)] shrink-0"
                title="Manage libraries"
              >
                <BookOpen size={13} />
              </button>
            </div>

            {creatingLib && (
              <div className="flex items-center gap-1.5 min-w-0">
                <input
                  type="text"
                  aria-label="New library name"
                  value={newLibName}
                  onChange={(e) => setNewLibName(e.target.value)}
                  placeholder="New library name..."
                  autoFocus
                  className="flex-1 min-w-0 px-2 py-1 text-xs rounded-[var(--radius-s)] bg-[var(--color-bg)] border border-[var(--color-accent)] text-[var(--color-ink)] focus:outline-none"
                />
                <button
                  type="button"
                  disabled={savingLib || !newLibName.trim()}
                  onClick={async () => {
                    if (!onCreateLibrary || !newLibName.trim()) return
                    setSavingLib(true)
                    try {
                      const created = await onCreateLibrary(newLibName)
                      if (created) {
                        patchConfig({
                          libraryId: created.id,
                          multi: libraryMulti,
                          creatable: cfg.creatable ?? true,
                        })
                      }
                      setCreatingLib(false)
                      setNewLibName('')
                    } finally {
                      setSavingLib(false)
                    }
                  }}
                  className="px-2.5 py-1 rounded-[var(--radius-s)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-bold shrink-0 disabled:opacity-50"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreatingLib(false)
                    setNewLibName('')
                  }}
                  className="px-2 py-1 rounded-[var(--radius-s)] border border-[var(--color-line)] text-[11px] text-[var(--color-ink-soft)] shrink-0"
                >
                  Cancel
                </button>
              </div>
            )}
          </div>
        )}

        {part.kind === 'yesno' && (
          <label className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-[var(--radius-s)] bg-[var(--color-bg)]/60 border border-[var(--color-line)] cursor-pointer text-[11px]">
            <span className="inline-flex items-center gap-1 font-medium text-[var(--color-ink)]">
              <ShieldAlert size={12} className="text-[var(--color-accent)] shrink-0" />
              <span>Gate: show other parts only when Yes</span>
            </span>
            <input
              type="checkbox"
              checked={Boolean(part.gate)}
              onChange={(e) => patchPart({ gate: e.target.checked })}
              className="accent-[var(--color-accent)] shrink-0"
            />
          </label>
        )}

        {/* Row 3: Compact ShowWhen */}
        <ShowWhenControl
          value={part.showWhen}
          candidateParts={candidateShowWhenParts}
          libraries={libraries}
          itemsByLibrary={itemsByLibrary}
          showCycleOption={cycleModuleEnabled}
          onChange={(showWhen: ShowWhenRule | undefined) => patchPart({ showWhen })}
        />

        {/* Compact Tracking target (ONLY if Tracking extras enabled) */}
        {canHaveTracking && (
          <div className="space-y-1.5 p-2 rounded-[var(--radius-s)] bg-[var(--color-bg)]/60 border border-[var(--color-line)]">
            <label className="flex items-center justify-between text-[11px] font-semibold text-[var(--color-ink)]">
              <span>Target hit rule</span>
              <input
                type="checkbox"
                checked={Boolean(tracking)}
                onChange={(e) => {
                  if (!e.target.checked) {
                    const { tracking: _omit, ...rest } = cfg
                    patchConfig(rest)
                  } else if (part.kind === 'yesno') {
                    patchConfig({ ...cfg, tracking: { mode: 'yesno', want: 'yes' } })
                  } else if (part.kind === 'scale' || part.kind === 'number') {
                    patchConfig({
                      ...cfg,
                      tracking: { mode: 'compare', op: 'gte', value: 5 },
                    })
                  } else if (part.kind === 'timerange') {
                    patchConfig({
                      ...cfg,
                      tracking: { mode: 'duration', op: 'gte', minutes: 420 },
                    })
                  }
                }}
                className="accent-[var(--color-accent)]"
              />
            </label>

            {tracking && tracking.mode === 'yesno' && (
              <div className="flex gap-1.5">
                {(['yes', 'no'] as const).map((w) => (
                  <button
                    key={w}
                    type="button"
                    onClick={() => patchConfig({ ...cfg, tracking: { mode: 'yesno', want: w } })}
                    className={`flex-1 py-1 rounded text-[11px] font-bold capitalize border ${
                      tracking.want === w
                        ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                        : 'bg-[var(--color-surface)] border-[var(--color-line)]'
                    }`}
                  >
                    Want: {w}
                  </button>
                ))}
              </div>
            )}

            {tracking && tracking.mode === 'compare' && (() => {
              const scaleDivs =
                part.kind === 'scale'
                  ? getFixedScaleDivisions(cfg.display as ScaleDisplayType | undefined)
                  : null
              const displayValue =
                scaleDivs !== null
                  ? Math.round((tracking.value / 10) * scaleDivs * 10) / 10
                  : tracking.value
              return (
                <div className="flex items-center gap-1.5">
                  <select
                    value={tracking.op}
                    onChange={(e) =>
                      patchConfig({
                        ...cfg,
                        tracking: {
                          mode: 'compare',
                          op: e.target.value as 'gte' | 'lte' | 'eq',
                          value: tracking.value,
                        },
                      })
                    }
                    className="flex-1 px-2 py-1 text-xs rounded bg-[var(--color-surface)] border border-[var(--color-line)]"
                  >
                    <option value="gte">At least</option>
                    <option value="lte">At most</option>
                    <option value="eq">Exactly</option>
                  </select>
                  <input
                    type="number"
                    step="any"
                    min={scaleDivs !== null ? 0 : undefined}
                    max={scaleDivs !== null ? scaleDivs : undefined}
                    value={displayValue}
                    onChange={(e) => {
                      const raw = Number(e.target.value) || 0
                      const stored =
                        scaleDivs !== null
                          ? Math.min(10, Math.max(0, Math.round((raw / scaleDivs) * 10 * 10) / 10))
                          : raw
                      patchConfig({
                        ...cfg,
                        tracking: {
                          mode: 'compare',
                          op: tracking.op,
                          value: stored,
                        },
                      })
                    }}
                    className="w-20 px-2 py-1 text-xs rounded bg-[var(--color-surface)] border border-[var(--color-line)]"
                  />
                  {scaleDivs !== null && (
                    <span className="text-[10px] font-semibold text-[var(--color-ink-soft)] shrink-0">
                      / {scaleDivs}
                    </span>
                  )}
                </div>
              )
            })()}

            {tracking && (tracking.mode === 'duration' || tracking.mode === 'window') && (
              <div className="space-y-1.5">
                <div className="grid grid-cols-2 gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      patchConfig({
                        ...cfg,
                        tracking: { mode: 'duration', op: 'gte', minutes: 420 },
                      })
                    }
                    className={`py-1 rounded text-[11px] font-semibold border ${
                      tracking.mode === 'duration'
                        ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                        : 'bg-[var(--color-surface)] border-[var(--color-line)]'
                    }`}
                  >
                    Duration goal
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      patchConfig({
                        ...cfg,
                        tracking: {
                          mode: 'window',
                          start: '22:30',
                          end: '06:30',
                          toleranceMin: 30,
                        },
                      })
                    }
                    className={`py-1 rounded text-[11px] font-semibold border ${
                      tracking.mode === 'window'
                        ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                        : 'bg-[var(--color-surface)] border-[var(--color-line)]'
                    }`}
                  >
                    Target window
                  </button>
                </div>

                {tracking.mode === 'duration' ? (
                  <div className="flex items-center gap-1">
                    <select
                      value={tracking.op}
                      onChange={(e) =>
                        patchConfig({
                          ...cfg,
                          tracking: {
                            ...tracking,
                            op: e.target.value as 'gte' | 'lte' | 'eq',
                          },
                        })
                      }
                      className="px-1.5 py-1 text-[11px] rounded bg-[var(--color-surface)] border border-[var(--color-line)]"
                    >
                      <option value="gte">At least</option>
                      <option value="lte">At most</option>
                      <option value="eq">Exactly</option>
                    </select>
                    <input
                      type="number"
                      min={0}
                      max={23}
                      value={Math.floor(tracking.minutes / 60)}
                      onChange={(e) => {
                        const h = Math.max(0, Number(e.target.value) || 0)
                        const m = tracking.minutes % 60
                        patchConfig({ ...cfg, tracking: { ...tracking, minutes: h * 60 + m } })
                      }}
                      className="w-12 px-1.5 py-1 text-xs rounded bg-[var(--color-surface)] border border-[var(--color-line)]"
                    />
                    <span className="text-[11px] text-[var(--color-ink-soft)]">h</span>
                    <input
                      type="number"
                      min={0}
                      max={59}
                      value={tracking.minutes % 60}
                      onChange={(e) => {
                        const h = Math.floor(tracking.minutes / 60)
                        const m = Math.max(0, Math.min(59, Number(e.target.value) || 0))
                        patchConfig({ ...cfg, tracking: { ...tracking, minutes: h * 60 + m } })
                      }}
                      className="w-12 px-1.5 py-1 text-xs rounded bg-[var(--color-surface)] border border-[var(--color-line)]"
                    />
                    <span className="text-[11px] text-[var(--color-ink-soft)]">m</span>
                  </div>
                ) : (
                  <div className="grid grid-cols-3 gap-1">
                    <input
                      type="time"
                      value={tracking.start}
                      onChange={(e) =>
                        patchConfig({ ...cfg, tracking: { ...tracking, start: e.target.value } })
                      }
                      className="px-1.5 py-1 text-[11px] rounded bg-[var(--color-surface)] border border-[var(--color-line)]"
                    />
                    <input
                      type="time"
                      value={tracking.end}
                      onChange={(e) =>
                        patchConfig({ ...cfg, tracking: { ...tracking, end: e.target.value } })
                      }
                      className="px-1.5 py-1 text-[11px] rounded bg-[var(--color-surface)] border border-[var(--color-line)]"
                    />
                    <input
                      type="number"
                      min={0}
                      value={tracking.toleranceMin}
                      onChange={(e) =>
                        patchConfig({
                          ...cfg,
                          tracking: {
                            ...tracking,
                            toleranceMin: Math.max(0, Number(e.target.value) || 0),
                          },
                        })
                      }
                      placeholder="±m"
                      className="px-1.5 py-1 text-[11px] rounded bg-[var(--color-surface)] border border-[var(--color-line)]"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* Row 4: Show in Calendar & Show on Cycle Page in SAME row */}
        <div className="flex items-center gap-2 pt-0.5">
          <label className="flex-1 flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-s)] border border-[var(--color-line)] text-[11px] text-[var(--color-ink)] cursor-pointer">
            <span className="truncate">Show in calendar</span>
            <input
              type="checkbox"
              checked={Boolean(part.showInCalendar)}
              onChange={(e) => patchPart({ showInCalendar: e.target.checked })}
              className="accent-[var(--color-accent)] shrink-0"
            />
          </label>

          {cycleModuleEnabled && (
            <label className="flex-1 flex items-center justify-between gap-1.5 px-2.5 py-1.5 rounded-[var(--radius-s)] border border-[var(--color-line)] text-[11px] text-[var(--color-ink)] cursor-pointer">
              <span className="truncate">Show on cycle</span>
              <input
                type="checkbox"
                checked={Boolean(part.showOnCycle)}
                onChange={(e) => patchPart({ showOnCycle: e.target.checked })}
                className="accent-[var(--color-accent)] shrink-0"
              />
            </label>
          )}
        </div>
      </div>
    </OverlayBottomSheet>
  )
}
