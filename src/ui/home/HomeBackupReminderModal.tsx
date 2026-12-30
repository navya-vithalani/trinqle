import React, { useState } from 'react'
import { Download, FileArchive, HardDrive, X } from 'lucide-react'
import {
  exportBackupV5Blob,
  stampLastBackupTimestamp,
  type BackupStatusInfo,
} from '../../core/backupV5'
import { downloadOrShareFile } from '../../core/export'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'

interface HomeBackupReminderModalProps {
  isOpen: boolean
  status: BackupStatusInfo | null
  onClose: () => void
  onBackedUp?: () => void
}

export const HomeBackupReminderModal: React.FC<HomeBackupReminderModalProps> = ({
  isOpen,
  status,
  onClose,
  onBackedUp,
}) => {
  const [exportingKind, setExportingKind] = useState<'full' | 'data' | null>(null)

  useBackLayer(isOpen, onClose, { scrollLock: true })

  if (!isOpen || !status || !status.isOverdue) return null

  const message =
    status.overdueReason === 'chapters' || status.overdueReason === 'both'
      ? `${status.closedChaptersSinceFullBackup} chapters have closed since your last full backup.`
      : status.lastDataBackupAt && status.daysSinceDataBackup !== null
        ? `It has been ${status.daysSinceDataBackup} days since your last data backup.`
        : '30+ days have passed without a data backup.'

  const handleExport = async (includeMedia: boolean) => {
    setExportingKind(includeMedia ? 'full' : 'data')
    try {
      const res = await exportBackupV5Blob({ includeMedia })
      const outcome = await downloadOrShareFile(res.filename, res.blob)
      if (outcome !== 'cancelled') {
        await stampLastBackupTimestamp(includeMedia, res.manifest.createdAt)
        onBackedUp?.()
        onClose()
      }
    } finally {
      setExportingKind(null)
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Backup overdue"
        className="w-full max-w-sm rounded-[var(--radius-l)] border-2 border-[var(--color-warn)]/60 bg-[var(--color-surface)] p-4 space-y-3.5 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--color-line)]">
          <div className="flex items-center gap-2">
            <HardDrive size={16} className="text-[var(--color-warn)]" />
            <h2 className="text-sm font-extrabold text-[var(--color-ink)]">Backup overdue</h2>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            aria-label={getIconAriaLabel('modal_close', { subject: 'Backup overdue' })}
            onClick={onClose}
            className="p-1.5 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)]"
          >
            <X size={14} />
          </button>
        </div>

        <p className="text-xs font-semibold text-[var(--color-ink)] leading-relaxed">{message}</p>

        <div className="flex gap-2">
          <button
            type="button"
            disabled={exportingKind !== null}
            onClick={() => void handleExport(false)}
            className="flex-1 py-2.5 px-3 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Download size={13} className="text-[var(--color-accent)]" />
            <span>{exportingKind === 'data' ? 'Saving...' : 'Data backup'}</span>
          </button>
          <button
            type="button"
            disabled={exportingKind !== null}
            onClick={() => void handleExport(true)}
            className="flex-1 py-2.5 px-3 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <FileArchive size={13} />
            <span>{exportingKind === 'full' ? 'Saving...' : 'Full backup'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
