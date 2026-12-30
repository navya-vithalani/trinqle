import type {
  AnswerValue,
  ChoiceDisplay,
  ChoiceOption,
  ChoiceQubitConfig,
  ChoiceUnansweredMode,
  Qubit,
} from '../data/types'

export const MIN_CHOICE_OPTIONS = 2
export const MAX_CHOICE_OPTIONS = 50

export function getChoiceConfig(qubit: Qubit): ChoiceQubitConfig | undefined {
  if (qubit.kind !== 'choice') return undefined
  const raw = qubit.config as Partial<ChoiceQubitConfig> | undefined
  if (!raw || typeof raw !== 'object') {
    return {
      mode: 'single',
      display: 'buttons',
      options: [],
      unansweredOnSavedDay: 'no',
    }
  }
  return {
    mode: raw.mode === 'multi' ? 'multi' : 'single',
    display: raw.display === 'dropdown' ? 'dropdown' : 'buttons',
    options: Array.isArray(raw.options) ? raw.options : [],
    unansweredOnSavedDay: raw.unansweredOnSavedDay === 'null' ? 'null' : 'no',
  }
}

export function isChoiceQubit(qubit: Qubit): boolean {
  return qubit.kind === 'choice'
}

export function getActiveChoiceOptions(config: ChoiceQubitConfig | undefined): ChoiceOption[] {
  if (!config) return []
  return config.options.filter((opt) => !opt.retired)
}

export function getChoiceOptionById(
  config: ChoiceQubitConfig | undefined,
  optionId: string
): ChoiceOption | undefined {
  return config?.options.find((opt) => opt.id === optionId)
}

export function getChoiceUnansweredMode(
  config?: Partial<ChoiceQubitConfig> | Record<string, unknown>
): ChoiceUnansweredMode {
  return (config as Partial<ChoiceQubitConfig> | undefined)?.unansweredOnSavedDay === 'null'
    ? 'null'
    : 'no'
}

export function resolveChoiceDefaultBoolean(
  config?: Partial<ChoiceQubitConfig> | Record<string, unknown>
): boolean | null {
  return getChoiceUnansweredMode(config) === 'null' ? null : false
}

export function normalizeChoiceAnswer(val: AnswerValue | undefined): string[] {
  if (!Array.isArray(val)) return []
  return val.filter((x): x is string => typeof x === 'string' && x.length > 0)
}

export function isChoiceAnswerFilled(val: AnswerValue | undefined): boolean {
  return normalizeChoiceAnswer(val).length > 0
}

export function formatChoiceOptionLabel(qubit: Qubit, option: ChoiceOption): string {
  return `${qubit.title}: ${option.title}`
}

export function resolveChoiceSelection(
  qubit: Qubit,
  val: AnswerValue | undefined
): { selectedOptions: ChoiceOption[]; text: string } | null {
  const cfg = getChoiceConfig(qubit)
  if (!cfg) return null
  const ids = normalizeChoiceAnswer(val)
  if (ids.length === 0) return null
  const byId = new Map(cfg.options.map((o) => [o.id, o]))
  const selectedOptions = ids
    .map((id) => byId.get(id))
    .filter((o): o is ChoiceOption => Boolean(o))
  if (selectedOptions.length === 0) return null
  return {
    selectedOptions,
    text: selectedOptions.map((o) => o.title).join(', '),
  }
}

export function defaultChoiceOptionTitle(indexZeroBased: number): string {
  return `Option ${indexZeroBased + 1}`
}

/**
 * Ensures empty option titles are replaced with "Option N" only on save.
 */
export function fillBlankChoiceOptionTitles(options: ChoiceOption[]): ChoiceOption[] {
  return options.map((opt, idx) => {
    const trimmed = opt.title.trim()
    return trimmed ? { ...opt, title: trimmed } : { ...opt, title: defaultChoiceOptionTitle(idx) }
  })
}

/**
 * Parses a comma-separated option string into trimmed, deduplicated new titles,
 * skipping blanks, case-insensitive duplicates of existing active titles, and capping at MAX_CHOICE_OPTIONS.
 */
export function parseCommaSeparatedChoiceOptions(
  raw: string,
  existingOptions: ChoiceOption[],
  maxCount = MAX_CHOICE_OPTIONS
): string[] {
  const activeCount = existingOptions.filter((o) => !o.retired).length
  const remaining = Math.max(0, maxCount - activeCount)
  if (remaining === 0) return []

  const seen = new Set(
    existingOptions
      .filter((o) => !o.retired)
      .map((o) => o.title.trim().toLowerCase())
      .filter(Boolean)
  )
  const out: string[] = []
  for (const part of raw.split(',')) {
    const trimmed = part.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    out.push(trimmed)
    if (out.length >= remaining) break
  }
  return out
}

export function resolveChoiceDisplay(display?: string): ChoiceDisplay {
  return display === 'dropdown' ? 'dropdown' : 'buttons'
}
