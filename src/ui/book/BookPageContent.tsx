import React, { useEffect, useRef, useState } from 'react'
import type { BookRenderedPage } from '../../core/bookTypes'
import type { Theme } from '../../themes/types'
import { getCharacter } from '../../characters/registry'
import { formatDateForUser } from '../../core/settings'
import { initCharacterAnimator } from '../../characters/animator'
import { sanitizeSvg } from '../../characters/sanitizer'
import type { ChapterPhoto } from '../../data/types'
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
  reducedMotion?: boolean
  interactive?: boolean
  isPrintMode?: boolean
  onNavigateToPageIndex?: (pageIndex: number) => void
}

export const BookPageContent: React.FC<BookPageContentProps> = ({
  page,
  theme,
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
