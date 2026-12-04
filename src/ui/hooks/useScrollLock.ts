import { useEffect } from 'react'

let activeLockCount = 0
let savedScrollY = 0

function lockBodyScroll(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return
  if (activeLockCount === 0) {
    savedScrollY = window.scrollY || window.pageYOffset || 0
    const bodyStyle = document.body.style
    bodyStyle.position = 'fixed'
    bodyStyle.top = `-${savedScrollY}px`
    bodyStyle.left = '0'
    bodyStyle.right = '0'
    bodyStyle.width = '100%'
    bodyStyle.overflow = 'hidden'
  }
  activeLockCount++
}

function unlockBodyScroll(): void {
  if (typeof document === 'undefined' || typeof window === 'undefined') return
  activeLockCount = Math.max(0, activeLockCount - 1)
  if (activeLockCount === 0) {
    const bodyStyle = document.body.style
    const restoreY = savedScrollY
    bodyStyle.position = ''
    bodyStyle.top = ''
    bodyStyle.left = ''
    bodyStyle.right = ''
    bodyStyle.width = ''
    bodyStyle.overflow = ''
    if (typeof window.scrollTo === 'function') {
      window.scrollTo(0, restoreY)
    }
  }
}

/**
 * Reference-counted scroll lock for overlays, modals, drawers, and full-screen sheets.
 * Safe for nested overlays and iOS Safari fixed-body scroll restoration.
 */
export function useScrollLock(locked: boolean): void {
  useEffect(() => {
    if (!locked) return
    lockBodyScroll()
    return () => {
      unlockBodyScroll()
    }
  }, [locked])
}

/** Test-only helper to inspect or reset active scroll-lock count. */
export function getActiveScrollLockCount(): number {
  return activeLockCount
}
