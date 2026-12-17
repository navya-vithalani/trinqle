import React from 'react'
import { Archive } from 'lucide-react'
import type { Jar, JarDefaultView, ShowWhenRule } from '../../data/types'
import { type ColorKey } from '../../core/colors'
import { LIMITS } from '../../core/limits'
import { ColorDropdown } from './ColorDropdown'
import { IconPickerButton } from './IconPickerModal'
import { OverlayBottomSheet } from './OverlayBottomSheet'
import { ShowWhenEditor } from './ShowWhenEditor'

export interface JarDraftInput {
  title: string
  description?: string
  icon: string
  color: ColorKey
  defaultView: JarDefaultView
  showWhen?: ShowWhenRule
}

interface JarEditorModalProps {
  isOpen: boolean
  jar: Jar | null
  showCycleOption: boolean
  onChange: (jarId: string, patch: JarDraftInput) => void
  onRetire?: (jarId: string) => void
  onClose: () => void
}

export const JarEditorModal: React.FC<JarEditorModalProps> = ({
  isOpen,
  jar,
  showCycleOption,
  onChange,
  onRetire,
  onClose,
}) => {
  if (!jar) return null

  const patch = (fields: Partial<JarDraftInput>) => {
    onChange(jar.id, {
      title: fields.title !== undefined ? fields.title : jar.title,
      description:
        fields.description !== undefined ? fields.description : jar.description,
      icon: fields.icon !== undefined ? fields.icon : jar.icon,
      color: fields.color !== undefined ? fields.color : jar.color,
      defaultView:
        fields.defaultView !== undefined ? fields.defaultView : jar.defaultView,
      showWhen:
        'showWhen' in fields ? fields.showWhen : jar.showWhen,
    })
  }

  return (
    <OverlayBottomSheet
      isOpen={isOpen}
      title={`Jar · ${jar.title || 'New jar'}`}
      scrollTargetId={`studio-jar-card-${jar.id}`}
      headerActions={
        <div className="flex items-center gap-1.5">
          <ColorDropdown
            iconOnly
            value={jar.color}
            onChange={(color) => patch({ color })}
            label="Jar color"
          />
          <IconPickerButton
            iconOnly
            value={jar.icon}
            onChange={(icon) => patch({ icon })}
          />
          {onRetire && (
            <button
              type="button"
              data-icon-id="studio_retire"
              onClick={() => onRetire(jar.id)}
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
      <div className="flex items-center gap-2">
        <input
          type="text"
          aria-label="Jar title"
          maxLength={LIMITS.SECTION_NAME}
          value={jar.title}
          placeholder="e.g. Health, Work, Home..."
          onChange={(e) => patch({ title: e.target.value })}
          className="flex-1 min-w-0 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)]"
        />

        <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 shrink-0">
          {(
            [
              { id: 'icons', label: 'Icons' },
              { id: 'form', label: 'Form' },
            ] as const
          ).map((opt) => {
            const active = jar.defaultView === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => patch({ defaultView: opt.id })}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-colors ${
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
      </div>

      <textarea
        rows={2}
        aria-label="Jar description"
        maxLength={LIMITS.JAR_DESCRIPTION}
        value={jar.description ?? ''}
        placeholder="Optional note shown inside jar..."
        onChange={(e) => patch({ description: e.target.value || undefined })}
        className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)] resize-none"
      />

      <ShowWhenEditor
        value={jar.showWhen}
        targetKind="jar"
        showCycleOption={showCycleOption}
        onChange={(showWhen) => patch({ showWhen })}
      />
    </OverlayBottomSheet>
  )
}
