import React, { useEffect, useRef, useState } from 'react'
import { Calendar } from 'lucide-react'
import type { BookRenderedPage, BookTextChunk, BookTocEntry } from '../../core/book'
import type { Theme } from '../../themes/types'
import { getCharacter } from '../../characters/registry'
import { formatDateForUser } from '../../core/settings'
import { initCharacterAnimator } from '../../characters/animator'
import { sanitizeSvg } from '../../characters/sanitizer'
import { getStickerById, RATING_FACE_STICKERS } from '../../core/stickers'
import { DAY_RATING_LABELS, getColorSwatch } from '../../core/colors'
import type { ChartDatasetInput } from '../../core/charts/compiler'
import type {
  ChapterFrozen,
  ChapterPhoto,
  DayRating,
  FrozenDayIdentifierStrip,
} from '../../legacy/types'
import {
  FlowingTextBody,
  ChartsBody,
  DayLinesBody,
  TargetsBody,
  InsightsBody,
  BestWorstBody,
  FormDiffBody,
} from './BookVisualSections'
import {
  V4ChartsBody,
  V4DayLinesBody,
  V4DaysHighlightsBody,
  V4InsightsBody,
  V4MomentsBody,
  V4OverviewBody,
  V4PhotosBody,
  V4ReadingViewBody,
} from './BookVisualSectionsV4'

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
    if (typeof URL.createObjectURL !== 'function' || !(blob instanceof Blob)) return
    const objectUrl = URL.createObjectURL(blob)
    setUrl(objectUrl)
    return () => {
      if (typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(objectUrl)
    }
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
  isPrintMode?: boolean
  onNavigateToPageIndex?: (pageIndex: number) => void
}

export const BookPageContent: React.FC<BookPageContentProps> = ({
  page,
  theme,
  chartDataset,
  reducedMotion = false,
  interactive = false,
  isPrintMode = false,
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
      coverDataUrl?: string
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
          ) : data.coverDataUrl ? (
            <div
              className="w-28 h-28 rounded-2xl overflow-hidden shadow-lg border-2 shrink-0"
              style={{ borderColor: skin.coverSubInk }}
            >
              <img
                src={data.coverDataUrl}
                alt="Chapter cover"
                className="w-full h-full object-cover"
              />
            </div>
          ) : null}

          <BookMascot
            characterId={data.characterId}
            reducedMotion={reducedMotion}
            sizeClass={data.coverPhoto || data.coverDataUrl ? 'w-16 h-16' : 'w-24 h-24'}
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
          className="text-[11px] font-bold uppercase tracking-wider break-words whitespace-normal"
          style={{ color: accent, fontFamily: skin.fontTitle }}
        >
          {page.title}
        </span>
      </header>

      <div
        className={`relative z-10 flex-1 min-h-0 pr-0.5 space-y-2.5 ${
          isPrintMode ? 'overflow-hidden' : 'overflow-y-auto'
        }`}
      >
        {Boolean((page.data as { statNote?: string } | undefined)?.statNote) && (
          <div
            className="text-[10px] font-bold px-2.5 py-1 rounded-full bg-black/[0.05] inline-block max-w-full break-words whitespace-normal"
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
        {page.section === 'best_worst' && (
          <BestWorstBody
            page={page}
            accent={accent}
            inkSoft={inkSoft}
            surface={theme.tokens.color.surface}
            interactive={interactive}
            isPrintMode={isPrintMode}
          />
        )}
        {page.section === 'form_diff' && <FormDiffBody page={page} inkSoft={inkSoft} />}
        {page.section === 'v4_overview' && (
          <V4OverviewBody
            page={page}
            theme={theme}
            interactive={interactive}
            onNavigateToPageIndex={onNavigateToPageIndex}
          />
        )}
        {page.section === 'v4_moments' && (
          <V4MomentsBody page={page} accent={accent} inkSoft={inkSoft} />
        )}
        {page.section === 'v4_days_highlights' && (
          <V4DaysHighlightsBody page={page} accent={accent} inkSoft={inkSoft} />
        )}
        {page.section === 'v4_reading_view' && (
          <V4ReadingViewBody page={page} accent={accent} inkSoft={inkSoft} />
        )}
        {page.section === 'v4_day_lines' && (
          <V4DayLinesBody page={page} theme={theme} inkSoft={inkSoft} />
        )}
        {page.section === 'v4_charts' && (
          <V4ChartsBody page={page} accent={accent} inkSoft={inkSoft} />
        )}
        {page.section === 'v4_insights' && (
          <V4InsightsBody page={page} accent={accent} inkSoft={inkSoft} />
        )}
        {page.section === 'v4_photos' && <V4PhotosBody page={page} inkSoft={inkSoft} />}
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
          {d.summary && <p className="text-[10px] mt-1 opacity-85 break-words whitespace-normal break-words">{d.summary}</p>}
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
                  <span className="break-words whitespace-normal font-semibold underline decoration-dotted underline-offset-2">
                    {entry.label}
                  </span>
                  <span className="font-bold opacity-80 shrink-0">p.{entry.pageNumber}</span>
                </button>
              ) : (
                <div
                  key={entry.section}
                  className="flex items-baseline justify-between gap-1.5 text-[10px] py-0.5"
                >
                  <span className="break-words whitespace-normal font-medium opacity-85">{entry.label}</span>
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
