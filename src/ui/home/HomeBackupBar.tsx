import React from 'react'
import { ShieldAlert, Download, X } from 'lucide-react'
import type { BackupStatusInfo } from '../../core/fullBackup'
import { formatDateForUser } from '../../core/settings'

interface HomeBackupBarProps {
  backupStatus: BackupStatusInfo | null
  historySpanDays?: number
  isNudgeDismissed: boolean
  isBackingUp: boolean
  onBackupNow: () => void
  onDismissNudge: () => void
}

export const HomeBackupBar: React.FC<HomeBackupBarProps> = ({
  backupStatus,
  historySpanDays = 0,
  isNudgeDismissed,
  isBackingUp,
  onBackupNow,
  onDismissNudge,
}) => {
  if (!backupStatus || isNudgeDismissed || backupStatus.schedule === 'off') return null

  const threshold = Number.isFinite(backupStatus.thresholdDays) ? backupStatus.thresholdDays : 7

  const overdueWithPriorBackup =
    backupStatus.lastBackupAt !== null &&
    ((backupStatus.daysSinceBackup !== null && backupStatus.daysSinceBackup >= threshold) ||
      backupStatus.nightsSinceBackup >= threshold)
  const overdueWithoutPriorBackup =
    backupStatus.lastBackupAt === null &&
    (historySpanDays >= Math.max(threshold, 2) || backupStatus.totalActiveDays >= Math.max(threshold, 2))

  if (!overdueWithPriorBackup && !overdueWithoutPriorBackup) {
    return null
  }

  return (
    <div
      role="region"
      aria-label="Backup overdue warning"
      className="p-4 bg-[var(--color-warn)]/15 border-2 border-[var(--color-warn)] rounded-[var(--radius-m)] space-y-3 shadow-md"
    >
      <div className="flex items-start justify-between gap-2.5">
        <div className="flex items-start space-x-2.5 min-w-0">
          <div className="w-9 h-9 rounded-full bg-[var(--color-warn)] text-[var(--color-on-accent,white)] flex items-center justify-center shrink-0 shadow-xs">
            <ShieldAlert size={18} />
          </div>
          <div className="min-w-0">
            <h4 className="text-sm font-extrabold text-[var(--color-ink)]">
              Time to back up your journal
            </h4>
            <p className="text-xs text-[var(--color-ink-soft)] mt-0.5 leading-snug">
              {backupStatus.lastBackupDate
                ? `Last backup was ${backupStatus.daysSinceBackup} days ago (${formatDateForUser(backupStatus.lastBackupDate)}). All entries stay only on this device.`
                : `Over 2 weeks of local entries (${backupStatus.totalActiveDays} nights saved) with no backup ZIP yet.`}
            </p>
          </div>
        </div>
        <button
          type="button"
          data-icon-id="dismiss_banner"
          onClick={onDismissNudge}
          className="p-1 text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] shrink-0"
          title="Dismiss reminder"
          aria-label="Dismiss backup reminder"
        >
          <X size={16} />
        </button>
      </div>

      <button
        type="button"
        disabled={isBackingUp}
        onClick={onBackupNow}
        className="w-full py-2.5 px-4 bg-[var(--color-warn)] hover:opacity-90 text-[var(--color-on-accent,white)] rounded-[var(--radius-pill)] text-xs font-extrabold flex items-center justify-center gap-1.5 shadow-sm disabled:opacity-50 active:scale-[0.99] transition-all"
      >
        <Download size={14} />
        <span>{isBackingUp ? 'Creating verified backup...' : 'Back up now'}</span>
      </button>
    </div>
  )
}
