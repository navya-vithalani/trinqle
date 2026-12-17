export interface RadialPoint {
  x: number
  y: number
}

export interface RadialRingLayout {
  center: RadialPoint
  items: RadialPoint[]
}

/**
 * Computes single-ring radial coordinates centered around `X` so that all
 * spheres (3 fixed actions + up to 3 pinned trinkets) stay strictly inside the
 * viewport with zero button overlap from any screen corner or edge.
 */
export function computeQuickCaptureRadialLayout(params: {
  anchorX: number
  anchorY: number
  viewportW: number
  viewportH: number
  itemCount: number
}): RadialRingLayout {
  const { anchorX, anchorY, viewportW, viewportH, itemCount } = params

  if (itemCount <= 3) {
    const centerX = Math.max(36, Math.min(viewportW - 36, Math.round(anchorX)))
    const centerY = Math.max(36, Math.min(viewportH - 80, Math.round(anchorY)))
    const fanDown = centerY < 160
    const nearLeft = centerX < 136
    const nearRight = centerX > viewportW - 136
    const r = nearLeft || nearRight ? 100 : 96
    const angles = fanDown
      ? nearLeft
        ? [0, 45, 90]
        : nearRight
          ? [180, 135, 90]
          : [145, 90, 35]
      : nearLeft
        ? [0, -45, -90]
        : nearRight
          ? [-180, -135, -90]
          : [-145, -90, -35]
    return {
      center: { x: centerX, y: centerY },
      items: angles.slice(0, itemCount).map((deg) => ({
        x: Math.max(38, Math.min(viewportW - 38, Math.round(centerX + Math.cos((deg * Math.PI) / 180) * r))),
        y: Math.max(38, Math.min(viewportH - 80, Math.round(centerY + Math.sin((deg * Math.PI) / 180) * r))),
      })),
    }
  }

  // Single circle for 4-6 spheres: nudge center smoothly away from edges so all
  // ring points fit on screen cleanly without overlap.
  const radius = Math.min(108, Math.max(82, Math.floor(Math.min(viewportW, viewportH) * 0.27)))
  const sphereMarginX = Math.min(viewportW / 2 - 4, radius + 34)
  const sphereMarginTop = Math.min(viewportH / 2 - 4, radius + 34)
  const sphereMarginBottom = Math.min(viewportH - sphereMarginTop - 4, radius + 92)

  const centerX = Math.round(
    Math.max(sphereMarginX, Math.min(viewportW - sphereMarginX, anchorX))
  )
  const centerY = Math.round(
    Math.max(sphereMarginTop, Math.min(viewportH - sphereMarginBottom, anchorY))
  )

  const stepDeg = 360 / itemCount
  const items: RadialPoint[] = []
  for (let i = 0; i < itemCount; i += 1) {
    const rad = ((-90 + i * stepDeg) * Math.PI) / 180
    items.push({
      x: Math.max(32, Math.min(viewportW - 32, Math.round(centerX + Math.cos(rad) * radius))),
      y: Math.max(32, Math.min(viewportH - 74, Math.round(centerY + Math.sin(rad) * radius))),
    })
  }
  return { center: { x: centerX, y: centerY }, items }
}
