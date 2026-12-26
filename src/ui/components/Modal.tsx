import React from 'react'
import { X } from 'lucide-react'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'
import { useVisualViewportInset } from '../hooks/useVisualViewportInset'

export interface ModalProps {
  isOpen: boolean
  onClose: () => void
  title?: string
  subtitle?: string
  headerIcon?: React.ReactNode
  headerActions?: React.ReactNode
  ariaLabel?: string
  size?: 'sm' | 'md' | 'lg' | 'full'
  showCloseButton?: boolean
  blockBack?: boolean
  footer?: React.ReactNode
  children: React.ReactNode
  zIndexClass?: string
  className?: string
  bodyClassName?: string
  footerClassName?: string
}

const SIZE_CLASSES: Record<NonNullable<ModalProps['size']>, string> = {
  sm: 'max-w-sm',
  md: 'max-w-md',
  lg: 'max-w-lg',
  full: 'max-w-lg h-[92dvh]',
}

/**
 * Shared modal/dialog shell standardizing backdrop, scroll lock, Android Back-stack
 * handling, visual-viewport keyboard safety, accessible labeling, and non-truncating headers.
 */
export const Modal: React.FC<ModalProps> = ({
  isOpen,
  onClose,
  title,
  subtitle,
  headerIcon,
  headerActions,
  ariaLabel,
  size = 'md',
  showCloseButton = true,
  blockBack = false,
  footer,
  children,
  zIndexClass = 'z-50',
  className = '',
  bodyClassName = '',
  footerClassName = '',
}) => {
  useBackLayer(isOpen, onClose, { blockBack, scrollLock: true })
  const { maxModalHeight } = useVisualViewportInset(isOpen)

  if (!isOpen) return null

  return (
    <div
      className={`fixed inset-0 ${zIndexClass} flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs`}
      role="dialog"
      aria-modal="true"
      aria-label={ariaLabel || title || 'Dialog'}
      onClick={blockBack ? undefined : onClose}
    >
      <div
        className={`w-full ${SIZE_CLASSES[size]} flex flex-col overflow-hidden rounded-[var(--radius-l)] bg-[var(--color-surface)] border border-[var(--color-line)] shadow-xl ${className}`}
        style={{ maxHeight: maxModalHeight }}
        onClick={(e) => e.stopPropagation()}
      >
        {(title || headerActions || showCloseButton) && (
          <div className="shrink-0 flex items-start justify-between gap-3 px-4 pt-4 pb-3 border-b border-[var(--color-line)]">
            <div className="flex items-start gap-2.5 min-w-0 flex-1">
              {headerIcon && <div className="shrink-0 mt-0.5">{headerIcon}</div>}
              <div className="min-w-0 flex-1">
                {title && (
                  <h2 className="text-sm font-extrabold text-[var(--color-ink)] break-words whitespace-normal leading-snug">
                    {title}
                  </h2>
                )}
                {subtitle && (
                  <p className="mt-0.5 text-xs text-[var(--color-muted)] break-words whitespace-normal">
                    {subtitle}
                  </p>
                )}
              </div>
            </div>
            {(headerActions || (showCloseButton && !blockBack)) && (
              <div className="shrink-0 flex items-center gap-1">
                {headerActions}
                {showCloseButton && !blockBack && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label={getIconAriaLabel('modal_close')}
                    data-icon-id="modal_close"
                    className="shrink-0 p-1.5 rounded-full text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:bg-[var(--color-bg)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
                  >
                    <X size={16} />
                  </button>
                )}
              </div>
            )}
          </div>
        )}

        <div className={`flex-1 min-h-0 overflow-y-auto px-4 py-3 ${bodyClassName}`}>
          {children}
        </div>

        {footer && (
          <div className={`shrink-0 px-4 py-3 border-t border-[var(--color-line)] bg-[var(--color-surface)] ${footerClassName}`}>
            {footer}
          </div>
        )}
      </div>
    </div>
  )
}

export interface ConfirmDialogProps {
  isOpen: boolean
  title: string
  message: React.ReactNode
  confirmLabel?: string
  cancelLabel?: string
  danger?: boolean
  busy?: boolean
  ariaLabel?: string
  zIndexClass?: string
  onConfirm: () => void
  onCancel: () => void
}

export const ConfirmDialog: React.FC<ConfirmDialogProps> = ({
  isOpen,
  title,
  message,
  confirmLabel = 'Confirm',
  cancelLabel = 'Cancel',
  danger = false,
  busy = false,
  ariaLabel,
  zIndexClass = 'z-[70]',
  onConfirm,
  onCancel,
}) => (
  <Modal
    isOpen={isOpen}
    onClose={onCancel}
    title={title}
    ariaLabel={ariaLabel || title}
    size="sm"
    showCloseButton={false}
    zIndexClass={zIndexClass}
    footer={
      <div className="flex items-center justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          disabled={busy}
          className="px-3.5 py-2 rounded-[var(--radius-m)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)] hover:bg-[var(--color-bg)] disabled:opacity-50"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={busy}
          className={`px-3.5 py-2 rounded-[var(--radius-m)] text-xs font-bold disabled:opacity-50 ${
            danger
              ? 'bg-[var(--color-danger)] text-[var(--color-on-danger)]'
              : 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
          }`}
        >
          {confirmLabel}
        </button>
      </div>
    }
  >
    <div className="text-xs text-[var(--color-ink-soft)] leading-relaxed break-words whitespace-normal">
      {message}
    </div>
  </Modal>
)
