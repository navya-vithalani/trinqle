import React, { useEffect, useState } from 'react'
import { FolderOpen, HardDriveDownload, RefreshCw, Upload, X } from 'lucide-react'
import {
  listNativeAutoBackups,
  readNativeAutoBackupBytes,
  type NativeAutoBackupFileEntry,
} from '../../core/native/autoBackup'
import { formatDateForUser } from '../../core/settings'
import { ImportDialog } from '../dialogs/ImportDialog'
import { useBackLayer } from '../hooks/useBackLayer'

interface AutoBackupRestoreModalProps {
  isOpen: boolean
  onClose: () => void
  onRestored: (message: string) => void
}

function formatByteSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

export const AutoBackupRestoreModal: React.FC<AutoBackupRestoreModalProps> = ({
  isOpen,
  onClose,
  onRestored,
}) => {
  const [files, setFiles] = useState<NativeAutoBackupFileEntry[]>([])
  const [loading, setLoading] = useState(false)
  const [openingFilename, setOpeningFilename] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)

  useBackLayer(isOpen && !selectedFile, onClose, { scrollLock: true })

  const loadFiles = async () => {
    setLoading(true)
    setError(null)
    try {
      const list = await listNativeAutoBackups()
      setFiles(list)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to read automatic backups folder')
      setFiles([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!isOpen) {
      setSelectedFile(null)
      setError(null)
      return
    }
    void loadFiles()
  }, [isOpen])

  if (!isOpen) return null

  const handleSelectEntry = async (entry: NativeAutoBackupFileEntry) => {
    setOpeningFilename(entry.filename)
    setError(null)
    try {
      const bytes = await readNativeAutoBackupBytes(entry.filename)
      const file = new File(
        [bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer],
        entry.filename,
        { type: 'application/zip' }
      )
      setSelectedFile(file)
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to open backup file')
    } finally {
      setOpeningFilename(null)
    }
  }

  const handlePickManualZip = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (file) {
      setSelectedFile(file)
    }
    e.target.value = ''
  }

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-label="Restore from automatic backup"
      >
        <div className="w-full max-w-md max-h-[85vh] bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col overflow-hidden">
          <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)]">
            <div className="flex items-center gap-2">
              <HardDriveDownload size={16} className="text-[var(--color-accent)]" />
              <h2 className="text-sm font-bold text-[var(--color-ink)]">
                Restore from automatic backup
              </h2>
            </div>
            <button
              type="button"
              data-icon-id="modal_close"
              onClick={onClose}
              aria-label="Close automatic backup restore"
              className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-surface)]"
            >
              <X size={18} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-[var(--color-ink-soft)]">
                Backups saved in <strong>Documents/Trinqle/</strong> (up to 7 daily &amp; 4 weekly).
              </p>
              <button
                type="button"
                onClick={() => void loadFiles()}
                disabled={loading}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] shrink-0 disabled:opacity-50"
              >
                <RefreshCw size={12} className={loading ? 'animate-spin' : ''} />
                <span>Refresh</span>
              </button>
            </div>

            {error && (
              <div
                role="alert"
                className="p-2.5 rounded-xl border border-[var(--color-danger)]/35 bg-[var(--color-danger)]/10 text-[11px] text-[var(--color-danger)]"
              >
                {error}
              </div>
            )}

            {loading ? (
              <div className="py-8 text-center text-xs text-[var(--color-ink-soft)]">
                Checking Documents/Trinqle/...
              </div>
            ) : files.length === 0 ? (
              <div className="p-4 rounded-xl border border-dashed border-[var(--color-line)] bg-[var(--color-bg)] text-center space-y-1.5">
                <FolderOpen size={20} className="mx-auto text-[var(--color-ink-soft)]" />
                <p className="text-xs font-bold text-[var(--color-ink)]">
                  No automatic backups listed yet
                </p>
                <p className="text-[11px] text-[var(--color-ink-soft)] leading-relaxed">
                  If you reinstalled Trinqle, Android keeps your previous backups safe on disk in Documents/Trinqle/ but hides them from automatic listing. Pick the ZIP file below.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {files.map((entry) => (
                  <button
                    key={entry.filename}
                    type="button"
                    disabled={openingFilename !== null}
                    onClick={() => void handleSelectEntry(entry)}
                    className="w-full text-left p-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] flex items-center justify-between gap-2 transition-colors disabled:opacity-50"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[10px] font-extrabold uppercase px-2 py-0.5 rounded-full ${
                            entry.kind === 'weekly'
                              ? 'bg-[var(--color-accent2)]/15 text-[var(--color-accent2)]'
                              : 'bg-[var(--color-accent)]/15 text-[var(--color-accent)]'
                          }`}
                        >
                          {entry.kind}
                        </span>
                        <span className="text-xs font-bold text-[var(--color-ink)]">
                          {formatDateForUser(entry.dateStr)}
                        </span>
                      </div>
                      <p className="text-[10px] text-[var(--color-ink-soft)] truncate">
                        {entry.filename}
                        {entry.sizeBytes ? ` · ${formatByteSize(entry.sizeBytes)}` : ''}
                      </p>
                    </div>
                    <span className="text-[11px] font-bold text-[var(--color-accent)] shrink-0">
                      {openingFilename === entry.filename ? 'Opening...' : 'Restore'}
                    </span>
                  </button>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-[var(--color-line)] space-y-2">
              <p className="text-[11px] text-[var(--color-ink-soft)]">
                Reinstalled or moved phones? Browse to <strong>Documents/Trinqle/</strong> directly:
              </p>
              <label className="w-full flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-[var(--radius-pill)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] cursor-pointer active:scale-95 transition-all">
                <Upload size={14} className="text-[var(--color-accent)]" />
                <span>Choose ZIP from Documents</span>
                <input
                  type="file"
                  accept=".zip,application/zip,application/x-zip-compressed,application/octet-stream"
                  onChange={handlePickManualZip}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </div>
      </div>

      {selectedFile && (
        <ImportDialog
          isOpen={true}
          initialFile={selectedFile}
          onClose={() => setSelectedFile(null)}
          onSuccess={() => {
            setSelectedFile(null)
            onRestored('Restored from automatic backup successfully!')
            onClose()
          }}
        />
      )}
    </>
  )
}
