import React, { useState } from 'react'
import { Download, HardDrive, X } from 'lucide-react'
import {
  exportBackupV5Blob,
  stampLastBackupTimestamp,
  type BackupStatusInfo,
} from '../../core/backupV5'
import { downloadOrShareFile } from '../../core/export'
import { getIconAriaLabel } from '../../core/iconRegistry'

interface HomeBackupBarProps {
  status: BackupStatusInfo | null
  onDismiss: () => void
  onBackedUp?: () => void
}

export const HomeBackupBar: React.FC<HomeBackupBarProps> = ({
  status,
  onDismiss,
  onBackedUp,
}) => {
  const [exporting, setExporting] = useState(false)

  if (!status || !status.isOverdue) return null

  const label =
    status.overdueReason === 'chapters' || status.overdueReason === 'both'
      ? `${status.closedChaptersSinceFullBackup} chapters since your last full backup`
      : status.lastDataBackupAt && status.daysSinceDataBackup !== null
        ? `Last data backup was ${status.daysSinceDataBackup} days ago`
        : '30+ days without a data backup'

  return (
    <div
      role="region"
      aria-label="Backup reminder"
      className="sticker-card p-3.5 border-[var(--color-warn)]/50 bg-[var(--color-warn)]/10 flex items-center justify-between gap-2.5"
    >
      <div className="flex items-start gap-2.5 min-w-0 flex-1">
        <HardDrive size={16} className="text-[var(--color-warn)] shrink-0 mt-0.5" />
        <div className="min-w-0">
          <p className="text-xs font-bold text-[var(--color-ink)]">Backup reminder</p>
          <p className="text-[11px] text-[var(--color-ink-soft)] leading-snug">{label}</p>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          disabled={exporting}
          onClick={async () => {
            setExporting(true)
            try {
              const res = await exportBackupV5Blob({ includeMedia: true })
              const outcome = await downloadOrShareFile(res.filename, res.blob)
              if (outcome !== 'cancelled') {
                await stampLastBackupTimestamp(true, res.manifest.createdAt)
                onBackedUp?.()
              }
            } finally {
              setExporting(false)
            }
          }}
          className="px-3 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
        >
          <Download size={12} />
          <span>{exporting ? 'Saving...' : 'Back up'}</span>
        </button>

        <button
          type="button"
          data-icon-id="dismiss_banner"
          aria-label={getIconAriaLabel('dismiss_banner')}
          onClick={onDismiss}
          className="p-1 rounded-full text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
        >
          <X size={14} />
        </button>
      </div>
    </div>
  )
}
