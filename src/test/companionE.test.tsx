// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  COMPANION_BUTTON_SIZE_PX,
  COMPANION_MAX_PAUSE_MS,
  COMPANION_MIN_PAUSE_MS,
  COMPANION_NAVBAR_HEIGHT_PX,
  computeCompanionSafeBounds,
  deriveCompanionMotionPhase,
  pickNextWaypoint,
  pickPauseDurationMs,
  resolveEffectiveCompanionMode,
} from '../core/capture'
import { CompanionCaptureButton } from '../ui/capture/CompanionCaptureButton'
import { QuickCaptureSheet } from '../ui/capture/QuickCaptureSheet'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function createSeededRng(seed = 42): () => number {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 0x100000000
  }
}

async function flushUi(ms = 30) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

const CompanionHarness = () => {
  const [menuOpen, setMenuOpen] = useState(false)
  const btnRef = useRef<HTMLButtonElement | null>(null)
  return (
    <div>
      <input type="text" aria-label="Sample journal field" />
      <CompanionCaptureButton
        characterId="white-cat"
        mode="roaming"
        menuOpen={menuOpen}
        buttonRef={btnRef}
        onOpenMenu={() => setMenuOpen(true)}
      />
      <QuickCaptureSheet
        isOpen={menuOpen}
        onClose={() => setMenuOpen(false)}
        returnFocusToRef={btnRef}
      />
    </div>
  )
}

describe('v2.2 Section E: Companion Capture Button & Motion Engine', () => {
  beforeEach(() => {
    vi.restoreAllMocks()
  })

  it('selects seeded waypoints strictly within the safe band and clear of the bottom navigation bar', () => {
    const bounds = computeCompanionSafeBounds(390, 844)
    expect(bounds.maxY).toBeLessThanOrEqual(844 - COMPANION_NAVBAR_HEIGHT_PX - COMPANION_BUTTON_SIZE_PX)
    expect(bounds.minX).toBeGreaterThanOrEqual(8)
    expect(bounds.maxX).toBeLessThanOrEqual(390 - COMPANION_BUTTON_SIZE_PX)

    const rng = createSeededRng(2026)
    let pt = { x: bounds.maxX, y: bounds.maxY }
    for (let i = 0; i < 60; i += 1) {
      pt = pickNextWaypoint(pt, bounds, rng)
      expect(pt.x).toBeGreaterThanOrEqual(bounds.minX)
      expect(pt.x).toBeLessThanOrEqual(bounds.maxX)
      expect(pt.y).toBeGreaterThanOrEqual(bounds.minY)
      expect(pt.y).toBeLessThanOrEqual(bounds.maxY)

      const pauseMs = pickPauseDurationMs(rng)
      expect(pauseMs).toBeGreaterThanOrEqual(COMPANION_MIN_PAUSE_MS)
      expect(pauseMs).toBeLessThanOrEqual(COMPANION_MAX_PAUSE_MS)
    }
  })

  it('handles movement state machine: freeze on touch, menu freeze, pause when hidden, and reduced motion forcing Resting', () => {
    expect(resolveEffectiveCompanionMode('roaming', true)).toBe('resting')
    expect(resolveEffectiveCompanionMode('plain', true)).toBe('plain')

    expect(
      deriveCompanionMotionPhase({
        configuredMode: 'roaming',
        prefersReducedMotion: false,
        touchFrozen: false,
        menuOpen: false,
        pageHidden: false,
      })
    ).toEqual({ effectiveMode: 'roaming', phase: 'roaming', canScheduleNextMove: true })

    expect(
      deriveCompanionMotionPhase({
        configuredMode: 'roaming',
        prefersReducedMotion: false,
        touchFrozen: true,
        menuOpen: false,
        pageHidden: false,
      })
    ).toEqual({ effectiveMode: 'roaming', phase: 'frozen_touch', canScheduleNextMove: false })

    expect(
      deriveCompanionMotionPhase({
        configuredMode: 'roaming',
        prefersReducedMotion: false,
        touchFrozen: false,
        menuOpen: true,
        pageHidden: false,
      })
    ).toEqual({ effectiveMode: 'roaming', phase: 'frozen_menu', canScheduleNextMove: false })

    expect(
      deriveCompanionMotionPhase({
        configuredMode: 'roaming',
        prefersReducedMotion: false,
        touchFrozen: false,
        menuOpen: false,
        pageHidden: true,
      })
    ).toEqual({ effectiveMode: 'roaming', phase: 'paused_hidden', canScheduleNextMove: false })

    expect(
      deriveCompanionMotionPhase({
        configuredMode: 'roaming',
        prefersReducedMotion: true,
        touchFrozen: false,
        menuOpen: false,
        pageHidden: false,
      })
    ).toEqual({ effectiveMode: 'resting', phase: 'resting', canScheduleNextMove: false })
  })

  it('opens QuickCaptureSheet from CompanionCaptureButton, hides on text focus, and restores focus on close', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response('<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="20"/></svg>', {
        status: 200,
      })
    )

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(<CompanionHarness />)
      })
      await flushUi()

      const quickCaptureBtn = container.querySelector(
        'button[aria-label="Quick capture"]'
      ) as HTMLButtonElement
      expect(quickCaptureBtn).not.toBeNull()
      expect(parseInt(quickCaptureBtn.style.width, 10)).toBeGreaterThanOrEqual(48)
      expect(parseInt(quickCaptureBtn.style.height, 10)).toBeGreaterThanOrEqual(48)

      // Open menu
      await act(async () => {
        quickCaptureBtn.click()
      })
      await flushUi()

      const menu = container.querySelector('[role="menu"]')
      expect(menu).not.toBeNull()
      const menuItems = Array.from(container.querySelectorAll('[role="menuitem"]'))
      expect(menuItems.map((el) => el.textContent)).toEqual(['Voice', 'Photo', 'Video', 'Check'])
      expect(quickCaptureBtn.getAttribute('data-motion-phase')).toBe('frozen_menu')

      // Dismiss menu and verify focus returns to Quick capture button
      const closeBtn = container.querySelector(
        'button[data-icon-id="modal_close"]'
      ) as HTMLButtonElement
      await act(async () => {
        closeBtn.click()
      })
      await flushUi()

      expect(container.querySelector('[role="menu"]')).toBeNull()
      expect(document.activeElement).toBe(
        container.querySelector('button[aria-label="Quick capture"]')
      )

      // Focusing an editable input hides the companion button cleanly
      const input = container.querySelector('input[type="text"]') as HTMLInputElement
      await act(async () => {
        input.focus()
        input.dispatchEvent(new FocusEvent('focusin', { bubbles: true }))
      })
      await flushUi()
      expect(container.querySelector('button[aria-label="Quick capture"]')).toBeNull()

      await act(async () => {
        input.blur()
        input.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
      })
      await flushUi()
      expect(container.querySelector('button[aria-label="Quick capture"]')).not.toBeNull()
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })
})
