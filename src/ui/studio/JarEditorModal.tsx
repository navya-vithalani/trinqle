import React, { useState } from 'react'
import { Archive, Info } from 'lucide-react'
import type { Jar, JarLayout, ShowWhenRule } from '../../data/types'
import { type ColorKey } from '../../core/colors'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { LIMITS } from '../../core/limits'
import { ColorDropdown } from './ColorDropdown'
import { IconPickerButton } from './IconPickerModal'
import { OverlayBottomSheet } from './OverlayBottomSheet'
import { formatStudioSheetTitle } from './sheetTitle'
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
  originalJar?: Jar | null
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
}> = [
  { id: 'tiles', label: 'Moments' },
  { id: 'form', label: 'Check-in' },
]

export const JarEditorModal: React.FC<JarEditorModalProps> = ({
  isOpen,
  jar,
  originalJar = null,
  showCycleOption,
  isNewJar = false,
  variant = 'bottom',
  onDone,
  onChange,
  onRetire,
  onClose,
}) => {
  const [showLayoutInfo, setShowLayoutInfo] = useState(false)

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
    patch({ layout: nextLayout })
  }

  const layoutConflictTarget =
    !isNewJar && originalJar && jar.layout !== originalJar.layout ? jar.layout : null

  return (
    <OverlayBottomSheet
      isOpen={isOpen}
      title={formatStudioSheetTitle({
        kindLabel: 'Jar',
        title: jar.title,
        isNew: variant === 'center' || isNewJar,
      })}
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

      {/* Compact Jar layout toggle (Moments vs Check-in) + tiny info popover */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between gap-2 text-xs">
          <div className="inline-flex items-center gap-1">
            <span className="font-semibold text-[var(--color-ink-soft)]">Jar type</span>
            <button
              type="button"
              data-icon-id="studio_jar_type_info"
              aria-label={getIconAriaLabel('studio_jar_type_info')}
              aria-expanded={showLayoutInfo}
              onClick={() => setShowLayoutInfo((v) => !v)}
              className="p-0.5 rounded-full text-[var(--color-ink-soft)] hover:text-[var(--color-accent)] transition-colors"
            >
              <Info size={13} />
            </button>
          </div>
          <div
            role="group"
            aria-label="Jar type"
            className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 shrink-0"
          >
            {LAYOUT_OPTIONS.map((opt) => {
              const active = jar.layout === opt.id
              return (
                <button
                  key={opt.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => handlePickLayout(opt.id)}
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

        {showLayoutInfo && (
          <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-2 text-[11px] text-[var(--color-ink-soft)] space-y-1 leading-snug">
            <p>
              <strong className="text-[var(--color-ink)]">Moments:</strong> Separate trinket tiles — tap any tile to log as things happen and repeat whenever you like.
            </p>
            <p>
              <strong className="text-[var(--color-ink)]">Check-in:</strong> All trinkets open together as one stacked check-in — great for once-a-day check-ins.
            </p>
          </div>
        )}

        {layoutConflictTarget && originalJar && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--color-warn)]/60 bg-[var(--color-warn)]/12 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]"
          >
            <span className="font-semibold text-[var(--color-ink)] break-words min-w-0 flex-1">
              {layoutConflictTarget === 'form'
                ? 'On Save: clears quick-capture pins, removes Add inside links & unsaved form drafts (saved entries stay intact).'
                : 'On Save: discards any unsaved Check-in form drafts for this jar (saved entries stay intact).'}
            </span>
            <button
              type="button"
              onClick={() => patch({ layout: originalJar.layout })}
              className="shrink-0 font-bold text-[var(--color-accent)] underline"
            >
              Revert
            </button>
          </div>
        )}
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
