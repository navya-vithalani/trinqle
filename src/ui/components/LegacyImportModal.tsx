import React, { useRef, useState } from 'react'
import { AlertTriangle, FileArchive, Upload, X } from 'lucide-react'
import { getIconAriaLabel } from '../../core/iconRegistry'
import {
  importLegacyChapterZip,
  inspectLegacyChapterZip,
  type LegacyImportConflictMode,
  type LegacyZipInspection,
} from '../../core/legacyChapterImport'
import { formatDateForUser } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'

interface LegacyImportModalProps {
  isOpen: boolean
  onClose: () => void
  onImported: (msg: string) => void
}

export const LegacyImportModal: React.FC<LegacyImportModalProps> = ({
  isOpen,
  onClose,
  onImported,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })

  const fileInputRef = useRef<HTMLInputElement>(null)
  const [filename, setFilename] = useState('')
  const [zipBytes, setZipBytes] = useState<Uint8Array | null>(null)
  const [inspection, setInspection] = useState<LegacyZipInspection | null>(null)
  const [conflictMode, setConflictMode] = useState<LegacyImportConflictMode>('skip')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  if (!isOpen) return null

  const resetState = () => {
    setFilename('')
    setZipBytes(null)
    setInspection(null)
    setConflictMode('skip')
    setErrorMsg(null)
  }

  const handleClose = () => {
    resetState()
    onClose()
  }

  const handlePickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return

    setErrorMsg(null)
    setBusy(true)
    try {
      const buf = new Uint8Array(await file.arrayBuffer())
      const info = await inspectLegacyChapterZip(buf)
      setFilename(file.name)
      setZipBytes(buf)
      setInspection(info)
    } catch (err) {
      setZipBytes(null)
      setInspection(null)
      setErrorMsg(err instanceof Error ? err.message : 'Unable to read chapter ZIP')
    } finally {
      setBusy(false)
    }
  }

  const handleImport = async () => {
    if (!zipBytes) return
    setBusy(true)
    setErrorMsg(null)
    try {
      const res = await importLegacyChapterZip(zipBytes, conflictMode)
      const totalImported = res.importedChapters + res.overwrittenChapters + res.copiedChapters
      const summaryParts: string[] = []
      if (totalImported > 0) summaryParts.push(`${totalImported} chapter(s) imported`)
      if (res.skippedChapters > 0) summaryParts.push(`${res.skippedChapters} skipped`)
      if (res.importedPhotos > 0) summaryParts.push(`${res.importedPhotos} photo(s)`)
      const msg = summaryParts.length > 0 ? summaryParts.join(' · ') : 'No changes imported'
      resetState()
      onImported(msg)
      onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Import failed')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Import Chapter ZIP"
    >
      <div className="w-full max-w-md rounded-3xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-5 space-y-4 shadow-2xl">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="p-2 rounded-2xl bg-[var(--color-accent)]/12 text-[var(--color-accent)] shrink-0">
              <FileArchive size={17} />
            </span>
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-[var(--color-ink)]">Import Chapter ZIP</h2>
              <p className="text-[11px] text-[var(--color-ink-soft)] break-words whitespace-normal">
                Restore archived v2 chapters cleanly as read-only storybooks.
              </p>
            </div>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            aria-label={getIconAriaLabel('modal_close')}
            onClick={handleClose}
            className="p-1.5 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)] shrink-0"
          >
            <X size={15} />
          </button>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept=".zip,application/zip"
          onChange={(e) => void handlePickFile(e)}
          className="hidden"
        />

        <button
          type="button"
          disabled={busy}
          onClick={() => fileInputRef.current?.click()}
          className="w-full py-3 px-4 rounded-2xl border-2 border-dashed border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-center gap-2 text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
        >
          <Upload size={15} className="text-[var(--color-accent)]" />
          <span>{filename || 'Choose v2 chapter .zip file'}</span>
        </button>

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--color-danger)]/50 bg-[var(--color-danger)]/10 px-3 py-2 text-xs font-semibold text-[var(--color-danger)] break-words whitespace-normal"
          >
            {errorMsg}
          </div>
        )}

        {inspection && (
          <div className="space-y-3">
            <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 space-y-1.5 max-h-40 overflow-y-auto">
              <p className="text-[11px] font-bold text-[var(--color-ink)]">
                Found {inspection.bundles.length} closed{' '}
                {inspection.bundles.length === 1 ? 'chapter' : 'chapters'}:
              </p>
              {inspection.bundles.map((b) => (
                <div key={b.chapter.id} className="text-[11px] text-[var(--color-ink-soft)]">
                  <span className="font-bold text-[var(--color-ink)]">
                    {b.chapter.title || 'Untitled Chapter'}
                  </span>{' '}
                  · {formatDateForUser(b.chapter.startDate)} –{' '}
                  {formatDateForUser(b.chapter.endDate || b.chapter.plannedEndDate)}
                  {b.chapterPhotos.length > 0 ? ` · ${b.chapterPhotos.length} photos` : ''}
                </div>
              ))}
            </div>

            {inspection.conflicts.length > 0 && (
              <div className="rounded-2xl border border-[var(--color-warn)]/45 bg-[var(--color-warn)]/10 p-3 space-y-2">
                <div className="flex items-start gap-2 text-[11px] font-bold text-[var(--color-ink)]">
                  <AlertTriangle size={14} className="text-[var(--color-warn)] shrink-0 mt-0.5" />
                  <span>
                    {inspection.conflicts.length} chapter conflict(s) found. Choose how to handle existing chapters:
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: 'skip', label: 'Skip existing' },
                      { id: 'overwrite', label: 'Overwrite' },
                      { id: 'copy', label: 'Keep as copy' },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.id}
                      type="button"
                      aria-pressed={conflictMode === opt.id}
                      onClick={() => setConflictMode(opt.id)}
                      className={`py-1.5 px-2 rounded-xl border text-[11px] font-bold ${
                        conflictMode === opt.id
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                          : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]'
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={handleClose}
            className="px-3.5 py-2 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!inspection || busy}
            onClick={() => void handleImport()}
            className="px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold disabled:opacity-45"
          >
            {busy ? 'Importing…' : 'Import'}
          </button>
        </div>
      </div>
    </div>
  )
}
