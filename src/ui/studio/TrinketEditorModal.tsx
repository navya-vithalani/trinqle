import React, { useState } from 'react'
import { X } from 'lucide-react'
import {
  MAX_PINNED_CAPTURE_TRINKETS,
  type Library,
  type ScaleDisplayType,
  type ShowWhenRule,
  type Trinket,
  type TrinketLabelConfig,
  type TrinketRatingConfig,
} from '../../data/types'
import { QUESTION_ICON_OPTIONS, resolveStudioIconComponent } from '../../core/questionIcons'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'
import { ShowWhenEditor } from './ShowWhenEditor'

export interface TrinketDraftInput {
  title: string
  icon?: string
  repeats: boolean
  gated: boolean
  label: TrinketLabelConfig
  rating: TrinketRatingConfig
  children: string[]
  suggestOnTag: boolean
  pinToCapture: boolean
  showWhen?: ShowWhenRule
}

interface TrinketEditorModalProps {
  isOpen: boolean
  initialTrinket?: Trinket | null
  allTrinkets: Trinket[]
  libraries: Library[]
  pinnedCountOther: number
  showCycleOption: boolean
  onClose: () => void
  onSave: (input: TrinketDraftInput) => Promise<void>
}

export const TrinketEditorModal: React.FC<TrinketEditorModalProps> = ({
  isOpen,
  initialTrinket,
  allTrinkets,
  libraries,
  pinnedCountOther,
  showCycleOption,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState(initialTrinket?.title ?? '')
  const [icon, setIcon] = useState(initialTrinket?.icon ?? 'Circle')
  const [repeats, setRepeats] = useState(initialTrinket?.repeats ?? true)
  const [gated, setGated] = useState(initialTrinket?.gated ?? false)
  const [labelMode, setLabelMode] = useState<TrinketLabelConfig['mode']>(
    initialTrinket?.label.mode ?? 'none'
  )
  const [labelLibraryId, setLabelLibraryId] = useState<string>(
    initialTrinket?.label.mode === 'library'
      ? initialTrinket.label.libraryId
      : libraries[0]?.id ?? ''
  )
  const [ratingMode, setRatingMode] = useState<TrinketRatingConfig['mode']>(
    initialTrinket?.rating.mode ?? 'none'
  )
  const [ratingDisplay, setRatingDisplay] = useState<ScaleDisplayType>(
    initialTrinket?.rating.mode === 'scale' ? initialTrinket.rating.display : 'stars'
  )
  const [children, setChildren] = useState<string[]>(initialTrinket?.children ?? [])
  const [suggestOnTag, setSuggestOnTag] = useState(initialTrinket?.suggestOnTag ?? false)
  const [pinToCapture, setPinToCapture] = useState(Boolean(initialTrinket?.pinToCapture))
  const [showWhen, setShowWhen] = useState<ShowWhenRule | undefined>(initialTrinket?.showWhen)
  const [saving, setSaving] = useState(false)

  useBackLayer(isOpen, onClose, { scrollLock: true })

  if (!isOpen) return null

  const pinLimitReached = !pinToCapture && pinnedCountOther >= MAX_PINNED_CAPTURE_TRINKETS

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setSaving(true)
    try {
      const label: TrinketLabelConfig =
        labelMode === 'text'
          ? { mode: 'text' }
          : labelMode === 'library' && labelLibraryId
            ? { mode: 'library', libraryId: labelLibraryId }
            : labelMode === 'auto'
              ? { mode: 'auto', source: 'qotd' }
              : { mode: 'none' }

      const rating: TrinketRatingConfig =
        ratingMode === 'scale'
          ? { mode: 'scale', display: ratingDisplay }
          : { mode: 'none' }

      await onSave({
        title: title.trim(),
        icon,
        repeats,
        gated,
        label,
        rating,
        children,
        suggestOnTag,
        pinToCapture,
        showWhen,
      })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--color-ink)]/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={initialTrinket ? 'Edit trinket' : 'New trinket'}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[var(--color-surface)] border border-[var(--color-line)] p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--color-ink)]">
            {initialTrinket ? 'Edit trinket' : 'New trinket'}
          </h2>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label={getIconAriaLabel('modal_close')}
            className="p-2 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)]"
          >
            <X size={16} />
          </button>
        </div>

        <label className="block text-xs font-semibold text-[var(--color-ink-soft)]">
          Trinket title
          <input
            type="text"
            required
            value={title}
            placeholder="e.g. Workout, Sleep, Reading..."
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-sm text-[var(--color-ink)]"
          />
        </label>

        {/* Icon picker */}
        <div>
          <span className="block text-xs font-semibold text-[var(--color-ink-soft)] mb-1.5">
            Icon
          </span>
          <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto p-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)]">
            {QUESTION_ICON_OPTIONS.map((opt) => {
              const Comp = resolveStudioIconComponent(opt.id)
              const active = opt.id === icon
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIcon(opt.id)}
                  className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] border ${
                    active
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                      : 'bg-[var(--color-surface)] text-[var(--color-ink)] border-[var(--color-line)]'
                  }`}
                >
                  <Comp size={13} />
                  <span>{opt.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Toggles */}
        <div className="space-y-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 text-xs">
          <label className="flex items-center justify-between gap-2 text-[var(--color-ink)]">
            <span>Repeats (multiple entries per day)</span>
            <input
              type="checkbox"
              checked={repeats}
              onChange={(e) => setRepeats(e.target.checked)}
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-[var(--color-ink)]">
            <span>Gated (show checkbox before expanding qubits)</span>
            <input
              type="checkbox"
              checked={gated}
              onChange={(e) => setGated(e.target.checked)}
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-[var(--color-ink)]">
            <span>Suggest when tagged in a note</span>
            <input
              type="checkbox"
              checked={suggestOnTag}
              onChange={(e) => setSuggestOnTag(e.target.checked)}
            />
          </label>
          <label className="flex items-center justify-between gap-2 text-[var(--color-ink)]">
            <span>
              Pin to Quick Capture ({pinnedCountOther + (pinToCapture ? 1 : 0)}/{MAX_PINNED_CAPTURE_TRINKETS})
            </span>
            <input
              type="checkbox"
              checked={pinToCapture}
              disabled={pinLimitReached}
              onChange={(e) => setPinToCapture(e.target.checked)}
            />
          </label>
        </div>

        {/* Label & Rating */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--color-ink-soft)]">
              Entry label
              <select
                value={labelMode}
                onChange={(e) => setLabelMode(e.target.value as TrinketLabelConfig['mode'])}
                className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
              >
                <option value="none">No label</option>
                <option value="text">Free text label</option>
                <option value="library">Pick from library</option>
                <option value="auto">Auto (Question of the Day)</option>
              </select>
            </label>
            {labelMode === 'library' && (
              <select
                value={labelLibraryId}
                onChange={(e) => setLabelLibraryId(e.target.value)}
                className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
              >
                {libraries.map((lib) => (
                  <option key={lib.id} value={lib.id}>
                    {lib.name}
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="space-y-1.5">
            <label className="block text-xs font-semibold text-[var(--color-ink-soft)]">
              Entry rating
              <select
                value={ratingMode}
                onChange={(e) => setRatingMode(e.target.value as TrinketRatingConfig['mode'])}
                className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
              >
                <option value="none">No rating</option>
                <option value="scale">Scale rating</option>
              </select>
            </label>
            {ratingMode === 'scale' && (
              <select
                value={ratingDisplay}
                onChange={(e) => setRatingDisplay(e.target.value as ScaleDisplayType)}
                className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
              >
                <option value="stars">Stars (5)</option>
                <option value="faces">Faces (5)</option>
                <option value="blocks">Blocks (10)</option>
                <option value="slider">Slider (10)</option>
              </select>
            )}
          </div>
        </div>

        {/* Suggested nested children */}
        {allTrinkets.length > 0 && (
          <div>
            <span className="block text-xs font-semibold text-[var(--color-ink-soft)] mb-1">
              Suggested first in &quot;Add inside&quot;
            </span>
            <div className="flex flex-wrap gap-1.5">
              {allTrinkets
                .filter((t) => t.id !== initialTrinket?.id)
                .map((candidate) => {
                  const selected = children.includes(candidate.id)
                  return (
                    <button
                      key={candidate.id}
                      type="button"
                      onClick={() =>
                        setChildren((prev) =>
                          selected
                            ? prev.filter((id) => id !== candidate.id)
                            : [...prev, candidate.id]
                        )
                      }
                      className={`px-2.5 py-1 rounded-full text-[11px] border ${
                        selected
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                          : 'bg-[var(--color-bg)] text-[var(--color-ink)] border-[var(--color-line)]'
                      }`}
                    >
                      {candidate.title}
                    </button>
                  )
                })}
            </div>
          </div>
        )}

        <ShowWhenEditor
          value={showWhen}
          targetKind="trinket"
          showCycleOption={showCycleOption}
          onChange={setShowWhen}
        />

        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-2 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={saving || !title.trim()}
            className="px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold disabled:opacity-45"
          >
            {saving ? 'Saving...' : initialTrinket ? 'Save trinket' : 'Create trinket'}
          </button>
        </div>
      </form>
    </div>
  )
}
