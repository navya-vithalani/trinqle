// @vitest-environment jsdom
import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  getActiveBackLayerCount,
  pushBackLayer,
  removeBackLayerFromUi,
  resetBackStackForTests,
} from '../ui/hooks/backStack'

describe('Feature 4 (paired with Feature 1): Layer history & back stack', () => {
  beforeEach(() => {
    resetBackStackForTests()
    window.history.replaceState(null, '', '/')
  })

  it('pushes history entries on open and removes cleanly from UI without double-closing', () => {
    const onCloseA = vi.fn()
    const seqA = pushBackLayer({ id: 'modal-a', blockBack: false, onClose: onCloseA })
    expect(getActiveBackLayerCount()).toBe(1)

    removeBackLayerFromUi('modal-a', seqA)
    expect(getActiveBackLayerCount()).toBe(0)
    expect(onCloseA).not.toHaveBeenCalled()
  })

  it('closes only the top nested layer on popstate and ignores stale pre-reload states', () => {
    const onCloseBottom = vi.fn()
    const onCloseTop = vi.fn()

    const seqBottom = pushBackLayer({ id: 'bottom', blockBack: false, onClose: onCloseBottom })
    pushBackLayer({ id: 'top', blockBack: false, onClose: onCloseTop })
    expect(getActiveBackLayerCount()).toBe(2)

    // Popping back from 'top' to 'bottom' closes only 'top'
    const bottomState = { trinqleSessionId: (window.history.state as { trinqleSessionId: string }).trinqleSessionId, trinqleSeq: seqBottom }
    window.dispatchEvent(new PopStateEvent('popstate', { state: bottomState }))

    expect(onCloseTop).toHaveBeenCalledTimes(1)
    expect(onCloseBottom).not.toHaveBeenCalled()
    expect(getActiveBackLayerCount()).toBe(1)

    // Stale entry with unknown session ID pops remaining layer when stack has open entry
    window.dispatchEvent(new PopStateEvent('popstate', { state: { trinqleSessionId: 'stale', trinqleSeq: 99 } }))
    expect(onCloseBottom).toHaveBeenCalledTimes(1)
    expect(getActiveBackLayerCount()).toBe(0)

    // Further stale popstate events when stack is empty do nothing
    window.dispatchEvent(new PopStateEvent('popstate', { state: { trinqleSessionId: 'stale', trinqleSeq: 1 } }))
    expect(onCloseBottom).toHaveBeenCalledTimes(1)
  })

  it('blocks Back navigation on lock screens (blockBack: true)', () => {
    const onCloseLock = vi.fn()
    pushBackLayer({ id: 'pin-lock', blockBack: true, onClose: onCloseLock })
    expect(getActiveBackLayerCount()).toBe(1)

    window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
    expect(onCloseLock).not.toHaveBeenCalled()
    expect(getActiveBackLayerCount()).toBe(1)
  })

  it('re-registers a guarded layer when onClose keeps the UI open', async () => {
    let stillOpen = true
    const onCloseGuarded = vi.fn(() => {
      // Simulates opening "Discard changes?" while keeping form open
    })
    pushBackLayer({
      id: 'guarded-editor',
      blockBack: false,
      isStillOpen: () => stillOpen,
      onClose: onCloseGuarded,
    })

    window.dispatchEvent(new PopStateEvent('popstate', { state: null }))
    expect(onCloseGuarded).toHaveBeenCalledTimes(1)

    await new Promise((r) => setTimeout(r, 15))
    expect(getActiveBackLayerCount()).toBe(1)

    stillOpen = false
    removeBackLayerFromUi('guarded-editor')
    expect(getActiveBackLayerCount()).toBe(0)
  })
})
