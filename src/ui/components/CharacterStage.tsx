import React, { useEffect, useRef, useState } from 'react'
import { getCharacter, type CharacterPatternType } from '../../characters/registry'
import { initCharacterAnimator, type AnimatorControls } from '../../characters/animator'
import { sanitizeSvg } from '../../characters/sanitizer'
import { Sparkles, Eye } from 'lucide-react'

export const StagePatternBackdrop: React.FC<{
  patternId: string
  patternType: CharacterPatternType
  color: string
}> = ({ patternId, patternType, color }) => (
  <svg
    aria-hidden="true"
    className="absolute inset-0 w-full h-full pointer-events-none"
    preserveAspectRatio="none"
  >
    <defs>
      <pattern id={patternId} width="32" height="32" patternUnits="userSpaceOnUse">
        {patternType === 'paws' && (
          <g fill={color}>
            <circle cx="16" cy="18" r="3" />
            <circle cx="11" cy="12" r="1.4" />
            <circle cx="16" cy="10" r="1.4" />
            <circle cx="21" cy="12" r="1.4" />
          </g>
        )}
        {patternType === 'sprinkles' && (
          <g stroke={color} strokeWidth="2.2" strokeLinecap="round">
            <line x1="6" y1="8" x2="11" y2="11" />
            <line x1="20" y1="6" x2="23" y2="12" />
            <line x1="12" y1="22" x2="17" y2="20" />
            <line x1="25" y1="22" x2="28" y2="27" />
          </g>
        )}
        {patternType === 'webs' && (
          <g stroke={color} strokeWidth="1" fill="none">
            <circle cx="16" cy="16" r="10" strokeDasharray="2 3" />
            <line x1="0" y1="16" x2="32" y2="16" strokeOpacity="0.5" />
            <line x1="16" y1="0" x2="16" y2="32" strokeOpacity="0.5" />
          </g>
        )}
        {patternType === 'lace' && (
          <g stroke={color} strokeWidth="1.2" fill="none">
            <circle cx="16" cy="16" r="5" />
            <circle cx="0" cy="0" r="4" />
            <circle cx="32" cy="0" r="4" />
            <circle cx="0" cy="32" r="4" />
            <circle cx="32" cy="32" r="4" />
          </g>
        )}
        {patternType === 'dots' && (
          <g fill={color}>
            <circle cx="8" cy="10" r="2" />
            <circle cx="22" cy="24" r="2.8" />
            <circle cx="24" cy="8" r="1.2" />
          </g>
        )}
        {patternType === 'stars' && (
          <g fill={color}>
            <path d="M16 7 L17.6 13.4 L24 15 L17.6 16.6 L16 23 L14.4 16.6 L8 15 L14.4 13.4 Z" />
          </g>
        )}
        {patternType === 'clouds' && (
          <g fill={color}>
            <circle cx="13" cy="17" r="4" />
            <circle cx="18" cy="16" r="4.5" />
            <circle cx="22" cy="18" r="3.2" />
          </g>
        )}
      </pattern>
    </defs>
    <rect width="100%" height="100%" fill={`url(#${patternId})`} />
  </svg>
)

interface CharacterStageProps {
  characterId: string
  characterName?: string
  greetingText?: string
  ambientMood?: 'normal' | 'sleepy' | 'excited'
  compact?: boolean
  onStageClick?: (anchor?: { x: number; y: number }) => void
}

export const CharacterStage: React.FC<CharacterStageProps> = ({
  characterId,
  characterName,
  greetingText,
  ambientMood = 'normal',
  compact = false,
  onStageClick,
}) => {
  const containerRef = useRef<HTMLDivElement>(null)
  const animatorRef = useRef<AnimatorControls | null>(null)
  const character = getCharacter(characterId)
  const [activeView, setActiveView] = useState<'front' | 'side'>('front')
  const [frontSvgContent, setFrontSvgContent] = useState<string>('')
  const [sideSvgContent, setSideSvgContent] = useState<string>('')

  // Load front SVG content (always sanitize even stored SVGs before rendering)
  useEffect(() => {
    let isMounted = true
    fetch(character.svg)
      .then((res) => res.text())
      .then((text) => {
        if (!isMounted) return
        const safe = sanitizeSvg(text)
        setFrontSvgContent(safe.valid ? safe.cleanSvg : '')
      })
      .catch(() => {})
    return () => {
      isMounted = false
    }
  }, [character.svg])

  // Load side SVG content if multi-view (always sanitize before rendering)
  useEffect(() => {
    let isMounted = true
    if (character.hasMultiView && character.sideSvg) {
      fetch(character.sideSvg)
        .then((res) => res.text())
        .then((text) => {
          if (!isMounted) return
          const safe = sanitizeSvg(text)
          setSideSvgContent(safe.valid ? safe.cleanSvg : '')
        })
        .catch(() => {})
    } else {
      setSideSvgContent('')
      setActiveView('front')
    }
    return () => {
      isMounted = false
    }
  }, [character.hasMultiView, character.sideSvg])

  const currentSvg = activeView === 'side' && sideSvgContent ? sideSvgContent : frontSvgContent

  useEffect(() => {
    if (!containerRef.current || !currentSvg) return

    animatorRef.current = initCharacterAnimator(containerRef.current, {
      characterId,
      isSideView: activeView === 'side',
      onViewChange: (nextView) => {
        if (character.hasMultiView && sideSvgContent) {
          setActiveView(nextView)
        }
      },
    })

    if (ambientMood === 'sleepy') {
      animatorRef.current.playClip('sleep')
    } else if (ambientMood === 'excited') {
      animatorRef.current.playClip('sparkle')
    }

    return () => {
      if (animatorRef.current) {
        animatorRef.current.destroy()
        animatorRef.current = null
      }
    }
  }, [currentSvg, activeView, characterId, character.hasMultiView, sideSvgContent, ambientMood])

  const handleStageTap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (animatorRef.current) {
      animatorRef.current.handleTap()
    }
    if (onStageClick) {
      const rect = e.currentTarget.getBoundingClientRect()
      const x = rect.width > 0 ? Math.round(rect.left + rect.width / 2) : e.clientX || 195
      const y = rect.height > 0 ? Math.round(rect.top + rect.height / 2) : e.clientY || 260
      onStageClick({ x, y })
    }
  }

  const handleToggleView = (e: React.MouseEvent) => {
    e.stopPropagation()
    setActiveView((prev) => (prev === 'front' ? 'side' : 'front'))
  }

  const { stageTheme } = character
  const stageBg = `color-mix(in srgb, ${stageTheme.bgColor} 22%, var(--color-surface))`
  const stageBorder = `color-mix(in srgb, ${stageTheme.borderColor} 55%, var(--color-line))`
  const displayName = characterName?.trim() || 'Piqsie'

  return (
    <div
      onClick={handleStageTap}
      data-character-id={character.id}
      style={{
        background: stageBg,
        borderColor: stageBorder,
        borderStyle: stageTheme.borderStyle,
      }}
      className={
        compact
          ? 'rounded-2xl p-2 flex flex-col items-center justify-center cursor-pointer select-none relative overflow-hidden border-2'
          : 'sticker-card p-5 flex flex-col items-center justify-center min-h-[220px] cursor-pointer select-none relative overflow-hidden border-[3px]'
      }
    >
      <StagePatternBackdrop
        patternId={`stage-pattern-${character.id}`}
        patternType={stageTheme.patternType}
        color={stageTheme.patternColor}
      />

      {/* Multi-view badge and view switcher button */}
      {!compact && character.hasMultiView && sideSvgContent && (
        <button
          type="button"
          onClick={handleToggleView}
          title={`Switch to ${activeView === 'front' ? 'side' : 'front'} view`}
          className="absolute top-2.5 right-2.5 z-10 flex items-center space-x-1.5 px-2.5 py-1 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[10px] font-bold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:border-[var(--color-accent)] active:scale-95 transition-all shadow-xs"
        >
          <Eye size={12} className="text-[var(--color-accent)]" />
          <span className="capitalize">{activeView} view</span>
        </button>
      )}

      {/* Speech Bubble Greeting */}
      {!compact && greetingText && (
        <div className="relative z-10 mb-3 max-w-[280px] bg-[var(--color-surface)] border-2 border-[var(--color-line)] shadow-sm px-3.5 py-2 rounded-[var(--radius-m)] text-center text-xs font-semibold text-[var(--color-ink)] animate-in fade-in zoom-in-95 duration-200">
          <div className="flex items-center justify-center space-x-1.5 mb-0.5">
            <Sparkles size={11} className="text-[var(--color-accent)] shrink-0" />
            <span className="text-[10px] uppercase tracking-wider text-[var(--color-ink-soft)] font-bold">
              {displayName}
            </span>
          </div>
          <p>{greetingText}</p>
          {/* Bubble beak */}
          <div className="absolute -bottom-1.5 left-1/2 -translate-x-1/2 w-3 h-3 bg-[var(--color-surface)] border-r-2 border-b-2 border-[var(--color-line)] rotate-45" />
        </div>
      )}

      {/* Interactive Character SVG */}
      {currentSvg ? (
        <div
          ref={containerRef}
          className={`relative z-10 ${compact ? 'w-16 h-16' : 'w-28 h-28'} flex items-center justify-center transition-transform active:scale-95`}
          dangerouslySetInnerHTML={{ __html: currentSvg }}
        />
      ) : (
        <div
          ref={containerRef}
          className={`relative z-10 ${compact ? 'w-16 h-16' : 'w-28 h-28'} flex items-center justify-center transition-transform active:scale-95`}
        >
          <img
            src={activeView === 'side' && character.sideSvg ? character.sideSvg : character.svg}
            alt={character.name}
            className={compact ? 'w-14 h-14 object-contain' : 'w-24 h-24 object-contain'}
          />
        </div>
      )}
    </div>
  )
}
