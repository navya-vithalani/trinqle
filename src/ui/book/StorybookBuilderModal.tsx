import React, { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  BookOpen,
  Check,
  GripVertical,
  ImagePlus,
  Palette,
  RotateCcw,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import type { Chapter, V4BookSectionKind } from '../../data/types'
import { ChapterRepository } from '../../data/repositories/ChapterRepository'
import { getAllCharacters, getCharacter } from '../../characters/registry'
import { getAllThemes, getTheme } from '../../themes/registry'
import type { AssembledBook } from '../../core/bookPagination'
import {
  assembleV4BookFromLive,
  loadStorybookBuilderContext,
  V4_BOOK_SECTION_LABELS,
  type StorybookBuilderContextData,
} from '../../core/bookV4'
import { DEFAULT_CHAPTER_TITLE } from '../../core/chapters'
import { DEFAULT_V4_BOOK_SECTIONS } from '../../core/freezeV4'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { LIMITS } from '../../core/limits'
import { compressPhoto } from '../../core/photoCompression'
import { formatDateForUser } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'
import { BookViewer } from './BookViewer'
import { StorybookPickModal, type V4StorybookPickerKind } from './StorybookPickModal'

interface StorybookBuilderModalProps {
  isOpen: boolean
  chapter: Chapter
  onClose: () => void
  onSaved?: (chapter: Chapter) => void
}

const PICK_CARDS: Array<{
  kind: V4StorybookPickerKind
  pickType: string
  title: string
  subtitle: string
}> = [
  {
    kind: 'moments',
    pickType: 'moment',
    title: 'Moments & Nested Entries',
    subtitle: 'Pick specific entries (or leave empty to feature starred moments).',
  },
  {
    kind: 'photos',
    pickType: 'photo',
    title: 'Photos & Video Stills',
    subtitle: 'Upload chapter photos or pick captured media.',
  },
  {
    kind: 'tagged_passages',
    pickType: 'tagged_passage',
    title: 'Tagged Passages',
    subtitle: 'Feature underlined quotes tagged with your libraries.',
  },
  {
    kind: 'days',
    pickType: 'day',
    title: 'Days & Highlights',
    subtitle: 'Select specific days (or auto-fill Great & Tough days).',
  },
  {
    kind: 'charts',
    pickType: 'chart',
    title: 'Charts',
    subtitle: 'Include starred/pinned dashboard charts.',
  },
  {
    kind: 'insights',
    pickType: 'insight',
    title: 'Insights',
    subtitle: 'Pick patterns noticed in your journal.',
  },
]

export const StorybookBuilderModal: React.FC<StorybookBuilderModalProps> = ({
  isOpen,
  chapter,
  onClose,
  onSaved,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })

  const [step, setStep] = useState<1 | 2>(1)
  const [title, setTitle] = useState(chapter.title || '')
  const [summary, setSummary] = useState(chapter.summary || '')
  const [bookThemeId, setBookThemeId] = useState(chapter.bookThemeId || chapter.themeId)
  const [characterId, setCharacterId] = useState(chapter.characterId)
  const [backCoverText, setBackCoverText] = useState(chapter.backCoverText || '')
  const [activePages, setActivePages] = useState<V4BookSectionKind[]>(
    () =>
      (chapter.bookPageList as V4BookSectionKind[] | undefined)?.length
        ? (chapter.bookPageList as V4BookSectionKind[]).filter(
            (s) => s !== 'cover' && s !== 'overview' && s !== 'back_cover'
          )
        : DEFAULT_V4_BOOK_SECTIONS.filter(
            (s) => s !== 'cover' && s !== 'overview' && s !== 'back_cover'
          )
  )
  const [excludedPages, setExcludedPages] = useState<V4BookSectionKind[]>(() =>
    DEFAULT_V4_BOOK_SECTIONS.filter(
      (s) =>
        s !== 'cover' &&
        s !== 'overview' &&
        s !== 'back_cover' &&
        Boolean(chapter.bookPageList?.length) &&
        !chapter.bookPageList?.includes(s)
    )
  )
  const [themePickerOpen, setThemePickerOpen] = useState(false)
  const [charPickerOpen, setCharPickerOpen] = useState(false)
  const [pickerKind, setPickerKind] = useState<V4StorybookPickerKind | null>(null)
  const [ctxData, setCtxData] = useState<StorybookBuilderContextData | null>(null)
  const [saving, setSaving] = useState(false)
  const [previewBook, setPreviewBook] = useState<AssembledBook | null>(null)
  const [coverLabel, setCoverLabel] = useState<string | null>(null)

  useBackLayer(themePickerOpen, () => setThemePickerOpen(false), { scrollLock: true })
  useBackLayer(charPickerOpen, () => setCharPickerOpen(false), { scrollLock: true })

  const reloadContext = useCallback(async () => {
    if (!chapter.id || chapter.id === 'practice-chapter') return
    const loaded = await loadStorybookBuilderContext(chapter.id).catch(() => null)
    if (loaded) {
      setCtxData(loaded)
      const cover = loaded.chapterPhotos.find((p) => p.isCover)
      setCoverLabel(cover ? cover.caption || 'Cover photo attached' : null)
    }
  }, [chapter.id])

  useEffect(() => {
    if (!isOpen) return
    setTitle(chapter.title || '')
    setSummary(chapter.summary || '')
    setBookThemeId(chapter.bookThemeId || chapter.themeId)
    setCharacterId(chapter.characterId)
    setBackCoverText(chapter.backCoverText || '')
    setActivePages(
      (chapter.bookPageList as V4BookSectionKind[] | undefined)?.length
        ? (chapter.bookPageList as V4BookSectionKind[]).filter(
            (s) => s !== 'cover' && s !== 'overview' && s !== 'back_cover'
          )
        : DEFAULT_V4_BOOK_SECTIONS.filter(
            (s) => s !== 'cover' && s !== 'overview' && s !== 'back_cover'
          )
    )
    setExcludedPages(
      DEFAULT_V4_BOOK_SECTIONS.filter(
        (s) =>
          s !== 'cover' &&
          s !== 'overview' &&
          s !== 'back_cover' &&
          Boolean(chapter.bookPageList?.length) &&
          !chapter.bookPageList?.includes(s)
      )
    )
    void reloadContext()
  }, [isOpen, chapter, reloadContext])

  if (!isOpen) return null

  const isRealChapter = chapter.id !== 'practice-chapter' && chapter.status === 'open'
  const activeBookTheme = getTheme(bookThemeId)
  const activeChar = getCharacter(characterId)
  const themes = getAllThemes()
  const characters = getAllCharacters()

  const persistBuilderChanges = async (): Promise<Chapter> => {
    const fullPageList: V4BookSectionKind[] = ['cover', 'overview', ...activePages, 'back_cover']
    if (!isRealChapter) {
      return {
        ...chapter,
        title: title.trim() || undefined,
        summary: summary.trim() || undefined,
        bookThemeId,
        characterId,
        backCoverText: backCoverText.trim() || undefined,
        bookPageList: fullPageList,
      }
    }
    const saved = await new ChapterRepository().updateChapter({
      ...chapter,
      title: title.trim() || undefined,
      summary: summary.trim() || undefined,
      bookThemeId,
      characterId,
      backCoverText: backCoverText.trim() || undefined,
      bookPageList: fullPageList,
    })
    onSaved?.(saved)
    return saved
  }

  const handleSaveAndClose = async () => {
    setSaving(true)
    try {
      await persistBuilderChanges()
      onClose()
    } finally {
      setSaving(false)
    }
  }

  const handleOpenPreview = async () => {
    setSaving(true)
    try {
      await persistBuilderChanges()
      if (isRealChapter) {
        const res = await assembleV4BookFromLive(chapter.id, { overrideThemeId: bookThemeId })
        setPreviewBook(res.assembled)
      }
    } finally {
      setSaving(false)
    }
  }

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file || !isRealChapter) return
    const compressed = await compressPhoto(file, 1200, 0.84)
    await new ChapterRepository().addChapterPhoto({
      chapterId: chapter.id,
      blob: compressed.blob,
      caption: 'Cover photo',
      isCover: true,
    })
    await reloadContext()
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-[var(--color-ink)]/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Storybook Builder"
    >
      <div className="w-full max-w-md h-[92vh] bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] flex flex-col overflow-hidden shadow-2xl">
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

          <div className="flex items-center gap-1.5 shrink-0">
            {isRealChapter && (
              <button
                type="button"
                disabled={saving}
                onClick={() => void handleOpenPreview()}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
              >
                <BookOpen size={12} />
                <span>Preview Storybook</span>
              </button>
            )}
            <button
              type="button"
              data-icon-id="modal_close"
              aria-label={getIconAriaLabel('modal_close')}
              onClick={onClose}
              className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]"
            >
              <X size={15} />
            </button>
          </div>
        </header>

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
                  placeholder={DEFAULT_CHAPTER_TITLE}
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
                    className="p-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] hover:border-[var(--color-accent)] text-left flex flex-col justify-between gap-2 transition-all"
                    style={{
                      backgroundColor: activeBookTheme.tokens.color.surface,
                      color: activeBookTheme.tokens.color.ink,
                    }}
                  >
                    <span className="text-[10px] font-bold uppercase tracking-wider opacity-70 inline-flex items-center gap-1">
                      <Palette size={11} />
                      Book Theme
                    </span>
                    <span className="text-xs font-bold block break-words">
                      {activeBookTheme.name}
                    </span>
                  </button>

                  <button
                    type="button"
                    aria-label={`Change companion (${activeChar.name})`}
                    onClick={() => setCharPickerOpen(true)}
                    className="p-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] text-left flex flex-col justify-between gap-2 transition-all"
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
                      <span className="text-xs font-bold text-[var(--color-ink)] block break-words">
                        {activeChar.name}
                      </span>
                    </div>
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="block text-xs font-bold text-[var(--color-ink)]">
                  Cover Photo (optional)
                </span>
                <label className="rounded-xl border border-dashed border-[var(--color-line)] bg-[var(--color-bg)] p-3 flex items-center justify-between gap-2 text-xs text-[var(--color-ink-soft)] cursor-pointer hover:border-[var(--color-accent)]">
                  <span className="inline-flex items-center gap-2">
                    <ImagePlus size={15} className="text-[var(--color-accent)] shrink-0" />
                    <span>{coverLabel || 'Choose a cover photo'}</span>
                  </span>
                  {isRealChapter && (
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleCoverUpload(e)}
                      className="hidden"
                    />
                  )}
                </label>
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
                        <span className="break-words">{V4_BOOK_SECTION_LABELS[pageKey]}</span>
                      </span>
                      <button
                        type="button"
                        data-icon-id="builder_remove_page"
                        aria-label={`Remove ${V4_BOOK_SECTION_LABELS[pageKey]}`}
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
                        <span>Restore {V4_BOOK_SECTION_LABELS[pageKey]}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="space-y-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-ink-soft)]">
                  Curate Storybook Picks
                </h3>
                {PICK_CARDS.map((card) => {
                  const count = ctxData
                    ? ctxData.picks.filter((p) => !p.deletedAt && p.type === card.pickType).length
                    : 0
                  return (
                    <button
                      key={card.kind}
                      type="button"
                      disabled={!isRealChapter}
                      onClick={() => setPickerKind(card.kind)}
                      className="w-full p-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] text-left flex items-center justify-between gap-2 disabled:opacity-50"
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-[var(--color-ink)]">{card.title}</p>
                        <p className="text-[11px] text-[var(--color-ink-soft)]">{card.subtitle}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-[var(--color-accent)]/12 text-[var(--color-accent)] text-[11px] font-bold shrink-0">
                        {count}
                      </span>
                    </button>
                  )
                })}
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
              disabled={saving}
              onClick={() => void handleSaveAndClose()}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold disabled:opacity-50"
            >
              <Check size={13} />
              <span>{saving ? 'Saving...' : 'Save Storybook'}</span>
            </button>
          )}
        </footer>
      </div>

      {pickerKind && ctxData && (
        <StorybookPickModal
          isOpen
          kind={pickerKind}
          chapter={ctxData.chapter}
          entries={ctxData.entries}
          spans={ctxData.spans}
          days={ctxData.days}
          insights={ctxData.insights}
          savedCharts={ctxData.savedCharts}
          picks={ctxData.picks}
          chapterPhotos={ctxData.chapterPhotos}
          mediaRecords={ctxData.mediaRecords}
          jarsById={ctxData.jarsById}
          trinketsById={ctxData.trinketsById}
          itemsById={ctxData.itemsById}
          librariesById={ctxData.librariesById}
          onPicksChanged={reloadContext}
          onPhotosChanged={reloadContext}
          onClose={() => setPickerKind(null)}
        />
      )}

      {previewBook && (
        <BookViewer
          chapterId={chapter.id}
          liveAssembled={previewBook}
          onClose={() => setPreviewBook(null)}
        />
      )}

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
              {themes.map((th) => (
                <button
                  key={th.id}
                  type="button"
                  onClick={() => {
                    setBookThemeId(th.id)
                    setThemePickerOpen(false)
                  }}
                  className={`p-2.5 rounded-xl border-2 text-left space-y-1.5 ${
                    th.id === bookThemeId ? 'border-[var(--color-accent)]' : 'border-[var(--color-line)]'
                  }`}
                  style={{ backgroundColor: th.tokens.color.surface, color: th.tokens.color.ink }}
                >
                  <span className="text-[11px] font-bold block break-words">{th.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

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
              {characters.map((ch) => (
                <button
                  key={ch.id}
                  type="button"
                  onClick={() => {
                    setCharacterId(ch.id)
                    setCharPickerOpen(false)
                  }}
                  className={`p-2 rounded-xl border-2 flex flex-col items-center gap-1.5 text-center ${
                    ch.id === characterId
                      ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/10'
                      : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                  }`}
                >
                  <img src={ch.svg} alt={ch.name} className="w-10 h-10 object-contain" />
                  <span className="text-[11px] font-bold text-[var(--color-ink)] break-words">
                    {ch.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
