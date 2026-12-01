import React, { useState } from 'react'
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
} from 'lucide-react'
import { exportCSVData, downloadOrShareFile, requestPersistentStorage } from '../../core/export'
import { formatDateForUser } from '../../core/settings'
import { exportFullBackupZip, getBackupStatus, type BackupStatusInfo } from '../../core/fullBackup'
import { deleteAllData } from '../../data/reset'
import { SettingsRepository } from '../../data/repositories'
import { ImportDialog } from '../dialogs/ImportDialog'
import { RecoveryModal } from '../components/RecoveryModal'
import { DataHealthModal } from '../components/DataHealthModal'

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
  const [isImportOpen, setIsImportOpen] = useState(false)
  const [isRecoveryOpen, setIsRecoveryOpen] = useState(false)
  const [isHealthCheckOpen, setIsHealthCheckOpen] = useState(false)
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false)
  const [deleteConfirmation, setDeleteConfirmation] = useState('')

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
          <div className="p-3 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start justify-between gap-2">
            <div className="space-y-0.5">
              <span className="text-xs font-bold text-amber-700 flex items-center gap-1">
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
              className="px-2.5 py-1 rounded-full bg-amber-500 text-white text-[11px] font-bold shrink-0 hover:opacity-90 active:scale-95 disabled:opacity-50"
            >
              {isBackingUp ? 'Verifying...' : 'Back up now'}
            </button>
          </div>
        )}

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            disabled={isBackingUp}
            onClick={handleBackupNow}
            className="flex items-center justify-center space-x-1.5 py-2.5 px-3 rounded-[var(--radius-pill)] border-2 border-[var(--color-accent)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-accent)] active:scale-95 transition-all disabled:opacity-50"
          >
            <Download size={14} />
            <span>{isBackingUp ? 'Verifying...' : 'Full backup'}</span>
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

        <div
          className={`flex items-center justify-between p-2.5 rounded-xl border text-xs pt-2 ${
            isPersisted
              ? 'bg-emerald-500/5 border-emerald-500/30'
              : 'bg-amber-500/10 border-amber-500/30'
          }`}
        >
          <div className="flex items-center gap-2">
            {isPersisted ? (
              <ShieldCheck size={16} className="text-emerald-600 shrink-0" />
            ) : (
              <AlertTriangle size={16} className="text-amber-600 shrink-0" />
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
              className="px-2.5 py-1 rounded-full bg-amber-500 text-white text-[11px] font-bold hover:opacity-90 shrink-0"
            >
              Retry
            </button>
          )}
        </div>
      </div>

      {/* Danger Zone */}
      <div className="sticker-card p-4 space-y-3 border-red-200 bg-red-50/30">
        <div className="flex items-center space-x-2 text-xs font-bold text-red-700">
          <Trash2 size={16} />
          <span>Danger zone</span>
        </div>
        <p className="text-[11px] text-[var(--color-ink-soft)]">
          Irreversibly delete all diary entries, chapters, custom libraries, and settings.
        </p>
        <button
          type="button"
          onClick={() => setIsDeleteModalOpen(true)}
          className="w-full py-2 rounded-[var(--radius-pill)] border border-red-300 bg-red-100 text-red-700 font-semibold text-xs active:scale-95"
        >
          Delete all data
        </button>
      </div>

      {isDeleteModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] p-5 space-y-4 shadow-xl">
            <div className="flex items-center space-x-2 text-red-600 font-bold text-sm">
              <AlertCircle size={20} />
              <span>Are you absolutely sure?</span>
            </div>
            <p className="text-xs text-[var(--color-ink-soft)]">
              This will completely wipe your local database. Type <strong className="text-red-600">DELETE</strong> to confirm.
            </p>
            <input
              type="text"
              value={deleteConfirmation}
              placeholder="Type DELETE"
              onChange={(e) => setDeleteConfirmation(e.target.value)}
              className="w-full p-2.5 rounded-[var(--radius-m)] border-2 border-red-300 bg-white text-xs text-black"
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
                className="flex-1 py-2 rounded-[var(--radius-pill)] bg-red-600 text-white font-bold text-xs disabled:opacity-40"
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
    </div>
  )
}
