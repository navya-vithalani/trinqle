import React from 'react'
import { Trash2, X } from 'lucide-react'
import type { Part } from '../../legacy/types'
import type { CycleRowSummary } from '../../core/cycle'
import { formatDateForUser } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'

interface CycleEditDatesModalProps {
  isOpen: boolean
  todayLogicalDate: string
  editedStartDate: string
  editedEndDate: string
  setEditedStartDate: (v: string) => void
  setEditedEndDate: (v: string) => void
  onClose: () => void
  onSave: () => void
}

export const CycleEditDatesModal: React.FC<CycleEditDatesModalProps> = ({
  isOpen,
  todayLogicalDate,
  editedStartDate,
  editedEndDate,
  setEditedStartDate,
  setEditedEndDate,
  onClose,
  onSave,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })
  if (!isOpen) return null
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Edit current cycle dates"
    >
      <div className="w-full max-w-sm p-5 space-y-4 rounded-[var(--radius-l)] bg-[var(--color-surface)] border border-[var(--color-line)] shadow-xl">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold">Edit current cycle dates</h2>
            <p className="text-xs text-[var(--color-muted)]">
              Adjust the current period only. Past periods remain unchanged.
            </p>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label="Close date editor"
            className="p-1.5 rounded-lg hover:bg-[var(--color-bg)]"
          >
            <X size={16} />
          </button>
        </div>
        <label className="block space-y-1 text-xs font-semibold">
          Start date
          <input
            type="date"
            value={editedStartDate}
            max={todayLogicalDate}
            onChange={(event) => setEditedStartDate(event.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)]"
          />
        </label>
        <label className="block space-y-1 text-xs font-semibold">
          End date (optional)
          <input
            type="date"
            value={editedEndDate}
            min={editedStartDate}
            max={todayLogicalDate}
            onChange={(event) => setEditedEndDate(event.target.value)}
            className="w-full px-3 py-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-bg)]"
          />
        </label>
        <div className="flex justify-end gap-2 pt-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-2 rounded-lg border border-[var(--color-line)] text-xs font-semibold"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={onSave}
            className="px-3 py-2 rounded-lg bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
          >
            Save dates
          </button>
        </div>
      </div>
    </div>
  )
}

interface CycleDetailModalProps {
  detailRow: CycleRowSummary | null
  flaggedParts: Array<Pick<Part, 'id' | 'label'>>
  onClose: () => void
  onDeleteCycle: (cycleId: string) => void
}

export const CycleDetailModal: React.FC<CycleDetailModalProps> = ({
  detailRow,
  flaggedParts,
  onClose,
  onDeleteCycle,
}) => {
  useBackLayer(Boolean(detailRow), onClose, { scrollLock: true })
  if (!detailRow) return null
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Cycle details"
    >
      <div className="bg-[var(--color-surface)] border border-[var(--color-line)] rounded-[var(--radius-l)] shadow-xl w-full max-w-[calc(100vw-1.5rem)] sm:max-w-lg p-4 sm:p-5 space-y-4 max-h-[85vh] flex flex-col overflow-hidden min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="text-base font-bold text-[var(--color-ink)]">
              Cycle starting {formatDateForUser(detailRow.cycle.startDate)}
            </h3>
            <p className="text-xs text-[var(--color-muted)]">
              {detailRow.lengthDays} days total · {detailRow.bleedDays} period days
            </p>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label="Close cycle details"
            className="p-1.5 rounded-lg text-[var(--color-muted)] hover:bg-[var(--color-bg)]"
          >
            <X size={16} />
          </button>
        </div>

        {flaggedParts.length === 0 ? (
          <p className="text-xs text-[var(--color-muted)] py-4">
            No &ldquo;Show on cycle&rdquo; parts configured in your form.
          </p>
        ) : (
          <div className="overflow-auto flex-1 min-w-0 w-full border border-[var(--color-line)] rounded-xl">
            <table className="w-max min-w-full text-[11px] border-collapse">
              <thead className="bg-[var(--color-bg)] sticky top-0">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold text-[var(--color-muted)] sticky left-0 bg-[var(--color-bg)] border-b border-r border-[var(--color-line)]">
                    Part
                  </th>
                  {detailRow.cells.map((cell) => (
                    <th
                      key={cell.date}
                      className={`px-2 py-1.5 text-center font-medium border-b border-[var(--color-line)] ${
                        cell.isPeriodDay
                          ? 'bg-[var(--color-danger)]/15 text-[var(--color-danger)]'
                          : 'text-[var(--color-muted)]'
                      }`}
                    >
                      D{cell.dayInCycle}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {flaggedParts.map((fp) => (
                  <tr key={fp.id} className="border-b border-[var(--color-line)] last:border-b-0">
                    <td className="px-3 py-2 font-medium text-[var(--color-ink)] whitespace-nowrap sticky left-0 bg-[var(--color-surface)] border-r border-[var(--color-line)]">
                      {fp.label}
                    </td>
                    {detailRow.cells.map((cell) => {
                      const v = cell.valuesByPartId[fp.id]
                      const display =
                        v === null || v === undefined
                          ? '—'
                          : typeof v === 'boolean'
                            ? v
                              ? 'Y'
                              : 'N'
                            : Number.isInteger(v)
                              ? String(v)
                              : v.toFixed(1)
                      return (
                        <td
                          key={cell.date}
                          className={`px-2 py-2 text-center ${
                            cell.isPeriodDay ? 'bg-[var(--color-danger)]/8' : ''
                          }`}
                        >
                          {display}
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="flex items-center justify-between pt-2 border-t border-[var(--color-line)]">
          <button
            type="button"
            onClick={() => onDeleteCycle(detailRow.cycle.id)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10 transition-colors"
          >
            <Trash2 size={14} />
            <span>Delete period</span>
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] text-xs font-semibold"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
