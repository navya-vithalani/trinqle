import React, { useEffect, useState } from 'react'
import {
  HardDrive,
  Clock,
  AlertCircle,
  Download,
  FileText,
  Upload,
  History,
  Activity,
  ShieldCheck,
  AlertTriangle,
  Trash2,
  BookText,
  FolderArchive,
} from 'lucide-react'
import { exportCSVData, downloadOrShareFile, requestPersistentStorage } from '../../core/export'
import {
  formatDateForUser,
  formatDateTimeForUser,
  saveAppSetting,
  type BackupSchedule,
} from '../../core/settings'
import { exportFullBackupZip, getBackupStatus, type BackupStatusInfo } from '../../core/fullBackup'
import {
  getNativeAutoBackupStatus,
  runNativeAutoBackup,
  setNativeAutoBackupEnabled,
  type NativeAutoBackupStatus,
} from '../../core/native/autoBackup'
import { isNativePlatform } from '../../core/native/platform'
import { exportWritingMarkdownZip } from '../../core/markdownExport'
import { listSafetySnapshots, type SafetySnapshotSummary } from '../../core/snapshots'
import { deleteAllData } from '../../data/reset'
import { SettingsRepository } from '../../data/repositories'
import { ImportDialog } from '../dialogs/ImportDialog'
import { RecoveryModal } from '../components/RecoveryModal'
import { DataHealthModal } from '../components/DataHealthModal'
import { AutoBackupRestoreModal } from './AutoBackupRestoreModal'
import { useBackLayer } from '../hooks/useBackLayer'

interface BackupDataCardProps {
  backupStatus: BackupStatusInfo | null
  setBackupStatus: (s: BackupStatusInfo) => void
  isPersisted: boolean
  setIsPersisted: (p: boolean) => void
  onInspectDate?: (date: string) => void
  onDataMutated: () => void
  showToast: (msg: string) => void
}

export const BackupDataCard: React.FC<BackupDataCardProps> = ({
  backupStatus,
  setBackupStatus,
  isPersisted,
  setIsPersisted,
  onInspectDate,
  onDataMutated,
  showToast,
}) => {
  const [isBackingUp, setIsBackingUp] = useState(false)
  const [isExportingMd, setIsExportingMd] = useState(false)
  const [isImportOpen, setIsImportOpen] = useState(false)
  const [isRecoveryOpen, setIsRecoveryOpen] = useState(false)
  const [isHealthCheckOpen, setIsHealthCheckOpen] = useState(false)
  const [isAutoRestoreOpen, setIsAutoRestoreOpen] = useState(false)
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  useBackLayer(isDeleteModalOpen, () => {
    setIsDeleteModalOpen(false)
    setDeleteConfirmation('')
  }, { scrollLock: true })
  const [deleteConfirmation, setDeleteConfirmation] = useState('')
  const [weeklySnaps, setWeeklySnaps] = useState<SafetySnapshotSummary[]>([])
  const [nativeAutoStatus, setNativeAutoStatus] = useState<NativeAutoBackupStatus | null>(null)
  const [isAutoBackingUp, setIsAutoBackingUp] = useState(false)

  useEffect(() => {
    listSafetySnapshots()
      .then((all) => setWeeklySnaps(all.filter((s) => s.reason === 'weekly_auto')))
      .catch(() => setWeeklySnaps([]))
    getNativeAutoBackupStatus()
      .then(setNativeAutoStatus)
      .catch(() => setNativeAutoStatus(null))
  }, [backupStatus])

  const handleScheduleChange = async (next: BackupSchedule) => {
    await saveAppSetting('backupSchedule', next)
    setBackupStatus(await getBackupStatus())
    showToast(next === 'off' ? 'Backup reminders turned off' : `Backup reminder set to ${next}`)
  }

  const handleExportMarkdown = async () => {
    setIsExportingMd(true)
    try {
      const { filename, blob, filesCount } = await exportWritingMarkdownZip()
      const outcome = await downloadOrShareFile(filename, blob)
      if (outcome === 'cancelled') {
        showToast('Markdown export cancelled')
        return
      }
      showToast(`Exported ${filesCount} Markdown chapter file${filesCount === 1 ? '' : 's'}`)
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Failed to export Markdown')
    } finally {
      setIsExportingMd(false)
    }
  }

  const handleBackupNow = async () => {
    setIsBackingUp(true)
    try {
      const { filename, blob } = await exportFullBackupZip()
      const outcome = await downloadOrShareFile(filename, blob)
      if (outcome === 'cancelled') {
        showToast('Backup share cancelled')
        return
      }
      const settingsRepo = new SettingsRepository()
      await settingsRepo.setSetting('last_backup_timestamp', Date.now())
      setBackupStatus(await getBackupStatus())
      showToast('Verified full backup created successfully')
    } catch (e: unknown) {
      showToast(e instanceof Error ? e.message : 'Failed to create backup')
    } finally {
      setIsBackingUp(false)
    }
  }

  const handleExportCSV = async () => {
    try {
      const { wideCSV, sessionsCSV } = await exportCSVData()
      if (isNativePlatform()) {
        await downloadOrShareFile(
          'trinqle-daily-table.csv',
          new Blob([wideCSV], { type: 'text/csv' })
        )
        await downloadOrShareFile(
          'trinqle-sessions.csv',
          new Blob([sessionsCSV], { type: 'text/csv' })
        )
        showToast('Shared daily & session CSV tables')
        return
      }
      const downloadCsv = (content: string, name: string) => {
        const blob = new Blob([content], { type: 'text/csv' })
        const a = document.createElement('a')
        a.href = URL.createObjectURL(blob)
        a.download = name
        a.click()
        URL.revokeObjectURL(a.href)
      }
      downloadCsv(wideCSV, 'trinqle-daily-table.csv')
      downloadCsv(sessionsCSV, 'trinqle-sessions.csv')
      showToast('Exported daily & session CSV tables')
    } catch {
      showToast('Failed to export CSV')
    }
  }

  const handleToggleNativeAutoBackup = async () => {
    if (!nativeAutoStatus) return
    const next = !nativeAutoStatus.enabled
    await setNativeAutoBackupEnabled(next)
    setNativeAutoStatus(await getNativeAutoBackupStatus())
    showToast(next ? 'Automatic device backups enabled' : 'Automatic device backups paused')
  }

  const handleRunNativeAutoBackupNow = async () => {
    setIsAutoBackingUp(true)
    try {
      const res = await runNativeAutoBackup('manual')
      setNativeAutoStatus(await getNativeAutoBackupStatus())
      setBackupStatus(await getBackupStatus())
      if (res.ran) {
        showToast(`Saved automatic backup to ${nativeAutoStatus?.folderLabel || 'Documents/Trinqle/'}`)
      } else if (res.error) {
        showToast(res.error)
      }
    } finally {
      setIsAutoBackingUp(false)
    }
  }

  const handleRequestPersistence = async () => {
    const ok = await requestPersistentStorage()
    setIsPersisted(ok)
    if (ok) showToast('Persistent storage granted by browser')
    else showToast('Storage permission prompt closed')
  }

  const handleDeleteAll = async () => {
    try {
      await deleteAllData(deleteConfirmation)
      setIsDeleteModalOpen(false)
      showToast('All local data erased. Restarting cleanly...')
      setTimeout(() => window.location.reload(), 1000)
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Failed to delete')
    }
  }

  return (
    <div className="space-y-4">
      <div className="sticker-card p-4 space-y-3">
        <div className="flex items-center justify-between pb-1 border-b border-[var(--color-line)] gap-2">
          <div className="flex items-center space-x-2">
            <HardDrive size={18} className="text-[var(--color-accent)]" />
            <h2 className="text-base font-bold text-[var(--color-ink)]">Backup & Data Export</h2>
          </div>
          <span className="text-[10px] text-[var(--color-ink-soft)] flex items-center gap-1 text-right">
            <Clock size={11} className="shrink-0" />
            {backupStatus?.lastBackupDate
              ? `Last backup: ${formatDateForUser(backupStatus.lastBackupDate)}, ${backupStatus.nightsSinceBackup} night${backupStatus.nightsSinceBackup === 1 ? '' : 's'} since`
              : `Never backed up (${backupStatus?.totalActiveDays ?? 0} nights)`}
          </span>
        </div>

        {backupStatus?.shouldNudge && (
          <div className="p-3 rounded-2xl bg-[var(--color-warn)]/10 border border-[var(--color-warn)]/35 flex items-start justify-between gap-2">
            <div className="space-y-0.5">
              <span className="text-xs font-bold text-[var(--color-warn)] flex items-center gap-1">
                <AlertCircle size={13} /> Backup Recommended
              </span>
              <p className="text-[11px] text-[var(--color-ink-soft)]">
                {backupStatus.lastBackupDate
                  ? `${backupStatus.daysSinceBackup ?? 0} day(s) and ${backupStatus.nightsSinceBackup} night(s) since your last verified full backup.`
                  : 'Create a full backup ZIP so your chapters, photos, and insights are safe off-device.'}
              </p>
            </div>
            <button
              type="button"
              disabled={isBackingUp}
              onClick={handleBackupNow}
              className="px-2.5 py-1 rounded-full bg-[var(--color-warn)] text-[var(--color-on-accent,white)] text-[11px] font-bold shrink-0 hover:opacity-90 active:scale-95 disabled:opacity-50"
            >
              {isBackingUp ? 'Verifying...' : 'Back up now'}
            </button>
          </div>
        )}

        {/* Primary Back up now CTA & Schedule */}
        <div className="space-y-2.5 pt-0.5">
          <button
            type="button"
            disabled={isBackingUp}
            onClick={handleBackupNow}
            className="w-full flex items-center justify-center space-x-2 py-2.5 px-4 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-extrabold shadow-sm active:scale-95 transition-all disabled:opacity-50"
          >
            <Download size={15} />
            <span>{isBackingUp ? 'Creating verified backup...' : 'Back up now'}</span>
          </button>

          <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs">
            <label htmlFor="backup-schedule-select" className="font-bold text-[var(--color-ink)]">
              Backup reminder
            </label>
            <select
              id="backup-schedule-select"
              aria-label="Backup schedule"
              value={backupStatus?.schedule || 'weekly'}
              onChange={(e) => void handleScheduleChange(e.target.value as BackupSchedule)}
              className="px-2.5 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-semibold text-[var(--color-ink)]"
            >
              <option value="daily">Daily</option>
              <option value="weekly">Weekly</option>
              <option value="monthly">Monthly</option>
              <option value="off">Off</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2 pt-0.5">
          <button
            type="button"
            disabled={isExportingMd}
            onClick={() => void handleExportMarkdown()}
            className="flex items-center justify-center space-x-1.5 py-2.5 px-3 rounded-[var(--radius-pill)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] active:scale-95 transition-all disabled:opacity-50"
          >
            <BookText size={14} className="text-[var(--color-accent)]" />
            <span>{isExportingMd ? 'Exporting...' : 'Export my writing'}</span>
          </button>

          <button
            type="button"
            onClick={handleExportCSV}
            className="flex items-center justify-center space-x-1.5 py-2.5 px-3 rounded-[var(--radius-pill)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] active:scale-95 transition-all"
          >
            <FileText size={14} className="text-[var(--color-accent2)]" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            onClick={() => setIsImportOpen(true)}
            className="flex items-center justify-center space-x-1.5 py-2 px-3 rounded-[var(--radius-pill)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] active:scale-95 transition-all"
          >
            <Upload size={14} className="text-[var(--color-accent)]" />
            <span>Restore / Import</span>
          </button>

          <button
            type="button"
            onClick={() => setIsRecoveryOpen(true)}
            className="flex items-center justify-center space-x-1.5 py-2 px-3 rounded-[var(--radius-pill)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] active:scale-95 transition-all"
          >
            <History size={14} className="text-[var(--color-accent)]" />
            <span>Recovery</span>
          </button>

          <button
            type="button"
            onClick={() => setIsHealthCheckOpen(true)}
            className="col-span-2 flex items-center justify-center space-x-1.5 py-2 px-3 rounded-[var(--radius-pill)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] active:scale-95 transition-all"
          >
            <Activity size={14} className="text-[var(--color-accent2)]" />
            <span>Health check</span>
          </button>
        </div>

        {/* Native Automatic Backups to Documents/Trinqle/ */}
        {nativeAutoStatus?.supported && (
          <div className="p-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] space-y-2.5 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 font-bold text-[var(--color-ink)]">
                  <FolderArchive size={14} className="text-[var(--color-accent)] shrink-0" />
                  <span>Automatic backups ({nativeAutoStatus.folderLabel})</span>
                </div>
                <span className="text-[10px] text-[var(--color-ink-soft)] block mt-0.5">
                  {nativeAutoStatus.lastAutoBackupAt
                    ? `Last saved: ${formatDateTimeForUser(nativeAutoStatus.lastAutoBackupAt)}`
                    : 'Not saved yet · keeps 7 daily & 4 weekly ZIPs'}
                </span>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={nativeAutoStatus.enabled}
                aria-label="Automatic device backups"
                onClick={() => void handleToggleNativeAutoBackup()}
                className={`relative inline-flex h-5 w-9 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  nativeAutoStatus.enabled ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                    nativeAutoStatus.enabled ? 'translate-x-4' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            {nativeAutoStatus.lastError && (
              <div
                role="alert"
                className="p-2 rounded-lg border border-[var(--color-danger)]/35 bg-[var(--color-danger)]/10 text-[11px] text-[var(--color-danger)]"
              >
                Last automatic backup failed: {nativeAutoStatus.lastError}
              </div>
            )}

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={isAutoBackingUp}
                onClick={() => void handleRunNativeAutoBackupNow()}
                className="py-1.5 px-2.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] disabled:opacity-50"
              >
                {isAutoBackingUp ? 'Saving...' : 'Run auto backup'}
              </button>
              <button
                type="button"
                onClick={() => setIsAutoRestoreOpen(true)}
                className="py-1.5 px-2.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-accent)] hover:border-[var(--color-accent)]"
              >
                Restore from auto
              </button>
            </div>
          </div>
        )}

        {/* Rolling Weekly Snapshot Status */}
        <div className="flex items-center justify-between gap-2 p-2.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs">
          <div className="min-w-0">
            <span className="font-bold text-[var(--color-ink)] block">
              Auto snapshots: {weeklySnaps.length} / 3 weekly kept
            </span>
            <span className="text-[10px] text-[var(--color-ink-soft)] block truncate">
              {weeklySnaps[0]
                ? `Latest auto-snapshot: ${formatDateTimeForUser(weeklySnaps[0].createdAt)}`
                : 'Saves automatically every 7 days once entries exist.'}
            </span>
          </div>
          <button
            type="button"
            onClick={() => setIsRecoveryOpen(true)}
            className="px-2.5 py-1 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] shrink-0"
          >
            Inspect
          </button>
        </div>

        <div
          className={`flex items-center justify-between p-2.5 rounded-xl border text-xs pt-2 ${
            isPersisted
              ? 'bg-[var(--color-accent2)]/10 border-[var(--color-accent2)]/35'
              : 'bg-[var(--color-warn)]/10 border-[var(--color-warn)]/35'
          }`}
        >
          <div className="flex items-center gap-2">
            {isPersisted ? (
              <ShieldCheck size={16} className="text-[var(--color-accent2)] shrink-0" />
            ) : (
              <AlertTriangle size={16} className="text-[var(--color-warn)] shrink-0" />
            )}
            <div>
              <span className="font-bold text-[var(--color-ink)] block">
                Storage: {isPersisted ? 'Protected' : 'Not protected'}
              </span>
              <span className="text-[10px] text-[var(--color-ink-soft)] block">
                {isPersisted
                  ? 'Browser granted persistent local storage.'
                  : 'Browser has not granted persistent storage; export backups regularly.'}
              </span>
            </div>
          </div>
          {!isPersisted && (
            <button
              type="button"
              onClick={handleRequestPersistence}
              className="px-2.5 py-1 rounded-full bg-[var(--color-warn)] text-[var(--color-on-accent,white)] text-[11px] font-bold hover:opacity-90 shrink-0"
            >
              Retry
            </button>
          )}
        </div>
      </div>

      {/* Danger Zone */}
      <div className="sticker-card p-4 space-y-3 border-[var(--color-danger)]/40 bg-[var(--color-danger)]/10">
        <div className="flex items-center space-x-2 text-xs font-bold text-[var(--color-danger)]">
          <Trash2 size={16} />
          <span>Danger zone</span>
        </div>
        <p className="text-[11px] text-[var(--color-ink-soft)]">
          Irreversibly delete all diary entries, chapters, custom libraries, and settings.
        </p>
        <button
          type="button"
          onClick={() => setIsDeleteModalOpen(true)}
          className="w-full py-2 rounded-[var(--radius-pill)] border border-[var(--color-danger)]/45 bg-[var(--color-danger)]/15 text-[var(--color-danger)] font-semibold text-xs active:scale-95"
        >
          Delete all data
        </button>
      </div>

      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] p-5 space-y-4 shadow-xl">
            <div className="flex items-center space-x-2 text-[var(--color-danger)] font-bold text-sm">
              <AlertCircle size={20} />
              <span>Are you absolutely sure?</span>
            </div>
            <p className="text-xs text-[var(--color-ink-soft)]">
              This will completely wipe your local database. Type <strong className="text-[var(--color-danger)]">DELETE</strong> to confirm.
            </p>
            <input
              type="text"
              value={deleteConfirmation}
              placeholder="Type DELETE"
              onChange={(e) => setDeleteConfirmation(e.target.value)}
              className="w-full p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-danger)]/45 bg-[var(--color-bg)] text-xs text-[var(--color-ink)]"
            />
            <div className="flex items-center space-x-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  setIsDeleteModalOpen(false)
                  setDeleteConfirmation('')
                }}
                className="flex-1 py-2 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteConfirmation !== 'DELETE'}
                onClick={handleDeleteAll}
                className="flex-1 py-2 rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-accent,white)] font-bold text-xs disabled:opacity-40"
              >
                Erase forever
              </button>
            </div>
          </div>
        </div>
      )}

      {isImportOpen && (
        <ImportDialog
          isOpen={isImportOpen}
          onClose={() => setIsImportOpen(false)}
          onSuccess={() => {
            showToast('Imported successfully!')
            onDataMutated()
          }}
        />
      )}

      <RecoveryModal
        isOpen={isRecoveryOpen}
        onClose={() => setIsRecoveryOpen(false)}
        onRestored={(msg) => {
          showToast(msg)
          onDataMutated()
        }}
      />

      <DataHealthModal
        isOpen={isHealthCheckOpen}
        onClose={() => setIsHealthCheckOpen(false)}
        onOpenMissingDay={(date) => onInspectDate?.(date)}
        onFixed={(msg) => {
          showToast(msg)
          onDataMutated()
        }}
      />

      <AutoBackupRestoreModal
        isOpen={isAutoRestoreOpen}
        onClose={() => setIsAutoRestoreOpen(false)}
        onRestored={(msg) => {
          showToast(msg)
          onDataMutated()
        }}
      />
    </div>
  )
}
