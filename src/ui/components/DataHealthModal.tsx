import React, { useCallback, useEffect, useState } from 'react'
import { Activity, AlertTriangle, CheckCircle2, RefreshCw, Sparkles, X } from 'lucide-react'
import {
  fixDataHealthIssues,
  runDataHealthCheck,
  type DataHealthReport,
} from '../../core/healthCheck'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'

interface DataHealthModalProps {
  isOpen: boolean
  onClose: () => void
  onChanged?: () => void
}

function formatBytes(bytes: number | null): string {
  if (bytes === null) return 'Unknown'
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export const DataHealthModal: React.FC<DataHealthModalProps> = ({
  isOpen,
  onClose,
  onChanged,
}) => {
  const [report, setReport] = useState<DataHealthReport | null>(null)
  const [scanning, setScanning] = useState(false)
  const [fixing, setFixing] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)

  useBackLayer(isOpen, onClose, { scrollLock: true })

  const scan = useCallback(async () => {
    setScanning(true)
    setNotice(null)
    try {
      const next = await runDataHealthCheck()
      setReport(next)
    } finally {
      setScanning(false)
    }
  }, [])

  useEffect(() => {
    if (isOpen) void scan()
  }, [isOpen, scan])

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Data health check"
    >
      <div className="w-full max-w-md max-h-[88vh] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] flex flex-col overflow-hidden shadow-2xl">
        <header className="px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Activity size={16} className="text-[var(--color-accent)]" />
            <h2 className="text-sm font-bold text-[var(--color-ink)]">Data Health Check</h2>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              data-icon-id="data_health_rescan"
              aria-label={getIconAriaLabel('data_health_rescan')}
              disabled={scanning}
              onClick={() => void scan()}
              className="p-1.5 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] disabled:opacity-45"
            >
              <RefreshCw size={14} className={scanning ? 'animate-spin' : ''} />
            </button>
            <button
              type="button"
              data-icon-id="modal_close"
              aria-label={getIconAriaLabel('modal_close')}
              onClick={onClose}
              className="p-1.5 rounded-full text-[var(--color-ink-soft)]"
            >
              <X size={15} />
            </button>
          </div>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 text-xs">
          {notice && (
            <div className="rounded-xl border border-[var(--color-success)]/40 bg-[var(--color-success)]/10 px-3 py-2 font-semibold text-[var(--color-success)]">
              {notice}
            </div>
          )}

          {!report || scanning ? (
            <p className="py-8 text-center text-[var(--color-ink-soft)]">Scanning records and media...</p>
          ) : (
            <>
              <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 space-y-1.5">
                <div className="flex justify-between">
                  <span className="text-[var(--color-ink-soft)]">Total primary records</span>
                  <span className="font-bold text-[var(--color-ink)]">{report.storageEstimate.totalRecords}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--color-ink-soft)]">Media store total</span>
                  <span className="font-bold text-[var(--color-ink)]">{formatBytes(report.mediaUsage.totalBytes)}</span>
                </div>
                <div className="flex justify-between text-[11px] text-[var(--color-ink-soft)]">
                  <span>Photos / Video / Audio</span>
                  <span>
                    {formatBytes(report.mediaUsage.photoBytes)} · {formatBytes(report.mediaUsage.videoBytes)} · {formatBytes(report.mediaUsage.audioBytes)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-[var(--color-ink-soft)]">Persistent storage</span>
                  <span className="font-bold text-[var(--color-ink)]">
                    {report.isPersisted ? 'Protected' : 'Best effort'}
                  </span>
                </div>
              </div>

              {report.totalIssues === 0 ? (
                <div className="rounded-2xl border border-[var(--color-success)]/40 bg-[var(--color-success)]/10 p-4 flex items-center gap-2.5 text-[var(--color-success)] font-bold">
                  <CheckCircle2 size={18} className="shrink-0" />
                  <span>All records, links, and media files are healthy.</span>
                </div>
              ) : (
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 font-bold text-[var(--color-warn)]">
                    <AlertTriangle size={15} />
                    <span>{report.totalIssues} issue{report.totalIssues === 1 ? '' : 's'} detected</span>
                  </div>
                  <div className="space-y-1.5 max-h-56 overflow-y-auto">
                    {report.issues.map((issue) => (
                      <div
                        key={issue.id}
                        className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2"
                      >
                        <p className="font-bold text-[var(--color-ink)]">{issue.label}</p>
                        <p className="text-[11px] text-[var(--color-ink-soft)] break-all">{issue.detail}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {report && report.totalIssues > 0 && (
          <footer className="px-4 py-3 border-t border-[var(--color-line)] bg-[var(--color-bg)] flex justify-end gap-2">
            <button
              type="button"
              disabled={fixing}
              onClick={async () => {
                setFixing(true)
                try {
                  const res = await fixDataHealthIssues(report)
                  setNotice(`Safety snapshot created; cleaned ${res.cleanedCount} orphaned items.`)
                  await scan()
                  onChanged?.()
                } finally {
                  setFixing(false)
                }
              }}
              className="px-4 py-2 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
            >
              <Sparkles size={13} />
              <span>{fixing ? 'Cleaning...' : 'Clean orphans (with snapshot)'}</span>
            </button>
          </footer>
        )}
      </div>
    </div>
  )
}
