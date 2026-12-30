import React, { useRef, useState } from 'react'
import {
  AlertTriangle,
  Activity,
  Download,
  FileArchive,
  HardDrive,
  History,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react'
import {
  exportBackupV5Blob,
  restoreBackupV5Zip,
  stampLastBackupTimestamp,
  type BackupStatusInfo,
} from '../../core/backupV5'
import { downloadOrShareFile, requestPersistentStorage } from '../../core/export'
import { formatDateTimeForUser } from '../../core/settings'
import { deleteAllData } from '../../data/reset'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import { DataHealthModal } from '../components/DataHealthModal'
import { RecoveryModal } from '../components/RecoveryModal'

interface BackupDataCardProps {
  backupStatus: BackupStatusInfo | null
  isPersisted: boolean
  onPersistedChange: (persisted: boolean) => void
  onDataMutated: () => void
  showToast: (msg: string) => void
}

export const BackupDataCard: React.FC<BackupDataCardProps> = ({
  backupStatus,
  isPersisted,
  onPersistedChange,
  onDataMutated,
  showToast,
}) => {
  const [timeFormat] = useSetting('timeFormat')
  const [dateFormat] = useSetting('dateFormat')
  void timeFormat
  void dateFormat
  const [busyAction, setBusyAction] = useState<'data' | 'full' | 'restore' | 'delete' | null>(null)
  const [healthOpen, setHealthOpen] = useState(false)
  const [recoveryOpen, setRecoveryOpen] = useState(false)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const [deleteText, setDeleteText] = useState('')
  const [pendingRestoreFile, setPendingRestoreFile] = useState<File | null>(null)
  const [restoreError, setRestoreError] = useState<string | null>(null)

  const fileInputRef = useRef<HTMLInputElement | null>(null)

  useBackLayer(
    pendingRestoreFile !== null,
    () => setPendingRestoreFile(null),
    { scrollLock: true }
  )
  useBackLayer(
    deleteOpen,
    () => {
      setDeleteOpen(false)
      setDeleteText('')
    },
    { scrollLock: true }
  )

  const handleExportBackup = async (includeMedia: boolean) => {
    setBusyAction(includeMedia ? 'full' : 'data')
    setRestoreError(null)
    try {
      const res = await exportBackupV5Blob({ includeMedia })
      const outcome = await downloadOrShareFile(res.filename, res.blob)
      if (outcome !== 'cancelled') {
        await stampLastBackupTimestamp(includeMedia, res.manifest.createdAt)
        showToast(includeMedia ? 'Full Backup v7 ZIP saved' : 'Data Backup v7 ZIP saved')
        onDataMutated()
      } else {
        showToast('Backup cancelled')
      }
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Backup export failed')
    } finally {
      setBusyAction(null)
    }
  }

  const handleRestoreFile = async (file: File) => {
    setBusyAction('restore')
    setRestoreError(null)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const result = await restoreBackupV5Zip(bytes)
      const mediaNote =
        result.missingMediaPaths.length > 0
          ? ` (${result.missingMediaPaths.length} missing media files skipped)`
          : result.restoredMediaCount > 0
            ? ` + ${result.restoredMediaCount} media files`
            : ''
      showToast(`Backup v7 restored${mediaNote}`)
      onDataMutated()
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to restore backup ZIP'
      setRestoreError(msg)
      showToast(msg)
    } finally {
      setBusyAction(null)
    }
  }

  const handleDeleteAll = async () => {
    if (deleteText !== 'DELETE') return
    setBusyAction('delete')
    try {
      await deleteAllData('DELETE')
      setDeleteOpen(false)
      setDeleteText('')
      showToast('All local data erased (snapshot saved)')
      onDataMutated()
    } finally {
      setBusyAction(null)
    }
  }

  return (
    <div className="sticker-card p-4 space-y-3.5">
      <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--color-line)]">
        <div className="flex items-center gap-2">
          <HardDrive size={16} className="text-[var(--color-accent)]" />
          <h2 className="text-sm font-bold text-[var(--color-ink)]">Backup &amp; Data</h2>
        </div>

        <button
          type="button"
          onClick={async () => {
            const res = await requestPersistentStorage()
            onPersistedChange(res.persisted)
            showToast(res.persisted ? 'Persistent storage protected' : 'Browser declined persistent storage')
          }}
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-[10px] font-bold text-[var(--color-ink)]"
        >
          <ShieldCheck
            size={11}
            className={isPersisted ? 'text-[var(--color-success)]' : 'text-[var(--color-ink-soft)]'}
          />
          <span>{isPersisted ? 'Protected' : 'Protect storage'}</span>
        </button>
      </div>

      {restoreError && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--color-danger)]/50 bg-[var(--color-danger)]/10 px-3 py-2 text-xs font-semibold text-[var(--color-danger)]"
        >
          {restoreError}
        </div>
      )}

      <div className="grid grid-cols-2 gap-2">
        <div className="space-y-1">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleExportBackup(true)}
            className="w-full py-2.5 px-3 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <FileArchive size={13} />
            <span>{busyAction === 'full' ? 'Exporting...' : 'Full backup'}</span>
          </button>
          <p className="text-[10px] text-[var(--color-ink-soft)] text-center break-words whitespace-normal">
            {backupStatus?.lastFullBackupAt
              ? `Last: ${formatDateTimeForUser(backupStatus.lastFullBackupAt)}`
              : 'No full backup yet'}
          </p>
        </div>

        <div className="space-y-1">
          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => void handleExportBackup(false)}
            className="w-full py-2.5 px-3 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Download size={13} className="text-[var(--color-accent)]" />
            <span>{busyAction === 'data' ? 'Saving...' : 'Data backup'}</span>
          </button>
          <p className="text-[10px] text-[var(--color-ink-soft)] text-center break-words whitespace-normal">
            {backupStatus?.lastDataBackupAt
              ? `Last: ${formatDateTimeForUser(backupStatus.lastDataBackupAt)}`
              : 'No data backup yet'}
          </p>
        </div>
      </div>

      <p className="text-[10px] text-[var(--color-ink-soft)] leading-relaxed">
        Full backup includes photos, videos, and audio. Data backup saves Studio and journal records only.
      </p>

      <div className="grid grid-cols-3 gap-2">
        <button
          type="button"
          disabled={busyAction !== null}
          onClick={() => fileInputRef.current?.click()}
          className="py-2 px-2.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] inline-flex items-center justify-center gap-1"
        >
          <Upload size={12} className="text-[var(--color-accent)]" />
          <span>{busyAction === 'restore' ? 'Restoring...' : 'Restore'}</span>
        </button>

        <button
          type="button"
          onClick={() => setRecoveryOpen(true)}
          className="py-2 px-2.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] inline-flex items-center justify-center gap-1"
        >
          <History size={12} className="text-[var(--color-accent)]" />
          <span>Snapshots</span>
        </button>

        <button
          type="button"
          onClick={() => setHealthOpen(true)}
          className="py-2 px-2.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] inline-flex items-center justify-center gap-1"
        >
          <Activity size={12} className="text-[var(--color-accent)]" />
          <span>Health</span>
        </button>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept=".zip,application/zip"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) setPendingRestoreFile(f)
        }}
      />

      {pendingRestoreFile && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Confirm backup restore"
        >
          <div className="w-full max-w-xs rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Restore backup ZIP?</h3>
            <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
              This will replace your current local Studio, entries, and settings with{' '}
              <strong className="break-all text-[var(--color-ink)]">{pendingRestoreFile.name}</strong>{' '}
              <span>({Math.max(1, Math.round(pendingRestoreFile.size / 1024))} KB)</span>. A safety
              snapshot is saved automatically first; device-local PIN settings stay untouched.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busyAction === 'restore'}
                onClick={() => setPendingRestoreFile(null)}
                className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyAction === 'restore'}
                onClick={async () => {
                  const fileToRestore = pendingRestoreFile
                  setPendingRestoreFile(null)
                  await handleRestoreFile(fileToRestore)
                }}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold disabled:opacity-45"
              >
                Restore &amp; Replace
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Danger Zone */}
      <div className="mt-2 rounded-2xl border-2 border-[var(--color-danger)]/60 bg-[var(--color-danger)]/10 p-3.5 space-y-2.5">
        <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase tracking-wide text-[var(--color-danger)]">
          <AlertTriangle size={14} />
          <span>Danger zone</span>
        </div>
        <button
          type="button"
          onClick={() => setDeleteOpen(true)}
          className="w-full min-h-[44px] py-2.5 px-4 rounded-xl bg-[var(--color-danger)] text-[var(--color-on-danger,var(--color-on-accent,white))] text-xs font-extrabold inline-flex items-center justify-center gap-2 shadow-sm active:scale-[0.99]"
        >
          <Trash2 size={14} />
          <span>Delete all data</span>
        </button>
      </div>

      {deleteOpen && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Delete all data"
        >
          <div className="w-full max-w-xs rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
            <h3 className="text-sm font-bold text-[var(--color-danger)]">Erase all local data?</h3>
            <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
              Creates a safety snapshot first, then wipes all Studio structures, entries, captures, media files, and settings. Type <strong>DELETE</strong> to confirm.
            </p>
            <input
              type="text"
              aria-label="Type DELETE to confirm"
              value={deleteText}
              onChange={(e) => setDeleteText(e.target.value)}
              placeholder="DELETE"
              className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs font-bold text-center"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setDeleteOpen(false)
                  setDeleteText('')
                }}
                className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={deleteText !== 'DELETE' || busyAction === 'delete'}
                onClick={() => void handleDeleteAll()}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--color-danger)] text-[var(--color-on-danger,var(--color-on-accent,white))] text-xs font-bold disabled:opacity-40"
              >
                {busyAction === 'delete' ? 'Erasing...' : 'Erase everything'}
              </button>
            </div>
          </div>
        </div>
      )}

      <DataHealthModal
        isOpen={healthOpen}
        onClose={() => setHealthOpen(false)}
        onChanged={onDataMutated}
      />

      <RecoveryModal
        isOpen={recoveryOpen}
        onClose={() => setRecoveryOpen(false)}
        onRestored={onDataMutated}
      />
    </div>
  )
}
