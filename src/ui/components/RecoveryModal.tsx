import React, { useCallback, useEffect, useState } from 'react'
import { Download, History, Plus, RotateCcw, X } from 'lucide-react'
import {
  createSafetySnapshot,
  exportSafetySnapshotZip,
  listSafetySnapshots,
  restoreSafetySnapshot,
  type SafetySnapshotSummary,
} from '../../core/snapshots'
import { downloadOrShareFile } from '../../core/export'
import { formatDateTimeForUser } from '../../core/settings'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'

interface RecoveryModalProps {
  isOpen: boolean
  onClose: () => void
  onRestored?: () => void
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export const RecoveryModal: React.FC<RecoveryModalProps> = ({
  isOpen,
  onClose,
  onRestored,
}) => {
  const [snapshots, setSnapshots] = useState<SafetySnapshotSummary[]>([])
  const [busy, setBusy] = useState(false)
  const [pendingSnap, setPendingSnap] = useState<SafetySnapshotSummary | null>(null)
  const [statusMsg, setStatusMsg] = useState<string | null>(null)

  useBackLayer(isOpen && !pendingSnap, onClose, { scrollLock: true })
  useBackLayer(pendingSnap !== null, () => setPendingSnap(null), { scrollLock: true })

  const loadSnaps = useCallback(async () => {
    const list = await listSafetySnapshots()
    setSnapshots(list)
  }, [])

  useEffect(() => {
    if (isOpen) void loadSnaps()
  }, [isOpen, loadSnaps])

  if (!isOpen) return null

  return (
    <div
      className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Safety snapshots"
    >
      <div className="w-full max-w-md max-h-[88vh] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] flex flex-col overflow-hidden shadow-2xl">
        <header className="px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <History size={16} className="text-[var(--color-accent)]" />
            <h2 className="text-sm font-bold text-[var(--color-ink)]">Safety Snapshots</h2>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            aria-label={getIconAriaLabel('modal_close')}
            onClick={onClose}
            className="p-1.5 rounded-full text-[var(--color-ink-soft)]"
          >
            <X size={15} />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-3 text-xs">
          <p className="text-[11px] text-[var(--color-ink-soft)] leading-relaxed">
            Local data-only snapshots are taken weekly and automatically before destructive actions (Delete All Data, Restore, Chapter Close, Health Cleanup).
          </p>

          {statusMsg && (
            <div className="rounded-xl border border-[var(--color-accent)]/40 bg-[var(--color-accent)]/10 px-3 py-2 font-semibold text-[var(--color-accent)]">
              {statusMsg}
            </div>
          )}

          <button
            type="button"
            disabled={busy}
            onClick={async () => {
              setBusy(true)
              try {
                await createSafetySnapshot('manual', 'Manual safety snapshot')
                await loadSnaps()
                setStatusMsg('Manual snapshot created.')
              } finally {
                setBusy(false)
              }
            }}
            className="w-full py-2 px-3 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] font-bold text-[var(--color-ink)] inline-flex items-center justify-center gap-1.5"
          >
            <Plus size={13} />
            <span>Create manual snapshot now</span>
          </button>

          {snapshots.length === 0 ? (
            <p className="py-6 text-center text-[var(--color-ink-soft)] italic">
              No v3 safety snapshots yet.
            </p>
          ) : (
            <div className="space-y-2">
              {snapshots.map((snap) => (
                <div
                  key={snap.id}
                  className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 flex items-center justify-between gap-2"
                >
                  <div className="min-w-0 space-y-0.5">
                    <p className="font-bold text-[var(--color-ink)] break-words whitespace-normal">
                      {snap.label}
                    </p>
                    <p className="text-[10px] text-[var(--color-ink-soft)]">
                      {formatDateTimeForUser(snap.createdAt)} · {formatBytes(snap.sizeBytes)}
                    </p>
                    <p className="text-[10px] text-[var(--color-ink-soft)]">
                      {snap.entriesCount ?? 0} entries · {snap.capturesCount ?? 0} captures · {snap.daysCount} days
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setBusy(true)
                        try {
                          const exported = await exportSafetySnapshotZip(snap.id)
                          await downloadOrShareFile(exported.filename, exported.blob)
                          setStatusMsg('Snapshot ZIP exported.')
                        } catch (err: unknown) {
                          setStatusMsg(err instanceof Error ? err.message : 'Export failed')
                        } finally {
                          setBusy(false)
                        }
                      }}
                      className="px-2.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] text-[11px] font-semibold inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      <Download size={11} />
                      <span>Export</span>
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setPendingSnap(snap)}
                      className="px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-bold inline-flex items-center gap-1 disabled:opacity-50"
                    >
                      <RotateCcw size={11} />
                      <span>Restore</span>
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {pendingSnap && (
            <div
              className="fixed inset-0 z-[80] flex items-center justify-center p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
              role="dialog"
              aria-modal="true"
              aria-label="Confirm snapshot restore"
            >
              <div className="w-full max-w-xs rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
                <h3 className="text-sm font-bold text-[var(--color-ink)]">Restore this snapshot?</h3>
                <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
                  Replaces current data with{' '}
                  <strong className="text-[var(--color-ink)]">{pendingSnap.label}</strong> ({pendingSnap.entriesCount ?? 0} entries, {pendingSnap.daysCount} days). Another safety snapshot will be created first.
                </p>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => setPendingSnap(null)}
                    className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink-soft)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      const snap = pendingSnap
                      setPendingSnap(null)
                      setBusy(true)
                      try {
                        await restoreSafetySnapshot(snap.id)
                        setStatusMsg('Snapshot restored cleanly.')
                        onRestored?.()
                      } catch (err: unknown) {
                        setStatusMsg(err instanceof Error ? err.message : 'Restore failed')
                      } finally {
                        setBusy(false)
                      }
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
      </div>
    </div>
  )
}
