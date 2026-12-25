import { ChapterRepository, EntryRepository, LibraryRepository } from '../data/repositories'
import type {
  EntryLabelMeta,
  Item,
  LibraryQubitConfig,
  Qubit,
  Trinket,
} from '../data/types'
import { formatQotdThemeLabel, pickPromptForDate } from './qotd'
import { loadSelectedQotdThemes } from './studioPresets'

export interface QotdAutoFillResult {
  labelText: string
  themeSlug: string
  labelMeta: EntryLabelMeta
  autofillQubitId?: string
  autofillItem?: Item
}

async function resolveThemeAutofillItem(params: {
  themeSlug: string
  date: string
  qubits: Qubit[]
  itemsById: Map<string, Item>
}): Promise<{ qubitId?: string; item?: Item }> {
  const themeQubit = params.qubits.find(
    (q) =>
      !q.deletedAt &&
      q.kind === 'library' &&
      (q.config as LibraryQubitConfig).autofill === 'labelSource.theme'
  )
  if (!themeQubit) return {}

  const cfg = themeQubit.config as LibraryQubitConfig
  if (!cfg.libraryId) return {}

  const formattedName = formatQotdThemeLabel(params.themeSlug)
  const targetLower = formattedName.trim().toLowerCase()
  const slugLower = params.themeSlug.trim().toLowerCase()

  for (const item of params.itemsById.values()) {
    if (item.libraryId !== cfg.libraryId || item.deletedAt || item.retired) continue
    if (
      item.name.trim().toLowerCase() === targetLower ||
      item.aliases.some((a) => a.trim().toLowerCase() === slugLower)
    ) {
      return { qubitId: themeQubit.id, item }
    }
  }

  const libRepo = new LibraryRepository()
  const existingDbItems = await libRepo.getItems(cfg.libraryId)
  const matched = existingDbItems.find(
    (item) =>
      item.name.trim().toLowerCase() === targetLower ||
      item.aliases.some((a) => a.trim().toLowerCase() === slugLower)
  )
  if (matched) {
    return { qubitId: themeQubit.id, item: matched }
  }

  const created = await libRepo.createItem(cfg.libraryId, formattedName, {
    aliases: slugLower !== targetLower ? [slugLower] : [],
    source: 'entry',
    date: params.date,
  })
  return { qubitId: themeQubit.id, item: created }
}

/**
 * Picks (or re-rolls) a Question of the Day prompt for `(date, rerollCount)`,
 * avoiding prompts already answered elsewhere in the open chapter, and resolves
 * the matching Theme library item for any `autofill: 'labelSource.theme'` qubit.
 */
export async function pickAndApplyQotdForDate(params: {
  date: string
  trinket: Trinket
  rerollCount: number
  qubits: Qubit[]
  itemsById: Map<string, Item>
  excludeEntryId?: string
}): Promise<QotdAutoFillResult> {
  const [selectedThemes, openChapter, trinketEntries] = await Promise.all([
    loadSelectedQotdThemes().catch(() => []),
    new ChapterRepository().getOpenChapter().catch(() => undefined),
    new EntryRepository().getEntriesForTrinket(params.trinket.id).catch(() => []),
  ])

  const chapterStart = openChapter?.startDate
  const chapterUsedTexts = trinketEntries
    .filter(
      (e) =>
        e.id !== params.excludeEntryId &&
        (!chapterStart || e.date >= chapterStart) &&
        e.date !== params.date &&
        e.label &&
        'text' in e.label &&
        e.label.text.trim().length > 0
    )
    .map((e) => (e.label as { text: string }).text)

  const prompt = pickPromptForDate({
    date: params.date,
    rerollCount: params.rerollCount,
    selectedThemes,
    chapterUsedTexts,
  })

  const { qubitId, item } = await resolveThemeAutofillItem({
    themeSlug: prompt.theme,
    date: params.date,
    qubits: params.qubits,
    itemsById: params.itemsById,
  })

  return {
    labelText: prompt.text,
    themeSlug: prompt.theme,
    labelMeta: {
      source: 'qotd',
      promptId: `${prompt.theme}:${prompt.text.slice(0, 32)}`,
      rerolls: params.rerollCount,
    },
    autofillQubitId: qubitId,
    autofillItem: item,
  }
}
