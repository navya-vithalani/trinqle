const STUDIO_KEY_RE = /^[A-Za-z0-9_-]{1,40}$/

export function isValidStudioKey(k: string | undefined | null): k is string {
  return typeof k === 'string' && STUDIO_KEY_RE.test(k)
}

export function slugifyStudioKey(
  raw: string,
  fallbackPrefix: string,
  used: Set<string>,
  stripDoubleUnderscore = false
): string {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  const sanitized = stripDoubleUnderscore ? cleaned.replace(/_{2,}/g, '-') : cleaned
  const base = sanitized.slice(0, 34) || fallbackPrefix
  let cand = base
  let n = 2
  while (used.has(cand)) {
    const suffix = `-${n}`
    cand = `${base.slice(0, 40 - suffix.length)}${suffix}`
    n++
  }
  used.add(cand)
  return cand
}
