import React, { useState } from 'react'
import { Check, Palette, Sparkles, X } from 'lucide-react'
import {
  getAllThemes,
  getTheme,
} from '../../themes/registry'
import {
  getAllCharacters,
  getCharacter,
  getCharacterOfTheMonth,
} from '../../characters/registry'
import { useBackLayer } from '../hooks/useBackLayer'

interface AppearanceCardProps {
  selectedThemeId: string
  selectedCharacterId: string
  onSelectTheme: (themeId: string) => void
  onSelectCharacter: (characterId: string) => void
}

export const AppearanceCard: React.FC<AppearanceCardProps> = ({
  selectedThemeId,
  selectedCharacterId,
  onSelectTheme,
  onSelectCharacter,
}) => {
  const [themeModalOpen, setThemeModalOpen] = useState(false)
  const [draftThemeId, setDraftThemeId] = useState(selectedThemeId)
  const [charModalOpen, setCharModalOpen] = useState(false)
  const [draftCharId, setDraftCharId] = useState(selectedCharacterId)
  useBackLayer(themeModalOpen, () => setThemeModalOpen(false), { scrollLock: true })
  useBackLayer(charModalOpen, () => setCharModalOpen(false), { scrollLock: true })

  const activeTheme = getTheme(selectedThemeId)
  const activeChar = getCharacter(selectedCharacterId)
  const featuredId = getCharacterOfTheMonth().id

  const openThemeModal = () => {
    setDraftThemeId(selectedThemeId)
    setThemeModalOpen(true)
  }

  const openCharModal = () => {
    setDraftCharId(selectedCharacterId)
    setCharModalOpen(true)
  }

  return (
    <>
      {/* Single compact Appearance card: Active Theme (left) & Active Character (right) */}
      <div className="sticker-card p-4 space-y-3">
        <h2 className="text-base font-bold text-[var(--color-ink)]">Appearance</h2>

        <div className="grid grid-cols-2 gap-3">
          {/* Active Theme (Left) */}
          <button
            type="button"
            aria-label={`Change theme (${activeTheme.name})`}
            onClick={openThemeModal}
            className="p-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] hover:border-[var(--color-accent)] text-left flex flex-col justify-between gap-2.5 transition-all active:scale-[0.98]"
            style={{
              backgroundColor: activeTheme.tokens.color.surface,
              color: activeTheme.tokens.color.ink,
            }}
          >
            <div className="flex items-center justify-between gap-1">
              <span className="text-[10px] font-bold uppercase tracking-wider opacity-70 inline-flex items-center gap-1">
                <Palette size={11} />
                Theme
              </span>
            </div>

            <div className="space-y-2">
              <div
                className="h-6 rounded-md border flex items-center gap-1.5 px-2"
                style={{
                  backgroundColor: activeTheme.tokens.color.bg,
                  borderColor: activeTheme.tokens.color.line,
                }}
                aria-hidden="true"
              >
                <span
                  className="w-3.5 h-3.5 rounded-full"
                  style={{ backgroundColor: activeTheme.tokens.color.accent }}
                />
                <span
                  className="w-3.5 h-3.5 rounded-full"
                  style={{ backgroundColor: activeTheme.tokens.color.accent2 }}
                />
                <span
                  className="w-6 h-1.5 rounded-full ml-auto opacity-75"
                  style={{ backgroundColor: activeTheme.tokens.color.ink }}
                />
              </div>
              <span className="text-xs font-bold block break-words">{activeTheme.name}</span>
            </div>
          </button>

          {/* Active Character (Right) */}
          <button
            type="button"
            aria-label={`Change companion (${activeChar.name})`}
            onClick={openCharModal}
            className="p-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] text-left flex flex-col justify-between gap-2 transition-all active:scale-[0.98]"
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] inline-flex items-center gap-1">
              <Sparkles size={11} className="text-[var(--color-accent)]" />
              Companion
            </span>

            <div className="flex items-center gap-2.5">
              <img
                src={activeChar.svg}
                alt={activeChar.name}
                className="w-11 h-11 object-contain shrink-0"
              />
              <div className="min-w-0">
                <span className="text-xs font-bold text-[var(--color-ink)] block break-words">
                  {activeChar.name}
                </span>
                <span className="text-[10px] text-[var(--color-ink-soft)] block">
                  Tap to change
                </span>
              </div>
            </div>
          </button>
        </div>
      </div>

      {/* Theme Picker Modal with Save CTA */}
      {themeModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Choose visual theme"
        >
          <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col max-h-[82vh] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)]">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">Choose Visual Theme</h3>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label="Close theme picker"
                onClick={() => setThemeModalOpen(false)}
                className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-surface)]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 grid grid-cols-2 gap-2.5 overflow-y-auto">
              {getAllThemes().map((theme) => {
                const isSelected = draftThemeId === theme.id
                const { bg, surface, ink, accent, accent2, line } = theme.tokens.color
                return (
                  <button
                    key={theme.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setDraftThemeId(theme.id)}
                    className={`p-2.5 rounded-[var(--radius-m)] border-2 text-left transition-all flex flex-col gap-2 active:scale-[0.98] ${
                      isSelected
                        ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/25'
                        : 'border-[var(--color-line)]'
                    }`}
                    style={{ backgroundColor: surface, color: ink }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold break-words">{theme.name}</span>
                      {isSelected && (
                        <span
                          className="w-4 h-4 rounded-full flex items-center justify-center shrink-0"
                          style={{ backgroundColor: accent, color: theme.tokens.color.onAccent }}
                        >
                          <Check size={10} />
                        </span>
                      )}
                    </div>

                    <div
                      className="h-5 rounded-md border flex items-center gap-1 px-1.5"
                      style={{ backgroundColor: bg, borderColor: line }}
                      aria-hidden="true"
                    >
                      <span className="w-3 h-3 rounded-full" style={{ backgroundColor: accent }} />
                      <span className="w-3 h-3 rounded-full" style={{ backgroundColor: accent2 }} />
                      <span
                        className="w-6 h-1.5 rounded-full ml-auto opacity-75"
                        style={{ backgroundColor: ink }}
                      />
                    </div>
                  </button>
                )
              })}
            </div>

            <div className="p-3 border-t border-[var(--color-line)] bg-[var(--color-bg)] flex items-center gap-2">
              <button
                type="button"
                onClick={() => setThemeModalOpen(false)}
                className="flex-1 py-2.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectTheme(draftThemeId)
                  setThemeModalOpen(false)
                }}
                className="flex-1 py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1 active:scale-95"
              >
                <Check size={14} />
                <span>Save</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Character Persona Picker Modal with Save CTA */}
      {charModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Choose companion"
        >
          <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col max-h-[82vh] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)]">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">Choose Companion</h3>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label="Close companion picker"
                onClick={() => setCharModalOpen(false)}
                className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-surface)]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 grid grid-cols-3 gap-2.5 overflow-y-auto">
              {getAllCharacters().map((char) => {
                const isSelected = draftCharId === char.id
                const isFeatured = featuredId === char.id
                return (
                  <button
                    key={char.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setDraftCharId(char.id)}
                    className={`flex flex-col items-center p-2.5 rounded-[var(--radius-m)] border-2 transition-all relative ${
                      isSelected
                        ? 'border-[var(--color-accent)] bg-[var(--color-bg)] shadow-xs font-bold ring-2 ring-[var(--color-accent)]/25'
                        : 'border-[var(--color-line)] bg-[var(--color-surface)] hover:border-[var(--color-ink-soft)]'
                    }`}
                  >
                    {isFeatured && (
                      <span className="absolute -top-1.5 -right-1 px-1.5 py-0.2 rounded-full bg-[var(--color-warn)] text-[var(--color-on-warn,white)] text-[8px] font-extrabold uppercase tracking-tight shadow-xs">
                        Featured
                      </span>
                    )}
                    {char.hasMultiView && (
                      <span className="absolute -top-1.5 -left-1 px-1.5 py-0.2 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[8px] font-extrabold uppercase tracking-tight shadow-xs">
                        2 Views
                      </span>
                    )}
                    <img src={char.svg} alt={char.name} className="w-12 h-12 object-contain mb-1.5" />
                    <span className="text-xs font-semibold text-[var(--color-ink)] text-center break-words whitespace-normal">
                      {char.name}
                    </span>
                    <span className="text-[9px] text-[var(--color-ink-soft)] text-center">
                      {char.hasMultiView ? 'Front + Side' : `${char.limbs} limbs`}
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="p-3 border-t border-[var(--color-line)] bg-[var(--color-bg)] flex items-center gap-2">
              <button
                type="button"
                onClick={() => setCharModalOpen(false)}
                className="flex-1 py-2.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  onSelectCharacter(draftCharId)
                  setCharModalOpen(false)
                }}
                className="flex-1 py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1 active:scale-95"
              >
                <Check size={14} />
                <span>Save</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
