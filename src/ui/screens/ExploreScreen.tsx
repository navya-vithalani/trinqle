import React, { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, BookmarkCheck, BookMarked, Pin, Compass } from 'lucide-react'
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
import {
  BookPickRepository,
  ChapterRepository,
  DayRepository,
  FormRepository,
  LibraryRepository,
  SavedChartRepository,
} from '../../data/repositories'
import { compileChartSpec, type ChartDatasetInput } from '../../core/charts/compiler'
import { toggleSavedChartHome } from '../../core/charts/spec'
import { matchesBookPickRef, toggleBookPick } from '../../core/book'
import { getDayBoundaryMinutes } from '../../core/sessions'
import { ChartRenderer } from '../charts/ChartRenderer'
import { ReplaceHomeChartModal } from '../charts/ReplaceHomeChartModal'
import { ReplaceBookPickModal } from '../book/ReplaceBookPickModal'

interface ExploreScreenProps {
  windowStart?: string
  windowEnd?: string
  timeFormat?: '12h' | '24h'
  initialSpec?: SavedChartSpec
  onBack: () => void
  onSaved?: () => void
}

export const ExploreScreen: React.FC<ExploreScreenProps> = ({
  windowStart,
  windowEnd,
  timeFormat = '12h',
  initialSpec,
  onBack,
  onSaved,
}) => {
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

  const [outcomeKey, setOutcomeKey] = useState<string>(initialSpec?.outcomeKey || 'derived.dayRating')
  const [factorKey, setFactorKey] = useState<string>(initialSpec?.factorKey || '')
  const [chartType, setChartType] = useState<'line' | 'scatter'>(
    initialSpec?.chartType === 'scatter' ? 'scatter' : initialSpec?.factorKey ? 'scatter' : 'line'
  )
  const [lag, setLag] = useState<number>(initialSpec?.lag ?? 0)
  const [range, setRange] = useState<'all' | 'chapter' | 'custom'>(initialSpec?.range ?? 'all')
  const [startDate, setStartDate] = useState<string>(initialSpec?.startDate || '')
  const [endDate, setEndDate] = useState<string>(initialSpec?.endDate || '')

  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const [savedId, setSavedId] = useState<string | null>(null)
  const [showReplaceModal, setShowReplaceModal] = useState(false)
  const [showBookReplaceModal, setShowBookReplaceModal] = useState(false)

  const chartRepo = useMemo(() => new SavedChartRepository(), [])
  const bookPickRepo = useMemo(() => new BookPickRepository(), [])
  const boundaryMinutes = getDayBoundaryMinutes(windowStart, windowEnd)

  const showToast = (msg: string) => {
    setToastMessage(msg)
    window.setTimeout(() => {
      setToastMessage((curr) => (curr === msg ? null : curr))
    }, 2800)
  }

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setIsLoading(true)
      try {
        const chapterRepo = new ChapterRepository()
        const dayRepo = new DayRepository()
        const formRepo = new FormRepository()
        const libRepo = new LibraryRepository()

        const [ch, allDays, allAns, allLinks, allSecs, allQs, allParts, allLibs, allItems, allCharts] =
          await Promise.all([
            chapterRepo.getOpenChapter(),
            dayRepo.getAllDays(),
            formRepo.getAllAnswers(),
            formRepo.getAllAnswerLinks(),
            formRepo.getSections(),
            formRepo.getQuestions(),
            formRepo.getParts(),
            libRepo.getLibraries(),
            libRepo.getAllItems(),
            chartRepo.getAll(),
          ])

        if (cancelled) return
        setOpenChapter(ch ?? null)
        setDays(allDays)
        setAnswers(allAns)
        setAnswerLinks(allLinks)
        setSections(allSecs)
        setQuestions(allQs)
        setParts(allParts)
        setLibraries(allLibs)
        setItems(allItems)
        setSavedCharts(allCharts)
        if (ch?.id) {
          setBookPicks(await bookPickRepo.getByChapter(ch.id))
        }

        const sortedDates = allDays
          .filter((d) => !d.deletedAt)
          .map((d) => d.date)
          .sort()
        if (sortedDates.length > 0) {
          setStartDate((prev) => prev || sortedDates[0])
          setEndDate((prev) => prev || sortedDates[sortedDates.length - 1])
        }
      } finally {
        if (!cancelled) setIsLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [chartRepo, bookPickRepo])

  const qMap = useMemo(() => new Map(questions.map((q) => [q.id, q])), [questions])

  const outcomeOptions = useMemo(() => {
    const opts: Array<{ key: string; label: string }> = [
      { key: 'derived.dayRating', label: 'Day Rating (/10)' },
    ]
    for (const p of parts) {
      if (p.deletedAt) continue
      const qLabel = qMap.get(p.questionId)?.label || 'Question'
      if (p.kind === 'scale' || p.kind === 'number') {
        opts.push({ key: `${p.questionId}.${p.id}.value`, label: `${qLabel} > ${p.label}` })
      } else if (p.kind === 'timerange') {
        opts.push({ key: `${p.questionId}.${p.id}.minutes`, label: `${qLabel} > ${p.label} (duration)` })
      }
    }
    return opts
  }, [parts, qMap])

  const factorOptions = useMemo(() => {
    const opts: Array<{ key: string; label: string }> = []
    for (const p of parts) {
      if (p.deletedAt) continue
      const qLabel = qMap.get(p.questionId)?.label || 'Question'
      if (p.kind === 'yesno') {
        opts.push({ key: `${p.questionId}.${p.id}.done`, label: `${qLabel} > ${p.label} (Yes/No)` })
      } else if (p.kind === 'scale' || p.kind === 'number') {
        opts.push({ key: `${p.questionId}.${p.id}.value`, label: `${qLabel} > ${p.label}` })
      } else if (p.kind === 'timerange') {
        opts.push({ key: `${p.questionId}.${p.id}.minutes`, label: `${qLabel} > ${p.label} (duration)` })
      }
    }
    const itemCounts = new Map<string, number>()
    for (const l of answerLinks) {
      if (!l.deletedAt) itemCounts.set(l.itemId, (itemCounts.get(l.itemId) ?? 0) + 1)
    }
    const activeItems = items
      .filter((it) => !it.deletedAt && !it.mergedInto)
      .sort((a, b) => (itemCounts.get(b.id) ?? 0) - (itemCounts.get(a.id) ?? 0))
    for (const it of activeItems) {
      const cnt = itemCounts.get(it.id) ?? 0
      if (cnt > 0) {
        opts.push({ key: `item:${it.id}`, label: `Item: ${it.name} (${cnt})` })
      }
    }
    return opts
  }, [parts, qMap, answerLinks, items])

  const spec: SavedChartSpec = useMemo(() => {
    const resolvedType: 'line' | 'scatter' = factorKey ? chartType : 'line'
    return {
      chartType: resolvedType,
      outcomeKey,
      ...(factorKey ? { factorKey } : {}),
      lag,
      range,
      ...(range === 'custom' ? { startDate, endDate } : {}),
    }
  }, [outcomeKey, factorKey, chartType, lag, range, startDate, endDate])

  const dataset: ChartDatasetInput = useMemo(() => {
    const sortedDates = days
      .filter((d) => !d.deletedAt)
      .map((d) => d.date)
      .sort()
    const chStart = openChapter?.startDate || sortedDates[0] || '2026-01-01'
    const chEnd = openChapter?.endDate || sortedDates[sortedDates.length - 1] || chStart
    return {
      chapterStartDate: chStart,
      chapterEndDate: chEnd < chStart ? chStart : chEnd,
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
      allUserDays: days,
      allUserAnswers: answers,
    }
  }, [openChapter, days, answers, answerLinks, sections, questions, parts, libraries, items, boundaryMinutes, timeFormat])

  const compiledModel = useMemo(() => compileChartSpec(spec, dataset), [spec, dataset])

  const existingSaved = useMemo(
    () => (savedId ? savedCharts.find((c) => c.id === savedId) : undefined),
    [savedCharts, savedId]
  )

  const handleSave = async () => {
    if (!compiledModel) return
    const saved = await chartRepo.saveChart({
      id: existingSaved?.id,
      kind: 'custom',
      title: compiledModel.title,
      spec,
      starred: existingSaved?.starred ?? false,
      onHome: existingSaved?.onHome ?? false,
      homeOrder: existingSaved?.homeOrder,
    })
    setSavedId(saved.id)
    setSavedCharts(await chartRepo.getAll())
    showToast(`Saved "${compiledModel.title}"`)
    onSaved?.()
  }

  const handlePinToHome = async () => {
    if (!compiledModel) return
    const latest = await chartRepo.getAll()
    const res = await toggleSavedChartHome(chartRepo, latest, {
      title: compiledModel.title,
      spec,
      kind: 'custom',
      existing: existingSaved,
    })
    if (res.status === 'needs_replace') {
      setShowReplaceModal(true)
      return
    }
    setSavedId(res.chart.id)
    setSavedCharts(await chartRepo.getAll())
    showToast(res.chart.onHome ? `Pinned "${compiledModel.title}" to Home` : `Removed from Home`)
    onSaved?.()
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
    setSavedCharts(await chartRepo.getAll())
  }

  const handleConfirmPinAfterRemove = async () => {
    if (!compiledModel) return
    const latest = await chartRepo.getAll()
    const res = await toggleSavedChartHome(chartRepo, latest, {
      title: compiledModel.title,
      spec,
      kind: 'custom',
      existing: existingSaved,
    })
    if (res.status === 'updated') {
      setSavedId(res.chart.id)
      setShowReplaceModal(false)
      setSavedCharts(await chartRepo.getAll())
      showToast(`Pinned "${compiledModel.title}" to Home`)
      onSaved?.()
    }
  }

  return (
    <div className="min-h-screen bg-[var(--color-bg)] flex flex-col">
      {toastMessage && (
        <div
          role="status"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-[var(--color-ink)] text-[var(--color-surface)] text-xs font-semibold py-1.5 px-4 rounded-full shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      {/* Top Bar */}
      <header className="sticky top-0 z-20 bg-[var(--color-surface)]/95 backdrop-blur-md border-b-2 border-[var(--color-line)] px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-ink)] hover:text-[var(--color-accent)]"
        >
          <ArrowLeft size={16} />
          <span>Back</span>
        </button>
        <div className="flex items-center gap-1.5">
          <Compass size={16} className="text-[var(--color-accent)]" />
          <h1 className="text-sm font-extrabold text-[var(--color-ink)]">Explore</h1>
        </div>
        <div className="w-12" />
      </header>

      <main className="flex-1 p-4 space-y-4 pb-10">
        {isLoading ? (
          <div className="sticker-card p-8 text-center text-xs text-[var(--color-ink-soft)]">
            Loading metrics...
          </div>
        ) : (
          <>
            {/* Compact Controls Card */}
            <div className="sticker-card p-3.5 space-y-3 text-xs">
              <div>
                <label
                  htmlFor="explore-outcome-select"
                  className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] block mb-1"
                >
                  Outcome
                </label>
                <select
                  id="explore-outcome-select"
                  value={outcomeKey}
                  onChange={(e) => {
                    setOutcomeKey(e.target.value)
                    setSavedId(null)
                  }}
                  className="w-full p-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] font-semibold outline-none"
                >
                  {outcomeOptions.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label
                  htmlFor="explore-factor-select"
                  className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] block mb-1"
                >
                  Factor (optional)
                </label>
                <select
                  id="explore-factor-select"
                  value={factorKey}
                  onChange={(e) => {
                    const next = e.target.value
                    setFactorKey(next)
                    setChartType(next ? 'scatter' : 'line')
                    setSavedId(null)
                  }}
                  className="w-full p-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] font-semibold outline-none"
                >
                  <option value="">None (time trend)</option>
                  {factorOptions.map((o) => (
                    <option key={o.key} value={o.key}>
                      {o.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] block mb-1">
                    Chart type
                  </span>
                  <div className="grid grid-cols-2 gap-1 p-0.5 rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)]">
                    <button
                      type="button"
                      onClick={() => {
                        setChartType('line')
                        setSavedId(null)
                      }}
                      className={`py-1.5 rounded-lg text-[11px] font-bold transition-colors ${
                        (factorKey ? chartType : 'line') === 'line'
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                          : 'text-[var(--color-ink-soft)]'
                      }`}
                    >
                      Line
                    </button>
                    <button
                      type="button"
                      disabled={!factorKey}
                      onClick={() => {
                        setChartType('scatter')
                        setSavedId(null)
                      }}
                      className={`py-1.5 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-40 ${
                        factorKey && chartType === 'scatter'
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                          : 'text-[var(--color-ink-soft)]'
                      }`}
                    >
                      Scatter
                    </button>
                  </div>
                </div>

                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] block mb-1">
                    Lag (days)
                  </span>
                  <div className="grid grid-cols-4 gap-1 p-0.5 rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)]">
                    {[0, 1, 2, 3].map((l) => (
                      <button
                        key={l}
                        type="button"
                        disabled={!factorKey}
                        onClick={() => {
                          setLag(l)
                          setSavedId(null)
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-bold transition-colors disabled:opacity-40 ${
                          lag === l && factorKey
                            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                            : 'text-[var(--color-ink-soft)]'
                        }`}
                      >
                        +{l}d
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] block">
                  Date range
                </span>
                <div className="grid grid-cols-3 gap-1.5">
                  {(['all', 'chapter', 'custom'] as const).map((r) => (
                    <button
                      key={r}
                      type="button"
                      onClick={() => {
                        setRange(r)
                        setSavedId(null)
                      }}
                      className={`py-1.5 px-2 rounded-xl border text-[11px] font-bold transition-colors ${
                        range === r
                          ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                          : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)]'
                      }`}
                    >
                      {r === 'all' ? 'All data' : r === 'chapter' ? 'This chapter' : 'Custom'}
                    </button>
                  ))}
                </div>

                {range === 'custom' && (
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <input
                      type="date"
                      value={startDate}
                      onChange={(e) => {
                        setStartDate(e.target.value)
                        setSavedId(null)
                      }}
                      aria-label="Custom range start date"
                      className="p-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-semibold"
                    />
                    <input
                      type="date"
                      value={endDate}
                      onChange={(e) => {
                        setEndDate(e.target.value)
                        setSavedId(null)
                      }}
                      aria-label="Custom range end date"
                      className="p-1.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-semibold"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Chart Preview Card */}
            <div className="sticker-card p-3.5 space-y-2.5">
              {compiledModel ? (
                <>
                  <div>
                    <h2 className="text-xs font-extrabold text-[var(--color-ink)]">
                      {compiledModel.title}
                    </h2>
                    <p className="text-[10px] text-[var(--color-ink-soft)]">
                      {compiledModel.subtitle}
                    </p>
                  </div>
                  <ChartRenderer model={compiledModel} />
                </>
              ) : (
                <div className="py-8 text-center text-xs text-[var(--color-ink-soft)]">
                  Pick an outcome to preview your custom chart.
                </div>
              )}
            </div>

            {/* Bottom Actions: Save, Pin to Home & Add to book */}
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!compiledModel}
                onClick={handleSave}
                className="flex-1 py-2.5 px-3 rounded-[var(--radius-m)] border-2 border-[var(--color-accent)] bg-[var(--color-surface)] text-[var(--color-accent)] font-bold text-xs flex items-center justify-center gap-1.5 disabled:opacity-50"
              >
                <BookmarkCheck size={14} />
                <span>{existingSaved ? 'Saved' : 'Save'}</span>
              </button>

              <button
                type="button"
                disabled={!compiledModel}
                onClick={handlePinToHome}
                className="flex-1 py-2.5 px-3 rounded-[var(--radius-m)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] font-bold text-xs flex items-center justify-center gap-1.5 shadow-xs disabled:opacity-50"
              >
                <Pin size={14} />
                <span>{existingSaved?.onHome ? 'Pinned on Home' : 'Pin to Home'}</span>
              </button>

              {(() => {
                const isOnBook = Boolean(
                  openChapter &&
                    bookPicks.some(
                      (p) => !p.deletedAt && p.type === 'chart' && matchesBookPickRef(p.ref, spec)
                    )
                )
                return (
                  <button
                    type="button"
                    data-icon-id="chart_add_to_book"
                    disabled={!compiledModel || !openChapter}
                    aria-label={isOnBook ? 'Added to book' : 'Add chart to book'}
                    title={isOnBook ? 'Added to book' : 'Add to book'}
                    aria-pressed={isOnBook}
                    onClick={async () => {
                      if (!openChapter) return
                      const res = await toggleBookPick({
                        chapterId: openChapter.id,
                        type: 'chart',
                        ref: spec,
                      })
                      if (res.limitReached) {
                        setShowBookReplaceModal(true)
                        return
                      }
                      setBookPicks(await bookPickRepo.getByChapter(openChapter.id))
                      showToast(res.added ? 'Added chart to book' : 'Removed chart from book')
                    }}
                    className={`p-2.5 rounded-[var(--radius-m)] border-2 flex items-center justify-center shrink-0 transition-colors disabled:opacity-50 ${
                      isOnBook
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-accent)]'
                        : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                    }`}
                  >
                    <BookMarked size={15} />
                  </button>
                )
              })()}
            </div>
          </>
        )}
      </main>

      <ReplaceHomeChartModal
        isOpen={showReplaceModal}
        incomingTitle={compiledModel?.title || 'Custom chart'}
        currentHomeCharts={currentHomeCharts}
        onRemoveChart={handleRemoveFromHomePrompt}
        onPinIncoming={handleConfirmPinAfterRemove}
        onCancel={() => setShowReplaceModal(false)}
      />

      {openChapter?.id && (
        <ReplaceBookPickModal
          isOpen={showBookReplaceModal}
          chapterId={openChapter.id}
          pickType="chart"
          incomingLabel={compiledModel?.title || 'Custom chart'}
          onRemoved={async () => {
            if (openChapter?.id) {
              setBookPicks(await bookPickRepo.getByChapter(openChapter.id))
            }
          }}
          onAddIncoming={async () => {
            if (!openChapter?.id) return
            const res = await toggleBookPick({
              chapterId: openChapter.id,
              type: 'chart',
              ref: spec,
            })
            setBookPicks(await bookPickRepo.getByChapter(openChapter.id))
            if (res.added) showToast('Added chart to book')
          }}
          onClose={() => setShowBookReplaceModal(false)}
        />
      )}
    </div>
  )
}
