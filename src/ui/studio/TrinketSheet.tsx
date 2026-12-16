import React from 'react'
import { Archive } from 'lucide-react'
import {
  WORDS_LIBRARY_ID,
  type Item,
  type Jar,
  type Library,
  type ScaleDisplayType,
  type Trinket,
  type TrinketRatingConfig,
} from '../../data/types'
import { LIMITS } from '../../core/limits'
import { ColorDropdown } from './ColorDropdown'
import { IconPickerButton } from './IconPickerModal'
import { OverlayBottomSheet } from './OverlayBottomSheet'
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
  onChange: (updated: Trinket) => void
  onRetire: (trinketId: string) => void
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
  onChange,
  onRetire,
  onClose,
}) => {
  if (!trinket) return null

  const patch = (fields: Partial<Trinket>) => onChange({ ...trinket, ...fields })
  const effectiveColor = trinket.color ?? 'amber'
  const pinDisabled = !trinket.pinToCapture && pinnedCountOtherThanCurrent >= 3
  const labelLibraries = libraries.filter((l) => l.id !== WORDS_LIBRARY_ID)

  return (
    <OverlayBottomSheet
      isOpen={isOpen}
      title={`Trinket · ${trinket.title}`}
      scrollTargetId={`editor-trinket-box-${trinket.id}`}
      headerActions={
        <button
          type="button"
          data-icon-id="studio_retire"
          onClick={() => onRetire(trinket.id)}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-semibold text-[var(--color-danger)]"
        >
          <Archive size={11} />
          <span>Retire</span>
        </button>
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
            onChange={(e) => patch({ jarId: e.target.value })}
            className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1.5 text-xs font-semibold text-[var(--color-ink)] max-w-[40%]"
          >
            {jars.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Independent Color Dropdown + Compact Select Icon Modal */}
      <div className="grid grid-cols-2 gap-2 items-center">
        <ColorDropdown
          compact
          label="Trinket color"
          value={effectiveColor}
          onChange={(c) => patch({ color: c })}
        />
        <IconPickerButton
          compact
          value={trinket.icon ?? 'Sparkles'}
          onChange={(icon) => patch({ icon })}
        />
      </div>

      {/* Compact Behavior Toggles */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--color-ink)]">
        <label className="inline-flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={trinket.repeats}
            onChange={(e) => patch({ repeats: e.target.checked })}
          />
          <span>Repeats</span>
        </label>
        <label className="inline-flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={trinket.gated}
            onChange={(e) => patch({ gated: e.target.checked })}
          />
          <span>Gated</span>
        </label>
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

      {/* Label & Rating Dropdowns */}
      <div className="pt-2 border-t border-[var(--color-line)] grid grid-cols-2 gap-2 text-xs">
        <label className="block font-semibold text-[var(--color-ink-soft)]">
          Entry label
          <select
            value={trinket.label.mode}
            onChange={(e) => {
              const mode = e.target.value as 'none' | 'text' | 'library'
              if (mode === 'library') {
                patch({
                  label: {
                    mode: 'library',
                    libraryId: labelLibraries[0]?.id ?? libraries[0]?.id ?? '',
                  },
                })
              } else {
                patch({ label: { mode } })
              }
            }}
            className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1 text-xs font-semibold text-[var(--color-ink)]"
          >
            <option value="none">None</option>
            <option value="text">Free text</option>
            <option value="library">Library</option>
          </select>
        </label>

        <label className="block font-semibold text-[var(--color-ink-soft)]">
          Rating
          <select
            value={trinket.rating.mode === 'scale' ? trinket.rating.display : 'none'}
            onChange={(e) => {
              const val = e.target.value
              if (val === 'none') {
                patch({ rating: { mode: 'none' } })
              } else {
                patch({
                  rating: {
                    mode: 'scale',
                    display: val as ScaleDisplayType,
                  } satisfies TrinketRatingConfig,
                })
              }
            }}
            className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1 text-xs font-semibold text-[var(--color-ink)]"
          >
            <option value="none">None</option>
            <option value="triangles">Triangles (7)</option>
            <option value="stars">Stars (5)</option>
            <option value="blocks">Blocks (10)</option>
            <option value="slider">Slider (10)</option>
          </select>
        </label>

        {trinket.label.mode === 'library' && (
          <label className="col-span-2 block font-semibold text-[var(--color-ink-soft)]">
            Label library
            <select
              value={trinket.label.libraryId}
              onChange={(e) => patch({ label: { mode: 'library', libraryId: e.target.value } })}
              className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--color-ink)]"
            >
              {(labelLibraries.length > 0 ? labelLibraries : libraries).map((lib) => (
                <option key={lib.id} value={lib.id}>
                  {lib.name}
                </option>
              ))}
            </select>
          </label>
        )}
      </div>

      {/* Compact Sub-entry Allowlist */}
      {allTrinkets.length > 1 && (
        <div className="pt-2 border-t border-[var(--color-line)] space-y-1">
          <span className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
            Sub-entries allowed
          </span>
          <div className="flex flex-wrap gap-1">
            {allTrinkets
              .filter((c) => !c.validTo && !c.deletedAt && c.id !== trinket.id)
              .map((cand) => {
                const active = trinket.children.includes(cand.id)
                return (
                  <button
                    key={cand.id}
                    type="button"
                    onClick={() => {
                      const next = active
                        ? trinket.children.filter((id) => id !== cand.id)
                        : [...trinket.children, cand.id]
                      patch({ children: next })
                    }}
                    className={`px-2 py-0.5 rounded-full border text-[11px] font-semibold ${
                      active
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 text-[var(--color-accent)]'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                    }`}
                  >
                    {cand.title}
                  </button>
                )
              })}
          </div>
        </div>
      )}

      {/* Master Show When */}
      <div className="pt-2 border-t border-[var(--color-line)]">
        <ShowWhenEditor
          value={trinket.showWhen}
          targetKind="trinket"
          itemsByLibrary={itemsByLibrary}
          showCycleOption={cycleModuleEnabled}
          onChange={(rule) => patch({ showWhen: rule })}
        />
      </div>
    </OverlayBottomSheet>
  )
}
