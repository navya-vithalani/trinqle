import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core'
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  sortableKeyboardCoordinates,
  verticalListSortingStrategy,
  useSortable,
} from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { MarkdownText } from '../reading/MarkdownText'
import {
  ArrowLeft,
  ArrowRight,
  BookMarked,
  Check,
  ChevronLeft,
  ChevronRight,
  GripVertical,
  ImagePlus,
  Palette,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react'
import {
  getAllCharacters,
  getCharacter,
  getCharacterOfTheMonth,
} from '../../characters/registry'
import { getAllThemes, getTheme } from '../../themes/registry'
import { compressPhoto } from '../../core/photoCompression'
import {
  BOOK_PICK_MAX,
  computeAutofillBookPicks,
  getChartSpecDisplayTitle,
  matchesBookPickRef,
  toggleBookPick,
} from '../../core/book'
import { generateUUIDv7 } from '../../core/ids'
import { LIMITS } from '../../core/limits'
import { formatDate } from '../../core/logicalDay'
import { formatDateForUser } from '../../core/settings'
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
  type BookPick,
  type BookSectionKind,
  type Chapter,
  type ChapterPhoto,
  type Day,
  type Insight,
  type QotdEntry,
  type ReflectionBlock,
  type SavedChart,
  type SavedChartSpec,
} from '../../data/types'
import { StorybookPickModal, type StorybookPickerKind } from './StorybookPickModal'
import { useBackLayer } from '../hooks/useBackLayer'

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
  targets: 'Target completion',
  insights: 'Insights',
  best_worst: 'Best vs worst',
  form_diff: 'Form then vs now',
  back_cover: 'Back cover',
}

const ALL_DELETABLE_BODY_SECTIONS: BookSectionKind[] = DEFAULT_CHAPTER_BOOK_PAGE_LIST.filter(
  (s) => s !== 'cover' && s !== 'overview' && s !== 'back_cover'
)

const REFLECTION_PRESETS = ['Long-term goal', 'Philosophy', 'What I learned']

interface SortablePageTabProps {
  section: BookSectionKind
  label: string
  active: boolean
  onSelect: () => void
}

const SortablePageTab: React.FC<SortablePageTabProps> = ({
  section,
  label,
  active,
  onSelect,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: section,
  })
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1,
    zIndex: isDragging ? 10 : undefined,
  }

  return (
    <button
      ref={setNodeRef}
      style={style}
      type="button"
      aria-selected={active}
      onClick={onSelect}
      onContextMenu={(e) => e.preventDefault()}
      {...attributes}
      {...listeners}
      role="tab"
      className={`touch-manipulation px-3 py-1.5 rounded-full text-xs font-bold shrink-0 transition-colors select-none cursor-grab active:cursor-grabbing ${
        isDragging ? 'opacity-40 scale-105 shadow-md ring-2 ring-[var(--color-accent)]/40' : ''
      } ${
        active
          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
          : 'bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)]'
      }`}
    >
      {label}
    </button>
  )
}

interface SortableTocRowProps {
  section: BookSectionKind
  label: string
  orderNumber: number
  onRemove: () => void
  onOpenSection: () => void
}

const SortableTocRow: React.FC<SortableTocRowProps> = ({
  section,
  label,
  orderNumber,
  onRemove,
  onOpenSection,
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: `toc:${section}`,
  })
  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.45 : 1,
    zIndex: isDragging ? 10 : undefined,
  }
  return (
    <div
      ref={setNodeRef}
      style={style}
      onContextMenu={(e) => e.preventDefault()}
      {...listeners}
      className={`flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] select-none touch-manipulation ${
        isDragging ? 'shadow-md ring-2 ring-[var(--color-accent)]/40' : ''
      }`}
    >
      <button
        type="button"
        data-icon-id="builder_reorder"
        aria-label={getIconAriaLabel('builder_reorder', { subject: label })}
        {...attributes}
        className="p-1.5 -ml-0.5 text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] touch-none cursor-grab active:cursor-grabbing shrink-0"
      >
        <GripVertical size={14} />
      </button>

      <button
        type="button"
        onClick={onOpenSection}
        className="flex-1 min-w-0 text-left flex items-center gap-2 text-xs font-semibold text-[var(--color-ink)] hover:text-[var(--color-accent)]"
      >
        <span className="text-[10px] font-bold text-[var(--color-ink-soft)] w-4">{orderNumber}.</span>
        <span className="break-words">{label}</span>
      </button>

      <button
        type="button"
        data-icon-id="builder_remove_page"
        onPointerDown={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onClick={onRemove}
        aria-label={`Remove ${label} from TOC`}
        className="p-1 rounded text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10 shrink-0"
      >
        <Trash2 size={13} />
      </button>
    </div>
  )
}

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
  const [step, setStep] = useState<1 | 2>(initialStep)
  const [discardPromptOpen, setDiscardPromptOpen] = useState(false)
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
  const [themePickerOpen, setThemePickerOpen] = useState(false)
  const [draftThemeId, setDraftThemeId] = useState('warm-paper')
  const [charPickerOpen, setCharPickerOpen] = useState(false)
  const [draftCharId, setDraftCharId] = useState('fox')

  const [newReflTitle, setNewReflTitle] = useState('')
  const [newReflText, setNewReflText] = useState('')
  const [activeDragSection, setActiveDragSection] = useState<BookSectionKind | null>(null)

  const hasUnsubmittedReflection = Boolean(newReflTitle.trim() || newReflText.trim())
  useBackLayer(
    isOpen,
    () => {
      if (hasUnsubmittedReflection) {
        setDiscardPromptOpen(true)
      } else {
        onClose()
      }
    },
    { scrollLock: true }
  )
  useBackLayer(pickerKind !== null, () => setPickerKind(null), { scrollLock: true })
  useBackLayer(themePickerOpen, () => setThemePickerOpen(false), { scrollLock: true })
  useBackLayer(charPickerOpen, () => setCharPickerOpen(false), { scrollLock: true })
  useBackLayer(discardPromptOpen, () => setDiscardPromptOpen(false), { scrollLock: true })

  const allThemes = useMemo(() => getAllThemes(), [])
  const allCharacters = useMemo(() => getAllCharacters(), [])
  const featuredCharId = useMemo(() => getCharacterOfTheMonth().id, [])

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  )

  const loadAll = useCallback(async () => {
    if (!isOpen || !chapterId) return
    try {
      const chapterRepo = new ChapterRepository()
      const [ch, allDays, allQotd, allCharts, chPicks, chPhotos, runs] = await Promise.all([
        chapterRepo.getChapterById(chapterId),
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
    } catch (err) {
      console.error('Failed to load Storybook builder state:', err)
    }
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
  const visibleTabs: BookSectionKind[] = activeBodyPages
  const currentTab: BookSectionKind = visibleTabs.includes(activeTab)
    ? activeTab
    : visibleTabs[0] || 'highlights'
  const deletedBodyPages = ALL_DELETABLE_BODY_SECTIONS.filter(
    (section) => !activeBodyPages.includes(section)
  )
  const activeBookTheme = getTheme(chapter.bookThemeId || chapter.themeId)
  const activeChar = getCharacter(chapter.characterId)

  const handlePageDragStart = (event: DragStartEvent) => {
    const clean = String(event.active.id).replace(/^toc:/, '') as BookSectionKind
    if (clean in SECTION_LABELS) {
      setActiveDragSection(clean)
    }
  }

  const handlePageDragEnd = async (event: DragEndEvent) => {
    setActiveDragSection(null)
    const { active, over } = event
    if (!over || active.id === over.id) return
    const stripPrefix = (raw: unknown) => String(raw).replace(/^toc:/, '') as BookSectionKind
    const oldIndex = activeBodyPages.indexOf(stripPrefix(active.id))
    const newIndex = activeBodyPages.indexOf(stripPrefix(over.id))
    if (oldIndex < 0 || newIndex < 0) return
    const reordered = arrayMove(activeBodyPages, oldIndex, newIndex)
    const updatedChapter: Chapter = {
      ...chapter,
      bookPageList: ['cover', 'overview', ...reordered, 'back_cover'],
    }
    setChapter(updatedChapter)
    await persistChapter(updatedChapter)
  }

  const coverPhoto = photos.find((p) => !p.deletedAt && p.isCover)
  const canChooseBestWorst = daysRemaining <= 2 || inCeremony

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
    if (nextBody[0]) setActiveTab(nextBody[0])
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
                    data-icon-id="builder_remove_page"
                    onClick={async () => {
                      const pickRepo = new BookPickRepository()
                      await pickRepo.removePick(pick.id)
                      setPicks(await pickRepo.getByChapter(chapter.id))
                      onSaved?.()
                    }}
                    aria-label={getIconAriaLabel('builder_remove_page', { subject: label })}
                    className="p-1 text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10 rounded shrink-0"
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
                  step === 1 ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]' : 'text-[var(--color-ink-soft)]'
                }`}
              >
                Setup
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className={`px-2 py-0.5 rounded-full ${
                  step === 2 ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]' : 'text-[var(--color-ink-soft)]'
                }`}
              >
                Pages
              </button>
            </div>
            <button
              type="button"
              data-icon-id="modal_close"
              onClick={onClose}
              aria-label={getIconAriaLabel('modal_close', { subject: 'builder' })}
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
                <label className="block text-xs font-bold text-[var(--color-ink)]">
                  Book Theme &amp; Companion
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    aria-label={`Change book theme (${activeBookTheme.name})`}
                    onClick={() => {
                      setDraftThemeId(activeBookTheme.id)
                      setThemePickerOpen(true)
                    }}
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
                      <span className="text-xs font-bold block truncate">{activeBookTheme.name}</span>
                    </div>
                  </button>

                  <button
                    type="button"
                    aria-label={`Change companion (${activeChar.name})`}
                    onClick={() => {
                      setDraftCharId(activeChar.id)
                      setCharPickerOpen(true)
                    }}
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
                        <span className="text-xs font-bold text-[var(--color-ink)] block truncate">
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
                      className="text-xs font-bold text-[var(--color-danger)]"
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

              <div className="space-y-2" aria-label="Table of Contents editor">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-[var(--color-ink)]">
                    Table of Contents
                  </span>
                  <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                    Hold &amp; drag to reorder ({activeBodyPages.length} sections)
                  </span>
                </div>

                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragStart={handlePageDragStart}
                  onDragEnd={(event) => void handlePageDragEnd(event)}
                  onDragCancel={() => setActiveDragSection(null)}
                >
                  <SortableContext
                    items={activeBodyPages.map((s) => `toc:${s}`)}
                    strategy={verticalListSortingStrategy}
                  >
                    <div className="space-y-1.5">
                      {activeBodyPages.map((section, idx) => (
                        <SortableTocRow
                          key={section}
                          section={section}
                          label={SECTION_LABELS[section]}
                          orderNumber={idx + 1}
                          onRemove={() => void deleteTab(section)}
                          onOpenSection={() => {
                            setActiveTab(section)
                            setStep(2)
                          }}
                        />
                      ))}
                    </div>
                  </SortableContext>
                  <DragOverlay>
                    {activeDragSection && (
                      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold shadow-lg pointer-events-none">
                        <GripVertical size={13} />
                        <span>{SECTION_LABELS[activeDragSection]}</span>
                      </div>
                    )}
                  </DragOverlay>
                </DndContext>

                {deletedBodyPages.length > 0 && (
                  <div className="pt-1 space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] block">
                      Add removed sections
                    </span>
                    <div className="flex flex-wrap gap-1.5">
                      {deletedBodyPages.map((section) => (
                        <button
                          key={section}
                          type="button"
                          onClick={() => void addBackTab(section)}
                          className="px-2.5 py-1 rounded-full bg-[var(--color-bg)] border border-dashed border-[var(--color-accent)] text-[11px] font-semibold text-[var(--color-accent)]"
                        >
                          + {SECTION_LABELS[section]}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              {/* Horizontal Page Tabs (long-press to drag-reorder) */}
              <div className="space-y-2">
                <DndContext
                  sensors={sensors}
                  collisionDetection={closestCenter}
                  onDragStart={handlePageDragStart}
                  onDragEnd={(event) => void handlePageDragEnd(event)}
                  onDragCancel={() => setActiveDragSection(null)}
                >
                  <div
                    role="tablist"
                    aria-label="Storybook pages"
                    className="flex items-center gap-1.5 overflow-x-auto pb-1"
                  >
                    <SortableContext items={visibleTabs} strategy={horizontalListSortingStrategy}>
                      {visibleTabs.map((section) => (
                        <SortablePageTab
                          key={section}
                          section={section}
                          label={SECTION_LABELS[section]}
                          active={currentTab === section}
                          onSelect={() => setActiveTab(section)}
                        />
                      ))}
                    </SortableContext>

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
                  <DragOverlay>
                    {activeDragSection && (
                      <span className="px-3 py-1.5 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold shadow-lg pointer-events-none">
                        {SECTION_LABELS[activeDragSection]}
                      </span>
                    )}
                  </DragOverlay>
                </DndContext>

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

                {visibleTabs.length > 0 && (
                  <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)] text-[11px]">
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        data-icon-id="builder_move_step"
                        disabled={activeBodyPages.indexOf(currentTab) <= 0}
                        onClick={() => void moveTab(currentTab, -1)}
                        aria-label="Move page left"
                        className="p-1 rounded hover:bg-[var(--color-surface)] disabled:opacity-30"
                      >
                        <ChevronLeft size={14} />
                      </button>
                      <button
                        type="button"
                        data-icon-id="builder_move_step"
                        disabled={activeBodyPages.indexOf(currentTab) >= activeBodyPages.length - 1}
                        onClick={() => void moveTab(currentTab, 1)}
                        aria-label="Move page right"
                        className="p-1 rounded hover:bg-[var(--color-surface)] disabled:opacity-30"
                      >
                        <ChevronRight size={14} />
                      </button>
                      <span className="font-semibold text-[var(--color-ink-soft)]">
                        Hold &amp; drag tabs to reorder
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void deleteTab(currentTab)}
                      className="inline-flex items-center gap-1 text-[var(--color-danger)] font-bold"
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
                    <p className="text-[11px] font-semibold text-[var(--color-warn)] bg-[var(--color-warn)]/15 p-2.5 rounded-xl border border-[var(--color-warn)]/40">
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
                      className="w-full py-2 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold disabled:opacity-40"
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
                              <span className="text-xs font-bold text-[var(--color-ink)] break-words">
                                {block.title}
                              </span>
                              <span className="text-[10px] text-[var(--color-ink-soft)] shrink-0">
                                {d}
                              </span>
                            </div>
                            <button
                              type="button"
                              data-icon-id="builder_remove_page"
                              onClick={() => void removeReflectionBlock(block.id)}
                              className="p-1 text-[var(--color-danger)] shrink-0"
                              aria-label="Delete reflection"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                          <MarkdownText
                            text={block.text}
                            className="text-[11px] text-[var(--color-ink-soft)] break-words space-y-1"
                          />
                        </div>
                      )
                    })}
                  </div>
                </div>
              )}

              {(currentTab === 'day_strip' ||
                currentTab === 'day_lines' ||
                currentTab === 'targets' ||
                currentTab === 'form_diff') && (
                <div className="p-4 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] space-y-1.5">
                  <h4 className="text-xs font-extrabold text-[var(--color-ink)]">
                    {SECTION_LABELS[currentTab]} (Automatic page)
                  </h4>
                  <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
                    {currentTab === 'day_strip'
                      ? 'Automatically displays your enabled day identifiers (word, colour swatch, or sticker) for every logged day in the chapter.'
                      : currentTab === 'day_lines'
                        ? 'Automatically plots each day as one unified colour-coded 24h timeline labelled by question.'
                        : currentTab === 'targets'
                          ? 'Automatically summarizes hit rates across every form part configured with a calm target.'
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
                      className="w-full py-2 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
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

              {visibleTabs.length === 0 && (
                <div className="p-4 rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-bg)] text-center text-xs text-[var(--color-ink-soft)]">
                  All body pages have been removed. Use <strong>Add page</strong> above to add sections back.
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
              className="w-full py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] font-bold text-xs flex items-center justify-center gap-1.5 active:scale-95"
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
                className="flex-1 py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-ink)] text-[var(--color-on-ink,white)] font-bold text-xs active:scale-95"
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

      {themePickerOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Choose Book Theme"
        >
          <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col max-h-[82vh] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)]">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">Choose Book Theme</h3>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close', { subject: 'book theme picker' })}
                onClick={() => setThemePickerOpen(false)}
                className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-surface)]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 grid grid-cols-2 gap-2.5 overflow-y-auto">
              {allThemes.map((t) => {
                const isSelected = draftThemeId === t.id
                const { bg, surface, ink, accent, accent2, line } = t.tokens.color
                return (
                  <button
                    key={t.id}
                    type="button"
                    aria-pressed={isSelected}
                    onClick={() => setDraftThemeId(t.id)}
                    className={`p-2.5 rounded-[var(--radius-m)] border-2 text-left transition-all flex flex-col gap-2 active:scale-[0.98] ${
                      isSelected
                        ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/25'
                        : 'border-[var(--color-line)]'
                    }`}
                    style={{ backgroundColor: surface, color: ink }}
                  >
                    <div className="flex items-center justify-between gap-1">
                      <span className="text-xs font-bold truncate">{t.name}</span>
                      {isSelected && (
                        <span
                          className="w-4 h-4 rounded-full flex items-center justify-center shrink-0"
                          style={{ backgroundColor: accent, color: t.tokens.color.onAccent }}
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
                onClick={() => setThemePickerOpen(false)}
                className="flex-1 py-2.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void persistChapter({ ...chapter, bookThemeId: draftThemeId })
                  setThemePickerOpen(false)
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

      {charPickerOpen && (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Choose Companion"
        >
          <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col max-h-[82vh] overflow-hidden">
            <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)]">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">Choose Companion</h3>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close', { subject: 'companion picker' })}
                onClick={() => setCharPickerOpen(false)}
                className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-surface)]"
              >
                <X size={18} />
              </button>
            </div>

            <div className="p-4 grid grid-cols-3 gap-2.5 overflow-y-auto">
              {allCharacters.map((char) => {
                const isSelected = draftCharId === char.id
                const isFeatured = featuredCharId === char.id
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
                      <span className="absolute -top-1.5 -right-1 px-1.5 py-0.2 rounded-full bg-[var(--color-warn)] text-[var(--color-on-accent,white)] text-[8px] font-extrabold uppercase tracking-tight shadow-xs">
                        Featured
                      </span>
                    )}
                    {char.hasMultiView && (
                      <span className="absolute -top-1.5 -left-1 px-1.5 py-0.2 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[8px] font-extrabold uppercase tracking-tight shadow-xs">
                        2 Views
                      </span>
                    )}
                    <img src={char.svg} alt={char.name} className="w-12 h-12 object-contain mb-1.5" />
                    <span className="text-xs font-semibold text-[var(--color-ink)] text-center line-clamp-1">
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
                onClick={() => setCharPickerOpen(false)}
                className="flex-1 py-2.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  void persistChapter({ ...chapter, characterId: draftCharId })
                  setCharPickerOpen(false)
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
      {discardPromptOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center p-4 bg-black/55 backdrop-blur-xs"
          role="alertdialog"
          aria-modal="true"
          aria-label="Discard changes?"
        >
          <div className="w-full max-w-xs bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] p-4 space-y-3 shadow-xl">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Discard changes?</h3>
            <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
              You have an unadded reflection note. Leaving now will discard that text.
            </p>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setDiscardPromptOpen(false)}
                className="flex-1 py-2 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
              >
                Stay
              </button>
              <button
                type="button"
                onClick={() => {
                  setDiscardPromptOpen(false)
                  setNewReflTitle('')
                  setNewReflText('')
                  onClose()
                }}
                className="flex-1 py-2 rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-accent,white)] text-xs font-bold"
              >
                Discard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
