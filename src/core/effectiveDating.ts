/**
 * Effective-dating helpers for schema items (Sections, Questions, Parts).
 *
 * Rules (PRD 5.3 & TRD 5):
 * - An item is active on date iff `validFrom <= date < validTo` (null = open).
 * - Past dates are judged against the form as it was effective on that date.
 */

export interface EffectiveDated {
  validFrom?: string | null
  validTo?: string | null
}

export function isActiveOnDate(
  item: EffectiveDated,
  date: string
): boolean {
  if (item.validFrom && item.validFrom > date) {
    return false
  }
  if (item.validTo && item.validTo <= date) {
    return false
  }
  return true
}

export function filterActiveItems<T extends EffectiveDated>(
  items: T[],
  date: string
): T[] {
  return items.filter((item) => isActiveOnDate(item, date))
}

/**
 * Follows `mergedInto` pointers (with cycle safety) so Insights & historical analytics
 * seamlessly aggregate merged items even in closed chapters whose rows stay immutable.
 */
export function resolveCanonicalItemId(
  itemId: string,
  itemsById: Pick<Map<string, { mergedInto?: string }>, 'get'>
): string {
  let current = itemId
  const seen = new Set<string>()
  while (!seen.has(current)) {
    seen.add(current)
    const next = itemsById.get(current)?.mergedInto
    if (!next || next === current) break
    current = next
  }
  return current
}
