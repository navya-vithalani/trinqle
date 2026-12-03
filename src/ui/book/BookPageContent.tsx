import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Calendar, Sparkles, GitCompare, MessageCircleHeart, Maximize2, Minimize2, Target } from 'lucide-react'
import type { BookRenderedPage, BookTextChunk, BookTocEntry } from '../../core/book'
import { getIconAriaLabel } from '../../core/iconRegistry'
import type { Theme } from '../../themes/types'
import { getCharacter } from '../../characters/registry'
import { formatDateForUser } from '../../core/settings'
import { initCharacterAnimator } from '../../characters/animator'
import { sanitizeSvg } from '../../characters/sanitizer'
import { getStickerById, RATING_FACE_STICKERS } from '../../core/stickers'
import { DAY_RATING_LABELS, getColorSwatch } from '../../core/colors'
import {
  compileChartSpec,
  type ChartDatasetInput,
  type CompiledChartModel,
} from '../../core/charts/compiler'
import { ChartRenderer } from '../charts/ChartRenderer'
import type {
  ChapterFrozen,
  ChapterPhoto,
  DayRating,
  FrozenChartModel,
  FrozenDayIdentifierStrip,
  FrozenDayLine,
  FrozenFormDiffItem,
  FrozenTargetStat,
  Insight,
  SavedChartSpec,
} from '../../data/types'

interface BookMascotProps {
  characterId: string
  reducedMotion?: boolean
  sizeClass?: string
}

export const BookMascot: React.FC<BookMascotProps> = ({
  characterId,
  reducedMotion = false,
  sizeClass = 'w-24 h-24',
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const controlsRef = useRef<ReturnType<typeof initCharacterAnimator> | null>(null)
  const character = getCharacter(characterId)
  const [svgMarkup, setSvgMarkup] = useState<string>('')

  useEffect(() => {
    let mounted = true
    if (!character.svg) return
    fetch(character.svg)
      .then((res) => res.text())
      .then((text) => {
        if (!mounted) return
        const safe = sanitizeSvg(text)
        setSvgMarkup(safe.valid ? safe.cleanSvg : '')
      })
      .catch(() => {})
    return () => {
      mounted = false
    }
  }, [character.svg])

  useEffect(() => {
    const el = containerRef.current
    if (!el || !svgMarkup) return
    el.innerHTML = svgMarkup
    const controls = initCharacterAnimator(el, {
      characterId: character.id,
    })
    controlsRef.current = controls
    if (!reducedMotion) {
      controls.playClip('sparkle')
    }
    return () => {
      controlsRef.current = null
      controls.destroy()
      el.innerHTML = ''
    }
  }, [character.id, svgMarkup, reducedMotion])

  const triggerReaction = () => {
    if (reducedMotion) return
    controlsRef.current?.playClip('sparkle')
  }

  return (
    <div
      ref={containerRef}
      aria-label={character.name}
      onMouseEnter={triggerReaction}
      onClick={triggerReaction}
      className={`${sizeClass} mx-auto flex items-center justify-center [&>svg]:w-full [&>svg]:h-full [&>svg]:max-w-full [&>svg]:max-h-full ${
        reducedMotion ? '' : 'cursor-pointer transition-transform hover:scale-105 active:scale-95'
      }`}
    />
  )
}

interface BlobImageProps {
  blob: Blob
  alt: string
  className?: string
}

const BlobImage: React.FC<BlobImageProps> = ({ blob, alt, className = '' }) => {
  const [url, setUrl] = useState<string>('')
  useEffect(() => {
    const objectUrl = URL.createObjectURL(blob)
    setUrl(objectUrl)
    return () => URL.revokeObjectURL(objectUrl)
  }, [blob])

  if (!url) return null
  return <img src={url} alt={alt} className={className} />
}

interface BookPageContentProps {
  page: BookRenderedPage
  theme: Theme
  chartDataset?: ChartDatasetInput
  reducedMotion?: boolean
  interactive?: boolean
  onNavigateToPageIndex?: (pageIndex: number) => void
}

export const BookPageContent: React.FC<BookPageContentProps> = ({
  page,
  theme,
  chartDataset,
  reducedMotion = false,
  interactive = false,
  onNavigateToPageIndex,
}) => {
  const skin = theme.book!
  const ink = theme.tokens.color.ink
  const inkSoft = theme.tokens.color.inkSoft
  const accent = theme.tokens.color.accent

  // 1. COVER PAGE (Unnumbered, full theme cover gradient + pattern + spine + mascot + optional cover photo)
  if (page.section === 'cover') {
    const data = page.data as {
      title: string
      summary?: string
      startDate: string
      endDate: string
      characterId: string
      coverPhoto?: ChapterPhoto
    }
    return (
      <div
        className="relative h-full w-full flex flex-col justify-between p-6 overflow-hidden select-none"
        style={{
          background: `linear-gradient(145deg, ${skin.coverGradients[0]} 0%, ${skin.coverGradients[1]} 100%)`,
          color: skin.coverInk,
          fontFamily: skin.fontBody,
        }}
      >
        {/* Layered theme cover pattern */}
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage: skin.coverPatternCss,
            backgroundSize: skin.coverPatternSize,
          }}
        />
        {/* Realistic book spine hinge */}
        <div
          aria-hidden="true"
          className="absolute left-0 top-0 bottom-0 w-3.5 pointer-events-none"
          style={{
            background: `linear-gradient(to right, ${skin.spineColor}, transparent)`,
            opacity: 0.78,
          }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-3 rounded-xl pointer-events-none"
          style={{ border: `1.5px solid ${skin.coverSubInk}`, opacity: 0.45 }}
        />

        <div className="relative z-10 flex items-center justify-between text-[10px] font-bold uppercase tracking-widest pl-2">
          <span style={{ color: skin.coverSubInk }}>Storybook</span>
          <span
            className="px-2 py-0.5 rounded-full text-[10px]"
            style={{
              backgroundColor: 'rgba(255,255,255,0.14)',
              color: skin.coverInk,
            }}
          >
            {formatDateForUser(data.startDate)} – {formatDateForUser(data.endDate)}
          </span>
        </div>

        <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center gap-3 px-2 pl-3">
          {data.coverPhoto ? (
            <div
              className="w-28 h-28 rounded-2xl overflow-hidden shadow-lg border-2 shrink-0"
              style={{ borderColor: skin.coverSubInk }}
            >
              <BlobImage
                blob={data.coverPhoto.blob}
                alt="Chapter cover"
                className="w-full h-full object-cover"
              />
            </div>
          ) : null}

          <BookMascot
            characterId={data.characterId}
            reducedMotion={reducedMotion}
            sizeClass={data.coverPhoto ? 'w-16 h-16' : 'w-24 h-24'}
          />

          <h1
            className="text-2xl font-extrabold leading-tight tracking-tight break-words max-w-full"
            style={{ fontFamily: skin.fontTitle, color: skin.coverInk }}
          >
            {data.title}
          </h1>

          {data.summary && (
            <p
              className="text-xs leading-relaxed max-w-[260px] break-words"
              style={{ color: skin.coverSubInk }}
            >
              {data.summary}
            </p>
          )}
        </div>

        <div
          className="relative z-10 text-center text-[10px] font-medium tracking-wide pl-2"
          style={{ color: skin.coverSubInk }}
        >
          {theme.name} Edition
        </div>
      </div>
    )
  }

  // 2. BACK COVER (Unnumbered closing cover: opening + closing review quotes, or legacy backCoverText)
  if (page.section === 'back_cover') {
    const data = page.data as {
      backCoverText?: string
      openingQuote?: { text: string; name: string; date: string }
      closingQuote?: { text: string; name: string; date: string }
      title: string
      startDate: string
      endDate: string
    }
    const hasQuotes = Boolean(data.openingQuote || data.closingQuote)
    return (
      <div
        className="relative h-full w-full flex flex-col justify-between p-6 overflow-hidden select-none"
        style={{
          background: `linear-gradient(155deg, ${skin.coverGradients[1]} 0%, ${skin.coverGradients[0]} 100%)`,
          color: skin.coverInk,
          fontFamily: skin.fontBody,
        }}
      >
        <div
          aria-hidden="true"
          className="absolute inset-0 pointer-events-none"
          style={{
            backgroundImage: skin.coverPatternCss,
            backgroundSize: skin.coverPatternSize,
          }}
        />
        <div
          aria-hidden="true"
          className="absolute right-0 top-0 bottom-0 w-3.5 pointer-events-none"
          style={{
            background: `linear-gradient(to left, ${skin.spineColor}, transparent)`,
            opacity: 0.72,
          }}
        />

        <div className="relative z-10 text-[10px] font-bold uppercase tracking-widest opacity-80">
          Colophon
        </div>

        <div className="relative z-10 flex-1 flex flex-col items-center justify-center text-center px-3 space-y-5">
          <div
            className="w-10 h-0.5 rounded-full"
            style={{ backgroundColor: skin.coverSubInk }}
          />
          {hasQuotes ? (
            <div className="space-y-5 max-w-[270px]">
              {data.openingQuote && (
                <blockquote className="space-y-1.5">
                  <p
                    className="text-xs leading-relaxed italic whitespace-pre-wrap break-words"
                    style={{ fontFamily: skin.fontTitle, color: skin.coverInk }}
                  >
                    &ldquo;{data.openingQuote.text}&rdquo;
                  </p>
                  <footer className="text-[10px] opacity-85" style={{ color: skin.coverSubInk }}>
                    — {data.openingQuote.name},{' '}
                    {formatDateForUser(data.openingQuote.date, { includeYear: false })}
                  </footer>
                </blockquote>
              )}
              {data.closingQuote && (
                <blockquote className="space-y-1.5">
                  <p
                    className="text-xs leading-relaxed italic whitespace-pre-wrap break-words"
                    style={{ fontFamily: skin.fontTitle, color: skin.coverInk }}
                  >
                    &ldquo;{data.closingQuote.text}&rdquo;
                  </p>
                  <footer className="text-[10px] opacity-85" style={{ color: skin.coverSubInk }}>
                    — {data.closingQuote.name},{' '}
                    {formatDateForUser(data.closingQuote.date, { includeYear: false })}
                  </footer>
                </blockquote>
              )}
            </div>
          ) : (
            <p
              className="text-sm leading-relaxed whitespace-pre-wrap break-words max-w-[260px]"
              style={{ fontFamily: skin.fontTitle, color: skin.coverInk }}
            >
              {data.backCoverText}
            </p>
          )}
          <div
            className="w-10 h-0.5 rounded-full"
            style={{ backgroundColor: skin.coverSubInk }}
          />
        </div>

        <div
          className="relative z-10 text-center text-[10px] opacity-85"
          style={{ color: skin.coverSubInk }}
        >
          {data.title} · {formatDateForUser(data.startDate)} to {formatDateForUser(data.endDate)}
        </div>
      </div>
    )
  }

  // INNER PAGE CHROME (with page pattern, border style, theme fonts & bottom page number)
  return (
    <div
      className="relative h-full w-full flex flex-col p-5 overflow-hidden"
      style={{
        backgroundColor: skin.pageBg,
        color: ink,
        fontFamily: skin.fontBody,
        border: skin.borderStyle,
      }}
    >
      {/* Per-theme inner paper pattern */}
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          backgroundImage: skin.pagePatternCss,
          backgroundSize: skin.pagePatternSize,
        }}
      />

      {/* Running Section Header */}
      <header
        className="relative z-10 flex items-center justify-between gap-2 pb-2 mb-3 border-b"
        style={{ borderColor: skin.accentBorder }}
      >
        <span
          className="text-[11px] font-bold uppercase tracking-wider truncate"
          style={{ color: accent, fontFamily: skin.fontTitle }}
        >
          {page.title}
        </span>
      </header>

      <div className="relative z-10 flex-1 min-h-0 pr-0.5 space-y-2.5 overflow-hidden">
        {Boolean((page.data as { statNote?: string } | undefined)?.statNote) && (
          <div
            className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-black/[0.05] inline-block max-w-full truncate"
            style={{ color: accent }}
          >
            {(page.data as { statNote?: string }).statNote}
          </div>
        )}
        {page.section === 'overview' && (
          <OverviewBody
            page={page}
            theme={theme}
            reducedMotion={reducedMotion}
            interactive={interactive}
            onNavigateToPageIndex={onNavigateToPageIndex}
          />
        )}
        {page.section === 'day_strip' && (
          <DayStripBody page={page} inkSoft={inkSoft} accent={accent} interactive={interactive} />
        )}
        {(page.section === 'highlights' ||
          page.section === 'qotd' ||
          page.section === 'reflections') && (
          <FlowingTextBody chunks={(page.data as { chunks: BookTextChunk[] }).chunks} accent={accent} inkSoft={inkSoft} />
        )}
        {page.section === 'photos' && <PhotosBody page={page} inkSoft={inkSoft} />}
        {page.section === 'charts' && (
          <ChartsBody
            page={page}
            chartDataset={chartDataset}
            accent={accent}
            inkSoft={inkSoft}
            interactive={interactive}
          />
        )}
        {page.section === 'day_lines' && (
          <DayLinesBody page={page} theme={theme} inkSoft={inkSoft} />
        )}
        {page.section === 'targets' && (
          <TargetsBody page={page} accent={accent} inkSoft={inkSoft} />
        )}
        {page.section === 'insights' && <InsightsBody page={page} accent={accent} inkSoft={inkSoft} />}
        {page.section === 'best_worst' && <BestWorstBody page={page} accent={accent} inkSoft={inkSoft} />}
        {page.section === 'form_diff' && <FormDiffBody page={page} inkSoft={inkSoft} />}
      </div>

      {/* Bottom Inner Page Number (only non-null pages) */}
      {page.pageNumber !== null && (
        <footer className="relative z-10 pt-2 mt-2 flex items-center justify-center border-t border-black/10">
          <span
            className="text-[10px] font-bold tracking-widest"
            style={{ color: inkSoft }}
          >
            {page.pageNumber}
          </span>
        </footer>
      )}
    </div>
  )
}

const OverviewBody: React.FC<{
  page: BookRenderedPage
  theme: Theme
  reducedMotion: boolean
  interactive?: boolean
  onNavigateToPageIndex?: (pageIndex: number) => void
}> = ({ page, theme, reducedMotion, interactive = false, onNavigateToPageIndex }) => {
  const d = page.data as {
    chunks?: BookTextChunk[]
    title: string
    summary?: string
    startDate: string
    endDate: string
    characterId: string
    daysPerRating: Record<DayRating, number>
    overviewStats: ChapterFrozen['overviewStats']
    tocEntries?: BookTocEntry[]
  }
  if (d.chunks) {
    return (
      <FlowingTextBody
        chunks={d.chunks}
        accent={theme.tokens.color.accent}
        inkSoft={theme.tokens.color.inkSoft}
      />
    )
  }
  const ratingMax = Math.max(1, ...([1, 2, 3, 4, 5] as DayRating[]).map((r) => d.daysPerRating[r] || 0))
  const tocEntries = d.tocEntries || []

  return (
    <div className="space-y-3 text-xs">
      <div className="flex items-center gap-3 p-2.5 rounded-xl bg-black/[0.04]">
        <BookMascot
          characterId={d.characterId}
          reducedMotion={reducedMotion}
          sizeClass="w-14 h-14 shrink-0"
        />
        <div className="min-w-0">
          <h2
            className="text-sm font-extrabold leading-snug break-words"
            style={{ fontFamily: theme.book?.fontTitle }}
          >
            {d.title}
          </h2>
          <p className="text-[10px] flex items-center gap-1 opacity-75">
            <Calendar size={10} />
            <span>
              {formatDateForUser(d.startDate)} to {formatDateForUser(d.endDate)}
            </span>
          </p>
          {d.summary && <p className="text-[10px] mt-1 opacity-85 line-clamp-2 break-words">{d.summary}</p>}
        </div>
      </div>

      <div className="space-y-1">
        <p className="text-[10px] font-bold uppercase tracking-wide opacity-75">
          Days per rating
        </p>
        <div className="space-y-1">
          {([5, 4, 3, 2, 1] as DayRating[]).map((r) => {
            const count = d.daysPerRating[r] || 0
            const pct = Math.round((count / ratingMax) * 100)
            const face = RATING_FACE_STICKERS[r - 1]
            return (
              <div key={r} className="flex items-center gap-2 text-[10px]">
                {face && <img src={face.url} alt={DAY_RATING_LABELS[r]} className="w-3.5 h-3.5 shrink-0" />}
                <span className="w-9 opacity-80">{DAY_RATING_LABELS[r]}</span>
                <div className="flex-1 h-1.5 rounded-full bg-black/10 overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${pct}%`,
                      backgroundColor: theme.tokens.color.accent,
                    }}
                  />
                </div>
                <span className="w-5 text-right font-bold">{count}</span>
              </div>
            )
          })}
        </div>
      </div>

      {tocEntries.length > 0 && (
        <div className="pt-2 border-t border-black/10 space-y-1">
          <p className="text-[10px] font-bold uppercase tracking-wide opacity-75">
            Contents
          </p>
          <div className="grid grid-cols-2 gap-x-3 gap-y-1">
            {tocEntries.map((entry) => {
              const canClick = interactive && Boolean(onNavigateToPageIndex)
              return canClick ? (
                <button
                  key={entry.section}
                  type="button"
                  onClick={() => onNavigateToPageIndex?.(entry.pageIndex)}
                  className="flex items-baseline justify-between gap-1.5 text-left text-[10px] py-0.5 rounded hover:bg-black/5 transition-colors"
                  style={{ color: theme.tokens.color.accent }}
                >
                  <span className="truncate font-semibold underline decoration-dotted underline-offset-2">
                    {entry.label}
                  </span>
                  <span className="font-bold opacity-80 shrink-0">p.{entry.pageNumber}</span>
                </button>
              ) : (
                <div
                  key={entry.section}
                  className="flex items-baseline justify-between gap-1.5 text-[10px] py-0.5"
                >
                  <span className="truncate font-medium opacity-85">{entry.label}</span>
                  <span className="font-bold opacity-65 shrink-0">p.{entry.pageNumber}</span>
                </div>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}

const DayStripBody: React.FC<{
  page: BookRenderedPage
  inkSoft: string
  accent: string
  interactive?: boolean
}> = ({ page, inkSoft, accent, interactive = false }) => {
  const { dayStrip } = page.data as { dayStrip: FrozenDayIdentifierStrip[] }
  return (
    <div className="grid grid-cols-4 gap-1">
      {dayStrip.map((tile) => {
        const sticker = tile.stickerId ? getStickerById(tile.stickerId) : undefined
        const swatch = getColorSwatch(tile.colorKey)
        return (
          <div
            key={tile.date}
            className={`min-h-[44px] p-1 rounded-md border border-black/10 bg-black/[0.03] flex flex-col items-center justify-center gap-0.5 text-center ${
              interactive ? 'transition-transform hover:-translate-y-0.5 hover:bg-black/[0.06]' : ''
            }`}
          >
            <span className="text-[8px] font-bold leading-none" style={{ color: inkSoft }}>
              {formatDateForUser(tile.date, { includeYear: false })}
            </span>
            {swatch && (
              <span
                className="w-full h-1 rounded-full"
                style={{ backgroundColor: swatch.hex }}
              />
            )}
            {sticker && (
              <img src={sticker.url} alt={sticker.name} className="w-4 h-4 object-contain" />
            )}
            {tile.wordText && (
              <span
                className="text-[8px] font-semibold max-w-full leading-tight break-words"
                style={{ color: accent }}
              >
                {tile.wordText}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}

const FlowingTextBody: React.FC<{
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
        <p className="text-[12.5px] leading-relaxed whitespace-pre-wrap break-words">
          {c.text}
        </p>
      </article>
    ))}
  </div>
)

const PhotosBody: React.FC<{ page: BookRenderedPage; inkSoft: string }> = ({ page, inkSoft }) => {
  const data = page.data as { photos?: ChapterPhoto[]; captionChunks?: BookTextChunk[] }
  if (data.captionChunks) {
    return (
      <FlowingTextBody
        chunks={data.captionChunks}
        accent={inkSoft}
        inkSoft={inkSoft}
      />
    )
  }
  return (
    <div className="space-y-3">
      {(data.photos || []).map((p) => (
        <figure key={p.id} className="p-2 rounded-xl bg-black/[0.04] space-y-1.5">
          <div className="w-full h-36 rounded-lg overflow-hidden">
            <BlobImage blob={p.blob} alt={p.caption || 'Chapter memory'} className="w-full h-full object-cover" />
          </div>
          {p.caption && (
            <figcaption className="text-[11px] text-center" style={{ color: inkSoft }}>
              {p.caption}
            </figcaption>
          )}
        </figure>
      ))}
    </div>
  )
}

const ChartsBody: React.FC<{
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
              <div className="text-[10px] font-bold truncate" style={{ color: accent }}>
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
              <div className={interactive ? '' : 'pointer-events-none'}>
                <ChartRenderer model={entry.model} expanded={isExpanded} />
              </div>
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
      'timerange_summary',
      'line',
      'scatter',
    ].includes(String(candidate.kind))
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
            <span className="truncate">{item.name}</span>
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

const DayLinesBody: React.FC<{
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

  // Build concise chapter-level activity color legend by question label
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
              <span className="truncate max-w-[110px]">{item.label}</span>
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

const TargetsBody: React.FC<{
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
            <span className="text-[11px] font-bold truncate">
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

const InsightsBody: React.FC<{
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

const BestWorstBody: React.FC<{
  page: BookRenderedPage
  accent: string
  inkSoft: string
}> = ({ page, accent, inkSoft }) => {
  const data = page.data as {
    side?: 'left' | 'right'
    bestWorstPicks?: { best: string[]; worst: string[] }
    days?: FrozenDayIdentifierStrip[]
    dayStrip?: FrozenDayIdentifierStrip[]
  }
  const list = (data.days || data.dayStrip || []).slice(0, 4)
  const bestSet = new Set(data.bestWorstPicks?.best || [])
  // Continuous cubic-Bezier snake curve passing y=150 at spine seamlessly between left and right halves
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
              fill={isBest ? accent : 'var(--color-surface, #ffffff)'}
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

        return (
          <div
            key={tile.date}
            style={{
              left: `${leftPct}%`,
              top: placeBelow ? `${Math.min(72, yPct + 8)}%` : `${Math.max(8, yPct - 24)}%`,
              transform: 'translateX(-50%)',
              borderColor: isBest ? accent : inkSoft,
            }}
            className="absolute w-[112px] p-1.5 rounded-xl border bg-white/85 backdrop-blur-xs shadow-xs text-center space-y-1"
          >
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
                <span className="text-[9px] font-bold truncate" style={{ color: accent }}>
                  {tile.wordText}
                </span>
              )}
            </div>
            {tile.title && (
              <p className="text-[10px] font-semibold leading-tight break-words">
                {tile.title}
              </p>
            )}
          </div>
        )
      })}
    </div>
  )
}

const FormDiffBody: React.FC<{ page: BookRenderedPage; inkSoft: string }> = ({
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
