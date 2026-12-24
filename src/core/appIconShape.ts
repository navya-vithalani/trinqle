import { TRINKET_SHAPES, type TrinketShape } from '../data/types'

const SOFT_SPHERE_THEMES = new Set([
  'cutesy-light',
  'cutesy-dark',
  'clay-light',
  'clay-dark',
  'paper-journal',
])

export const TRINKET_SHAPE_LABELS: Record<TrinketShape, string> = {
  circle: 'Circle',
  square: 'Square',
  triangle: 'Triangle',
  star: 'Star',
  hexagon: 'Hexagon',
  diamond: 'Diamond',
  blob: 'Blob',
  squircle: 'Squircle',
  scallop: 'Scallop',
  shield: 'Shield',
  leaf: 'Leaf',
  pebble: 'Pebble',
  cloud: 'Cloud',
  clover: 'Clover',
  octagon: 'Octagon',
  arch: 'Arch',
}

/**
 * Deterministic fallback shape derived from trinket ID when imported JSON omits `shape`.
 */
export function deriveDefaultTrinketShape(trinketId: string): TrinketShape {
  let hash = 2166136261
  for (let i = 0; i < trinketId.length; i++) {
    hash ^= trinketId.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  const index = Math.abs(hash) % TRINKET_SHAPES.length
  return TRINKET_SHAPES[index] ?? 'circle'
}

/**
 * Returns the app-icon tile corner radius class for Jars
 * (circular in soft/clay/journal themes, rounded-square in crisp themes).
 */
export function getAppIconShapeClass(themeId: string): 'rounded-full' | 'rounded-2xl' {
  return SOFT_SPHERE_THEMES.has(themeId) ? 'rounded-full' : 'rounded-2xl'
}
