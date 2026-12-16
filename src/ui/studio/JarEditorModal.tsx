import React, { useState } from 'react'
import { Archive, X } from 'lucide-react'
import type { Jar, JarDefaultView, ShowWhenRule } from '../../data/types'
import { getColorSwatch, type ColorKey } from '../../core/colors'
import { resolveStudioIconComponent } from '../../core/questionIcons'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'
import { ColorDropdown } from './ColorDropdown'
import { IconPickerButton } from './IconPickerModal'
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
  onRetire?: (jarId: string) => void
}

export const JarEditorModal: React.FC<JarEditorModalProps> = ({
  isOpen,
  initialJar,
  showCycleOption,
  onClose,
  onSave,
  onRetire,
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
        className="w-full sm:max-w-md max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[var(--color-surface)] border border-[var(--color-line)] p-5 space-y-4 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-8 h-8 rounded-full flex items-center justify-center border border-[var(--color-line)] shrink-0"
              style={{ backgroundColor: getColorSwatch(color)?.hex }}
            >
              <SelectedPreviewIcon size={16} className="text-[var(--color-ink)]" />
            </span>
            <h2 className="text-base font-bold text-[var(--color-ink)] truncate">
              {initialJar ? 'Edit jar' : 'New jar'}
            </h2>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {initialJar && onRetire && (
              <button
                type="button"
                onClick={() => {
                  onRetire(initialJar.id)
                  onClose()
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--color-line)] text-[11px] font-semibold text-[var(--color-danger)]"
              >
                <Archive size={12} />
                <span>Retire</span>
              </button>
            )}
            <button
              type="button"
              data-icon-id="modal_close"
              onClick={onClose}
              aria-label={getIconAriaLabel('modal_close')}
              className="p-1.5 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)]"
            >
              <X size={16} />
            </button>
          </div>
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

        {/* Compact Color Dropdown + Select Icon Button + Default View Dropdown */}
        <div className="grid grid-cols-2 gap-2.5 items-end">
          <div>
            <span className="block text-xs font-semibold text-[var(--color-ink-soft)] mb-1">
              Color
            </span>
            <ColorDropdown value={color} onChange={setColor} label="Jar color" />
          </div>

          <div>
            <span className="block text-xs font-semibold text-[var(--color-ink-soft)] mb-1">
              Icon
            </span>
            <IconPickerButton value={icon} onChange={setIcon} />
          </div>
        </div>

        <label className="block text-xs font-semibold text-[var(--color-ink-soft)]">
          Default opening view
          <select
            value={defaultView}
            onChange={(e) => setDefaultView(e.target.value as JarDefaultView)}
            className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-ink)]"
          >
            <option value="icons">Icons view</option>
            <option value="form">Form view</option>
          </select>
        </label>

        <div className="pt-1 border-t border-[var(--color-line)]">
          <ShowWhenEditor
            value={showWhen}
            targetKind="jar"
            showCycleOption={showCycleOption}
            onChange={setShowWhen}
          />
        </div>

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
            className="px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold disabled:opacity-45"
          >
            {saving ? 'Saving...' : initialJar ? 'Save jar' : 'Create jar'}
          </button>
        </div>
      </form>
    </div>
  )
}
