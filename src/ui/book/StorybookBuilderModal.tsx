import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Check,
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import { getAllCharacters } from '../../characters/registry'
import { getAllThemes } from '../../themes/registry'
import { compressPhoto } from '../../core/photoCompression'
import {
  BOOK_OVERVIEW_STAT_OPTIONS,
  BOOK_PICK_MAX,
  DEFAULT_OVERVIEW_STAT_KEYS,
  computeAutofillBookPicks,
  getChartSpecDisplayTitle,
  matchesBookPickRef,
  toggleBookPick,
} from '../../core/book'
import { generateUUIDv7 } from '../../core/ids'
import { LIMITS } from '../../core/limits'
import { formatDate } from '../../core/logicalDay'
import { formatDateForUser, loadAppSettings, saveAppSetting } from '../../core/settings'
import {
  BookPickRepository,
  ChapterRepository,
  DayRepository,
  InsightRepository,
  QotdRepository,
  SavedChartRepository,
} from '../../data/repositories'
import {
  DEFAULT_CHAPTER_BOOK_PAGE_LIST,
  type BookOverviewStatKey,
  type BookPick,
  type BookSectionKind,
  type Chapter,
  type ChapterPhoto,
  type ChapterQuote,
  type Day,
  type Insight,
  type QotdEntry,
  type ReflectionBlock,
  type SavedChart,
  type SavedChartSpec,
} from '../../data/types'
import { StorybookPickModal, type StorybookPickerKind } from './StorybookPickModal'

interface StorybookBuilderModalProps {
  isOpen: boolean
  chapterId: string
  daysRemaining: number
  todayLogicalDate: string
  inCeremony?: boolean
  initialStep?: 1 | 2
  initialTab?: BookSectionKind
  onSaved?: () => void
  onClose: () => void
}

const SECTION_LABELS: Record<BookSectionKind, string> = {
  cover: 'Cover',
  overview: 'Overview',
  day_strip: 'Days at a glance',
  highlights: 'Highlights',
  qotd: 'QOTD',
  reflections: 'Reflections',
  photos: 'Photos',
  charts: 'Charts',
  day_lines: 'Day lines',
  insights: 'Insights',
  best_worst: 'Best vs worst',
  form_diff: 'Form then vs now',
  back_cover: 'Back cover',
}

const ALL_DELETABLE_BODY_SECTIONS: BookSectionKind[] = DEFAULT_CHAPTER_BOOK_PAGE_LIST.filter(
  (s) => s !== 'cover' && s !== 'overview' && s !== 'back_cover'
)

const REFLECTION_PRESETS = ['Long-term goal', 'Philosophy', 'What I learned']

export const StorybookBuilderModal: React.FC<StorybookBuilderModalProps> = ({
  isOpen,
  chapterId,
  daysRemaining,
  todayLogicalDate,
  inCeremony = false,
  initialStep = 1,
  initialTab,
  onSaved,
  onClose,
}) => {
  const [storedUserName, setStoredUserName] = useState('')
  const [step, setStep] = useState<1 | 2>(initialStep)
  const [chapter, setChapter] = useState<Chapter | null>(null)
  const [days, setDays] = useState<Day[]>([])
  const [qotdEntries, setQotdEntries] = useState<QotdEntry[]>([])
  const [insights, setInsights] = useState<Insight[]>([])
  const [savedCharts, setSavedCharts] = useState<SavedChart[]>([])
  const [picks, setPicks] = useState<BookPick[]>([])
  const [photos, setPhotos] = useState<ChapterPhoto[]>([])

  const [activeTab, setActiveTab] = useState<BookSectionKind>(initialTab || 'highlights')
  const [pickerKind, setPickerKind] = useState<StorybookPickerKind | null>(null)
  const [addPageMenuOpen, setAddPageMenuOpen] = useState(false)

  // Opening quote composer (when an existing chapter lacks one)
  const [quoteName, setQuoteName] = useState('')
  const [openingQuoteDraft, setOpeningQuoteDraft] = useState('')
  const [newReflTitle, setNewReflTitle] = useState('')
  const [newReflText, setNewReflText] = useState('')

  const allThemes = useMemo(() => getAllThemes(), [])
  const allCharacters = useMemo(() => getAllCharacters(), [])

  const loadAll = useCallback(async () => {
    if (!isOpen || !chapterId) return
    const chapterRepo = new ChapterRepository()
    const [ch, settings, allDays, allQotd, allCharts, chPicks, chPhotos, runs] = await Promise.all([
      chapterRepo.getChapterById(chapterId),
      loadAppSettings(),
      new DayRepository().getAllDays(),
      new QotdRepository().getAll(),
      new SavedChartRepository().getAll(),
      new BookPickRepository().getByChapter(chapterId),
      chapterRepo.getChapterPhotos(chapterId),
      new InsightRepository().getAllRuns(),
    ])
    if (!ch) return
    const latestRun = runs[0]
    const chInsights = latestRun ? await new InsightRepository().getInsightsForRun(latestRun.id) : []
    const endDate = ch.endDate || ch.plannedEndDate

    setChapter(ch)
    setDays(allDays.filter((d) => !d.deletedAt && d.date >= ch.startDate && d.date <= endDate))
    setQotdEntries(allQotd.filter((q) => q.date >= ch.startDate && q.date <= endDate))
    setInsights(chInsights)
    setSavedCharts(allCharts)
    setPicks(chPicks)
    setPhotos(chPhotos)
    setStoredUserName(settings.userName || '')
    setQuoteName(settings.userName || '')
  }, [chapterId, isOpen])

  useEffect(() => {
    if (!isOpen) return
    setStep(initialStep)
    if (initialTab) setActiveTab(initialTab)
    void loadAll()
  }, [initialStep, initialTab, isOpen, loadAll])

  const persistChapter = async (updated: Chapter) => {
    const saved = await new ChapterRepository().updateChapter(updated)
    setChapter(saved)
    onSaved?.()
  }

  if (!isOpen || !chapter) return null

  const activeBodyPages: BookSectionKind[] = (
    chapter.bookPageList || [...DEFAULT_CHAPTER_BOOK_PAGE_LIST]
  ).filter((s) => s !== 'cover' && s !== 'overview' && s !== 'back_cover')
  const visibleTabs: BookSectionKind[] = [...activeBodyPages, 'back_cover']
  const currentTab: BookSectionKind = visibleTabs.includes(activeTab)
    ? activeTab
    : visibleTabs[0]
  const deletedBodyPages = ALL_DELETABLE_BODY_SECTIONS.filter(
    (section) => !activeBodyPages.includes(section)
  )

  const overviewStatKeys: BookOverviewStatKey[] =
    chapter.overviewStatKeys || [...DEFAULT_OVERVIEW_STAT_KEYS]
  const coverPhoto = photos.find((p) => !p.deletedAt && p.isCover)
  const canChooseBestWorst = daysRemaining <= 2 || inCeremony

  const toggleOverviewStat = async (key: BookOverviewStatKey) => {
    const exists = overviewStatKeys.includes(key)
    let next: BookOverviewStatKey[]
    if (exists) {
      next = overviewStatKeys.filter((k) => k !== key)
    } else {
      if (overviewStatKeys.length >= 6) return
      next = [...overviewStatKeys, key]
    }
    await persistChapter({ ...chapter, overviewStatKeys: next })
  }

  const handleCoverUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    const compressed = await compressPhoto(file)
    const chapterRepo = new ChapterRepository()
    const existingCovers = photos.filter((p) => p.isCover)
    for (const c of existingCovers) {
      await chapterRepo.updateChapterPhoto({ ...c, isCover: false })
    }
    await chapterRepo.addChapterPhoto({
      chapterId: chapter.id,
      blob: compressed.blob,
      order: 0,
      isCover: true,
    })
    setPhotos(await chapterRepo.getChapterPhotos(chapter.id))
    onSaved?.()
    e.target.value = ''
  }

  const handleRemoveCover = async () => {
    if (!coverPhoto) return
    const chapterRepo = new ChapterRepository()
    await chapterRepo.deleteChapterPhoto(coverPhoto.id)
    setPhotos(await chapterRepo.getChapterPhotos(chapter.id))
    onSaved?.()
  }

  const moveTab = async (section: BookSectionKind, delta: -1 | 1) => {
    const idx = activeBodyPages.indexOf(section)
    const nextIdx = idx + delta
    if (idx < 0 || nextIdx < 0 || nextIdx >= activeBodyPages.length) return
    const reordered = [...activeBodyPages]
    ;[reordered[idx], reordered[nextIdx]] = [reordered[nextIdx], reordered[idx]]
    await persistChapter({
      ...chapter,
      bookPageList: ['cover', 'overview', ...reordered, 'back_cover'],
    })
  }

  const deleteTab = async (section: BookSectionKind) => {
    if (section === 'back_cover') return
    const nextBody = activeBodyPages.filter((s) => s !== section)
    await persistChapter({
      ...chapter,
      bookPageList: ['cover', 'overview', ...nextBody, 'back_cover'],
    })
    setActiveTab(nextBody[0] || 'back_cover')
  }

  const addBackTab = async (section: BookSectionKind) => {
    if (activeBodyPages.includes(section)) return
    const nextBody = [...activeBodyPages, section]
    await persistChapter({
      ...chapter,
      bookPageList: ['cover', 'overview', ...nextBody, 'back_cover'],
    })
    setActiveTab(section)
    setAddPageMenuOpen(false)
  }

  const handleAutofillSection = async (kind: 'highlights' | 'qotd' | 'insights' | 'charts' | 'photos') => {
    const auto = computeAutofillBookPicks({
      chapterId: chapter.id,
      days,
      qotdEntries,
      insights,
      savedCharts,
      photos,
    })
    const active = picks.filter((p) => !p.deletedAt)
    if (kind === 'highlights') {
      const existing = new Set(active.filter((p) => p.type === 'highlight').map((p) => String(p.ref)))
      for (const d of auto.highlightDates) {
        if (!existing.has(d)) {
          const res = await toggleBookPick({ chapterId: chapter.id, type: 'highlight', ref: d })
          if (res.limitReached) break
        }
      }
    } else if (kind === 'qotd') {
      const existing = new Set(active.filter((p) => p.type === 'qotd').map((p) => String(p.ref)))
      for (const id of auto.qotdIds) {
        if (!existing.has(id)) {
          const res = await toggleBookPick({ chapterId: chapter.id, type: 'qotd', ref: id })
          if (res.limitReached) break
        }
      }
    } else if (kind === 'insights') {
      const existing = new Set(active.filter((p) => p.type === 'insight').map((p) => String(p.ref)))
      for (const id of auto.insightIds) {
        if (!existing.has(id)) {
          const res = await toggleBookPick({ chapterId: chapter.id, type: 'insight', ref: id })
          if (res.limitReached) break
        }
      }
    } else if (kind === 'charts') {
      const existing = active.filter((p) => p.type === 'chart')
      for (const spec of auto.charts) {
        if (!existing.some((p) => matchesBookPickRef(p.ref, spec))) {
          const res = await toggleBookPick({ chapterId: chapter.id, type: 'chart', ref: spec })
          if (res.limitReached) break
        }
      }
    } else if (kind === 'photos') {
      const existing = new Set(active.filter((p) => p.type === 'photo').map((p) => String(p.ref)))
      for (const id of auto.photoIds) {
        if (!existing.has(id)) {
          const res = await toggleBookPick({ chapterId: chapter.id, type: 'photo', ref: id })
          if (res.limitReached) break
        }
      }
    }
    setPicks(await new BookPickRepository().getByChapter(chapter.id))
    onSaved?.()
  }

  const reflectionBlocks = chapter.reflections?.blocks || []

  const addReflectionBlock = async () => {
    if (!newReflTitle.trim() || !newReflText.trim()) return
    if (reflectionBlocks.length >= BOOK_PICK_MAX.reflection) return
    const now = Date.now()
    const nextBlock: ReflectionBlock = {
      id: generateUUIDv7(now),
      kind: 'custom',
      title: newReflTitle.trim().slice(0, LIMITS.REFLECTION_TITLE),
      text: newReflText.trim().slice(0, LIMITS.REFLECTION_TEXT),
      source: {
        date: todayLogicalDate,
        partId: 'custom',
        questionLabel: newReflTitle.trim(),
      },
      order: reflectionBlocks.length,
      createdAt: now,
      updatedAt: now,
    }
    const nextRefl = await new ChapterRepository().saveReflections(chapter.id, [
      ...reflectionBlocks,
      nextBlock,
    ])
    setChapter({ ...chapter, reflections: nextRefl })
    setNewReflTitle('')
    setNewReflText('')
    onSaved?.()
  }

  const removeReflectionBlock = async (id: string) => {
    const nextRefl = await new ChapterRepository().saveReflections(
      chapter.id,
      reflectionBlocks.filter((b) => b.id !== id)
    )
    setChapter({ ...chapter, reflections: nextRefl })
    onSaved?.()
  }

  const saveImmutableOpeningQuote = async () => {
    const clean = openingQuoteDraft.trim().slice(0, 200)
    const author = quoteName.trim() || storedUserName.trim()
    if (!clean || !author) return
    if (author !== storedUserName.trim()) {
      await saveAppSetting('userName', author)
      setStoredUserName(author)
    }
    const quote: ChapterQuote = {
      text: clean,
      name: author,
      date: todayLogicalDate,
    }
    await persistChapter({ ...chapter, openingQuote: quote })
    setOpeningQuoteDraft('')
  }

  const activePicks = picks.filter((p) => !p.deletedAt)
  const renderPickSummaryTab = (kind: 'highlights' | 'qotd' | 'charts' | 'insights' | 'photos') => {
    const typeKey =
      kind === 'highlights'
        ? 'highlight'
        : kind === 'insights'
          ? 'insight'
          : kind === 'charts'
            ? 'chart'
            : kind === 'photos'
              ? 'photo'
              : 'qotd'
    const sectionPicks = activePicks.filter((p) => p.type === typeKey)
    const max = BOOK_PICK_MAX[typeKey]

    return (
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-extrabold text-[var(--color-ink)]">
            {sectionPicks.length} / {max} selected
          </span>
          <button
            type="button"
            onClick={() => void handleAutofillSection(kind)}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[11px] font-bold text-[var(--color-accent)] hover:border-[var(--color-accent)]"
          >
            <Sparkles size={12} />
            <span>Autofill</span>
          </button>
        </div>

        <button
          type="button"
          onClick={() => setPickerKind(kind)}
          className="w-full p-3.5 rounded-2xl border-2 border-dashed border-[var(--color-accent)]/55 bg-[var(--color-bg)] hover:border-[var(--color-accent)] text-left flex items-center justify-between gap-2"
        >
          <div>
            <div className="text-xs font-bold text-[var(--color-ink)]">
              Choose {SECTION_LABELS[kind].toLowerCase()}
            </div>
            <div className="text-[11px] text-[var(--color-ink-soft)]">
              Browse chapter items & pick up to {max}
            </div>
          </div>
          <span className="text-xs font-extrabold text-[var(--color-accent)] shrink-0">
            Browse
          </span>
        </button>

        {sectionPicks.length === 0 ? (
          <p className="text-xs text-[var(--color-ink-soft)] py-2">
            Nothing chosen for this page yet.
          </p>
        ) : (
          <div className="space-y-2">
            {sectionPicks.map((pick) => {
              let label = String(pick.ref)
              let sub = ''
              if (typeKey === 'highlight') {
                const d = days.find((day) => day.date === String(pick.ref))
                label = d?.title ? `${formatDateForUser(pick.ref as string)} · ${d.title}` : formatDateForUser(String(pick.ref))
                sub = d?.highlights || ''
              } else if (typeKey === 'qotd') {
                const q = qotdEntries.find((entry) => entry.id === String(pick.ref))
                label = q?.promptText || 'QOTD'
                sub = q?.answer || ''
              } else if (typeKey === 'insight') {
                const ins = insights.find((entry) => entry.id === String(pick.ref))
                label = ins?.payload.headline || 'Pattern'
                sub = ins?.payload.facts[0] || ''
              } else if (typeKey === 'chart') {
                label =
                  typeof pick.ref === 'string'
                    ? pick.ref
                    : getChartSpecDisplayTitle(pick.ref as SavedChartSpec)
              } else if (typeKey === 'photo') {
                const photo = photos.find((p) => p.id === String(pick.ref))
                label = photo?.caption || 'Chapter photo'
              }

              return (
                <div
                  key={pick.id}
                  className="p-2.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] flex items-start justify-between gap-2"
                >
                  <div className="min-w-0">
                    <div className="text-xs font-bold text-[var(--color-ink)] truncate">{label}</div>
                    {sub && (
                      <p className="text-[11px] text-[var(--color-ink-soft)] line-clamp-2 mt-0.5">
                        {sub}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      const pickRepo = new BookPickRepository()
                      await pickRepo.removePick(pick.id)
                      setPicks(await pickRepo.getByChapter(chapter.id))
                      onSaved?.()
                    }}
                    aria-label="Remove item"
                    className="p-1 text-rose-600 hover:bg-rose-500/10 rounded shrink-0"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-5 bg-black/65 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Storybook builder"
        className="w-full max-w-md max-h-[92vh] bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] flex flex-col overflow-hidden shadow-2xl"
      >
        {/* Top Bar matching NightlyFormModal */}
        <header className="px-4 py-3 border-b-2 border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <BookMarked size={17} className="text-[var(--color-accent)] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-[var(--color-ink)] truncate">
                Build your storybook
              </h2>
              <p className="text-[10px] text-[var(--color-ink-soft)]">
                Step {step} of 2 · Autosaved
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <div className="inline-flex rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] p-0.5 text-[10px] font-bold">
              <button
                type="button"
                onClick={() => setStep(1)}
                className={`px-2 py-0.5 rounded-full ${
                  step === 1 ? 'bg-[var(--color-accent)] text-white' : 'text-[var(--color-ink-soft)]'
                }`}
              >
                Setup
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className={`px-2 py-0.5 rounded-full ${
                  step === 2 ? 'bg-[var(--color-accent)] text-white' : 'text-[var(--color-ink-soft)]'
                }`}
              >
                Pages
              </button>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close builder"
              className="p-1 rounded-full hover:bg-[var(--color-line)]/50 text-[var(--color-ink-soft)]"
            >
              <X size={18} />
            </button>
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {step === 1 ? (
            <>
              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[var(--color-ink)]">Title</label>
                <input
                  type="text"
                  maxLength={LIMITS.CHAPTER_NAME}
                  value={chapter.title || ''}
                  onChange={(e) => setChapter({ ...chapter, title: e.target.value })}
                  onBlur={() => void persistChapter(chapter)}
                  placeholder="Chapter title"
                  className="w-full px-3 py-2 rounded-xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[var(--color-ink)]">
                  Summary / Highlights note
                </label>
                <textarea
                  rows={3}
                  maxLength={LIMITS.CHAPTER_SUMMARY}
                  value={chapter.summary || ''}
                  onChange={(e) => setChapter({ ...chapter, summary: e.target.value })}
                  onBlur={() => void persistChapter(chapter)}
                  placeholder="A short note for the opening pages..."
                  className="w-full px-3 py-2 rounded-xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs text-[var(--color-ink)] resize-none"
                />
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[var(--color-ink)]">Character</label>
                <div className="grid grid-cols-2 gap-2">
                  {allCharacters.map((char) => {
                    const active = chapter.characterId === char.id
                    return (
                      <button
                        key={char.id}
                        type="button"
                        onClick={() => void persistChapter({ ...chapter, characterId: char.id })}
                        className={`p-2 rounded-xl border-2 text-left text-xs font-bold transition-colors ${
                          active
                            ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/8 text-[var(--color-ink)]'
                            : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                        }`}
                      >
                        {char.name}
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[var(--color-ink)]">
                  Book Theme
                </label>
                <div className="grid grid-cols-2 gap-2">
                  {allThemes.map((t) => {
                    const active = (chapter.bookThemeId || chapter.themeId) === t.id
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => void persistChapter({ ...chapter, bookThemeId: t.id })}
                        className={`p-2 rounded-xl border-2 flex items-center gap-2 text-xs font-bold ${
                          active
                            ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/8 text-[var(--color-ink)]'
                            : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                        }`}
                      >
                        <span
                          className="w-4 h-4 rounded-full border border-black/15 shrink-0"
                          style={{ backgroundColor: t.tokens.color.accent }}
                        />
                        <span className="truncate">{t.name}</span>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-[var(--color-ink)]">
                  Cover Image (optional)
                </label>
                {coverPhoto ? (
                  <div className="flex items-center gap-3 p-2.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)]">
                    <span className="text-xs font-semibold text-[var(--color-ink)] flex-1">
                      Cover image selected
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleRemoveCover()}
                      className="text-xs font-bold text-rose-600"
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <label className="w-full py-2 px-3 rounded-xl border-2 border-dashed border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink-soft)] flex items-center justify-center gap-1.5 cursor-pointer hover:border-[var(--color-accent)]">
                    <ImagePlus size={14} />
                    <span>Upload cover image</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={(e) => void handleCoverUpload(e)}
                      className="hidden"
                    />
                  </label>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--color-ink)]">Overview Stats</span>
                  <span className="text-[11px] font-bold text-[var(--color-accent)]">
                    {overviewStatKeys.length} / 6 chosen
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {BOOK_OVERVIEW_STAT_OPTIONS.map((opt) => {
                    const checked = overviewStatKeys.includes(opt.key)
                    const disabled = !checked && overviewStatKeys.length >= 6
                    return (
                      <button
                        key={opt.key}
                        type="button"
                        disabled={disabled}
                        onClick={() => void toggleOverviewStat(opt.key)}
                        className={`p-2 rounded-xl border-2 text-left text-[11px] font-semibold flex items-center justify-between gap-1.5 disabled:opacity-40 ${
                          checked
                            ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/8 text-[var(--color-ink)]'
                            : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                        }`}
                      >
                        <span className="truncate">{opt.label}</span>
                        {checked && <Check size={12} className="text-[var(--color-accent)] shrink-0" />}
                      </button>
                    )
                  })}
                </div>
              </div>
            </>
          ) : (
            <>
              {/* Horizontal Page Tabs */}
              <div className="space-y-2">
                <div
                  role="tablist"
                  aria-label="Storybook pages"
                  className="flex items-center gap-1.5 overflow-x-auto pb-1"
                >
                  {visibleTabs.map((section) => {
                    const active = currentTab === section
                    return (
                      <button
                        key={section}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => setActiveTab(section)}
                        className={`px-3 py-1.5 rounded-full text-xs font-bold shrink-0 transition-colors ${
                          active
                            ? 'bg-[var(--color-accent)] text-white'
                            : 'bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)]'
                        }`}
                      >
                        {SECTION_LABELS[section]}
                      </button>
                    )
                  })}

                  {deletedBodyPages.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setAddPageMenuOpen((prev) => !prev)}
                      className="px-2.5 py-1.5 rounded-full border border-dashed border-[var(--color-accent)] text-[11px] font-bold text-[var(--color-accent)] shrink-0 inline-flex items-center gap-1"
                    >
                      <Plus size={12} />
                      <span>Add page</span>
                    </button>
                  )}
                </div>

                {addPageMenuOpen && deletedBodyPages.length > 0 && (
                  <div className="p-2.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] flex flex-wrap gap-1.5">
                    {deletedBodyPages.map((section) => (
                      <button
                        key={section}
                        type="button"
                        onClick={() => void addBackTab(section)}
                        className="px-2.5 py-1 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[11px] font-semibold hover:border-[var(--color-accent)]"
                      >
                        + {SECTION_LABELS[section]}
                      </button>
                    ))}
                  </div>
                )}

                {currentTab !== 'back_cover' && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)] text-[11px]">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        disabled={activeBodyPages.indexOf(currentTab) <= 0}
                        onClick={() => void moveTab(currentTab, -1)}
                        aria-label="Move page left"
                        className="p-1 rounded hover:bg-[var(--color-surface)] disabled:opacity-30"
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <button
                        type="button"
                        disabled={activeBodyPages.indexOf(currentTab) >= activeBodyPages.length - 1}
                        onClick={() => void moveTab(currentTab, 1)}
                        aria-label="Move page right"
                        className="p-1 rounded hover:bg-[var(--color-surface)] disabled:opacity-30"
                      >
                        <ChevronRight size={14} />
                      </button>
                      <span className="font-semibold text-[var(--color-ink-soft)]">Reorder</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteTab(currentTab)}
                      className="inline-flex items-center gap-1 text-rose-600 font-bold"
                    >
                      <Trash2 size={12} />
                      <span>Remove page</span>
                    </button>
                  </div>
                )}
              </div>

              {/* Active Page Body */}
              {(currentTab === 'highlights' ||
                currentTab === 'qotd' ||
                currentTab === 'charts' ||
                currentTab === 'insights' ||
                currentTab === 'photos') &&
                renderPickSummaryTab(currentTab)}

              {currentTab === 'reflections' && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span>Reflection blocks</span>
                    <span className="text-[var(--color-accent)]">
                      {reflectionBlocks.length} / {BOOK_PICK_MAX.reflection}
                    </span>
                  </div>
                  {reflectionBlocks.length > BOOK_PICK_MAX.reflection && (
                    <p className="text-[11px] font-semibold text-amber-700 bg-amber-50 p-2.5 rounded-xl border border-amber-200">
                      This chapter has more than {BOOK_PICK_MAX.reflection} reflections from an earlier version. Remove extras down to {BOOK_PICK_MAX.reflection}.
                    </p>
                  )}

                  <div className="flex flex-wrap gap-1.5">
                    {REFLECTION_PRESETS.map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setNewReflTitle(preset)}
                        className="px-2.5 py-1 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[11px] font-semibold"
                      >
                        {preset}
                      </button>
                    ))}
                  </div>

                  <div className="p-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] space-y-2">
                    <input
                      type="text"
                      maxLength={LIMITS.REFLECTION_TITLE}
                      value={newReflTitle}
                      onChange={(e) => setNewReflTitle(e.target.value)}
                      placeholder="Block title..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-semibold"
                    />
                    <textarea
                      rows={2}
                      maxLength={LIMITS.REFLECTION_TEXT}
                      value={newReflText}
                      onChange={(e) => setNewReflText(e.target.value)}
                      placeholder="Write reflection..."
                      className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs resize-none"
                    />
                    <button
                      type="button"
                      disabled={
                        reflectionBlocks.length >= BOOK_PICK_MAX.reflection ||
                        !newReflTitle.trim() ||
                        !newReflText.trim()
                      }
                      onClick={() => void addReflectionBlock()}
                      className="w-full py-2 rounded-full bg-[var(--color-accent)] text-white text-xs font-bold disabled:opacity-40"
                    >
                      Add block
                    </button>
                  </div>

                  <div className="space-y-2">
                    {reflectionBlocks.map((block) => {
                      const d = block.source?.date
                        ? formatDateForUser(block.source.date, { includeYear: false })
                        : formatDateForUser(
                            formatDate(new Date(block.createdAt)),
                            { includeYear: false }
                          )
                      return (
                        <div
                          key={block.id}
                          className="p-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] space-y-1"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0 flex items-baseline gap-1.5">
                              <span className="text-xs font-bold text-[var(--color-ink)] truncate">
                                {block.title}
                              </span>
                              <span className="text-[10px] text-[var(--color-ink-soft)] shrink-0">
                                {d}
                              </span>
                            </div>
                            <button
                              type="button"
                              onClick={() => void removeReflectionBlock(block.id)}
                              className="p-1 text-rose-600 shrink-0"
                              aria-label="Delete reflection"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                          <p className="text-[11px] text-[var(--color-ink-soft)] whitespace-pre-wrap">
                            {block.text}
                          </p>
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {(currentTab === 'day_strip' ||
                currentTab === 'day_lines' ||
                currentTab === 'form_diff') && (
                <div className="p-4 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] space-y-1.5">
                  <h4 className="text-xs font-extrabold text-[var(--color-ink)]">
                    {SECTION_LABELS[currentTab]} (Automatic page)
                  </h4>
                  <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
                    {currentTab === 'day_strip'
                      ? 'Automatically displays your enabled day identifiers (word, colour swatch, or sticker) for every logged day in the chapter.'
                      : currentTab === 'day_lines'
                        ? 'Automatically plots your daily time-range sessions across each day of the chapter.'
                        : 'Automatically compares your nightly form at the start of this chapter with its end—or summarizes your whole form on your first chapter.'}
                  </p>
                </div>
              )}

              {currentTab === 'best_worst' && (
                <div className="p-4 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] space-y-3">
                  <h4 className="text-xs font-extrabold text-[var(--color-ink)]">
                    Best vs worst days (Automatic 2-page visual)
                  </h4>
                  <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
                    Draws a continuous snake timeline across a 2-page spread with up to 4 best days (Great, then Good) and 4 worst days (Awful, then Low). Neutral days are excluded, and the page hides if fewer than 4 non-neutral days exist.
                  </p>
                  {canChooseBestWorst ? (
                    <button
                      type="button"
                      onClick={() => setPickerKind('best_worst')}
                      className="w-full py-2 rounded-full bg-[var(--color-accent)] text-white text-xs font-bold"
                    >
                      Choose days
                    </button>
                  ) : (
                    <p className="text-[11px] text-[var(--color-ink-soft)]">
                      Manual day selection opens during the final 2 days and closing ceremony.
                    </p>
                  )}
                </div>
              )}

              {currentTab === 'back_cover' && (
                <div className="space-y-3">
                  <div className="p-3.5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] space-y-2">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] block">
                      Opening line
                    </span>
                    {chapter.openingQuote ? (
                      <blockquote className="space-y-1">
                        <p className="text-xs italic text-[var(--color-ink)]">
                          &ldquo;{chapter.openingQuote.text}&rdquo;
                        </p>
                        <footer className="text-[10px] text-[var(--color-ink-soft)]">
                          — {chapter.openingQuote.name},{' '}
                          {formatDateForUser(chapter.openingQuote.date, { includeYear: false })} (locked)
                        </footer>
                      </blockquote>
                    ) : (
                      <div className="space-y-2">
                        <p className="text-[11px] text-[var(--color-ink-soft)]">
                          Write one line about what you expect from this chapter. It cannot be edited after saving.
                        </p>
                        {!storedUserName.trim() && (
                          <input
                            type="text"
                            maxLength={40}
                            value={quoteName}
                            onChange={(e) => setQuoteName(e.target.value)}
                            placeholder="Your name for quote attribution..."
                            className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs"
                          />
                        )}
                        <input
                          type="text"
                          maxLength={200}
                          value={openingQuoteDraft}
                          onChange={(e) => setOpeningQuoteDraft(e.target.value)}
                          placeholder="One line (up to 200 chars)..."
                          className="w-full px-2.5 py-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs"
                        />
                        <button
                          type="button"
                          disabled={
                            !openingQuoteDraft.trim() ||
                            !(quoteName.trim() || storedUserName.trim())
                          }
                          onClick={() => void saveImmutableOpeningQuote()}
                          className="px-3 py-1.5 rounded-full bg-[var(--color-accent)] text-white text-xs font-bold disabled:opacity-40"
                        >
                          Save opening line
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="p-3.5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] space-y-1">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] block">
                      Closing line
                    </span>
                    {chapter.closingQuote ? (
                      <p className="text-xs italic text-[var(--color-ink)]">
                        &ldquo;{chapter.closingQuote.text}&rdquo; — {chapter.closingQuote.name}
                      </p>
                    ) : (
                      <p className="text-[11px] text-[var(--color-ink-soft)]">
                        You&apos;ll write your closing line at the end of the Closing Ceremony.
                      </p>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Bottom CTA */}
        <footer className="px-4 py-3 border-t-2 border-[var(--color-line)] bg-[var(--color-bg)] flex items-center gap-2 shrink-0">
          {step === 1 ? (
            <button
              type="button"
              onClick={() => {
                void persistChapter(chapter)
                setStep(2)
              }}
              className="w-full py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-white font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95"
            >
              <span>Continue to book</span>
              <ArrowRight size={14} />
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-4 py-2.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] inline-flex items-center gap-1"
              >
                <ArrowLeft size={13} />
                <span>Setup</span>
              </button>
              <button
                type="button"
                onClick={onClose}
                className="flex-1 py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-ink)] text-white font-bold text-xs active:scale-95"
              >
                Done
              </button>
            </>
          )}
        </footer>
      </div>

      {pickerKind && (
        <StorybookPickModal
          isOpen={true}
          kind={pickerKind}
          chapter={chapter}
          days={days}
          qotdEntries={qotdEntries}
          insights={insights}
          savedCharts={savedCharts}
          picks={picks}
          photos={photos}
          onPicksChanged={async () => {
            setPicks(await new BookPickRepository().getByChapter(chapter.id))
            onSaved?.()
          }}
          onChapterUpdated={persistChapter}
          onPhotosChanged={async () => {
            setPhotos(await new ChapterRepository().getChapterPhotos(chapter.id))
            onSaved?.()
          }}
          onClose={() => setPickerKind(null)}
        />
      )}
    </div>
  )
}
