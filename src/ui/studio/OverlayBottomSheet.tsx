import React, { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { getIconAriaLabel } from '../../core/iconRegistry'

interface OverlayBottomSheetProps {
  isOpen: boolean
  title: string
  headerActions?: React.ReactNode
  scrollTargetId?: string
  onClose: () => void
  children: React.ReactNode
}

/**
 * Unobtrusive ~1/3 screen-height floating bottom tray for editing Studio
 * Trinkets and Qubits without blocking background Bento form scrolling/tapping.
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

  useEffect(() => {
    if (!isOpen || !scrollTargetId || typeof document === 'undefined') return
    const timer = window.setTimeout(() => {
      const el = document.getElementById(scrollTargetId)
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }, 50)
    return () => window.clearTimeout(timer)
  }, [isOpen, scrollTargetId])

  if (!isOpen) return null

  const bottomOffset = keyboardOffsetPx > 0 ? keyboardOffsetPx : 68
  const bottomCss =
    keyboardOffsetPx > 0 ? `${keyboardOffsetPx}px` : 'calc(4.25rem + env(safe-area-inset-bottom))'
  const availableAboveBar = Math.max(200, viewportHeightPx - bottomOffset - 56)
  const maxTrayHeight = Math.min(340, availableAboveBar, Math.round(viewportHeightPx * 0.38))

  return (
    <div
      style={{ bottom: bottomCss }}
      className="fixed inset-x-0 z-40 px-2 pb-1 pointer-events-none"
    >
      <div
        role="region"
        aria-label={title}
        style={{ maxHeight: `${maxTrayHeight}px` }}
        className="w-full max-w-md mx-auto bg-[var(--color-surface)] rounded-2xl border-2 border-[var(--color-accent)] shadow-2xl flex flex-col overflow-hidden pointer-events-auto"
      >
        <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2 border-b border-[var(--color-line)] bg-[var(--color-bg)]">
          <div className="flex items-center gap-1.5 min-w-0">
            <span className="w-6 h-1 rounded-full bg-[var(--color-line)] shrink-0 mr-1" />
            <h3 className="text-xs font-bold text-[var(--color-ink)] truncate">{title}</h3>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {headerActions}
            <button
              type="button"
              data-icon-id="modal_close"
              aria-label={getIconAriaLabel('modal_close')}
              onClick={onClose}
              className="p-1 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]"
            >
              <X size={13} />
            </button>
          </div>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-2.5 space-y-3">{children}</div>
      </div>
    </div>
  )
}
