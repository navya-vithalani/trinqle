import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { LayoutDashboard, Search, Star, RefreshCw, Bookmark, Compass, Plus } from 'lucide-react'
import {
  BookPickRepository,
  ChapterRepository,
  DayRepository,
  FormRepository,
  LibraryRepository,
  SavedChartRepository,
} from '../../data/repositories'
import type {
  Answer,
  AnswerLink,
  BookPick,
  Chapter,
  Day,
  Item,
  Library,
  Part,
  Question,
  SavedChart,
  SavedChartSpec,
  Section,
} from '../../data/types'
import { DEFAULT_WINDOW, logicalDate } from '../../core/logicalDay'
import { formatDateForUser } from '../../core/settings'
import { deriveSessions, getDayBoundaryMinutes } from '../../core/sessions'
import {
  buildChapterDashboardModels,
  compileChartSpec,
  isChartModelEmpty,
  type ChartDatasetInput,
  type CompiledChartModel,
} from '../../core/charts/compiler'
import {
  DASHBOARD_CATEGORIES,
  findSavedChartForSpec,
  getSpecCategory,
  getSpecKey,
  toggleSavedChartHome,
  toggleSavedChartStar,
  type DashboardChartCategory,
} from '../../core/charts/spec'
import { ChartCard } from '../charts/ChartCard'
import { matchesBookPickRef, toggleBookPick } from '../../core/book'
import { ReplaceHomeChartModal } from '../charts/ReplaceHomeChartModal'
import { ReplaceBookPickModal } from '../book/ReplaceBookPickModal'
import { DaySessionsModal } from '../charts/DaySessionsModal'
import { MetricDetailModal } from '../dashboard/MetricDetailModal'
import { ItemHistoryModal } from '../dashboard/ItemHistoryModal'

interface DashboardScreenProps {
  windowStart?: string
  windowEnd?: string
  windowEndHour?: number
  timeFormat?: '12h' | '24h'
  trackingExtras?: { streaks?: boolean; targets?: boolean; addedLater?: boolean }
  onNavigateToProfileBrowse?: (date: string) => void
  onOpenExplore?: (spec?: SavedChartSpec) => void
}

function modelMatchesQuery(model: CompiledChartModel, query: string): boolean {
  if (!query) return true
  const q = query.toLowerCase()
  if (model.title.toLowerCase().includes(q) || model.subtitle.toLowerCase().includes(q)) {
    return true
  }
  if (model.kind === 'library_part') {
    return model.items.some((it) => it.name.toLowerCase().includes(q))
  }
  if (model.kind === 'library_item') {
    return model.parts.some(
      (p) =>
        p.questionLabel.toLowerCase().includes(q) || p.partLabel.toLowerCase().includes(q)
    )
  }
  if (model.kind === 'text_heatmap') {
    return model.cells.some((c) => c.text.toLowerCase().includes(q))
  }
  return false
}

export const DashboardScreen: React.FC<DashboardScreenProps> = ({
  windowStart,
  windowEnd,
  windowEndHour = DEFAULT_WINDOW.endHour,
  timeFormat = '12h',
  trackingExtras,
  onNavigateToProfileBrowse,
  onOpenExplore,
}) => {
  const [searchQuery, setSearchQuery] = useState('')
  const [selectedCategories, setSelectedCategories] = useState<Set<DashboardChartCategory>>(
    () => new Set()
  )
  const [starredOnly, setStarredOnly] = useState(false)
  const [timeUseMode, setTimeUseMode] = useState<'polar_clock' | 'day_lines'>('polar_clock')

  const [isLoading, setIsLoading] = useState(true)
  const [openChapter, setOpenChapter] = useState<Chapter | null>(null)
  const [days, setDays] = useState<Day[]>([])
  const [answers, setAnswers] = useState<Answer[]>([])
  const [answerLinks, setAnswerLinks] = useState<AnswerLink[]>([])
  const [sections, setSections] = useState<Section[]>([])
  const [questions, setQuestions] = useState<Question[]>([])
  const [parts, setParts] = useState<Part[]>([])
  const [libraries, setLibraries] = useState<Library[]>([])
  const [items, setItems] = useState<Item[]>([])
  const [savedCharts, setSavedCharts] = useState<SavedChart[]>([])
  const [bookPicks, setBookPicks] = useState<BookPick[]>([])

  const [expandedModel, setExpandedModel] = useState<CompiledChartModel | null>(null)
  const [inspectClockDate, setInspectClockDate] = useState<string | null>(null)
  const [inspectItemId, setInspectItemId] = useState<string | null>(null)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [replacePrompt, setReplacePrompt] = useState<{
    title: string
    spec: SavedChartSpec
    kind: 'premade' | 'custom'
    existing?: SavedChart
  } | null>(null)
  const [bookReplacePrompt, setBookReplacePrompt] = useState<{
    title: string
    spec: SavedChartSpec
  } | null>(null)

  const showToast = (msg: string) => {
    setToastMessage(msg)
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr))
    }, 2800)
  }

  const chartRepo = useMemo(() => new SavedChartRepository(), [])
  const bookPickRepo = useMemo(() => new BookPickRepository(), [])

  const loadData = useCallback(async () => {
    setIsLoading(true)
    try {
      const chapterRepo = new ChapterRepository()
      const dayRepo = new DayRepository()
      const formRepo = new FormRepository()
      const libraryRepo = new LibraryRepository()

      const [currentOpenCh, allSecs, allQs, allParts, allLibs, allSavedCharts] =
        await Promise.all([
          chapterRepo.getOpenChapter(),
          formRepo.getSections(),
          formRepo.getQuestions(),
          formRepo.getParts(),
          libraryRepo.getLibraries(),
          chartRepo.getAll(),
        ])

      setOpenChapter(currentOpenCh || null)
      setSections(allSecs)
      setQuestions(allQs)
      setParts(allParts)
      setLibraries(allLibs)
      setSavedCharts(allSavedCharts)
      if (currentOpenCh?.id) {
        setBookPicks(await bookPickRepo.getByChapter(currentOpenCh.id))
      } else {
        setBookPicks([])
      }

      const nestedItems = await Promise.all(allLibs.map((l) => libraryRepo.getItems(l.id)))
      setItems(nestedItems.flat())

      const allDays = await dayRepo.getDaysInDateRange('2000-01-01', '2099-12-31')
      setDays(allDays)

      const [nestedAns, nestedLinks] = await Promise.all([
        Promise.all(allDays.map((d) => dayRepo.getAnswersForDate(d.date))),
        Promise.all(allDays.map((d) => dayRepo.getAnswerLinksForDate(d.date))),
      ])
      setAnswers(nestedAns.flat())
      setAnswerLinks(nestedLinks.flat())
    } catch (err) {
      console.error('Failed to load dashboard data:', err)
    } finally {
      setIsLoading(false)
    }
  }, [bookPickRepo, chartRepo])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const boundaryMinutes = useMemo(
    () => getDayBoundaryMinutes(windowStart, windowEnd ?? windowEndHour),
    [windowStart, windowEnd, windowEndHour]
  )

  const todayStr = useMemo(
    () => logicalDate(new Date(), undefined, windowEnd ?? windowEndHour, windowStart),
    [windowStart, windowEnd, windowEndHour]
  )

  const { chapterStartDate, chapterEndDate } = useMemo(() => {
    if (!openChapter) {
      return { chapterStartDate: todayStr, chapterEndDate: todayStr }
    }
    const start = openChapter.startDate
    const rawEnd = openChapter.endDate || todayStr
    const end = rawEnd < start ? start : rawEnd
    return { chapterStartDate: start, chapterEndDate: end }
  }, [openChapter, todayStr])

  const sessions = useMemo(
    () =>
      deriveSessions({
        answers: answers.filter(
          (a) => a.date >= chapterStartDate && a.date <= chapterEndDate
        ),
        answerLinks: answerLinks.filter(
          (l) => l.date >= chapterStartDate && l.date <= chapterEndDate
        ),
        questions,
        parts,
        dayBoundaryMinutes: boundaryMinutes,
      }),
    [answers, answerLinks, questions, parts, chapterStartDate, chapterEndDate, boundaryMinutes]
  )

  const dataset: ChartDatasetInput = useMemo(
    () => ({
      chapterStartDate,
      chapterEndDate,
      days,
      answers,
      answerLinks,
      sections,
      questions,
      parts,
      libraries,
      items,
      dayBoundaryMinutes: boundaryMinutes,
      timeFormat,
      sessions,
      allUserDays: days,
      allUserAnswers: answers,
      trackingExtras,
    }),
    [
      chapterStartDate,
      chapterEndDate,
      days,
      answers,
      answerLinks,
      sections,
      questions,
      parts,
      libraries,
      items,
      boundaryMinutes,
      timeFormat,
      sessions,
      trackingExtras,
    ]
  )

  const premadeModels = useMemo(
    () => buildChapterDashboardModels(dataset, { timeUseMode }),
    [dataset, timeUseMode]
  )

  const filteredPremade = useMemo(() => {
    const qClean = searchQuery.trim()
    const enriched = premadeModels
      .filter((model) => !isChartModelEmpty(model))
      .map((model) => {
        const saved = findSavedChartForSpec(savedCharts, model.spec)
        return {
          key: getSpecKey(model.spec),
          model,
          saved,
          starred: Boolean(saved?.starred),
          onHome: Boolean(saved?.onHome),
        }
      })
      .filter((entry) => {
        if (starredOnly && !entry.starred) return false
        if (selectedCategories.size > 0) {
          const cat = getSpecCategory(entry.model.spec)
          if (!selectedCategories.has(cat)) return false
        }
        return modelMatchesQuery(entry.model, qClean)
      })

    // Starred charts sort first, preserving form order inside each bucket
    return enriched.sort((a, b) => Number(b.starred) - Number(a.starred))
  }, [premadeModels, savedCharts, starredOnly, selectedCategories, searchQuery])

  const customSavedModels = useMemo(() => {
    const qClean = searchQuery.trim()
    return savedCharts
      .filter((c) => !c.deletedAt && c.kind === 'custom')
      .map((saved) => ({
        saved,
        model: compileChartSpec(saved.spec, dataset),
      }))
      .filter(
        (item): item is { saved: SavedChart; model: CompiledChartModel } =>
          item.model !== null &&
          !isChartModelEmpty(item.model) &&
          (!starredOnly || item.saved.starred) &&
          (selectedCategories.size === 0 ||
            selectedCategories.has(getSpecCategory(item.saved.spec))) &&
          modelMatchesQuery(item.model, qClean)
      )
      .sort((a, b) => Number(b.saved.starred) - Number(a.saved.starred))
  }, [savedCharts, dataset, starredOnly, selectedCategories, searchQuery])

  const partColorMap = useMemo(() => {
    const map = new Map<string, number>()
    const overview = premadeModels.find(
      (m) => m.kind === 'polar_clock' || m.kind === 'day_lines'
    )
    if (overview && (overview.kind === 'polar_clock' || overview.kind === 'day_lines')) {
      overview.blocks.forEach((b) => map.set(b.partId, b.colorIndex))
    }
    return map
  }, [premadeModels])

  const inspectItemModalData = useMemo(() => {
    if (!inspectItemId) return null
    const item = items.find((it) => it.id === inspectItemId)
    if (!item) return null
    const lib = libraries.find((l) => l.id === item.libraryId)
    const links = answerLinks.filter(
      (l) =>
        l.itemId === item.id &&
        l.date >= chapterStartDate &&
        l.date <= chapterEndDate
    )
    const dates = Array.from(new Set(links.map((l) => l.date))).sort()
    const ansMap = new Map(answers.map((a) => [a.id, a]))
    const qMap = new Map(questions.map((q) => [q.id, q]))
    const pMap = new Map(parts.map((p) => [p.id, p]))
    const dayMap = new Map(days.map((d) => [d.date, d]))

    const appearances = links
      .map((link) => {
        const ans = ansMap.get(link.answerId)
        const q = ans ? qMap.get(ans.questionId) : undefined
        const p = ans ? pMap.get(ans.partId) : undefined
        const d = dayMap.get(link.date)
        return {
          date: link.date,
          dayTitle: d?.title,
          questionLabel: q?.label || 'Question',
          partLabel: p?.label || lib?.name || 'Item',
          dayRating: d?.dayRating,
        }
      })
      .sort((a, b) => b.date.localeCompare(a.date))

    return {
      itemName: item.name,
      libraryName: lib?.name || 'Library',
      totalUses: links.length,
      firstUsed: dates[0] || '',
      lastUsed: dates[dates.length - 1] || '',
      days: appearances,
    }
  }, [
    inspectItemId,
    items,
    libraries,
    answerLinks,
    answers,
    questions,
    parts,
    days,
    chapterStartDate,
    chapterEndDate,
  ])

  const chapterDaysCount = useMemo(
    () =>
      days.filter(
        (d) => d.date >= chapterStartDate && d.date <= chapterEndDate
      ).length,
    [days, chapterStartDate, chapterEndDate]
  )

  const toggleCategory = (cat: DashboardChartCategory) => {
    setSelectedCategories((prev) => {
      const next = new Set(prev)
      if (next.has(cat)) next.delete(cat)
      else next.add(cat)
      return next
    })
  }

  const refreshSavedCharts = async () => {
    setSavedCharts(await chartRepo.getAll())
  }

  const handleToggleStar = async (
    title: string,
    spec: SavedChartSpec,
    existing?: SavedChart
  ) => {
    const latestCharts = await chartRepo.getAll()
    await toggleSavedChartStar(chartRepo, latestCharts, { title, spec, existing })
    await refreshSavedCharts()
  }

  const handleToggleHome = async (
    title: string,
    spec: SavedChartSpec,
    kind: 'premade' | 'custom',
    existing?: SavedChart
  ) => {
    const latestCharts = await chartRepo.getAll()
    const res = await toggleSavedChartHome(chartRepo, latestCharts, {
      title,
      spec,
      kind,
      existing,
    })
    if (res.status === 'needs_replace') {
      setReplacePrompt({
        title,
        spec,
        kind,
        existing,
      })
      return
    }
    await refreshSavedCharts()
    showToast(res.chart.onHome ? `Added "${title}" to Home` : `Removed "${title}" from Home`)
  }

  const isChartOnBook = (spec: SavedChartSpec) =>
    bookPicks.some(
      (p) => !p.deletedAt && p.type === 'chart' && matchesBookPickRef(p.ref, spec)
    )

  const handleToggleBook = async (title: string, spec: SavedChartSpec) => {
    if (!openChapter?.id) return
    const res = await toggleBookPick({
      chapterId: openChapter.id,
      type: 'chart',
      ref: spec,
    })
    if (res.limitReached) {
      setBookReplacePrompt({ title, spec })
      return
    }
    setBookPicks(await bookPickRepo.getByChapter(openChapter.id))
    showToast(res.added ? `Added "${title}" to book` : `Removed "${title}" from book`)
  }

  const currentHomeCharts = useMemo(
    () =>
      savedCharts
        .filter((c) => !c.deletedAt && c.onHome)
        .sort((a, b) => (a.homeOrder ?? 999) - (b.homeOrder ?? 999)),
    [savedCharts]
  )

  const handleRemoveFromHomePrompt = async (chartId: string) => {
    const target = savedCharts.find((c) => c.id === chartId)
    if (!target) return
    await chartRepo.saveChart({
      id: target.id,
      kind: target.kind,
      title: target.title,
      spec: target.spec,
      starred: target.starred,
      onHome: false,
      homeOrder: undefined,
    })
    await refreshSavedCharts()
    showToast(`Removed "${target.title || 'chart'}" from Home`)
  }

  const handleConfirmPinIncoming = async () => {
    if (!replacePrompt) return
    const latestCharts = await chartRepo.getAll()
    const res = await toggleSavedChartHome(chartRepo, latestCharts, {
      title: replacePrompt.title,
      spec: replacePrompt.spec,
      kind: replacePrompt.kind,
      existing: replacePrompt.existing,
    })
    if (res.status === 'updated') {
      setReplacePrompt(null)
      await refreshSavedCharts()
      showToast(`Added "${replacePrompt.title}" to Home`)
    }
  }

  return (
    <div className="space-y-4 pb-20">
      {toastMessage && (
        <div
          role="status"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-[var(--color-ink)] text-[var(--color-surface)] text-xs font-semibold py-1.5 px-4 rounded-full shadow-lg"
        >
          {toastMessage}
        </div>
      )}
      {/* Compact Header: Search + Starred toggle + Multi-select chart type chips */}
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2 px-0.5">
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-extrabold text-[var(--color-ink)] break-words leading-snug">
              {openChapter?.title || 'Current Chapter'}
            </h2>
            <p className="text-[11px] text-[var(--color-ink-soft)]">
              {formatDateForUser(chapterStartDate)} to {formatDateForUser(chapterEndDate)}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setStarredOnly((v) => !v)}
            aria-pressed={starredOnly}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border transition-colors shrink-0 ${
              starredOnly
                ? 'bg-[var(--color-warn)]/15 border-[var(--color-warn)]/45 text-[var(--color-warn)]'
                : 'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-ink-soft)]'
            }`}
          >
            <Star size={13} fill={starredOnly ? 'currentColor' : 'none'} />
            <span>Starred</span>
          </button>
        </div>

        {/* Search box */}
        <div className="relative">
          <Search
            size={14}
            className="absolute left-3 top-1/2 -translate-y-1/2 text-[var(--color-ink-soft)]"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search charts, parts, items, or notes..."
            className="w-full pl-8 pr-3 py-2 text-xs rounded-xl bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)] placeholder-[var(--color-ink-soft)] focus:outline-hidden focus:border-[var(--color-accent)] transition-colors"
          />
        </div>

        {/* Multi-select chart category filter chips */}
        <div className="flex items-center gap-1.5 overflow-x-auto py-0.5 scrollbar-none">
          {DASHBOARD_CATEGORIES.map((cat) => {
            const active = selectedCategories.has(cat.id)
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => toggleCategory(cat.id)}
                aria-pressed={active}
                className={`px-3 py-1 text-[11px] font-bold rounded-full whitespace-nowrap border transition-colors ${
                  active
                    ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                    : 'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                }`}
              >
                {cat.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Main Content */}
      {isLoading ? (
        <div className="sticker-card p-10 text-center space-y-3">
          <RefreshCw size={24} className="mx-auto text-[var(--color-accent)] animate-spin" />
          <p className="text-xs text-[var(--color-ink-soft)]">Building chapter charts...</p>
        </div>
      ) : !openChapter || (chapterDaysCount === 0 && premadeModels.length === 0) ? (
        <div className="sticker-card p-8 text-center space-y-2.5">
          <div className="w-11 h-11 mx-auto rounded-full bg-[var(--color-bg)] flex items-center justify-center text-[var(--color-accent)]">
            <LayoutDashboard size={22} />
          </div>
          <h3 className="text-sm font-bold text-[var(--color-ink)]">
            Chapter Day 1 Starts Here
          </h3>
          <p className="text-xs text-[var(--color-ink-soft)] max-w-xs mx-auto">
            Fill tonight&apos;s form to populate your current chapter&apos;s live charts.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {chapterDaysCount === 0 && (
            <div className="p-3 rounded-2xl bg-[var(--color-surface)] border border-dashed border-[var(--color-line)] text-xs text-[var(--color-ink-soft)] text-center">
              Brand-new chapter — charts will fill in as soon as you log your first evening.
            </div>
          )}

          {/* Custom Saved Charts section (Explore / Insights charts) */}
          {(customSavedModels.length > 0 || onOpenExplore) && (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2 px-1">
                <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-ink-soft)]">
                  <Bookmark size={13} className="text-[var(--color-accent)]" />
                  <span>Saved charts ({customSavedModels.length})</span>
                </div>
                {onOpenExplore && (
                  <button
                    type="button"
                    onClick={() => onOpenExplore()}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[11px] font-bold text-[var(--color-accent)] hover:border-[var(--color-accent)]"
                  >
                    <Plus size={12} />
                    <span>New chart</span>
                  </button>
                )}
              </div>
              {customSavedModels.length > 0 && (
                <div className="space-y-3">
                  {customSavedModels.map(({ saved, model }) => (
                    <ChartCard
                      key={saved.id}
                      model={model}
                      starred={saved.starred}
                      onHome={saved.onHome}
                      onBook={isChartOnBook(saved.spec)}
                      onToggleBook={
                        openChapter ? () => void handleToggleBook(model.title, saved.spec) : undefined
                      }
                      onToggleStar={() => handleToggleStar(model.title, saved.spec, saved)}
                      onToggleHome={() =>
                        handleToggleHome(model.title, saved.spec, 'custom', saved)
                      }
                      onExpand={() => setExpandedModel(model)}
                      onSelectMiniClockDay={(d) => setInspectClockDate(d)}
                      onSelectLibraryItem={(itemId) => setInspectItemId(itemId)}
                      onNavigateToDay={onNavigateToProfileBrowse}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Chapter Charts */}
          {filteredPremade.length === 0 ? (
            <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)]">
              {starredOnly
                ? 'No starred charts match your current filters. Tap the star icon on any chart to pin it to the top.'
                : 'No charts match your filter criteria.'}
            </div>
          ) : (
            <div className="space-y-3">
              {filteredPremade.map((entry) => (
                <ChartCard
                  key={entry.key}
                  model={entry.model}
                  starred={entry.starred}
                  onHome={entry.onHome}
                  onBook={isChartOnBook(entry.model.spec)}
                  onToggleBook={
                    openChapter
                      ? () => void handleToggleBook(entry.model.title, entry.model.spec)
                      : undefined
                  }
                  timeUseMode={timeUseMode}
                  onChangeTimeUseMode={setTimeUseMode}
                  onToggleStar={() =>
                    handleToggleStar(entry.model.title, entry.model.spec, entry.saved)
                  }
                  onToggleHome={() =>
                    handleToggleHome(
                      entry.model.title,
                      entry.model.spec,
                      'premade',
                      entry.saved
                    )
                  }
                  onExpand={() => setExpandedModel(entry.model)}
                  onSelectMiniClockDay={(d) => setInspectClockDate(d)}
                  onSelectLibraryItem={(itemId) => setInspectItemId(itemId)}
                  onNavigateToDay={onNavigateToProfileBrowse}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {/* Expanded Chart Modal */}
      <MetricDetailModal
        isOpen={expandedModel !== null}
        model={expandedModel}
        onClose={() => setExpandedModel(null)}
        onNavigateToDay={onNavigateToProfileBrowse}
        onSelectMiniClockDay={(d) => setInspectClockDate(d)}
        onSelectLibraryItem={(itemId) => setInspectItemId(itemId)}
      />

      {/* Day Sessions Modal (from mini clocks or day lines) */}
      {inspectClockDate && (
        <DaySessionsModal
          date={inspectClockDate}
          sessions={sessions.filter((s) => s.date === inspectClockDate)}
          partColorMap={partColorMap}
          items={items}
          boundaryMinutes={boundaryMinutes}
          timeFormat={timeFormat}
          onClose={() => setInspectClockDate(null)}
          onNavigateToDay={onNavigateToProfileBrowse}
        />
      )}

      {/* Library Item History Modal */}
      {inspectItemModalData && (
        <ItemHistoryModal
          isOpen={true}
          itemName={inspectItemModalData.itemName}
          libraryName={inspectItemModalData.libraryName}
          totalUses={inspectItemModalData.totalUses}
          firstUsed={inspectItemModalData.firstUsed}
          lastUsed={inspectItemModalData.lastUsed}
          days={inspectItemModalData.days}
          onClose={() => setInspectItemId(null)}
          onNavigateToDay={onNavigateToProfileBrowse}
        />
      )}

      {/* Home limit reached error popup */}
      <ReplaceHomeChartModal
        isOpen={replacePrompt !== null}
        incomingTitle={replacePrompt?.title || 'Chart'}
        currentHomeCharts={currentHomeCharts}
        onRemoveChart={handleRemoveFromHomePrompt}
        onPinIncoming={handleConfirmPinIncoming}
        onCancel={() => setReplacePrompt(null)}
      />

      {openChapter?.id && (
        <ReplaceBookPickModal
          isOpen={bookReplacePrompt !== null}
          chapterId={openChapter.id}
          pickType="chart"
          incomingLabel={bookReplacePrompt?.title || 'Chart'}
          onRemoved={async () => {
            if (openChapter?.id) {
              setBookPicks(await bookPickRepo.getByChapter(openChapter.id))
            }
          }}
          onAddIncoming={async () => {
            if (!openChapter?.id || !bookReplacePrompt) return
            const res = await toggleBookPick({
              chapterId: openChapter.id,
              type: 'chart',
              ref: bookReplacePrompt.spec,
            })
            setBookPicks(await bookPickRepo.getByChapter(openChapter.id))
            if (res.added) showToast(`Added "${bookReplacePrompt.title}" to book`)
          }}
          onClose={() => setBookReplacePrompt(null)}
        />
      )}

      {/* Floating Explore Entry Icon */}
      {onOpenExplore && (
        <button
          type="button"
          data-icon-id="home_explore_open"
          onClick={() => onOpenExplore()}
          aria-label="Open Explore"
          title="Open Explore"
          className="fixed bottom-20 right-4 z-30 w-11 h-11 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] shadow-lg flex items-center justify-center hover:brightness-105 active:scale-95 transition-all"
        >
          <Compass size={19} />
        </button>
      )}
    </div>
  )
}
