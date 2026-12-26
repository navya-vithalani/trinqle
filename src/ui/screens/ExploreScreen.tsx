import React, { useEffect, useMemo, useState } from 'react'
import { ArrowLeft, Compass, Home, X } from 'lucide-react'
import {
  ChapterRepository,
  FactsRepository,
  LibraryRepository,
  SavedChartRepository,
  StudioRepository,
} from '../../data/repositories'
import type { Chapter, FactRow, Item, SavedChart } from '../../data/types'
import {
  buildExploreMetricDescriptors,
  compileExploreVisualFromFacts,
  MAX_HOME_PINNED_CHARTS,
  type DashboardChartCard,
  type ExploreMetricDescriptor,
} from '../../core/dashboardCharts'
import { listDaysBetween } from '../../core/logicalDay'
import { loadAppSettings } from '../../core/settings'
import { parseHHMMToMinutes } from '../../core/timeValue'
import { ChartCardVisual } from '../charts/ChartCardVisual'
import { useBackLayer } from '../hooks/useBackLayer'

interface ExploreScreenProps {
  onBack?: () => void
  onSaved?: () => void
}

export const ExploreScreen: React.FC<ExploreScreenProps> = ({ onBack, onSaved }) => {
  const [loading, setLoading] = useState(true)
  const [openChapter, setOpenChapter] = useState<Chapter | null>(null)
  const [facts, setFacts] = useState<FactRow[]>([])
  const [itemsById, setItemsById] = useState<Map<string, Item>>(() => new Map())
  const [metrics, setMetrics] = useState<ExploreMetricDescriptor[]>([])
  const [dayStartsAtMinutes, setDayStartsAtMinutes] = useState(180)
  const [timeFormat, setTimeFormat] = useState<'12h' | '24h'>('12h')
  const [pinnedHome, setPinnedHome] = useState<SavedChart[]>([])

  const [outcomeKey, setOutcomeKey] = useState('dayRating')
  const [factorKey, setFactorKey] = useState('')
  const [chartType, setChartType] = useState<'line' | 'scatter'>('line')
  const [lag, setLag] = useState(0)
  const [range, setRange] = useState<'chapter' | 'all' | 'custom'>('chapter')
  const [customFrom, setCustomFrom] = useState('')
  const [customTo, setCustomTo] = useState('')
  const [notice, setNotice] = useState<string | null>(null)
  const [showReplaceDialog, setShowReplaceDialog] = useState(false)

  useBackLayer(showReplaceDialog, () => setShowReplaceDialog(false), { scrollLock: true })

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      setLoading(true)
      try {
        const factsRepo = new FactsRepository()
        await factsRepo.ensureFactsUpToDate()

        const [ch, settings, trinkets, qubits, items, homePinned] = await Promise.all([
          new ChapterRepository().getOpenChapter(),
          loadAppSettings(),
          new StudioRepository().getTrinkets(undefined, { includeRetired: true }),
          new StudioRepository().getQubits(undefined, { includeRetired: true }),
          new LibraryRepository().getAllItems(),
          new SavedChartRepository().getHomeCharts(),
        ])

        const practiceMode = !ch
        const loadedFacts = (
          await factsRepo.getAllFacts({ includePractice: practiceMode, includeLegacy: false })
        ).filter((f) => (practiceMode ? Boolean(f.practice) : !f.practice))

        const boundaryMin = parseHHMMToMinutes(settings.dayStartsAt) ?? 180
        const desc = buildExploreMetricDescriptors({
          trinkets: trinkets.filter((t) => !t.deletedAt),
          qubits: qubits.filter((q) => !q.deletedAt),
          items: items.filter((i) => !i.deletedAt),
          facts: loadedFacts,
          dayStartsAtMinutes: boundaryMin,
          timeFormat: settings.timeFormat,
        })

        if (!cancelled) {
          setOpenChapter(ch ?? null)
          setFacts(loadedFacts)
          setItemsById(new Map(items.filter((i) => !i.deletedAt).map((i) => [i.id, i])))
          setMetrics(desc)
          setDayStartsAtMinutes(boundaryMin)
          setTimeFormat(settings.timeFormat)
          setPinnedHome(homePinned)
          setOutcomeKey((curr) =>
            desc.length > 0 && !desc.some((m) => m.key === curr) ? desc[0].key : curr
          )
          if (!ch) setRange('all')
        }
      } finally {
        if (!cancelled) setLoading(false)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [])

  const chapterDates = useMemo(() => {
    if (!openChapter) return facts.map((f) => f.date)
    return listDaysBetween(openChapter.startDate, openChapter.endDate || openChapter.plannedEndDate)
  }, [openChapter, facts])

  const compiledVisual = useMemo(
    () =>
      compileExploreVisualFromFacts({
        facts,
        chapterDates,
        metrics,
        outcomeKey,
        factorKey: factorKey || undefined,
        chartType: factorKey && chartType === 'scatter' ? 'scatter' : 'line',
        lag,
        range,
        customFrom: customFrom || undefined,
        customTo: customTo || undefined,
        dayStartsAtMinutes,
        timeFormat,
        itemsById,
      }),
    [
      facts,
      chapterDates,
      metrics,
      outcomeKey,
      factorKey,
      chartType,
      lag,
      range,
      customFrom,
      customTo,
      dayStartsAtMinutes,
      timeFormat,
      itemsById,
    ]
  )

  const previewCard: DashboardChartCard = useMemo(
    () => ({
      chartKey: 'v3:explore_preview',
      viewFocus: 'questions',
      categories: ['overview'],
      title: compiledVisual.outcomeLabel,
      subtitle: compiledVisual.factorLabel
        ? `vs ${compiledVisual.factorLabel}`
        : 'Explore preview',
      summaryText: compiledVisual.statSummary,
      displayMode: 'line',
      starred: false,
      onHome: false,
      visual: compiledVisual,
    }),
    [compiledVisual]
  )

  const buildCustomSpec = () => ({
    outcomeKey,
    ...(factorKey ? { factorKey } : {}),
    chartType: factorKey && chartType === 'scatter' ? 'scatter' : 'line',
    lag,
    range,
    ...(range === 'custom' && customFrom ? { startDate: customFrom } : {}),
    ...(range === 'custom' && customTo ? { endDate: customTo } : {}),
  })

  const buildChartTitle = () =>
    compiledVisual.factorLabel
      ? `${compiledVisual.outcomeLabel} vs ${compiledVisual.factorLabel}`
      : compiledVisual.outcomeLabel

  const handleSaveAndPin = async (replaceSavedId?: string) => {
    const repo = new SavedChartRepository()
    const currentHome = await repo.getHomeCharts()

    if (!replaceSavedId && currentHome.length >= MAX_HOME_PINNED_CHARTS) {
      setPinnedHome(currentHome)
      setShowReplaceDialog(true)
      return
    }

    let targetOrder = currentHome.reduce((m, c) => Math.max(m, c.homeOrder ?? 0), 0) + 1
    if (replaceSavedId) {
      const oldRow = currentHome.find((c) => c.id === replaceSavedId)
      if (oldRow) {
        targetOrder = oldRow.homeOrder ?? 1
        await repo.saveChart({
          id: oldRow.id,
          kind: oldRow.kind,
          title: oldRow.title,
          spec: oldRow.spec,
          starred: oldRow.starred,
          onHome: false,
          homeOrder: undefined,
        })
      }
    }

    await repo.saveChart({
      kind: 'custom',
      title: buildChartTitle(),
      spec: buildCustomSpec(),
      starred: true,
      onHome: true,
      homeOrder: targetOrder,
    })

    setShowReplaceDialog(false)
    setNotice('Saved & pinned chart to Home.')
    onSaved?.()
  }

  return (
    <div className="min-h-screen bg-[var(--color-bg)] flex flex-col">
      <header className="sticky top-0 z-20 bg-[var(--color-surface)]/95 backdrop-blur-md border-b-2 border-[var(--color-line)] px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          {onBack && (
            <button
              type="button"
              data-icon-id="back_arrow"
              onClick={onBack}
              aria-label="Back"
              className="p-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] shrink-0"
            >
              <ArrowLeft size={16} />
            </button>
          )}
          <div className="flex items-center gap-1.5 min-w-0">
            <Compass size={18} className="text-[var(--color-accent)] shrink-0" />
            <h1 className="text-base font-extrabold text-[var(--color-ink)] truncate">Explore</h1>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleSaveAndPin()}
          disabled={loading || metrics.length === 0}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold disabled:opacity-45 shrink-0"
        >
          <Home size={13} />
          <span>Pin to Home</span>
        </button>
      </header>

      <main className="flex-1 p-4 space-y-4 max-w-[440px] w-full mx-auto pb-20">
        {notice && (
          <div
            role="status"
            className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-semibold text-[var(--color-ink)]"
          >
            {notice}
          </div>
        )}

        {/* Query Controls */}
        <section className="sticker-card p-3.5 space-y-3" aria-label="Explore controls">
          <div className="space-y-1">
            <label htmlFor="explore-outcome" className="text-[11px] font-bold text-[var(--color-ink-soft)]">
              Metric (Y)
            </label>
            <select
              id="explore-outcome"
              value={outcomeKey}
              onChange={(e) => setOutcomeKey(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
            >
              {metrics.map((m) => (
                <option key={m.key} value={m.key}>
                  {m.label}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <label htmlFor="explore-factor" className="text-[11px] font-bold text-[var(--color-ink-soft)]">
              Compare with (X, optional)
            </label>
            <select
              id="explore-factor"
              value={factorKey}
              onChange={(e) => {
                const next = e.target.value
                setFactorKey(next)
                if (!next) setLag(0)
              }}
              className="w-full px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
            >
              <option value="">None (single metric trend)</option>
              {metrics
                .filter((m) => m.key !== outcomeKey)
                .map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
            </select>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 text-[11px] font-bold">
              {(['line', 'scatter'] as const).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  disabled={mode === 'scatter' && !factorKey}
                  aria-pressed={chartType === mode}
                  onClick={() => setChartType(mode)}
                  className={`px-3 py-1 rounded-lg capitalize disabled:opacity-40 ${
                    chartType === mode
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                      : 'text-[var(--color-ink-soft)]'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>

            <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 text-[11px] font-bold">
              {[0, 1, 2, 3].map((l) => (
                <button
                  key={l}
                  type="button"
                  disabled={!factorKey && l > 0}
                  aria-pressed={lag === l}
                  onClick={() => setLag(l)}
                  className={`px-2.5 py-1 rounded-lg disabled:opacity-40 ${
                    lag === l
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                      : 'text-[var(--color-ink-soft)]'
                  }`}
                >
                  +{l}d
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2 pt-1 border-t border-[var(--color-line)]/60">
            <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 text-[11px] font-bold">
              {(
                [
                  { id: 'chapter', label: 'Chapter' },
                  { id: 'all', label: 'All data' },
                  { id: 'custom', label: 'Custom' },
                ] as const
              ).map((r) => (
                <button
                  key={r.id}
                  type="button"
                  disabled={r.id === 'chapter' && !openChapter}
                  aria-pressed={range === r.id}
                  onClick={() => setRange(r.id)}
                  className={`px-3 py-1 rounded-lg disabled:opacity-40 ${
                    range === r.id
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                      : 'text-[var(--color-ink-soft)]'
                  }`}
                >
                  {r.label}
                </button>
              ))}
            </div>

            {range === 'custom' && (
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  value={customFrom}
                  onChange={(e) => setCustomFrom(e.target.value)}
                  aria-label="Custom start date"
                  className="px-2.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs text-[var(--color-ink)]"
                />
                <input
                  type="date"
                  value={customTo}
                  onChange={(e) => setCustomTo(e.target.value)}
                  aria-label="Custom end date"
                  className="px-2.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs text-[var(--color-ink)]"
                />
              </div>
            )}
          </div>
        </section>

        {/* Chart Canvas */}
        <section className="sticker-card p-3.5 space-y-2.5" aria-label="Explore chart preview">
          {loading ? (
            <p className="text-xs text-[var(--color-ink-soft)] py-8 text-center">Loading metrics…</p>
          ) : metrics.length === 0 ? (
            <p className="text-xs text-[var(--color-ink-soft)] py-8 text-center">
              Log some entries first so metrics can be explored here.
            </p>
          ) : (
            <>
              <div>
                <h2 className="text-sm font-extrabold text-[var(--color-ink)]">
                  {buildChartTitle()}
                </h2>
                <p className="text-[11px] text-[var(--color-ink-soft)]">
                  Lag +{lag}d · {range === 'chapter' ? 'Open chapter' : range === 'all' ? 'All non-practice history' : 'Custom range'}
                </p>
              </div>
              <ChartCardVisual card={previewCard} />
            </>
          )}
        </section>
      </main>

      {showReplaceDialog && (
        <div
          onClick={() => setShowReplaceDialog(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-label="Replace pinned Home chart"
            className="w-full max-w-sm rounded-3xl bg-[var(--color-surface)] border-2 border-[var(--color-line)] p-5 space-y-3 shadow-2xl"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-extrabold text-[var(--color-ink)]">
                  Home has {MAX_HOME_PINNED_CHARTS} pinned charts
                </h3>
                <p className="text-xs text-[var(--color-ink-soft)] mt-0.5">
                  Pick one to replace:
                </p>
              </div>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label="Cancel replace"
                onClick={() => setShowReplaceDialog(false)}
                className="p-1 rounded-full text-[var(--color-ink-soft)]"
              >
                <X size={16} />
              </button>
            </div>
            <div className="space-y-1.5">
              {pinnedHome.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => void handleSaveAndPin(p.id)}
                  className="w-full text-left px-3 py-2 rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] text-xs font-bold text-[var(--color-ink)]"
                >
                  Replace {p.title || 'Pinned chart'}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
