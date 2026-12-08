import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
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
    document.querySelector('[role="dialog"][aria-modal="true"]:not([aria-label="Quick capture menu"])') !== null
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

  const [svgContent, setSvgContent] = useState('')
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

  // Load & sanitize selected character SVG when not in plain button mode
  useEffect(() => {
    if (mode === 'plain') {
      setSvgContent('')
      return
    }
    let active = true
    if (typeof fetch !== 'function') return
    Promise.resolve(fetch(character.svg))
      .then((res) => (res && typeof res.text === 'function' ? res.text() : ''))
      .then((raw) => {
        if (!active || !raw) return
        const safe = sanitizeSvg(raw)
        setSvgContent(safe.valid ? safe.cleanSvg : '')
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [character.svg, mode])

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

  // Clamp or anchor position when viewport changes or effective mode switches to Resting/Plain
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

  // Calm waypoint timer (no animation loop; single timeout between CSS transform transitions)
  useEffect(() => {
    if (hidden || modalOpenInDom || typingOrKeyboardActive || !motion.canScheduleNextMove) {
      return
    }

    const delayMs = pickPauseDurationMs(rng)
    const timer = window.setTimeout(() => {
      setPosition((prev) => pickNextWaypoint(prev, bounds, rng))
    }, delayMs)

    return () => {
      window.clearTimeout(timer)
    }
  }, [
    hidden,
    modalOpenInDom,
    typingOrKeyboardActive,
    motion.canScheduleNextMove,
    position.x,
    position.y,
    bounds,
    rng,
  ])

  const isVisible = !hidden && !typingOrKeyboardActive && (!modalOpenInDom || menuOpen)
  if (!isVisible) return null

  const shouldAnimateTransform =
    motion.phase === 'roaming' && !prefersReducedMotion

  return (
    <button
      ref={resolvedBtnRef}
      type="button"
      data-testid="companion-capture-button"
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
        onOpenMenu()
      }}
      style={{
        left: 0,
        top: 0,
        width: `${COMPANION_BUTTON_SIZE_PX}px`,
        height: `${COMPANION_BUTTON_SIZE_PX}px`,
        transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
        transition: shouldAnimateTransform
          ? `transform ${COMPANION_TRANSITION_MS}ms ease-in-out`
          : 'none',
      }}
      className={`fixed z-[65] rounded-full border-2 shadow-lg flex items-center justify-center select-none touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] ${
        motion.effectiveMode === 'plain'
          ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
          : 'border-[var(--color-line)] bg-[var(--color-surface)]/95 text-[var(--color-ink)] hover:border-[var(--color-accent)]'
      }`}
    >
      {motion.effectiveMode === 'plain' ? (
        <Plus size={24} aria-hidden="true" />
      ) : svgContent ? (
        <div
          aria-hidden="true"
          className="w-11 h-11 pointer-events-none [&>svg]:w-full [&>svg]:h-full [&>svg]:object-contain"
          dangerouslySetInnerHTML={{ __html: svgContent }}
        />
      ) : (
        <Plus size={22} className="text-[var(--color-accent)]" aria-hidden="true" />
      )}
    </button>
  )
}
