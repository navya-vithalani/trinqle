import React, { useState, useEffect, useRef, useCallback } from 'react'
import { createPortal } from 'react-dom'
import { Plus, X, ChevronDown, Check } from 'lucide-react'
import type { LibraryQubitConfig, Item } from '../../data/types'
import { LibraryRepository } from '../../data/repositories'
import { LIMITS } from '../../core/limits'
import { useBackLayer } from '../hooks/useBackLayer'

interface LibraryWidgetProps {
  label: string
  value: string | string[] | undefined
  config?: LibraryQubitConfig
  entryDate?: string
  onChange: (val: string[]) => void
  disabled?: boolean
  isCore?: boolean
  isPulsing?: boolean
}

export const LibraryWidget: React.FC<LibraryWidgetProps> = ({
  label,
  value,
  config,
  entryDate,
  onChange,
  disabled,
  isCore,
  isPulsing,
}) => {
  const libraryId = config?.libraryId || ''
  const isMulti = config?.multi ?? false
  const isCreatable = config?.creatable ?? true
  const maxSelections = isMulti && typeof config?.max === 'number' && config.max > 0 ? config.max : undefined

  const [items, setItems] = useState<Item[]>([])
  const [search, setSearch] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [menuPos, setMenuPos] = useState<{
    top: number
    left: number
    width: number
    openUpward: boolean
  } | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const libRepo = useRef(new LibraryRepository()).current

  useBackLayer(isOpen && !disabled, () => setIsOpen(false))

  const updateMenuPosition = useCallback(() => {
    const el = triggerRef.current
    if (!el || typeof window === 'undefined') return
    const rect = el.getBoundingClientRect()
    const viewportW = window.innerWidth
    const viewportH = window.innerHeight
    const desiredWidth = Math.min(Math.max(rect.width, 190), viewportW - 16)
    const clampedLeft = Math.max(8, Math.min(rect.left, viewportW - desiredWidth - 8))
    const spaceBelow = viewportH - rect.bottom
    const openUpward = spaceBelow < 180 && rect.top > spaceBelow
    setMenuPos({
      top: openUpward ? rect.top - 4 : rect.bottom + 4,
      left: clampedLeft,
      width: desiredWidth,
      openUpward,
    })
  }, [])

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

  // Position floating dropdown and close on click outside
  useEffect(() => {
    if (!isOpen) return
    updateMenuPosition()

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node
      const insideTrigger = containerRef.current?.contains(target)
      const insideMenu = menuRef.current?.contains(target)
      if (!insideTrigger && !insideMenu) {
        setIsOpen(false)
      }
    }
    const handleReposition = () => updateMenuPosition()

    document.addEventListener('mousedown', handleOutside)
    window.addEventListener('resize', handleReposition)
    window.addEventListener('scroll', handleReposition, true)
    return () => {
      document.removeEventListener('mousedown', handleOutside)
      window.removeEventListener('resize', handleReposition)
      window.removeEventListener('scroll', handleReposition, true)
    }
  }, [isOpen, updateMenuPosition])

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

  const atMaxLimit = Boolean(
    isMulti && maxSelections !== undefined && selectedIds.length >= maxSelections
  )

  const toggleItem = (itemId: string) => {
    if (disabled) return

    if (isMulti) {
      if (selectedIds.includes(itemId)) {
        onChange(selectedIds.filter((id) => id !== itemId))
      } else if (!atMaxLimit) {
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
    if (!trimmed || !libraryId || atMaxLimit) return

    const newItem = await libRepo.createItem(libraryId, trimmed, {
      source: 'entry',
      date: entryDate,
    })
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
                <span className="break-words">{resolvedName}</span>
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

      {/* Input container with dropdown trigger (hidden on single-select once an item is chosen) */}
      {(isMulti || selectedIds.length === 0) && (
        <div className="relative min-w-0">
          <div
            ref={triggerRef}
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
              className="flex-1 min-w-0 text-xs bg-transparent text-[var(--color-ink)] focus:outline-none break-words whitespace-normal"
            />
            <ChevronDown size={14} className="text-[var(--color-ink-soft)] shrink-0" />
          </div>
        </div>
      )}

      {/* Portaled Floating Dropdown Menu (escapes card overflow/carousel clipping) */}
      {isOpen && (isMulti || selectedIds.length === 0) &&
          (() => {
            const dropdownBody = (
              <div
                ref={menuRef}
                style={
                  menuPos
                    ? {
                        position: 'fixed',
                        top: menuPos.top,
                        left: menuPos.left,
                        width: menuPos.width,
                        transform: menuPos.openUpward ? 'translateY(-100%)' : undefined,
                      }
                    : undefined
                }
                className={`${
                  menuPos ? 'z-[80]' : 'absolute left-0 right-0 top-full mt-1 z-[80]'
                } bg-[var(--color-surface)] border-2 border-[var(--color-line)] rounded-[var(--radius-m)] shadow-xl max-h-48 overflow-y-auto divide-y divide-[var(--color-line)]`}
              >
                {atMaxLimit && (
                  <div className="px-2.5 py-1.5 text-[10px] font-semibold text-[var(--color-ink-soft)] bg-[var(--color-bg)]">
                    Limit reached (max {maxSelections}). Remove one to change picks.
                  </div>
                )}

                {isCreatable && !atMaxLimit && search.trim() && !exactMatchExists && (
                  <button
                    type="button"
                    onClick={handleCreate}
                    className="w-full text-left p-2.5 text-xs font-semibold text-[var(--color-accent)] hover:bg-[var(--color-bg)] flex items-center space-x-1.5"
                  >
                    <Plus size={14} />
                    <span className="break-words">Create &ldquo;{search.trim()}&rdquo;</span>
                  </button>
                )}

                {filteredItems.map((item) => {
                  const isSelected = selectedIds.includes(item.id)
                  const optionDisabled = !isSelected && atMaxLimit
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={optionDisabled}
                      onClick={() => toggleItem(item.id)}
                      className={`w-full text-left p-2.5 text-xs font-medium flex items-center justify-between gap-2 transition-colors ${
                        optionDisabled
                          ? 'opacity-45 cursor-not-allowed'
                          : 'hover:bg-[var(--color-bg)]'
                      } ${
                        isSelected ? 'font-bold text-[var(--color-accent)]' : 'text-[var(--color-ink)]'
                      }`}
                    >
                      <span className="break-words min-w-0">{item.name}</span>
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
            )

            return typeof document !== 'undefined'
              ? createPortal(dropdownBody, document.body)
              : dropdownBody
          })()}
    </div>
  )
}
