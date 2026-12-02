import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  Sparkles,
  RefreshCw,
  Star,
  Trash2,
  RotateCcw,
  ChevronDown,
  ChevronUp,
  Calendar,
  AlertCircle,
  Zap,
  Lock,
  ArrowLeft,
  Search,
  BarChart2,
  Compass,
  X,
  BookMarked,
  BookmarkCheck,
} from 'lucide-react'
import {
  InsightRepository,
  DayRepository,
  FormRepository,
  LibraryRepository,
  CycleRepository,
  ChapterRepository,
  BookPickRepository,
  QotdRepository,
  SavedChartRepository,
} from '../../data/repositories'
import { runInsightsAsync } from '../../core/engine/workerClient'
import { formatDateForUser, formatDateTimeForUser } from '../../core/settings'
import { compileChartSpec, type ChartDatasetInput } from '../../core/charts/compiler'
import { toggleBookPick } from '../../core/book'
import { ChartRenderer } from '../charts/ChartRenderer'
import { ReplaceBookPickModal } from '../book/ReplaceBookPickModal'
import type {
  Run,
  Insight,
  BookPick,
  Chapter,
  ChapterFrozen,
  Day,
  Answer,
  AnswerLink,
  Section,
  Question,
  Part,
  Library,
  Item,
  SavedChartSpec,
} from '../../data/types'

interface InsightsScreenProps {
  frozenChapter?: Chapter
  frozenData?: ChapterFrozen
  dayBoundaryMinutes?: number
  timeFormat?: '12h' | '24h'
  trackingExtras?: { streaks?: boolean; targets?: boolean; addedLater?: boolean }
  onExitArchive?: () => void
  onNavigateToProfileBrowse?: (date: string) => void
  onOpenExplore?: (initialSpec?: SavedChartSpec) => void
}

type StatusFilter = 'active' | 'rated' | 'discarded'
type TypeFilterKey = 'numeric' | 'text' | 'target'

function formatShortRunLabel(r: Run): string {
  return `${formatDateTimeForUser(r.at)} · ${r.trigger}`
}

function renderHighlightedText(text: string, phrase?: string): React.ReactNode {
  if (!phrase) return `"${text}"`
  const idx = text.toLowerCase().indexOf(phrase.toLowerCase())
  if (idx < 0) return `"${text}"`
  const before = text.slice(0, idx)
  const match = text.slice(idx, idx + phrase.length)
  const after = text.slice(idx + phrase.length)
  return (
    <>
      &quot;{before}
      <mark className="bg-amber-200/75 dark:bg-amber-500/30 text-[var(--color-ink)] font-semibold rounded-xs px-0.5">
        {match}
      </mark>
      {after}&quot;
    </>
  )
}

export const InsightsScreen: React.FC<InsightsScreenProps> = ({
  frozenChapter,
  frozenData,
  dayBoundaryMinutes = 180,
  timeFormat = '12h',
  trackingExtras,
  onExitArchive,
  onNavigateToProfileBrowse,
  onOpenExplore,
}) => {
  const isArchiveMode = Boolean(frozenChapter)
  const [runs, setRuns] = useState<Run[]>([])
  const [selectedRun, setSelectedRun] = useState<Run | null>(null)
  const [insights, setInsights] = useState<Insight[]>([])
  const [prevRunSignatures, setPrevRunSignatures] = useState<Set<string>>(new Set())
  const [knownSignatures, setKnownSignatures] = useState<Set<string>>(new Set())

  const [isLoading, setIsLoading] = useState(true)
  const [isGenerating, setIsGenerating] = useState(false)

  // Compact filters & search
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedTypes, setSelectedTypes] = useState<Set<TypeFilterKey>>(() => new Set())
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active')
  const [visibleLimit, setVisibleLimit] = useState(30)

  const [expandedEvidence, setExpandedEvidence] = useState<Record<string, boolean>>({})
  const [bookPicks, setBookPicks] = useState<BookPick[]>([])
  const [bookReplacePrompt, setBookReplacePrompt] = useState<{
    chapterId: string
    insight: Insight
  } | null>(null)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  // Full dataset cached for "See as chart" modal preview
  const [datasetSnapshot, setDatasetSnapshot] = useState<{
    openChapter: Chapter | null
    days: Day[]
    answers: Answer[]
    answerLinks: AnswerLink[]
    sections: Section[]
    questions: Question[]
    parts: Part[]
    libraries: Library[]
    items: Item[]
  } | null>(null)

  const [chartSheetState, setChartSheetState] = useState<{
    insight: Insight
    spec: SavedChartSpec
    saved?: boolean
  } | null>(null)

  const insightRepo = useMemo(() => new InsightRepository(), [])
  const dayRepo = useMemo(() => new DayRepository(), [])
  const formRepo = useMemo(() => new FormRepository(), [])
  const libRepo = useMemo(() => new LibraryRepository(), [])
  const cycleRepo = useMemo(() => new CycleRepository(), [])
  const chapterRepo = useMemo(() => new ChapterRepository(), [])
  const qotdRepo = useMemo(() => new QotdRepository(), [])
  const chartRepo = useMemo(() => new SavedChartRepository(), [])
  const bookPickRepo = useMemo(() => new BookPickRepository(), [])

  const showToast = (msg: string) => {
    setToastMessage(msg)
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr))
    }, 3200)
  }

  const loadRunSignatures = useCallback(
    async (allRunsList: Run[], activeRunId: string) => {
      const idx = allRunsList.findIndex((r) => r.id === activeRunId)
      if (idx >= 0 && idx + 1 < allRunsList.length) {
        const prevRun = allRunsList[idx + 1]
        const prevInsights = await insightRepo.getInsightsForRun(prevRun.id)
        setPrevRunSignatures(new Set(prevInsights.map((p) => p.signature)))
      } else {
        setPrevRunSignatures(new Set())
      }
    },
    [insightRepo]
  )

  const loadData = useCallback(
    async (preferredRunId?: string) => {
      setIsLoading(true)
      try {
        if (frozenChapter) {
          const archivedInsights = (frozenData?.insights || []) as Insight[]
          setRuns([])
          setSelectedRun(null)
          setInsights(archivedInsights)
          setKnownSignatures(new Set())
          setPrevRunSignatures(new Set())
          return
        }

        const [
          allRuns,
          known,
          openCh,
          allDays,
          allAnswers,
          allLinks,
          allSecs,
          allQuestions,
          allParts,
          allLibs,
          allItems,
        ] = await Promise.all([
          insightRepo.getAllRuns(),
          insightRepo.getKnownSignatures(),
          chapterRepo.getOpenChapter(),
          dayRepo.getAllDays(),
          formRepo.getAllAnswers(),
          formRepo.getAllAnswerLinks(),
          formRepo.getSections(),
          formRepo.getQuestions(),
          formRepo.getParts(),
          libRepo.getLibraries(),
          libRepo.getAllItems(),
        ])

        setRuns(allRuns)
        setKnownSignatures(new Set(known))
        setDatasetSnapshot({
          openChapter: openCh ?? null,
          days: allDays,
          answers: allAnswers,
          answerLinks: allLinks,
          sections: allSecs,
          questions: allQuestions,
          parts: allParts,
          libraries: allLibs,
          items: allItems,
        })
        if (openCh?.id) {
          setBookPicks(await bookPickRepo.getByChapter(openCh.id))
        } else {
          setBookPicks([])
        }

        if (allRuns.length > 0) {
          const activeRun = preferredRunId
            ? allRuns.find((r) => r.id === preferredRunId) || allRuns[0]
            : allRuns[0]
          setSelectedRun(activeRun)
          const [runInsights] = await Promise.all([
            insightRepo.getInsightsForRun(activeRun.id),
            loadRunSignatures(allRuns, activeRun.id),
          ])
          setInsights(runInsights)
        } else {
          setSelectedRun(null)
          setInsights([])
          setPrevRunSignatures(new Set())
        }
      } finally {
        setIsLoading(false)
      }
    },
    [frozenChapter, frozenData, insightRepo, chapterRepo, dayRepo, formRepo, libRepo, loadRunSignatures]
  )

  useEffect(() => {
    void loadData()
  }, [loadData])

  const handleSelectRun = async (runId: string) => {
    const run = runs.find((r) => r.id === runId)
    if (!run) return
    setSelectedRun(run)
    setVisibleLimit(30)
    const [runInsights] = await Promise.all([
      insightRepo.getInsightsForRun(run.id),
      loadRunSignatures(runs, run.id),
    ])
    setInsights(runInsights)
  }

  const handleGenerate = async (trigger: 'manual' | 'sunday' = 'manual') => {
    setIsGenerating(true)
    try {
      const [
        allDays,
        answers,
        questions,
        parts,
        libraries,
        items,
        answerLinks,
        cycles,
        qotdEntries,
        discardedSignatures,
      ] = await Promise.all([
        dayRepo.getAllDays(),
        formRepo.getAllAnswers(),
        formRepo.getQuestions(),
        formRepo.getParts(),
        libRepo.getAllLibraries(),
        libRepo.getAllItems(),
        formRepo.getAllAnswerLinks(),
        cycleRepo.getAllCycles(),
        qotdRepo.getAll().catch(() => []),
        insightRepo.getDiscardedSignatures(),
      ])

      if (allDays.length === 0) {
        showToast('No logged days yet. Fill a few nights first.')
        return
      }

      const sortedAll = [...allDays].sort((a, b) => a.date.localeCompare(b.date))
      const result = await runInsightsAsync({
        days: sortedAll,
        answers,
        questions,
        parts,
        answerLinks,
        items,
        libraries,
        cycles,
        qotdEntries,
        options: {
          bar: 6.5,
          minShow: 20,
          minN: 5,
          maxTests: 50000,
          discardedSignatures,
          dayBoundaryMinutes,
          trackingExtras,
        },
      })

      const runData: Omit<Run, 'id' | 'createdAt' | 'updatedAt'> = {
        at: Date.now(),
        trigger,
        windowStart: result.windowStart,
        windowEnd: result.windowEnd,
        nGenerated: result.nGenerated,
        nAboveBar: result.nAboveBar,
        bar: result.bar,
      }

      const insightsData = result.insights.map((cand) => ({
        runId: '',
        signature: cand.signature,
        kind: cand.kind,
        payload: {
          headline: cand.headline,
          facts: cand.facts,
          evidenceDays: cand.evidenceDays.map((e) => ({
            date: e.date,
            title: e.title,
            highlights: e.highlights,
          })),
          ...(cand.highlightPhrase ? { highlightPhrase: cand.highlightPhrase } : {}),
          ...(cand.chartSpec ? { chartSpec: cand.chartSpec } : {}),
        },
        sureness: cand.sureness,
        surprise: cand.surprise,
        score: cand.score,
        status: 'active' as const,
      }))

      const { run: savedRun } = await insightRepo.saveRun(runData, insightsData)
      showToast(
        `Generated ${result.insights.length} insights (${result.nAboveBar} above bar 6.5)`
      )
      await loadData(savedRun.id)
    } catch (err) {
      console.error('Insights generation error:', err)
      showToast('Error generating insights')
    } finally {
      setIsGenerating(false)
    }
  }

  const handleRate = async (insightId: string, rating: 1 | 2 | 3 | 4 | 5) => {
    if (isArchiveMode) return
    await insightRepo.rateInsight(insightId, rating)
    setInsights((prev) =>
      prev.map((ins) => (ins.id === insightId ? { ...ins, rating } : ins))
    )
  }

  const handleDiscard = async (insightId: string) => {
    if (isArchiveMode) return
    await insightRepo.discardInsight(insightId)
    setInsights((prev) =>
      prev.map((ins) => (ins.id === insightId ? { ...ins, status: 'discarded' } : ins))
    )
    showToast('Insight discarded (will not return in future runs)')
  }

  const handleUndoDiscard = async (insightId: string) => {
    await insightRepo.undoDiscardInsight(insightId)
    setInsights((prev) =>
      prev.map((ins) => (ins.id === insightId ? { ...ins, status: 'active' } : ins))
    )
    showToast('Insight restored to active')
  }

  const toggleTypeFilter = (t: TypeFilterKey) => {
    setSelectedTypes((prev) => {
      const next = new Set(prev)
      if (next.has(t)) next.delete(t)
      else next.add(t)
      return next
    })
  }

  const toggleEvidence = (id: string) => {
    setExpandedEvidence((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const hasTargetInsights = useMemo(
    () => Boolean(trackingExtras?.targets) || insights.some((i) => i.kind === 'target'),
    [trackingExtras?.targets, insights]
  )

  const displayedInsights = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    return insights.filter((ins) => {
      if (statusFilter === 'active' && ins.status !== 'active') return false
      if (statusFilter === 'rated' && (ins.status !== 'active' || !ins.rating)) return false
      if (statusFilter === 'discarded' && ins.status !== 'discarded') return false

      if (selectedTypes.size > 0 && !selectedTypes.has(ins.kind)) return false

      if (q) {
        const headline = ins.payload.headline || ''
        const facts = ins.payload.facts.join(' ')
        const ev = (ins.payload.evidenceDays || [])
          .map((e) => `${e.date} ${e.title || ''} ${e.highlights || ''}`)
          .join(' ')
        const haystack = `${headline} ${facts} ${ev}`.toLowerCase()
        if (!haystack.includes(q)) return false
      }
      return true
    })
  }, [insights, statusFilter, selectedTypes, searchQuery])

  const countsByStatus = useMemo(
    () => ({
      active: insights.filter((i) => i.status === 'active').length,
      rated: insights.filter((i) => i.status === 'active' && Boolean(i.rating)).length,
      discarded: insights.filter((i) => i.status === 'discarded').length,
    }),
    [insights]
  )

  const chartDataset: ChartDatasetInput | null = useMemo(() => {
    if (!datasetSnapshot || datasetSnapshot.days.length === 0) return null
    const sorted = datasetSnapshot.days.map((d) => d.date).sort()
    const chStart = datasetSnapshot.openChapter?.startDate || sorted[0]
    const chEnd = datasetSnapshot.openChapter?.endDate || sorted[sorted.length - 1]
    return {
      chapterStartDate: chStart,
      chapterEndDate: chEnd < chStart ? chStart : chEnd,
      days: datasetSnapshot.days,
      answers: datasetSnapshot.answers,
      answerLinks: datasetSnapshot.answerLinks,
      sections: datasetSnapshot.sections,
      questions: datasetSnapshot.questions,
      parts: datasetSnapshot.parts,
      libraries: datasetSnapshot.libraries,
      items: datasetSnapshot.items,
      dayBoundaryMinutes,
      timeFormat,
      allUserDays: datasetSnapshot.days,
      allUserAnswers: datasetSnapshot.answers,
      trackingExtras,
    }
  }, [datasetSnapshot, dayBoundaryMinutes, timeFormat, trackingExtras])

  const compiledSheetModel = useMemo(() => {
    if (!chartSheetState || !chartDataset) return null
    return compileChartSpec(chartSheetState.spec, chartDataset)
  }, [chartSheetState, chartDataset])

  const handleSaveSheetChart = async () => {
    if (!chartSheetState || !compiledSheetModel) return
    await chartRepo.saveChart({
      kind: 'custom',
      title: compiledSheetModel.title,
      spec: chartSheetState.spec,
      starred: false,
      onHome: false,
    })
    setChartSheetState((prev) => (prev ? { ...prev, saved: true } : null))
    showToast(`Saved "${compiledSheetModel.title}" to Dashboard`)
  }

  return (
    <div className="space-y-4 pb-24">
      {toastMessage && (
        <div
          role="status"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-[var(--color-ink)] text-[var(--color-surface)] text-xs font-semibold py-1.5 px-4 rounded-full shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      {frozenChapter && (
        <div className="flex items-center justify-between p-3 rounded-2xl bg-[var(--color-surface)] border-2 border-[var(--color-line)] shadow-xs">
          <button
            type="button"
            onClick={onExitArchive}
            className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-accent)] hover:underline"
          >
            <ArrowLeft size={16} />
            <span>Exit Archive Mode</span>
          </button>
          <span className="flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-line)] text-[var(--color-ink)]">
            <Lock size={10} /> Frozen Insights ({frozenChapter.title || 'Chapter'})
          </span>
        </div>
      )}

      {/* Header Card */}
      <div className="sticker-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center space-x-2 min-w-0">
            <Sparkles size={20} className="text-[var(--color-accent)] shrink-0" />
            <div className="min-w-0">
              <h2 className="font-bold text-sm text-[var(--color-ink)] truncate">
                {frozenChapter ? 'Frozen Insights' : 'Insights'}
              </h2>
              <p className="text-[11px] text-[var(--color-ink-soft)] truncate">
                {frozenChapter
                  ? 'Preserved patterns from chapter closing'
                  : 'All history · Numbers, Writing & Targets'}
              </p>
            </div>
          </div>

          {!isArchiveMode && (
            <button
              type="button"
              onClick={() => handleGenerate('manual')}
              disabled={isGenerating}
              className="px-3 py-1.5 bg-[var(--color-accent)] text-white rounded-[var(--radius-m)] text-xs font-bold hover:brightness-105 active:scale-95 transition-all flex items-center space-x-1.5 shadow-xs disabled:opacity-50 shrink-0"
            >
              {isGenerating ? (
                <RefreshCw size={14} className="animate-spin" />
              ) : (
                <Zap size={14} />
              )}
              <span>{isGenerating ? 'Analyzing...' : 'Generate'}</span>
            </button>
          )}
        </div>

        {/* Compact Run Picker (short non-overflowing labels) */}
        {!isArchiveMode && runs.length > 0 && selectedRun && (
          <div className="pt-2 border-t border-[var(--color-line)] flex items-center justify-between gap-2 text-xs">
            <select
              aria-label="Insight run selector"
              value={selectedRun.id}
              onChange={(e) => handleSelectRun(e.target.value)}
              className="min-w-0 flex-1 bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink)] font-semibold rounded-lg px-2 py-1 text-xs outline-none truncate"
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id}>
                  {formatShortRunLabel(r)}
                </option>
              ))}
            </select>
            <span className="px-2 py-0.5 rounded-md bg-[var(--color-bg)] border border-[var(--color-line)] text-[10px] font-bold text-[var(--color-ink-soft)] shrink-0">
              {selectedRun.nAboveBar} strong
            </span>
          </div>
        )}
      </div>

      {/* Compact Search + Type Chips + Status Filter (no sub-tabs) */}
      {!isArchiveMode && insights.length > 0 && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            <div className="relative flex-1 min-w-0">
              <Search
                size={13}
                className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-ink-soft)]"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search findings..."
                aria-label="Search insights"
                className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[var(--color-surface)] border border-[var(--color-line)] text-xs text-[var(--color-ink)] outline-none focus:border-[var(--color-accent)]"
              />
            </div>

            <select
              aria-label="Insight status filter"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
              className="px-2.5 py-1.5 rounded-xl bg-[var(--color-surface)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)] outline-none shrink-0"
            >
              <option value="active">Active ({countsByStatus.active})</option>
              <option value="rated">Rated ({countsByStatus.rated})</option>
              <option value="discarded">Discarded ({countsByStatus.discarded})</option>
            </select>
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none py-0.5">
            {(
              [
                { key: 'numeric' as const, label: 'Numbers' },
                { key: 'text' as const, label: 'Writing' },
                ...(hasTargetInsights ? [{ key: 'target' as const, label: 'Targets' }] : []),
              ] as const
            ).map((chip) => {
              const active = selectedTypes.has(chip.key)
              return (
                <button
                  key={chip.key}
                  type="button"
                  onClick={() => toggleTypeFilter(chip.key)}
                  aria-pressed={active}
                  className={`px-3 py-1 rounded-full text-[11px] font-bold border transition-colors whitespace-nowrap ${
                    active
                      ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-white'
                      : 'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                  }`}
                >
                  {chip.label}
                </button>
              )
            })}
          </div>
        </div>
      )}

      {/* States */}
      {isLoading ? (
        <div className="sticker-card p-8 text-center text-xs text-[var(--color-ink-soft)]">
          <RefreshCw size={18} className="animate-spin mx-auto mb-2 text-[var(--color-accent)]" />
          Loading findings...
        </div>
      ) : isArchiveMode && insights.length === 0 ? (
        <div className="sticker-card p-6 text-center space-y-2 text-xs text-[var(--color-ink-soft)]">
          <Lock size={22} className="mx-auto opacity-60" />
          <p className="font-bold text-[var(--color-ink)]">No frozen insights stored</p>
        </div>
      ) : !isArchiveMode && runs.length === 0 ? (
        <div className="sticker-card p-6 text-center space-y-3">
          <div className="w-12 h-12 mx-auto rounded-full bg-[var(--color-bg)] flex items-center justify-center text-[var(--color-accent)]">
            <Sparkles size={24} />
          </div>
          <h3 className="font-bold text-sm text-[var(--color-ink)]">No Insights Runs Yet</h3>
          <p className="text-xs text-[var(--color-ink-soft)] max-w-xs mx-auto">
            Analyze numbers, session rhythms, writing patterns, and targets across all your logged days locally.
          </p>
          <button
            type="button"
            onClick={() => handleGenerate('manual')}
            disabled={isGenerating}
            className="px-4 py-2 bg-[var(--color-accent)] text-white rounded-[var(--radius-m)] text-xs font-bold hover:brightness-105 active:scale-95 transition-all shadow-xs"
          >
            Generate first run
          </button>
        </div>
      ) : displayedInsights.length === 0 ? (
        <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)] space-y-1">
          <AlertCircle size={20} className="mx-auto text-[var(--color-ink-soft)]" />
          <p className="font-semibold text-[var(--color-ink)]">No matching insights</p>
          <p>Try clearing search or changing status/type filters.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {displayedInsights.slice(0, visibleLimit).map((ins, idx) => {
            const isAboveBar = ins.score >= 6.5
            const isEvidenceOpen = !!expandedEvidence[ins.id]
            const evidenceDays = ins.payload.evidenceDays || []
            const hasPriorRuns = runs.length > 1 && prevRunSignatures.size > 0
            const isNewInRun = hasPriorRuns && !prevRunSignatures.has(ins.signature)
            const isStillTrue = hasPriorRuns && knownSignatures.has(ins.signature) && !isNewInRun

            const cardAccentClass =
              ins.kind === 'text'
                ? 'border-l-4 border-l-amber-500'
                : ins.kind === 'target'
                  ? 'border-l-4 border-l-teal-600'
                  : 'border-l-4 border-l-[var(--color-accent)]'

            const typeBadge =
              ins.kind === 'text'
                ? { label: 'Writing', cls: 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/40' }
                : ins.kind === 'target'
                  ? { label: 'Target', cls: 'bg-teal-500/15 text-teal-700 dark:text-teal-300 border-teal-500/40' }
                  : { label: 'Numbers', cls: 'bg-[var(--color-accent)]/12 text-[var(--color-accent)] border-[var(--color-accent)]/35' }

            return (
              <article
                key={ins.id}
                className={`sticker-card p-4 space-y-3 transition-all ${cardAccentClass} ${
                  ins.status === 'discarded' ? 'opacity-65' : ''
                }`}
              >
                {/* Header Badges Row */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold text-[var(--color-ink-soft)]">
                      #{idx + 1}
                    </span>

                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${typeBadge.cls}`}>
                      {typeBadge.label}
                    </span>

                    <span
                      className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                        isAboveBar
                          ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/40 dark:text-emerald-400 border-emerald-300'
                          : 'bg-[var(--color-bg)] text-[var(--color-ink-soft)] border-[var(--color-line)]'
                      }`}
                    >
                      Score {ins.score.toFixed(1)}
                    </span>

                    {isNewInRun && (
                      <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[var(--color-accent)] text-white">
                        New
                      </span>
                    )}

                    {isStillTrue && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-300 border border-blue-200">
                        Still true
                      </span>
                    )}
                  </div>

                  {!isArchiveMode &&
                    (ins.status === 'active' ? (
                      <button
                        type="button"
                        onClick={() => handleDiscard(ins.id)}
                        className="p-1 text-[var(--color-ink-soft)] hover:text-red-500 rounded transition-colors shrink-0"
                        title="Discard insight"
                        aria-label="Discard insight"
                      >
                        <Trash2 size={14} />
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleUndoDiscard(ins.id)}
                        className="px-2 py-0.5 text-xs text-[var(--color-accent)] font-semibold hover:underline flex items-center gap-1 shrink-0"
                      >
                        <RotateCcw size={12} />
                        <span>Undo</span>
                      </button>
                    ))}
                </div>

                {/* Headline & Facts */}
                <h4 className="font-bold text-sm text-[var(--color-ink)] leading-snug">
                  {ins.payload.headline || ins.payload.facts[0] || 'Insight Finding'}
                </h4>

                <div className="space-y-1 text-xs text-[var(--color-ink-soft)] leading-relaxed">
                  {ins.payload.facts.map((fact, fIdx) => (
                    <p key={fIdx}>{fact}</p>
                  ))}
                </div>

                {/* Sub-metrics + See as chart */}
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] text-[var(--color-ink-soft)]">
                  <div className="flex items-center gap-2">
                    <span>Sureness {ins.sureness.toFixed(1)}/10</span>
                    <span>·</span>
                    <span>Surprise {ins.surprise.toFixed(1)}/10</span>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap">
                    {!isArchiveMode && datasetSnapshot?.openChapter && (() => {
                      const openChId = datasetSnapshot.openChapter.id
                      const inBook = bookPicks.some(
                        (p) => !p.deletedAt && p.type === 'insight' && String(p.ref) === ins.id
                      )
                      return (
                        <button
                          type="button"
                          aria-label={inBook ? 'Added to book' : 'Add insight to book'}
                          title={inBook ? 'Added to book' : 'Add to book'}
                          aria-pressed={inBook}
                          onClick={async () => {
                            const res = await toggleBookPick({
                              chapterId: openChId,
                              type: 'insight',
                              ref: ins.id,
                            })
                            if (res.limitReached) {
                              setBookReplacePrompt({ chapterId: openChId, insight: ins })
                              return
                            }
                            setBookPicks(await bookPickRepo.getByChapter(openChId))
                            showToast(res.added ? 'Added insight to book' : 'Removed insight from book')
                          }}
                          className={`p-1.5 rounded-xl border transition-colors ${
                            inBook
                              ? 'bg-[var(--color-accent)]/15 border-[var(--color-accent)] text-[var(--color-accent)]'
                              : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                          }`}
                        >
                          <BookMarked size={13} />
                        </button>
                      )
                    })()}

                    {!isArchiveMode && ins.payload.chartSpec && chartDataset && (
                      <button
                        type="button"
                        onClick={() =>
                          setChartSheetState({
                            insight: ins,
                            spec: ins.payload.chartSpec!,
                          })
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[11px] font-bold text-[var(--color-accent)] hover:border-[var(--color-accent)] transition-colors"
                      >
                        <BarChart2 size={12} />
                        <span>See as chart</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Evidence Drawer (highlights matching phrase when present) */}
                {evidenceDays.length > 0 && (
                  <div className="pt-2 border-t border-[var(--color-line)]">
                    <button
                      type="button"
                      onClick={() => toggleEvidence(ins.id)}
                      className="w-full flex items-center justify-between text-xs font-semibold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                    >
                      <span className="flex items-center gap-1">
                        <Calendar size={13} />
                        Evidence Days ({evidenceDays.length})
                      </span>
                      {isEvidenceOpen ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                    </button>

                    {isEvidenceOpen && (
                      <div className="mt-2 space-y-1.5 pl-2 border-l-2 border-[var(--color-line)] text-xs">
                        {evidenceDays.map((ed) => (
                          <div
                            key={ed.date}
                            onClick={() => onNavigateToProfileBrowse?.(ed.date)}
                            className="cursor-pointer hover:bg-[var(--color-bg)] p-1 rounded transition-colors"
                          >
                            <div className="flex items-center justify-between">
                              <span className="font-bold text-[var(--color-accent)]">{formatDateForUser(ed.date)}</span>
                              {ed.title && (
                                <span className="text-[11px] font-semibold text-[var(--color-ink)] truncate max-w-[180px]">
                                  {ed.title}
                                </span>
                              )}
                            </div>
                            {ed.highlights && (
                              <p className="text-[11px] text-[var(--color-ink-soft)] italic line-clamp-2">
                                {renderHighlightedText(ed.highlights, ins.payload.highlightPhrase)}
                              </p>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Star Rating Bar */}
                {!isArchiveMode && (
                  <div className="pt-2 border-t border-[var(--color-line)] flex items-center justify-between text-xs">
                    <span className="text-[11px] text-[var(--color-ink-soft)]">
                      {ins.rating ? `Your rating: ${ins.rating}/5` : 'Rate this finding:'}
                    </span>
                    <div className="flex items-center space-x-1">
                      {([1, 2, 3, 4, 5] as const).map((starNum) => {
                        const isFilled = (ins.rating || 0) >= starNum
                        return (
                          <button
                            key={starNum}
                            type="button"
                            onClick={() => handleRate(ins.id, starNum)}
                            aria-label={`Rate ${starNum} out of 5`}
                            className="p-1 transition-transform active:scale-125"
                          >
                            <Star
                              size={14}
                              className={
                                isFilled
                                  ? 'fill-amber-400 text-amber-500'
                                  : 'text-neutral-300 dark:text-neutral-600 hover:text-amber-400'
                              }
                            />
                          </button>
                        )
                      })}
                    </div>
                  </div>
                )}
              </article>
            )
          })}

          {displayedInsights.length > visibleLimit && (
            <button
              type="button"
              onClick={() => setVisibleLimit((n) => n + 30)}
              className="w-full py-2.5 px-4 rounded-2xl bg-[var(--color-surface)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-accent)] hover:border-[var(--color-accent)] transition-colors"
            >
              Show more ({displayedInsights.length - visibleLimit} remaining)
            </button>
          )}
        </div>
      )}

      {/* Floating Explore Entry Icon */}
      {!isArchiveMode && onOpenExplore && (
        <button
          type="button"
          onClick={() => onOpenExplore()}
          aria-label="Open Explore"
          title="Open Explore"
          className="fixed bottom-20 right-4 z-30 w-11 h-11 rounded-full bg-[var(--color-accent)] text-white shadow-lg flex items-center justify-center hover:brightness-105 active:scale-95 transition-all"
        >
          <Compass size={19} />
        </button>
      )}

      {/* See As Chart Sheet Modal */}
      {chartSheetState && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-end sm:items-center justify-center p-3"
          role="dialog"
          aria-modal="true"
          aria-label="Insight chart preview"
        >
          <div className="w-full max-w-md bg-[var(--color-surface)] border-2 border-[var(--color-line)] rounded-3xl p-4 space-y-3 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-xs font-extrabold text-[var(--color-ink)]">
                  {compiledSheetModel?.title || 'Chart Preview'}
                </h3>
                <p className="text-[10px] text-[var(--color-ink-soft)] line-clamp-2">
                  {chartSheetState.insight.payload.headline}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setChartSheetState(null)}
                aria-label="Close chart preview"
                className="p-1 text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
              >
                <X size={16} />
              </button>
            </div>

            {compiledSheetModel ? (
              <ChartRenderer model={compiledSheetModel} />
            ) : (
              <div className="py-8 text-center text-xs text-[var(--color-ink-soft)]">
                Could not build chart from this finding.
              </div>
            )}

            <div className="flex items-center justify-end gap-2 pt-1">
              {onOpenExplore && (
                <button
                  type="button"
                  onClick={() => {
                    const spec = chartSheetState.spec
                    setChartSheetState(null)
                    onOpenExplore(spec)
                  }}
                  className="px-3 py-2 rounded-xl border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)]"
                >
                  Open in Explore
                </button>
              )}
              <button
                type="button"
                disabled={!compiledSheetModel || chartSheetState.saved}
                onClick={handleSaveSheetChart}
                className="px-3.5 py-2 rounded-xl bg-[var(--color-accent)] text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
              >
                <BookmarkCheck size={14} />
                <span>{chartSheetState.saved ? 'Saved to Dashboard' : 'Save to Dashboard'}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {bookReplacePrompt && (
        <ReplaceBookPickModal
          isOpen={true}
          chapterId={bookReplacePrompt.chapterId}
          pickType="insight"
          incomingLabel={bookReplacePrompt.insight.payload.headline || 'Insight'}
          onRemoved={async () => {
            setBookPicks(await bookPickRepo.getByChapter(bookReplacePrompt.chapterId))
          }}
          onAddIncoming={async () => {
            const res = await toggleBookPick({
              chapterId: bookReplacePrompt.chapterId,
              type: 'insight',
              ref: bookReplacePrompt.insight.id,
            })
            setBookPicks(await bookPickRepo.getByChapter(bookReplacePrompt.chapterId))
            if (res.added) showToast('Added insight to book')
          }}
          onClose={() => setBookReplacePrompt(null)}
        />
      )}
    </div>
  )
}
