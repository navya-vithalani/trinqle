export const COLOR_SWATCHES = [
  { key: 'rose', label: 'Rose', hex: '#E11D48' },
  { key: 'coral', label: 'Coral', hex: '#F97316' },
  { key: 'amber', label: 'Amber', hex: '#D97706' },
  { key: 'gold', label: 'Gold', hex: '#EAB308' },
  { key: 'sage', label: 'Sage', hex: '#65A30D' },
  { key: 'mint', label: 'Mint', hex: '#10B981' },
  { key: 'teal', label: 'Teal', hex: '#0D9488' },
  { key: 'sky', label: 'Sky', hex: '#0284C7' },
  { key: 'cobalt', label: 'Cobalt', hex: '#2563EB' },
  { key: 'lavender', label: 'Lavender', hex: '#7C3AED' },
  { key: 'plum', label: 'Plum', hex: '#A21CAF' },
  { key: 'slate', label: 'Slate', hex: '#64748B' },
] as const

export type ColorKey = (typeof COLOR_SWATCHES)[number]['key']
export type ColorSwatch = (typeof COLOR_SWATCHES)[number]

const COLOR_SWATCH_MAP = new Map<string, ColorSwatch>(
  COLOR_SWATCHES.map((swatch) => [swatch.key, swatch])
)

export function isValidColorKey(key: unknown): key is ColorKey {
  return typeof key === 'string' && COLOR_SWATCH_MAP.has(key)
}

export function getColorSwatch(key?: string): ColorSwatch | undefined {
  if (!key) return undefined
  return COLOR_SWATCH_MAP.get(key)
}

export const DAY_RATING_LABELS: Record<1 | 2 | 3 | 4 | 5, string> = {
  1: 'Awful',
  2: 'Low',
  3: 'Okay',
  4: 'Good',
  5: 'Great',
}

/**
 * Converts a 1..5 dayRating into the 0..10 engine scale (0, 2.5, 5, 7.5, 10).
 */
export function dayRatingToEngineScore(rating?: number | null): number | null {
  if (typeof rating !== 'number' || !Number.isFinite(rating) || rating < 1 || rating > 5) {
    return null
  }
  return (rating - 1) * 2.5
}

/**
 * Converts a legacy 0..10 overallRating into a 1..5 dayRating.
 */
export function legacyRatingToDayRating(overallRating?: number | null): 1 | 2 | 3 | 4 | 5 | undefined {
  if (typeof overallRating !== 'number' || !Number.isFinite(overallRating)) {
    return undefined
  }
  const clamped = Math.min(10, Math.max(0, overallRating))
  const mapped = Math.round(clamped / 2.5) + 1
  return Math.min(5, Math.max(1, mapped)) as 1 | 2 | 3 | 4 | 5
}
