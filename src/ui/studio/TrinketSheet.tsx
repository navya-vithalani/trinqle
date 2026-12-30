import React, { useState } from 'react'
import { Archive, ChevronDown, ChevronRight, X } from 'lucide-react'
import {
  WORDS_LIBRARY_ID,
  type Item,
  type Jar,
  type Library,
  type Trinket,
} from '../../data/types'
import { LIMITS } from '../../core/limits'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'
import { IconPickerButton } from './IconPickerModal'
import { OverlayBottomSheet } from './OverlayBottomSheet'
import { ShapeDropdown } from './ShapeDropdown'
import { ShowWhenEditor } from './ShowWhenEditor'

interface TrinketSheetProps {
  isOpen: boolean
  trinket: Trinket | null
  jars: Jar[]
  allTrinkets: Trinket[]
  libraries: Library[]
  itemsByLibrary: Record<string, Item[]>
  pinnedCountOtherThanCurrent: number
  cycleModuleEnabled: boolean
  variant?: 'bottom' | 'center'
  onDone?: () => void
  onChange: (updated: Trinket) => void
  onRetire: (trinketId: string) => void
  onQuickCreateLibrary?: (name: string) => Promise<Library | null>
  onClose: () => void
}

export const TrinketSheet: React.FC<TrinketSheetProps> = ({
  isOpen,
  trinket,
  jars,
  allTrinkets,
  libraries,
  itemsByLibrary,
  pinnedCountOtherThanCurrent,
  cycleModuleEnabled,
  variant = 'bottom',
  onDone,
  onChange,
  onRetire,
  onQuickCreateLibrary,
  onClose,
}) => {
  const [subEntriesModalOpen, setSubEntriesModalOpen] = useState(false)
  const [showAdvanced, setShowAdvanced] = useState(false)
  const [moveNotice, setMoveNotice] = useState<string | null>(null)
  const [creatingLabelLib, setCreatingLabelLib] = useState(false)
  const [newLabelLibName, setNewLabelLibName] = useState('')
  useBackLayer(subEntriesModalOpen, () => setSubEntriesModalOpen(false), { scrollLock: true })

  if (!trinket) return null

  const patch = (fields: Partial<Trinket>) => onChange({ ...trinket, ...fields })
  const currentJar = jars.find((j) => j.id === trinket.jarId)
  const effectiveColor = currentJar?.color ?? 'amber'
  const isInCheckInJar = currentJar?.layout === 'form'
  const checkInJarIds = new Set(jars.filter((j) => j.layout === 'form').map((j) => j.id))
  const pinDisabled = !trinket.pinToCapture && pinnedCountOtherThanCurrent >= 3
  const labelLibraries = libraries.filter((l) => l.id !== WORDS_LIBRARY_ID)
  const subEntryCandidates = allTrinkets.filter(
    (c) => !c.validTo && !c.deletedAt && !checkInJarIds.has(c.jarId)
  )
  const selectedChildCount = trinket.children.filter((id) =>
    subEntryCandidates.some((c) => c.id === id)
  ).length

  return (
    <>
      <OverlayBottomSheet
        isOpen={isOpen}
        title={variant === 'center' ? `New Trinket · ${trinket.title}` : `Trinket · ${trinket.title}`}
        scrollTargetId={`editor-trinket-box-${trinket.id}`}
        variant={variant}
        onDone={onDone}
        headerActions={
          <div className="flex items-center gap-1.5">
            <ShapeDropdown
              value={trinket.shape}
              color={effectiveColor}
              onChange={(shape) => patch({ shape })}
            />
            <IconPickerButton
              iconOnly
              value={trinket.icon ?? 'Sparkles'}
              onChange={(icon) => patch({ icon })}
            />
            {variant !== 'center' && (
              <button
                type="button"
                data-icon-id="studio_retire"
                onClick={() => onRetire(trinket.id)}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-semibold text-[var(--color-danger)]"
              >
                <Archive size={11} />
                <span>Retire</span>
              </button>
            )}
          </div>
        }
        onClose={onClose}
      >
        {/* Title + Move Jar dropdown */}
        <div className="flex items-center gap-2">
          <input
            type="text"
            aria-label="Trinket title"
            maxLength={LIMITS.SECTION_NAME}
            value={trinket.title}
            onChange={(e) => patch({ title: e.target.value })}
            placeholder="Trinket title..."
            className="flex-1 min-w-0 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)]"
          />

          {jars.length > 1 && (
            <select
              aria-label="Move to jar"
              value={trinket.jarId}
              onChange={(e) => {
                const nextJarId = e.target.value
                const targetJar = jars.find((j) => j.id === nextJarId)
                if (targetJar?.layout === 'form') {
                  if (trinket.pinToCapture) {
                    setMoveNotice(
                      `Quick-capture pin cleared because "${targetJar.title}" is a Check-in jar.`
                    )
                  } else {
                    setMoveNotice(null)
                  }
                  patch({
                    jarId: nextJarId,
                    pinToCapture: false,
                    children: trinket.children.filter((cid) => !checkInJarIds.has(cid)),
                  })
                } else {
                  setMoveNotice(null)
                  patch({ jarId: nextJarId })
                }
              }}
              className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1.5 text-xs font-semibold text-[var(--color-ink)] max-w-[44%]"
            >
              {jars.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                </option>
              ))}
            </select>
          )}
        </div>

        {moveNotice && (
          <p className="rounded-xl border border-[var(--color-warn)]/40 bg-[var(--color-warn)]/10 px-2.5 py-1.5 text-[11px] font-semibold text-[var(--color-ink)]">
            {moveNotice}
          </p>
        )}

        {/* Compact Pin Toggle (only for Moments jars; Check-in trinkets cannot be pinned) */}
        {!isInCheckInJar && (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-ink)]">
            <label className="inline-flex items-center gap-1.5">
              <input
                type="checkbox"
                disabled={pinDisabled}
                checked={Boolean(trinket.pinToCapture)}
                onChange={(e) => patch({ pinToCapture: e.target.checked })}
              />
              <span>Pin to capture {pinDisabled ? '(max 3)' : ''}</span>
            </label>
          </div>
        )}

        {/* Entry Label (None / Text / Library or Auto) */}
        <div className="pt-2 border-t border-[var(--color-line)] space-y-2 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[var(--color-ink-soft)]">Entry label</span>
            {trinket.label.mode === 'auto' ? (
              <span className="px-2.5 py-1 rounded-xl border border-[var(--color-accent)]/40 bg-[var(--color-accent)]/10 text-[11px] font-bold text-[var(--color-ink)]">
                Auto (Question of the Day)
              </span>
            ) : (
              <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 shrink-0">
              {(
                [
                  { id: 'none', label: 'None' },
                  { id: 'text', label: 'Text' },
                  { id: 'library', label: 'Library' },
                ] as const
              ).map((opt) => {
                const active = trinket.label.mode === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      if (opt.id === 'library') {
                        patch({
                          label: {
                            mode: 'library',
                            libraryId: labelLibraries[0]?.id ?? libraries[0]?.id ?? '',
                          },
                        })
                      } else {
                        patch({ label: { mode: opt.id } })
                      }
                    }}
                    className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold transition-colors ${
                      active
                        ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                        : 'text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
              </div>
            )}
          </div>

          {trinket.label.mode === 'library' && (
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[var(--color-ink-soft)]">Label library</span>
                {onQuickCreateLibrary && (
                  <button
                    type="button"
                    onClick={() => setCreatingLabelLib((v) => !v)}
                    className="text-[11px] font-bold text-[var(--color-accent)] hover:underline"
                  >
                    + new library
                  </button>
                )}
              </div>
              {creatingLabelLib && onQuickCreateLibrary && (
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    aria-label="New library name"
                    value={newLabelLibName}
                    onChange={(e) => setNewLabelLibName(e.target.value)}
                    placeholder="Library name..."
                    className="flex-1 min-w-0 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1 text-xs text-[var(--color-ink)]"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      const created = await onQuickCreateLibrary(newLabelLibName)
                      if (created) {
                        patch({ label: { mode: 'library', libraryId: created.id } })
                        setNewLabelLibName('')
                        setCreatingLabelLib(false)
                      }
                    }}
                    className="px-2.5 py-1 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-bold shrink-0"
                  >
                    Create
                  </button>
                </div>
              )}
              <select
                aria-label="Label library"
                value={trinket.label.libraryId}
                onChange={(e) =>
                  patch({ label: { mode: 'library', libraryId: e.target.value } })
                }
                className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--color-ink)]"
              >
                {(labelLibraries.length > 0 ? labelLibraries : libraries).map((lib) => (
                  <option key={lib.id} value={lib.id}>
                    {lib.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {/* Compact Sub-entry Allowlist row -> opens focused Modal */}
        {subEntryCandidates.length > 0 && (
          <div className="pt-2 border-t border-[var(--color-line)] flex items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[var(--color-ink-soft)]">
              Sub-entries allowed
            </span>
            <button
              type="button"
              onClick={() => setSubEntriesModalOpen(true)}
              className={`px-3 py-1 rounded-xl border text-[11px] font-bold transition-colors ${
                selectedChildCount > 0
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-accent)]'
                  : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)]'
              }`}
            >
              {selectedChildCount > 0 ? `${selectedChildCount} selected` : 'Any (Configure)'}
            </button>
          </div>
        )}

        {/* Advanced settings + Master Conditional Display */}
        <div className="pt-2 border-t border-[var(--color-line)] space-y-2">
          <div>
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
                <label className="inline-flex items-center gap-1.5 text-[var(--color-ink)]">
                  <input
                    type="checkbox"
                    checked={trinket.repeats}
                    onChange={(e) => patch({ repeats: e.target.checked })}
                  />
                  <span>Repeats (allow multiple entries per day)</span>
                </label>
                <label className="inline-flex items-center gap-1.5 text-[var(--color-ink)]">
                  <input
                    type="checkbox"
                    checked={trinket.suggestOnTag}
                    onChange={(e) => patch({ suggestOnTag: e.target.checked })}
                  />
                  <span>Suggest this trinket when its tags appear in free text</span>
                </label>
                {trinket.label.mode === 'text' && (
                  <label className="inline-flex items-center gap-1.5 text-[var(--color-ink)]">
                    <input
                      type="checkbox"
                      checked={trinket.tagLabel !== false}
                      onChange={(e) => patch({ tagLabel: e.target.checked })}
                    />
                    <span>Allow tagging &amp; auto-tagging on entry labels</span>
                  </label>
                )}
              </div>
            )}
          </div>

          <ShowWhenEditor
            value={trinket.showWhen}
            targetKind="trinket"
            itemsByLibrary={itemsByLibrary}
            showCycleOption={cycleModuleEnabled}
            onChange={(rule) => patch({ showWhen: rule })}
          />
        </div>
      </OverlayBottomSheet>

      {/* Focused Modal for Sub-Entries Allowed */}
      {subEntriesModalOpen && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[var(--color-ink)]/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Sub-entries allowed"
        >
          <div className="w-full max-w-xs rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--color-line)] pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--color-ink)]">
                Sub-entries allowed
              </h4>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close')}
                onClick={() => setSubEntriesModalOpen(false)}
                className="p-1 rounded-full text-[var(--color-ink-soft)]"
              >
                <X size={14} />
              </button>
            </div>

            <p className="text-[11px] text-[var(--color-ink-soft)]">
              Choose which trinkets are suggested first inside {trinket.title}. Leave empty to allow any eligible trinket.
            </p>

            <div className="max-h-56 overflow-y-auto space-y-1.5">
              {subEntryCandidates.map((cand) => {
                const active = trinket.children.includes(cand.id)
                return (
                  <button
                    key={cand.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => {
                      const next = active
                        ? trinket.children.filter((id) => id !== cand.id)
                        : [...trinket.children, cand.id]
                      patch({ children: next })
                    }}
                    className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl border text-xs font-semibold text-left transition-colors ${
                      active
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)]'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                    }`}
                  >
                    <span className="break-words min-w-0 flex-1">{cand.title}</span>
                    <span className="text-[10px] font-bold shrink-0">
                      {active ? 'Included' : 'Add'}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="flex justify-end pt-1">
              <button
                type="button"
                onClick={() => setSubEntriesModalOpen(false)}
                className="px-4 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
