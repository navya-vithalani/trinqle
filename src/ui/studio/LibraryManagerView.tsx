import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Archive, Edit2, GitMerge, Plus, RotateCcw, Search, X } from 'lucide-react'
import { LibraryRepository } from '../../data/repositories'
import {
  WORDS_LIBRARY_ID,
  type Item,
  type Library,
  type UnderlineStyle,
} from '../../data/types'
import { getColorSwatch, type ColorKey } from '../../core/colors'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { logicalDateFromBoundary } from '../../core/logicalDay'
import {
  comparePartialDates,
  earliestPartialDate,
  formatPartialDate,
} from '../../core/partialDate'
import { loadAppSettings, type DateFormatPreset } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'
import { ColorDropdown } from './ColorDropdown'
import { PartialDateField } from './PartialDateField'

interface LibraryManagerViewProps {
  onChanged?: () => void
  initialLibraryId?: string
  readOnly?: boolean
  stagedLibraries?: Library[]
  stagedRetiredLibraries?: Library[]
  stagedItems?: Item[]
  stagedEffectiveDate?: string
  onStageCreateLibrary?: (input: {
    name: string
    color?: ColorKey
    underline?: UnderlineStyle
    autoTag?: boolean
  }) => Library
  onStageUpdateLibrary?: (libraryId: string, patch: Partial<Library>) => void
  onStageRetireLibrary?: (libraryId: string) => void
  onStageRestoreLibrary?: (libraryId: string) => void
  onStageCreateItem?: (libraryId: string, name: string, aliases?: string[]) => Item
  onStageUpdateItem?: (
    itemId: string,
    patch: { name?: string; aliases?: string[]; since?: string | null }
  ) => void
  onStageRetireItem?: (itemId: string) => void
  onStageRestoreItem?: (itemId: string) => void
  onStageMergeItems?: (libraryId: string, sourceItemId: string, targetItemId: string) => void
}

const UNDERLINE_STYLES: UnderlineStyle[] = ['solid', 'dotted', 'dashed', 'wavy', 'double']

export const LibraryManagerView: React.FC<LibraryManagerViewProps> = ({
  onChanged,
  initialLibraryId,
  readOnly = false,
  stagedLibraries,
  stagedRetiredLibraries,
  stagedItems,
  stagedEffectiveDate,
  onStageCreateLibrary,
  onStageUpdateLibrary,
  onStageRetireLibrary,
  onStageRestoreLibrary,
  onStageCreateItem,
  onStageUpdateItem,
  onStageRetireItem,
  onStageRestoreItem,
  onStageMergeItems,
}) => {
  const isStaged = Boolean(stagedLibraries && stagedItems && onStageCreateLibrary)
  const [standaloneLibraries, setStandaloneLibraries] = useState<Library[]>([])
  const [standaloneRetiredLibraries, setStandaloneRetiredLibraries] = useState<Library[]>([])
  const [selectedLibId, setSelectedLibId] = useState<string>(initialLibraryId ?? WORDS_LIBRARY_ID)
  const [standaloneItems, setStandaloneItems] = useState<Item[]>([])
  const [standaloneRetiredItems, setStandaloneRetiredItems] = useState<Item[]>([])
  const [usageCounts, setUsageCounts] = useState<Record<string, number>>({})

  const libraries = isStaged ? stagedLibraries! : standaloneLibraries
  const retiredLibraries = isStaged ? stagedRetiredLibraries ?? [] : standaloneRetiredLibraries
  const resolvedSelectedLibId = libraries.some((l) => l.id === selectedLibId)
    ? selectedLibId
    : libraries[0]?.id ?? WORDS_LIBRARY_ID
  const items = isStaged
    ? (stagedItems ?? []).filter(
        (i) => !i.deletedAt && !i.retired && i.libraryId === resolvedSelectedLibId
      )
    : standaloneItems
  const retiredItems = isStaged
    ? (stagedItems ?? []).filter(
        (i) => !i.deletedAt && Boolean(i.retired) && i.libraryId === resolvedSelectedLibId
      )
    : standaloneRetiredItems

  // Add New Library modal
  const [addModalOpen, setAddModalOpen] = useState(false)
  const [newLibName, setNewLibName] = useState('')
  const [newLibColor, setNewLibColor] = useState<ColorKey>('teal')
  const [newLibUnderline, setNewLibUnderline] = useState<UnderlineStyle>('solid')
  const [newLibAutoTag, setNewLibAutoTag] = useState(true)

  // Item controls & A10 Since
  const [todayLogicalDate, setTodayLogicalDate] = useState(() =>
    logicalDateFromBoundary(new Date(), '03:00')
  )
  const [dateFormat, setDateFormat] = useState<DateFormatPreset>('dmy')
  const [newItemName, setNewItemName] = useState('')
  const [newItemAliases, setNewItemAliases] = useState('')
  const [itemSearch, setItemSearch] = useState('')
  const [itemSort, setItemSort] = useState<'default' | 'name' | 'since_asc' | 'since_desc'>('default')
  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [editingItemName, setEditingItemName] = useState('')
  const [editingItemAliases, setEditingItemAliases] = useState('')
  const [editingItemSince, setEditingItemSince] = useState('')
  const [mergeSourceId, setMergeSourceId] = useState<string | null>(null)
  const [mergeTargetId, setMergeTargetId] = useState<string>('')
  const [selectedLibNameDraft, setSelectedLibNameDraft] = useState('')
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  useBackLayer(addModalOpen, () => setAddModalOpen(false), { scrollLock: true })

  const loadData = useCallback(async () => {
    const repo = new LibraryRepository()
    const appSettings = await loadAppSettings().catch(() => null)
    if (stagedEffectiveDate) {
      setTodayLogicalDate(stagedEffectiveDate)
    } else if (appSettings) {
      setTodayLogicalDate(logicalDateFromBoundary(new Date(), appSettings.dayStartsAt))
    }
    if (appSettings) {
      setDateFormat(appSettings.dateFormat)
    }
    if (isStaged) {
      const counts = await repo.getItemUsageCounts(resolvedSelectedLibId).catch(() => ({}))
      setUsageCounts(counts)
      return
    }
    await repo.ensureWordsLibrary()
    const [activeLibs, retLibs] = await Promise.all([
      repo.getLibraries(),
      repo.getRetiredLibraries(),
    ])
    setStandaloneLibraries(activeLibs)
    setStandaloneRetiredLibraries(retLibs)

    const resolvedId = activeLibs.some((l) => l.id === selectedLibId)
      ? selectedLibId
      : activeLibs[0]?.id ?? WORDS_LIBRARY_ID
    setSelectedLibId(resolvedId)

    const [activeItems, retItems, counts] = await Promise.all([
      repo.getItems(resolvedId),
      repo.getRetiredItems(resolvedId),
      repo.getItemUsageCounts(resolvedId),
    ])
    setStandaloneItems(activeItems)
    setStandaloneRetiredItems(retItems)
    setUsageCounts(counts)
  }, [isStaged, resolvedSelectedLibId, selectedLibId, stagedEffectiveDate])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const selectedLib = libraries.find((l) => l.id === resolvedSelectedLibId)

  useEffect(() => {
    setSelectedLibNameDraft(selectedLib?.name ?? '')
  }, [selectedLib?.id, selectedLib?.name])

  const commitLibraryNameDraft = async () => {
    if (!selectedLib || selectedLib.id === WORDS_LIBRARY_ID) return
    const trimmed = selectedLibNameDraft.trim()
    if (!trimmed) {
      setSelectedLibNameDraft(selectedLib.name)
      return
    }
    if (trimmed === selectedLib.name) return
    await handleUpdateSelectedLibrary({ name: trimmed })
  }

  const handleCreateLibrary = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newLibName.trim()) return
    if (isStaged && onStageCreateLibrary) {
      const created = onStageCreateLibrary({
        name: newLibName.trim(),
        color: newLibColor,
        underline: newLibUnderline,
        autoTag: newLibAutoTag,
      })
      setNewLibName('')
      setAddModalOpen(false)
      setSelectedLibId(created.id)
      setStatusMsg(`Staged library "${created.name}" (Save in Studio to apply).`)
      onChanged?.()
      return
    }
    const repo = new LibraryRepository()
    const created = await repo.createLibrary({
      name: newLibName.trim(),
      color: newLibColor,
      underline: newLibUnderline,
      autoTag: newLibAutoTag,
    })
    setNewLibName('')
    setAddModalOpen(false)
    setSelectedLibId(created.id)
    setStatusMsg(`Created library "${created.name}".`)
    await loadData()
    onChanged?.()
  }

  const handleUpdateSelectedLibrary = async (patch: Partial<Library>) => {
    if (!selectedLib) return
    if (isStaged && onStageUpdateLibrary) {
      onStageUpdateLibrary(selectedLib.id, patch)
      onChanged?.()
      return
    }
    const repo = new LibraryRepository()
    await repo.updateLibrary(selectedLib.id, patch)
    await loadData()
    onChanged?.()
  }

  const handleRetireLibrary = async (lib: Library) => {
    if (lib.id === WORDS_LIBRARY_ID) return
    if (isStaged && onStageRetireLibrary) {
      onStageRetireLibrary(lib.id)
      setStatusMsg(`Staged retirement for library "${lib.name}".`)
      onChanged?.()
      return
    }
    const repo = new LibraryRepository()
    await repo.retireLibrary(lib.id)
    setStatusMsg(`Retired library "${lib.name}". Past tags stay intact.`)
    await loadData()
    onChanged?.()
  }

  const handleRestoreLibrary = async (lib: Library) => {
    if (isStaged && onStageRestoreLibrary) {
      onStageRestoreLibrary(lib.id)
      setStatusMsg(`Staged restore for library "${lib.name}".`)
      onChanged?.()
      return
    }
    const repo = new LibraryRepository()
    await repo.restoreLibrary(lib.id)
    setStatusMsg(`Restored library "${lib.name}".`)
    await loadData()
    onChanged?.()
  }

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedLib || !newItemName.trim()) return
    const targetLower = newItemName.trim().toLowerCase()
    const duplicate = items.find((i) => i.name.trim().toLowerCase() === targetLower)
    if (duplicate) {
      setStatusMsg(`"${duplicate.name}" already exists in ${selectedLib.name}.`)
      return
    }
    const aliases = newItemAliases
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (isStaged && onStageCreateItem) {
      onStageCreateItem(selectedLib.id, newItemName.trim(), aliases)
      setNewItemName('')
      setNewItemAliases('')
      setStatusMsg('Item staged (Save in Studio to apply).')
      onChanged?.()
      return
    }
    const repo = new LibraryRepository()
    await repo.createItem(selectedLib.id, newItemName.trim(), {
      aliases,
      source: 'manager',
      date: todayLogicalDate,
    })
    setNewItemName('')
    setNewItemAliases('')
    setStatusMsg('Item added.')
    await loadData()
    onChanged?.()
  }

  const handleSaveItemEdit = async (itemId: string) => {
    const nextName = editingItemName.trim()
    if (nextName) {
      const duplicate = items.find(
        (i) => i.id !== itemId && i.name.trim().toLowerCase() === nextName.toLowerCase()
      )
      if (duplicate) {
        setStatusMsg(`"${duplicate.name}" already exists. Use Merge to combine items.`)
        return
      }
    }
    const aliases = editingItemAliases
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    if (isStaged && onStageUpdateItem) {
      onStageUpdateItem(itemId, {
        ...(nextName ? { name: nextName } : {}),
        aliases,
        since: editingItemSince.trim() ? editingItemSince.trim() : null,
      })
      setEditingItemId(null)
      onChanged?.()
      return
    }
    const repo = new LibraryRepository()
    if (nextName) {
      await repo.renameItem(itemId, nextName)
    }
    await repo.updateItemAliases(itemId, aliases)
    await repo.updateItemSince(itemId, editingItemSince.trim() ? editingItemSince.trim() : null)
    setEditingItemId(null)
    await loadData()
    onChanged?.()
  }

  const handleConfirmMerge = async () => {
    if (!selectedLib || !mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId) return
    if (isStaged && onStageMergeItems) {
      onStageMergeItems(selectedLib.id, mergeSourceId, mergeTargetId)
      setMergeSourceId(null)
      setMergeTargetId('')
      setStatusMsg('Merge staged (Save in Studio to combine items).')
      onChanged?.()
      return
    }
    const repo = new LibraryRepository()
    await repo.mergeItems(selectedLib.id, mergeSourceId, mergeTargetId)
    setMergeSourceId(null)
    setMergeTargetId('')
    setStatusMsg('Items merged across historical tags and answers.')
    await loadData()
    onChanged?.()
  }

  const displayedItems = useMemo(() => {
    const needle = itemSearch.trim().toLowerCase()
    const filtered = needle
      ? items.filter(
          (it) =>
            it.name.toLowerCase().includes(needle) ||
            it.aliases.some((a) => a.toLowerCase().includes(needle))
        )
      : [...items]

    if (itemSort === 'name') {
      filtered.sort((a, b) => a.name.localeCompare(b.name))
    } else if (itemSort === 'since_asc') {
      filtered.sort((a, b) => comparePartialDates(a.since, b.since, 'asc') || a.name.localeCompare(b.name))
    } else if (itemSort === 'since_desc') {
      filtered.sort((a, b) => comparePartialDates(a.since, b.since, 'desc') || a.name.localeCompare(b.name))
    }
    return filtered
  }, [items, itemSearch, itemSort])

  return (
    <div className="space-y-4">
      {statusMsg && (
        <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-ink)]">
          {statusMsg}
        </div>
      )}

      {/* Header + Top-Right Add New Library Button + Horizontal Library Tabs */}
      <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] overflow-hidden">
        <div className="flex items-center justify-between gap-2 px-3.5 pt-3 pb-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--color-ink-soft)]">
            Libraries
          </h3>
          {!readOnly && (
            <button
              type="button"
              onClick={() => setAddModalOpen(true)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
            >
              <Plus size={13} />
              <span>Add New Library</span>
            </button>
          )}
        </div>

        <div
          role="tablist"
          aria-label="Libraries"
          className="flex items-center overflow-x-auto border-b border-[var(--color-line)] px-2 gap-1"
        >
          {libraries.map((lib) => {
            const swatch = getColorSwatch(lib.color)
            const active = lib.id === selectedLibId
            return (
              <button
                key={lib.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setSelectedLibId(lib.id)
                  setEditingItemId(null)
                  setMergeSourceId(null)
                }}
                className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 text-xs font-bold border-b-2 transition-colors whitespace-nowrap ${
                  active
                    ? 'border-[var(--color-accent)] text-[var(--color-ink)]'
                    : 'border-transparent text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0 border border-[var(--color-line)]"
                  style={{ backgroundColor: swatch?.hex }}
                />
                <span>{lib.name}</span>
              </button>
            )
          })}
        </div>
      </div>

      {/* Selected Library Tab Content: Details, Items & Usage Counts */}
      {selectedLib && (
        <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-bold text-[var(--color-ink)]">{selectedLib.name}</h3>
                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)]">
                  {items.length} item{items.length === 1 ? '' : 's'}
                </span>
              </div>
              <p className="text-[11px] text-[var(--color-ink-soft)]">
                {selectedLib.id === WORDS_LIBRARY_ID
                  ? 'Built-in Words vocabulary library (cannot be retired or renamed).'
                  : 'Past tags and entries remain intact if retired or merged.'}
              </p>
            </div>
            {!readOnly && selectedLib.id !== WORDS_LIBRARY_ID && (
              <button
                type="button"
                onClick={() => void handleRetireLibrary(selectedLib)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-danger)]"
              >
                <Archive size={13} />
                <span>Retire library</span>
              </button>
            )}
          </div>

          {readOnly ? (
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-[var(--color-ink-soft)]">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)]">
                <span
                  className="w-2.5 h-2.5 rounded-full border border-[var(--color-line)]"
                  style={{ backgroundColor: getColorSwatch(selectedLib.color)?.hex }}
                />
                <span>Underline: {selectedLib.underline}</span>
              </span>
              <span className="px-2.5 py-1 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)]">
                {selectedLib.autoTag ? 'Auto-tag on while writing' : 'Manual tagging only'}
              </span>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <label className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
                  Name
                  <input
                    type="text"
                    value={selectedLibNameDraft}
                    disabled={selectedLib.id === WORDS_LIBRARY_ID}
                    onChange={(e) => setSelectedLibNameDraft(e.target.value)}
                    onBlur={() => void commitLibraryNameDraft()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.currentTarget.blur()
                      }
                    }}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)] disabled:opacity-60"
                  />
                </label>
                <div className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
                  <span className="block mb-1">Color</span>
                  <ColorDropdown
                    compact
                    label="Library color"
                    value={selectedLib.color}
                    onChange={(c) => void handleUpdateSelectedLibrary({ color: c })}
                  />
                </div>
                <label className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
                  Underline
                  <select
                    value={selectedLib.underline}
                    onChange={(e) =>
                      void handleUpdateSelectedLibrary({
                        underline: e.target.value as UnderlineStyle,
                      })
                    }
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                  >
                    {UNDERLINE_STYLES.map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <label className="inline-flex items-center gap-2 text-xs text-[var(--color-ink)]">
                <input
                  type="checkbox"
                  checked={selectedLib.autoTag}
                  onChange={(e) => void handleUpdateSelectedLibrary({ autoTag: e.target.checked })}
                />
                <span>Highlight matching words/aliases while writing</span>
              </label>

              <div className="space-y-1.5 pt-2 border-t border-[var(--color-line)]">
                <p className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
                  New items get a &ldquo;since&rdquo; date
                </p>
                <div className="flex flex-col gap-1.5">
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--color-ink)]">
                    <input
                      type="checkbox"
                      checked={selectedLib.sinceOnEntryCreate !== false}
                      onChange={(e) =>
                        void handleUpdateSelectedLibrary({ sinceOnEntryCreate: e.target.checked })
                      }
                    />
                    <span>When added while writing an entry</span>
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs text-[var(--color-ink)]">
                    <input
                      type="checkbox"
                      checked={selectedLib.sinceOnManagerCreate !== false}
                      onChange={(e) =>
                        void handleUpdateSelectedLibrary({ sinceOnManagerCreate: e.target.checked })
                      }
                    />
                    <span>When added here in the library manager</span>
                  </label>
                </div>
              </div>

              {/* Add Item */}
              <form
                onSubmit={(e) => void handleAddItem(e)}
                className="flex flex-wrap gap-2 pt-2 border-t border-[var(--color-line)]"
              >
                <input
                  type="text"
                  value={newItemName}
                  placeholder="New item name..."
                  onChange={(e) => setNewItemName(e.target.value)}
                  className="flex-1 min-w-[130px] rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-1.5 text-xs text-[var(--color-ink)]"
                />
                <input
                  type="text"
                  value={newItemAliases}
                  placeholder="Aliases (comma-separated)"
                  onChange={(e) => setNewItemAliases(e.target.value)}
                  className="flex-1 min-w-[140px] rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-1.5 text-xs text-[var(--color-ink)]"
                />
                <button
                  type="submit"
                  disabled={!newItemName.trim()}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold disabled:opacity-45"
                >
                  <Plus size={13} />
                  <span>Add item</span>
                </button>
              </form>
            </>
          )}

          {/* Filter, Sort & Active Items */}
          {items.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex-1 min-w-[140px]">
                <Search
                  size={13}
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[var(--color-ink-soft)] pointer-events-none"
                />
                <input
                  type="text"
                  aria-label="Filter items"
                  value={itemSearch}
                  placeholder="Filter items..."
                  onChange={(e) => setItemSearch(e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] pl-8 pr-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                />
              </div>
              <select
                aria-label="Sort items"
                value={itemSort}
                onChange={(e) =>
                  setItemSort(e.target.value as 'default' | 'name' | 'since_asc' | 'since_desc')
                }
                className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-ink)]"
              >
                <option value="default">Sort: Added order</option>
                <option value="name">Sort: Name (A–Z)</option>
                <option value="since_asc">Sort: Since (oldest first)</option>
                <option value="since_desc">Sort: Since (newest first)</option>
              </select>
            </div>
          )}

          {/* Active Items with Usage Counts */}
          <div className="space-y-1.5">
            {items.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-soft)]">No items in this library yet.</p>
            ) : displayedItems.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-soft)]">No matching items.</p>
            ) : (
              displayedItems.map((item) => {
                const uses = usageCounts[item.id] ?? 0
                const sinceText = item.since ? formatPartialDate(item.since, dateFormat) : ''
                const mergeTargetItem = mergeTargetId
                  ? items.find((i) => i.id === mergeTargetId)
                  : undefined
                const mergedPreviewSince = mergeTargetItem
                  ? earliestPartialDate(mergeTargetItem.since, item.since)
                  : undefined
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-2.5 space-y-2"
                  >
                    {editingItemId === item.id ? (
                      <div className="space-y-2">
                        <div className="flex flex-wrap gap-2 items-center">
                          <input
                            type="text"
                            aria-label="Edit item name"
                            value={editingItemName}
                            onChange={(e) => setEditingItemName(e.target.value)}
                            className="flex-1 min-w-[120px] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
                          />
                          <input
                            type="text"
                            aria-label="Edit item aliases"
                            value={editingItemAliases}
                            placeholder="Aliases"
                            onChange={(e) => setEditingItemAliases(e.target.value)}
                            className="flex-1 min-w-[120px] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
                          />
                        </div>
                        <PartialDateField
                          value={editingItemSince}
                          todayLogicalDate={todayLogicalDate}
                          onChange={setEditingItemSince}
                        />
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingItemId(null)}
                            className="px-2.5 py-1 rounded-lg border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleSaveItemEdit(item.id)}
                            className="px-3 py-1 rounded-lg bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-semibold"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-xs font-semibold text-[var(--color-ink)] break-words whitespace-normal">
                              {item.name}
                            </p>
                            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink-soft)] shrink-0">
                              {uses} use{uses === 1 ? '' : 's'}
                            </span>
                          </div>
                          {sinceText && (
                            <p className="text-[10px] text-[var(--color-ink-soft)]">
                              Since {sinceText}
                            </p>
                          )}
                          {item.aliases.length > 0 && (
                            <p className="text-[10px] text-[var(--color-ink-soft)] break-words whitespace-normal">
                              Aliases: {item.aliases.join(', ')}
                            </p>
                          )}
                        </div>
                        {!readOnly && (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            data-icon-id="studio_edit_item"
                            aria-label={getIconAriaLabel('studio_edit_item', { subject: item.name })}
                            onClick={() => {
                              setEditingItemId(item.id)
                              setEditingItemName(item.name)
                              setEditingItemAliases(item.aliases.join(', '))
                              setEditingItemSince(item.since || '')
                            }}
                            className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                          >
                            <Edit2 size={13} />
                          </button>
                          {items.length > 1 && (
                            <button
                              type="button"
                              data-icon-id="library_merge_item"
                              aria-label={getIconAriaLabel('library_merge_item', {
                                subject: item.name,
                              })}
                              onClick={() => {
                                setMergeSourceId(item.id)
                                const firstOther = items.find((i) => i.id !== item.id)
                                setMergeTargetId(firstOther?.id ?? '')
                              }}
                              className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                            >
                              <GitMerge size={13} />
                            </button>
                          )}
                          <button
                            type="button"
                            data-icon-id="studio_retire"
                            aria-label={getIconAriaLabel('studio_retire', { subject: item.name })}
                            onClick={async () => {
                              if (isStaged && onStageRetireItem) {
                                onStageRetireItem(item.id)
                                onChanged?.()
                                return
                              }
                              const repo = new LibraryRepository()
                              await repo.retireItem(item.id)
                              await loadData()
                              onChanged?.()
                            }}
                            className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                          >
                            <Archive size={13} />
                          </button>
                        </div>
                        )}
                      </div>
                    )}

                    {mergeSourceId === item.id && (
                      <div className="space-y-2 pt-2 border-t border-[var(--color-line)]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] text-[var(--color-ink-soft)]">Merge into:</span>
                          <select
                            value={mergeTargetId}
                            onChange={(e) => setMergeTargetId(e.target.value)}
                            className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
                          >
                            {items
                              .filter((i) => i.id !== item.id)
                              .map((other) => (
                                <option key={other.id} value={other.id}>
                                  {other.name}
                                </option>
                              ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void handleConfirmMerge()}
                            className="px-2.5 py-1 rounded-lg bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-semibold"
                          >
                            Confirm merge
                          </button>
                          <button
                            type="button"
                            onClick={() => setMergeSourceId(null)}
                            className="px-2 py-1 rounded-lg border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
                          >
                            Cancel
                          </button>
                        </div>
                        {mergeTargetItem && (
                          <p className="text-[10px] text-[var(--color-ink-soft)]">
                            Keeps <strong>{mergeTargetItem.name}</strong> (adds &ldquo;{item.name}&rdquo; as
                            alias{mergedPreviewSince ? `, Since ${formatPartialDate(mergedPreviewSince, dateFormat)}` : ''}).
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                )
              })
            )}
          </div>

          {/* Retired Items */}
          {!readOnly && retiredItems.length > 0 && (
            <div className="pt-2 border-t border-[var(--color-line)] space-y-1.5">
              <p className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
                Retired items in {selectedLib.name}
              </p>
              {retiredItems.map((it) => (
                <div
                  key={it.id}
                  className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 opacity-80"
                >
                  <span className="text-xs text-[var(--color-ink-soft)]">{it.name}</span>
                  <button
                    type="button"
                    onClick={async () => {
                      if (isStaged && onStageRestoreItem) {
                        onStageRestoreItem(it.id)
                        onChanged?.()
                        return
                      }
                      const repo = new LibraryRepository()
                      await repo.restoreItem(it.id)
                      await loadData()
                      onChanged?.()
                    }}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg border border-[var(--color-line)] text-[11px] font-semibold text-[var(--color-ink)]"
                  >
                    <RotateCcw size={12} />
                    <span>Restore</span>
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Retired Libraries */}
      {!readOnly && retiredLibraries.length > 0 && (
        <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3.5 space-y-2">
          <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--color-ink-soft)]">
            Retired libraries
          </h4>
          {retiredLibraries.map((lib) => (
            <div
              key={lib.id}
              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2"
            >
              <span className="text-xs font-semibold text-[var(--color-ink)]">{lib.name}</span>
              <button
                type="button"
                onClick={() => void handleRestoreLibrary(lib)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
              >
                <RotateCcw size={12} />
                <span>Restore</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Add New Library Modal */}
      {addModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--color-ink)]/45 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Add new library"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddModalOpen(false)
          }}
        >
          <form
            onSubmit={(e) => void handleCreateLibrary(e)}
            className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[var(--color-surface)] border border-[var(--color-line)] p-5 space-y-4 shadow-2xl"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-bold text-[var(--color-ink)]">Add New Library</h3>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close')}
                onClick={() => setAddModalOpen(false)}
                className="p-1.5 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)]"
              >
                <X size={16} />
              </button>
            </div>

            <label className="block text-xs font-semibold text-[var(--color-ink-soft)]">
              Library name
              <input
                type="text"
                required
                value={newLibName}
                placeholder="e.g. Places, People, Activities..."
                onChange={(e) => setNewLibName(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-sm text-[var(--color-ink)]"
              />
            </label>

            <div className="grid grid-cols-2 gap-2.5">
              <div className="text-xs font-semibold text-[var(--color-ink-soft)]">
                <span className="block mb-1">Color</span>
                <ColorDropdown
                  value={newLibColor}
                  onChange={setNewLibColor}
                  label="New library color"
                />
              </div>

              <label className="block text-xs font-semibold text-[var(--color-ink-soft)]">
                Underline
                <select
                  value={newLibUnderline}
                  onChange={(e) => setNewLibUnderline(e.target.value as UnderlineStyle)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-2 text-xs font-semibold text-[var(--color-ink)]"
                >
                  {UNDERLINE_STYLES.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-[var(--color-ink)]">
              <input
                type="checkbox"
                checked={newLibAutoTag}
                onChange={(e) => setNewLibAutoTag(e.target.checked)}
              />
              <span>Auto-tag items while writing</span>
            </label>

            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setAddModalOpen(false)}
                className="px-4 py-2 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!newLibName.trim()}
                className="px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold disabled:opacity-45"
              >
                Create library
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  )
}
