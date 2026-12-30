import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowLeft,
  BookmarkCheck,
  Camera,
  Check,
  FileText,
  GitBranch,
  Link2,
  Mic,
  Trash2,
  Video,
  X,
} from 'lucide-react'
import {
  AnswerRepository,
  CaptureRepository,
  ChapterRepository,
  EntryRepository,
  LibraryRepository,
  MediaRepository,
  SpanRepository,
  StudioRepository,
} from '../../data/repositories'
import {
  MAX_ENTRY_NESTING_DEPTH,
  type Answer,
  type AnswerValue,
  type Capture,
  type CaptureAttachContext,
  type CaptureLink,
  type DraftSpanItem,
  type Entry,
  type Item,
  type Jar,
  type Library,
  type MediaRecord,
  type Qubit,
  type Span,
  type Trinket,
} from '../../data/types'
import { getEntryDisplayLabel } from '../../core/entryDisplay'
import { copySpansForExcerpt } from '../../core/spanCopy'
import { applyTagToEntryQubit, executeTagToEntryShortcut } from '../../core/tagActions'
import { getMediaUrl, revokeMediaUrl } from '../../core/media'
import { getColorSwatch } from '../../core/colors'
import { formatDateTimeForUser, formatDateForUser } from '../../core/settings'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { LIMITS } from '../../core/limits'
import { isActiveOnDate } from '../../core/effectiveDating'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import { PhotoViewer } from '../components/PhotoViewer'
import { VoiceAudioPlayer } from '../components/VoiceWaveform'
import {
  WordRangeSelector,
  type OverlapLayerItem,
  type RangeBracket,
  type RangeSelection,
} from '../components/WordRangeSelector'
import {
  LayerInspectorCard,
  LinkExistingEntryModal,
  TagPickerModal,
  TagSelectionActionBar,
} from '../tagging/TagActionPopups'
import { buildTagHighlights } from '../tagging/tagHighlightHelper'
import { DictationButton } from '../voice/DictationButton'

export interface OpenEntryFromCaptureRequest {
  date: string
  trinketId: string
  entryId?: string
  parentEntryId?: string
  initialLabelText?: string
  initialAnswers?: Record<string, unknown>
  captureAttachContext?: CaptureAttachContext
}

interface CaptureStructuringScreenProps {
  captureId: string
  refreshKey?: number
  onBack: () => void
  onOpenEntry: (req: OpenEntryFromCaptureRequest) => void
  onChanged?: () => void
}

function formatDurationSec(sec?: number): string {
  const s = Math.max(0, Math.round(sec ?? 0))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${String(r).padStart(2, '0')}`
}

export const CaptureStructuringScreen: React.FC<CaptureStructuringScreenProps> = ({
  captureId,
  refreshKey = 0,
  onBack,
  onOpenEntry,
  onChanged,
}) => {
  const [timeFormat] = useSetting('timeFormat')
  const [dateFormat] = useSetting('dateFormat')
  const [tagRatingDisplay] = useSetting('tagRatingDisplay')
  void timeFormat
  void dateFormat
  const [capture, setCapture] = useState<Capture | null>(null)
  const [mediaRec, setMediaRec] = useState<MediaRecord | null>(null)
  const [mediaUrl, setMediaUrl] = useState<string | null>(null)
  const [photoViewerOpen, setPhotoViewerOpen] = useState(false)

  const [links, setLinks] = useState<CaptureLink[]>([])
  const [linkedEntriesById, setLinkedEntriesById] = useState<Map<string, Entry>>(new Map())
  const [dayEntries, setDayEntries] = useState<Entry[]>([])
  const [depthByEntryId, setDepthByEntryId] = useState<Map<string, number>>(new Map())
  const [jars, setJars] = useState<Jar[]>([])
  const [trinkets, setTrinkets] = useState<Trinket[]>([])
  const [qubits, setQubits] = useState<Qubit[]>([])
  const [libraries, setLibraries] = useState<Library[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [spans, setSpans] = useState<Span[]>([])
  const [primaryAnswers, setPrimaryAnswers] = useState<Answer[]>([])
  const [isCaptureClosed, setIsCaptureClosed] = useState(false)

  const [labelInput, setLabelInput] = useState('')
  const [transcriptInput, setTranscriptInput] = useState('')
  const [textTab, setTextTab] = useState<'select' | 'edit'>('select')
  const [selectedRange, setSelectedRange] = useState<RangeSelection | null>(null)
  const [tagPickerState, setTagPickerState] = useState<{ open: boolean; focusRating: boolean }>({
    open: false,
    focusRating: false,
  })
  const [spanLinkModalOpen, setSpanLinkModalOpen] = useState(false)
  const [inspectedLayers, setInspectedLayers] = useState<{
    layers: OverlapLayerItem[]
    activeIndex: number
    anchorToken: import('../../core/textTokens').TextToken
  } | null>(null)
  const [removedAutoUndoSpan, setRemovedAutoUndoSpan] = useState<Span | null>(null)

  const [fileModalMode, setFileModalMode] = useState<'file' | 'make' | null>(null)
  const [pickedTrinketId, setPickedTrinketId] = useState('')
  const [pickedParentId, setPickedParentId] = useState('')
  const [useTextQubitId, setUseTextQubitId] = useState('')
  const [useMediaQubitId, setUseMediaQubitId] = useState('')
  const [moveExistingChildren, setMoveExistingChildren] = useState(true)

  const [attachModalOpen, setAttachModalOpen] = useState(false)
  const [attachDate, setAttachDate] = useState('')
  const [attachCandidates, setAttachCandidates] = useState<Entry[]>([])

  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false)
  const [unsavedExitOpen, setUnsavedExitOpen] = useState(false)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const transcriptAreaRef = useRef<HTMLTextAreaElement | null>(null)
  const currentUrlRef = useRef<string | null>(null)

  const savedLabelValue = capture ? (capture.labelAuto ? '' : capture.label) : ''
  const isLabelDirty = capture ? labelInput !== savedLabelValue : false
  const isTranscriptDirty = capture
    ? capture.type !== 'text' && transcriptInput !== (capture.transcript ?? '')
    : false
  const hasUnsavedTextEdits = isLabelDirty || isTranscriptDirty

  const handleBackRequest = useCallback(() => {
    if (hasUnsavedTextEdits && !isCaptureClosed) {
      setUnsavedExitOpen(true)
      return
    }
    onBack()
  }, [hasUnsavedTextEdits, isCaptureClosed, onBack])

  useBackLayer(photoViewerOpen, () => setPhotoViewerOpen(false), { scrollLock: true })
  useBackLayer(fileModalMode !== null, () => setFileModalMode(null), { scrollLock: true })
  useBackLayer(attachModalOpen, () => setAttachModalOpen(false), { scrollLock: true })
  useBackLayer(confirmDeleteOpen, () => setConfirmDeleteOpen(false), { scrollLock: true })
  useBackLayer(unsavedExitOpen, () => setUnsavedExitOpen(false), { scrollLock: true })
  useBackLayer(
    !photoViewerOpen &&
      fileModalMode === null &&
      !attachModalOpen &&
      !confirmDeleteOpen &&
      !tagPickerState.open &&
      !spanLinkModalOpen &&
      !unsavedExitOpen,
    handleBackRequest
  )

  const cleanupMediaUrl = useCallback(() => {
    if (currentUrlRef.current) {
      revokeMediaUrl(currentUrlRef.current)
      currentUrlRef.current = null
    }
    setMediaUrl(null)
  }, [])

  const loadData = useCallback(async () => {
    const capRepo = new CaptureRepository()
    const entryRepo = new EntryRepository()
    const studioRepo = new StudioRepository()
    const libRepo = new LibraryRepository()
    const mediaRepo = new MediaRepository()
    const spanRepo = new SpanRepository()
    const chapterRepo = new ChapterRepository()

    const cap = await capRepo.getCaptureById(captureId)
    if (!cap) {
      setCapture(null)
      return
    }
    setCapture(cap)
    setLabelInput(cap.labelAuto ? '' : cap.label)
    setTranscriptInput(cap.transcript ?? '')
    if (cap.type !== 'text' && !cap.transcript) {
      setTextTab('edit')
    }
    setAttachDate((prev) => prev || cap.date)

    const spanSourceType = cap.type === 'text' ? 'capture' : 'captureTranscript'
    const [capLinks, allJars, allTrinkets, allQubits, allLibraries, allItems, entriesOnCapDate, loadedSpans, chForDate, mRec] =
      await Promise.all([
        capRepo.getLinksForCapture(cap.id),
        studioRepo.getJars({ includeRetired: true }),
        studioRepo.getTrinkets(undefined, { includeRetired: true }),
        studioRepo.getQubits(undefined, { includeRetired: true }),
        libRepo.getAllLibraries(),
        libRepo.getAllItems(),
        entryRepo.getEntriesForDate(cap.date),
        spanRepo.getSpansForSource(spanSourceType, cap.id, { includeRejected: true }),
        chapterRepo.getChapterForDate(cap.date),
        cap.mediaId ? mediaRepo.getById(cap.mediaId) : Promise.resolve(undefined),
      ])

    setLinks(capLinks)
    setJars(allJars)
    setTrinkets(allTrinkets)
    setQubits(allQubits)
    setLibraries(allLibraries)
    setItems(allItems)
    setDayEntries(entriesOnCapDate)
    setSpans(loadedSpans)
    setIsCaptureClosed(chForDate?.status === 'closed')

    const entMap = new Map<string, Entry>()
    for (const e of entriesOnCapDate) entMap.set(e.id, e)
    for (const l of capLinks) {
      if (!entMap.has(l.entryId)) {
        const fetched = await entryRepo.getEntryById(l.entryId)
        if (fetched) entMap.set(fetched.id, fetched)
      }
    }
    setLinkedEntriesById(entMap)

    const primLink = capLinks.find((l) => !l.range)
    if (primLink) {
      const pAns = await new AnswerRepository().getAnswersForEntry(primLink.entryId)
      setPrimaryAnswers(pAns)
    } else {
      setPrimaryAnswers([])
    }

    const depthMap = new Map<string, number>()
    for (const e of entriesOnCapDate) {
      depthMap.set(e.id, await entryRepo.getEntryDepth(e.id).catch(() => 1))
    }
    setDepthByEntryId(depthMap)

    cleanupMediaUrl()
    setMediaRec(mRec ?? null)
    if (mRec) {
      const url = await getMediaUrl(mRec.id)
      if (url) {
        currentUrlRef.current = url
        setMediaUrl(url)
      }
    }
  }, [captureId, cleanupMediaUrl])

  useEffect(() => {
    void refreshKey
    void loadData()
    return () => cleanupMediaUrl()
  }, [loadData, cleanupMediaUrl, refreshKey])

  useEffect(() => {
    if (!attachModalOpen || !attachDate) return
    void new EntryRepository()
      .getEntriesForDate(attachDate)
      .then(setAttachCandidates)
      .catch(() => setAttachCandidates([]))
  }, [attachModalOpen, attachDate])

  useEffect(() => {
    if (!statusMsg) return
    const t = window.setTimeout(() => setStatusMsg(null), 2600)
    return () => window.clearTimeout(t)
  }, [statusMsg])

  const jarById = useMemo(() => new Map(jars.map((j) => [j.id, j])), [jars])
  const trinketById = useMemo(() => new Map(trinkets.map((t) => [t.id, t])), [trinkets])
  const itemsById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items])
  const librariesById = useMemo(() => new Map(libraries.map((l) => [l.id, l])), [libraries])
  const activeLibraries = useMemo(
    () => libraries.filter((l) => !l.deletedAt && !l.retired),
    [libraries]
  )
  const itemsByLibrary = useMemo(() => {
    const rec: Record<string, Item[]> = {}
    for (const it of items) {
      if (it.deletedAt || it.retired) continue
      rec[it.libraryId] = [...(rec[it.libraryId] ?? []), it]
    }
    return rec
  }, [items])

  const primaryLink = useMemo(() => links.find((l) => !l.range), [links])
  const primaryEntry = primaryLink ? linkedEntriesById.get(primaryLink.entryId) : undefined
  const unfiledTopLevelCount = useMemo(() => {
    if (!capture) return 0
    return links.filter((l) => {
      const e = linkedEntriesById.get(l.entryId)
      return Boolean(e && !e.parentEntryId && e.date === capture.date && !primaryLink)
    }).length
  }, [links, linkedEntriesById, capture, primaryLink])

  if (!capture) {
    return (
      <div className="flex flex-col h-full bg-[var(--color-bg)]">
        <div className="px-4 py-3 border-b-2 border-[var(--color-line)] bg-[var(--color-surface)] flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--color-ink)]"
          >
            <ArrowLeft size={15} />
            <span>Back to Inbox</span>
          </button>
        </div>
        <div className="flex-1 p-4 flex items-center justify-center">
          <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)]">
            Capture not found or deleted.
          </div>
        </div>
      </div>
    )
  }

  const isMediaQubitCompatible = (q: Qubit, capType: Capture['type']): boolean => {
    if (capType === 'voice') return q.kind === 'voice'
    if (capType === 'photo' || capType === 'video') {
      if (q.kind !== 'media') return false
      const allows = (q.config as { allows?: string }).allows ?? 'both'
      return allows === 'both' || allows === capType
    }
    return false
  }

  const workingText = capture.type === 'text' ? capture.text ?? '' : capture.transcript ?? ''
  const activeTrinkets = trinkets.filter((t) => {
    if (!isActiveOnDate(t, capture.date)) return false
    const jar = jarById.get(t.jarId)
    if (jar && (jar.deletedAt || !isActiveOnDate(jar, capture.date))) return false
    return true
  })
  const selectedTrinket = trinketById.get(pickedTrinketId)
  const selectedTrinketQubits = qubits.filter(
    (q) => q.trinketId === pickedTrinketId && isActiveOnDate(q, capture.date)
  )
  const compatibleTextQubits = selectedTrinketQubits.filter((q) => q.kind === 'text')
  const compatibleMediaQubits = selectedTrinketQubits.filter((q) =>
    isMediaQubitCompatible(q, capture.type)
  )

  const saveLabel = async (): Promise<Capture> => {
    const updated = await new CaptureRepository().updateCapture(capture.id, {
      label: labelInput,
      labelAuto: !labelInput.trim(),
    })
    setCapture(updated)
    setStatusMsg('Label saved')
    onChanged?.()
    return updated
  }

  const saveTranscript = async () => {
    const prevCount = spans.filter((s) => !s.rejected && !s.deletedAt).length
    const updated = await new CaptureRepository().updateCapture(capture.id, {
      transcript: transcriptInput,
    })
    setCapture(updated)
    setSelectedRange(null)
    setInspectedLayers(null)
    setTextTab('select')
    await loadData()
    const afterSpans = await new SpanRepository().getSpansForSource('captureTranscript', updated.id)
    if (afterSpans.length < prevCount) {
      setStatusMsg('Text version saved (tags adjusted for edits)')
    } else {
      setStatusMsg('Text version saved')
    }
    onChanged?.()
  }

  const handleKeepAsIs = async () => {
    const updated = await new CaptureRepository().updateCapture(capture.id, {
      status: 'kept',
    })
    setCapture(updated)
    setStatusMsg('Kept in archive')
    onChanged?.()
  }

  const openFileOrMakeModal = (mode: 'file' | 'make') => {
    const defaultTr = activeTrinkets[0]
    setPickedTrinketId(defaultTr?.id ?? '')
    if (mode === 'make' && primaryEntry) {
      const pDepth = depthByEntryId.get(primaryEntry.id) ?? 1
      setPickedParentId(pDepth < MAX_ENTRY_NESTING_DEPTH ? primaryEntry.id : '')
    } else {
      setPickedParentId('')
    }
    setMoveExistingChildren(true)

    const defaultQubits = defaultTr
      ? qubits.filter((q) => q.trinketId === defaultTr.id && isActiveOnDate(q, capture.date))
      : []
    const firstTextQ = defaultQubits.find((q) => q.kind === 'text')
    const firstMediaQ = defaultQubits.find((q) => isMediaQubitCompatible(q, capture.type))
    setUseTextQubitId(workingText.trim() && firstTextQ ? firstTextQ.id : '')
    setUseMediaQubitId(capture.mediaId && firstMediaQ ? firstMediaQ.id : '')
    setFileModalMode(mode)
  }

  const handleProceedToEntry = async () => {
    if (!selectedTrinket || !fileModalMode) return
    let effectiveCapture = capture
    if (isLabelDirty && !isCaptureClosed) {
      effectiveCapture = await saveLabel()
    }
    const initialAnswers: Record<string, unknown> = {}
    const sourceText =
      fileModalMode === 'make' && selectedRange ? selectedRange.quote : workingText.trim()
    if (useTextQubitId && sourceText) {
      initialAnswers[useTextQubitId] = sourceText
    }
    if (useMediaQubitId && effectiveCapture.mediaId) {
      initialAnswers[useMediaQubitId] = { mediaIds: [effectiveCapture.mediaId] }
    }

    const initialLabelText =
      fileModalMode === 'file' && !effectiveCapture.labelAuto && selectedTrinket.label.mode === 'text'
        ? effectiveCapture.label
        : fileModalMode === 'make' && selectedRange && selectedTrinket.label.mode === 'text'
          ? selectedRange.quote.slice(0, LIMITS.SHORT_TEXT)
          : undefined

    const mode = fileModalMode
    const range = mode === 'make' && selectedRange ? { start: selectedRange.start, end: selectedRange.end } : undefined
    const copiedSpans = useTextQubitId
      ? copySpansForExcerpt(spans, range)
      : undefined
    setFileModalMode(null)

    const existingNonRepeating = !selectedTrinket.repeats
      ? dayEntries.find((e) => !e.deletedAt && e.trinketId === selectedTrinket.id)
      : undefined

    onOpenEntry({
      date: effectiveCapture.date,
      trinketId: selectedTrinket.id,
      entryId: existingNonRepeating?.id,
      parentEntryId: existingNonRepeating ? existingNonRepeating.parentEntryId : (pickedParentId || undefined),
      initialLabelText,
      initialAnswers: Object.keys(initialAnswers).length > 0 ? initialAnswers : undefined,
      captureAttachContext: {
        captureId: effectiveCapture.id,
        mode,
        range,
        usedTextQubitId: useTextQubitId || undefined,
        usedMediaQubitId: useMediaQubitId || undefined,
        moveExistingChildren: mode === 'file' ? moveExistingChildren : false,
        copiedSpans,
      },
    })
  }

  const brackets: RangeBracket[] = links
    .filter((l): l is CaptureLink & { range: { start: number; end: number } } => Boolean(l.range))
    .map((l) => {
      const ent = linkedEntriesById.get(l.entryId)
      const tr = ent ? trinketById.get(ent.trinketId) : undefined
      const jar = tr ? jarById.get(tr.jarId) : undefined
      const entryLabel = ent ? getEntryDisplayLabel(ent, tr, itemsById) : tr?.title ?? 'Entry'
      return {
        id: l.id,
        start: l.range.start,
        end: l.range.end,
        label: entryLabel,
        subtitle: ent ? `"${workingText.slice(l.range.start, l.range.end)}"` : undefined,
        colorHex: getColorSwatch(jar?.color ?? 'amber')?.hex,
        onClick: ent
          ? () => onOpenEntry({ date: ent.date, trinketId: ent.trinketId, entryId: ent.id })
          : undefined,
        onUnlink: async () => {
          await new CaptureRepository().detachLink(l.id)
          setInspectedLayers(null)
          await loadData()
          onChanged?.()
        },
      }
    })

  const draftSpanItems: DraftSpanItem[] = spans.map((sp) => ({
    id: sp.id,
    start: sp.start,
    end: sp.end,
    quote: sp.quote,
    itemId: sp.itemId,
    rating: sp.rating,
    auto: sp.auto,
    rejected: sp.rejected,
  }))
  const tagHighlights = buildTagHighlights(draftSpanItems, librariesById, itemsById)
  const primaryAnswersByQubit: Record<string, AnswerValue | undefined> = {}
  for (const a of primaryAnswers) {
    primaryAnswersByQubit[a.qubitId] = a.value
  }
  const primaryQubits = primaryEntry
    ? qubits.filter((q) => q.trinketId === primaryEntry.trinketId && isActiveOnDate(q, capture.date))
    : []
  const relatedForPrimary = links
    .map((l) => linkedEntriesById.get(l.entryId))
    .filter((e): e is Entry => Boolean(e))
  const activeSpanSourceType = capture.type === 'text' ? 'capture' : 'captureTranscript'

  const TypeIcon =
    capture.type === 'text'
      ? FileText
      : capture.type === 'voice'
        ? Mic
        : capture.type === 'photo'
          ? Camera
          : Video

  return (
    <div className="flex flex-col h-full bg-[var(--color-bg)]">
      {/* Sticky Modal Header */}
      <div className="px-4 py-3 border-b-2 border-[var(--color-line)] bg-[var(--color-surface)] flex items-center justify-between gap-2 shrink-0">
        <button
          type="button"
          onClick={handleBackRequest}
          className="inline-flex items-center gap-1.5 text-xs font-bold text-[var(--color-ink)] hover:text-[var(--color-accent)]"
        >
          <ArrowLeft size={16} />
          <span>Back to Inbox</span>
        </button>

        <div className="flex items-center gap-1.5">
          <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]">
            {capture.status}
          </span>
          <button
            type="button"
            data-icon-id="entry_delete"
            aria-label={getIconAriaLabel('entry_delete')}
            onClick={() => setConfirmDeleteOpen(true)}
            className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-danger)]"
          >
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      {/* Scrollable Modal Body */}
      <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">

      {statusMsg && (
        <div
          role="status"
          className="rounded-xl border border-[var(--color-accent)]/40 bg-[var(--color-accent)]/10 px-3 py-2 text-xs font-semibold text-[var(--color-accent)]"
        >
          {statusMsg}
        </div>
      )}

      {/* Label & Metadata Card */}
      <div className="sticker-card p-4 space-y-2.5">
        <div className="flex items-center justify-between gap-2 text-[11px] text-[var(--color-ink-soft)]">
          <span className="inline-flex items-center gap-1.5 font-bold text-[var(--color-ink)]">
            <TypeIcon size={14} className="text-[var(--color-accent)]" />
            <span className="capitalize">{capture.type} capture</span>
          </span>
          <span>{formatDateTimeForUser(capture.at)}</span>
        </div>

        <div className="flex items-center gap-2">
          <input
            type="text"
            maxLength={LIMITS.SHORT_TEXT}
            aria-label="Capture label"
            value={labelInput}
            placeholder={capture.label}
            onChange={(e) => setLabelInput(e.target.value)}
            onBlur={() => void saveLabel()}
            className="flex-1 min-w-0 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs font-bold text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)]"
          />
          <button
            type="button"
            onClick={() => void saveLabel()}
            className="px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)]"
          >
            Save label
          </button>
        </div>
      </div>

      {/* Media Viewer Card (photo / video / voice player) */}
      {capture.mediaId && (
        <div className="sticker-card p-4 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-[var(--color-ink)]">
              {capture.type === 'voice'
                ? 'Recorded audio'
                : capture.type === 'photo'
                  ? 'Captured photo'
                  : 'Captured video'}
            </span>
            {mediaRec?.durationSec !== undefined && (
              <span className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
                {formatDurationSec(mediaRec.durationSec)}
              </span>
            )}
          </div>

          {!mediaUrl ? (
            <p className="text-xs text-[var(--color-ink-soft)] italic">
              Media file unavailable.
            </p>
          ) : capture.type === 'photo' ? (
            <button
              type="button"
              onClick={() => setPhotoViewerOpen(true)}
              className="w-full rounded-[var(--radius-m)] overflow-hidden border border-[var(--color-line)] bg-[var(--color-bg)]"
            >
              <img
                src={mediaUrl}
                alt={capture.label}
                className="w-full max-h-64 object-contain"
              />
            </button>
          ) : capture.type === 'video' ? (
            <video
              src={mediaUrl}
              controls
              playsInline
              className="w-full max-h-64 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-ink)]"
            />
          ) : (
            <VoiceAudioPlayer src={mediaUrl} audioClassName="w-full" />
          )}
        </div>
      )}

      {/* Capture Text / Transcript + Two-Tap Word Range Selector */}
      <div className="sticker-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[var(--color-ink)]">
            {capture.type === 'text' ? 'Original note (read-only)' : 'Text version'}
          </span>

          {capture.type !== 'text' && (
            <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5">
              {(['edit', 'select'] as const).map((tab) => (
                <button
                  key={tab}
                  type="button"
                  aria-pressed={textTab === tab}
                  onClick={() => setTextTab(tab)}
                  className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                    textTab === tab
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                      : 'text-[var(--color-ink-soft)]'
                  }`}
                >
                  {tab === 'edit' ? 'Edit text' : 'Select words'}
                </button>
              ))}
            </div>
          )}
        </div>

        {capture.type !== 'text' && textTab === 'edit' ? (
          <div className="space-y-2">
            <div className="flex justify-end">
              <DictationButton
                targetRef={transcriptAreaRef}
                value={transcriptInput}
                multiline
                maxLength={LIMITS.LONG_TEXT}
                onInsertText={setTranscriptInput}
              />
            </div>
            <textarea
              ref={transcriptAreaRef}
              rows={4}
              maxLength={LIMITS.LONG_TEXT}
              value={transcriptInput}
              onChange={(e) => setTranscriptInput(e.target.value)}
              placeholder="Write or dictate a text version..."
              className="w-full rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] p-2.5 text-xs text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)]"
            />
            <button
              type="button"
              onClick={() => void saveTranscript()}
              className="px-3.5 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
            >
              Save text version
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            {removedAutoUndoSpan && (
              <div
                role="status"
                className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-1.5 text-[11px] text-[var(--color-ink)]"
              >
                <span>Removed tag &ldquo;{removedAutoUndoSpan.quote}&rdquo;</span>
                <button
                  type="button"
                  onClick={async () => {
                    await new SpanRepository().restoreSpan(removedAutoUndoSpan.id)
                    setRemovedAutoUndoSpan(null)
                    await loadData()
                    onChanged?.()
                  }}
                  className="font-bold text-[var(--color-accent)]"
                >
                  Undo
                </button>
              </div>
            )}

            <WordRangeSelector
              text={workingText}
              selectedRange={selectedRange}
              brackets={brackets}
              tags={tagHighlights}
              disabled={isCaptureClosed}
              onSelectRange={(next) => {
                setSelectedRange(next)
                if (next) setInspectedLayers(null)
              }}
              onInspectLayers={(layers, activeIndex, anchorToken) => {
                setSelectedRange(null)
                setInspectedLayers({ layers, activeIndex, anchorToken })
              }}
            />

            {selectedRange && !isCaptureClosed && (
              <TagSelectionActionBar
                selectedRange={selectedRange}
                onOpenTagPicker={(tab) =>
                  setTagPickerState({ open: true, focusRating: tab === 'rate' })
                }
                onMakeEntry={() => openFileOrMakeModal('make')}
                onLinkEntry={() => setSpanLinkModalOpen(true)}
                onClear={() => setSelectedRange(null)}
              />
            )}

            {inspectedLayers && (
              <LayerInspectorCard
                layers={inspectedLayers.layers}
                activeIndex={inspectedLayers.activeIndex}
                anchorToken={inspectedLayers.anchorToken}
                tagRatingDisplay={tagRatingDisplay}
                itemsById={itemsById}
                librariesById={librariesById}
                allTrinkets={activeTrinkets}
                qubits={primaryQubits}
                answersByQubitId={primaryAnswersByQubit}
                relatedEntries={relatedForPrimary}
                dateEntries={dayEntries}
                date={capture.date}
                isClosedChapter={isCaptureClosed}
                isDraftOrUnfiled={!primaryEntry}
                onCycleLayer={() =>
                  setInspectedLayers((prev) =>
                    prev
                      ? { ...prev, activeIndex: (prev.activeIndex + 1) % prev.layers.length }
                      : null
                  )
                }
                onSelectWordAsRange={(tok) => {
                  setInspectedLayers(null)
                  setSelectedRange({
                    start: tok.start,
                    end: tok.end,
                    quote: workingText.slice(tok.start, tok.end),
                  })
                }}
                onUpdateTagRating={async (tag, nextRating) => {
                  await new SpanRepository().updateSpanRating(tag.id, nextRating)
                  await loadData()
                  onChanged?.()
                }}
                onRemoveTag={async (tag) => {
                  const origSpan = spans.find((s) => s.id === tag.id) ?? null
                  await new SpanRepository().removeSpan(tag.id)
                  setRemovedAutoUndoSpan(origSpan)
                  setInspectedLayers(null)
                  await loadData()
                  onChanged?.()
                }}
                onAddAliasFromTag={async (tag) => {
                  const it = itemsById.get(tag.itemId)
                  if (!it) return
                  const trimmedQuote = tag.quote.trim()
                  if (!trimmedQuote) return
                  const nextAliases = Array.from(new Set([...it.aliases, trimmedQuote]))
                  await new LibraryRepository().updateItemAliases(it.id, nextAliases)
                  await loadData()
                  setStatusMsg(`Added "${trimmedQuote}" as alias for ${it.name}`)
                  onChanged?.()
                }}
                onAddToQubit={
                  primaryEntry
                    ? async (tag, opt) => {
                        await applyTagToEntryQubit({
                          entryId: primaryEntry.id,
                          qubit: opt.qubit,
                          itemId: tag.itemId,
                          currentAnswers: primaryAnswersByQubit,
                        })
                        await loadData()
                        setStatusMsg(`${opt.buttonLabel} updated`)
                        onChanged?.()
                      }
                    : undefined
                }
                onTagToEntryShortcut={async (tag, sc) => {
                  await executeTagToEntryShortcut({
                    date: capture.date,
                    trinketId: sc.trinket.id,
                    itemId: tag.itemId,
                    range: { start: tag.start, end: tag.end },
                    quote: tag.quote,
                    captureContext: {
                      captureId: capture.id,
                      primaryEntryId: primaryEntry?.id,
                    },
                  })
                  setInspectedLayers(null)
                  await loadData()
                  setStatusMsg(`Created ${sc.buttonLabel}`)
                  onChanged?.()
                }}
                onClose={() => setInspectedLayers(null)}
              />
            )}
          </div>
        )}
      </div>

      {/* Primary Structuring Actions */}
      <div className="sticker-card p-4 space-y-2.5">
        <span className="text-xs font-bold text-[var(--color-ink)] block">Actions</span>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            onClick={() => openFileOrMakeModal('file')}
            className="py-2.5 px-3 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1.5"
          >
            <GitBranch size={13} />
            <span>File as</span>
          </button>

          <button
            type="button"
            onClick={() => setAttachModalOpen(true)}
            className="py-2.5 px-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] inline-flex items-center justify-center gap-1.5"
          >
            <Link2 size={13} />
            <span>Attach to existing</span>
          </button>

          <button
            type="button"
            disabled={capture.status === 'kept'}
            onClick={() => void handleKeepAsIs()}
            className="py-2.5 px-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <BookmarkCheck size={13} />
            <span>{capture.status === 'kept' ? 'Kept' : 'Keep as is'}</span>
          </button>
        </div>
      </div>

      {/* Linked Entries */}
      <div className="sticker-card p-4 space-y-2.5">
        <span className="text-xs font-bold text-[var(--color-ink)] block">
          Entries from this capture ({links.length})
        </span>

        {links.length === 0 ? (
          <p className="text-xs text-[var(--color-ink-soft)] italic">
            No entries attached yet. File this capture, attach it, or select text to make an entry.
          </p>
        ) : (
          <div className="space-y-2">
            {links.map((l) => {
              const ent = linkedEntriesById.get(l.entryId)
              const tr = ent ? trinketById.get(ent.trinketId) : undefined
              const quote = l.range ? workingText.slice(l.range.start, l.range.end) : null
              return (
                <div
                  key={l.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs"
                >
                  <button
                    type="button"
                    disabled={!ent}
                    onClick={() => {
                      if (ent) onOpenEntry({ date: ent.date, trinketId: ent.trinketId, entryId: ent.id })
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="font-bold text-[var(--color-ink)] block break-words whitespace-normal">
                      {ent ? getEntryDisplayLabel(ent, tr, itemsById) : tr?.title ?? 'Entry'}{' '}
                      <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                        ({l.range ? 'Excerpt' : 'Primary'})
                      </span>
                    </span>
                    {quote && (
                      <span className="text-[11px] text-[var(--color-ink-soft)] block break-words whitespace-normal">
                        &ldquo;{quote}&rdquo;
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    data-icon-id="entry_unlink"
                    aria-label={getIconAriaLabel('entry_unlink')}
                    onClick={async () => {
                      await new CaptureRepository().detachLink(l.id)
                      await loadData()
                      onChanged?.()
                    }}
                    className="p-1 text-[var(--color-ink-soft)] hover:text-[var(--color-danger)] shrink-0"
                  >
                    <X size={13} />
                  </button>
                </div>
              )
            })}
          </div>
        )}
      </div>
      </div>

      {/* File as / Make entry Modal */}
      {fileModalMode && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label={fileModalMode === 'file' ? 'File capture as entry' : 'Make entry from selection'}
        >
          <div className="w-full max-w-sm rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl max-h-[85vh] overflow-y-auto">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--color-line)] pb-2">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">
                {fileModalMode === 'file' ? 'File capture as entry' : 'Make entry from selection'}
              </h3>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close')}
                onClick={() => setFileModalMode(null)}
                className="p-1 rounded-full text-[var(--color-ink-soft)]"
              >
                <X size={14} />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <label className="block font-semibold text-[var(--color-ink-soft)]">
                Choose trinket
                <select
                  aria-label="Choose trinket"
                  value={pickedTrinketId}
                  onChange={(e) => {
                    const nextId = e.target.value
                    setPickedTrinketId(nextId)
                    const nextQubits = qubits.filter(
                      (q) => q.trinketId === nextId && isActiveOnDate(q, capture.date)
                    )
                    const tq = nextQubits.find((q) => q.kind === 'text')
                    const mq = nextQubits.find((q) => isMediaQubitCompatible(q, capture.type))
                    setUseTextQubitId(workingText.trim() && tq ? tq.id : '')
                    setUseMediaQubitId(capture.mediaId && mq ? mq.id : '')
                  }}
                  className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-2 text-xs font-semibold text-[var(--color-ink)]"
                >
                  {activeTrinkets.map((t) => {
                    const j = jarById.get(t.jarId)
                    return (
                      <option key={t.id} value={t.id}>
                        {j ? `${j.title} · ` : ''}{t.title}
                      </option>
                    )
                  })}
                </select>
              </label>

              {selectedTrinket &&
                !selectedTrinket.repeats &&
                dayEntries.some((e) => !e.deletedAt && e.trinketId === selectedTrinket.id) && (
                  <p className="text-[11px] font-semibold text-[var(--color-accent)]">
                    Already logged today — opens existing entry and fills empty fields only.
                  </p>
                )}

              {!(fileModalMode === 'make' && primaryEntry) && (
                <label className="block font-semibold text-[var(--color-ink-soft)]">
                  Inside parent entry (optional)
                  <select
                    aria-label="Parent entry"
                    value={pickedParentId}
                    onChange={(e) => setPickedParentId(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-2 text-xs font-semibold text-[var(--color-ink)]"
                  >
                    <option value="">None (top-level entry)</option>
                    {dayEntries.map((ent) => {
                      const d = depthByEntryId.get(ent.id) ?? 1
                      const atLimit = d >= MAX_ENTRY_NESTING_DEPTH
                      const tr = trinketById.get(ent.trinketId)
                      const entLabel = getEntryDisplayLabel(ent, tr, itemsById)
                      const suffix = tr && entLabel !== tr.title ? ` — ${tr.title}` : ''
                      return (
                        <option key={ent.id} value={ent.id} disabled={atLimit}>
                          {entLabel}{suffix}{atLimit ? ' (Depth 3 limit reached)' : ` (Level ${d})`}
                        </option>
                      )
                    })}
                  </select>
                </label>
              )}

              {fileModalMode === 'make' && primaryEntry && (
                <p className="text-[11px] font-semibold text-[var(--color-accent)]">
                  {(depthByEntryId.get(primaryEntry.id) ?? 1) < MAX_ENTRY_NESTING_DEPTH
                    ? `Will nest inside primary entry "${trinketById.get(primaryEntry.trinketId)?.title ?? 'Entry'}".`
                    : 'Primary entry is already at depth 3; created at top level.'}
                </p>
              )}

              {compatibleTextQubits.length > 0 && workingText.trim().length > 0 && (
                <div className="space-y-1 pt-1">
                  <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--color-ink)]">
                    <input
                      type="checkbox"
                      checked={Boolean(useTextQubitId)}
                      onChange={(e) =>
                        setUseTextQubitId(e.target.checked ? compatibleTextQubits[0].id : '')
                      }
                    />
                    <span>Use text into qubit</span>
                  </label>
                  {useTextQubitId && (
                    <select
                      aria-label="Target text qubit"
                      value={useTextQubitId}
                      onChange={(e) => setUseTextQubitId(e.target.value)}
                      className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                    >
                      {compatibleTextQubits.map((q) => (
                        <option key={q.id} value={q.id}>
                          {q.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {compatibleMediaQubits.length > 0 && capture.mediaId && (
                <div className="space-y-1 pt-1">
                  <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--color-ink)]">
                    <input
                      type="checkbox"
                      checked={Boolean(useMediaQubitId)}
                      onChange={(e) =>
                        setUseMediaQubitId(e.target.checked ? compatibleMediaQubits[0].id : '')
                      }
                    />
                    <span>Use media into qubit (shared, not copied)</span>
                  </label>
                  {useMediaQubitId && (
                    <select
                      aria-label="Target media qubit"
                      value={useMediaQubitId}
                      onChange={(e) => setUseMediaQubitId(e.target.value)}
                      className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                    >
                      {compatibleMediaQubits.map((q) => (
                        <option key={q.id} value={q.id}>
                          {q.title}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              )}

              {fileModalMode === 'file' && unfiledTopLevelCount > 0 && (
                <label className="inline-flex items-center gap-1.5 font-semibold text-[var(--color-ink)] pt-1">
                  <input
                    type="checkbox"
                    checked={moveExistingChildren}
                    onChange={(e) => setMoveExistingChildren(e.target.checked)}
                  />
                  <span>
                    Move {unfiledTopLevelCount} unfiled excerpt {unfiledTopLevelCount === 1 ? 'entry' : 'entries'} inside
                  </span>
                </label>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[var(--color-line)]">
              <button
                type="button"
                onClick={() => setFileModalMode(null)}
                className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={!selectedTrinket}
                onClick={handleProceedToEntry}
                className="px-4 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-45"
              >
                <Check size={13} />
                <span>Open entry</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Attach to existing entry Modal */}
      {attachModalOpen && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Attach capture to existing entry"
        >
          <div className="w-full max-w-sm rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl max-h-[80vh] flex flex-col">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--color-line)] pb-2">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">Attach to entry</h3>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close')}
                onClick={() => setAttachModalOpen(false)}
                className="p-1 rounded-full text-[var(--color-ink-soft)]"
              >
                <X size={14} />
              </button>
            </div>

            <label className="text-xs font-semibold text-[var(--color-ink-soft)]">
              Date ({attachDate ? formatDateForUser(attachDate) : ''})
              <input
                type="date"
                value={attachDate}
                onChange={(e) => setAttachDate(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
              />
            </label>

            <div className="flex-1 min-h-0 overflow-y-auto space-y-1.5">
              {attachCandidates.length === 0 ? (
                <p className="text-xs text-[var(--color-ink-soft)] italic py-4 text-center">
                  No entries on this date.
                </p>
              ) : (
                attachCandidates.map((ent) => {
                  const tr = trinketById.get(ent.trinketId)
                  const entLabel = getEntryDisplayLabel(ent, tr, itemsById)
                  const suffix = tr && entLabel !== tr.title ? ` — ${tr.title}` : ''
                  const alreadyLinked = links.some((l) => l.entryId === ent.id && !l.range)
                  return (
                    <button
                      key={ent.id}
                      type="button"
                      disabled={alreadyLinked}
                      onClick={async () => {
                        await new CaptureRepository().attachToEntry({
                          captureId: capture.id,
                          entryId: ent.id,
                        })
                        setAttachModalOpen(false)
                        await loadData()
                        onChanged?.()
                      }}
                      className="w-full text-left rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-ink)] hover:border-[var(--color-accent)] disabled:opacity-45"
                    >
                      {entLabel}{suffix}
                      {alreadyLinked ? ' (Already attached)' : ''}
                    </button>
                  )
                })
              )}
            </div>
          </div>
        </div>
      )}

      {/* Delete confirmation */}
      {confirmDeleteOpen && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Delete capture confirmation"
        >
          <div className="w-full max-w-xs rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Delete this capture?</h3>
            <p className="text-xs text-[var(--color-ink-soft)]">
              Removes the capture and its attachment links only. Entries already made from it stay intact.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteOpen(false)}
                className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await new CaptureRepository().softDeleteCapture(capture.id)
                  setConfirmDeleteOpen(false)
                  onChanged?.()
                  onBack()
                }}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--color-danger)] text-[var(--color-on-danger,var(--color-on-accent,white))] text-xs font-bold"
              >
                Move to Trash
              </button>
            </div>
          </div>
        </div>
      )}

      {photoViewerOpen && mediaUrl && capture.type === 'photo' && (
        <PhotoViewer
          isOpen={photoViewerOpen}
          photos={[{ id: capture.id, url: mediaUrl, caption: capture.label, date: capture.date }]}
          onClose={() => setPhotoViewerOpen(false)}
        />
      )}

      <TagPickerModal
        isOpen={tagPickerState.open}
        selectedQuote={selectedRange?.quote ?? ''}
        entryDate={capture.date}
        libraries={activeLibraries}
        itemsByLibrary={itemsByLibrary}
        tagRatingDisplay={tagRatingDisplay}
        focusRatingFirst={tagPickerState.focusRating}
        onConfirm={async ({ item, rating, addAlias }) => {
          if (!selectedRange) return
          if (addAlias) {
            const trimmedQuote = selectedRange.quote.trim()
            if (trimmedQuote && !item.aliases.some((a) => a.toLowerCase() === trimmedQuote.toLowerCase())) {
              await new LibraryRepository().updateItemAliases(item.id, [...item.aliases, trimmedQuote])
            }
          }
          await new SpanRepository().createSpan({
            sourceType: activeSpanSourceType,
            sourceId: capture.id,
            date: capture.date,
            start: selectedRange.start,
            end: selectedRange.end,
            quote: selectedRange.quote,
            itemId: item.id,
            rating,
            auto: false,
          })
          setSelectedRange(null)
          await loadData()
          onChanged?.()
        }}
        onClose={() => setTagPickerState({ open: false, focusRating: false })}
      />

      <LinkExistingEntryModal
        isOpen={spanLinkModalOpen}
        defaultDate={capture.date}
        selectedQuote={selectedRange?.quote ?? ''}
        trinketsById={trinketById}
        itemsById={itemsById}
        onPickEntry={async (ent) => {
          if (!selectedRange) return
          await new CaptureRepository().attachToEntry({
            captureId: capture.id,
            entryId: ent.id,
            range: { start: selectedRange.start, end: selectedRange.end },
            markFiled: false,
          })
          setSelectedRange(null)
          await loadData()
          setStatusMsg('Linked entry to selected span')
          onChanged?.()
        }}
        onClose={() => setSpanLinkModalOpen(false)}
      />

      {unsavedExitOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Unsaved capture edits"
        >
          <div className="w-full max-w-xs rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Unsaved edits</h3>
            <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
              Save your changes to this capture before going back to Inbox?
            </p>
            <div className="flex flex-col gap-1.5">
              <button
                type="button"
                onClick={async () => {
                  if (isLabelDirty) await saveLabel()
                  if (isTranscriptDirty) await saveTranscript()
                  setUnsavedExitOpen(false)
                  onBack()
                }}
                className="w-full py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
              >
                Save &amp; Go Back
              </button>
              <button
                type="button"
                onClick={() => {
                  setUnsavedExitOpen(false)
                  onBack()
                }}
                className="w-full py-2 rounded-xl border border-[var(--color-danger)]/50 text-[var(--color-danger)] text-xs font-bold"
              >
                Discard edits
              </button>
              <button
                type="button"
                onClick={() => setUnsavedExitOpen(false)}
                className="w-full py-1.5 rounded-xl border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
              >
                Keep editing
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
