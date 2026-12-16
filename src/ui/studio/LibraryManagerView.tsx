import React, { useCallback, useEffect, useState } from 'react'
import { Archive, Edit2, GitMerge, Plus, RotateCcw } from 'lucide-react'
import { LibraryRepository } from '../../data/repositories'
import {
  WORDS_LIBRARY_ID,
  type Item,
  type Library,
  type UnderlineStyle,
} from '../../data/types'
import { COLOR_SWATCHES, getColorSwatch, type ColorKey } from '../../core/colors'
import { getIconAriaLabel } from '../../core/iconRegistry'

interface LibraryManagerViewProps {
  onChanged?: () => void
  initialLibraryId?: string
}

const UNDERLINE_STYLES: UnderlineStyle[] = ['solid', 'dotted', 'dashed', 'wavy', 'double']

export const LibraryManagerView: React.FC<LibraryManagerViewProps> = ({
  onChanged,
  initialLibraryId,
}) => {
  const [libraries, setLibraries] = useState<Library[]>([])
  const [retiredLibraries, setRetiredLibraries] = useState<Library[]>([])
  const [selectedLibId, setSelectedLibId] = useState<string>(initialLibraryId ?? WORDS_LIBRARY_ID)
  const [items, setItems] = useState<Item[]>([])
  const [retiredItems, setRetiredItems] = useState<Item[]>([])
  const [newLibName, setNewLibName] = useState('')
  const [newLibColor, setNewLibColor] = useState<ColorKey>('teal')
  const [newItemName, setNewItemName] = useState('')
  const [newItemAliases, setNewItemAliases] = useState('')
  const [editingItemId, setEditingItemId] = useState<string | null>(null)
  const [editingItemName, setEditingItemName] = useState('')
  const [editingItemAliases, setEditingItemAliases] = useState('')
  const [mergeSourceId, setMergeSourceId] = useState<string | null>(null)
  const [mergeTargetId, setMergeTargetId] = useState<string>('')
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    const repo = new LibraryRepository()
    await repo.ensureWordsLibrary()
    const [activeLibs, retLibs] = await Promise.all([
      repo.getLibraries(),
      repo.getRetiredLibraries(),
    ])
    setLibraries(activeLibs)
    setRetiredLibraries(retLibs)

    const resolvedId = activeLibs.some((l) => l.id === selectedLibId)
      ? selectedLibId
      : activeLibs[0]?.id ?? WORDS_LIBRARY_ID
    setSelectedLibId(resolvedId)

    const [activeItems, retItems] = await Promise.all([
      repo.getItems(resolvedId),
      repo.getRetiredItems(resolvedId),
    ])
    setItems(activeItems)
    setRetiredItems(retItems)
  }, [selectedLibId])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const selectedLib = libraries.find((l) => l.id === selectedLibId)

  const handleCreateLibrary = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newLibName.trim()) return
    const repo = new LibraryRepository()
    const created = await repo.createLibrary({
      name: newLibName.trim(),
      color: newLibColor,
      underline: 'solid',
    })
    setNewLibName('')
    setSelectedLibId(created.id)
    setStatusMsg(`Created library "${created.name}".`)
    await loadData()
    onChanged?.()
  }

  const handleUpdateSelectedLibrary = async (patch: Partial<Library>) => {
    if (!selectedLib) return
    const repo = new LibraryRepository()
    await repo.updateLibrary(selectedLib.id, patch)
    await loadData()
    onChanged?.()
  }

  const handleRetireLibrary = async (lib: Library) => {
    if (lib.id === WORDS_LIBRARY_ID) return
    const repo = new LibraryRepository()
    await repo.retireLibrary(lib.id)
    setStatusMsg(`Retired library "${lib.name}". Past tags stay intact.`)
    await loadData()
    onChanged?.()
  }

  const handleRestoreLibrary = async (lib: Library) => {
    const repo = new LibraryRepository()
    await repo.restoreLibrary(lib.id)
    setStatusMsg(`Restored library "${lib.name}".`)
    await loadData()
    onChanged?.()
  }

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!selectedLib || !newItemName.trim()) return
    const repo = new LibraryRepository()
    const aliases = newItemAliases
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    await repo.createItem(selectedLib.id, newItemName.trim(), { aliases })
    setNewItemName('')
    setNewItemAliases('')
    setStatusMsg('Item added.')
    await loadData()
    onChanged?.()
  }

  const handleSaveItemEdit = async (itemId: string) => {
    const repo = new LibraryRepository()
    if (editingItemName.trim()) {
      await repo.renameItem(itemId, editingItemName.trim())
    }
    const aliases = editingItemAliases
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
    await repo.updateItemAliases(itemId, aliases)
    setEditingItemId(null)
    await loadData()
    onChanged?.()
  }

  const handleConfirmMerge = async () => {
    if (!selectedLib || !mergeSourceId || !mergeTargetId || mergeSourceId === mergeTargetId) return
    const repo = new LibraryRepository()
    await repo.mergeItems(selectedLib.id, mergeSourceId, mergeTargetId)
    setMergeSourceId(null)
    setMergeTargetId('')
    setStatusMsg('Items merged across historical tags and answers.')
    await loadData()
    onChanged?.()
  }

  return (
    <div className="space-y-4">
      {statusMsg && (
        <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-ink)]">
          {statusMsg}
        </div>
      )}

      {/* Library selector pills */}
      <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-3.5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-xs font-bold uppercase tracking-wide text-[var(--color-ink-soft)]">
            Libraries
          </h3>
          <span className="text-[11px] text-[var(--color-ink-soft)]">
            Words stays built-in
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {libraries.map((lib) => {
            const swatch = getColorSwatch(lib.color)
            const active = lib.id === selectedLibId
            return (
              <button
                key={lib.id}
                type="button"
                onClick={() => {
                  setSelectedLibId(lib.id)
                  setEditingItemId(null)
                  setMergeSourceId(null)
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-colors ${
                  active
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                    : 'bg-[var(--color-bg)] text-[var(--color-ink)] border-[var(--color-line)]'
                }`}
              >
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: swatch?.hex }}
                />
                <span>{lib.name}</span>
              </button>
            )
          })}
        </div>

        {/* New library quick create */}
        <form onSubmit={(e) => void handleCreateLibrary(e)} className="flex flex-wrap gap-2 pt-2 border-t border-[var(--color-line)]">
          <input
            type="text"
            value={newLibName}
            placeholder="New library name..."
            onChange={(e) => setNewLibName(e.target.value)}
            className="flex-1 min-w-[140px] rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-1.5 text-xs text-[var(--color-ink)]"
          />
          <select
            value={newLibColor}
            onChange={(e) => setNewLibColor(e.target.value as ColorKey)}
            aria-label="New library color"
            className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
          >
            {COLOR_SWATCHES.map((sw) => (
              <option key={sw.key} value={sw.key}>
                {sw.label}
              </option>
            ))}
          </select>
          <button
            type="submit"
            disabled={!newLibName.trim()}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold disabled:opacity-45"
          >
            <Plus size={13} />
            <span>Add library</span>
          </button>
        </form>
      </div>

      {/* Selected library settings & items */}
      {selectedLib && (
        <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-bold text-[var(--color-ink)]">{selectedLib.name}</h3>
              <p className="text-[11px] text-[var(--color-ink-soft)]">
                {selectedLib.id === WORDS_LIBRARY_ID
                  ? 'Built-in Words vocabulary library (cannot be retired).'
                  : 'Items stay readable on past days if retired.'}
              </p>
            </div>
            {selectedLib.id !== WORDS_LIBRARY_ID && (
              <button
                type="button"
                onClick={() => void handleRetireLibrary(selectedLib)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
              >
                <Archive size={13} />
                <span>Retire library</span>
              </button>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <label className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
              Name
              <input
                type="text"
                value={selectedLib.name}
                disabled={selectedLib.id === WORDS_LIBRARY_ID}
                onChange={(e) => void handleUpdateSelectedLibrary({ name: e.target.value })}
                className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)] disabled:opacity-60"
              />
            </label>
            <label className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
              Color
              <select
                value={selectedLib.color}
                onChange={(e) =>
                  void handleUpdateSelectedLibrary({ color: e.target.value as ColorKey })
                }
                className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
              >
                {COLOR_SWATCHES.map((sw) => (
                  <option key={sw.key} value={sw.key}>
                    {sw.label}
                  </option>
                ))}
              </select>
            </label>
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

          {/* Add Item */}
          <form onSubmit={(e) => void handleAddItem(e)} className="flex flex-wrap gap-2 pt-2 border-t border-[var(--color-line)]">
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
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold disabled:opacity-45"
            >
              <Plus size={13} />
              <span>Add item</span>
            </button>
          </form>

          {/* Active Items */}
          <div className="space-y-1.5">
            {items.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-soft)]">No items in this library yet.</p>
            ) : (
              items.map((item) => (
                <div
                  key={item.id}
                  className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-2.5 space-y-2"
                >
                  {editingItemId === item.id ? (
                    <div className="flex flex-wrap gap-2 items-center">
                      <input
                        type="text"
                        value={editingItemName}
                        onChange={(e) => setEditingItemName(e.target.value)}
                        className="flex-1 min-w-[120px] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
                      />
                      <input
                        type="text"
                        value={editingItemAliases}
                        placeholder="Aliases"
                        onChange={(e) => setEditingItemAliases(e.target.value)}
                        className="flex-1 min-w-[120px] rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
                      />
                      <button
                        type="button"
                        onClick={() => void handleSaveItemEdit(item.id)}
                        className="px-2.5 py-1 rounded-lg bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-semibold"
                      >
                        Save
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingItemId(null)}
                        className="px-2 py-1 rounded-lg border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
                      >
                        Cancel
                      </button>
                    </div>
                  ) : (
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--color-ink)]">{item.name}</p>
                        {item.aliases.length > 0 && (
                          <p className="text-[10px] text-[var(--color-ink-soft)]">
                            Aliases: {item.aliases.join(', ')}
                          </p>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          data-icon-id="studio_edit_item"
                          aria-label={getIconAriaLabel('studio_edit_item', { subject: item.name })}
                          onClick={() => {
                            setEditingItemId(item.id)
                            setEditingItemName(item.name)
                            setEditingItemAliases(item.aliases.join(', '))
                          }}
                          className="p-1.5 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                        >
                          <Edit2 size={13} />
                        </button>
                        {items.length > 1 && (
                          <button
                            type="button"
                            data-icon-id="library_merge_item"
                            aria-label={getIconAriaLabel('library_merge_item', { subject: item.name })}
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
                    </div>
                  )}

                  {mergeSourceId === item.id && (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--color-line)]">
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
                        className="px-2.5 py-1 rounded-lg bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-semibold"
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
                  )}
                </div>
              ))
            )}
          </div>

          {/* Retired Items */}
          {retiredItems.length > 0 && (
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
      {retiredLibraries.length > 0 && (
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
    </div>
  )
}
