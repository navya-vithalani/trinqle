import { App as CapacitorApp } from '@capacitor/app'
import { isNativePlatform } from '../../core/native/platform'

export interface BackLayerEntry {
  id: string
  seq: number
  blockBack: boolean
  onClose: () => void
  isStillOpen?: () => boolean
}

const SESSION_ID = `trinqle_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
let nextSeq = 1
const stack: BackLayerEntry[] = []
let pendingUiBackPops = 0
let queuedBackSteps = 0
let backFlushScheduled = false
let listenerInstalled = false
let nativeBackListenerInstalled = false
let rootBackHandler: (() => void) | null = null

function scheduleUiHistoryBack(steps = 1): void {
  if (typeof window === 'undefined' || (!window.history?.go && !window.history?.back)) return
  queuedBackSteps += steps
  if (backFlushScheduled) return
  backFlushScheduled = true
  queueMicrotask(() => {
    backFlushScheduled = false
    const toPop = queuedBackSteps
    queuedBackSteps = 0
    if (toPop <= 0) return
    pendingUiBackPops += 1
    try {
      if (toPop > 1 && typeof window.history.go === 'function') {
        window.history.go(-toPop)
      } else {
        window.history.back()
      }
    } catch {
      pendingUiBackPops = Math.max(0, pendingUiBackPops - 1)
    }
  })
}

function getCurrentHistorySeq(): number {
  if (typeof window === 'undefined' || !window.history) return 0
  const st = window.history.state as { trinqleSessionId?: string; trinqleSeq?: number } | null
  if (st && st.trinqleSessionId === SESSION_ID && typeof st.trinqleSeq === 'number') {
    return st.trinqleSeq
  }
  return 0
}

function pushHistoryMarker(seq: number): void {
  if (typeof window === 'undefined' || !window.history?.pushState) return
  try {
    window.history.pushState(
      { trinqleSessionId: SESSION_ID, trinqleSeq: seq },
      '',
      window.location.href
    )
  } catch {
    // Ignore history API errors in restricted environments
  }
}

function handlePopState(event: PopStateEvent): void {
  if (pendingUiBackPops > 0) {
    pendingUiBackPops--
    return
  }

  if (stack.length === 0) return

  const st = event.state as { trinqleSessionId?: string; trinqleSeq?: number } | null
  const targetSeq =
    st && st.trinqleSessionId === SESSION_ID && typeof st.trinqleSeq === 'number'
      ? st.trinqleSeq
      : 0

  const top = stack[stack.length - 1]
  if (!top || top.seq <= targetSeq) {
    return
  }

  if (top.blockBack) {
    pushHistoryMarker(top.seq)
    return
  }

  // Remove from stack first so React's cleanup doesn't call history.back() a second time
  stack.pop()
  try {
    top.onClose()
  } finally {
    if (top.isStillOpen) {
      setTimeout(() => {
        if (top.isStillOpen?.() && !stack.some((item) => item.id === top.id)) {
          const newSeq = pushBackLayer({
            id: top.id,
            blockBack: top.blockBack,
            onClose: top.onClose,
            isStillOpen: top.isStillOpen,
          })
          top.seq = newSeq
        }
      }, 0)
    }
  }
}

function ensurePopStateListener(): void {
  if (listenerInstalled || typeof window === 'undefined') return
  listenerInstalled = true
  window.addEventListener('popstate', handlePopState)
}

export function registerRootBackHandler(handler: (() => void) | null): void {
  rootBackHandler = handler
}

export function ensureNativeBackButtonListener(): () => void {
  if (nativeBackListenerInstalled || !isNativePlatform()) {
    return () => {}
  }
  nativeBackListenerInstalled = true
  const handlePromise = CapacitorApp.addListener('backButton', () => {
    if (stack.length > 0) {
      const top = stack[stack.length - 1]
      if (top.blockBack) return
      top.onClose()
      return
    }
    rootBackHandler?.()
  })

  return () => {
    nativeBackListenerInstalled = false
    void handlePromise.then((h) => h.remove()).catch(() => {})
  }
}

export function pushBackLayer(entry: Omit<BackLayerEntry, 'seq'>): number {
  ensurePopStateListener()
  const seq = nextSeq++
  stack.push({ ...entry, seq })
  pushHistoryMarker(seq)
  return seq
}

export function updateBackLayerCallback(
  id: string,
  seq: number,
  onClose: () => void,
  blockBack: boolean
): void {
  const existing =
    stack.find((item) => item.id === id && item.seq === seq) ??
    stack.find((item) => item.id === id)
  if (existing) {
    existing.onClose = onClose
    existing.blockBack = blockBack
  }
}

/**
 * Re-pushes a layer if a browser popstate popped it while an unsaved-draft guard kept the UI open.
 */
export function ensureLayerRegistered(
  id: string,
  currentSeq: number | null,
  onClose: () => void,
  blockBack: boolean
): number {
  if (currentSeq !== null) {
    const existing = stack.find((item) => item.id === id && item.seq === currentSeq)
    if (existing) {
      existing.onClose = onClose
      existing.blockBack = blockBack
      return currentSeq
    }
  }
  return pushBackLayer({ id, onClose, blockBack })
}

export function removeBackLayerFromUi(id: string, _seq?: number): void {
  const idx = stack.findIndex((item) => item.id === id)
  if (idx === -1) {
    // Already popped by browser popstate
    return
  }
  const entry = stack[idx]
  stack.splice(idx, 1)

  if (
    typeof window !== 'undefined' &&
    typeof window.history?.back === 'function' &&
    getCurrentHistorySeq() === entry.seq
  ) {
    scheduleUiHistoryBack(1)
  }
}

export function getActiveBackLayerCount(): number {
  return stack.length
}

/** Test-only reset helper */
export function resetBackStackForTests(): void {
  stack.length = 0
  pendingUiBackPops = 0
  queuedBackSteps = 0
  backFlushScheduled = false
  rootBackHandler = null
}
