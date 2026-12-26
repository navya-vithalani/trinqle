import React from 'react'
import { Trash2 } from 'lucide-react'
import type { CycleRowSummary } from '../../core/cycle'
import { formatDateForUser } from '../../core/settings'
import { Modal } from '../components/Modal'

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
}) => (
  <Modal
    isOpen={isOpen}
    onClose={onClose}
    title="Edit current cycle dates"
    subtitle="Adjust the current period only. Past periods remain unchanged."
    ariaLabel="Edit current cycle dates"
    size="sm"
    bodyClassName="space-y-3"
    footer={
      <div className="flex justify-end gap-2">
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
    }
  >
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
  </Modal>
)

interface CycleDetailModalProps {
  detailRow: CycleRowSummary | null
  flaggedParts: Array<{ id: string; label?: string }>
  onClose: () => void
  onDeleteCycle: (cycleId: string) => void
}

export const CycleDetailModal: React.FC<CycleDetailModalProps> = ({
  detailRow,
  flaggedParts,
  onClose,
  onDeleteCycle,
}) => (
  <Modal
    isOpen={Boolean(detailRow)}
    onClose={onClose}
    title={detailRow ? `Cycle starting ${formatDateForUser(detailRow.cycle.startDate)}` : ''}
    subtitle={
      detailRow ? `${detailRow.lengthDays} days total · ${detailRow.bleedDays} period days` : undefined
    }
    ariaLabel="Cycle details"
    size="lg"
    bodyClassName="flex flex-col min-w-0"
    footer={
      detailRow ? (
        <div className="flex items-center justify-between">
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
      ) : undefined
    }
  >
    {detailRow && flaggedParts.length === 0 ? (
      <p className="text-xs text-[var(--color-muted)] py-4">
        No &ldquo;Show on cycle&rdquo; parts configured in your form.
      </p>
    ) : detailRow ? (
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
    ) : null}
  </Modal>
)
