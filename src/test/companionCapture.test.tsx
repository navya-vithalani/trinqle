// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import {
  COMPANION_BUBBLE_INITIAL_DELAY_MS,
  COMPANION_BUBBLE_MAX_INTERVAL_MS,
  COMPANION_BUBBLE_MIN_INTERVAL_MS,
  COMPANION_BUTTON_SIZE_PX,
  COMPANION_DOUBLE_TAP_WINDOW_MS,
  COMPANION_MAX_PAUSE_MS,
  COMPANION_MIN_PAUSE_MS,
  COMPANION_NAVBAR_HEIGHT_PX,
  computeCompanionDragBounds,
  computeCompanionSafeBounds,
  computeGreetingBubbleDurationMs,
  deriveCompanionMotionPhase,
  pickGreetingBubbleIntervalMs,
  pickNextWaypoint,
  pickPauseDurationMs,
  resolveEffectiveCompanionMode,
} from '../core/capture'
import * as animatorMod from '../characters/animator'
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

const CompanionHarness: React.FC<{ greetingText?: string; rng?: () => number }> = ({
  greetingText,
  rng,
}) => {
  const [menuOpen, setMenuOpen] = useState(false)
  const btnRef = useRef<HTMLButtonElement | null>(null)
  return (
    <div>
      <input type="text" aria-label="Sample journal field" />
      <CompanionCaptureButton
        characterId="white-cat"
        mode="roaming"
        greetingText={greetingText}
        rng={rng}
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

describe('Companion Capture Button & Motion Engine', () => {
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
      expect(quickCaptureBtn.getAttribute('data-character-id')).toBe('white-cat')
      expect(quickCaptureBtn.querySelector('svg')).not.toBeNull()
      expect(parseInt(quickCaptureBtn.style.width, 10)).toBeGreaterThanOrEqual(48)
      expect(parseInt(quickCaptureBtn.style.height, 10)).toBeGreaterThanOrEqual(48)

      // Single tap opens QuickCapture menu after double-tap window
      await act(async () => {
        quickCaptureBtn.click()
      })
      await flushUi(COMPANION_DOUBLE_TAP_WINDOW_MS + 40)

      const menu = container.querySelector('[role="menu"]')
      expect(menu).not.toBeNull()
      const menuItems = Array.from(container.querySelectorAll('[role="menuitem"]'))
      expect(menuItems.map((el) => el.textContent)).toEqual(['Type', 'Voice', 'Media'])
      expect(quickCaptureBtn.getAttribute('data-motion-phase')).toBe('frozen_menu')

      // Selecting Type renders a transient textbox with Back, Copy, and Discard controls
      await act(async () => {
        ;(menuItems[0] as HTMLButtonElement).click()
      })
      await flushUi()
      const quickTextarea = container.querySelector('textarea[aria-label="Quick capture text"]') as HTMLTextAreaElement
      expect(quickTextarea).not.toBeNull()
      expect(container.textContent).toContain('Transient note (not saved)')
      expect(Array.from(container.querySelectorAll('button')).some((b) => b.textContent?.includes('Copy'))).toBe(true)
      expect(Array.from(container.querySelectorAll('button')).some((b) => b.textContent?.includes('Discard'))).toBe(true)
      expect(Array.from(container.querySelectorAll('button')).some((b) => b.textContent?.includes('Back'))).toBe(true)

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
      await act(async () => {
        root.unmount()
      })
      document.body.innerHTML = ''
      container.remove()
    }
  }, 15_000)

  it('plays fun animation on double tap instead of opening capture and cycles greeting speech bubbles every 10-15s', async () => {
    vi.useFakeTimers()
    const playClipMock = vi.fn()
    vi.spyOn(animatorMod, 'initCharacterAnimator').mockReturnValue({
      playClip: playClipMock,
      handleTap: vi.fn(),
      destroy: vi.fn(),
    })

    const shortDuration = computeGreetingBubbleDurationMs('Hi!')
    const longGreeting =
      'Good evening, Naves! You have 3 days left in this chapter whenever you want a quiet reflection.'
    const longDuration = computeGreetingBubbleDurationMs(longGreeting)
    expect(shortDuration).toBeGreaterThanOrEqual(4_000)
    expect(longDuration).toBeGreaterThan(shortDuration)
    expect(longDuration).toBeLessThanOrEqual(7_500)

    const rng = createSeededRng(7)
    for (let i = 0; i < 20; i += 1) {
      const iv = pickGreetingBubbleIntervalMs(rng)
      expect(iv).toBeGreaterThanOrEqual(COMPANION_BUBBLE_MIN_INTERVAL_MS)
      expect(iv).toBeLessThanOrEqual(COMPANION_BUBBLE_MAX_INTERVAL_MS)
    }

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const steadyRng = () => 0.5 // yields 12.5s interval consistently
    try {
      await act(async () => {
        root.render(<CompanionHarness greetingText="Good evening, Naves!" rng={steadyRng} />)
      })

      const btn = container.querySelector('button[aria-label="Quick capture"]') as HTMLButtonElement
      expect(btn).not.toBeNull()

      // Double tap triggers animation and must NOT open Quick capture
      await act(async () => {
        btn.click()
        vi.advanceTimersByTime(60)
        btn.click()
      })
      await act(async () => {
        vi.advanceTimersByTime(COMPANION_DOUBLE_TAP_WINDOW_MS + 50)
      })
      expect(playClipMock).toHaveBeenCalledTimes(1)
      expect(container.querySelector('[role="menu"]')).toBeNull()

      // Speech bubble appears after initial settle delay (~1.2s) and auto-hides based on text length
      await act(async () => {
        vi.advanceTimersByTime(COMPANION_BUBBLE_INITIAL_DELAY_MS)
      })
      const bubble = container.querySelector('[data-testid="companion-greeting-bubble"]')
      expect(bubble?.textContent).toContain('Good evening, Naves!')

      const visibleMs = computeGreetingBubbleDurationMs('Good evening, Naves!')
      await act(async () => {
        vi.advanceTimersByTime(visibleMs + 10)
      })
      expect(container.querySelector('[data-testid="companion-greeting-bubble"]')).toBeNull()

      // Re-appears at the 12.5s mark (inside 10-15s window)
      const nextIntervalMs = pickGreetingBubbleIntervalMs(steadyRng)
      await act(async () => {
        vi.advanceTimersByTime(nextIntervalMs + 10)
      })
      expect(container.querySelector('[data-testid="companion-greeting-bubble"]')).not.toBeNull()
    } finally {
      vi.useRealTimers()
      await act(async () => {
        root.unmount()
      })
      document.body.innerHTML = ''
      container.remove()
    }
  }, 15_000)

  it('can be dragged anywhere inside screen drag bounds and stays pinned at saved position', async () => {
    const dragBounds = computeCompanionDragBounds(390, 844)
    expect(dragBounds.minY).toBe(64)
    expect(dragBounds.maxY).toBeGreaterThan(600)

    const onSavePosition = vi.fn()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <CompanionCaptureButton
            characterId="white-cat"
            mode="resting"
            menuOpen={false}
            savedPosition={null}
            onSavePosition={onSavePosition}
            onOpenMenu={vi.fn()}
          />
        )
      })
      await flushUi()

      const btn = container.querySelector('button[aria-label="Quick capture"]') as HTMLButtonElement
      const wrap = btn.parentElement as HTMLDivElement
      const initialTransform = wrap.style.transform

      await act(async () => {
        btn.dispatchEvent(
          new PointerEvent('pointerdown', {
            bubbles: true,
            pointerId: 1,
            pointerType: 'mouse',
            button: 0,
            clientX: 330,
            clientY: 730,
          })
        )
        window.dispatchEvent(
          new PointerEvent('pointermove', {
            pointerId: 1,
            pointerType: 'mouse',
            clientX: 130,
            clientY: 230,
          })
        )
        window.dispatchEvent(
          new PointerEvent('pointerup', {
            pointerId: 1,
            pointerType: 'mouse',
            clientX: 130,
            clientY: 230,
          })
        )
      })
      await flushUi()

      expect(wrap.style.transform).not.toBe(initialTransform)
      expect(onSavePosition).toHaveBeenCalledTimes(1)
      const saved = onSavePosition.mock.calls[0][0]
      expect(saved.xRatio).toBeLessThan(0.5)
      expect(saved.yRatio).toBeLessThan(0.5)
    } finally {
      await act(async () => {
        root.unmount()
      })
      document.body.innerHTML = ''
      container.remove()
    }
  }, 15_000)
})
