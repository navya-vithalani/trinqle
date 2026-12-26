import { useEffect, useState } from 'react'

export interface VisualViewportMetrics {
  /** Extra height (in px) covered by virtual keyboard at the bottom of the viewport. */
  keyboardInsetPx: number
  /** Safe max modal height accounting for the visual viewport when visible. */
  maxModalHeight: string
}

/**
 * Tracks mobile virtual keyboard occlusion using `window.visualViewport` so input
 * modals can size within available height (`dvh`) without clipping footers/inputs.
 */
export function useVisualViewportInset(active = true): VisualViewportMetrics {
  const [metrics, setMetrics] = useState<VisualViewportMetrics>({
    keyboardInsetPx: 0,
    maxModalHeight: '92dvh',
  })

  useEffect(() => {
    if (!active || typeof window === 'undefined' || !window.visualViewport) {
      setMetrics({ keyboardInsetPx: 0, maxModalHeight: '92dvh' })
      return
    }

    const vv = window.visualViewport
    const update = () => {
      const layoutHeight = window.innerHeight || vv.height
      const covered = Math.max(0, Math.round(layoutHeight - (vv.height + vv.offsetTop)))
      const keyboardInsetPx = covered > 80 ? covered : 0
      const maxModalHeight =
        keyboardInsetPx > 0
          ? `${Math.max(240, Math.floor(vv.height - 16))}px`
          : '92dvh'
      setMetrics((prev) =>
        prev.keyboardInsetPx === keyboardInsetPx && prev.maxModalHeight === maxModalHeight
          ? prev
          : { keyboardInsetPx, maxModalHeight }
      )
    }

    update()
    vv.addEventListener('resize', update)
    vv.addEventListener('scroll', update)
    return () => {
      vv.removeEventListener('resize', update)
      vv.removeEventListener('scroll', update)
    }
  }, [active])

  return metrics
}
