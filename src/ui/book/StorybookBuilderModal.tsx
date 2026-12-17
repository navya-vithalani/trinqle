import React, { useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Check,
  GripVertical,
  ImagePlus,
  Palette,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type { Chapter } from '../../data/types'
import { getAllCharacters, getCharacter } from '../../characters/registry'
import { getAllThemes, getTheme } from '../../themes/registry'
import { DEFAULT_BOOK_PAGE_LIST } from '../../core/bookPicks'
import { LIMITS } from '../../core/limits'
import { formatDateForUser } from '../../core/settings'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'

interface StorybookBuilderModalProps {
  isOpen: boolean
  chapter: Chapter
  onClose: () => void
}

const SECTION_LABELS: Record<string, string> = {
  cover: 'Book Cover',
  overview: 'Chapter Overview & Vitals',
  days_highlights: 'Best & Tough Days',
  charts: 'Pinned Charts',
  insights: 'Top Insights',
  qotd: 'Questions of the Day',
  reflections: 'Written Reflections',
  photos: 'Photo Gallery',
  back_cover: 'Closing Back Cover',
}

/**
 * Exact V2 two-step Storybook Builder UI shell preserved cleanly over the v3 core.
 * Live storybook freezing & chapter-close exports activate in Phase 6.
 */
export const StorybookBuilderModal: React.FC<StorybookBuilderModalProps> = ({
  isOpen,
  chapter,
  onClose,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })

  const [step, setStep] = useState<1 | 2>(1)
  const [title, setTitle] = useState(chapter.title || 'Current Chapter')
  const [summary, setSummary] = useState(chapter.summary || '')
  const [bookThemeId, setBookThemeId] = useState(chapter.bookThemeId || chapter.themeId)
  const [characterId, setCharacterId] = useState(chapter.characterId)
  const [backCoverText, setBackCoverText] = useState(chapter.backCoverText || '')
  const [activePages, setActivePages] = useState<string[]>([...DEFAULT_BOOK_PAGE_LIST])
  const [excludedPages, setExcludedPages] = useState<string[]>([])
  const [themePickerOpen, setThemePickerOpen] = useState(false)
  const [charPickerOpen, setCharPickerOpen] = useState(false)

  useBackLayer(themePickerOpen, () => setThemePickerOpen(false), { scrollLock: true })
  useBackLayer(charPickerOpen, () => setCharPickerOpen(false), { scrollLock: true })

  if (!isOpen) return null

  const activeBookTheme = getTheme(bookThemeId)
  const activeChar = getCharacter(characterId)
  const themes = getAllThemes()
  const characters = getAllCharacters()

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-[var(--color-ink)]/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Storybook Builder"
    >
      <div className="w-full max-w-md h-[92vh] bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] flex flex-col overflow-hidden shadow-2xl">
        {/* Header */}
        <header className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b-2 border-[var(--color-line)] bg-[var(--color-bg)]">
          <div className="flex items-center gap-2 min-w-0">
            <BookMarked size={18} className="text-[var(--color-accent)] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-bold text-[var(--color-ink)] break-words">
                Storybook Builder
              </h2>
              <p className="text-[10px] text-[var(--color-ink-soft)] break-words">
                Step {step} of 2 · {step === 1 ? 'Story & Design' : 'Picks & Back Cover'}
              </p>
            </div>
          </div>

          <button
            type="button"
            data-icon-id="modal_close"
            aria-label={getIconAriaLabel('modal_close')}
            onClick={onClose}
            className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]"
          >
            <X size={15} />
          </button>
        </header>

        {/* Phase 6 UI Preservation Notice */}
        <div className="shrink-0 px-4 py-2 bg-[var(--color-accent)]/10 border-b border-[var(--color-accent)]/30 text-[11px] font-semibold text-[var(--color-accent)]">
          Placeholder until phase 6 — V2 Storybook Editor UI is ready here; live generation, picks &amp; closing ceremony ship in Phase 6.
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {step === 1 ? (
            <>
              <div className="space-y-1">
                <label className="block text-xs font-bold text-[var(--color-ink)]">
                  Storybook Title
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.CHAPTER_NAME}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-ink)]"
                />
                <p className="text-[10px] text-[var(--color-ink-soft)]">
                  {formatDateForUser(chapter.startDate)} – {formatDateForUser(chapter.plannedEndDate)}
                </p>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[var(--color-ink)]">
                  Chapter Summary
                </label>
                <textarea
                  rows={2}
                  maxLength={LIMITS.CHAPTER_SUMMARY}
                  value={summary}
                  placeholder="Optional overview printed near the opening spread..."
                  onChange={(e) => setSummary(e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs text-[var(--color-ink)] resize-none"
                />
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-[var(--color-ink)]">
                  Book Theme &amp; Companion
                </span>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    aria-label={`Change book theme (${activeBookTheme.name})`}
                    onClick={() => setThemePickerOpen(true)}
                    className="p-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] hover:border-[var(--color-accent)] text-left flex flex-col justify-between gap-2 transition-all active:scale-[0.98]"
                    style={{
                      backgroundColor: activeBookTheme.tokens.color.surface,
                      color: activeBookTheme.tokens.color.ink,
                    }}
                  >
                    <span className="text-[10px] font-bold uppercase tracking-wider opacity-70 inline-flex items-center gap-1">
                      <Palette size={11} />
                      Book Theme
                    </span>
                    <div className="space-y-1.5">
                      <div
                        className="h-5 rounded-md border flex items-center gap-1.5 px-1.5"
                        style={{
                          backgroundColor: activeBookTheme.tokens.color.bg,
                          borderColor: activeBookTheme.tokens.color.line,
                        }}
                        aria-hidden="true"
                      >
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: activeBookTheme.tokens.color.accent }}
                        />
                        <span
                          className="w-3 h-3 rounded-full"
                          style={{ backgroundColor: activeBookTheme.tokens.color.accent2 }}
                        />
                        <span
                          className="w-5 h-1.5 rounded-full ml-auto opacity-75"
                          style={{ backgroundColor: activeBookTheme.tokens.color.ink }}
                        />
                      </div>
                      <span className="text-xs font-bold block break-words">
                        {activeBookTheme.name}
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-label={`Change companion (${activeChar.name})`}
                    onClick={() => setCharPickerOpen(true)}
                    className="p-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] text-left flex flex-col justify-between gap-2 transition-all active:scale-[0.98]"
                  >
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] inline-flex items-center gap-1">
                      <Sparkles size={11} className="text-[var(--color-accent)]" />
                      Companion
                    </span>
                    <div className="flex items-center gap-2">
                      <img
                        src={activeChar.svg}
                        alt={activeChar.name}
                        className="w-10 h-10 object-contain shrink-0"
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

              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-[var(--color-ink)]">
                  Cover Image (optional)
                </span>
                <div className="rounded-xl border border-dashed border-[var(--color-line)] bg-[var(--color-bg)] p-3 flex items-center justify-between gap-2 text-xs text-[var(--color-ink-soft)]">
                  <span className="inline-flex items-center gap-2">
                    <ImagePlus size={15} className="text-[var(--color-accent)] shrink-0" />
                    <span>Cover photo picker activates in Phase 6</span>
                  </span>
                </div>
              </div>

              <div className="space-y-2">
                <span className="block text-xs font-bold text-[var(--color-ink)]">
                  Table of Contents
                </span>
                <div className="space-y-1.5">
                  {activePages.map((pageKey) => (
                    <div
                      key={pageKey}
                      className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
                    >
                      <span className="inline-flex items-center gap-2 min-w-0">
                        <GripVertical size={13} className="text-[var(--color-ink-soft)] shrink-0" />
                        <span className="break-words">{SECTION_LABELS[pageKey] ?? pageKey}</span>
                      </span>
                      <button
                        type="button"
                        data-icon-id="builder_remove_page"
                        aria-label={`Remove ${SECTION_LABELS[pageKey] ?? pageKey}`}
                        onClick={() => {
                          setActivePages((p) => p.filter((x) => x !== pageKey))
                          setExcludedPages((e) => [...e, pageKey])
                        }}
                        className="p-1 rounded-lg text-[var(--color-ink-soft)] hover:text-[var(--color-danger)] shrink-0"
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  ))}
                </div>

                {excludedPages.length > 0 && (
                  <div className="pt-1 flex flex-wrap gap-1.5">
                    {excludedPages.map((pageKey) => (
                      <button
                        key={pageKey}
                        type="button"
                        onClick={() => {
                          setExcludedPages((e) => e.filter((x) => x !== pageKey))
                          setActivePages((p) => [...p, pageKey])
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-dashed border-[var(--color-line)] text-[11px] font-semibold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                      >
                        <RotateCcw size={10} />
                        <span>Restore {SECTION_LABELS[pageKey] ?? pageKey}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="sticker-card p-3.5 space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-ink-soft)]">
                  Auto-generated spreads
                </h3>
                <p className="text-xs text-[var(--color-ink-soft)]">
                  Best &amp; tough days, chapter vitals, top insights, pinned charts, and QOTD highlights populate automatically in Phase 6 when you curate your chapter.
                </p>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[var(--color-ink)]">
                  Back Cover Note
                </label>
                <textarea
                  rows={4}
                  maxLength={LIMITS.BACK_COVER_TEXT}
                  value={backCoverText}
                  placeholder="Closing dedication or reflection printed on your back cover..."
                  onChange={(e) => setBackCoverText(e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs text-[var(--color-ink)] resize-none"
                />
              </div>
            </>
          )}
        </div>

        {/* Footer */}
        <footer className="shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 border-t-2 border-[var(--color-line)] bg-[var(--color-bg)]">
          {step === 2 ? (
            <button
              type="button"
              onClick={() => setStep(1)}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)]"
            >
              <ArrowLeft size={13} />
              <span>Back</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink-soft)]"
            >
              Close
            </button>
          )}

          {step === 1 ? (
            <button
              type="button"
              onClick={() => setStep(2)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
            >
              <span>Next: Picks</span>
              <ArrowRight size={13} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
            >
              <Check size={13} />
              <span>Done preview</span>
            </button>
          )}
        </footer>
      </div>

      {/* Theme Preview Modal */}
      {themePickerOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[var(--color-ink)]/55"
          role="dialog"
          aria-modal="true"
          aria-label="Choose book theme"
        >
          <div className="w-full max-w-xs rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl max-h-[75vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-ink)]">
                Book Theme
              </h3>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close')}
                onClick={() => setThemePickerOpen(false)}
                className="p-1 rounded-full text-[var(--color-ink-soft)]"
              >
                <X size={14} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {themes.map((th) => {
                const selected = th.id === bookThemeId
                return (
                  <button
                    key={th.id}
                    type="button"
                    onClick={() => {
                      setBookThemeId(th.id)
                      setThemePickerOpen(false)
                    }}
                    className={`p-2.5 rounded-xl border-2 text-left space-y-1.5 ${
                      selected ? 'border-[var(--color-accent)]' : 'border-[var(--color-line)]'
                    }`}
                    style={{ backgroundColor: th.tokens.color.surface, color: th.tokens.color.ink }}
                  >
                    <div className="flex gap-1">
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: th.tokens.color.accent }}
                      />
                      <span
                        className="w-3 h-3 rounded-full"
                        style={{ backgroundColor: th.tokens.color.accent2 }}
                      />
                    </div>
                    <span className="text-[11px] font-bold block break-words">{th.name}</span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Companion Preview Modal */}
      {charPickerOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-[var(--color-ink)]/55"
          role="dialog"
          aria-modal="true"
          aria-label="Choose book companion"
        >
          <div className="w-full max-w-xs rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl max-h-[75vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-2">
              <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-ink)]">
                Companion
              </h3>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close')}
                onClick={() => setCharPickerOpen(false)}
                className="p-1 rounded-full text-[var(--color-ink-soft)]"
              >
                <X size={14} />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {characters.map((ch) => {
                const selected = ch.id === characterId
                return (
                  <button
                    key={ch.id}
                    type="button"
                    onClick={() => {
                      setCharacterId(ch.id)
                      setCharPickerOpen(false)
                    }}
                    className={`p-2 rounded-xl border-2 flex flex-col items-center gap-1.5 text-center ${
                      selected
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/10'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                    }`}
                  >
                    <img src={ch.svg} alt={ch.name} className="w-10 h-10 object-contain" />
                    <span className="text-[11px] font-bold text-[var(--color-ink)] break-words">
                      {ch.name}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
