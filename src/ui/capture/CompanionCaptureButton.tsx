import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { initCharacterAnimator, type AnimatorControls } from '../../characters/animator'
import { getRawCharacterSvg } from '../../characters/rawSvgs'
import { getCharacter } from '../../characters/registry'
import { sanitizeSvg } from '../../characters/sanitizer'
import {
  COMPANION_BUTTON_SIZE_PX,
  COMPANION_NAVBAR_HEIGHT_PX,
  COMPANION_TRANSITION_MS,
  computeCompanionSafeBounds,
  deriveCompanionMotionPhase,
  getRestingCompanionPosition,
  isEditableFocusActive,
  pickNextWaypoint,
  pickPauseDurationMs,
  type CompanionPoint,
} from '../../core/capture'
import type { CompanionMode } from '../../core/settings'

export interface CompanionCaptureButtonProps {
  characterId: string
  mode: CompanionMode
  hidden?: boolean
  menuOpen: boolean
  onOpenMenu: () => void
  buttonRef?: React.RefObject<HTMLButtonElement | null>
  prefersReducedMotionOverride?: boolean
  rng?: () => number
}

function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function hasAnyOpenModalDialog(): boolean {
  if (typeof document === 'undefined') return false
  return (
    document.querySelector(
      '[role="dialog"][aria-modal="true"]:not([aria-label="Quick capture menu"])'
    ) !== null
  )
}

function getViewportSize(): { width: number; height: number } {
  if (typeof window === 'undefined') return { width: 390, height: 844 }
  return {
    width: window.innerWidth || 390,
    height: window.innerHeight || 844,
  }
}

export const CompanionCaptureButton: React.FC<CompanionCaptureButtonProps> = ({
  characterId,
  mode,
  hidden = false,
  menuOpen,
  onOpenMenu,
  buttonRef,
  prefersReducedMotionOverride,
  rng = Math.random,
}) => {
  const internalBtnRef = useRef<HTMLButtonElement | null>(null)
  const resolvedBtnRef = buttonRef ?? internalBtnRef
  const svgHostRef = useRef<HTMLDivElement | null>(null)
  const animatorRef = useRef<AnimatorControls | null>(null)

  const [touchFrozen, setTouchFrozen] = useState(false)
  const [focusFrozen, setFocusFrozen] = useState(false)
  const [pageHidden, setPageHidden] = useState(
    () => typeof document !== 'undefined' && document.hidden
  )
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(
    () => prefersReducedMotionOverride ?? readReducedMotion()
  )
  const [typingOrKeyboardActive, setTypingOrKeyboardActive] = useState(() =>
    isEditableFocusActive()
  )
  const [modalOpenInDom, setModalOpenInDom] = useState(() => hasAnyOpenModalDialog())

  const [viewport, setViewport] = useState(getViewportSize)
  const bounds = useMemo(
    () =>
      computeCompanionSafeBounds(
        viewport.width,
        viewport.height,
        COMPANION_BUTTON_SIZE_PX,
        COMPANION_NAVBAR_HEIGHT_PX
      ),
    [viewport.width, viewport.height]
  )

  const [position, setPosition] = useState<CompanionPoint>(() =>
    getRestingCompanionPosition(bounds)
  )

  const character = getCharacter(characterId)
  const svgContent = useMemo(() => {
    if (mode === 'plain') return ''
    const raw = getRawCharacterSvg(character.id)
    const safe = sanitizeSvg(raw)
    return safe.valid ? safe.cleanSvg : ''
  }, [character.id, mode])

  // Track reduced-motion preference dynamically
  useEffect(() => {
    if (prefersReducedMotionOverride !== undefined) {
      setPrefersReducedMotion(prefersReducedMotionOverride)
      return
    }
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setPrefersReducedMotion(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [prefersReducedMotionOverride])

  // Hide while typing in an input/textarea or when virtual keyboard shrinks viewport, and pause when page hidden
  useEffect(() => {
    if (typeof document === 'undefined' || typeof window === 'undefined') return

    const syncTypingState = () => {
      const vv = window.visualViewport
      const keyboardOpen =
        vv && window.innerHeight > 0 ? vv.height < window.innerHeight * 0.78 : false
      setTypingOrKeyboardActive(isEditableFocusActive() || keyboardOpen)
    }

    const onVisibility = () => setPageHidden(document.hidden)
    const onResize = () => {
      setViewport(getViewportSize())
      syncTypingState()
    }
    const onFocusOut = () => {
      window.setTimeout(syncTypingState, 0)
    }

    document.addEventListener('visibilitychange', onVisibility)
    document.addEventListener('focusin', syncTypingState)
    document.addEventListener('focusout', onFocusOut)
    window.addEventListener('resize', onResize)
    window.visualViewport?.addEventListener('resize', syncTypingState)

    return () => {
      document.removeEventListener('visibilitychange', onVisibility)
      document.removeEventListener('focusin', syncTypingState)
      document.removeEventListener('focusout', onFocusOut)
      window.removeEventListener('resize', onResize)
      window.visualViewport?.removeEventListener('resize', syncTypingState)
    }
  }, [])

  // Hide automatically if any modal overlay (aria-modal="true") is open anywhere in the app
  useEffect(() => {
    if (typeof document === 'undefined' || typeof MutationObserver === 'undefined') return
    const check = () => setModalOpenInDom(hasAnyOpenModalDialog())
    check()
    const observer = new MutationObserver(check)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-modal', 'role'],
    })
    return () => observer.disconnect()
  }, [])

  const motion = deriveCompanionMotionPhase({
    configuredMode: mode,
    prefersReducedMotion,
    touchFrozen: touchFrozen || focusFrozen,
    menuOpen,
    pageHidden,
  })

  const isVisible = !hidden && !typingOrKeyboardActive && (!modalOpenInDom || menuOpen)

  // Play character idle animations (breathing, blinking, wiggles) right on the button SVG
  useEffect(() => {
    if (!isVisible || mode === 'plain' || !svgContent || !svgHostRef.current || pageHidden) {
      animatorRef.current?.destroy()
      animatorRef.current = null
      return
    }

    animatorRef.current = initCharacterAnimator(svgHostRef.current, {
      characterId: character.id,
      isSideView: false,
    })

    return () => {
      animatorRef.current?.destroy()
      animatorRef.current = null
    }
  }, [isVisible, mode, svgContent, character.id, pageHidden])

  // Clamp or anchor position cleanly when mode switches or viewport resizes
  useEffect(() => {
    const resting = getRestingCompanionPosition(bounds)
    if (motion.effectiveMode !== 'roaming') {
      setPosition(resting)
      return
    }
    setPosition((prev) => ({
      x: Math.min(bounds.maxX, Math.max(bounds.minX, prev.x)),
      y: Math.min(bounds.maxY, Math.max(bounds.minY, prev.y)),
    }))
  }, [motion.effectiveMode, bounds])

  // Gentle waypoint schedule in opt-in Roaming mode (no teleporting or RAF loops)
  useEffect(() => {
    if (!isVisible || !motion.canScheduleNextMove) {
      return
    }

    const delayMs = pickPauseDurationMs(rng)
    const timer = window.setTimeout(() => {
      setPosition((prev) => pickNextWaypoint(prev, bounds, rng))
    }, delayMs)

    return () => {
      window.clearTimeout(timer)
    }
  }, [isVisible, motion.canScheduleNextMove, position.x, position.y, bounds, rng])

  if (!isVisible) return null

  const shouldAnimateTransform = motion.phase === 'roaming' && !prefersReducedMotion
  const stageBg = `color-mix(in srgb, ${character.stageTheme.bgColor} 28%, var(--color-surface))`
  const stageBorder = `color-mix(in srgb, ${character.stageTheme.borderColor} 65%, var(--color-line))`

  return (
    <button
      ref={resolvedBtnRef}
      type="button"
      data-testid="companion-capture-button"
      data-character-id={motion.effectiveMode === 'plain' ? undefined : character.id}
      data-companion-mode={motion.effectiveMode}
      data-motion-phase={motion.phase}
      aria-label="Quick capture"
      aria-haspopup="menu"
      aria-expanded={menuOpen}
      onPointerDown={() => setTouchFrozen(true)}
      onPointerUp={() => setTouchFrozen(false)}
      onPointerCancel={() => setTouchFrozen(false)}
      onFocus={() => setFocusFrozen(true)}
      onBlur={() => setFocusFrozen(false)}
      onClick={() => {
        setTouchFrozen(false)
        animatorRef.current?.handleTap()
        onOpenMenu()
      }}
      style={{
        left: 0,
        top: 0,
        width: `${COMPANION_BUTTON_SIZE_PX}px`,
        height: `${COMPANION_BUTTON_SIZE_PX}px`,
        transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
        transition: shouldAnimateTransform
          ? `transform ${COMPANION_TRANSITION_MS}ms linear`
          : 'none',
        ...(motion.effectiveMode === 'plain'
          ? {}
          : {
              backgroundColor: stageBg,
              borderColor: stageBorder,
            }),
      }}
      className={`fixed z-[65] rounded-full border-2 shadow-lg flex items-center justify-center select-none touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] overflow-visible ${
        motion.effectiveMode === 'plain'
          ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
          : 'text-[var(--color-ink)] hover:border-[var(--color-accent)]'
      }`}
    >
      {motion.effectiveMode === 'plain' ? (
        <Plus size={24} aria-hidden="true" />
      ) : (
        <div
          ref={svgHostRef}
          aria-hidden="true"
          className="w-12 h-12 pointer-events-none [&>svg]:w-full [&>svg]:h-full [&>svg]:object-contain"
          dangerouslySetInnerHTML={{ __html: svgContent }}
        />
      )}
    </button>
  )
}
