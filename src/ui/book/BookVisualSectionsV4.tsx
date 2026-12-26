import React from 'react'
import { Sparkles, Star } from 'lucide-react'
import type {
  ChapterFrozenV4,
  DayRating,
  FrozenV4DayCard,
  FrozenV4DayLine,
  FrozenV4MediaRef,
  Insight,
  UnderlineStyle,
} from '../../data/types'
import type { BookRenderedPage, BookTocEntry } from '../../core/bookPagination'
import type {
  CompiledV4BookChart,
  V4MomentItem,
  V4ReadingDayGroup,
} from '../../core/bookV4'
import { DAY_RATING_LABELS, getColorSwatch, type ColorKey } from '../../core/colors'
import { formatDateForUser } from '../../core/settings'
import { getStickerById } from '../../core/stickers'
import { normalizeDayClockSegments } from '../../core/timeValue'
import type { Theme } from '../../themes/types'

function buildUnderlineStyle(color: ColorKey, underline: UnderlineStyle): React.CSSProperties {
  const hex = getColorSwatch(color)?.hex ?? 'var(--color-accent)'
  const styleMap: Record<UnderlineStyle, 'solid' | 'dotted' | 'dashed' | 'wavy' | 'double'> = {
    solid: 'solid',
    dotted: 'dotted',
    dashed: 'dashed',
    wavy: 'wavy',
    double: 'double',
  }
  return {
    textDecorationLine: 'underline',
    textDecorationStyle: styleMap[underline] ?? 'solid',
    textDecorationColor: hex,
    textDecorationThickness: '2px',
    textUnderlineOffset: '2px',
  }
}

export const V4OverviewBody: React.FC<{
  page: BookRenderedPage
  theme: Theme
  interactive?: boolean
  onNavigateToPageIndex?: (pageIndex: number) => void
}> = ({ page, theme, interactive = false, onNavigateToPageIndex }) => {
  const d = page.data as {
    summary?: string
    overviewStats: ChapterFrozenV4['overviewStats']
    tocEntries?: BookTocEntry[]
  }
  const accent = theme.tokens.color.accent
  const inkSoft = theme.tokens.color.inkSoft
  const totalDays = Math.max(1, d.overviewStats.totalDays)

  return (
    <div className="space-y-2.5 text-[11px]">
      {d.summary && (
        <p className="text-[11px] leading-relaxed" style={{ color: inkSoft }}>
          {d.summary}
        </p>
      )}

      <div className="grid grid-cols-3 gap-1.5">
        <div className="p-2 rounded-xl bg-black/[0.04] text-center">
          <span className="text-sm font-extrabold block" style={{ color: accent }}>
            {d.overviewStats.completionRate}%
          </span>
          <span className="text-[9px]" style={{ color: inkSoft }}>
            {d.overviewStats.daysFilled}/{d.overviewStats.totalDays} days
          </span>
        </div>
        <div className="p-2 rounded-xl bg-black/[0.04] text-center">
          <span className="text-sm font-extrabold block" style={{ color: accent }}>
            {d.overviewStats.entriesCount}
          </span>
          <span className="text-[9px]" style={{ color: inkSoft }}>
            Entries
          </span>
        </div>
        <div className="p-2 rounded-xl bg-black/[0.04] text-center">
          <span className="text-sm font-extrabold block" style={{ color: accent }}>
            {d.overviewStats.avgDayRating !== undefined
              ? `${d.overviewStats.avgDayRating.toFixed(1)}/5`
              : '—'}
          </span>
          <span className="text-[9px]" style={{ color: inkSoft }}>
            Avg rating
          </span>
        </div>
      </div>

      {d.overviewStats.jarCounts.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {d.overviewStats.jarCounts.map((jc) => (
            <span
              key={jc.jarId}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-black/[0.04] text-[9px] font-bold"
            >
              <span
                className="w-2 h-2 rounded-full shrink-0"
                style={{ backgroundColor: getColorSwatch(jc.color)?.hex ?? accent }}
              />
              <span>{jc.title}</span>
              <span style={{ color: inkSoft }}>{jc.count}</span>
            </span>
          ))}
        </div>
      )}

      <div className="p-2 rounded-xl bg-black/[0.03] space-y-1">
        {([5, 4, 3, 2, 1] as DayRating[]).map((r) => {
          const count = d.overviewStats.daysPerRating[r] || 0
          const pct = Math.round((count / Math.max(1, d.overviewStats.daysFilled || totalDays)) * 100)
          return (
            <div key={r} className="grid grid-cols-[44px_1fr_24px] items-center gap-1.5 text-[9px]">
              <span style={{ color: inkSoft }}>{DAY_RATING_LABELS[r]}</span>
              <span className="h-1.5 rounded-full bg-black/10 overflow-hidden">
                <span
                  className="block h-full rounded-full"
                  style={{ width: `${pct}%`, backgroundColor: accent }}
                />
              </span>
              <span className="text-right font-bold">{count}d</span>
            </div>
          )
        })}
      </div>

      {(d.tocEntries ?? []).length > 0 && (
        <div className="p-2 rounded-xl bg-black/[0.03] space-y-1">
          <p className="text-[9px] font-extrabold uppercase tracking-wider" style={{ color: inkSoft }}>
            Contents
          </p>
          <div className="space-y-0.5">
            {d.tocEntries!.map((entry) =>
              interactive ? (
                <button
                  key={`${entry.section}-${entry.pageIndex}`}
                  type="button"
                  onClick={() => onNavigateToPageIndex?.(entry.pageIndex)}
                  className="w-full flex items-baseline justify-between gap-2 text-left text-[10px] py-0.5 hover:bg-black/5 rounded"
                  style={{ color: accent }}
                >
                  <span className="font-semibold underline decoration-dotted">{entry.label}</span>
                  <span className="font-bold opacity-80">p.{entry.pageNumber}</span>
                </button>
              ) : (
                <div
                  key={`${entry.section}-${entry.pageIndex}`}
                  className="flex items-baseline justify-between gap-2 text-[10px] py-0.5"
                >
                  <span className="font-medium">{entry.label}</span>
                  <span className="font-bold opacity-70">p.{entry.pageNumber}</span>
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export const V4MomentsBody: React.FC<{
  page: BookRenderedPage
  accent: string
  inkSoft: string
}> = ({ page, accent, inkSoft }) => {
  const { items = [] } = page.data as { items: V4MomentItem[] }
  return (
    <div className="space-y-2.5">
      {items.map((item) => (
        <article
          key={item.id}
          className="p-2.5 rounded-xl bg-black/[0.04] border border-black/10 space-y-1"
        >
          <div className="flex items-center justify-between gap-2 text-[9px]" style={{ color: inkSoft }}>
            <span className="inline-flex items-center gap-1 font-bold">
              <span
                className="w-2 h-2 rounded-full"
                style={{ backgroundColor: getColorSwatch(item.jarColor)?.hex ?? accent }}
              />
              <span>{item.jarTitle}</span>
              <span>·</span>
              <span>{item.trinketTitle}</span>
            </span>
            <span>{formatDateForUser(item.date, { includeYear: false })}</span>
          </div>

          <div className="flex items-baseline justify-between gap-2">
            <h4 className="text-xs font-extrabold leading-snug break-words inline-flex items-center gap-1">
              {item.starred && <Star size={10} style={{ color: accent }} />}
              <span>{item.labelText || item.trinketTitle}</span>
            </h4>
            {typeof item.rating === 'number' && (
              <span className="text-[10px] font-bold shrink-0" style={{ color: accent }}>
                {item.rating}/10
              </span>
            )}
          </div>

          {item.taggedPassages.length > 0 && (
            <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10px]">
              {item.taggedPassages.map((tp, idx) => (
                <span key={`${item.id}-tp-${idx}`} style={buildUnderlineStyle(tp.color, tp.underline)}>
                  {tp.quote}
                </span>
              ))}
            </div>
          )}

          {item.answerSummaries.map((ans, idx) => (
            <div key={`${item.id}-ans-${idx}`} className="text-[10px] leading-snug">
              <span className="font-semibold" style={{ color: inkSoft }}>
                {ans.label}:{' '}
              </span>
              <span>{ans.valueText}</span>
            </div>
          ))}
        </article>
      ))}
    </div>
  )
}

export const V4DaysHighlightsBody: React.FC<{
  page: BookRenderedPage
  accent: string
  inkSoft: string
}> = ({ page, accent, inkSoft }) => {
  const { cards = [] } = page.data as {
    cards: Array<FrozenV4DayCard & { bucket?: 'great' | 'tough' | 'picked' }>
  }
  return (
    <div className="space-y-2">
      {cards.map((card) => {
        const sticker = card.stickerId ? getStickerById(card.stickerId) : undefined
        const swatch = getColorSwatch(card.colorKey)
        return (
          <div
            key={card.date}
            className="p-2.5 rounded-xl bg-black/[0.04] border border-black/10 space-y-1"
          >
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="font-extrabold" style={{ color: accent }}>
                {formatDateForUser(card.date, { includeYear: false })}
                {card.title ? ` · ${card.title}` : ''}
              </span>
              <div className="flex items-center gap-1.5">
                {card.wordText && (
                  <span className="px-1.5 py-0.5 rounded-full bg-black/[0.05] text-[9px] font-bold">
                    {card.wordText}
                  </span>
                )}
                {swatch && (
                  <span
                    className="w-2.5 h-2.5 rounded-full border border-black/20"
                    style={{ backgroundColor: swatch.hex }}
                  />
                )}
                {sticker && (
                  <img src={sticker.url} alt={sticker.name} className="w-4 h-4 object-contain" />
                )}
                {card.dayRating && (
                  <span className="text-[9px] font-bold" style={{ color: inkSoft }}>
                    {DAY_RATING_LABELS[card.dayRating]}
                  </span>
                )}
              </div>
            </div>
            {card.highlightSentence && (
              <p className="text-[11px] leading-snug break-words">{card.highlightSentence}</p>
            )}
          </div>
        )
      })}
    </div>
  )
}

export const V4ReadingViewBody: React.FC<{
  page: BookRenderedPage
  accent: string
  inkSoft: string
}> = ({ page, accent, inkSoft }) => {
  const { dayGroups = [] } = page.data as { dayGroups: V4ReadingDayGroup[] }
  return (
    <div className="space-y-3">
      {dayGroups.map((dg) => (
        <section key={dg.date} className="space-y-1.5 border-b border-black/10 pb-2 last:border-b-0">
          <div className="flex items-baseline justify-between gap-2">
            <h4 className="text-[11px] font-extrabold" style={{ color: accent }}>
              {formatDateForUser(dg.date, { includeYear: false })}
              {dg.title ? ` · ${dg.title}` : ''}
            </h4>
            <div className="flex items-center gap-1 text-[9px]" style={{ color: inkSoft }}>
              {dg.wordText && <span>{dg.wordText}</span>}
              {dg.dayRating && <span>· {DAY_RATING_LABELS[dg.dayRating]}</span>}
            </div>
          </div>

          {dg.highlightSentence && (
            <p className="text-[10px] italic leading-snug" style={{ color: inkSoft }}>
              {dg.highlightSentence}
            </p>
          )}

          {dg.jarGroups.map((jg) => (
            <div key={`${dg.date}-${jg.jarId}`} className="space-y-1 pl-1">
              <div className="inline-flex items-center gap-1 text-[9px] font-extrabold uppercase tracking-wider">
                <span
                  className="w-2 h-2 rounded-full"
                  style={{ backgroundColor: getColorSwatch(jg.jarColor)?.hex ?? accent }}
                />
                <span>{jg.jarTitle}</span>
              </div>

              {jg.entries.map((node) => (
                <div
                  key={node.entryId}
                  style={{ paddingLeft: `${node.depth * 10}px` }}
                  className={`space-y-0.5 text-[10px] ${
                    node.depth > 0 ? 'border-l border-black/15 ml-1.5 pl-2' : ''
                  }`}
                >
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="font-bold">
                      {node.trinketTitle}
                      {node.labelText && node.labelText !== node.trinketTitle
                        ? ` — ${node.labelText}`
                        : ''}
                    </span>
                    {typeof node.rating === 'number' && (
                      <span className="text-[9px] shrink-0" style={{ color: inkSoft }}>
                        {node.rating}/10
                      </span>
                    )}
                  </div>
                  {node.answers.map((ans, aIdx) => (
                    <div key={`${node.entryId}-a-${aIdx}`} className="text-[10px] leading-snug pl-1">
                      <span style={{ color: inkSoft }}>{ans.label}: </span>
                      {ans.spans.length > 0 ? (
                        <span>{renderTaggedTextSlices(ans.valueText, ans.spans)}</span>
                      ) : (
                        <span>{ans.valueText}</span>
                      )}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          ))}
        </section>
      ))}
    </div>
  )
}

function renderTaggedTextSlices(
  valueText: string,
  spans: Array<{ start: number; end: number; tagName: string; color: ColorKey; underline: UnderlineStyle }>
): React.ReactNode {
  const sorted = [...spans]
    .filter((sp) => sp.start >= 0 && sp.end > sp.start && sp.end <= valueText.length)
    .sort((a, b) => a.start - b.start || a.end - b.end)
  if (sorted.length === 0) return valueText

  const parts: React.ReactNode[] = []
  let cursor = 0
  for (let i = 0; i < sorted.length; i++) {
    const sp = sorted[i]
    if (sp.start < cursor) continue
    if (sp.start > cursor) {
      parts.push(<React.Fragment key={`t-${i}-${cursor}`}>{valueText.slice(cursor, sp.start)}</React.Fragment>)
    }
    parts.push(
      <span key={`s-${i}-${sp.start}`} title={sp.tagName} style={buildUnderlineStyle(sp.color, sp.underline)}>
        {valueText.slice(sp.start, sp.end)}
      </span>
    )
    cursor = sp.end
  }
  if (cursor < valueText.length) {
    parts.push(<React.Fragment key={`tail-${cursor}`}>{valueText.slice(cursor)}</React.Fragment>)
  }
  return parts
}

export const V4DayLinesBody: React.FC<{
  page: BookRenderedPage
  theme: Theme
  inkSoft: string
}> = ({ page, theme, inkSoft }) => {
  const { dayLines = [] } = page.data as { dayLines: FrozenV4DayLine[] }
  const c = theme.tokens.color
  const palette = [
    c.chart1 || c.accent,
    c.chart2 || c.accent2,
    c.chart3 || c.accent,
    c.chart4 || c.accent2,
    c.chart5 || c.accent,
  ]
  return (
    <div className="space-y-1.5">
      {dayLines.map((row) => (
        <div key={row.date} className="flex items-center gap-2 text-[10px]">
          <span className="w-12 shrink-0 font-semibold" style={{ color: inkSoft }}>
            {formatDateForUser(row.date, { includeYear: false })}
          </span>
          <div className="relative flex-1 h-3 rounded-full bg-black/10 overflow-hidden">
            {row.sessions.flatMap((s, idx) => {
              const fill = palette[(s.colorIndex ?? idx) % palette.length]
              if (s.isPoint) {
                const normMin = ((s.startOffsetMin % 1440) + 1440) % 1440
                const leftPct = Math.max(0, Math.min(97.5, (normMin / 1440) * 100))
                return (
                  <div
                    key={`${row.date}-${s.key}-${idx}-pt`}
                    title={`${s.trinketTitle}: ${s.label}`}
                    className="absolute top-0.5 bottom-0.5 rounded-full"
                    style={{ left: `${leftPct}%`, width: '6px', backgroundColor: fill }}
                  />
                )
              }
              return normalizeDayClockSegments(s.startOffsetMin, s.endOffsetMin).map((seg, sIdx) => {
                const leftPct = (seg.startMin / 1440) * 100
                const widthPct = Math.max(3.5, ((seg.endMin - seg.startMin) / 1440) * 100)
                return (
                  <div
                    key={`${row.date}-${s.key}-${idx}-${sIdx}`}
                    title={`${s.trinketTitle}: ${s.label}`}
                    className="absolute top-0.5 bottom-0.5 rounded-full"
                    style={{
                      left: `${leftPct}%`,
                      width: `${Math.min(100 - leftPct, widthPct)}%`,
                      backgroundColor: fill,
                    }}
                  />
                )
              })
            })}
          </div>
        </div>
      ))}
    </div>
  )
}

export const V4ChartsBody: React.FC<{
  page: BookRenderedPage
  accent: string
  inkSoft: string
}> = ({ page, accent, inkSoft }) => {
  const { charts = [] } = page.data as { charts: CompiledV4BookChart[] }
  return (
    <div className="space-y-3">
      {charts.map((chart) => {
        const valid = chart.points.filter((p) => typeof p.value === 'number')
        const vals = valid.map((p) => p.value as number)
        const min = vals.length > 0 ? Math.min(...vals, 0) : 0
        const max = vals.length > 0 ? Math.max(...vals, min + 1) : 10
        const span = max - min || 1
        return (
          <div key={chart.id} className="p-2.5 rounded-xl bg-black/[0.04] space-y-1.5">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-[11px] font-bold">{chart.title}</span>
              {chart.summary.mean !== undefined && (
                <span className="text-[9px] font-semibold" style={{ color: inkSoft }}>
                  avg {chart.summary.mean} · n={chart.summary.count}
                </span>
              )}
            </div>
            {valid.length === 0 ? (
              <p className="text-[10px]" style={{ color: inkSoft }}>
                No values recorded in this chapter.
              </p>
            ) : (
              <svg viewBox="0 0 260 66" className="w-full h-16" role="img" aria-label={chart.title}>
                <line x1="8" y1="56" x2="252" y2="56" stroke="currentColor" strokeOpacity="0.16" />
                {chart.kind === 'bar' ? (
                  valid.map((p, idx) => {
                    const barW = Math.max(4, Math.min(18, Math.floor(236 / Math.max(1, valid.length)) - 2))
                    const x = 12 + idx * Math.floor(236 / Math.max(1, valid.length))
                    const h = Math.max(3, Math.round((((p.value as number) - min) / span) * 44))
                    return (
                      <rect
                        key={`${chart.id}-${p.date}`}
                        x={x}
                        y={56 - h}
                        width={barW}
                        height={h}
                        rx="2"
                        fill={accent}
                        fillOpacity="0.85"
                      />
                    )
                  })
                ) : (
                  <>
                    <polyline
                      fill="none"
                      stroke={accent}
                      strokeWidth="2.2"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      points={valid
                        .map((p, idx) => {
                          const x = Math.round(12 + (idx / Math.max(1, valid.length - 1)) * 236)
                          const y = Math.round(54 - (((p.value as number) - min) / span) * 42)
                          return `${x},${y}`
                        })
                        .join(' ')}
                    />
                    {valid.map((p, idx) => {
                      const x = Math.round(12 + (idx / Math.max(1, valid.length - 1)) * 236)
                      const y = Math.round(54 - (((p.value as number) - min) / span) * 42)
                      return <circle key={`${chart.id}-pt-${p.date}`} cx={x} cy={y} r="2.8" fill={accent} />
                    })}
                  </>
                )}
              </svg>
            )}
          </div>
        )
      })}
    </div>
  )
}

export const V4InsightsBody: React.FC<{
  page: BookRenderedPage
  accent: string
  inkSoft: string
}> = ({ page, accent, inkSoft }) => {
  const { insights = [] } = page.data as { insights: Insight[] }
  return (
    <div className="space-y-2">
      {insights.map((ins) => {
        const payload = ins.payload as { headline?: unknown; facts?: unknown[] }
        return (
          <div key={ins.id} className="p-2.5 rounded-xl bg-black/[0.04] space-y-1">
            <p className="text-[11px] font-bold inline-flex items-center gap-1" style={{ color: accent }}>
              <Sparkles size={11} />
              <span>{String(payload.headline ?? ins.kind)}</span>
            </p>
            {Array.isArray(payload.facts) &&
              payload.facts.map((fact, idx) => (
                <p key={`${ins.id}-f-${idx}`} className="text-[10px] leading-snug" style={{ color: inkSoft }}>
                  {String(fact)}
                </p>
              ))}
          </div>
        )
      })}
    </div>
  )
}

export const V4PhotosBody: React.FC<{
  page: BookRenderedPage
  inkSoft: string
}> = ({ page, inkSoft }) => {
  const { media = [] } = page.data as { media: FrozenV4MediaRef[] }
  return (
    <div className="space-y-2.5">
      {media.map((m) => {
        const src = m.dataUrl || m.thumbDataUrl
        const isAudio = m.kind === 'audio'
        const isVideo = m.kind === 'video'
        const hasVideoSrc = Boolean(m.dataUrl && m.dataUrl.startsWith('data:video/'))
        return (
          <figure key={m.id} className="p-2 rounded-xl bg-black/[0.04] space-y-1">
            {isAudio ? (
              <div className="p-2 rounded-lg bg-black/[0.05] text-[10px] space-y-1">
                <span className="font-bold block">Voice note</span>
                {m.dataUrl && m.dataUrl.startsWith('data:audio/') && (
                  <audio controls src={m.dataUrl} className="w-full h-7" />
                )}
              </div>
            ) : isVideo && hasVideoSrc ? (
              <div className="w-full h-36 rounded-lg overflow-hidden bg-black/10">
                <video
                  controls
                  src={m.dataUrl}
                  poster={m.thumbDataUrl}
                  className="w-full h-full object-cover"
                />
              </div>
            ) : src ? (
              <div className="relative w-full h-36 rounded-lg overflow-hidden">
                <img
                  src={src}
                  alt={m.caption || (isVideo ? 'Video still' : 'Chapter memory')}
                  className="w-full h-full object-cover"
                />
                {isVideo && (
                  <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-[var(--color-ink)]/75 text-[var(--color-on-ink,var(--color-surface))] text-[9px] font-bold">
                    Video
                  </span>
                )}
              </div>
            ) : null}
            {m.caption && (
              <figcaption className="text-[10px] text-center" style={{ color: inkSoft }}>
                {m.caption}
              </figcaption>
            )}
          </figure>
        )
      })}
    </div>
  )
}
