import type { ScaleDisplayType } from '../data/types'

export interface TriangleStepSpec {
  level: 1 | 2 | 3 | 4 | 5 | 6 | 7
  label: string
  fill: string
  fillDark: string
  ink: string
  inkDark: string
}

/**
 * 7-step graded Triangles scale specification:
 * - Outward fills from neutral center (4)
 * - Graded soft red (left 1..3), neutral sand (4), soft green (right 5..7)
 * - Darker muted fills available for Midnight / dark themes
 */
export const TRIANGLE_STEPS: readonly TriangleStepSpec[] = [
  { level: 1, label: 'Very low', fill: '#EE9A8F', fillDark: '#8F4D46', ink: '#7A2A22', inkDark: '#FDE8E5' },
  { level: 2, label: 'Low', fill: '#F3B3A9', fillDark: '#7C4D46', ink: '#7A2A22', inkDark: '#FDE8E5' },
  { level: 3, label: 'Slightly low', fill: '#F8CFC8', fillDark: '#6A4C48', ink: '#7A2A22', inkDark: '#FDE8E5' },
  { level: 4, label: 'Neutral', fill: '#D8D3C7', fillDark: '#55524B', ink: '#4A4842', inkDark: '#EFECE6' },
  { level: 5, label: 'Slightly high', fill: '#D6E7BE', fillDark: '#4D5F3D', ink: '#2F5614', inkDark: '#EBF5DF' },
  { level: 6, label: 'High', fill: '#BFDB9C', fillDark: '#4F6D36', ink: '#2F5614', inkDark: '#EBF5DF' },
  { level: 7, label: 'Very high', fill: '#A5CB84', fillDark: '#517A2F', ink: '#2F5614', inkDark: '#EBF5DF' },
]

export function triangleLevelToScore(level: number): number {
  const clamped = Math.max(1, Math.min(7, Math.round(level)))
  return Number((((clamped - 1) / 6) * 10).toFixed(2))
}

export function scoreToTriangleLevel(score: number | undefined): number | undefined {
  if (score === undefined || score === null || !Number.isFinite(score)) return undefined
  const clamped = Math.max(0, Math.min(10, score))
  return Math.max(1, Math.min(7, Math.round((clamped / 10) * 6) + 1))
}

export function normalizeScaleDisplay(display: string | undefined): ScaleDisplayType {
  if (display === 'triangles' || display === 'faces') return 'triangles'
  if (display === 'stars' || display === 'blocks' || display === 'slider') return display
  return 'slider'
}
