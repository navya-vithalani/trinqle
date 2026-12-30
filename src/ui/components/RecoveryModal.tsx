import React, { useCallback, useEffect, useState } from 'react'
import { Download, History, Plus, RotateCcw } from 'lucide-react'
import {
  createSafetySnapshot,
  exportSafetySnapshotZip,
  listSafetySnapshots,
  restoreSafetySnapshot,
  type SafetySnapshotSummary,
} from '../../core/snapshots'
import { formatBytes } from '../../core/binary'
import { downloadOrShareFile } from '../../core/export'
import { formatDateTimeForUser } from '../../core/settings'
import { EmptyState } from './EmptyState'
import { ConfirmDialog, Modal } from './Modal'

interface RecoveryModalProps {
  isOpen: boolean
  onClose: () => void
  onRestored?: () => void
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

  const loadSnaps = useCallback(async () => {
    const list = await listSafetySnapshots()
    setSnapshots(list)
  }, [])

  useEffect(() => {
    if (isOpen) void loadSnaps()
  }, [isOpen, loadSnaps])

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        title="Safety Snapshots"
        ariaLabel="Safety snapshots"
        zIndexClass="z-[75]"
        headerIcon={<History size={16} className="text-[var(--color-accent)]" />}
        bodyClassName="space-y-3 text-xs"
      >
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
          <EmptyState
            compact
            icon={<History size={18} />}
            title="No safety snapshots yet"
            description="Create a manual snapshot above or one will be taken automatically before major changes."
          />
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
                        const outcome = await downloadOrShareFile(exported.filename, exported.blob)
                        setStatusMsg(outcome === 'cancelled' ? 'Export cancelled.' : 'Snapshot ZIP exported.')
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
      </Modal>

      <ConfirmDialog
        isOpen={pendingSnap !== null}
        title="Restore this snapshot?"
        ariaLabel="Confirm snapshot restore"
        zIndexClass="z-[80]"
        confirmLabel="Restore"
        busy={busy}
        message={
          pendingSnap ? (
            <>
              Replaces current data with{' '}
              <strong className="text-[var(--color-ink)]">{pendingSnap.label}</strong> (
              {pendingSnap.entriesCount ?? 0} entries, {pendingSnap.daysCount} days). Another
              safety snapshot will be created first.
            </>
          ) : null
        }
        onCancel={() => setPendingSnap(null)}
        onConfirm={() => {
          if (!pendingSnap) return
          const snap = pendingSnap
          setPendingSnap(null)
          setBusy(true)
          void restoreSafetySnapshot(snap.id)
            .then(() => {
              setStatusMsg('Snapshot restored cleanly.')
              onRestored?.()
            })
            .catch((err: unknown) => {
              setStatusMsg(err instanceof Error ? err.message : 'Restore failed')
            })
            .finally(() => {
              setBusy(false)
            })
        }}
      />
    </>
  )
}
