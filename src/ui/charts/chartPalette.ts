/**
 * Theme-token-safe chart color helpers & polar-clock geometry utilities.
 * Uses only CSS custom properties / color-mix so all themes & color-guard checks pass cleanly.
 */

export const SERIES_CSS_COLORS: readonly string[] = [
  'var(--color-accent)',
  'var(--color-success)',
  'var(--color-warn)',
  'var(--color-danger)',
  'color-mix(in srgb, var(--color-accent) 60%, var(--color-success))',
  'color-mix(in srgb, var(--color-warn) 65%, var(--color-danger))',
  'color-mix(in srgb, var(--color-accent) 55%, var(--color-ink))',
  'color-mix(in srgb, var(--color-success) 65%, var(--color-warn))',
]

export function getSeriesCssColor(colorIndex: number): string {
  const safeIdx = ((Math.floor(colorIndex) % SERIES_CSS_COLORS.length) + SERIES_CSS_COLORS.length) % SERIES_CSS_COLORS.length
  return SERIES_CSS_COLORS[safeIdx]
}

export function clockMinutesToAngleRad(clockMinutes: number): number {
  const norm = ((clockMinutes % 1440) + 1440) % 1440
  return (norm / 1440) * 2 * Math.PI - Math.PI / 2
}

export function polarPoint(
  cx: number,
  cy: number,
  radius: number,
  angleRad: number
): { x: number; y: number } {
  return {
    x: cx + radius * Math.cos(angleRad),
    y: cy + radius * Math.sin(angleRad),
  }
}

/**
 * Builds an SVG arc path for `[startOffsetMin, endOffsetMin]` (minutes relative to `boundaryMinutes`).
 */
export function describeClockArc(
  cx: number,
  cy: number,
  radius: number,
  startOffsetMin: number,
  endOffsetMin: number,
  boundaryMinutes: number
): string {
  const span = Math.max(0, Math.min(1439, endOffsetMin - startOffsetMin))
  if (span <= 0) return ''
  const absStart = boundaryMinutes + startOffsetMin
  const absEnd = absStart + Math.max(10, span)
  const startAngle = clockMinutesToAngleRad(absStart)
  const endAngle = clockMinutesToAngleRad(absEnd)
  const p1 = polarPoint(cx, cy, radius, startAngle)
  const p2 = polarPoint(cx, cy, radius, endAngle)
  const largeArc = absEnd - absStart > 720 ? 1 : 0
  return `M ${p1.x.toFixed(2)} ${p1.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${p2.x.toFixed(2)} ${p2.y.toFixed(2)}`
}
