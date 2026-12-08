import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'

export interface PhotoViewerItem {
  id: string
  url: string
  caption?: string
  date?: string
}

export interface PhotoViewerProps {
  photos: PhotoViewerItem[]
  initialIndex?: number
  isOpen: boolean
  onClose: () => void
}

function clampIndex(index: number, length: number): number {
  if (length <= 0) return 0
  return Math.min(length - 1, Math.max(0, index))
}

function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

export const PhotoViewer: React.FC<PhotoViewerProps> = ({
  photos,
  initialIndex = 0,
  isOpen,
  onClose,
}) => {
  const [activeIndex, setActiveIndex] = useState(() => clampIndex(initialIndex, photos.length))
  const touchStartXRef = useRef<number | null>(null)
  const touchStartYRef = useRef<number | null>(null)

  useBackLayer(isOpen, onClose, { scrollLock: true })

  useEffect(() => {
    if (isOpen) {
      setActiveIndex(clampIndex(initialIndex, photos.length))
    }
  }, [isOpen, initialIndex, photos.length])

  const goPrev = useCallback(() => {
    setActiveIndex((prev) => (prev > 0 ? prev - 1 : prev))
  }, [])

  const goNext = useCallback(() => {
    setActiveIndex((prev) => (prev < photos.length - 1 ? prev + 1 : prev))
  }, [photos.length])

  useEffect(() => {
    if (!isOpen) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') {
        e.preventDefault()
        goPrev()
      } else if (e.key === 'ArrowRight') {
        e.preventDefault()
        goNext()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [isOpen, goPrev, goNext])

  if (!isOpen || photos.length === 0) return null

  const safeIdx = clampIndex(activeIndex, photos.length)
  const current = photos[safeIdx]
  const canGoPrev = safeIdx > 0
  const canGoNext = safeIdx < photos.length - 1
  const reducedMotion = prefersReducedMotion()

  const handleTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    const touch = e.touches[0]
    if (!touch) return
    touchStartXRef.current = touch.clientX
    touchStartYRef.current = touch.clientY
  }

  const handleTouchEnd = (e: React.TouchEvent<HTMLDivElement>) => {
    const startX = touchStartXRef.current
    const startY = touchStartYRef.current
    touchStartXRef.current = null
    touchStartYRef.current = null
    const touch = e.changedTouches[0]
    if (startX === null || startY === null || !touch) return
    const dx = touch.clientX - startX
    const dy = touch.clientY - startY
    if (Math.abs(dx) < 45 || Math.abs(dx) < Math.abs(dy)) return
    if (dx < 0) goNext()
    else goPrev()
  }

  return (
    <div
      className="fixed inset-0 z-[95] bg-black/90 flex flex-col justify-between select-none"
      role="dialog"
      aria-modal="true"
      aria-label="Photo viewer"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
    >
      <header className="px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between gap-2 bg-[var(--color-surface)]/95 border-b border-[var(--color-line)] shrink-0">
        <span className="text-xs font-extrabold text-[var(--color-ink)] tabular-nums">
          {safeIdx + 1} / {photos.length}
        </span>
        <button
          type="button"
          data-icon-id="modal_close"
          onClick={onClose}
          aria-label={getIconAriaLabel('modal_close', { subject: 'Photo viewer' })}
          className="min-w-[44px] min-h-[44px] p-2 rounded-full text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:bg-[var(--color-bg)] inline-flex items-center justify-center"
        >
          <X size={18} />
        </button>
      </header>

      <div className="relative flex-1 min-h-0 flex items-center justify-center p-3">
        {canGoPrev && (
          <button
            type="button"
            data-icon-id="photo_prev"
            onClick={goPrev}
            aria-label={getIconAriaLabel('photo_prev')}
            className="absolute left-2 z-10 min-w-[44px] min-h-[44px] rounded-full bg-[var(--color-surface)]/90 border border-[var(--color-line)] text-[var(--color-ink)] shadow-lg inline-flex items-center justify-center"
          >
            <ChevronLeft size={20} />
          </button>
        )}

        <img
          key={current.id}
          src={current.url}
          alt={current.caption || `Archive photo ${safeIdx + 1}`}
          className={`max-w-full max-h-full object-contain rounded-[var(--radius-m)] ${
            reducedMotion ? '' : 'transition-opacity duration-200'
          }`}
        />

        {canGoNext && (
          <button
            type="button"
            data-icon-id="photo_next"
            onClick={goNext}
            aria-label={getIconAriaLabel('photo_next')}
            className="absolute right-2 z-10 min-w-[44px] min-h-[44px] rounded-full bg-[var(--color-surface)]/90 border border-[var(--color-line)] text-[var(--color-ink)] shadow-lg inline-flex items-center justify-center"
          >
            <ChevronRight size={20} />
          </button>
        )}
      </div>

      {(current.caption || current.date) && (
        <footer className="px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] bg-[var(--color-surface)]/95 border-t border-[var(--color-line)] space-y-0.5 shrink-0">
          {current.date && (
            <p className="text-[11px] font-bold text-[var(--color-accent)]">
              {current.date}
            </p>
          )}
          {current.caption && (
            <p className="text-xs text-[var(--color-ink)] leading-snug">
              {current.caption}
            </p>
          )}
        </footer>
      )}
    </div>
  )
}
