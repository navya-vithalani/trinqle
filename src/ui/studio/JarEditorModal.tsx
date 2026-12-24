import React, { useState } from 'react'
import { Archive } from 'lucide-react'
import type { Jar, JarLayout, ShowWhenRule } from '../../data/types'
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
  layout: JarLayout
  showWhen?: ShowWhenRule
}

interface JarEditorModalProps {
  isOpen: boolean
  jar: Jar | null
  showCycleOption: boolean
  isNewJar?: boolean
  variant?: 'bottom' | 'center'
  onDone?: () => void
  onChange: (jarId: string, patch: JarDraftInput) => void
  onRetire?: (jarId: string) => void
  onClose: () => void
}

const LAYOUT_OPTIONS: ReadonlyArray<{
  id: JarLayout
  label: string
  description: string
}> = [
  {
    id: 'tiles',
    label: 'Moments jar',
    description: 'Log things as they happen. Tap a trinket, fill it in, repeat whenever you like.',
  },
  {
    id: 'form',
    label: 'Check-in jar',
    description: 'Fill in a set of questions together, usually once a day.',
  },
]

export const JarEditorModal: React.FC<JarEditorModalProps> = ({
  isOpen,
  jar,
  showCycleOption,
  isNewJar = false,
  variant = 'bottom',
  onDone,
  onChange,
  onRetire,
  onClose,
}) => {
  const [confirmSwitchTo, setConfirmSwitchTo] = useState<JarLayout | null>(null)

  if (!jar) return null

  const patch = (fields: Partial<JarDraftInput>) => {
    onChange(jar.id, {
      title: fields.title !== undefined ? fields.title : jar.title,
      description:
        fields.description !== undefined ? fields.description : jar.description,
      icon: fields.icon !== undefined ? fields.icon : jar.icon,
      color: fields.color !== undefined ? fields.color : jar.color,
      layout: fields.layout !== undefined ? fields.layout : jar.layout,
      showWhen: 'showWhen' in fields ? fields.showWhen : jar.showWhen,
    })
  }

  const handlePickLayout = (nextLayout: JarLayout) => {
    if (nextLayout === jar.layout) return
    if (isNewJar) {
      patch({ layout: nextLayout })
      return
    }
    setConfirmSwitchTo(nextLayout)
  }

  return (
    <>
      <OverlayBottomSheet
        isOpen={isOpen}
        title={variant === 'center' ? `New Jar · ${jar.title || 'Untitled'}` : `Jar · ${jar.title || 'New jar'}`}
        scrollTargetId={`studio-jar-card-${jar.id}`}
        variant={variant}
        onDone={onDone}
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
            {onRetire && variant !== 'center' && (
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
        <input
          type="text"
          aria-label="Jar title"
          maxLength={LIMITS.SECTION_NAME}
          value={jar.title}
          placeholder="e.g. Health, Work, Home..."
          onChange={(e) => patch({ title: e.target.value })}
          className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)]"
        />

        {/* Jar layout (Moments jar vs Check-in jar) */}
        <div className="space-y-1.5" role="group" aria-label="Jar type">
          <div className="grid grid-cols-2 gap-1.5">
            {LAYOUT_OPTIONS.map((opt) => {
              const active = jar.layout === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handlePickLayout(opt.id)}
                  className={`p-2 rounded-xl border text-left transition-colors ${
                    active
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)]'
                      : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  <span className="text-[11px] font-bold block">{opt.label}</span>
                  <span className="text-[10px] leading-snug block opacity-85 mt-0.5 break-words whitespace-normal">
                    {opt.description}
                  </span>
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

      {confirmSwitchTo && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[var(--color-ink)]/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm jar layout switch"
        >
          <div className="w-full max-w-xs rounded-3xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">
              Switch to {confirmSwitchTo === 'form' ? 'Check-in jar' : 'Moments jar'}?
            </h3>
            <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
              {confirmSwitchTo === 'form'
                ? 'This clears any quick-capture pins on trinkets inside this jar, removes them from Add inside suggestions, and discards unsaved form drafts. Saved entries stay untouched.'
                : 'Any unsaved form drafts for this jar will be discarded. Saved entries stay untouched.'}
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmSwitchTo(null)}
                className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  const next = confirmSwitchTo
                  setConfirmSwitchTo(null)
                  patch({ layout: next })
                }}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
              >
                Switch
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
