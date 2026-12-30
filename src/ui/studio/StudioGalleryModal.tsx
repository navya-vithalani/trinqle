import React, { useEffect, useState } from 'react'
import { Check, LayoutGrid, Plus, Sparkles, X } from 'lucide-react'
import type { Jar, Trinket } from '../../data/types'
import { getColorSwatch } from '../../core/colors'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { listQotdThemes } from '../../core/qotd'
import { resolveStudioIconComponent } from '../../core/questionIcons'
import {
  applyStudioPreset,
  BUILT_IN_PRESETS,
  loadSelectedQotdThemes,
  saveSelectedQotdThemes,
  type PresetId,
} from '../../core/studioPresets'
import { useBackLayer } from '../hooks/useBackLayer'
import { InlineDropdown } from '../components/InlineDropdown'

interface StudioGalleryModalProps {
  isOpen: boolean
  activeJars: Jar[]
  activeTrinkets: Trinket[]
  selectedJarId: string | null
  effectiveDate: string
  onClose: () => void
  onImported: (msg: string, jarId?: string) => Promise<void> | void
}

export const StudioGalleryModal: React.FC<StudioGalleryModalProps> = ({
  isOpen,
  activeJars,
  activeTrinkets,
  selectedJarId,
  effectiveDate,
  onClose,
  onImported,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })

  const [targetJarMode, setTargetJarMode] = useState<string>('auto')
  const [selectedThemes, setSelectedThemes] = useState<string[]>([])
  const [busyId, setBusyId] = useState<PresetId | null>(null)
  const [feedback, setFeedback] = useState<string | null>(null)

  useEffect(() => {
    if (!isOpen) return
    setFeedback(null)
    setTargetJarMode(selectedJarId ?? 'auto')
    void loadSelectedQotdThemes().then(setSelectedThemes)
  }, [isOpen, selectedJarId])

  if (!isOpen) return null

  const allThemes = listQotdThemes()
  const qotdTrinket = activeTrinkets.find(
    (t) =>
      t.importKey === 'qotd' ||
      (t.label.mode === 'auto' && t.label.source === 'qotd')
  )
  const qotdJarTitle = qotdTrinket
    ? activeJars.find((j) => j.id === qotdTrinket.jarId)?.title ?? 'Jar'
    : null

  const handleToggleTheme = async (themeId: string) => {
    const next = selectedThemes.includes(themeId)
      ? selectedThemes.filter((t) => t !== themeId)
      : [...selectedThemes, themeId]
    setSelectedThemes(next)
    await saveSelectedQotdThemes(next)
  }

  const handleImportPreset = async (presetId: PresetId) => {
    setBusyId(presetId)
    setFeedback(null)
    try {
      const explicitJarId = targetJarMode !== 'auto' ? targetJarMode : undefined
      const result = await applyStudioPreset({
        id: presetId,
        jarId: explicitJarId,
        options: presetId === 'qotd' && selectedThemes.length > 0 ? { themes: selectedThemes } : undefined,
        effectiveDate,
      })
      const msg = result.created
        ? `Added "${result.trinket.title}" to ${result.jar.title}`
        : `"${result.trinket.title}" is already in ${result.jar.title}`
      setFeedback(msg)
      await onImported(msg, result.jar.id)
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Unable to add preset')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/45 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Studio Gallery"
    >
      <div className="w-full max-w-md max-h-[90vh] flex flex-col rounded-3xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[var(--color-line)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="p-2 rounded-2xl bg-[var(--color-accent)]/12 text-[var(--color-accent)] shrink-0">
              <LayoutGrid size={17} />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-[var(--color-ink)] break-words whitespace-normal">
                Studio Gallery
              </h2>
              <p className="text-[11px] text-[var(--color-ink-soft)] break-words whitespace-normal">
                Ready-to-use trinkets you can import into any jar
              </p>
            </div>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            aria-label={getIconAriaLabel('modal_close')}
            onClick={onClose}
            className="p-1.5 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)] shrink-0"
          >
            <X size={15} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {feedback && (
            <div
              role="status"
              className="rounded-xl border border-[var(--color-accent)]/40 bg-[var(--color-accent)]/10 px-3 py-2 text-xs font-semibold text-[var(--color-ink)]"
            >
              {feedback}
            </div>
          )}

          {/* Target Jar Selector */}
          <label className="block space-y-1 text-xs font-semibold text-[var(--color-ink-soft)]">
            <span>Import into jar</span>
            <InlineDropdown
              ariaLabel="Import into jar"
              value={targetJarMode}
              options={[
                { value: 'auto', label: 'Auto (match or create recommended jar)' },
                ...activeJars.map((j) => ({ value: j.id, label: j.title })),
              ]}
              onChange={setTargetJarMode}
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs font-bold text-[var(--color-ink)]"
            />
          </label>

          {/* Preset Cards */}
          <div className="space-y-3">
            {BUILT_IN_PRESETS.map((preset) => {
              const Icon = resolveStudioIconComponent(preset.icon)
              const swatch = getColorSwatch(preset.color)
              const isQotd = preset.id === 'qotd'
              const alreadyQotd = isQotd && Boolean(qotdTrinket)
              const busy = busyId === preset.id

              return (
                <div
                  key={preset.id}
                  className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3.5 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className="w-9 h-9 rounded-2xl border border-[var(--color-line)] flex items-center justify-center shrink-0"
                        style={{ backgroundColor: swatch?.hex ?? 'var(--color-surface)' }}
                      >
                        <Icon size={17} className="text-[var(--color-ink)]" />
                      </span>
                      <div className="min-w-0 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <h3 className="text-xs font-extrabold text-[var(--color-ink)] break-words whitespace-normal">
                            {preset.title}
                          </h3>
                          {isQotd && (
                            <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full bg-[var(--color-accent)]/12 text-[10px] font-bold text-[var(--color-accent)]">
                              <Sparkles size={10} />
                              <span>Built-in auto prompt</span>
                            </span>
                          )}
                        </div>
                        <p className="text-[11px] font-semibold text-[var(--color-ink-soft)] break-words whitespace-normal">
                          {preset.subtitle}
                        </p>
                      </div>
                    </div>

                    <button
                      type="button"
                      disabled={busy || alreadyQotd}
                      onClick={() => void handleImportPreset(preset.id)}
                      className={`shrink-0 inline-flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors ${
                        alreadyQotd
                          ? 'border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
                          : 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                      } disabled:opacity-65`}
                    >
                      {alreadyQotd ? (
                        <>
                          <Check size={12} />
                          <span>In {qotdJarTitle}</span>
                        </>
                      ) : (
                        <>
                          <Plus size={12} />
                          <span>{busy ? 'Adding…' : 'Import'}</span>
                        </>
                      )}
                    </button>
                  </div>

                  <p className="text-[11px] text-[var(--color-ink-soft)] break-words whitespace-normal leading-relaxed">
                    {preset.description}
                  </p>

                  {/* Theme filter pills for Question of the Day */}
                  {isQotd && allThemes.length > 0 && (
                    <div className="pt-2 border-t border-[var(--color-line)] space-y-1.5">
                      <p className="text-[10px] font-bold text-[var(--color-ink-soft)]">
                        Prompt themes ({selectedThemes.length === 0 ? 'All themes' : `${selectedThemes.length} selected`})
                      </p>
                      <div className="flex flex-wrap gap-1">
                        {allThemes.map((t) => {
                          const active = selectedThemes.includes(t.id)
                          return (
                            <button
                              key={t.id}
                              type="button"
                              aria-pressed={active}
                              onClick={() => void handleToggleTheme(t.id)}
                              className={`px-2 py-0.5 rounded-full border text-[10px] font-semibold transition-colors ${
                                active
                                  ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)]'
                                  : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
                              }`}
                            >
                              {t.label} ({t.count})
                            </button>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        </div>
      </div>
    </div>
  )
}
