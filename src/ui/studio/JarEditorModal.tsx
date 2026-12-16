import React, { useState } from 'react'
import { X } from 'lucide-react'
import type { Jar, JarDefaultView, ShowWhenRule } from '../../data/types'
import { COLOR_SWATCHES, getColorSwatch, type ColorKey } from '../../core/colors'
import { QUESTION_ICON_OPTIONS, resolveStudioIconComponent } from '../../core/questionIcons'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'
import { ShowWhenEditor } from './ShowWhenEditor'

export interface JarDraftInput {
  title: string
  icon: string
  color: ColorKey
  defaultView: JarDefaultView
  showWhen?: ShowWhenRule
}

interface JarEditorModalProps {
  isOpen: boolean
  initialJar?: Jar | null
  showCycleOption: boolean
  onClose: () => void
  onSave: (input: JarDraftInput) => Promise<void>
}

export const JarEditorModal: React.FC<JarEditorModalProps> = ({
  isOpen,
  initialJar,
  showCycleOption,
  onClose,
  onSave,
}) => {
  const [title, setTitle] = useState(initialJar?.title ?? '')
  const [icon, setIcon] = useState(initialJar?.icon ?? 'Circle')
  const [color, setColor] = useState<ColorKey>(initialJar?.color ?? 'sage')
  const [defaultView, setDefaultView] = useState<JarDefaultView>(
    initialJar?.defaultView ?? 'icons'
  )
  const [showWhen, setShowWhen] = useState<ShowWhenRule | undefined>(initialJar?.showWhen)
  const [saving, setSaving] = useState(false)

  useBackLayer(isOpen, onClose, { scrollLock: true })

  if (!isOpen) return null

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    setSaving(true)
    try {
      await onSave({
        title: title.trim(),
        icon,
        color,
        defaultView,
        showWhen,
      })
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const SelectedPreviewIcon = resolveStudioIconComponent(icon)

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--color-ink)]/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label={initialJar ? 'Edit jar' : 'New jar'}
    >
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full sm:max-w-lg max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[var(--color-surface)] border border-[var(--color-line)] p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <span
              className="w-8 h-8 rounded-full flex items-center justify-center border border-[var(--color-line)]"
              style={{ backgroundColor: getColorSwatch(color)?.hex }}
            >
              <SelectedPreviewIcon size={16} className="text-[var(--color-ink)]" />
            </span>
            <h2 className="text-base font-bold text-[var(--color-ink)]">
              {initialJar ? 'Edit jar' : 'New jar'}
            </h2>
          </div>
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
          Jar title
          <input
            type="text"
            required
            value={title}
            placeholder="e.g. Health, Work, Home..."
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-sm text-[var(--color-ink)]"
          />
        </label>

        {/* Color swatches */}
        <div>
          <span className="block text-xs font-semibold text-[var(--color-ink-soft)] mb-1.5">
            Color
          </span>
          <div className="flex flex-wrap gap-2">
            {COLOR_SWATCHES.map((sw) => {
              const active = sw.key === color
              return (
                <button
                  key={sw.key}
                  type="button"
                  onClick={() => setColor(sw.key)}
                  aria-pressed={active}
                  className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs border transition-colors ${
                    active
                      ? 'border-[var(--color-accent)] bg-[var(--color-bg)] font-bold text-[var(--color-ink)]'
                      : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
                  }`}
                >
                  <span
                    className="w-3 h-3 rounded-full"
                    style={{ backgroundColor: sw.hex }}
                  />
                  <span>{sw.label}</span>
                </button>
              )
            })}
          </div>
        </div>

        {/* Icon picker */}
        <div>
          <span className="block text-xs font-semibold text-[var(--color-ink-soft)] mb-1.5">
            Icon
          </span>
          <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)]">
            {QUESTION_ICON_OPTIONS.map((opt) => {
              const Comp = resolveStudioIconComponent(opt.id)
              const active = opt.id === icon
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setIcon(opt.id)}
                  aria-label={opt.label}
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

        {/* Default view */}
        <div>
          <span className="block text-xs font-semibold text-[var(--color-ink-soft)] mb-1">
            Default opening view
          </span>
          <div className="grid grid-cols-2 gap-2">
            {(['icons', 'form'] as JarDefaultView[]).map((v) => (
              <button
                key={v}
                type="button"
                onClick={() => setDefaultView(v)}
                className={`py-2 px-3 rounded-xl border text-xs font-semibold ${
                  defaultView === v
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                    : 'bg-[var(--color-bg)] text-[var(--color-ink)] border-[var(--color-line)]'
                }`}
              >
                {v === 'icons' ? 'Icons view' : 'Form view'}
              </button>
            ))}
          </div>
        </div>

        <ShowWhenEditor
          value={showWhen}
          targetKind="jar"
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
            {saving ? 'Saving...' : initialJar ? 'Save jar' : 'Create jar'}
          </button>
        </div>
      </form>
    </div>
  )
}
