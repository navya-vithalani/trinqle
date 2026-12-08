import { useState, useEffect, useMemo, useCallback } from 'react'
import type {
  Section,
  Question,
  Part,
  Day,
  DayRating,
  Answer,
  AnswerValue,
  AnswerLink,
  Cycle,
  Item,
  LibraryConfig,
  Chapter,
} from '../../data/types'
import { WORDS_LIBRARY_ID } from '../../data/types'
import type { ColorKey } from '../../core/colors'
import {
  FormRepository,
  DayRepository,
  CycleRepository,
  ChapterRepository,
  LibraryRepository,
} from '../../data/repositories'
import {
  checkCompleteness,
  checkOverlappingTimeRanges,
  isQuestionVisible,
  type ChapterBounds,
} from '../../core/formEngine'
import { loadCustomStickerItems, type StickerItem } from '../../core/stickers'
import { generateUUIDv7 } from '../../core/ids'
import { getLocalTimeZone } from '../../core/logicalDay'
import { loadAppSettings, triggerHapticTick } from '../../core/settings'
import { getDayBoundaryMinutes } from '../../core/sessions'
import { runNativeAutoBackup } from '../../core/native/autoBackup'

export interface UseNightlyFormParams {
  isOpen: boolean
  date: string
  chapterId: string
  todayLogicalDate: string
  readOnly?: boolean
  lockedClosed?: boolean
  initialPartId?: string
  onSaved: () => void
  onClose: () => void
}

function isCycleActiveOnDate(cycles: Cycle[], date: string): boolean {
  return cycles.some((c) => !c.deletedAt && c.startDate <= date && (!c.endDate || date <= c.endDate))
}

/**
 * Produces a deterministic snapshot string of editable day fields so edits
 * (including sticker-only changes) reliably set `Day.editedAt`.
 */
export function buildDayEditSnapshot(params: {
  answers: Record<string, Record<number, AnswerValue>>
  title: string
  highlights: string
  stickerId?: string
  dayRating?: DayRating
  wordItemId?: string
  colorKey?: ColorKey
}): string {
  return JSON.stringify({
    answers: params.answers,
    title: params.title.trim(),
    highlights: params.highlights.trim(),
    stickerId: params.stickerId,
    dayRating: params.dayRating,
    wordItemId: params.wordItemId,
    colorKey: params.colorKey,
  })
}

export function useNightlyForm({
  isOpen,
  date,
  chapterId,
  todayLogicalDate,
  readOnly = false,
  lockedClosed = false,
  initialPartId,
  onSaved,
  onClose,
}: UseNightlyFormParams) {
  const [step, setStep] = useState<'header' | 'questions'>('header')
  const [activeSectionId, setActiveSectionId] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState<boolean>(true)
  const [isReadOnly, setIsReadOnly] = useState<boolean>(readOnly || lockedClosed)

  // Day header state
  const [title, setTitle] = useState('')
  const [highlights, setHighlights] = useState('')
  const [stickerId, setStickerId] = useState<string | undefined>(undefined)
  const [dayRating, setDayRating] = useState<DayRating | undefined>(undefined)
  const [wordItemId, setWordItemId] = useState<string | undefined>(undefined)
  const [colorKey, setColorKey] = useState<ColorKey | undefined>(undefined)
  const [wordItems, setWordItems] = useState<Item[]>([])
  const [customStickers, setCustomStickers] = useState<StickerItem[]>([])

  // Form schema & chapter bounds
  const [sections, setSections] = useState<Section[]>([])
  const [questions, setQuestions] = useState<Question[]>([])
  const [parts, setParts] = useState<Part[]>([])
  const [chapterBounds, setChapterBounds] = useState<ChapterBounds | undefined>(undefined)

  // Cycle state for the form's date
  const [allCycles, setAllCycles] = useState<Cycle[]>([])

  // Answers state: partId -> instance -> AnswerValue
  const [answersMap, setAnswersMap] = useState<Record<string, Record<number, AnswerValue>>>({})
  const [existingAnswerMeta, setExistingAnswerMeta] = useState<
    Record<string, Record<number, { id: string; createdAt: number }>>
  >({})
  const [repeatingSessions, setRepeatingSessions] = useState<Record<string, number[]>>({})
  const [activeSessionIndex, setActiveSessionIndex] = useState<Record<string, number>>({})

  // Validation highlight pulse & save hint
  const [pulsingPartId, setPulsingPartId] = useState<string | null>(null)
  const [validationMessage, setValidationMessage] = useState<string | null>(null)
  const [showHeaderValidation, setShowHeaderValidation] = useState(false)
  const [dayBoundaryMinutes, setDayBoundaryMinutes] = useState(180)
  const [hapticsEnabled, setHapticsEnabled] = useState(true)

  // Baseline for Edited flag detection
  const [existingDayRecord, setExistingDayRecord] = useState<Day | null>(null)
  const [initialSnapshotJson, setInitialSnapshotJson] = useState<string>('')

  const isBackfill = date < todayLogicalDate

  const formRepo = useMemo(() => new FormRepository(), [])
  const dayRepo = useMemo(() => new DayRepository(), [])
  const cycleRepo = useMemo(() => new CycleRepository(), [])
  const chapterRepo = useMemo(() => new ChapterRepository(), [])
  const libraryRepo = useMemo(() => new LibraryRepository(), [])

  useEffect(() => {
    setIsReadOnly(readOnly || lockedClosed)
  }, [readOnly, lockedClosed])

  useEffect(() => {
    if (!isOpen) return
    let cancelled = false

    async function loadData() {
      setIsLoading(true)
      try {
        const [allSecs, allQs, allParts, cycles, customSts, ch, words, settings] = await Promise.all([
          formRepo.getSections(date),
          formRepo.getQuestions(date),
          formRepo.getParts(date),
          cycleRepo.getAllCycles(),
          loadCustomStickerItems(),
          chapterRepo.getChapterById(chapterId),
          libraryRepo.getItems(WORDS_LIBRARY_ID),
          loadAppSettings().catch(() => null),
        ])

        if (cancelled) return
        if (settings) {
          setDayBoundaryMinutes(
            getDayBoundaryMinutes(settings.formWindowStart, settings.formWindowEnd)
          )
          setHapticsEnabled(Boolean(settings.haptics))
        }
        setSections(allSecs)
        setQuestions(allQs)
        setParts(allParts)
        setAllCycles(cycles)
        setCustomStickers(customSts)
        setWordItems(words)
        setValidationMessage(null)
        setShowHeaderValidation(false)
        setPulsingPartId(null)
        setActiveSectionId(null)
        if (!initialPartId) {
          setStep('header')
        }

      if (ch) {
        const chap = ch as Chapter
        setChapterBounds({
          startDate: chap.startDate,
          endDate:
            chap.status === 'closed'
              ? chap.endDate || chap.plannedEndDate
              : chap.plannedEndDate,
        })
      } else {
        setChapterBounds(undefined)
      }

      const initSessions: Record<string, number[]> = {}
      allQs.forEach((q: Question) => {
        if (q.repeats) initSessions[q.id] = [0]
      })

      const existingDay = await dayRepo.getDay(date)
      if (existingDay) {
        setExistingDayRecord(existingDay)
        setTitle(existingDay.title || '')
        setHighlights(existingDay.highlights || '')
        setStickerId(existingDay.stickerId)
        setDayRating(existingDay.dayRating)
        setWordItemId(existingDay.wordItemId)
        setColorKey(existingDay.colorKey)

        const existingAnswers = await dayRepo.getAnswersForDate(date)
        const loadedAnswers: Record<string, Record<number, AnswerValue>> = {}
        const loadedMeta: Record<string, Record<number, { id: string; createdAt: number }>> = {}
        const loadedSessions: Record<string, Set<number>> = {}

        existingAnswers.forEach((a) => {
          if (!loadedAnswers[a.partId]) loadedAnswers[a.partId] = {}
          loadedAnswers[a.partId][a.instance] = a.value

          if (!loadedMeta[a.partId]) loadedMeta[a.partId] = {}
          loadedMeta[a.partId][a.instance] = { id: a.id, createdAt: a.createdAt }

          if (!loadedSessions[a.questionId]) loadedSessions[a.questionId] = new Set()
          loadedSessions[a.questionId].add(a.instance)
        })

        setAnswersMap(loadedAnswers)
        setExistingAnswerMeta(loadedMeta)
        const sessionsRecord: Record<string, number[]> = {}
        Object.entries(loadedSessions).forEach(([qId, insts]) => {
          sessionsRecord[qId] = Array.from(insts).sort((a, b) => a - b)
        })
        setRepeatingSessions({ ...initSessions, ...sessionsRecord })
        setActiveSessionIndex({})

        setInitialSnapshotJson(
          buildDayEditSnapshot({
            answers: loadedAnswers,
            title: existingDay.title || '',
            highlights: existingDay.highlights || '',
            stickerId: existingDay.stickerId,
            dayRating: existingDay.dayRating,
            wordItemId: existingDay.wordItemId,
            colorKey: existingDay.colorKey,
          })
        )
      } else {
        setExistingDayRecord(null)
        setExistingAnswerMeta({})
        setInitialSnapshotJson('')
        const draftKey = `trinqle_draft_${date}`
        const savedDraft = localStorage.getItem(draftKey)
        const applyFreshDefaults = () => {
          setTitle('')
          setHighlights('')
          setStickerId(undefined)
          setDayRating(undefined)
          setWordItemId(undefined)
          setColorKey(undefined)
          setAnswersMap({})
          setRepeatingSessions(initSessions)
          setActiveSessionIndex({})
          setStep('header')
        }

        if (savedDraft) {
          try {
            const parsed = JSON.parse(savedDraft) as {
              title?: string
              highlights?: string
              stickerId?: string
              dayRating?: DayRating
              wordItemId?: string
              colorKey?: ColorKey
              answers?: Record<string, Record<number, AnswerValue>>
              sessions?: Record<string, number[]>
            }
            setTitle(parsed.title || '')
            setHighlights(parsed.highlights || '')
            setStickerId(parsed.stickerId)
            setDayRating(parsed.dayRating)
            setWordItemId(parsed.wordItemId)
            setColorKey(parsed.colorKey)
            setAnswersMap(parsed.answers || {})
            setRepeatingSessions(parsed.sessions || initSessions)
          } catch {
            applyFreshDefaults()
          }
        } else {
          applyFreshDefaults()
        }
      }
      if (!cancelled) {
        if (initialPartId) {
          const targetPart = allParts.find((p) => p.id === initialPartId)
          if (targetPart) {
            const targetQ = allQs.find((q) => q.id === targetPart.questionId)
            const topQ = targetQ?.parentId
              ? allQs.find((q) => q.id === targetQ.parentId) || targetQ
              : targetQ
            if (topQ?.sectionId) {
              setActiveSectionId(topQ.sectionId)
            }
            setStep('questions')
            setPulsingPartId(initialPartId)
            requestAnimationFrame(() => {
              setTimeout(() => {
                document.getElementById(`part-tile-${initialPartId}`)?.scrollIntoView({
                  behavior: 'smooth',
                  block: 'center',
                })
              }, 80)
            })
            setTimeout(() => {
              setPulsingPartId((prev) => (prev === initialPartId ? null : prev))
            }, 1500)
          }
        }
      }
      } catch (err: unknown) {
        if (!cancelled) {
          setValidationMessage(
            err instanceof Error ? err.message : 'Unable to load this day form.'
          )
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }

    loadData()
    return () => {
      cancelled = true
    }
  }, [isOpen, date, chapterId, initialPartId, formRepo, dayRepo, cycleRepo, chapterRepo, libraryRepo])

  // Ephemeral crash-recovery draft autosave for unsaved entries
  useEffect(() => {
    if (!isOpen || existingDayRecord || isReadOnly) return
    const draftKey = `trinqle_draft_${date}`
    const draft = {
      title,
      highlights,
      stickerId,
      dayRating,
      wordItemId,
      colorKey,
      answers: answersMap,
      sessions: repeatingSessions,
    }
    localStorage.setItem(draftKey, JSON.stringify(draft))
  }, [
    isOpen,
    existingDayRecord,
    isReadOnly,
    date,
    title,
    highlights,
    stickerId,
    dayRating,
    wordItemId,
    colorKey,
    answersMap,
    repeatingSessions,
  ])

  const cycleActive = useMemo(() => isCycleActiveOnDate(allCycles, date), [allCycles, date])

  const currentAnswerArray: Answer[] = useMemo(() => {
    const out: Answer[] = []
    Object.entries(answersMap).forEach(([partId, instMap]) => {
      const part = parts.find((p) => p.id === partId)
      if (!part) return
      Object.entries(instMap).forEach(([instStr, val]) => {
        const inst = parseInt(instStr, 10)
        out.push({
          id: `${date}:${partId}:${inst}`,
          date,
          questionId: part.questionId,
          partId,
          instance: inst,
          value: val,
          createdAt: 0,
          updatedAt: 0,
        })
      })
    })
    return out
  }, [answersMap, parts, date])

  const visibleSectionGroups = useMemo(() => {
    const snapshot = { sections, questions, parts }
    const sortedSections = [...sections].sort((a, b) => a.order - b.order)
    const visibleTopQuestions = questions
      .filter(
        (q) =>
          !q.parentId &&
          isQuestionVisible(q, snapshot, currentAnswerArray, date, cycleActive, 0, new Set(), chapterBounds)
      )
      .sort((a, b) => a.order - b.order)

    const sectionOrder = new Set(sortedSections.map((s) => s.id))
    const groups = sortedSections
      .map((sec) => ({
        id: sec.id,
        name: sec.name,
        questions: visibleTopQuestions.filter((q) => q.sectionId === sec.id),
      }))
      .filter((g) => g.questions.length > 0)

    const orphanQs = visibleTopQuestions.filter((q) => !sectionOrder.has(q.sectionId))
    if (orphanQs.length > 0) {
      groups.push({ id: '__other__', name: 'Other', questions: orphanQs })
    }
    return groups
  }, [sections, questions, parts, currentAnswerArray, date, cycleActive, chapterBounds])

  const resolvedActiveSectionId = useMemo(() => {
    if (visibleSectionGroups.length === 0) return null
    if (activeSectionId && visibleSectionGroups.some((g) => g.id === activeSectionId)) {
      return activeSectionId
    }
    return visibleSectionGroups[0].id
  }, [visibleSectionGroups, activeSectionId])

  const completeness = useMemo(
    () =>
      checkCompleteness(
        { sections, questions, parts },
        date,
        currentAnswerArray,
        cycleActive,
        chapterBounds
      ),
    [sections, questions, parts, date, currentAnswerArray, cycleActive, chapterBounds]
  )

  const overlappingQuestionIds = useMemo(() => {
    const overlapping = new Set<string>()
    const timeRangesByQuestion = new Map<
      string,
      { start: string; end: string; crossesMidnight: boolean }[]
    >()
    for (const a of currentAnswerArray) {
      if (a.value && typeof a.value === 'object' && 'start' in a.value && 'end' in a.value) {
        const val = a.value as { start: string; end: string; crossesMidnight?: boolean }
        const list = timeRangesByQuestion.get(a.questionId) || []
        list.push({
          start: val.start,
          end: val.end,
          crossesMidnight: Boolean(val.crossesMidnight),
        })
        timeRangesByQuestion.set(a.questionId, list)
      }
    }
    for (const [qId, list] of timeRangesByQuestion.entries()) {
      if (checkOverlappingTimeRanges(list, dayBoundaryMinutes)) {
        overlapping.add(qId)
      }
    }
    return overlapping
  }, [currentAnswerArray, dayBoundaryMinutes])

  const handleAnswerChange = useCallback(
    (partId: string, instance: number, value: AnswerValue) => {
      if (isReadOnly) return
      setValidationMessage(null)
      setAnswersMap((prev) => ({
        ...prev,
        [partId]: {
          ...(prev[partId] || {}),
          [instance]: value,
        },
      }))
    },
    [isReadOnly]
  )

  const addSession = useCallback(
    (qId: string) => {
      if (isReadOnly) return
      setRepeatingSessions((prev) => {
        const existing = prev[qId] || [0]
        const nextInst = existing.length > 0 ? Math.max(...existing) + 1 : 0
        return { ...prev, [qId]: [...existing, nextInst] }
      })
    },
    [isReadOnly]
  )

  const removeSession = useCallback(
    (qId: string, instance: number) => {
      if (isReadOnly) return
      setRepeatingSessions((prev) => {
        const existing = prev[qId] || [0]
        if (existing.length <= 1) return prev
        return { ...prev, [qId]: existing.filter((i) => i !== instance) }
      })

      setAnswersMap((prev) => {
        const updated = { ...prev }
        const qParts = parts.filter((p) => p.questionId === qId)
        qParts.forEach((p) => {
          if (updated[p.id]) {
            const nextInstMap = { ...updated[p.id] }
            delete nextInstMap[instance]
            updated[p.id] = nextInstMap
          }
        })
        return updated
      })
    },
    [isReadOnly, parts]
  )

  const addWordItem = useCallback(
    async (rawWord: string): Promise<Item | null> => {
      const trimmed = rawWord.trim()
      if (!trimmed) return null
      const existing = wordItems.find((w) => w.name.toLowerCase() === trimmed.toLowerCase())
      if (existing) {
        setWordItemId(existing.id)
        return existing
      }
      const created = await libraryRepo.createItem(WORDS_LIBRARY_ID, trimmed)
      setWordItems((prev) => [...prev, created])
      setWordItemId(created.id)
      return created
    },
    [libraryRepo, wordItems]
  )

  const saveDraftNow = useCallback(() => {
    if (existingDayRecord || isReadOnly) return
    const draftKey = `trinqle_draft_${date}`
    const draft = {
      title,
      highlights,
      stickerId,
      dayRating,
      wordItemId,
      colorKey,
      answers: answersMap,
      sessions: repeatingSessions,
    }
    localStorage.setItem(draftKey, JSON.stringify(draft))
  }, [
    existingDayRecord,
    isReadOnly,
    date,
    title,
    highlights,
    stickerId,
    dayRating,
    wordItemId,
    colorKey,
    answersMap,
    repeatingSessions,
  ])

  const refreshCycles = useCallback(async () => {
    const freshCycles = await cycleRepo.getAllCycles()
    setAllCycles(freshCycles)
  }, [cycleRepo])

  const reloadStickers = useCallback(() => {
    loadCustomStickerItems().then(setCustomStickers).catch(() => {})
  }, [])

  const scrollToAndPulseMissingPart = useCallback((partId: string) => {
    setPulsingPartId(partId)
    setStep('questions')
    const missingPart = parts.find((p) => p.id === partId)
    if (missingPart) {
      const partQ = questions.find((q) => q.id === missingPart.questionId)
      const topQ = partQ?.parentId ? questions.find((q) => q.id === partQ.parentId) || partQ : partQ
      if (topQ) {
        const targetGroup = visibleSectionGroups.find((g) => g.questions.some((q) => q.id === topQ.id))
        if (targetGroup) {
          setActiveSectionId(targetGroup.id)
        }
      }
    }
    setValidationMessage(
      missingPart ? `Please fill "${missingPart.label}" before saving.` : 'Please answer core parts before saving.'
    )
    requestAnimationFrame(() => {
      setTimeout(() => {
        const el = document.getElementById(`part-tile-${partId}`)
        el?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }, 60)
    })
    setTimeout(() => {
      setPulsingPartId((prev) => (prev === partId ? null : prev))
    }, 1500)
  }, [parts, questions, visibleSectionGroups])

  const attemptSave = useCallback(async () => {
    if (isReadOnly) {
      onClose()
      return
    }

    const missingTitle = !title.trim()
    const missingRating = dayRating === undefined
    if (missingTitle || missingRating) {
      setShowHeaderValidation(true)
      setStep('header')
      setValidationMessage(
        missingTitle && missingRating
          ? 'Please enter a Day Headline and pick a Day Rating before saving.'
          : missingTitle
            ? 'Please enter a Day Headline before saving.'
            : 'Please pick a Day Rating before saving.'
      )
      return
    }

    if (!completeness.complete && completeness.missingPartIds.length > 0) {
      scrollToAndPulseMissingPart(completeness.missingPartIds[0])
      return
    }

    const now = Date.now()
    const finalAnswers: Answer[] = []
    const finalLinks: AnswerLink[] = []

    Object.entries(answersMap).forEach(([partId, instMap]) => {
      const part = parts.find((p) => p.id === partId)
      if (!part) return

      Object.entries(instMap).forEach(([instStr, val]) => {
        const inst = parseInt(instStr, 10)
        if (val === undefined || val === null) return

        const priorMeta = existingAnswerMeta[partId]?.[inst]
        const ansId = priorMeta?.id || generateUUIDv7(now)
        finalAnswers.push({
          id: ansId,
          date,
          questionId: part.questionId,
          partId,
          instance: inst,
          value: val,
          createdAt: priorMeta?.createdAt ?? now,
          updatedAt: now,
        })

        if (part.kind === 'library') {
          const libId = (part.config as Partial<LibraryConfig> | undefined)?.libraryId || ''
          const idList = Array.isArray(val)
            ? val
            : typeof val === 'string' && val.trim()
              ? [val.trim()]
              : []
          idList.forEach((itemId) => {
            if (typeof itemId === 'string' && itemId) {
              finalLinks.push({
                id: generateUUIDv7(now),
                answerId: ansId,
                date,
                libraryId: libId,
                itemId,
                createdAt: now,
                updatedAt: now,
              })
            }
          })
        }
      })
    })

    const currentSnapshotJson = buildDayEditSnapshot({
      answers: answersMap,
      title,
      highlights,
      stickerId,
      dayRating,
      wordItemId,
      colorKey,
    })
    const hasActualChanges =
      Boolean(existingDayRecord) &&
      initialSnapshotJson !== '' &&
      initialSnapshotJson !== currentSnapshotJson

    const dayRecord: Day = {
      date,
      chapterId,
      title: title.trim() || undefined,
      highlights: highlights.trim() || undefined,
      stickerId,
      dayRating,
      wordItemId,
      colorKey,
      backfilled: existingDayRecord ? existingDayRecord.backfilled : isBackfill,
      filledAt: existingDayRecord ? existingDayRecord.filledAt : now,
      editedAt: hasActualChanges ? now : existingDayRecord?.editedAt,
      updatedAt: now,
      tz: getLocalTimeZone(),
    }

    await dayRepo.saveDay(dayRecord, finalAnswers, finalLinks, {
      replacePartIds: parts.map((p) => p.id),
    })
    triggerHapticTick(hapticsEnabled, 18, 'success')
    localStorage.removeItem(`trinqle_draft_${date}`)
    void runNativeAutoBackup('day_saved')
    onSaved()
    onClose()
  }, [
    isReadOnly,
    completeness,
    scrollToAndPulseMissingPart,
    answersMap,
    parts,
    existingAnswerMeta,
    date,
    title,
    highlights,
    dayRating,
    wordItemId,
    colorKey,
    existingDayRecord,
    initialSnapshotJson,
    chapterId,
    stickerId,
    isBackfill,
    hapticsEnabled,
    dayRepo,
    onSaved,
    onClose,
  ])

  const hasUnsavedChanges = useMemo(() => {
    if (isLoading || isReadOnly) return false
    if (existingDayRecord) {
      const currentSnap = buildDayEditSnapshot({
        answers: answersMap,
        title,
        highlights,
        stickerId,
        dayRating,
        wordItemId,
        colorKey,
      })
      return Boolean(initialSnapshotJson) && currentSnap !== initialSnapshotJson
    }
    const hasAnyAnswer = Object.values(answersMap).some((instMap) =>
      Object.values(instMap || {}).some((v) => v !== null && v !== undefined)
    )
    return Boolean(
      title.trim() ||
        highlights.trim() ||
        stickerId ||
        dayRating !== undefined ||
        wordItemId ||
        colorKey ||
        hasAnyAnswer
    )
  }, [
    isLoading,
    isReadOnly,
    existingDayRecord,
    initialSnapshotJson,
    answersMap,
    title,
    highlights,
    stickerId,
    dayRating,
    wordItemId,
    colorKey,
  ])

  return {
    step,
    setStep,
    isLoading,
    isReadOnly,
    setIsReadOnly,
    isBackfill,
    existingDayRecord,
    hasUnsavedChanges,
    title,
    setTitle,
    highlights,
    setHighlights,
    stickerId,
    setStickerId,
    dayRating,
    setDayRating,
    wordItemId,
    setWordItemId,
    colorKey,
    setColorKey,
    wordItems,
    addWordItem,
    customStickers,
    reloadStickers,
    sections,
    questions,
    parts,
    visibleSectionGroups,
    activeSectionId: resolvedActiveSectionId,
    setActiveSectionId,
    chapterBounds,
    cycleActive,
    saveDraftNow,
    refreshCycles,
    answersMap,
    currentAnswerArray,
    completeness,
    overlappingQuestionIds,
    pulsingPartId,
    validationMessage,
    showHeaderValidation,
    setValidationMessage,
    repeatingSessions,
    activeSessionIndex,
    setActiveSessionIndex,
    handleAnswerChange,
    addSession,
    removeSession,
    attemptSave,
  }
}
