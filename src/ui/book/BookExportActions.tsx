import React, { useState } from 'react'
import { Download, FileArchive, Globe, Printer, ShieldAlert } from 'lucide-react'
import { exportChapterHtml } from '../../core/bookHtmlExport'
import { exportChapterZipV3 } from '../../core/chapterZipV3'
import { downloadOrShareFile } from '../../core/export'
import { useBackLayer } from '../hooks/useBackLayer'
import { BookPrintModal, type PrintDocMode } from './BookPrintModal'

interface BookExportActionsProps {
  chapterId: string
  compact?: boolean
  onStatusMessage?: (msg: string) => void
}

export const BookExportActions: React.FC<BookExportActionsProps> = ({
  chapterId,
  compact = false,
  onStatusMessage,
}) => {
  const [busyKind, setBusyKind] = useState<'html' | 'zip' | null>(null)
  const [htmlNoticeOpen, setHtmlNoticeOpen] = useState(false)
  const [printMode, setPrintMode] = useState<PrintDocMode | null>(null)
  const [localStatus, setLocalStatus] = useState<string | null>(null)
  useBackLayer(htmlNoticeOpen, () => setHtmlNoticeOpen(false), { scrollLock: true })

  const report = (msg: string) => {
    setLocalStatus(msg)
    onStatusMessage?.(msg)
  }

  const runHtmlExport = async () => {
    setHtmlNoticeOpen(false)
    setBusyKind('html')
    try {
      const { filename, blob } = await exportChapterHtml(chapterId)
      const outcome = await downloadOrShareFile(filename, blob)
      if (outcome !== 'cancelled') {
        report('Offline HTML storybook exported.')
      }
    } catch (err: unknown) {
      report(err instanceof Error ? err.message : 'Failed to export HTML storybook')
    } finally {
      setBusyKind(null)
    }
  }

  const runZipExport = async () => {
    setBusyKind('zip')
    try {
      const { filename, blob } = await exportChapterZipV3(chapterId)
      const outcome = await downloadOrShareFile(filename, blob)
      if (outcome !== 'cancelled') {
        report('Chapter ZIP v3 exported.')
      }
    } catch (err: unknown) {
      report(err instanceof Error ? err.message : 'Failed to export Chapter ZIP')
    } finally {
      setBusyKind(null)
    }
  }

  return (
    <>
      <div className={compact ? 'grid grid-cols-3 gap-1.5' : 'space-y-2'}>
        <button
          type="button"
          disabled={busyKind !== null}
          onClick={() => setHtmlNoticeOpen(true)}
          className={
            compact
              ? 'py-2 px-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] flex items-center justify-center gap-1 hover:border-[var(--color-accent)] disabled:opacity-45'
              : 'w-full py-2.5 px-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] flex items-center justify-center gap-1.5 hover:border-[var(--color-accent)] disabled:opacity-45'
          }
        >
          <Globe size={13} />
          <span>{busyKind === 'html' ? 'Exporting...' : compact ? 'HTML' : 'Download Offline HTML'}</span>
        </button>

        <button
          type="button"
          disabled={busyKind !== null}
          onClick={() => setPrintMode('book')}
          className={
            compact
              ? 'py-2 px-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] flex items-center justify-center gap-1 hover:border-[var(--color-accent)] disabled:opacity-45'
              : 'w-full py-2.5 px-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] flex items-center justify-center gap-1.5 hover:border-[var(--color-accent)] disabled:opacity-45'
          }
        >
          <Printer size={13} />
          <span>{compact ? 'PDF' : 'Save as PDF (Experimental)'}</span>
        </button>

        <button
          type="button"
          disabled={busyKind !== null}
          onClick={() => void runZipExport()}
          className={
            compact
              ? 'py-2 px-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-bold text-[var(--color-ink)] flex items-center justify-center gap-1 hover:border-[var(--color-accent)] disabled:opacity-45'
              : 'w-full py-2.5 px-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] flex items-center justify-center gap-1.5 hover:border-[var(--color-accent)] disabled:opacity-45'
          }
        >
          {compact ? <FileArchive size={13} /> : <Download size={14} />}
          <span>{busyKind === 'zip' ? 'Saving...' : compact ? 'ZIP' : 'Download Chapter ZIP'}</span>
        </button>
      </div>

      {!onStatusMessage && localStatus && (
        <p className="text-[11px] font-semibold text-[var(--color-success)] mt-1">{localStatus}</p>
      )}

      {/* Privacy Notice prior to HTML export */}
      {htmlNoticeOpen && (
        <div
          className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-black/65 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Private writing notice"
        >
          <div className="w-full max-w-sm bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl p-5 space-y-4">
            <div className="flex items-start gap-2.5">
              <div className="p-2 rounded-xl bg-[var(--color-warn)]/15 text-[var(--color-warn)] shrink-0">
                <ShieldAlert size={18} />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm font-extrabold text-[var(--color-ink)]">
                  Private writing inside
                </h3>
                <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
                  This standalone HTML file contains your journal writing, photos, charts, and daily forms embedded directly inside the file for offline viewing. Keep it safe before sharing.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setHtmlNoticeOpen(false)}
                className="flex-1 py-2.5 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void runHtmlExport()}
                className="flex-1 py-2.5 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold active:scale-95"
              >
                Export HTML
              </button>
            </div>
          </div>
        </div>
      )}

      {printMode && (
        <BookPrintModal
          isOpen={true}
          chapterId={chapterId}
          initialDocMode={printMode}
          onClose={() => setPrintMode(null)}
        />
      )}
    </>
  )
}
