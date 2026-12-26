import { useEffect, useState } from 'react'

export function readReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Tracks OS/browser `(prefers-reduced-motion: reduce)` dynamically across changes.
 */
export function usePrefersReducedMotion(override?: boolean): boolean {
  const [prefersReduced, setPrefersReduced] = useState<boolean>(() =>
    override !== undefined ? override : readReducedMotion()
  )

  useEffect(() => {
    if (override !== undefined) {
      setPrefersReduced(override)
      return
    }
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setPrefersReduced(mq.matches)
    setPrefersReduced(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [override])

  return prefersReduced
}
