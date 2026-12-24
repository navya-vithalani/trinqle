import { COLOR_SWATCHES, type ColorKey } from './colors'
import { QUESTION_ICON_OPTIONS } from './questionIcons'
import { TRINKET_SHAPES, type TrinketShape } from '../data/types'

function pickRandomFromPool<T>(pool: readonly T[]): T {
  const idx = Math.floor(Math.random() * pool.length)
  return pool[idx] ?? pool[0]
}

/**
 * Picks a random Lucide icon ID from the curated Studio registry,
 * preferring icons not already present in `avoidIcons`.
 */
export function pickRandomStudioIcon(
  avoidIcons?: Iterable<string>,
  lastPicked?: string
): string {
  const avoidSet = new Set(avoidIcons ?? [])
  if (lastPicked) avoidSet.add(lastPicked)

  const unused = QUESTION_ICON_OPTIONS.map((o) => o.id).filter((id) => !avoidSet.has(id))
  if (unused.length > 0) return pickRandomFromPool(unused)

  const notLast = QUESTION_ICON_OPTIONS.map((o) => o.id).filter((id) => id !== lastPicked)
  if (notLast.length > 0) return pickRandomFromPool(notLast)

  return QUESTION_ICON_OPTIONS[0]?.id ?? 'Sparkles'
}

/**
 * Picks a random palette ColorKey for a new jar, strongly preferring
 * palette colours not currently used by active jars and never repeating `lastPicked`.
 */
export function pickRandomJarColor(
  usedColors?: Iterable<ColorKey>,
  lastPicked?: ColorKey
): ColorKey {
  const usedSet = new Set(usedColors ?? [])
  if (lastPicked) usedSet.add(lastPicked)

  const unused = COLOR_SWATCHES.map((c) => c.key).filter((k) => !usedSet.has(k))
  if (unused.length > 0) return pickRandomFromPool(unused)

  const notLast = COLOR_SWATCHES.map((c) => c.key).filter((k) => k !== lastPicked)
  if (notLast.length > 0) return pickRandomFromPool(notLast)

  return COLOR_SWATCHES[0]?.key ?? 'amber'
}

/**
 * Picks a random shape from the 16+ TRINKET_SHAPES registry,
 * preferring shapes not yet used in the jar and never repeating `lastPicked`.
 */
export function pickRandomTrinketShape(
  usedShapes?: Iterable<TrinketShape>,
  lastPicked?: TrinketShape
): TrinketShape {
  const usedSet = new Set(usedShapes ?? [])
  if (lastPicked) usedSet.add(lastPicked)

  const unused = TRINKET_SHAPES.filter((s) => !usedSet.has(s))
  if (unused.length > 0) return pickRandomFromPool(unused)

  const notLast = TRINKET_SHAPES.filter((s) => s !== lastPicked)
  if (notLast.length > 0) return pickRandomFromPool(notLast)

  return TRINKET_SHAPES[0] ?? 'circle'
}
