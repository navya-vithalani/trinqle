/**
 * Effective-dating helpers for schema items (Sections, Questions, Parts).
 *
 * Rules (PRD 5.3 & TRD 5):
 * - An item is active on date iff `validFrom <= date < validTo` (null = open).
 * - Past dates are judged against the form as it was effective on that date.
 */

export interface EffectiveInterval {
  from: string
  to?: string | null
}

export interface EffectiveDated {
  validFrom?: string | null
  validTo?: string | null
  activeIntervals?: EffectiveInterval[]
}

export function closeActiveIntervals(
  intervals: EffectiveInterval[] | undefined,
  fallbackValidFrom: string,
  endDate: string
): EffectiveInterval[] {
  const base: EffectiveInterval[] =
    intervals && intervals.length > 0
      ? intervals.map((iv) => ({ ...iv }))
      : [{ from: fallbackValidFrom, to: null }]
  let closedAny = false
  const out = base.map((iv, idx) => {
    if (!iv.to || idx === base.length - 1) {
      closedAny = true
      return { ...iv, to: endDate }
    }
    return iv
  })
  return closedAny ? out : [...out, { from: fallbackValidFrom, to: endDate }]
}

export function reopenActiveIntervals(
  intervals: EffectiveInterval[] | undefined,
  fallbackValidFrom: string,
  fallbackValidTo: string | null | undefined,
  reopenDate: string
): EffectiveInterval[] {
  const base: EffectiveInterval[] =
    intervals && intervals.length > 0
      ? intervals.map((iv) => ({ ...iv }))
      : [{ from: fallbackValidFrom, to: fallbackValidTo ?? null }]
  const last = base[base.length - 1]
  if (last && !last.to) return base
  if (last && last.to && reopenDate <= last.to) {
    return base.map((iv, idx) => (idx === base.length - 1 ? { ...iv, to: null } : iv))
  }
  return [...base, { from: reopenDate, to: null }]
}

export function isActiveOnDate(
  item: EffectiveDated,
  date: string
): boolean {
  if (Array.isArray(item.activeIntervals) && item.activeIntervals.length > 0) {
    return item.activeIntervals.some((iv) => {
      if (iv.from && iv.from > date) return false
      if (iv.to && iv.to <= date) return false
      return true
    })
  }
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
