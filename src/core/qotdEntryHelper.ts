import { ChapterRepository, EntryRepository, LibraryRepository } from '../data/repositories'
import type {
  EntryLabelMeta,
  Item,
  LibraryQubitConfig,
  Qubit,
  Trinket,
} from '../data/types'
import { generateUUIDv7 } from './ids'
import { formatQotdThemeLabel, pickPromptForDate } from './qotd'
import { loadSelectedQotdThemes } from './studioPresets'

export interface QotdAutoFillResult {
  labelText: string
  themeSlug: string
  labelMeta: EntryLabelMeta
  autofillQubitId?: string
  autofillItem?: Item
  stagedNewItem?: boolean
}

async function resolveThemeAutofillItem(params: {
  themeSlug: string
  date: string
  qubits: Qubit[]
  itemsById: Map<string, Item>
  persistNewItem?: boolean
}): Promise<{ qubitId?: string; item?: Item; stagedNewItem?: boolean }> {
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
      !item.retired &&
      (item.name.trim().toLowerCase() === targetLower ||
        item.aliases.some((a) => a.trim().toLowerCase() === slugLower))
  )
  if (matched) {
    return { qubitId: themeQubit.id, item: matched }
  }

  const aliases = slugLower !== targetLower ? [slugLower] : []
  if (params.persistNewItem === false) {
    const now = Date.now()
    const staged: Item = {
      id: generateUUIDv7(),
      libraryId: cfg.libraryId,
      name: formattedName,
      aliases,
      retired: false,
      createdAt: now,
      updatedAt: now,
    }
    return { qubitId: themeQubit.id, item: staged, stagedNewItem: true }
  }

  const created = await libRepo.createItem(cfg.libraryId, formattedName, {
    aliases,
    source: 'entry',
    date: params.date,
  })
  return { qubitId: themeQubit.id, item: created, stagedNewItem: false }
}

/**
 * Persists a staged QOTD autofill item when the entry/form is actually saved,
 * avoiding orphaned items in `db.items` for cancelled or rerolled drafts.
 */
export async function ensureQotdAutofillItemPersisted(params: {
  libraryId: string
  item: Item
  date: string
}): Promise<Item> {
  const libRepo = new LibraryRepository()
  const targetLower = params.item.name.trim().toLowerCase()
  const existingItems = await libRepo.getItems(params.libraryId)
  const existingById = existingItems.find((it) => it.id === params.item.id)
  if (existingById) return existingById
  const matched = existingItems.find(
    (it) => !it.retired && it.name.trim().toLowerCase() === targetLower
  )
  if (matched) return matched

  return libRepo.createItem(params.libraryId, params.item.name, {
    aliases: params.item.aliases,
    source: 'entry',
    date: params.date,
  })
}

/**
 * Picks (or re-rolls) a Question of the Day prompt for `(date, rerollCount)`,
 * avoiding prompts already answered elsewhere in the target chapter, and resolves
 * the matching Theme library item for any `autofill: 'labelSource.theme'` qubit.
 */
export async function pickAndApplyQotdForDate(params: {
  date: string
  trinket: Trinket
  rerollCount: number
  qubits: Qubit[]
  itemsById: Map<string, Item>
  excludeEntryId?: string
  persistNewItem?: boolean
}): Promise<QotdAutoFillResult> {
  const chapterRepo = new ChapterRepository()
  const [selectedThemes, targetChapter, openChapter, trinketEntries] = await Promise.all([
    loadSelectedQotdThemes().catch(() => []),
    chapterRepo.getChapterForDate(params.date).catch(() => undefined),
    chapterRepo.getOpenChapter().catch(() => undefined),
    new EntryRepository().getEntriesForTrinket(params.trinket.id).catch(() => []),
  ])

  const activeChapter = targetChapter ?? openChapter
  const chapterStart = activeChapter?.startDate
  const chapterEnd = activeChapter?.endDate ?? activeChapter?.plannedEndDate
  const chapterUsedTexts = trinketEntries
    .filter(
      (e) =>
        e.id !== params.excludeEntryId &&
        (!chapterStart || e.date >= chapterStart) &&
        (!chapterEnd || e.date <= chapterEnd) &&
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

  const { qubitId, item, stagedNewItem } = await resolveThemeAutofillItem({
    themeSlug: prompt.theme,
    date: params.date,
    qubits: params.qubits,
    itemsById: params.itemsById,
    persistNewItem: params.persistNewItem,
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
    stagedNewItem,
  }
}
