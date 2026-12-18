import React, { useState } from 'react'
import { AlertTriangle, Trash2, X } from 'lucide-react'
import { deleteOldV2Data } from '../../core/legacyCleanup'
import { useBackLayer } from '../hooks/useBackLayer'

interface OldDataNoticeModalProps {
  isOpen: boolean
  onClose: () => void
  onDeleted: (msg: string) => void
}

export const OldDataNoticeModal: React.FC<OldDataNoticeModalProps> = ({
  isOpen,
  onClose,
  onDeleted,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  if (!isOpen) return null

  const handleDeleteOld = async () => {
    setBusy(true)
    try {
      await deleteOldV2Data()
      onDeleted('Old v2 database cleared (v3 snapshots kept)')
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[var(--color-ink)]/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Old v2 data notice"
    >
      <div className="w-full max-w-sm rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-5 space-y-4 shadow-2xl">
        <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-2.5">
          <div className="flex items-center gap-2">
            <AlertTriangle size={18} className="text-[var(--color-warn)]" />
            <h3 className="text-sm font-extrabold text-[var(--color-ink)]">Old v2 Data Found</h3>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            aria-label="Dismiss old data notice"
            onClick={onClose}
            className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-line)]/50"
          >
            <X size={18} />
          </button>
        </div>

        <div className="space-y-2 text-xs text-[var(--color-ink-soft)] leading-relaxed">
          <p>
            An older Trinqle v2 database (<span className="font-mono text-[var(--color-ink)]">trinqle_db</span>) is still on this device.
          </p>
          <p>
            v3 uses a new database and does not migrate v2 answers automatically. If you want to keep past v2 Storybooks, export their chapter ZIPs in v2 first and import them under <strong className="text-[var(--color-ink)]">Archive → Import ZIP</strong>.
          </p>
          <p className="text-[var(--color-danger)] font-semibold">
            Deleting old data cannot be undone. Only v2 data and v2 snapshots are removed; your v3 data stays untouched.
          </p>
        </div>

        {!confirming ? (
          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)]"
            >
              Keep for now
            </button>
            <button
              type="button"
              onClick={() => setConfirming(true)}
              className="flex-1 py-2 rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Trash2 size={13} />
              <span>Delete old data</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2 pt-1">
            <p className="text-[11px] font-bold text-[var(--color-danger)] text-center">
              Confirm permanent deletion of v2 data?
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirming(false)}
                className="flex-1 py-2 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleDeleteOld()}
                className="flex-1 py-2 rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-accent,white)] text-xs font-bold"
              >
                {busy ? 'Deleting...' : 'Confirm delete'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
