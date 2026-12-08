import type { CompanionMode } from '../settings'

export const COMPANION_BUTTON_SIZE_PX = 56
export const COMPANION_NAVBAR_HEIGHT_PX = 64
export const COMPANION_SHELL_MAX_WIDTH_PX = 440
export const COMPANION_MIN_PAUSE_MS = 4_000
export const COMPANION_MAX_PAUSE_MS = 10_000
export const COMPANION_TRANSITION_MS = 2_400

export interface CompanionPoint {
  x: number
  y: number
}

export interface CompanionSafeBounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export type CompanionMotionPhase =
  | 'resting'
  | 'roaming'
  | 'frozen_touch'
  | 'frozen_menu'
  | 'paused_hidden'

export interface CompanionMotionState {
  phase: CompanionMotionPhase
  position: CompanionPoint
  effectiveMode: CompanionMode
}

export interface CompanionMotionInput {
  configuredMode: CompanionMode
  prefersReducedMotion: boolean
  touchFrozen: boolean
  menuOpen: boolean
  pageHidden: boolean
}

/**
 * Resolves the effective companion mode: Reduced Motion forces 'resting' instead of 'roaming',
 * while preserving an explicit 'plain' button choice.
 */
export function resolveEffectiveCompanionMode(
  configuredMode: CompanionMode,
  prefersReducedMotion: boolean
): CompanionMode {
  if (prefersReducedMotion && configuredMode === 'roaming') {
    return 'resting'
  }
  return configuredMode
}

/**
 * Computes safe screen coordinates inside the max-440px phone shell, keeping a band
 * along the bottom and lower side edges strictly above the bottom navigation bar.
 */
export function computeCompanionSafeBounds(
  viewportWidth: number,
  viewportHeight: number,
  buttonSize = COMPANION_BUTTON_SIZE_PX,
  navBarHeight = COMPANION_NAVBAR_HEIGHT_PX,
  bottomInset = 0
): CompanionSafeBounds {
  const safeWidth = Math.max(buttonSize + 24, viewportWidth)
  const safeHeight = Math.max(navBarHeight + buttonSize + 40, viewportHeight)
  const shellWidth = Math.min(safeWidth, COMPANION_SHELL_MAX_WIDTH_PX)
  const shellLeft = (safeWidth - shellWidth) / 2
  const edgePad = 12

  const minX = Math.round(shellLeft + edgePad)
  const maxX = Math.max(minX, Math.round(shellLeft + shellWidth - buttonSize - edgePad))

  const clearBottomGap = 12
  const maxY = Math.max(
    80,
    Math.round(safeHeight - navBarHeight - bottomInset - clearBottomGap - buttonSize)
  )
  const bandHeight = Math.min(180, Math.max(64, Math.floor(safeHeight * 0.24)))
  const minY = Math.max(72, maxY - bandHeight)

  return {
    minX,
    maxX,
    minY: Math.min(minY, maxY),
    maxY,
  }
}

/**
 * Anchored bottom-right corner inside the safe band (used for Resting & Plain button modes).
 */
export function getRestingCompanionPosition(bounds: CompanionSafeBounds): CompanionPoint {
  return {
    x: bounds.maxX,
    y: bounds.maxY,
  }
}

/**
 * Picks a new waypoint strictly inside the safe band, favouring side edges and bottom strip
 * so the companion stays out of the center reading area and never crosses the navigation bar.
 */
export function pickNextWaypoint(
  current: CompanionPoint,
  bounds: CompanionSafeBounds,
  rng: () => number = Math.random
): CompanionPoint {
  const spanX = Math.max(0, bounds.maxX - bounds.minX)
  const spanY = Math.max(0, bounds.maxY - bounds.minY)
  if (spanX === 0 && spanY === 0) {
    return { x: bounds.minX, y: bounds.minY }
  }

  let bestCandidate: CompanionPoint = {
    x: bounds.minX,
    y: bounds.maxY,
  }

  // Pick among edge-hugging anchors (bottom strip or left/right side margins)
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const zoneRoll = rng()
    let x: number
    let y: number

    if (zoneRoll < 0.45) {
      // Bottom strip right above the navbar
      x = Math.round(bounds.minX + rng() * spanX)
      const bottomBandSpan = Math.min(28, spanY)
      y = Math.round(bounds.maxY - rng() * bottomBandSpan)
    } else if (zoneRoll < 0.725) {
      // Left edge safe band
      const sideJitter = Math.min(20, spanX)
      x = Math.round(bounds.minX + rng() * sideJitter)
      y = Math.round(bounds.minY + rng() * spanY)
    } else {
      // Right edge safe band
      const sideJitter = Math.min(20, spanX)
      x = Math.round(bounds.maxX - rng() * sideJitter)
      y = Math.round(bounds.minY + rng() * spanY)
    }

    const clamped = {
      x: Math.min(bounds.maxX, Math.max(bounds.minX, x)),
      y: Math.min(bounds.maxY, Math.max(bounds.minY, y)),
    }

    bestCandidate = clamped
    const dx = clamped.x - current.x
    const dy = clamped.y - current.y
    if (Math.hypot(dx, dy) >= 24) {
      return clamped
    }
  }

  return bestCandidate
}

/**
 * Picks a calm pause interval between 4 and 10 seconds before the next step.
 */
export function pickPauseDurationMs(rng: () => number = Math.random): number {
  const span = COMPANION_MAX_PAUSE_MS - COMPANION_MIN_PAUSE_MS
  return COMPANION_MIN_PAUSE_MS + Math.floor(Math.max(0, Math.min(0.9999, rng())) * (span + 1))
}

/**
 * Pure movement state machine reducer:
 * freezes on touch, freezes while menu is open, pauses when page is hidden,
 * and clamps/snaps to resting corner when Resting, Plain, or Reduced Motion applies.
 */
export function deriveCompanionMotionPhase(input: CompanionMotionInput): {
  effectiveMode: CompanionMode
  phase: CompanionMotionPhase
  canScheduleNextMove: boolean
} {
  const effectiveMode = resolveEffectiveCompanionMode(
    input.configuredMode,
    input.prefersReducedMotion
  )

  if (effectiveMode !== 'roaming') {
    return {
      effectiveMode,
      phase: 'resting',
      canScheduleNextMove: false,
    }
  }
  if (input.menuOpen) {
    return {
      effectiveMode,
      phase: 'frozen_menu',
      canScheduleNextMove: false,
    }
  }
  if (input.touchFrozen) {
    return {
      effectiveMode,
      phase: 'frozen_touch',
      canScheduleNextMove: false,
    }
  }
  if (input.pageHidden) {
    return {
      effectiveMode,
      phase: 'paused_hidden',
      canScheduleNextMove: false,
    }
  }

  return {
    effectiveMode,
    phase: 'roaming',
    canScheduleNextMove: true,
  }
}

export function isEditableFocusActive(): boolean {
  if (typeof document === 'undefined') return false
  const active = document.activeElement
  if (!active) return false
  const tag = active.tagName.toLowerCase()
  if (tag === 'textarea' || tag === 'select') return true
  if (tag === 'input') {
    const type = (active as HTMLInputElement).type?.toLowerCase() || 'text'
    return !['button', 'checkbox', 'radio', 'submit', 'reset', 'range', 'file', 'hidden'].includes(type)
  }
  return (active as HTMLElement).isContentEditable === true
}
