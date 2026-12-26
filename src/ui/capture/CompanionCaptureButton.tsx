import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, ChevronUp, Plus } from 'lucide-react'
import { initCharacterAnimator, type AnimationClip, type AnimatorControls } from '../../characters/animator'
import { getRawCharacterSvg } from '../../characters/rawSvgs'
import { getCharacter } from '../../characters/registry'
import { sanitizeSvg } from '../../characters/sanitizer'
import { getIconAriaLabel } from '../../core/iconRegistry'
import {
  COMPANION_BUTTON_SIZE_PX,
  COMPANION_DOUBLE_TAP_WINDOW_MS,
  COMPANION_DRAG_THRESHOLD_PX,
  COMPANION_NAVBAR_HEIGHT_PX,
  COMPANION_TRANSITION_MS,
  clampCompanionPoint,
  companionPositionToPoint,
  computeCompanionDragBounds,
  computeCompanionSafeBounds,
  deriveCompanionMotionPhase,
  getRestingCompanionPosition,
  isEditableFocusActive,
  pickNextWaypoint,
  pickPauseDurationMs,
  pointToCompanionPosition,
  type CompanionPoint,
} from '../../core/capture'
import { triggerHapticIfEnabled, type CompanionMode, type CompanionPosition } from '../../core/settings'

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
  savedPosition?: CompanionPosition | null
  onSavePosition?: (pos: CompanionPosition | null) => void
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
  savedPosition = null,
  onSavePosition,
  greetingText: _greetingText,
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
  const dragCleanupRef = useRef<(() => void) | null>(null)
  const dragStateRef = useRef<{
    pointerId: number
    dragging: boolean
    startX: number
    startY: number
    originX: number
    originY: number
    currentPt: CompanionPoint
  } | null>(null)
  const suppressClickAfterDragRef = useRef(false)

  const [isDraggingUi, setIsDraggingUi] = useState(false)
  const [dockedEdge, setDockedEdge] = useState<'left' | 'right' | 'top' | 'bottom' | null>(null)
  const [edgeSwipePreview, setEdgeSwipePreview] = useState<'left' | 'right' | 'top' | 'bottom' | null>(null)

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
  const dragBounds = useMemo(
    () =>
      computeCompanionDragBounds(
        viewport.width,
        viewport.height,
        COMPANION_BUTTON_SIZE_PX,
        COMPANION_NAVBAR_HEIGHT_PX
      ),
    [viewport.width, viewport.height]
  )

  const [position, setPosition] = useState<CompanionPoint>(() =>
    savedPosition
      ? companionPositionToPoint(savedPosition, dragBounds)
      : getRestingCompanionPosition(bounds)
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
      const keyboardHeightDelta =
        vv && window.innerHeight > 0 ? window.innerHeight - (vv.height + vv.offsetTop) : 0
      const keyboardOpen =
        keyboardHeightDelta > 120 &&
        Boolean(vv && vv.height < window.innerHeight * 0.78)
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
    const keyboardHeightDelta =
      vv && typeof window !== 'undefined' && window.innerHeight > 0
        ? window.innerHeight - (vv.height + vv.offsetTop)
        : 0
    const keyboardOpen =
      keyboardHeightDelta > 120 &&
      Boolean(vv && window.innerHeight > 0 && vv.height < window.innerHeight * 0.78)
    const insideQuickCapture =
      typeof document !== 'undefined' &&
      Boolean(document.activeElement?.closest('[aria-label="Quick capture menu"]'))
    setTypingOrKeyboardActive((!insideQuickCapture && isEditableFocusActive()) || keyboardOpen)
  }, [menuOpen, modalOpenInDom])

  // Hide automatically if any modal overlay (aria-modal="true") is open anywhere in the app
  useEffect(() => {
    if (
      typeof window === 'undefined' ||
      typeof document === 'undefined' ||
      typeof MutationObserver === 'undefined'
    ) {
      return
    }
    let active = true
    const check = () => {
      if (!active || typeof window === 'undefined' || typeof document === 'undefined') return
      setModalOpenInDom(hasAnyOpenModalDialog())
    }
    check()
    const observer = new MutationObserver(check)
    observer.observe(document.body, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ['aria-modal', 'role'],
    })
    return () => {
      active = false
      observer.disconnect()
    }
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

  // Anchor to dragged position if set, otherwise default corner / clamped roaming band
  useEffect(() => {
    if (dragStateRef.current?.dragging) return
    if (savedPosition) {
      setPosition(companionPositionToPoint(savedPosition, dragBounds))
      return
    }
    const resting = getRestingCompanionPosition(bounds)
    if (motion.effectiveMode !== 'roaming') {
      setPosition(resting)
      return
    }
    setPosition((prev) => ({
      x: Math.min(bounds.maxX, Math.max(bounds.minX, prev.x)),
      y: Math.min(bounds.maxY, Math.max(bounds.minY, prev.y)),
    }))
  }, [motion.effectiveMode, savedPosition, bounds, dragBounds])

  // Gentle waypoint schedule in opt-in Roaming mode only when not user-pinned by dragging
  useEffect(() => {
    if (!isVisible || !motion.canScheduleNextMove || savedPosition !== null || isDraggingUi) {
      return
    }

    const delayMs = pickPauseDurationMs(rng)
    const timer = window.setTimeout(() => {
      setPosition((prev) => pickNextWaypoint(prev, bounds, rng))
    }, delayMs)

    return () => {
      window.clearTimeout(timer)
    }
  }, [isVisible, motion.canScheduleNextMove, savedPosition, isDraggingUi, position.x, position.y, bounds, rng])

  const clearDragListeners = useCallback(() => {
    dragCleanupRef.current?.()
    dragCleanupRef.current = null
  }, [])

  useEffect(() => clearDragListeners, [clearDragListeners])

  const clearPendingSingleTap = useCallback(() => {
    if (singleTapTimerRef.current !== null) {
      window.clearTimeout(singleTapTimerRef.current)
      singleTapTimerRef.current = null
    }
  }, [])

  useEffect(() => clearPendingSingleTap, [clearPendingSingleTap])

  useEffect(() => {
    const isHiddenMode = mode === 'hidden'
    if (!isVisible || menuOpen || isHiddenMode) {
      clearPendingSingleTap()
    }
  }, [isVisible, menuOpen, mode, clearPendingSingleTap])

  if (!isVisible || mode === 'hidden') return null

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
    if (suppressClickAfterDragRef.current) {
      suppressClickAfterDragRef.current = false
      return
    }
    if (singleTapTimerRef.current !== null) {
      triggerDoubleTapAnimation()
      return
    }
    singleTapTimerRef.current = window.setTimeout(() => {
      singleTapTimerRef.current = null
      onOpenMenu()
    }, COMPANION_DOUBLE_TAP_WINDOW_MS)
  }

  const EDGE_DOCK_THRESHOLD_PX = 18

  const detectEdgeOverflow = (
    rawX: number,
    rawY: number
  ): 'left' | 'right' | 'top' | 'bottom' | null => {
    const leftOver = dragBounds.minX - rawX
    const rightOver = rawX - dragBounds.maxX
    const topOver = dragBounds.minY - rawY
    const bottomOver = rawY - dragBounds.maxY
    const candidates: Array<{ edge: 'left' | 'right' | 'top' | 'bottom'; amt: number }> = [
      { edge: 'left', amt: leftOver },
      { edge: 'right', amt: rightOver },
      { edge: 'top', amt: topOver },
      { edge: 'bottom', amt: bottomOver },
    ]
    const best = candidates.sort((a, b) => b.amt - a.amt)[0]
    return best && best.amt >= EDGE_DOCK_THRESHOLD_PX ? best.edge : null
  }

  const handlePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    setTouchFrozen(true)
    clearDragListeners()

    const origin = position
    dragStateRef.current = {
      pointerId: e.pointerId,
      dragging: false,
      startX: e.clientX,
      startY: e.clientY,
      originX: origin.x,
      originY: origin.y,
      currentPt: origin,
    }

    const onWindowMove = (ev: PointerEvent) => {
      const d = dragStateRef.current
      if (!d || ev.pointerId !== d.pointerId) return
      const dx = ev.clientX - d.startX
      const dy = ev.clientY - d.startY
      if (!d.dragging && Math.hypot(dx, dy) >= COMPANION_DRAG_THRESHOLD_PX) {
        d.dragging = true
        setIsDraggingUi(true)
        clearPendingSingleTap()
      }
      if (d.dragging) {
        const rawX = d.originX + dx
        const rawY = d.originY + dy
        setEdgeSwipePreview(detectEdgeOverflow(rawX, rawY))
        const nextPt = clampCompanionPoint({ x: rawX, y: rawY }, dragBounds)
        d.currentPt = nextPt
        setPosition(nextPt)
      }
    }

    const onWindowEnd = (ev: PointerEvent) => {
      const d = dragStateRef.current
      if (!d || (ev.type !== 'pointercancel' && ev.pointerId !== d.pointerId)) return
      clearDragListeners()
      dragStateRef.current = null
      setTouchFrozen(false)
      if (d.dragging) {
        const dx = ev.clientX - d.startX
        const dy = ev.clientY - d.startY
        const docked =
          ev.type === 'pointercancel'
            ? null
            : detectEdgeOverflow(d.originX + dx, d.originY + dy)
        setEdgeSwipePreview(null)
        setIsDraggingUi(false)
        suppressClickAfterDragRef.current = true
        window.setTimeout(() => {
          suppressClickAfterDragRef.current = false
        }, 60)
        if (docked) {
          setDockedEdge(docked)
        } else {
          onSavePosition?.(pointToCompanionPosition(d.currentPt, dragBounds))
        }
      }
    }

    window.addEventListener('pointermove', onWindowMove)
    window.addEventListener('pointerup', onWindowEnd)
    window.addEventListener('pointercancel', onWindowEnd)
    dragCleanupRef.current = () => {
      window.removeEventListener('pointermove', onWindowMove)
      window.removeEventListener('pointerup', onWindowEnd)
      window.removeEventListener('pointercancel', onWindowEnd)
    }
  }

  if (dockedEdge) {
    const DockArrow =
      dockedEdge === 'left'
        ? ChevronRight
        : dockedEdge === 'right'
          ? ChevronLeft
          : dockedEdge === 'top'
            ? ChevronDown
            : ChevronUp
    const dockPosStyle: React.CSSProperties =
      dockedEdge === 'left'
        ? { left: 0, top: `${Math.round(position.y + 14)}px` }
        : dockedEdge === 'right'
          ? { right: 0, top: `${Math.round(position.y + 14)}px` }
          : dockedEdge === 'top'
            ? { top: 0, left: `${Math.round(position.x + 14)}px` }
            : {
                bottom: `calc(${COMPANION_NAVBAR_HEIGHT_PX + 8}px + env(safe-area-inset-bottom))`,
                left: `${Math.round(position.x + 14)}px`,
              }
    const dockRoundedClass =
      dockedEdge === 'left'
        ? 'rounded-r-full pr-1.5 pl-0.5 py-2 border-l-0'
        : dockedEdge === 'right'
          ? 'rounded-l-full pl-1.5 pr-0.5 py-2 border-r-0'
          : dockedEdge === 'top'
            ? 'rounded-b-full pb-1.5 pt-0.5 px-2 border-t-0'
            : 'rounded-t-full pt-1.5 pb-0.5 px-2 border-b-0'
    return (
      <button
        type="button"
        data-icon-id="companion_restore"
        aria-label={getIconAriaLabel('companion_restore')}
        style={dockPosStyle}
        onClick={() => setDockedEdge(null)}
        className={`fixed z-[65] min-w-[44px] min-h-[44px] inline-flex items-center justify-center border border-[var(--color-line)] bg-[var(--color-surface)]/95 text-[var(--color-accent)] shadow-md opacity-85 hover:opacity-100 active:scale-95 transition-all ${dockRoundedClass}`}
      >
        <DockArrow size={15} />
      </button>
    )
  }

  const shouldAnimateTransform =
    !isDraggingUi &&
    savedPosition === null &&
    motion.phase === 'roaming' &&
    !prefersReducedMotion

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
        onPointerDown={handlePointerDown}
        onFocus={() => setFocusFrozen(true)}
        onBlur={() => setFocusFrozen(false)}
        onClick={handleTapClick}
        style={{
          touchAction: 'none',
          width: `${COMPANION_BUTTON_SIZE_PX}px`,
          height: `${COMPANION_BUTTON_SIZE_PX}px`,
        }}
        className={`pointer-events-auto relative flex items-center justify-center select-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-accent)] overflow-visible transition-opacity ${
          isDraggingUi ? 'cursor-grabbing scale-105' : 'cursor-grab'
        } ${edgeSwipePreview ? 'opacity-55' : 'opacity-100'} ${
          motion.effectiveMode === 'plain'
            ? 'rounded-full border-2 shadow-lg border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
            : 'bg-transparent border-0 text-[var(--color-ink)] drop-shadow-md'
        }`}
      >
        {motion.effectiveMode === 'plain' ? (
          <Plus size={26} aria-hidden="true" />
        ) : (
          <div
            ref={svgHostRef}
            aria-hidden="true"
            className="w-14 h-14 pointer-events-none [&>svg]:w-full [&>svg]:h-full [&>svg]:object-contain"
            dangerouslySetInnerHTML={{ __html: svgContent }}
          />
        )}
      </button>
    </div>
  )
}
