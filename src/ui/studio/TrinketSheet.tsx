import React from 'react'
import { Trash2 } from 'lucide-react'
import {
  WORDS_LIBRARY_ID,
  type Item,
  type Jar,
  type Library,
  type ScaleDisplayType,
  type Trinket,
  type TrinketRatingConfig,
} from '../../data/types'
import { COLOR_SWATCHES, getColorSwatch } from '../../core/colors'
import { LIMITS } from '../../core/limits'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { QUESTION_ICON_OPTIONS } from '../../core/questionIcons'
import { OverlayBottomSheet } from './OverlayBottomSheet'
import { ShowWhenEditor } from './ShowWhenEditor'

const RATING_STYLES: Array<{ display: ScaleDisplayType; label: string }> = [
  { display: 'triangles', label: 'Triangles (7)' },
  { display: 'stars', label: 'Stars (5)' },
  { display: 'blocks', label: 'Blocks (10)' },
  { display: 'slider', label: 'Slider (10)' },
]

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
  const parentJar = jars.find((j) => j.id === trinket.jarId)
  const effectiveColor = trinket.color ?? parentJar?.color ?? 'sage'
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
          data-icon-id="form_delete_item"
          aria-label={getIconAriaLabel('form_delete_item')}
          onClick={() => onRetire(trinket.id)}
          className="p-1 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
          title="Retire trinket"
        >
          <Trash2 size={13} />
        </button>
      }
      onClose={onClose}
    >
      {/* Title & Move Jar */}
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
          Title
          <input
            type="text"
            maxLength={LIMITS.SECTION_NAME}
            value={trinket.title}
            onChange={(e) => patch({ title: e.target.value })}
            className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)]"
          />
        </label>

        <label className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
          Jar
          <select
            value={trinket.jarId}
            onChange={(e) => patch({ jarId: e.target.value })}
            className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1.5 text-xs text-[var(--color-ink)]"
          >
            {jars.map((j) => (
              <option key={j.id} value={j.id}>
                {j.title}
              </option>
            ))}
          </select>
        </label>
      </div>

      {/* Color & Icon */}
      <div className="space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {COLOR_SWATCHES.map((sw) => (
            <button
              key={sw.key}
              type="button"
              aria-label={`Color ${sw.label}`}
              onClick={() => patch({ color: sw.key })}
              className={`w-6 h-6 rounded-full border-2 transition-transform ${
                effectiveColor === sw.key
                  ? 'border-[var(--color-ink)] scale-110'
                  : 'border-[var(--color-line)]'
              }`}
              style={{ backgroundColor: getColorSwatch(sw.key)?.hex }}
            />
          ))}
        </div>

        <div className="flex flex-wrap gap-1">
          {QUESTION_ICON_OPTIONS.slice(0, 18).map((opt) => {
            const Icon = opt.Component
            const active = trinket.icon === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                aria-label={`Icon ${opt.label}`}
                onClick={() => patch({ icon: opt.id })}
                className={`p-1.5 rounded-lg border ${
                  active
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 text-[var(--color-accent)]'
                    : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                }`}
              >
                <Icon size={14} />
              </button>
            )
          })}
        </div>
      </div>

      {/* Toggles */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-[var(--color-ink)]">
        <label className="inline-flex items-center gap-1.5">
          <input
            type="checkbox"
            checked={trinket.repeats}
            onChange={(e) => patch({ repeats: e.target.checked })}
          />
          <span>Repeats multiple/day</span>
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
          <span>Pin to Quick Capture {pinDisabled ? '(max 3)' : ''}</span>
        </label>
      </div>

      {/* Entry Label Mode */}
      <div className="space-y-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-2.5">
        <span className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
          Entry label
        </span>
        <div className="grid grid-cols-3 gap-1">
          {(['none', 'text', 'library'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              onClick={() => {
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
              className={`py-1 rounded-lg border text-[11px] font-semibold capitalize ${
                trinket.label.mode === mode
                  ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-accent)] font-bold'
                  : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
              }`}
            >
              {mode === 'none' ? 'None' : mode === 'text' ? 'Free text' : 'Library'}
            </button>
          ))}
        </div>

        {trinket.label.mode === 'library' && (
          <select
            value={trinket.label.libraryId}
            onChange={(e) => patch({ label: { mode: 'library', libraryId: e.target.value } })}
            className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1 text-xs text-[var(--color-ink)]"
          >
            {(labelLibraries.length > 0 ? labelLibraries : libraries).map((lib) => (
              <option key={lib.id} value={lib.id}>
                {lib.name}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Trinket Rating Style */}
      <div className="space-y-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-2.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
            Trinket rating
          </span>
          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--color-ink)]">
            <input
              type="checkbox"
              checked={trinket.rating.mode === 'scale'}
              onChange={(e) =>
                patch({
                  rating: e.target.checked
                    ? ({ mode: 'scale', display: 'triangles' } satisfies TrinketRatingConfig)
                    : { mode: 'none' },
                })
              }
            />
            <span>Enable</span>
          </label>
        </div>
        {trinket.rating.mode === 'scale' && (
          <div className="grid grid-cols-2 gap-1">
            {RATING_STYLES.map((opt) => (
              <button
                key={opt.display}
                type="button"
                onClick={() =>
                  patch({ rating: { mode: 'scale', display: opt.display } })
                }
                className={`px-2 py-1 rounded-lg border text-[11px] font-semibold ${
                  trinket.rating.mode === 'scale' && trinket.rating.display === opt.display
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-accent)] font-bold'
                    : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Sub-entry Children Allowlist */}
      {allTrinkets.length > 1 && (
        <div className="space-y-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-2.5">
          <span className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
            Allowed sub-entries (blank = any eligible trinket)
          </span>
          <div className="flex flex-wrap gap-1.5">
            {allTrinkets
              .filter((c) => !c.validTo && !c.deletedAt)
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
                        : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
                    }`}
                  >
                    {cand.title}
                  </button>
                )
              })}
          </div>
        </div>
      )}

      <ShowWhenEditor
        value={trinket.showWhen}
        targetKind="trinket"
        itemsByLibrary={itemsByLibrary}
        showCycleOption={cycleModuleEnabled}
        onChange={(rule) => patch({ showWhen: rule })}
      />
    </OverlayBottomSheet>
  )
}
