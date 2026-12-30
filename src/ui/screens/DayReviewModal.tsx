import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Bookmark,
  BookOpen,
  Check,
  Edit2,
  FileText,
  GitBranch,
  Inbox,
  Palette,
  Plus,
  RotateCcw,
  Smile,
  Sparkles,
  Trash2,
  Type,
  X,
} from 'lucide-react'
import {
  AnswerRepository,
  CaptureRepository,
  ChapterRepository,
  DayRepository,
  DraftRepository,
  EntryRepository,
  LibraryRepository,
  SettingsRepository,
  SpanRepository,
  StudioRepository,
} from '../../data/repositories'
import {
  WORDS_LIBRARY_ID,
  type Answer,
  type AnswerValue,
  type Capture,
  type CaptureLink,
  type Day,
  type DayRating,
  type Entry,
  type EntryDraftPayload,
  type Item,
  type Jar,
  type JarFormDraft,
  type Library,
  type MediaAnswerValue,
  type Qubit,
  resolveYesNoDefaultBoolean,
  type Span,
  type Trinket,
} from '../../data/types'
import { AnswerMediaPreview } from '../components/AnswerMediaPreview'
import { TaggedText } from '../tagging/TaggedText'
import { buildRenderUnderlines } from '../tagging/tagHighlightHelper'
import { formatAnswerPreview } from '../../core/answerPreview'
import { runNativeAutoBackup } from '../../core/native/autoBackup'
import { DAY_RATING_LABELS, getColorSwatch } from '../../core/colors'
import { getEntryDisplayLabel } from '../../core/entryDisplay'
import { resolveChoiceSelection } from '../../core/choice'
import { buildDayHighlightSentence } from '../../core/highlights'
import { isQubitVisible, isTrinketVisible, type ShowWhenContext } from '../../core/showWhen'
import { isActiveOnDate } from '../../core/effectiveDating'
import {
  deriveTimeValue,
  getDateTimeLogicalOffsetMinutes,
  type TimeValue,
} from '../../core/timeValue'
import { BUILTIN_STICKERS, loadCustomStickerItems, RATING_FACE_STICKERS, type StickerItem } from '../../core/stickers'
import { formatDateForUser } from '../../core/settings'
import { getLocalTimeZone } from '../../core/logicalDay'
import { LIMITS } from '../../core/limits'
import { isAnswerMissingForQubit } from '../../core/entryValidation'
import { resolveStudioIconComponent } from '../../core/questionIcons'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import { useVisualViewportInset } from '../hooks/useVisualViewportInset'
import { StickerPickerModal } from '../dialogs/StickerPickerModal'
import {
  DayColourPickerModal,
  UnsavedDayReviewDialog,
  WordOfDayPickerModal,
} from './DayReviewIdentifierModals'
import type { OpenEntryFromCaptureRequest } from '../inbox/CaptureStructuringScreen'

const FACE_ICON_URLS = Object.fromEntries(
  RATING_FACE_STICKERS.map((f) => [f.rating, f.url])
) as Record<DayRating, string>

const PROGRESS_STEPS = [
  { stepNum: 1, label: '1. Inbox' },
  { stepNum: 2, label: '2. Entries' },
  { stepNum: 3, label: '3. Unlogged' },
  { stepNum: 4, label: '4. Overview' },
] as const

interface DayReviewModalProps {
  isOpen: boolean
  date: string
  todayLogicalDate: string
  readOnly?: boolean
  initialStep?: number
  refreshKey?: number
  showWhenCtx: ShowWhenContext
  onClose: () => void
  onSaved?: (msg: string) => void
  onOpenEntry: (req: OpenEntryFromCaptureRequest & { resumeDraft?: EntryDraftPayload }) => void
  onOpenCapture: (captureId: string) => void
  onOpenJar?: (jarId: string, date: string) => void
}

function formatReadableValue(
  qubit: Qubit,
  val: AnswerValue | undefined,
  itemsById: Map<string, Item>,
  timeFormat: '12h' | '24h',
  isSaved: boolean
): { text: string; isDefaultValue?: boolean; isDefaultNo?: boolean; isDefaultYes?: boolean } {
  return formatAnswerPreview({
    qubit,
    value: val,
    itemsById,
    timeFormat,
    isSaved,
  })
}

export const DayReviewModal: React.FC<DayReviewModalProps> = ({
  isOpen,
  date,
  todayLogicalDate,
  readOnly = false,
  initialStep,
  refreshKey = 0,
  showWhenCtx,
  onClose,
  onSaved,
  onOpenEntry,
  onOpenCapture,
  onOpenJar,
}) => {
  const [timeFormat] = useSetting('timeFormat')
  const [dayIdentifiers] = useSetting('dayIdentifiers')
  const [dayStartsAt] = useSetting('dayStartsAt')
  const { maxModalHeight } = useVisualViewportInset(isOpen)

  const [step, setStep] = useState<number>(initialStep ?? (readOnly ? 4 : 0))
  const [dayTitle, setDayTitle] = useState('')
  const [dayRating, setDayRating] = useState<DayRating | undefined>(undefined)
  const [stickerId, setStickerId] = useState<string | undefined>(undefined)
  const [wordItemId, setWordItemId] = useState<string>('')
  const [colorKey, setColorKey] = useState<Day['colorKey']>(undefined)
  const [customHighlight, setCustomHighlight] = useState<string | undefined>(undefined)
  const [editingHighlight, setEditingHighlight] = useState(false)
  const [existingDay, setExistingDay] = useState<Day | null>(null)
  const [chapterId, setChapterId] = useState<string | undefined>(undefined)

  const [jars, setJars] = useState<Jar[]>([])
  const [trinkets, setTrinkets] = useState<Trinket[]>([])
  const [qubits, setQubits] = useState<Qubit[]>([])
  const [entries, setEntries] = useState<Entry[]>([])
  const [answers, setAnswers] = useState<Answer[]>([])
  const [captures, setCaptures] = useState<Capture[]>([])
  const [captureLinks, setCaptureLinks] = useState<CaptureLink[]>([])
  const [entryDrafts, setEntryDrafts] = useState<EntryDraftPayload[]>([])
  const [jarDrafts, setJarDrafts] = useState<JarFormDraft[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [libraries, setLibraries] = useState<Library[]>([])
  const [spans, setSpans] = useState<Span[]>([])
  const [allStickers, setAllStickers] = useState<StickerItem[]>(BUILTIN_STICKERS)

  const [stickerPickerOpen, setStickerPickerOpen] = useState(false)
  const [wordModalOpen, setWordModalOpen] = useState(false)
  const [colourModalOpen, setColourModalOpen] = useState(false)
  const [wordSearch, setWordSearch] = useState('')
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [discardConfirmOpen, setDiscardConfirmOpen] = useState(false)
  const loadedHighlightDateRef = React.useRef<string>('')
  const highlightEditedInSessionRef = React.useRef(false)
  const titleEditedInSessionRef = React.useRef(false)
  const draftTimerRef = React.useRef<number | null>(null)
  const draftKey = `day_review_draft_${date}`

  const clearDayReviewDraft = useCallback(async () => {
    if (draftTimerRef.current !== null) {
      window.clearTimeout(draftTimerRef.current)
      draftTimerRef.current = null
    }
    titleEditedInSessionRef.current = false
    highlightEditedInSessionRef.current = false
    await new SettingsRepository().setSetting(draftKey, null).catch(() => {})
  }, [draftKey])

  const isHeaderDirty =
    !readOnly &&
    (dayTitle !== (existingDay?.title ?? '') ||
      dayRating !== existingDay?.dayRating ||
      stickerId !== existingDay?.stickerId ||
      wordItemId !== (existingDay?.wordItemId ?? '') ||
      colorKey !== existingDay?.colorKey)
  const isHighlightDirty =
    !readOnly && customHighlight !== undefined && customHighlight !== (existingDay?.highlight ?? undefined)

  const handleAttemptClose = useCallback(() => {
    if (isHeaderDirty || isHighlightDirty) {
      setDiscardConfirmOpen(true)
      return
    }
    onClose()
  }, [isHeaderDirty, isHighlightDirty, onClose])

  useBackLayer(
    isOpen && !stickerPickerOpen && !wordModalOpen && !colourModalOpen && !discardConfirmOpen,
    handleAttemptClose,
    { scrollLock: true }
  )
  useBackLayer(discardConfirmOpen, () => setDiscardConfirmOpen(false), { scrollLock: true })
  useBackLayer(wordModalOpen, () => setWordModalOpen(false), { scrollLock: true })
  useBackLayer(colourModalOpen, () => setColourModalOpen(false), { scrollLock: true })

  useEffect(() => {
    if (isOpen) {
      setStep(initialStep ?? (readOnly ? 4 : 0))
    }
  }, [isOpen, initialStep, readOnly, date])

  const loadDayData = useCallback(async () => {
    if (!isOpen) return
    const studioRepo = new StudioRepository()
    const entryRepo = new EntryRepository()
    const answerRepo = new AnswerRepository()
    const capRepo = new CaptureRepository()
    const draftRepo = new DraftRepository()
    const libRepo = new LibraryRepository()
    const dayRepo = new DayRepository()
    const chapterRepo = new ChapterRepository()

    const [
      dayRec,
      allJars,
      allTrinkets,
      allQubits,
      dayEntries,
      dayAnswers,
      dayCaptures,
      allEntryDrafts,
      allItems,
      allLibs,
      daySpans,
      chForDate,
      customStickers,
      savedReviewDraft,
    ] = await Promise.all([
      dayRepo.getDay(date),
      studioRepo.getJars({ includeRetired: true }),
      studioRepo.getTrinkets(undefined, { includeRetired: true }),
      studioRepo.getQubits(undefined, { includeRetired: true }),
      entryRepo.getEntriesForDate(date),
      answerRepo.getAnswersForDate(date),
      capRepo.listCaptures({ date }),
      draftRepo.listEntryDrafts({ savedOnly: true }),
      libRepo.getAllItems(),
      libRepo.getAllLibraries(),
      new SpanRepository().getSpansForDate(date),
      chapterRepo.getChapterForDate(date),
      loadCustomStickerItems().catch(() => []),
      !readOnly
        ? new SettingsRepository()
            .getSetting<{ title?: string; highlight?: string } | null>(draftKey, null)
            .catch(() => null)
        : Promise.resolve(null),
    ])

    // Load Jar form drafts for this date and capture links across both date's captures and entries
    const jDrafts = (
      await Promise.all(
        allJars.map((j) => draftRepo.getDraft(j.id, date).catch(() => undefined))
      )
    ).filter((d): d is JarFormDraft => Boolean(d && d.entries.length > 0 && d.savedAsDraft))

    const [capSideLinks, entrySideLinks] = await Promise.all([
      Promise.all(dayCaptures.map((c) => capRepo.getLinksForCapture(c.id))),
      Promise.all(dayEntries.map((e) => capRepo.getLinksForEntry(e.id))),
    ])
    const linkById = new Map<string, CaptureLink>()
    for (const l of [...capSideLinks.flat(), ...entrySideLinks.flat()]) {
      linkById.set(l.id, l)
    }
    const cLinks = Array.from(linkById.values())

    const knownCapIds = new Set(dayCaptures.map((c) => c.id))
    const crossDayCapIds = Array.from(
      new Set(cLinks.map((l) => l.captureId).filter((cid) => !knownCapIds.has(cid)))
    )
    const crossDayCaps = (
      await Promise.all(crossDayCapIds.map((cid) => capRepo.getCaptureById(cid)))
    ).filter((c): c is Capture => Boolean(c && !c.deletedAt))

    setExistingDay(dayRec ?? null)
    setChapterId(dayRec?.chapterId ?? chForDate?.id)
    setSaveError(null)
    if (loadedHighlightDateRef.current !== date) {
      loadedHighlightDateRef.current = date
      highlightEditedInSessionRef.current = false
      titleEditedInSessionRef.current = false
      const restoredTitle =
        !readOnly && typeof savedReviewDraft?.title === 'string'
          ? savedReviewDraft.title
          : dayRec?.title ?? ''
      setDayTitle(restoredTitle)
      if (
        !readOnly &&
        typeof savedReviewDraft?.title === 'string' &&
        savedReviewDraft.title !== (dayRec?.title ?? '')
      ) {
        titleEditedInSessionRef.current = true
      }
      const itemsMapForHl = new Map(allItems.map((i) => [i.id, i]))
      const trMapForHl = new Map(allTrinkets.map((t) => [t.id, t]))
      const computedOnLoad = buildDayHighlightSentence({
        date,
        entries: dayEntries,
        captures: dayCaptures,
        trinketsById: trMapForHl,
        itemsById: itemsMapForHl,
        answers: dayAnswers,
        qubits: allQubits,
        dayStartsAt,
      })
      if (!readOnly && typeof savedReviewDraft?.highlight === 'string') {
        highlightEditedInSessionRef.current = true
        setCustomHighlight(savedReviewDraft.highlight)
      } else {
        const persistedHl = dayRec?.highlight
        setCustomHighlight(
          persistedHl && persistedHl !== computedOnLoad ? persistedHl : undefined
        )
      }
      setEditingHighlight(false)
    } else {
      if (!titleEditedInSessionRef.current) {
        setDayTitle(dayRec?.title ?? '')
      }
      if (!highlightEditedInSessionRef.current) {
        setCustomHighlight(undefined)
      }
    }
    setDayRating(dayRec?.dayRating)
    setStickerId(dayRec?.stickerId)
    setWordItemId(dayRec?.wordItemId ?? '')
    setColorKey(dayRec?.colorKey)
    setJars(allJars)
    setTrinkets(allTrinkets)
    setQubits(allQubits)
    setEntries(dayEntries)
    setAnswers(dayAnswers)
    setCaptures([...dayCaptures, ...crossDayCaps])
    setCaptureLinks(cLinks)
    setEntryDrafts(allEntryDrafts.filter((d) => d.date === date))
    setJarDrafts(jDrafts)
    setItems(allItems)
    setLibraries(allLibs)
    setSpans(daySpans)
    setAllStickers([...BUILTIN_STICKERS, ...customStickers])
  }, [isOpen, date, dayStartsAt, readOnly, draftKey])

  useEffect(() => {
    void loadDayData()
  }, [loadDayData, refreshKey])

  // Autosave title & highlight draft so closing/crashing mid-edit never loses typed text
  useEffect(() => {
    if (!isOpen || readOnly) return
    if (!titleEditedInSessionRef.current && !highlightEditedInSessionRef.current) return
    if (draftTimerRef.current !== null) window.clearTimeout(draftTimerRef.current)
    draftTimerRef.current = window.setTimeout(() => {
      draftTimerRef.current = null
      const payload: { title?: string; highlight?: string; updatedAt: number } = {
        updatedAt: Date.now(),
      }
      if (titleEditedInSessionRef.current) payload.title = dayTitle
      if (highlightEditedInSessionRef.current) payload.highlight = customHighlight
      void new SettingsRepository().setSetting(draftKey, payload).catch(() => {})
    }, 200)
    return () => {
      if (draftTimerRef.current !== null) {
        window.clearTimeout(draftTimerRef.current)
        draftTimerRef.current = null
      }
    }
  }, [isOpen, readOnly, dayTitle, customHighlight, draftKey])

  const jarsById = useMemo(() => new Map(jars.map((j) => [j.id, j])), [jars])
  const trinketsById = useMemo(() => new Map(trinkets.map((t) => [t.id, t])), [trinkets])
  const itemsById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const librariesById = useMemo(() => new Map(libraries.map((l) => [l.id, l])), [libraries])
  const spansBySourceKey = useMemo(() => {
    const map = new Map<string, Span[]>()
    for (const sp of spans) {
      const key = `${sp.sourceType}:${sp.sourceId}`
      map.set(key, [...(map.get(key) ?? []), sp])
    }
    return map
  }, [spans])

  const answersByEntryId = useMemo(() => {
    const map = new Map<string, Answer[]>()
    for (const a of answers) {
      map.set(a.entryId, [...(map.get(a.entryId) ?? []), a])
    }
    return map
  }, [answers])

  const dateShowWhenCtx: ShowWhenContext = useMemo(
    () => ({
      ...showWhenCtx,
      date,
      ignoreTimeWindow: true,
    }),
    [showWhenCtx, date]
  )

  const [bh, bm] = (dayStartsAt || '03:00').split(':')
  const dayBoundaryMinutes = Number(bh || 3) * 60 + Number(bm || 0)

  const orderedRootEntries = useMemo(() => {
    const roots = entries.filter((e) => !e.deletedAt && !e.parentEntryId)
    const getSortMinutes = (e: Entry): number => {
      const trQubits = qubits.filter((q) => q.trinketId === e.trinketId && q.kind === 'time')
      const entAnswers = answersByEntryId.get(e.id) ?? []
      for (const q of trQubits) {
        const ans = entAnswers.find((a) => a.qubitId === q.id)
        if (ans && typeof ans.value === 'object' && ans.value !== null) {
          const d = deriveTimeValue(ans.value as TimeValue)
          if (d.start) {
            const off = getDateTimeLogicalOffsetMinutes(d.start, e.date, dayBoundaryMinutes)
            if (off !== null) return off
          }
        }
      }
      return 10_000 + e.createdAt
    }
    return [...roots].sort((a, b) => getSortMinutes(a) - getSortMinutes(b) || a.createdAt - b.createdAt)
  }, [entries, qubits, answersByEntryId, dayBoundaryMinutes])

  const childrenByParentId = useMemo(() => {
    const map = new Map<string, Entry[]>()
    for (const e of entries) {
      if (!e.deletedAt && e.parentEntryId) {
        map.set(e.parentEntryId, [...(map.get(e.parentEntryId) ?? []), e])
      }
    }
    return map
  }, [entries])

  const inboxCaptures = useMemo(
    () => captures.filter((c) => !c.deletedAt && c.status === 'inbox'),
    [captures]
  )
  const reviewedCaptures = useMemo(
    () => captures.filter((c) => !c.deletedAt && c.status !== 'inbox'),
    [captures]
  )

  const unresolvedCount = inboxCaptures.length + entryDrafts.length + jarDrafts.length

  const emptyTrinkets = useMemo(() => {
    const usedTrinketIds = new Set(entries.filter((e) => !e.deletedAt).map((e) => e.trinketId))
    return trinkets.filter((t) => {
      if (t.deletedAt || !isActiveOnDate(t, date)) return false
      const jar = jarsById.get(t.jarId)
      if (!jar || jar.deletedAt) return false
      if (!isTrinketVisible(t, jar, dateShowWhenCtx)) return false
      return !usedTrinketIds.has(t.id)
    })
  }, [trinkets, jarsById, entries, date, dateShowWhenCtx])

  const unansweredYesNoDefaults = useMemo(() => {
    let hasNo = false
    let hasYes = false
    const tById = new Map(trinkets.map((t) => [t.id, t]))
    for (const e of entries) {
      if (e.deletedAt) continue
      const tr = tById.get(e.trinketId)
      if (!tr) continue
      const entAnswers = answersByEntryId.get(e.id) ?? []
      const ansByQubit = new Map(entAnswers.map((a) => [a.qubitId, a.value]))
      const trQubitsAll = qubits.filter((q) => q.trinketId === tr.id && !q.deletedAt)
      const trQubits = trQubitsAll.filter((q) =>
        isQubitVisible(q, { ...dateShowWhenCtx, answers: entAnswers })
      )
      for (const q of trQubits) {
        if (q.kind !== 'yesno') continue
        const defVal = resolveYesNoDefaultBoolean(q.config)
        if (defVal === null) continue
        if (isAnswerMissingForQubit(q, ansByQubit.get(q.id))) {
          if (defVal === false) hasNo = true
          if (defVal === true) hasYes = true
        }
      }
    }
    return { hasNo, hasYes }
  }, [entries, trinkets, qubits, dateShowWhenCtx, answersByEntryId])

  const highlightSentence = useMemo(
    () =>
      buildDayHighlightSentence({
        date,
        entries,
        captures,
        trinketsById,
        itemsById,
        answers,
        qubits,
        dayStartsAt,
      }),
    [date, entries, captures, trinketsById, itemsById, answers, qubits, dayStartsAt]
  )

  const wordsItems = useMemo(
    () => items.filter((i) => i.libraryId === WORDS_LIBRARY_ID && !i.retired && !i.deletedAt),
    [items]
  )

  const persistHeaderDraft = async () => {
    if (readOnly) return
    const dayRepo = new DayRepository()
    await dayRepo.saveDay({
      ...(existingDay ?? {
        date,
        updatedAt: Date.now(),
        tz: getLocalTimeZone(),
      }),
      chapterId: chapterId ?? existingDay?.chapterId,
      title: dayTitle.trim() || undefined,
      dayRating,
      stickerId,
      wordItemId: wordItemId || undefined,
      colorKey,
      ...(customHighlight !== undefined ? { highlight: customHighlight.trim() || undefined } : {}),
      updatedAt: Date.now(),
    })
  }

  const handleSaveDay = async () => {
    if (readOnly || saving) return
    setSaving(true)
    setSaveError(null)
    try {
      const now = Date.now()
      const dayRepo = new DayRepository()
      const isBackfill = date < todayLogicalDate
      await dayRepo.saveDay({
        ...(existingDay ?? {
          date,
          updatedAt: now,
          tz: getLocalTimeZone(),
        }),
        chapterId: chapterId ?? existingDay?.chapterId,
        title: dayTitle.trim() || undefined,
        dayRating,
        stickerId,
        wordItemId: wordItemId || undefined,
        colorKey,
        highlight:
          (customHighlight !== undefined ? customHighlight.trim() : highlightSentence) || undefined,
        backfilled: existingDay?.backfilled || isBackfill || undefined,
        savedAt: now,
        editedAt: existingDay?.savedAt ? now : existingDay?.editedAt,
        updatedAt: now,
      })
      await clearDayReviewDraft()
      void runNativeAutoBackup({ trigger: 'day_saved' }).catch(() => {})
      onSaved?.(`Saved ${formatDateForUser(date)}`)
      onClose()
    } catch (err) {
      setSaveError(
        err instanceof Error && err.message
          ? `Could not save day: ${err.message}`
          : 'Could not save day. Your edits are still here.'
      )
    } finally {
      setSaving(false)
    }
  }

  const handleReopenDay = async () => {
    if (readOnly || !existingDay?.savedAt) return
    await new DayRepository().reopenSavedDay(date)
    await loadDayData()
    onSaved?.('Day reopened for editing')
  }

  const handleToggleStar = async (entry: Entry) => {
    if (readOnly) return
    await new EntryRepository().setEntryStarred(entry.id, !entry.starred)
    await loadDayData()
  }

  if (!isOpen) return null

  const activeSticker = stickerId ? allStickers.find((s) => s.id === stickerId) : undefined
  const activeWord = wordItemId ? itemsById.get(wordItemId) : undefined
  const activeSwatch = colorKey ? getColorSwatch(colorKey) : undefined
  const isAlreadySaved = Boolean(existingDay?.savedAt)

  const renderEntryTreeOverview = (entry: Entry, depth: number): React.ReactNode => {
    const tr = trinketsById.get(entry.trinketId)
    const label = getEntryDisplayLabel(entry, tr, itemsById)
    const entAnswers = answersByEntryId.get(entry.id) ?? []
    const answeredQubitIds = new Set(entAnswers.map((a) => a.qubitId))
    const trQubits = qubits.filter(
      (q) =>
        q.trinketId === entry.trinketId &&
        !q.deletedAt &&
        isActiveOnDate(q, date) &&
        (isQubitVisible(q, { ...dateShowWhenCtx, answers: entAnswers }) || answeredQubitIds.has(q.id))
    )
    const ansByQubit = new Map(entAnswers.map((a) => [a.qubitId, a]))
    const children = childrenByParentId.get(entry.id) ?? []

    return (
      <div
        key={entry.id}
        className={`rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3 space-y-1.5 ${
          depth > 0 ? 'ml-4 border-l-2 border-l-[var(--color-accent)]' : ''
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            {depth > 0 && <GitBranch size={11} className="text-[var(--color-accent)] shrink-0" />}
            <span className="text-xs font-extrabold text-[var(--color-ink)] break-words whitespace-normal">
              {entry.label && 'text' in entry.label ? (
                <TaggedText
                  text={entry.label.text}
                  spans={buildRenderUnderlines(
                    spansBySourceKey.get(`entryLabel:${entry.id}`) ?? [],
                    librariesById,
                    itemsById
                  )}
                />
              ) : (
                label
              )}
            </span>
            {tr && label !== tr.title && (
              <span className="text-[10px] text-[var(--color-ink-soft)] shrink-0">({tr.title})</span>
            )}
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {entry.starred && (
              <Bookmark size={12} className="text-[var(--color-accent)] fill-[var(--color-accent)]" />
            )}
          </div>
        </div>

        <div className="space-y-1">
          {trQubits.map((q) => {
            const ownAns = ansByQubit.get(q.id)
            if (
              (q.kind === 'media' || q.kind === 'voice') &&
              ownAns?.value &&
              typeof ownAns.value === 'object' &&
              'mediaIds' in ownAns.value
            ) {
              const mv = ownAns.value as MediaAnswerValue
              if (mv.mediaIds.length === 0) return null
              return (
                <div key={q.id} className="text-[11px] space-y-1">
                  <span className="font-semibold text-[var(--color-ink-soft)] block">{q.title}:</span>
                  <AnswerMediaPreview mediaIds={mv.mediaIds} compact />
                </div>
              )
            }
            if (q.kind === 'choice') {
              const sel = resolveChoiceSelection(q, ownAns?.value)
              if (!sel) return null
              return (
                <div key={q.id} className="text-[11px] flex flex-wrap gap-1.5">
                  <span className="font-semibold text-[var(--color-ink-soft)]">{q.title}:</span>
                  <span className="break-words whitespace-normal text-[var(--color-ink)]">
                    {sel.text}
                  </span>
                </div>
              )
            }
            const formatted = formatReadableValue(
              q,
              ownAns?.value,
              itemsById,
              timeFormat,
              true
            )
            if (!formatted.text) return null
            return (
              <div key={q.id} className="text-[11px] flex flex-wrap gap-1.5">
                <span className="font-semibold text-[var(--color-ink-soft)]">{q.title}:</span>
                <span
                  className={`break-words whitespace-normal ${
                    formatted.isDefaultValue
                      ? 'text-[var(--color-ink-soft)] italic'
                      : 'text-[var(--color-ink)]'
                  }`}
                >
                  {q.kind === 'text' && ownAns && typeof ownAns.value === 'string' ? (
                    <TaggedText
                      text={ownAns.value}
                      spans={buildRenderUnderlines(
                        spansBySourceKey.get(`answer:${ownAns.id}`) ?? [],
                        librariesById,
                        itemsById
                      )}
                    />
                  ) : (
                    formatted.text
                  )}
                </span>
              </div>
            )
          })}
        </div>

        {children.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {children.map((ch) => renderEntryTreeOverview(ch, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  return (
    <>
      <div className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 bg-[var(--color-ink)]/55 backdrop-blur-xs">
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Day Review for ${formatDateForUser(date)}`}
          className={`w-full max-w-md ${
            step === 0 ? 'max-h-[86dvh]' : 'h-[92dvh]'
          } bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] flex flex-col overflow-hidden shadow-2xl`}
          style={{ maxHeight: maxModalHeight }}
        >
          {/* Top Header + Progress Bar (Progress bar starts at Step 1; Intro stays separate & uncluttered) */}
          <header className="shrink-0 px-4 pt-3 pb-2.5 border-b-2 border-[var(--color-line)] bg-[var(--color-bg)] space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h2 className="text-sm font-extrabold text-[var(--color-ink)]">
                  Day Review · {formatDateForUser(date)}
                </h2>
                <p className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                  {readOnly
                    ? 'Read-only archived day'
                    : step === 0
                      ? 'Day header & rating'
                      : date < todayLogicalDate
                        ? 'Backfill past day'
                        : isAlreadySaved
                          ? 'Saved day'
                          : 'Wrap up your day'}
                </p>
              </div>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label="Close Day Review"
                onClick={handleAttemptClose}
                className="p-1.5 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-line)]/40"
              >
                <X size={17} />
              </button>
            </div>

            {step >= 1 && (
              <div className="space-y-1.5">
                <div
                  role="progressbar"
                  aria-label="Day Review progress"
                  aria-valuemin={1}
                  aria-valuemax={PROGRESS_STEPS.length}
                  aria-valuenow={step}
                  className="h-1.5 w-full rounded-full bg-[var(--color-line)] overflow-hidden"
                >
                  <div
                    className="h-full bg-[var(--color-accent)] transition-all duration-300"
                    style={{ width: `${(step / PROGRESS_STEPS.length) * 100}%` }}
                  />
                </div>
                <div className="flex items-center gap-1 overflow-x-auto">
                  {PROGRESS_STEPS.map((st) => (
                    <button
                      key={st.stepNum}
                      type="button"
                      onClick={() => setStep(st.stepNum)}
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold shrink-0 transition-colors ${
                        step === st.stepNum
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                          : 'bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink-soft)]'
                      }`}
                    >
                      {st.label}
                      {st.stepNum === 1 && unresolvedCount > 0 ? ` (${unresolvedCount})` : ''}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </header>

          {/* Scrollable Step Body */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
            {saveError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--color-danger)]/50 bg-[var(--color-danger)]/10 px-3 py-2 text-xs font-semibold text-[var(--color-danger)]"
              >
                {saveError}
              </div>
            )}
            {/* Separate Intro Screen (v2 Sticker / Word / Colour layout + Day Title + Rating faces) */}
            {step === 0 && (() => {
              const enabledIdentifiers = [
                ...(dayIdentifiers.sticker ? ['sticker' as const] : []),
                ...(dayIdentifiers.word ? ['word' as const] : []),
                ...(dayIdentifiers.colour ? ['colour' as const] : []),
              ]
              const isSingleBesideTitle = enabledIdentifiers.length === 1
              const isRowAboveTitle = enabledIdentifiers.length >= 2

              const renderIdentifierTile = (
                kind: 'sticker' | 'word' | 'colour',
                compactRow: boolean
              ) => {
                const baseBox = compactRow
                  ? 'h-14 px-2.5 flex items-center justify-center gap-2 rounded-[var(--radius-m)] border-2 transition-all active:scale-95 disabled:opacity-75 overflow-hidden'
                  : 'aspect-square w-full p-1.5 flex flex-col items-center justify-center gap-1 rounded-[var(--radius-m)] border-2 transition-all active:scale-95 disabled:opacity-75 overflow-hidden'

                if (kind === 'sticker') {
                  return (
                    <button
                      key="sticker"
                      type="button"
                      disabled={readOnly}
                      aria-label="Pick sticker"
                      onClick={() => setStickerPickerOpen(true)}
                      className={`${baseBox} border-dashed border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] hover:border-[var(--color-accent)]`}
                    >
                      {activeSticker ? (
                        <img
                          src={activeSticker.url}
                          alt={activeSticker.name}
                          className={compactRow ? 'w-9 h-9 object-contain shrink-0' : 'w-11 h-11 object-contain'}
                        />
                      ) : (
                        <>
                          <Smile size={compactRow ? 18 : 22} className="text-[var(--color-ink-soft)] shrink-0" />
                          {compactRow && (
                            <span className="text-xs font-semibold text-[var(--color-ink-soft)]">
                              Sticker
                            </span>
                          )}
                        </>
                      )}
                    </button>
                  )
                }

                if (kind === 'word') {
                  return (
                    <button
                      key="word"
                      type="button"
                      disabled={readOnly}
                      aria-label="Word of the day"
                      onClick={() => {
                        setWordSearch('')
                        setWordModalOpen(true)
                      }}
                      className={`${baseBox} ${
                        activeWord
                          ? 'border-solid border-[var(--color-accent)] bg-[var(--color-surface)] text-[var(--color-accent)]'
                          : 'border-dashed border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] hover:border-[var(--color-accent)]'
                      }`}
                    >
                      <Type size={compactRow ? 15 : 18} className="shrink-0" />
                      <span className={`${compactRow ? 'text-xs' : 'text-[10px]'} font-bold text-center break-words whitespace-normal`}>
                        {activeWord ? activeWord.name : 'Word'}
                      </span>
                    </button>
                  )
                }

                return (
                  <button
                    key="colour"
                    type="button"
                    disabled={readOnly}
                    aria-label="Day colour"
                    onClick={() => setColourModalOpen(true)}
                    className={`${baseBox} ${
                      activeSwatch
                        ? 'border-solid border-[var(--color-accent)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                        : 'border-dashed border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] hover:border-[var(--color-accent)]'
                    }`}
                  >
                    {activeSwatch ? (
                      <span
                        className={`${compactRow ? 'w-5 h-5' : 'w-6 h-6'} rounded-full border border-[var(--color-ink)]/20 shrink-0`}
                        style={{ backgroundColor: activeSwatch.hex }}
                      />
                    ) : (
                      <Palette size={compactRow ? 16 : 18} className="shrink-0" />
                    )}
                    <span className={`${compactRow ? 'text-xs' : 'text-[10px]'} font-bold text-center break-words whitespace-normal`}>
                      {activeSwatch ? activeSwatch.label : 'Colour'}
                    </span>
                  </button>
                )
              }

              const titleBlock = (
                <div className="space-y-1">
                  <label htmlFor="day-review-title-input" className="text-xs font-bold text-[var(--color-ink)] block">
                    Day title (optional)
                  </label>
                  <input
                    id="day-review-title-input"
                    type="text"
                    aria-label="Day title"
                    disabled={readOnly}
                    maxLength={LIMITS.DAY_TITLE}
                    value={dayTitle}
                    onChange={(e) => {
                      titleEditedInSessionRef.current = true
                      setDayTitle(e.target.value)
                    }}
                    placeholder="e.g. Rainy cafe morning & deep focus"
                    className="w-full py-2 px-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
                  />
                </div>
              )

              return (
                <div className="space-y-4">
                  {isRowAboveTitle && (
                    <div className="space-y-3">
                      <div
                        className={`grid gap-2.5 ${
                          enabledIdentifiers.length === 2 ? 'grid-cols-2' : 'grid-cols-3'
                        }`}
                      >
                        {enabledIdentifiers.map((k) => renderIdentifierTile(k, true))}
                      </div>
                      {titleBlock}
                    </div>
                  )}

                  {isSingleBesideTitle && (
                    <div className="grid grid-cols-4 gap-3 items-stretch">
                      <div className="col-span-1">{renderIdentifierTile(enabledIdentifiers[0], false)}</div>
                      <div className="col-span-3 flex flex-col justify-center">{titleBlock}</div>
                    </div>
                  )}

                  {enabledIdentifiers.length === 0 && titleBlock}

                  {/* Day Rating (1..5 faces) */}
                  <div className="p-3 bg-[var(--color-bg)] rounded-[var(--radius-m)] border-2 border-[var(--color-line)] space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-[var(--color-ink)]">Day rating</span>
                      {dayRating && (
                        <span className="text-xs font-bold text-[var(--color-accent)]">
                          {DAY_RATING_LABELS[dayRating]}
                        </span>
                      )}
                    </div>
                    <div className="grid grid-cols-5 gap-1.5">
                      {([1, 2, 3, 4, 5] as const).map((r) => {
                        const active = dayRating === r
                        return (
                          <button
                            key={r}
                            type="button"
                            disabled={readOnly}
                            aria-pressed={active}
                            aria-label={DAY_RATING_LABELS[r]}
                            onClick={() => setDayRating(active ? undefined : r)}
                            className={`py-2 px-1 rounded-xl border-2 flex flex-col items-center gap-1 transition-all ${
                              active
                                ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12'
                                : 'border-[var(--color-line)] bg-[var(--color-surface)] opacity-75'
                            }`}
                          >
                            <img src={FACE_ICON_URLS[r]} alt={DAY_RATING_LABELS[r]} className="w-6 h-6" />
                            <span className="text-[10px] font-bold text-[var(--color-ink)]">
                              {DAY_RATING_LABELS[r]}
                            </span>
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>
              )
            })()}

            {/* Step 1: Remaining Inbox & Drafts */}
            {step === 1 && (
              <div className="space-y-3">
                <div className="space-y-0.5">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)]">
                    Remaining Inbox &amp; Drafts
                  </h3>
                  <p className="text-xs text-[var(--color-ink-soft)]">
                    Waiting captures and unfinished drafts from this day.
                  </p>
                </div>

                {unresolvedCount === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-bg)] p-6 text-center text-xs text-[var(--color-ink-soft)]">
                    Nothing waiting in Inbox or drafts for this day.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {inboxCaptures.map((cap) => (
                      <div
                        key={cap.id}
                        className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-ink)]">
                            <Inbox size={13} className="text-[var(--color-accent)] shrink-0" />
                            <span className="break-words whitespace-normal">{cap.label}</span>
                          </div>
                          {cap.text && (
                            <p className="text-[11px] text-[var(--color-ink-soft)] mt-0.5 break-words whitespace-normal">
                              {cap.text.slice(0, 120)}
                            </p>
                          )}
                        </div>
                        {!readOnly && (
                          <button
                            type="button"
                            onClick={() => onOpenCapture(cap.id)}
                            className="px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-bold shrink-0"
                          >
                            Review
                          </button>
                        )}
                      </div>
                    ))}

                    {entryDrafts.map((draft) => {
                      const tr = trinketsById.get(draft.trinketId)
                      return (
                        <div
                          key={draft.draftId}
                          className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-[var(--color-ink)] block">
                              Entry draft: {tr?.title ?? 'Entry'}
                            </span>
                            {draft.node.labelText && (
                              <span className="text-[11px] text-[var(--color-ink-soft)]">
                                {draft.node.labelText}
                              </span>
                            )}
                          </div>
                          {!readOnly && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenEntry({
                                    date: draft.date,
                                    trinketId: draft.trinketId,
                                    entryId: draft.entryId,
                                    parentEntryId: draft.parentEntryId,
                                    resumeDraft: draft,
                                  })
                                }
                                className="px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-bold"
                              >
                                Resume
                              </button>
                              <button
                                type="button"
                                data-icon-id="entry_delete"
                                aria-label="Discard entry draft"
                                onClick={async () => {
                                  await new DraftRepository().deleteEntryDraft(draft.draftId)
                                  await loadDayData()
                                }}
                                className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)]"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          )}
                        </div>
                      )
                    })}

                    {jarDrafts.map((jd) => {
                      const jar = jarsById.get(jd.jarId)
                      return (
                        <div
                          key={jd.id}
                          className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <span className="text-xs font-bold text-[var(--color-ink)] block">
                              Unsaved Jar draft: {jar?.title ?? 'Jar'}
                            </span>
                            <span className="text-[11px] text-[var(--color-ink-soft)]">
                              {jd.entries.length} card(s) in Form View
                            </span>
                          </div>
                          {!readOnly && (
                            <div className="flex items-center gap-1.5 shrink-0">
                              {onOpenJar && !readOnly && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onOpenJar(jd.jarId, jd.date)
                                  }}
                                  className="px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-bold"
                                >
                                  Resume
                                </button>
                              )}
                              <button
                                type="button"
                                data-icon-id="entry_delete"
                                aria-label="Discard jar draft"
                                onClick={async () => {
                                  await new DraftRepository().deleteDraft(jd.jarId, jd.date)
                                  await loadDayData()
                                }}
                                className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)]"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Step 2: Saved Entries & Captures */}
            {step === 2 && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)]">
                    Saved Entries &amp; Captures
                  </h3>
                  {(unansweredYesNoDefaults.hasNo || unansweredYesNoDefaults.hasYes) && (
                    <p className="rounded-xl border border-[var(--color-accent)]/35 bg-[var(--color-accent)]/10 px-3 py-2 text-[11px] font-semibold text-[var(--color-ink)]">
                      {unansweredYesNoDefaults.hasNo && unansweredYesNoDefaults.hasYes ? (
                        <>
                          Unanswered Yes/No qubits with configured defaults will be marked{' '}
                          <strong>No</strong> or <strong>Yes</strong> when you save the day.
                        </>
                      ) : unansweredYesNoDefaults.hasYes ? (
                        <>
                          Unanswered Yes/No qubits on existing entries will be marked{' '}
                          <strong>Yes</strong> when you save the day.
                        </>
                      ) : (
                        <>
                          Unanswered Yes/No qubits on existing entries will be marked{' '}
                          <strong>No</strong> when you save the day.
                        </>
                      )}
                    </p>
                  )}
                </div>

                {orderedRootEntries.length === 0 && reviewedCaptures.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-bg)] p-6 text-center text-xs text-[var(--color-ink-soft)]">
                    No saved entries or reviewed captures on this day yet.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {orderedRootEntries.map((entry) => {
                      const tr = trinketsById.get(entry.trinketId)
                      const jar = tr ? jarsById.get(tr.jarId) : undefined
                      const Icon = resolveStudioIconComponent(jar?.icon)
                      const children = childrenByParentId.get(entry.id) ?? []
                      const attachedLinks = captureLinks.filter((l) => l.entryId === entry.id)

                      return (
                        <div
                          key={entry.id}
                          className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 space-y-2"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="w-7 h-7 rounded-lg bg-[var(--color-surface)] border border-[var(--color-line)] flex items-center justify-center shrink-0">
                                <Icon size={13} className="text-[var(--color-accent)]" />
                              </span>
                              <div className="min-w-0">
                                <p className="text-xs font-extrabold text-[var(--color-ink)] break-words whitespace-normal">
                                  {getEntryDisplayLabel(entry, tr, itemsById)}
                                </p>
                                <p className="text-[10px] text-[var(--color-ink-soft)]">
                                  {jar?.title ?? 'Studio'} · {tr?.title ?? 'Entry'}
                                  {children.length > 0 ? ` · ${children.length} nested` : ''}
                                  {attachedLinks.length > 0 ? ` · ${attachedLinks.length} capture` : ''}
                                </p>
                              </div>
                            </div>

                            <div className="flex items-center gap-1 shrink-0">
                              {!readOnly && (
                                <button
                                  type="button"
                                  data-icon-id="entry_star"
                                  aria-label={entry.starred ? 'Unstar entry' : 'Star entry'}
                                  onClick={() => void handleToggleStar(entry)}
                                  className={`p-1.5 rounded-lg border ${
                                    entry.starred
                                      ? 'border-[var(--color-accent)] text-[var(--color-accent)]'
                                      : 'border-[var(--color-line)] text-[var(--color-ink-soft)]'
                                  }`}
                                >
                                  <Bookmark
                                    size={12}
                                    className={entry.starred ? 'fill-[var(--color-accent)]' : ''}
                                  />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() =>
                                  onOpenEntry({
                                    date: entry.date,
                                    trinketId: entry.trinketId,
                                    entryId: entry.id,
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-ink)]"
                              >
                                <Edit2 size={11} />
                                <span>{readOnly ? 'View' : 'Edit'}</span>
                              </button>
                            </div>
                          </div>
                        </div>
                      )
                    })}

                    {reviewedCaptures.map((cap) => (
                      <div
                        key={cap.id}
                        className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 flex items-center justify-between gap-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <FileText size={14} className="text-[var(--color-accent)] shrink-0" />
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[var(--color-ink)] break-words whitespace-normal">
                              {cap.label}
                            </p>
                            <p className="text-[10px] text-[var(--color-ink-soft)] uppercase">
                              Capture · {cap.status}
                            </p>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenCapture(cap.id)}
                          className="px-2.5 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-ink)] shrink-0"
                        >
                          Open
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Step 3: Empty Trinkets */}
            {step === 3 && (
              <div className="space-y-3">
                <div className="space-y-1">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)]">
                    Unlogged Trinkets ({emptyTrinkets.length})
                  </h3>
                  <p className="text-xs text-[var(--color-ink-soft)]">
                    These visible trinkets have zero entries for this day and will be recorded as not done / no entry.
                  </p>
                </div>

                {emptyTrinkets.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-[var(--color-line)] bg-[var(--color-bg)] p-6 text-center text-xs text-[var(--color-ink-soft)]">
                    Every visible trinket has at least one entry today.
                  </div>
                ) : (
                  <div className="space-y-2">
                    {emptyTrinkets.map((t) => {
                      const jar = jarsById.get(t.jarId)
                      return (
                        <div
                          key={t.id}
                          className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2.5 flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-[var(--color-ink)] break-words whitespace-normal">
                              {t.title}
                            </p>
                            <p className="text-[10px] text-[var(--color-ink-soft)]">
                              {jar?.title ?? 'Jar'}
                            </p>
                          </div>
                          {!readOnly && (
                            <button
                              type="button"
                              onClick={() => onOpenEntry({ date, trinketId: t.id })}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-accent)] shrink-0"
                            >
                              <Plus size={12} />
                              <span>Add</span>
                            </button>
                          )}
                        </div>
                      )
                    })}
                  </div>
                )}
              </div>
            )}

            {/* Step 4: Reading Overview & Final Save */}
            {step === 4 && (
              <div className="space-y-4">
                {/* Day Summary Header Card */}
                <div
                  className="rounded-2xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] p-3.5 space-y-2"
                  style={
                    activeSwatch
                      ? { borderLeftWidth: '6px', borderLeftColor: activeSwatch.hex }
                      : undefined
                  }
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <BookOpen size={14} className="text-[var(--color-accent)] shrink-0" />
                        <h3 className="text-sm font-extrabold text-[var(--color-ink)] break-words whitespace-normal">
                          {dayTitle.trim() || formatDateForUser(date)}
                        </h3>
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-ink-soft)]">
                        {dayRating && (
                          <span className="inline-flex items-center gap-1 font-semibold text-[var(--color-ink)]">
                            <img src={FACE_ICON_URLS[dayRating]} alt="" className="w-4 h-4" />
                            <span>{DAY_RATING_LABELS[dayRating]}</span>
                          </span>
                        )}
                        {activeWord && (
                          <span className="px-2 py-0.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] font-semibold text-[var(--color-ink)]">
                            {activeWord.name}
                          </span>
                        )}
                        {activeSticker && (
                          <img src={activeSticker.url} alt={activeSticker.name} className="w-5 h-5" />
                        )}
                      </div>
                    </div>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => setStep(0)}
                        className="text-[11px] font-bold text-[var(--color-accent)] shrink-0"
                      >
                        Edit header
                      </button>
                    )}
                  </div>

                  {(customHighlight || highlightSentence || !readOnly) && (
                    <div className="rounded-xl border border-[var(--color-accent)]/35 bg-[var(--color-accent)]/10 p-2.5 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-start gap-1.5 min-w-0 flex-1">
                          <Sparkles size={13} className="text-[var(--color-accent)] shrink-0 mt-0.5" />
                          {editingHighlight ? (
                            <textarea
                              rows={2}
                              aria-label="Edit highlight sentence"
                              maxLength={LIMITS.LONG_TEXT}
                              value={customHighlight ?? highlightSentence ?? ''}
                              onChange={(e) => {
                                highlightEditedInSessionRef.current = true
                                setCustomHighlight(e.target.value)
                              }}
                              className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs font-semibold text-[var(--color-ink)]"
                            />
                          ) : (
                            <p className="text-xs font-semibold text-[var(--color-ink)] leading-relaxed break-words whitespace-normal">
                              {customHighlight ?? (highlightSentence || 'No highlight sentence yet — add one or star entries.')}
                            </p>
                          )}
                        </div>
                        {!readOnly && (
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setEditingHighlight((v) => !v)}
                              className="text-[10px] font-bold text-[var(--color-accent)]"
                            >
                              {editingHighlight ? 'Done' : 'Edit text'}
                            </button>
                            {customHighlight !== undefined && (
                              <button
                                type="button"
                                onClick={() => {
                                  highlightEditedInSessionRef.current = false
                                  setCustomHighlight(undefined)
                                  setEditingHighlight(false)
                                }}
                                className="text-[10px] font-semibold text-[var(--color-ink-soft)]"
                              >
                                Reset
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setStep(2)}
                              className="text-[10px] font-bold text-[var(--color-accent)]"
                            >
                              Stars
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>

                {/* Reading-mode Entries */}
                <div className="space-y-2.5">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)]">
                      Day entries ({orderedRootEntries.length})
                    </h4>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => setStep(2)}
                        className="text-[11px] font-bold text-[var(--color-accent)]"
                      >
                        Edit entries
                      </button>
                    )}
                  </div>

                  {orderedRootEntries.length === 0 ? (
                    <p className="text-xs text-[var(--color-ink-soft)] italic">
                      No entries recorded for this day.
                    </p>
                  ) : (
                    orderedRootEntries.map((entry) => renderEntryTreeOverview(entry, 0))
                  )}
                </div>

                {captures.length > 0 && (
                  <div className="space-y-2">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)]">
                      Captures ({captures.length})
                    </h4>
                    {captures.map((cap) => (
                      <div
                        key={cap.id}
                        className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 flex items-center justify-between gap-2 text-xs"
                      >
                        <div className="min-w-0 flex-1 space-y-1">
                          <p className="font-bold text-[var(--color-ink)] break-words whitespace-normal">
                            {cap.label}
                          </p>
                          {(cap.text || cap.transcript) && (
                            <p className="text-[11px] text-[var(--color-ink-soft)] break-words whitespace-normal mt-0.5">
                              {cap.text || cap.transcript}
                            </p>
                          )}
                          {cap.mediaId && (
                            <AnswerMediaPreview mediaIds={[cap.mediaId]} compact />
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenCapture(cap.id)}
                          className="text-[11px] font-bold text-[var(--color-accent)] shrink-0"
                        >
                          Open
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Footer Navigation */}
          <footer className="shrink-0 border-t-2 border-[var(--color-line)] bg-[var(--color-bg)] px-4 py-2.5 flex items-center justify-between gap-2">
            {step > 0 ? (
              <button
                type="button"
                onClick={() => setStep((s) => Math.max(0, s - 1))}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)]"
              >
                <ArrowLeft size={13} />
                <span>{step === 1 ? 'Intro' : 'Back'}</span>
              </button>
            ) : (
              <span className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
                Optional summary
              </span>
            )}

            <div className="flex items-center gap-2">
              {!readOnly && isAlreadySaved && step === 4 && (
                <button
                  type="button"
                  onClick={() => void handleReopenDay()}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)]"
                >
                  <RotateCcw size={12} />
                  <span>Reopen</span>
                </button>
              )}

              {step < 4 ? (
                <button
                  type="button"
                  disabled={saving}
                  onClick={async () => {
                    if (step === 0) {
                      setSaving(true)
                      setSaveError(null)
                      try {
                        await persistHeaderDraft()
                        await loadDayData()
                      } catch (err) {
                        setSaveError(
                          err instanceof Error && err.message
                            ? `Could not save draft: ${err.message}`
                            : 'Could not save draft. Your edits are still here.'
                        )
                        return
                      } finally {
                        setSaving(false)
                      }
                    }
                    setStep((s) => Math.min(4, s + 1))
                  }}
                  className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold disabled:opacity-50"
                >
                  <span>Continue</span>
                  <ArrowRight size={13} />
                </button>
              ) : readOnly ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
                >
                  Close
                </button>
              ) : (
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleSaveDay()}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold disabled:opacity-50"
                >
                  <Check size={14} />
                  <span>{saving ? 'Saving...' : 'Save day'}</span>
                </button>
              )}
            </div>
          </footer>
        </div>
      </div>

      <StickerPickerModal
        isOpen={stickerPickerOpen}
        selectedStickerId={stickerId}
        onClose={() => setStickerPickerOpen(false)}
        onSelectSticker={(id) => setStickerId(id)}
      />

      <WordOfDayPickerModal
        open={Boolean(wordModalOpen && dayIdentifiers.word && !readOnly)}
        date={date}
        wordsItems={wordsItems}
        wordItemId={wordItemId}
        activeWord={activeWord}
        wordSearch={wordSearch}
        onSearchChange={setWordSearch}
        onSelectWord={setWordItemId}
        onItemCreated={(created) => setItems((prev) => [...prev, created])}
        onClose={() => setWordModalOpen(false)}
      />

      <DayColourPickerModal
        open={Boolean(colourModalOpen && dayIdentifiers.colour && !readOnly)}
        colorKey={colorKey}
        hasSelection={Boolean(activeSwatch)}
        onSelectColor={setColorKey}
        onClose={() => setColourModalOpen(false)}
      />

      <UnsavedDayReviewDialog
        open={discardConfirmOpen}
        onSaveDraftAndClose={async () => {
          setSaving(true)
          setSaveError(null)
          try {
            const now = Date.now()
            await new DayRepository().saveDay({
              ...(existingDay ?? {
                date,
                updatedAt: now,
                tz: getLocalTimeZone(),
              }),
              chapterId: chapterId ?? existingDay?.chapterId,
              title: dayTitle.trim() || undefined,
              dayRating,
              stickerId,
              wordItemId: wordItemId || undefined,
              colorKey,
              ...(customHighlight !== undefined ? { highlight: customHighlight.trim() || undefined } : {}),
              updatedAt: now,
            })
            await clearDayReviewDraft()
            onSaved?.('Draft header saved')
            setDiscardConfirmOpen(false)
            onClose()
          } catch (err) {
            setDiscardConfirmOpen(false)
            setSaveError(
              err instanceof Error && err.message
                ? `Could not save draft: ${err.message}`
                : 'Could not save draft. Your edits are still here.'
            )
          } finally {
            setSaving(false)
          }
        }}
        onDiscardChanges={() => {
          void clearDayReviewDraft()
          setDiscardConfirmOpen(false)
          onClose()
        }}
        onKeepEditing={() => setDiscardConfirmOpen(false)}
      />
    </>
  )
}
