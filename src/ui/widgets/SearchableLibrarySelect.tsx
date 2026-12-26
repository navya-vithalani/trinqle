import React, { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Check, ChevronDown, Plus, X } from 'lucide-react'
import type { Item } from '../../data/types'
import { LibraryRepository } from '../../data/repositories'
import { LIMITS } from '../../core/limits'
import { useBackLayer } from '../hooks/useBackLayer'

interface SearchableLibrarySelectProps {
  libraryId: string
  items: Item[]
  value: string
  entryDate?: string
  placeholder?: string
  ariaLabel?: string
  disabled?: boolean
  pulsing?: boolean
  compact?: boolean
  onChange: (itemId: string) => void
  onItemCreated?: (item: Item) => void
}

/**
 * Searchable single-select dropdown for library-backed labels with inline item creation.
 */
export const SearchableLibrarySelect: React.FC<SearchableLibrarySelectProps> = ({
  libraryId,
  items,
  value,
  entryDate,
  placeholder = 'Choose...',
  ariaLabel,
  disabled = false,
  pulsing = false,
  compact = false,
  onChange,
  onItemCreated,
}) => {
  const selectedItem = items.find((it) => it.id === value)
  const [search, setSearch] = useState('')
  const [isOpen, setIsOpen] = useState(false)
  const [creating, setCreating] = useState(false)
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

  useBackLayer(isOpen && !disabled, () => {
    setIsOpen(false)
    setSearch('')
  })

  const updateMenuPosition = useCallback(() => {
    const el = triggerRef.current
    if (!el || typeof window === 'undefined') return
    const rect = el.getBoundingClientRect()
    const viewportW = window.innerWidth
    const viewportH = window.innerHeight
    const desiredWidth = Math.min(Math.max(rect.width, 210), viewportW - 16)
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
    if (!isOpen) return
    updateMenuPosition()

    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node
      if (!containerRef.current?.contains(target) && !menuRef.current?.contains(target)) {
        setIsOpen(false)
        setSearch('')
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

  const trimmed = search.trim()
  const query = trimmed.toLowerCase()
  const filteredItems = items.filter((it) => {
    if (!query) return true
    if (it.name.toLowerCase().includes(query)) return true
    return it.aliases.some((al) => al.toLowerCase().includes(query))
  })
  const exactMatchExists =
    trimmed.length > 0 && items.some((it) => it.name.toLowerCase() === query)

  const handleSelect = (itemId: string) => {
    if (disabled) return
    onChange(itemId)
    setSearch('')
    setIsOpen(false)
  }

  const handleCreate = async () => {
    if (!trimmed || !libraryId || disabled || creating) return
    setCreating(true)
    try {
      const created = await libRepo.createItem(libraryId, trimmed, {
        source: 'entry',
        date: entryDate,
      })
      onItemCreated?.(created)
      onChange(created.id)
      setSearch('')
      setIsOpen(false)
    } finally {
      setCreating(false)
    }
  }

  const displayValue = isOpen ? search : selectedItem?.name ?? ''

  const hasSelectedValue = Boolean(selectedItem && !isOpen)

  return (
    <div ref={containerRef} className="relative min-w-0" data-no-card-swipe="true">
      {hasSelectedValue ? (
        <div
          ref={triggerRef}
          className={`flex items-center justify-between gap-2 border-0 border-b-2 bg-transparent px-0 py-1 min-w-0 ${
            pulsing ? 'border-[var(--color-danger)] core-label-nudge' : 'border-[var(--color-line)]'
          }`}
        >
          <span
            aria-label={ariaLabel}
            className={`flex-1 min-w-0 font-bold text-[var(--color-ink)] break-words whitespace-normal ${
              compact ? 'text-sm' : 'text-lg'
            }`}
          >
            {selectedItem!.name}
            {selectedItem!.retired && (
              <span className="ml-1.5 text-[11px] font-semibold text-[var(--color-ink-soft)]">
                (retired)
              </span>
            )}
          </span>

          {!disabled && (
            <button
              type="button"
              data-icon-id="tag_remove"
              aria-label="Clear label"
              onClick={(e) => {
                e.stopPropagation()
                onChange('')
                setSearch('')
              }}
              className="p-0.5 text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] shrink-0"
            >
              <X size={14} />
            </button>
          )}
        </div>
      ) : (
        <div
          ref={triggerRef}
          onClick={() => {
            if (!disabled) setIsOpen(true)
          }}
          className={`flex items-center gap-1.5 border-0 border-b-2 bg-transparent px-0 py-1 focus-within:border-[var(--color-accent)] cursor-pointer min-w-0 ${
            pulsing ? 'border-[var(--color-danger)] core-label-nudge' : 'border-[var(--color-line)]'
          }`}
        >
          <input
            type="text"
            role="combobox"
            aria-expanded={isOpen}
            aria-label={ariaLabel}
            disabled={disabled}
            maxLength={LIMITS.LIBRARY_ITEM_NAME}
            value={displayValue}
            placeholder={
              isOpen
                ? selectedItem
                  ? `Search (${selectedItem.name}) or type to add...`
                  : 'Search or type to create...'
                : placeholder
            }
            onFocus={() => {
              if (!disabled) {
                setSearch('')
                setIsOpen(true)
              }
            }}
            onChange={(e) => {
              setSearch(e.target.value)
              setIsOpen(true)
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape') {
                setIsOpen(false)
                setSearch('')
              } else if (e.key === 'Enter') {
                e.preventDefault()
                if (trimmed && !exactMatchExists) {
                  void handleCreate()
                } else if (filteredItems.length > 0) {
                  handleSelect(filteredItems[0].id)
                }
              }
            }}
            className={`flex-1 min-w-0 bg-transparent font-bold text-[var(--color-ink)] placeholder:font-semibold placeholder:text-[var(--color-ink-soft)]/55 focus:outline-none ${
              compact ? 'text-sm' : 'text-lg'
            }`}
          />

          {value && !disabled && (
            <button
              type="button"
              data-icon-id="tag_remove"
              aria-label="Clear label"
              onClick={(e) => {
                e.stopPropagation()
                onChange('')
                setSearch('')
              }}
              className="p-0.5 text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] shrink-0"
            >
              <X size={14} />
            </button>
          )}

          <ChevronDown size={15} className="text-[var(--color-ink-soft)] shrink-0" />
        </div>
      )}

      {isOpen &&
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
                menuPos ? 'z-[90]' : 'absolute left-0 right-0 top-full mt-1 z-[90]'
              } bg-[var(--color-surface)] border-2 border-[var(--color-line)] rounded-[var(--radius-m)] shadow-xl max-h-[52dvh] overflow-y-auto divide-y divide-[var(--color-line)]`}
            >
              {trimmed && !exactMatchExists && (
                <button
                  type="button"
                  disabled={creating}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => void handleCreate()}
                  className="w-full text-left p-2.5 text-xs font-semibold text-[var(--color-accent)] hover:bg-[var(--color-bg)] flex items-center gap-1.5"
                >
                  <Plus size={14} className="shrink-0" />
                  <span className="break-words">Create &ldquo;{trimmed}&rdquo;</span>
                </button>
              )}

              {filteredItems.map((it) => {
                const isSelected = it.id === value
                return (
                  <button
                    key={it.id}
                    type="button"
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => handleSelect(it.id)}
                    className={`w-full text-left p-2.5 text-xs font-medium flex items-center justify-between gap-2 hover:bg-[var(--color-bg)] transition-colors ${
                      isSelected ? 'font-bold text-[var(--color-accent)]' : 'text-[var(--color-ink)]'
                    }`}
                  >
                    <span className="break-words min-w-0">
                      {it.name}
                      {it.retired && (
                        <span className="ml-1 text-[10px] font-semibold text-[var(--color-ink-soft)]">
                          (retired)
                        </span>
                      )}
                    </span>
                    {isSelected && <Check size={14} className="shrink-0" />}
                  </button>
                )
              })}

              {filteredItems.length === 0 && !trimmed && (
                <div className="p-3 text-xs text-[var(--color-ink-soft)] text-center italic">
                  No items yet. Type above to create one.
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
