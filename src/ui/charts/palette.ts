export interface ChartSeriesStyle {
  color: string
  softBg: string
  dash?: string
  marker: 'circle' | 'square' | 'diamond' | 'triangle'
}

/**
 * Color-blind-safe palette paired with distinct stroke dashes and point markers
 * so color is never the sole visual signal.
 */
export const CHART_SERIES_STYLES: ChartSeriesStyle[] = [
  { color: '#2563EB', softBg: 'rgba(37, 99, 235, 0.14)', marker: 'circle' },
  { color: '#EA580C', softBg: 'rgba(234, 88, 12, 0.14)', dash: '5 2', marker: 'square' },
  { color: '#0D9488', softBg: 'rgba(13, 148, 136, 0.14)', dash: '2 2', marker: 'diamond' },
  { color: '#9333EA', softBg: 'rgba(147, 51, 234, 0.14)', dash: '6 2 2 2', marker: 'triangle' },
  { color: '#DB2777', softBg: 'rgba(219, 39, 119, 0.14)', dash: '4 3', marker: 'circle' },
  { color: '#0284C7', softBg: 'rgba(2, 132, 199, 0.14)', dash: '8 2', marker: 'square' },
  { color: '#CA8A04', softBg: 'rgba(202, 138, 4, 0.14)', dash: '3 2', marker: 'diamond' },
  { color: '#DC2626', softBg: 'rgba(220, 38, 38, 0.14)', dash: '6 3 1 3', marker: 'triangle' },
  { color: '#059669', softBg: 'rgba(5, 150, 105, 0.14)', dash: '2 3', marker: 'circle' },
  { color: '#4F46E5', softBg: 'rgba(79, 70, 229, 0.14)', dash: '9 3', marker: 'square' },
]

export function getSeriesStyle(index: number): ChartSeriesStyle {
  return CHART_SERIES_STYLES[Math.abs(index) % CHART_SERIES_STYLES.length]
}

/**
 * Converts clock minutes (0..1440) onto SVG polar coordinates where 00:00 sits at top (12 o'clock)
 * and progresses clockwise over 24 hours.
 */
export function clockMinutesToAngleRad(clockMinutes: number): number {
  const norm = ((clockMinutes % 1440) + 1440) % 1440
  return (norm / 1440) * Math.PI * 2 - Math.PI / 2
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
 * Describes an SVG arc path in 24h clock space from startClockMin to endClockMin (clockwise).
 */
export function describeClockArc(
  cx: number,
  cy: number,
  radius: number,
  startMinutesAfterBoundary: number,
  endMinutesAfterBoundary: number,
  boundaryMinutes: number
): string {
  const span = Math.max(0, Math.min(1439, endMinutesAfterBoundary - startMinutesAfterBoundary))
  if (span <= 0) return ''

  const startClock = (startMinutesAfterBoundary + boundaryMinutes) % 1440
  const endClock = (startClock + span) % 1440

  const a0 = clockMinutesToAngleRad(startClock)
  const a1 = clockMinutesToAngleRad(endClock === startClock ? startClock + 1 : endClock)
  const p0 = polarPoint(cx, cy, radius, a0)
  const p1 = polarPoint(cx, cy, radius, a1)
  const largeArc = span > 720 ? 1 : 0

  return `M ${p0.x.toFixed(2)} ${p0.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArc} 1 ${p1.x.toFixed(2)} ${p1.y.toFixed(2)}`
}
