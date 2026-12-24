import React, { useEffect, useState } from 'react'
import { Calendar, X } from 'lucide-react'
import type { Chapter } from '../../data/types'
import { loadItemHistoryEntries } from '../../core/dashboardCharts'
import { formatDateForUser } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'

interface ItemHistoryModalProps {
  isOpen: boolean
  itemId: string | null
  itemName: string
  chapter: Chapter | null
  isPracticeMode: boolean
  onClose: () => void
  onSelectDate?: (date: string) => void
}

export const ItemHistoryModal: React.FC<ItemHistoryModalProps> = ({
  isOpen,
  itemId,
  itemName,
  chapter,
  isPracticeMode,
  onClose,
  onSelectDate,
}) => {
  const [scopeAll, setScopeAll] = useState(false)
  const [loading, setLoading] = useState(false)
  const [rows, setRows] = useState<
    Array<{ date: string; trinketTitle: string; entryId: string; excerpt?: string }>
  >([])

  useBackLayer(isOpen, onClose, { scrollLock: true })

  useEffect(() => {
    if (!isOpen || !itemId) return
    let cancelled = false
    setLoading(true)
    void loadItemHistoryEntries(itemId, scopeAll ? null : chapter, isPracticeMode)
      .then((res) => {
        if (!cancelled) setRows(res)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isOpen, itemId, chapter, isPracticeMode, scopeAll])

  if (!isOpen || !itemId) return null

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`Item history for ${itemName}`}
        className="w-full max-w-[440px] max-h-[82vh] bg-[var(--color-surface)] border-t-2 sm:border-2 border-[var(--color-line)] rounded-t-3xl sm:rounded-3xl p-5 flex flex-col gap-3 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-accent)]">
              Item History
            </p>
            <h3 className="text-base font-extrabold text-[var(--color-ink)] break-words">
              {itemName}
            </h3>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label="Close item history"
            className="p-1.5 rounded-full hover:bg-[var(--color-bg)] text-[var(--color-ink-soft)] shrink-0"
          >
            <X size={18} />
          </button>
        </div>

        <div className="inline-flex self-start rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 text-[11px] font-bold">
          <button
            type="button"
            aria-pressed={!scopeAll}
            onClick={() => setScopeAll(false)}
            className={`px-3 py-1 rounded-lg ${
              !scopeAll
                ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                : 'text-[var(--color-ink-soft)]'
            }`}
          >
            Current chapter
          </button>
          <button
            type="button"
            aria-pressed={scopeAll}
            onClick={() => setScopeAll(true)}
            className={`px-3 py-1 rounded-lg ${
              scopeAll
                ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                : 'text-[var(--color-ink-soft)]'
            }`}
          >
            All history
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pr-0.5">
          {loading ? (
            <p className="text-xs text-[var(--color-ink-soft)] py-6 text-center">Loading entries…</p>
          ) : rows.length === 0 ? (
            <p className="text-xs text-[var(--color-ink-soft)] py-6 text-center">
              No entries tagged with {itemName} in this window yet.
            </p>
          ) : (
            rows.map((r) => (
              <button
                key={r.entryId}
                type="button"
                onClick={() => {
                  onClose()
                  onSelectDate?.(r.date)
                }}
                className="w-full text-left p-3 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] transition-colors space-y-1"
              >
                <div className="flex items-center justify-between gap-2 text-xs font-bold text-[var(--color-ink)]">
                  <span>{r.trinketTitle}</span>
                  <span className="inline-flex items-center gap-1 text-[11px] text-[var(--color-ink-soft)]">
                    <Calendar size={11} />
                    {formatDateForUser(r.date)}
                  </span>
                </div>
                {r.excerpt && (
                  <p className="text-[11px] text-[var(--color-ink-soft)] break-words">
                    {r.excerpt}
                  </p>
                )}
              </button>
            ))
          )}
        </div>
      </div>
    </div>
  )
}
