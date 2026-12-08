import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Plus } from 'lucide-react'
import { initCharacterAnimator, type AnimationClip, type AnimatorControls } from '../../characters/animator'
import { getRawCharacterSvg } from '../../characters/rawSvgs'
import { getCharacter } from '../../characters/registry'
import { sanitizeSvg } from '../../characters/sanitizer'
import {
  COMPANION_BUBBLE_INITIAL_DELAY_MS,
  COMPANION_BUTTON_SIZE_PX,
  COMPANION_DOUBLE_TAP_WINDOW_MS,
  COMPANION_NAVBAR_HEIGHT_PX,
  COMPANION_TRANSITION_MS,
  computeCompanionSafeBounds,
  computeGreetingBubbleDurationMs,
  deriveCompanionMotionPhase,
  getRestingCompanionPosition,
  isEditableFocusActive,
  pickGreetingBubbleIntervalMs,
  pickNextWaypoint,
  pickPauseDurationMs,
  type CompanionPoint,
} from '../../core/capture'
import { triggerHapticIfEnabled, type CompanionMode } from '../../core/settings'

const DOUBLE_TAP_ANIMATIONS: readonly AnimationClip[] = [
  'dance',
  'somersault',
  'jump',
  'pirouette',
  'sparkle',
  'bounce',
]

export interface CompanionCaptureButtonProps {
  characterId: string
  mode: CompanionMode
  greetingText?: string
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
  greetingText,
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
  const singleTapTimerRef = useRef<number | null>(null)
  const funClipIndexRef = useRef(0)

  const [bubbleVisible, setBubbleVisible] = useState(false)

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
      const insideQuickCapture =
        typeof document !== 'undefined' &&
        Boolean(document.activeElement?.closest('[aria-label="Quick capture menu"]'))
      setTypingOrKeyboardActive((!insideQuickCapture && isEditableFocusActive()) || keyboardOpen)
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

  // Re-check focus state whenever overlays or QuickCaptureSheet close without firing focusout
  useEffect(() => {
    const vv = typeof window !== 'undefined' ? window.visualViewport : null
    const keyboardOpen =
      vv && window.innerHeight > 0 ? vv.height < window.innerHeight * 0.78 : false
    const insideQuickCapture =
      typeof document !== 'undefined' &&
      Boolean(document.activeElement?.closest('[aria-label="Quick capture menu"]'))
    setTypingOrKeyboardActive((!insideQuickCapture && isEditableFocusActive()) || keyboardOpen)
  }, [menuOpen, modalOpenInDom])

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

  const isVisible = !hidden && (!typingOrKeyboardActive || menuOpen) && (!modalOpenInDom || menuOpen)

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

  const clearPendingSingleTap = useCallback(() => {
    if (singleTapTimerRef.current !== null) {
      window.clearTimeout(singleTapTimerRef.current)
      singleTapTimerRef.current = null
    }
  }, [])

  useEffect(() => clearPendingSingleTap, [clearPendingSingleTap])

  useEffect(() => {
    if (!isVisible || menuOpen) {
      clearPendingSingleTap()
    }
  }, [isVisible, menuOpen, clearPendingSingleTap])

  // Periodic greeting speech bubble: every 10-15s for ~5s scaled by message length
  const trimmedGreeting = greetingText?.trim() ?? ''
  const canShowBubble =
    isVisible && !menuOpen && !pageHidden && motion.effectiveMode !== 'plain' && Boolean(trimmedGreeting)

  useEffect(() => {
    if (!canShowBubble) {
      setBubbleVisible(false)
      return
    }

    let cancelled = false
    let showTimer: number | null = null
    let hideTimer: number | null = null

    const visibleMs = computeGreetingBubbleDurationMs(trimmedGreeting)

    const scheduleCycle = (delayMs: number) => {
      if (cancelled) return
      showTimer = window.setTimeout(() => {
        if (cancelled) return
        setBubbleVisible(true)
        hideTimer = window.setTimeout(() => {
          if (cancelled) return
          setBubbleVisible(false)
          scheduleCycle(pickGreetingBubbleIntervalMs(rng))
        }, visibleMs)
      }, delayMs)
    }

    scheduleCycle(COMPANION_BUBBLE_INITIAL_DELAY_MS)

    return () => {
      cancelled = true
      if (showTimer !== null) window.clearTimeout(showTimer)
      if (hideTimer !== null) window.clearTimeout(hideTimer)
    }
  }, [canShowBubble, trimmedGreeting, rng])

  if (!isVisible) return null

  const triggerDoubleTapAnimation = () => {
    clearPendingSingleTap()
    setTouchFrozen(false)
    triggerHapticIfEnabled()
    if (motion.effectiveMode === 'plain') return
    const clip =
      DOUBLE_TAP_ANIMATIONS[funClipIndexRef.current % DOUBLE_TAP_ANIMATIONS.length]
    funClipIndexRef.current += 1
    animatorRef.current?.playClip(clip)
  }

  const handleTapClick = () => {
    setTouchFrozen(false)
    if (singleTapTimerRef.current !== null) {
      triggerDoubleTapAnimation()
      return
    }
    singleTapTimerRef.current = window.setTimeout(() => {
      singleTapTimerRef.current = null
      onOpenMenu()
    }, COMPANION_DOUBLE_TAP_WINDOW_MS)
  }

  const shouldAnimateTransform = motion.phase === 'roaming' && !prefersReducedMotion
  const stageBg = `color-mix(in srgb, ${character.stageTheme.bgColor} 28%, var(--color-surface))`
  const stageBorder = `color-mix(in srgb, ${character.stageTheme.borderColor} 65%, var(--color-line))`
  const alignBubbleLeft = position.x < viewport.width / 2

  return (
    <div
      style={{
        left: 0,
        top: 0,
        width: `${COMPANION_BUTTON_SIZE_PX}px`,
        height: `${COMPANION_BUTTON_SIZE_PX}px`,
        transform: `translate3d(${position.x}px, ${position.y}px, 0)`,
        transition: shouldAnimateTransform
          ? `transform ${COMPANION_TRANSITION_MS}ms linear`
          : 'none',
      }}
      className="fixed z-[65] pointer-events-none"
    >
      {canShowBubble && bubbleVisible && (
        <div
          role="status"
          aria-live="polite"
          data-testid="companion-greeting-bubble"
          onClick={() => setBubbleVisible(false)}
          className={`pointer-events-auto absolute bottom-[calc(100%+10px)] ${
            alignBubbleLeft ? 'left-0' : 'right-0'
          } w-max max-w-[230px] rounded-[var(--radius-m)] border-2 border-[var(--color-accent)]/60 bg-[var(--color-surface)] px-3 py-2 shadow-lg cursor-pointer`}
        >
          <p className="text-[11px] font-medium text-[var(--color-ink)] leading-snug break-words">
            {trimmedGreeting}
          </p>
          <span
            aria-hidden="true"
            className={`absolute -bottom-1.5 ${
              alignBubbleLeft ? 'left-5' : 'right-5'
            } h-2.5 w-2.5 rotate-45 border-r-2 border-b-2 border-[var(--color-accent)]/60 bg-[var(--color-surface)]`}
          />
        </div>
      )}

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
        onClick={handleTapClick}
        style={{
          width: `${COMPANION_BUTTON_SIZE_PX}px`,
          height: `${COMPANION_BUTTON_SIZE_PX}px`,
          ...(motion.effectiveMode === 'plain'
            ? {}
            : {
                backgroundColor: stageBg,
                borderColor: stageBorder,
              }),
        }}
        className={`pointer-events-auto relative rounded-full border-2 shadow-lg flex items-center justify-center select-none touch-manipulation focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] overflow-visible ${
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
    </div>
  )
}
