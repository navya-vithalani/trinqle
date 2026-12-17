import React, { useCallback, useEffect, useState } from 'react'
import { HardDrive, Trash2 } from 'lucide-react'
import { usage } from '../../core/media'
import { emptyTrash, getTrashSummary, type TrashSummary } from '../../data/repositories'
import type { MediaKind } from '../../data/types'

interface TrashStorageCardProps {
  onDataMutated?: () => void
  showToast: (msg: string) => void
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export const TrashStorageCard: React.FC<TrashStorageCardProps> = ({
  onDataMutated,
  showToast,
}) => {
  const [usageStats, setUsageStats] = useState<{
    totalBytes: number
    byKind: Record<MediaKind, { bytes: number; count: number }>
  } | null>(null)
  const [trash, setTrash] = useState<TrashSummary | null>(null)
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [busy, setBusy] = useState(false)

  const refresh = useCallback(async () => {
    const [u, t] = await Promise.all([usage(), getTrashSummary()])
    setUsageStats(u)
    setTrash(t)
  }, [])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const handleEmptyTrash = async () => {
    setBusy(true)
    try {
      const res = await emptyTrash()
      setConfirmOpen(false)
      await refresh()
      onDataMutated?.()
      showToast(
        `Emptied trash (${res.purgedCaptures} captures, ${res.purgedEntries} entries, ${res.purgedMedia} media)`
      )
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Unable to empty trash')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="sticker-card p-4 space-y-3">
      <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--color-line)]">
        <div className="flex items-center space-x-2">
          <HardDrive size={16} className="text-[var(--color-accent)]" />
          <h2 className="text-sm font-bold text-[var(--color-ink)]">Media Storage &amp; Trash</h2>
        </div>
        {usageStats && (
          <span className="text-[11px] font-bold text-[var(--color-ink-soft)]">
            {formatBytes(usageStats.totalBytes)}
          </span>
        )}
      </div>

      {usageStats && (
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1.5">
            <div className="text-[10px] font-bold text-[var(--color-ink-soft)] uppercase">
              Photos
            </div>
            <div className="text-xs font-extrabold text-[var(--color-ink)]">
              {usageStats.byKind.photo.count}
            </div>
            <div className="text-[10px] text-[var(--color-ink-soft)]">
              {formatBytes(usageStats.byKind.photo.bytes)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1.5">
            <div className="text-[10px] font-bold text-[var(--color-ink-soft)] uppercase">
              Videos
            </div>
            <div className="text-xs font-extrabold text-[var(--color-ink)]">
              {usageStats.byKind.video.count}
            </div>
            <div className="text-[10px] text-[var(--color-ink-soft)]">
              {formatBytes(usageStats.byKind.video.bytes)}
            </div>
          </div>
          <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1.5">
            <div className="text-[10px] font-bold text-[var(--color-ink-soft)] uppercase">
              Voice
            </div>
            <div className="text-xs font-extrabold text-[var(--color-ink)]">
              {usageStats.byKind.audio.count}
            </div>
            <div className="text-[10px] text-[var(--color-ink-soft)]">
              {formatBytes(usageStats.byKind.audio.bytes)}
            </div>
          </div>
        </div>
      )}

      <div className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-bold text-[var(--color-ink)]">Deleted items &amp; unused media</p>
            <p className="text-[11px] text-[var(--color-ink-soft)]">
              {trash
                ? `${trash.deletedCaptures} captures, ${trash.deletedEntries} entries, ${trash.unreferencedMedia} unreferenced media (${formatBytes(trash.unreferencedMediaBytes)})`
                : 'Scanning trash...'}
            </p>
          </div>
          <button
            type="button"
            disabled={busy || !trash || trash.totalItems === 0}
            onClick={() => setConfirmOpen(true)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-danger)]/50 bg-[var(--color-surface)] text-xs font-bold text-[var(--color-danger)] disabled:opacity-45 shrink-0"
          >
            <Trash2 size={13} />
            <span>Empty trash</span>
          </button>
        </div>

        {confirmOpen && (
          <div className="pt-2 border-t border-[var(--color-line)] flex items-center justify-between gap-2">
            <p className="text-[11px] text-[var(--color-danger)] font-semibold">
              Permanently purge soft-deleted records and unreferenced media files?
            </p>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                disabled={busy}
                onClick={() => setConfirmOpen(false)}
                className="px-2.5 py-1 rounded-lg border border-[var(--color-line)] text-[11px] font-bold text-[var(--color-ink)]"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleEmptyTrash()}
                className="px-2.5 py-1 rounded-lg bg-[var(--color-danger)] text-[var(--color-on-accent,white)] text-[11px] font-bold disabled:opacity-50"
              >
                {busy ? 'Purging...' : 'Confirm'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
