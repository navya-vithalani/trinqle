import React, { useMemo, useState } from 'react'
import { Sparkles, GitCompare, MessageCircleHeart, Maximize2, Minimize2, Target } from 'lucide-react'
import type { BookRenderedPage, BookTextChunk } from '../../core/book'
import { getIconAriaLabel } from '../../core/iconRegistry'
import type { Theme } from '../../themes/types'
import { formatDateForUser } from '../../core/settings'
import { getStickerById } from '../../core/stickers'
import { getColorSwatch } from '../../core/colors'
import { MarkdownText } from '../components/MarkdownText'
import {
  compileChartSpec,
  type ChartDatasetInput,
  type CompiledChartModel,
} from '../../core/charts/compiler'
import type {
  FrozenChartModel,
  FrozenDayIdentifierStrip,
  FrozenDayLine,
  FrozenFormDiffItem,
  FrozenTargetStat,
  Insight,
  SavedChartSpec,
} from '../../legacy/types'

export const FlowingTextBody: React.FC<{
  chunks: BookTextChunk[]
  accent: string
  inkSoft: string
}> = ({ chunks, accent, inkSoft }) => (
  <div className="space-y-3.5">
    {chunks.map((c, idx) => (
      <article key={`${c.itemId}-${idx}`} className="space-y-1">
        {c.heading && (
          <div className="flex items-baseline justify-between gap-2">
            <h3 className="text-xs font-bold leading-snug" style={{ color: accent }}>
              {c.heading}
              {c.isContinuation ? ' (cont.)' : ''}
            </h3>
            {c.meta && (
              <span className="text-[9px] shrink-0" style={{ color: inkSoft }}>
                {c.meta}
              </span>
            )}
          </div>
        )}
        <MarkdownText
          text={c.text}
          className="text-[12.5px] leading-relaxed break-words space-y-1.5"
        />
      </article>
    ))}
  </div>
)

export const ChartsBody: React.FC<{
  page: BookRenderedPage
  chartDataset?: ChartDatasetInput
  accent: string
  inkSoft: string
  interactive?: boolean
}> = ({ page, chartDataset, accent, inkSoft, interactive = false }) => {
  const { charts } = page.data as {
    charts: Array<{ id: string; title: string; data: unknown }>
  }
  const [expandedId, setExpandedId] = useState<string | null>(null)

  const compiledList = useMemo(() => {
    return charts.map((c) => {
      const frozenModel = (c.data as FrozenChartModel | undefined)?.model
      if (isCompiledChartModel(frozenModel)) {
        return { id: c.id, title: c.title, model: frozenModel, snapshot: c.data as FrozenChartModel }
      }
      const maybeSpec = c.data as SavedChartSpec
      if (chartDataset && maybeSpec && typeof maybeSpec === 'object' && 'chartType' in maybeSpec) {
        return {
          id: c.id,
          title: c.title,
          model: compileChartSpec(maybeSpec, chartDataset),
          snapshot: undefined,
        }
      }
      return {
        id: c.id,
        title: c.title,
        model: null,
        snapshot:
          c.data && typeof c.data === 'object' && 'series' in c.data
            ? (c.data as FrozenChartModel)
            : undefined,
      }
    })
  }, [charts, chartDataset])

  return (
    <div className="space-y-2">
      {compiledList.map((entry) => {
        const isExpanded = interactive && expandedId === entry.id
        return (
          <div
            key={entry.id}
            className={`p-2 rounded-xl bg-black/[0.04] space-y-1 ${
              interactive ? 'transition-all hover:bg-black/[0.07]' : ''
            }`}
          >
            <div className="flex items-center justify-between gap-2">
              <div className="text-[10px] font-bold break-words whitespace-normal" style={{ color: accent }}>
                {entry.model?.title || entry.title}
              </div>
              {interactive && entry.model && (
                <button
                  type="button"
                  data-icon-id="chart_expand"
                  aria-label={getIconAriaLabel('chart_expand', { active: isExpanded })}
                  onClick={() => setExpandedId((prev) => (prev === entry.id ? null : entry.id))}
                  className="p-1 rounded hover:bg-black/10 opacity-75 hover:opacity-100 shrink-0"
                >
                  {isExpanded ? <Minimize2 size={11} /> : <Maximize2 size={11} />}
                </button>
              )}
            </div>
            {entry.model ? (
              <CompiledBookChartVisual model={entry.model} accent={accent} inkSoft={inkSoft} />
            ) : entry.snapshot ? (
              <LegacyFrozenChart model={entry.snapshot} inkSoft={inkSoft} />
            ) : (
              <p className="text-[11px]" style={{ color: inkSoft }}>
                Saved snapshot chart ({entry.title})
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}

function isCompiledChartModel(value: unknown): value is CompiledChartModel {
  if (!value || typeof value !== 'object') return false
  const candidate = value as { kind?: unknown; title?: unknown; spec?: unknown }
  return (
    typeof candidate.title === 'string' &&
    typeof candidate.spec === 'object' &&
    candidate.spec !== null &&
    [
      'yesno_heatmap',
      'scale_number_series',
      'text_heatmap',
      'library_part',
      'library_item',
      'polar_clock',
      'day_lines',
      'timerange_part',
      'timerange_summary',
      'custom_xy',
      'line',
      'scatter',
    ].includes(String(candidate.kind))
  )
}

const CompiledBookChartVisual: React.FC<{
  model: CompiledChartModel
  accent: string
  inkSoft: string
}> = ({ model, accent, inkSoft }) => {
  const fallbackTitle = model.title
  if (model.kind === 'scale_number_series') {
    const finite = model.points.filter((p) => typeof p.value === 'number' && !p.isMissing && !p.isUnreachable)
    if (finite.length === 0) {
      return (
        <p className="text-[10px]" style={{ color: inkSoft }}>
          No numeric readings in this chapter window.
        </p>
      )
    }
    const vals = finite.map((p) => p.value as number)
    const min = Math.min(...vals)
    const max = Math.max(...vals)
    const span = max - min || 1
    const coords = finite.map((p, idx) => {
      const val = p.value as number
      const x = Math.round(16 + (idx / Math.max(1, finite.length - 1)) * 268)
      const y = Math.round(74 - ((val - min) / span) * 58)
      return { date: p.date, val, x, y }
    })
    return (
      <svg viewBox="0 0 300 90" role="img" aria-label={model.title} className="w-full h-20">
        <line x1="16" y1="74" x2="284" y2="74" stroke="currentColor" strokeOpacity="0.18" />
        <polyline
          points={coords.map((c) => `${c.x},${c.y}`).join(' ')}
          fill="none"
          stroke={accent}
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {coords.map((c) => (
          <circle key={c.date} cx={c.x} cy={c.y} r="3" fill={accent}>
            <title>{`${formatDateForUser(c.date, { includeYear: false })}: ${Math.round(c.val * 100) / 100}`}</title>
          </circle>
        ))}
      </svg>
    )
  }

  if (model.kind === 'yesno_heatmap') {
    return (
      <div className="space-y-1">
        <div className="flex flex-wrap gap-1">
          {model.cells.map((cell) => (
            <span
              key={cell.date}
              title={`${formatDateForUser(cell.date, { includeYear: false })}: ${cell.status}`}
              className="w-3.5 h-3.5 rounded-[3px] text-[8px] font-bold flex items-center justify-center border border-black/15"
              style={
                cell.status === 'yes'
                  ? { backgroundColor: accent, color: 'var(--color-on-accent, var(--color-surface))' }
                  : undefined
              }
            >
              {cell.status === 'yes' ? 'Y' : cell.status === 'no' ? 'N' : ''}
            </span>
          ))}
        </div>
        <p className="text-[9px]" style={{ color: inkSoft }}>
          Yes: {model.yesCount} · No: {model.noCount}
        </p>
      </div>
    )
  }

  if (model.kind === 'text_heatmap') {
    return (
      <p className="text-[10px]" style={{ color: inkSoft }}>
        {model.filledDays} written days · {model.totalWords} words
      </p>
    )
  }

  if (model.kind === 'library_part') {
    const bars = model.items.slice(0, 6)
    const maxCount = Math.max(1, ...bars.map((b) => b.count))
    return (
      <div className="space-y-1">
        {bars.map((b) => (
          <div key={b.itemId} className="grid grid-cols-[72px_1fr_24px] items-center gap-1.5 text-[10px]">
            <span className="truncate">{b.name}</span>
            <span className="h-2 rounded-full bg-black/10 overflow-hidden">
              <span
                className="block h-full rounded-full"
                style={{ width: `${Math.round((b.count / maxCount) * 100)}%`, backgroundColor: accent }}
              />
            </span>
            <span className="text-right font-semibold">{b.count}</span>
          </div>
        ))}
      </div>
    )
  }

  if (model.kind === 'library_item') {
    return (
      <p className="text-[10px]" style={{ color: inkSoft }}>
        {model.itemName} · {model.totalUses} uses across {model.dates.length} days
      </p>
    )
  }

  if (model.kind === 'polar_clock' || model.kind === 'day_lines') {
    const hourBins = new Array<number>(24).fill(0)
    for (const b of model.blocks) {
      const hr = Math.floor(((b.meanStartMinutes % 1440) + 1440) % 1440 / 60)
      hourBins[hr] += b.sessionCount
    }
    const maxBin = Math.max(1, ...hourBins)
    return (
      <svg viewBox="0 0 300 72" role="img" aria-label={model.title} className="w-full h-16">
        {hourBins.map((val, hr) => {
          const h = Math.max(3, Math.round((val / maxBin) * 56))
          return (
            <rect
              key={hr}
              x={10 + hr * 11.8}
              y={66 - h}
              width="9"
              height={h}
              rx="2"
              fill={accent}
              fillOpacity="0.82"
            >
              <title>{`${hr}:00 · ${val} blocks`}</title>
            </rect>
          )
        })}
      </svg>
    )
  }

  if (model.kind === 'timerange_part') {
    return (
      <p className="text-[10px]" style={{ color: inkSoft }}>
        {model.sessionCount} sessions ({model.activeDays}d) · Avg {Math.round(model.avgSessionMinutes)}m
      </p>
    )
  }

  if (model.kind === 'custom_xy') {
    const valid = model.points.filter((p) => typeof p.x === 'number' && typeof p.y === 'number')
    if (valid.length === 0) {
      return (
        <p className="text-[10px]" style={{ color: inkSoft }}>
          Not enough paired points.
        </p>
      )
    }
    const xs = valid.map((p) => p.x)
    const ys = valid.map((p) => p.y)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minY = Math.min(...ys)
    const maxY = Math.max(...ys)
    return (
      <svg viewBox="0 0 300 84" role="img" aria-label={model.title} className="w-full h-20">
        {valid.map((p, idx) => {
          const cx = Math.round(18 + ((p.x - minX) / (maxX - minX || 1)) * 264)
          const cy = Math.round(70 - ((p.y - minY) / (maxY - minY || 1)) * 54)
          return (
            <circle key={`${p.date}-${idx}`} cx={cx} cy={cy} r="3.5" fill={accent} fillOpacity="0.85">
              <title>{`${formatDateForUser(p.date, { includeYear: false })}: (${p.x}, ${p.y})`}</title>
            </circle>
          )
        })}
      </svg>
    )
  }

  return (
    <p className="text-[10px]" style={{ color: inkSoft }}>
      {fallbackTitle}
    </p>
  )
}

const LegacyFrozenChart: React.FC<{ model: FrozenChartModel; inkSoft: string }> = ({
  model,
  inkSoft,
}) => {
  const first = Array.isArray(model.series)
    ? (model.series[0] as Record<string, unknown> | undefined)
    : undefined
  if (model.type === 'line' && Array.isArray(first?.data)) {
    const values = first.data as Array<number | null>
    const finite = values.filter((value): value is number => typeof value === 'number')
    const min = Math.min(...finite, 0)
    const max = Math.max(...finite, 10)
    const points = values
      .map((value, index) =>
        value === null
          ? null
          : `${(index / Math.max(1, values.length - 1)) * 300},${80 - ((value - min) / (max - min || 1)) * 70}`
      )
      .filter((point): point is string => point !== null)
      .join(' ')
    return (
      <svg viewBox="0 0 300 90" role="img" aria-label="Frozen chart" className="w-full h-24">
        <polyline points={points} fill="none" stroke="var(--color-accent)" strokeWidth="3" />
      </svg>
    )
  }
  if (model.type === 'time_distribution' && Array.isArray(first?.hourBins)) {
    const bins = first.hourBins as number[]
    const max = Math.max(1, ...bins)
    return (
      <div className="flex h-24 items-end gap-0.5" aria-label="Frozen time distribution chart">
        {bins.map((value, index) => (
          <div
            key={index}
            className="flex-1 rounded-t-sm bg-[var(--color-accent)]/70"
            style={{ height: `${(value / max) * 100}%` }}
            title={`${index}:00 · ${value}`}
          />
        ))}
      </div>
    )
  }
  if (model.type === 'library_frequency' && Array.isArray(first?.topItems)) {
    return (
      <div className="space-y-1">
        {(first.topItems as Array<{ name: string; count: number }>).slice(0, 4).map((item) => (
          <div key={item.name} className="flex justify-between gap-2 text-[10px]">
            <span className="break-words whitespace-normal">{item.name}</span>
            <span>{item.count}</span>
          </div>
        ))}
      </div>
    )
  }
  return (
    <p className="text-[10px]" style={{ color: inkSoft }}>
      {String(first?.totalEntries ?? first?.totalUsages ?? first?.completionRate ?? '')}
      {first?.completionRate !== undefined ? '% complete' : ' frozen chart'}
    </p>
  )
}

export const DayLinesBody: React.FC<{
  page: BookRenderedPage
  theme: Theme
  inkSoft: string
}> = ({ page, theme, inkSoft }) => {
  const { dayLines } = page.data as { dayLines: FrozenDayLine[] }
  const palette = [
    theme.tokens.color.chart1,
    theme.tokens.color.chart2,
    theme.tokens.color.chart3,
    theme.tokens.color.chart4,
    theme.tokens.color.chart5,
    theme.tokens.color.chart6,
    theme.tokens.color.chart7,
    theme.tokens.color.chart8,
  ]

  const legendEntries: Array<{ label: string; color: string }> = []
  const seenLabels = new Set<string>()
  for (const row of dayLines) {
    for (const s of row.sessions) {
      const qLabel = s.questionLabel || s.label
      if (seenLabels.has(qLabel)) continue
      seenLabels.add(qLabel)
      const color = palette[(s.colorIndex ?? legendEntries.length) % palette.length]
      legendEntries.push({ label: qLabel, color })
    }
  }

  return (
    <div className="space-y-2.5">
      {legendEntries.length > 0 && (
        <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[9px] font-semibold">
          {legendEntries.map((item) => (
            <span key={item.label} className="inline-flex items-center gap-1">
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: item.color }}
              />
              <span className="break-words whitespace-normal max-w-[110px]">{item.label}</span>
            </span>
          ))}
        </div>
      )}

      <div className="space-y-1.5">
        {dayLines.map((row) => (
          <div key={row.date} className="flex items-center gap-2 text-[10px]">
            <span className="w-12 shrink-0 font-semibold" style={{ color: inkSoft }}>
              {formatDateForUser(row.date, { includeYear: false })}
            </span>
            <div className="relative flex-1 h-3 rounded-full bg-black/10 overflow-hidden">
              {row.sessions.map((s, idx) => {
                const leftPct = Math.max(0, Math.min(98, (s.startMinutes / 1440) * 100))
                const widthPct = Math.max(
                  4,
                  Math.min(100 - leftPct, ((s.endMinutes - s.startMinutes) / 1440) * 100)
                )
                const segColor = palette[(s.colorIndex ?? idx) % palette.length]
                return (
                  <div
                    key={`${s.partId}-${idx}`}
                    title={s.questionLabel || s.label}
                    className="absolute top-0.5 bottom-0.5 rounded-full"
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      backgroundColor: segColor,
                      opacity: 0.9,
                    }}
                  />
                )
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}

export const TargetsBody: React.FC<{
  page: BookRenderedPage
  accent: string
  inkSoft: string
}> = ({ page, accent, inkSoft }) => {
  const { targets = [] } = page.data as { targets?: FrozenTargetStat[] }
  return (
    <div className="space-y-2">
      {targets.map((t) => (
        <div key={t.partId} className="p-2.5 rounded-xl bg-black/[0.04] space-y-1">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-[11px] font-bold break-words whitespace-normal">
              {t.questionLabel} · {t.label}
            </span>
            <span className="text-[11px] font-extrabold shrink-0" style={{ color: accent }}>
              {t.hitRatePct}%
            </span>
          </div>
          <div className="h-2 rounded-full bg-black/10 overflow-hidden">
            <div
              className="h-full rounded-full"
              style={{
                width: `${Math.min(100, Math.max(0, t.hitRatePct))}%`,
                backgroundColor: accent,
              }}
            />
          </div>
          <div className="flex items-center justify-between text-[9px]" style={{ color: inkSoft }}>
            <span className="inline-flex items-center gap-1">
              <Target size={9} />
              {t.targetLabel}
            </span>
            <span>
              Hit on {t.hits} of {t.totalDays} days
            </span>
          </div>
        </div>
      ))}
    </div>
  )
}

export const InsightsBody: React.FC<{
  page: BookRenderedPage
  accent: string
  inkSoft: string
}> = ({ page, accent, inkSoft }) => {
  const data = page.data as { insights?: Insight[]; chunks?: BookTextChunk[] }
  if (data.chunks) {
    return <FlowingTextBody chunks={data.chunks} accent={accent} inkSoft={inkSoft} />
  }
  const insights = data.insights || []
  return (
    <div className="space-y-2.5">
      {insights.map((ins) => (
        <div key={ins.id} className="p-2.5 rounded-xl bg-black/[0.04] space-y-1">
          <div className="flex items-center gap-1.5 text-[11px] font-bold" style={{ color: accent }}>
            <Sparkles size={11} />
            <span>{ins.payload.headline}</span>
          </div>
          {ins.payload.facts[0] && (
            <p className="text-[11px] leading-snug" style={{ color: inkSoft }}>
              {ins.payload.facts[0]}
            </p>
          )}
          {ins.payload.highlightPhrase && (
            <p className="text-[10px] italic" style={{ color: accent }}>
              <MessageCircleHeart size={10} className="inline mr-1" />
              &ldquo;{ins.payload.highlightPhrase}&rdquo;
            </p>
          )}
        </div>
      ))}
    </div>
  )
}

export const BestWorstBody: React.FC<{
  page: BookRenderedPage
  accent: string
  inkSoft: string
  surface?: string
  interactive?: boolean
  isPrintMode?: boolean
}> = ({ page, accent, inkSoft, surface = 'var(--color-surface)', interactive = false, isPrintMode = false }) => {
  const [expandedDate, setExpandedDate] = useState<string | null>(null)
  const data = page.data as {
    side?: 'left' | 'right'
    bestWorstPicks?: { best: string[]; worst: string[] }
    days?: FrozenDayIdentifierStrip[]
    dayStrip?: FrozenDayIdentifierStrip[]
  }
  const list = (data.days || data.dayStrip || []).slice(0, 4)
  const bestSet = new Set(data.bestWorstPicks?.best || [])
  const goodDays = list.filter((d) => bestSet.has(d.date))
  const badDays = list.filter((d) => !bestSet.has(d.date))
  const expandedTile = expandedDate ? list.find((d) => d.date === expandedDate) : undefined

  const curvePath =
    data.side === 'right'
      ? 'M 0 150 C 75 65, 225 235, 300 150'
      : 'M 0 150 C 75 235, 225 65, 300 150'

  const evalSnakeY = (t: number) => {
    const u = 1 - t
    const y0 = 150
    const y1 = data.side === 'right' ? 65 : 235
    const y2 = data.side === 'right' ? 235 : 65
    const y3 = 150
    return u ** 3 * y0 + 3 * u ** 2 * t * y1 + 3 * u * t ** 2 * y2 + t ** 3 * y3
  }

  if (isPrintMode) {
    const goodHighlights = goodDays.filter((d) => d.highlights?.trim())
    const badHighlights = badDays.filter((d) => d.highlights?.trim())
    return (
      <div className="flex flex-col justify-between gap-2 h-full select-none">
        {goodHighlights.length > 0 && (
          <div
            data-print-bw="good"
            className="p-2 rounded-xl border bg-black/[0.03] space-y-1"
            style={{ borderColor: accent }}
          >
            <p className="text-[9px] font-extrabold uppercase tracking-wider" style={{ color: accent }}>
              Best days — Highlights
            </p>
            {goodHighlights.map((d) => (
              <p key={`good-${d.date}`} className="text-[9.5px] leading-snug">
                <strong style={{ color: accent }}>
                  {formatDateForUser(d.date, { includeYear: false })}:
                </strong>{' '}
                {d.highlights}
              </p>
            ))}
          </div>
        )}

        <div className="relative flex-1 min-h-[175px] overflow-hidden">
          <svg
            viewBox="0 0 300 220"
            preserveAspectRatio="none"
            aria-hidden="true"
            className="absolute inset-0 w-full h-full pointer-events-none"
          >
            <path
              d={
                data.side === 'right'
                  ? 'M 0 110 C 75 50, 225 170, 300 110'
                  : 'M 0 110 C 75 170, 225 50, 300 110'
              }
              fill="none"
              stroke={accent}
              strokeWidth="2.2"
              strokeLinecap="round"
              opacity="0.55"
            />
          </svg>
          <div className="relative z-10 grid grid-cols-2 gap-1.5 h-full content-center py-1">
            {list.map((tile) => {
              const sticker = tile.stickerId ? getStickerById(tile.stickerId) : undefined
              const swatch = getColorSwatch(tile.colorKey)
              const isBest = bestSet.has(tile.date)
              return (
                <div
                  key={tile.date}
                  style={{ borderColor: isBest ? accent : inkSoft, backgroundColor: surface }}
                  className="p-1.5 rounded-lg border text-center space-y-0.5"
                >
                  <div className="text-[8.5px] font-extrabold uppercase tracking-wide" style={{ color: isBest ? accent : inkSoft }}>
                    {isBest ? 'Best' : 'Tough'} · {formatDateForUser(tile.date, { includeYear: false })}
                  </div>
                  <div className="flex items-center justify-center gap-1">
                    {swatch && (
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0 border border-black/15"
                        style={{ backgroundColor: swatch.hex }}
                      />
                    )}
                    {sticker && (
                      <img src={sticker.url} alt={sticker.name} className="w-3.5 h-3.5 object-contain shrink-0" />
                    )}
                    {tile.wordText && (
                      <span className="text-[8.5px] font-bold break-words whitespace-normal" style={{ color: accent }}>
                        {tile.wordText}
                      </span>
                    )}
                  </div>
                  {tile.title && (
                    <p className="text-[9.5px] font-semibold leading-tight break-words">{tile.title}</p>
                  )}
                </div>
              )
            })}
          </div>
        </div>

        {badHighlights.length > 0 && (
          <div
            data-print-bw="bad"
            className="p-2 rounded-xl border bg-black/[0.03] space-y-1"
            style={{ borderColor: inkSoft }}
          >
            <p className="text-[9px] font-extrabold uppercase tracking-wider" style={{ color: inkSoft }}>
              Tough days — Highlights
            </p>
            {badHighlights.map((d) => (
              <p key={`bad-${d.date}`} className="text-[9.5px] leading-snug">
                <strong style={{ color: inkSoft }}>
                  {formatDateForUser(d.date, { includeYear: false })}:
                </strong>{' '}
                {d.highlights}
              </p>
            ))}
          </div>
        )}
      </div>
    )
  }

  return (
    <div className="relative h-full w-full min-h-[300px] overflow-hidden select-none">
      <svg
        viewBox="0 0 300 300"
        preserveAspectRatio="none"
        aria-hidden="true"
        className="absolute inset-0 w-full h-full pointer-events-none"
      >
        <path
          d={curvePath}
          fill="none"
          stroke={accent}
          strokeWidth="2.5"
          strokeLinecap="round"
          opacity="0.55"
        />
        {list.map((tile, idx) => {
          const t = (idx + 0.5) / Math.max(1, list.length)
          const cx = t * 300
          const cy = evalSnakeY(t)
          const isBest = bestSet.has(tile.date)
          return (
            <circle
              key={`dot-${tile.date}`}
              cx={cx}
              cy={cy}
              r={6}
              fill={isBest ? accent : 'var(--color-surface)'}
              stroke={isBest ? accent : inkSoft}
              strokeWidth={isBest ? 2 : 2.5}
            />
          )
        })}
      </svg>

      {list.map((tile, idx) => {
        const t = (idx + 0.5) / Math.max(1, list.length)
        const leftPct = Math.min(82, Math.max(18, t * 100))
        const yPct = (evalSnakeY(t) / 300) * 100
        const placeBelow = yPct < 50
        const sticker = tile.stickerId ? getStickerById(tile.stickerId) : undefined
        const swatch = getColorSwatch(tile.colorKey)
        const isBest = bestSet.has(tile.date)
        const dateLabel = formatDateForUser(tile.date, { includeYear: false })
        const canExpand = interactive && Boolean(tile.highlights?.trim())

        return (
          <button
            key={tile.date}
            type="button"
            disabled={!canExpand}
            onClick={() => {
              if (!canExpand) return
              setExpandedDate((prev) => (prev === tile.date ? null : tile.date))
            }}
            style={{
              left: `${leftPct}%`,
              top: placeBelow ? `${Math.min(72, yPct + 8)}%` : `${Math.max(8, yPct - 24)}%`,
              transform: 'translateX(-50%)',
              borderColor: isBest ? accent : inkSoft,
              backgroundColor: surface,
            }}
            className={`absolute w-[114px] p-1.5 rounded-xl border backdrop-blur-xs shadow-xs text-center space-y-0.5 ${
              canExpand ? 'cursor-pointer hover:ring-2 hover:ring-black/15 active:scale-95 transition-all' : 'cursor-default'
            }`}
          >
            <div
              className="text-[8.5px] font-extrabold uppercase tracking-wide"
              style={{ color: isBest ? accent : inkSoft }}
            >
              {isBest ? 'Best' : 'Tough'} · {dateLabel}
            </div>
            <div className="flex items-center justify-center gap-1">
              {swatch && (
                <span
                  className="w-3 h-3 rounded-full shrink-0 border border-black/15"
                  style={{ backgroundColor: swatch.hex }}
                />
              )}
              {sticker && (
                <img src={sticker.url} alt={sticker.name} className="w-4 h-4 object-contain shrink-0" />
              )}
              {tile.wordText && (
                <span className="text-[9px] font-bold break-words whitespace-normal" style={{ color: accent }}>
                  {tile.wordText}
                </span>
              )}
            </div>
            {tile.title && (
              <p className="text-[10px] font-semibold leading-tight break-words">
                {tile.title}
              </p>
            )}
            {canExpand && (
              <span className="block text-[8px] font-bold opacity-65">Tap highlight</span>
            )}
          </button>
        )
      })}

      {expandedTile?.highlights && (
        <div
          role="region"
          aria-label={`Highlight for ${formatDateForUser(expandedTile.date, { includeYear: false })}`}
          className="absolute inset-x-2 bottom-2 z-20 p-2.5 rounded-xl border-2 shadow-lg space-y-1 text-left"
          style={{ borderColor: bestSet.has(expandedTile.date) ? accent : inkSoft, backgroundColor: surface }}
        >
          <div className="flex items-center justify-between gap-2">
            <span
              className="text-[10px] font-extrabold uppercase tracking-wide"
              style={{ color: bestSet.has(expandedTile.date) ? accent : inkSoft }}
            >
              {formatDateForUser(expandedTile.date)}
              {expandedTile.title ? ` · ${expandedTile.title}` : ''}
            </span>
            <button
              type="button"
              onClick={() => setExpandedDate(null)}
              className="text-[10px] font-bold opacity-75 hover:opacity-100"
            >
              Hide
            </button>
          </div>
          <p className="text-[11px] leading-snug max-h-24 overflow-y-auto whitespace-pre-wrap">
            {expandedTile.highlights}
          </p>
        </div>
      )}
    </div>
  )
}

export const FormDiffBody: React.FC<{ page: BookRenderedPage; inkSoft: string }> = ({
  page,
  inkSoft,
}) => {
  const { formDiff } = page.data as { formDiff: FrozenFormDiffItem[] }
  return (
    <div className="space-y-2">
      {formDiff.map((item) => (
        <div
          key={`${item.kind}-${item.id}`}
          className="p-2 rounded-lg bg-black/[0.04] flex items-center justify-between gap-2 text-[11px]"
        >
          <span className="font-semibold flex items-center gap-1.5 min-w-0 break-words">
            <GitCompare size={11} />
            <span>{item.label}</span>
          </span>
          <span className="text-[10px] uppercase tracking-wider shrink-0" style={{ color: inkSoft }}>
            {item.change}
          </span>
        </div>
      ))}
    </div>
  )
}
