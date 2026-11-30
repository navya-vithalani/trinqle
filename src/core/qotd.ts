import rawPromptBank from '../content/qotd_prompts.json'

export interface QotdPrompt {
  text: string
  theme: string
}

export interface QotdPromptBank {
  formatVersion: number
  prompts: QotdPrompt[]
}

export interface QotdThemeOption {
  id: string
  label: string
  count: number
}

const THEME_SLUG_RE = /^[a-z0-9-]{1,24}$/

/**
 * Formats a theme slug into a human label: first letter capitalised, hyphens turned into spaces.
 */
export function formatQotdThemeLabel(theme: string): string {
  const spaced = theme.replace(/-/g, ' ').trim()
  if (!spaced) return ''
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

/**
 * Validates any raw JSON object against Appendix A (QOTD prompt file schema).
 */
export function validateQotdPromptBank(raw: unknown): { valid: boolean; errors: string[] } {
  const errors: string[] = []
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, errors: ['Root must be an object'] }
  }
  const obj = raw as Record<string, unknown>
  for (const key of Object.keys(obj)) {
    if (key !== 'formatVersion' && key !== 'prompts') {
      errors.push(`Unknown top-level field: ${key}`)
    }
  }
  if (obj.formatVersion !== 1) {
    errors.push('formatVersion must be the integer 1')
  }
  if (!Array.isArray(obj.prompts) || obj.prompts.length === 0) {
    errors.push('prompts must be a non-empty array')
    return { valid: false, errors }
  }

  const seenTexts = new Set<string>()
  const themeCounts = new Map<string, number>()

  obj.prompts.forEach((item, idx) => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) {
      errors.push(`prompts[${idx}] must be an object`)
      return
    }
    const rec = item as Record<string, unknown>
    for (const k of Object.keys(rec)) {
      if (k !== 'text' && k !== 'theme') {
        errors.push(`prompts[${idx}] contains unknown field: ${k}`)
      }
    }
    if (typeof rec.text !== 'string') {
      errors.push(`prompts[${idx}].text must be a string`)
    } else {
      const trimmed = rec.text.trim()
      if (trimmed.length < 1 || trimmed.length > 200) {
        errors.push(`prompts[${idx}].text length must be 1..200 chars`)
      }
      const lower = trimmed.toLowerCase()
      if (seenTexts.has(lower)) {
        errors.push(`Duplicate prompt text (case-insensitive) at prompts[${idx}]`)
      }
      seenTexts.add(lower)
    }

    if (typeof rec.theme !== 'string' || !THEME_SLUG_RE.test(rec.theme)) {
      errors.push(`prompts[${idx}].theme must match /^[a-z0-9-]{1,24}$/`)
    } else {
      themeCounts.set(rec.theme, (themeCounts.get(rec.theme) ?? 0) + 1)
    }
  })

  for (const [theme, count] of themeCounts.entries()) {
    if (count < 5) {
      errors.push(`Theme "${theme}" has only ${count} prompts (minimum 5 required)`)
    }
  }

  return { valid: errors.length === 0, errors }
}

export function getDefaultQotdBank(): QotdPromptBank {
  return rawPromptBank as QotdPromptBank
}

/**
 * Lists distinct themes straight from the prompt bank (never hardcoded).
 */
export function listQotdThemes(bank: QotdPromptBank = getDefaultQotdBank()): QotdThemeOption[] {
  const counts = new Map<string, number>()
  for (const p of bank.prompts) {
    counts.set(p.theme, (counts.get(p.theme) ?? 0) + 1)
  }
  return Array.from(counts.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([id, count]) => ({
      id,
      label: formatQotdThemeLabel(id),
      count,
    }))
}

/**
 * Filters bank prompts by selected theme slugs; ignores stale/unknown themes and falls back
 * to the entire bank if nothing valid is selected.
 */
export function getFilteredPromptPool(
  selectedThemes: string[],
  bank: QotdPromptBank = getDefaultQotdBank()
): QotdPrompt[] {
  const validIds = new Set(bank.prompts.map((p) => p.theme))
  const chosen = new Set(selectedThemes.filter((t) => validIds.has(t)))
  if (chosen.size === 0) return bank.prompts
  return bank.prompts.filter((p) => chosen.has(p.theme))
}

function stableHash32(input: string): number {
  let hash = 2166136261
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

/**
 * Deterministically selects a QOTD prompt for `(date, rerollCount)` from the selected themes,
 * avoiding prompts already used elsewhere in the current chapter unless the pool is exhausted.
 */
export function pickPromptForDate(params: {
  date: string
  rerollCount: number
  selectedThemes: string[]
  chapterUsedTexts?: Set<string> | string[]
  bank?: QotdPromptBank
}): QotdPrompt {
  const bank = params.bank ?? getDefaultQotdBank()
  const pool = getFilteredPromptPool(params.selectedThemes, bank)
  const usedLower = new Set(
    Array.from(params.chapterUsedTexts ?? []).map((t) => t.trim().toLowerCase())
  )

  const unused = pool.filter((p) => !usedLower.has(p.text.trim().toLowerCase()))
  const candidates = unused.length > 0 ? unused : pool

  if (candidates.length === 1) return candidates[0]

  // When rerolling on the same date, step deterministically from date seed + reroll offset
  // using a coprime stride so consecutive rerolls never repeat until exhausting all candidates.
  const baseIdx = stableHash32(`qotd|${params.date}|pool:${candidates.length}`) % candidates.length
  const step = Math.max(1, (stableHash32(`stride|${params.date}`) % Math.max(1, candidates.length - 1)) || 1)
  // Ensure gcd(step, len) === 1 so re-rolls visit every candidate before wrapping
  const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b))
  let coprimeStep = step
  while (candidates.length > 1 && gcd(coprimeStep, candidates.length) !== 1) {
    coprimeStep = (coprimeStep + 1) % candidates.length || 1
  }

  const pickIdx = (baseIdx + Math.max(0, params.rerollCount) * coprimeStep) % candidates.length
  return candidates[pickIdx]
}
