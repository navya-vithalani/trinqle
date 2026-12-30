import React, { useEffect, useState } from 'react'
import { X } from 'lucide-react'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'

interface OverlayBottomSheetProps {
  isOpen: boolean
  title: string
  headerActions?: React.ReactNode
  scrollTargetId?: string
  variant?: 'bottom' | 'center'
  onDone?: () => void
  doneLabel?: string
  onClose: () => void
  children: React.ReactNode
}

/**
 * Unobtrusive bottom-anchored drawer for editing existing Studio items, OR centered
 * modal with background scroll lock and a prominent bottom Done button when creating
 * a new item.
 */
export const OverlayBottomSheet: React.FC<OverlayBottomSheetProps> = ({
  isOpen,
  title,
  headerActions,
  scrollTargetId,
  variant = 'bottom',
  onDone,
  doneLabel = 'Done',
  onClose,
  children,
}) => {
  const [keyboardOffsetPx, setKeyboardOffsetPx] = useState(0)
  const [viewportHeightPx, setViewportHeightPx] = useState<number>(() =>
    typeof window !== 'undefined' ? window.innerHeight : 800
  )

  useBackLayer(isOpen && variant === 'center', onClose, { scrollLock: true })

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
    if (!isOpen || !scrollTargetId || variant === 'center' || typeof document === 'undefined') return
    const timer = window.setTimeout(() => {
      const el = document.getElementById(scrollTargetId)
      if (el && typeof el.scrollIntoView === 'function') {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
      }
    }, 50)
    return () => window.clearTimeout(timer)
  }, [isOpen, scrollTargetId, variant])

  // Keep focused input visible above the virtual keyboard inside bottom sheets & centered creation dialogs
  useEffect(() => {
    if (!isOpen || typeof document === 'undefined') return
    const handleFocusIn = (ev: FocusEvent) => {
      const target = ev.target
      if (
        !(target instanceof HTMLInputElement) &&
        !(target instanceof HTMLTextAreaElement) &&
        !(target instanceof HTMLSelectElement)
      ) {
        return
      }
      window.setTimeout(() => {
        if (typeof target.scrollIntoView === 'function') {
          target.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
        }
      }, 220)
    }
    document.addEventListener('focusin', handleFocusIn)
    return () => document.removeEventListener('focusin', handleFocusIn)
  }, [isOpen])

  if (!isOpen) return null

  const header = (
    <div className="shrink-0 flex items-center justify-between gap-2 px-3.5 py-2 border-b border-[var(--color-line)] bg-[var(--color-bg)]">
      <h3 className="text-xs font-bold text-[var(--color-ink)] break-words min-w-0 flex-1">
        {title}
      </h3>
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
  )

  if (variant === 'center') {
    const centerMaxH =
      keyboardOffsetPx > 0
        ? `${Math.max(240, viewportHeightPx - 24)}px`
        : '85dvh'
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={keyboardOffsetPx > 0 ? { paddingBottom: `${keyboardOffsetPx + 12}px` } : undefined}
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/45 backdrop-blur-xs"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          style={{ maxHeight: centerMaxH }}
          className="w-full max-w-[440px] bg-[var(--color-surface)] border-2 border-[var(--color-line)] rounded-[var(--radius-xl)] shadow-2xl flex flex-col overflow-hidden"
        >
          {header}
          <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-3 space-y-2.5 touch-pan-y">
            {children}
          </div>
          {onDone && (
            <div className="shrink-0 px-3.5 py-3 border-t border-[var(--color-line)] bg-[var(--color-bg)]">
              <button
                type="button"
                onClick={onDone}
                className="w-full py-2.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-sm font-bold shadow-sm hover:opacity-95 active:scale-[0.99] transition-all"
              >
                {doneLabel}
              </button>
            </div>
          )}
        </div>
      </div>
    )
  }

  const bottomOffset = keyboardOffsetPx > 0 ? keyboardOffsetPx : 0
  const bottomCss = keyboardOffsetPx > 0 ? `${keyboardOffsetPx}px` : '0px'
  const availableAboveBar = Math.max(200, viewportHeightPx - bottomOffset - 32)
  const maxTrayHeight = Math.min(340, availableAboveBar, Math.round(viewportHeightPx * 0.42))

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 pointer-events-none flex justify-center">
      <div
        role="region"
        aria-label={title}
        style={{
          bottom: bottomCss,
          maxHeight: `${maxTrayHeight}px`,
        }}
        className="fixed w-full max-w-[440px] pointer-events-auto bg-[var(--color-surface)] border-t-2 border-x-2 border-b-0 border-[var(--color-line)] rounded-t-2xl shadow-2xl flex flex-col overflow-hidden pb-[env(safe-area-inset-bottom)]"
      >
        {header}
        <div className="flex-1 min-h-0 overflow-y-auto px-3.5 py-2.5 space-y-2.5">{children}</div>
      </div>
    </div>
  )
}
