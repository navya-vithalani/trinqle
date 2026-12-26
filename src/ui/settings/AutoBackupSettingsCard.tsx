import React, { useCallback, useEffect, useRef, useState } from 'react'
import { FolderArchive, RefreshCw, RotateCcw, Upload } from 'lucide-react'
import { restoreBackupV5Zip } from '../../core/backupV5'
import {
  getNativeAutoBackupStatus,
  listNativeAutoBackups,
  restoreNativeAutoBackupFile,
  runNativeAutoBackup,
  setNativeAutoBackupEnabled,
  type NativeAutoBackupStatus,
} from '../../core/native/autoBackup'
import { formatDateTimeForUser } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'

interface AutoBackupSettingsCardProps {
  onDataMutated?: () => void
  showToast: (msg: string) => void
}

export const AutoBackupSettingsCard: React.FC<AutoBackupSettingsCardProps> = ({
  onDataMutated,
  showToast,
}) => {
  const [status, setStatus] = useState<NativeAutoBackupStatus | null>(null)
  const [files, setFiles] = useState<Array<{ name: string; mtime?: number; size?: number }>>([])
  const [busy, setBusy] = useState(false)
  const [pendingFilename, setPendingFilename] = useState<string | null>(null)
  const zipInputRef = useRef<HTMLInputElement | null>(null)

  useBackLayer(pendingFilename !== null, () => setPendingFilename(null), { scrollLock: true })

  const refresh = useCallback(async () => {
    const [s, list] = await Promise.all([getNativeAutoBackupStatus(), listNativeAutoBackups()])
    setStatus(s)
    setFiles(list)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const handleToggle = async () => {
    if (!status) return
    const next = !status.enabled
    await setNativeAutoBackupEnabled(next)
    await refresh()
    showToast(next ? 'Automatic backups enabled' : 'Automatic backups paused')
  }

  const handleRunNow = async () => {
    setBusy(true)
    try {
      const res = await runNativeAutoBackup({ trigger: 'manual' })
      await refresh()
      showToast(
        res.backedUp
          ? `Saved ${res.filename ?? 'auto-backup'}`
          : res.error ?? res.skippedReason ?? 'Skipped auto-backup'
      )
    } finally {
      setBusy(false)
    }
  }

  const handleRestore = async (filename: string) => {
    setBusy(true)
    try {
      await restoreNativeAutoBackupFile(filename)
      onDataMutated?.()
      showToast(`Restored ${filename}`)
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Restore failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sticker-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--color-line)]">
        <div className="flex items-center space-x-2">
          <FolderArchive size={16} className="text-[var(--color-accent)]" />
          <h2 className="text-sm font-bold text-[var(--color-ink)]">Automatic Backups</h2>
        </div>
        <button
          type="button"
          onClick={() => void handleToggle()}
          className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold border transition-colors ${
            status?.enabled
              ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/15 text-[var(--color-accent)]'
              : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
          }`}
        >
          {status?.enabled ? 'On' : 'Off'}
        </button>
      </div>

      <p className="text-[11px] text-[var(--color-ink-soft)]">
        Folder: <span className="font-bold text-[var(--color-ink)]">{status?.folderLabel ?? 'Documents/Trinqle/'}</span>
      </p>

      {status?.lastAutoBackupAt && (
        <p className="text-[11px] text-[var(--color-ink-soft)]">
          Last run:{' '}
          <span className="font-semibold text-[var(--color-ink)]">
            {formatDateTimeForUser(status.lastAutoBackupAt)}
          </span>
        </p>
      )}
      {status?.lastError && (
        <p className="text-[11px] font-semibold text-[var(--color-danger)]">{status.lastError}</p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleRunNow()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold disabled:opacity-50"
        >
          <RefreshCw size={12} />
          <span>{busy ? 'Working...' : 'Back up now'}</span>
        </button>

        <button
          type="button"
          disabled={busy}
          onClick={() => zipInputRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] disabled:opacity-50"
        >
          <Upload size={12} />
          <span>Restore ZIP file...</span>
        </button>

        <input
          ref={zipInputRef}
          type="file"
          accept=".zip,application/zip"
          className="hidden"
          onChange={async (e) => {
            const file = e.target.files?.[0]
            e.target.value = ''
            if (!file) return
            setBusy(true)
            try {
              const bytes = new Uint8Array(await file.arrayBuffer())
              await restoreBackupV5Zip(bytes)
              onDataMutated?.()
              showToast(`Restored ${file.name}`)
            } catch (err: unknown) {
              showToast(err instanceof Error ? err.message : 'Restore failed')
            } finally {
              setBusy(false)
            }
          }}
        />
      </div>

      {files.length > 0 && (
        <div className="space-y-1.5 pt-1">
          <p className="text-[11px] font-bold text-[var(--color-ink-soft)] uppercase">
            Recent on-device auto-backups
          </p>
          {files.slice(0, 5).map((f) => (
            <div
              key={f.name}
              className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5"
            >
              <span className="text-[11px] font-semibold text-[var(--color-ink)] break-all">
                {f.name}
              </span>
              <button
                type="button"
                disabled={busy}
                onClick={() => setPendingFilename(f.name)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-ink)] shrink-0 disabled:opacity-50"
              >
                <RotateCcw size={11} />
                <span>Restore</span>
              </button>
            </div>
          ))}
        </div>
      )}

      {pendingFilename && (
        <div className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs">
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Confirm auto-backup restore"
            className="w-full max-w-xs rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl"
          >
            <h3 className="text-sm font-bold text-[var(--color-ink)]">Restore auto-backup?</h3>
            <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
              Replaces current local data with{' '}
              <strong className="break-all text-[var(--color-ink)]">{pendingFilename}</strong> (media files on device stay intact).
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => setPendingFilename(null)}
                className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={async () => {
                  const target = pendingFilename
                  setPendingFilename(null)
                  await handleRestore(target)
                }}
                className="px-3.5 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold disabled:opacity-50"
              >
                Restore
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
