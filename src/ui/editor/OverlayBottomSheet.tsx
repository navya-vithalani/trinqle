import React, { useEffect, useState } from 'react'
import { X } from 'lucide-react'

interface OverlayBottomSheetProps {
  isOpen: boolean
  title: string
  headerActions?: React.ReactNode
  scrollTargetId?: string
  onClose: () => void
  children: React.ReactNode
}

/**
 * Unobtrusive ~1/3 screen-height floating bottom tray.
 * No backdrop blocks pointer/scroll events so the user can freely scroll the form,
 * switch section tabs, or tap other parts/questions while the tray stays open.
 */
export const OverlayBottomSheet: React.FC<OverlayBottomSheetProps> = ({
  isOpen,
  title,
  headerActions,
  scrollTargetId,
  onClose,
  children,
}) => {
  const [keyboardOffsetPx, setKeyboardOffsetPx] = useState(0)
  const [viewportHeightPx, setViewportHeightPx] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 800
  )

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return

    const updateViewport = () => {
      const vv = window.visualViewport
      if (vv) {
        const obscuredBottom = Math.max(
          0,
          Math.round(window.innerHeight - (vv.height + vv.offsetTop))
        )
        setKeyboardOffsetPx(obscuredBottom)
        setViewportHeightPx(Math.round(vv.height))
      } else {
        setKeyboardOffsetPx(0)
        setViewportHeightPx(window.innerHeight)
      }
    }

    updateViewport()
    window.visualViewport?.addEventListener('resize', updateViewport)
    window.visualViewport?.addEventListener('scroll', updateViewport)
    window.addEventListener('resize', updateViewport)

    return () => {
      window.visualViewport?.removeEventListener('resize', updateViewport)
      window.visualViewport?.removeEventListener('scroll', updateViewport)
      window.removeEventListener('resize', updateViewport)
    }
  }, [isOpen])

  // Keep the tapped tile/question scrolled comfortably above the bottom tray
  useEffect(() => {
    if (!isOpen || !scrollTargetId || typeof document === 'undefined') return
    const timer = window.setTimeout(() => {
      const el = document.getElementById(scrollTargetId)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }, 50)
    return () => window.clearTimeout(timer)
  }, [isOpen, scrollTargetId])

  if (!isOpen) return null

  const bottomOffset = keyboardOffsetPx > 0 ? keyboardOffsetPx : 64
  const bottomCss =
    keyboardOffsetPx > 0 ? `${keyboardOffsetPx}px` : 'calc(4rem + env(safe-area-inset-bottom))'
  const availableAboveBar = Math.max(200, viewportHeightPx - bottomOffset - 56)
  const maxTrayHeight = Math.min(320, availableAboveBar, Math.round(viewportHeightPx * 0.36))

  return (
    <div className="fixed inset-x-0 bottom-0 z-50 pointer-events-none flex justify-center">
      <div
        role="dialog"
        aria-modal="false"
        aria-label={title}
        style={{
          bottom: bottomCss,
          maxHeight: `${maxTrayHeight}px`,
        }}
        className="fixed w-full max-w-[440px] pointer-events-auto bg-[var(--color-surface)] border-2 border-[var(--color-line)] rounded-[var(--radius-l)] shadow-[0_-8px_28px_rgba(0,0,0,0.16)] flex flex-col overflow-hidden transition-[bottom] duration-150"
      >
        <div className="flex items-center justify-between gap-2 px-3 py-2 border-b border-[var(--color-line)] bg-[var(--color-bg)]/90 shrink-0">
          <h3 className="text-xs font-bold text-[var(--color-ink)] break-words min-w-0 flex-1">
            {title}
          </h3>
          <div className="flex items-center gap-1.5 shrink-0">
            {headerActions}
            <button
              type="button"
              data-icon-id="modal_close"
              onClick={onClose}
              aria-label="Close sheet"
              className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-surface)] active:scale-95"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-3 py-2.5 space-y-2.5">{children}</div>
      </div>
    </div>
  )
}
