import React, { useState, useEffect, useRef } from 'react'
import { Plus, X, ChevronDown, Check } from 'lucide-react'
import type { LibraryConfig, Item } from '../../data/types'
import { LibraryRepository } from '../../data/repositories'
import { LIMITS } from '../../core/limits'

interface LibraryWidgetProps {
  label: string
  value: string | string[] | undefined
  config?: LibraryConfig
  onChange: (val: string[]) => void
  disabled?: boolean
  isCore?: boolean
  isPulsing?: boolean
}

export const LibraryWidget: React.FC<LibraryWidgetProps> = ({
  label,
  value,
  config,
  onChange,
  disabled,
  isCore,
  isPulsing,
}) => {
  const libraryId = config?.libraryId || ''
  const isMulti = config?.multi ?? false
  const isCreatable = config?.creatable ?? true

  const [items, setItems] = useState<Item[]>([])
  const [search, setSearch] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)
  const libRepo = useRef(new LibraryRepository()).current

  useEffect(() => {
    if (!libraryId) return
    let active = true
    libRepo
      .getItems(libraryId)
      .then((allItems) => {
        if (!active) return
        setItems(allItems)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [libraryId, libRepo])

  // Close dropdown on click outside
  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false)
      }
    }
    document.addEventListener('mousedown', handleOutside)
    return () => document.removeEventListener('mousedown', handleOutside)
  }, [])

  const itemById = new Map(items.map((i) => [i.id, i]))
  const itemByNameLower = new Map(items.map((i) => [i.name.toLowerCase(), i]))

  // Normalize incoming value (IDs or legacy item names) into Item IDs
  const rawTokens: string[] = Array.isArray(value)
    ? value.filter((v): v is string => typeof v === 'string' && v.length > 0)
    : typeof value === 'string' && value.length > 0
      ? [value]
      : []

  const selectedIds: string[] = rawTokens.map((tok) => {
    if (itemById.has(tok)) return tok
    const byName = itemByNameLower.get(tok.toLowerCase())
    return byName ? byName.id : tok
  })

  const toggleItem = (itemId: string) => {
    if (disabled) return

    if (isMulti) {
      if (selectedIds.includes(itemId)) {
        onChange(selectedIds.filter((id) => id !== itemId))
      } else {
        onChange([...selectedIds, itemId])
      }
    } else {
      if (selectedIds.includes(itemId)) {
        onChange([])
      } else {
        onChange([itemId])
        setIsOpen(false)
      }
    }
    setSearch('')
  }

  const removeItem = (itemId: string) => {
    if (disabled) return
    onChange(selectedIds.filter((id) => id !== itemId))
  }

  const handleCreate = async () => {
    const trimmed = search.trim()
    if (!trimmed || !libraryId) return

    const newItem = await libRepo.createItem(libraryId, trimmed)
    setItems((prev) => [...prev, newItem])
    toggleItem(newItem.id)
    setSearch('')
  }

  const filteredItems = items.filter((i) =>
    i.name.toLowerCase().includes(search.toLowerCase())
  )

  const exactMatchExists = items.some(
    (i) => i.name.toLowerCase() === search.trim().toLowerCase()
  )

  const labelClass = `${isCore ? 'core-label-glow' : 'font-semibold text-[var(--color-ink)]'} ${
    isPulsing ? 'core-label-nudge' : ''
  }`

  return (
    <div
      className="p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)]/40 space-y-1.5 h-full flex flex-col justify-between min-w-0"
      ref={containerRef}
    >
      <span className={`text-xs leading-tight ${labelClass}`}>{label}</span>

      {/* Selected Items Chips */}
      {selectedIds.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pb-1">
          {selectedIds.map((itemId) => {
            const resolvedName = itemById.get(itemId)?.name || itemId
            return (
              <span
                key={itemId}
                className="inline-flex items-center space-x-1 py-1 px-2.5 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent)] text-xs font-semibold shadow-xs max-w-full"
              >
                <span className="truncate">{resolvedName}</span>
                <button
                  type="button"
                  data-icon-id="tag_remove"
                  aria-label={`Remove ${resolvedName}`}
                  disabled={disabled}
                  onClick={(e) => {
                    e.stopPropagation()
                    removeItem(itemId)
                  }}
                  className="hover:opacity-80 shrink-0"
                >
                  <X size={12} />
                </button>
              </span>
            )
          })}
        </div>
      )}

      {/* Input container with dropdown trigger */}
      <div className="relative min-w-0">
        <div
          onClick={() => !disabled && setIsOpen(true)}
          className="flex items-center gap-1.5 border-2 border-[var(--color-line)] rounded-[var(--radius-pill)] bg-[var(--color-bg)] px-2.5 py-1.5 focus-within:border-[var(--color-accent)] cursor-pointer min-w-0"
        >
          <input
            type="text"
            maxLength={LIMITS.LIBRARY_ITEM_NAME}
            value={search}
            disabled={disabled}
            placeholder={selectedIds.length === 0 ? 'Select or type...' : 'Add more...'}
            onFocus={() => setIsOpen(true)}
            onChange={(e) => {
              setSearch(e.target.value)
              setIsOpen(true)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                if (!exactMatchExists && search.trim() && isCreatable) {
                  handleCreate()
                } else if (filteredItems.length > 0) {
                  toggleItem(filteredItems[0].id)
                }
              }
            }}
            className="flex-1 min-w-0 text-xs bg-transparent text-[var(--color-ink)] focus:outline-none truncate"
          />
          <ChevronDown size={14} className="text-[var(--color-ink-soft)] shrink-0" />
        </div>

        {/* Floating Dropdown Menu */}
        {isOpen && (
          <div className="absolute left-0 right-0 top-full mt-1 z-30 bg-[var(--color-surface)] border-2 border-[var(--color-line)] rounded-[var(--radius-m)] shadow-xl max-h-48 overflow-y-auto divide-y divide-[var(--color-line)]">
            {isCreatable && search.trim() && !exactMatchExists && (
              <button
                type="button"
                onClick={handleCreate}
                className="w-full text-left p-2.5 text-xs font-semibold text-[var(--color-accent)] hover:bg-[var(--color-bg)] flex items-center space-x-1.5"
              >
                <Plus size={14} />
                <span>Create "{search.trim()}"</span>
              </button>
            )}

            {filteredItems.map((item) => {
              const isSelected = selectedIds.includes(item.id)
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => toggleItem(item.id)}
                  className={`w-full text-left p-2.5 text-xs font-medium flex items-center justify-between gap-2 hover:bg-[var(--color-bg)] transition-colors ${
                    isSelected ? 'font-bold text-[var(--color-accent)]' : 'text-[var(--color-ink)]'
                  }`}
                >
                  <span className="truncate min-w-0">{item.name}</span>
                  {isSelected && <Check size={14} className="shrink-0" />}
                </button>
              )
            })}

            {filteredItems.length === 0 && (!isCreatable || !search.trim()) && (
              <div className="p-3 text-xs text-[var(--color-ink-soft)] text-center italic">
                No items found. Type to add one.
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
