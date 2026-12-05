import React, { useEffect, useState } from 'react'
import { CalendarDays, Droplets, ExternalLink, X } from 'lucide-react'
import type { Cycle } from '../../data/types'
import { CycleRepository } from '../../data/repositories/CycleRepository'
import {
  daysBetween,
  getCycleBannerSummary,
  isEarlyEnd,
  isEarlyPeriodStart,
  isForgottenEnd,
} from '../../core/cycle'
import { formatDateForUser } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'

interface CyclePopupModalProps {
  isOpen: boolean
  todayLogicalDate: string
  predictionsEnabled: boolean
  onClose: () => void
  onChanged: () => Promise<void> | void
  onOpenCyclePage: () => void
}

const cycleRepo = new CycleRepository()

export const CyclePopupModal: React.FC<CyclePopupModalProps> = ({
  isOpen,
  todayLogicalDate,
  predictionsEnabled,
  onClose,
  onChanged,
  onOpenCyclePage,
}) => {
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const showToast = (msg: string) => {
    setToastMessage(msg)
    setTimeout(() => setToastMessage((cur) => (cur === msg ? null : cur)), 2400)
  }
  const [cycles, setCycles] = useState<Cycle[]>([])
  const [showEarlierInput, setShowEarlierInput] = useState(false)
  const [earlierDate, setEarlierDate] = useState(todayLogicalDate)
  const [showEndEarlierInput, setShowEndEarlierInput] = useState(false)
  const [endEarlierDate, setEndEarlierDate] = useState(todayLogicalDate)
  const [confirmEarlyEnd, setConfirmEarlyEnd] = useState(false)
  const [confirmEarlyStartDays, setConfirmEarlyStartDays] = useState<number | null>(null)
  const [busy, setBusy] = useState(false)

  useBackLayer(isOpen, onClose, { scrollLock: true })

  const reload = async () => {
    const all = await cycleRepo.getAllCycles()
    setCycles(all)
  }

  useEffect(() => {
    if (!isOpen) return
    setShowEarlierInput(false)
    setShowEndEarlierInput(false)
    setConfirmEarlyEnd(false)
    setConfirmEarlyStartDays(null)
    setEarlierDate(todayLogicalDate)
    setEndEarlierDate(todayLogicalDate)
    void reload()
  }, [isOpen, todayLogicalDate])

  if (!isOpen) return null

  const summary = getCycleBannerSummary({
    cycles,
    todayLogicalDate,
    predictionsEnabled,
  })
  const activeCycle = summary.activeCycle
  const lastPeriod = activeCycle || summary.lastCompleted
  const earlyStartCheck = !activeCycle
    ? isEarlyPeriodStart(cycles, todayLogicalDate)
    : { early: false, daysSinceEnded: null }
  const forgottenPrompt =
    activeCycle !== undefined && isForgottenEnd(activeCycle.startDate, todayLogicalDate)

  const handleStartToday = async (force = false) => {
    if (busy) return
    if (!force && earlyStartCheck.early && earlyStartCheck.daysSinceEnded !== null) {
      setConfirmEarlyStartDays(earlyStartCheck.daysSinceEnded)
      return
    }
    setBusy(true)
    try {
      await cycleRepo.startCycle(todayLogicalDate)
      setConfirmEarlyStartDays(null)
      await reload()
      await onChanged()
      showToast('Period started today')
    } finally {
      setBusy(false)
    }
  }

  const handleEndPeriod = async (targetDate: string, force = false) => {
    if (!activeCycle || busy) return
    if (targetDate < activeCycle.startDate) {
      showToast('End date cannot be before start date')
      return
    }
    if (!force && isEarlyEnd(activeCycle.startDate, targetDate)) {
      setConfirmEarlyEnd(true)
      return
    }
    setBusy(true)
    try {
      await cycleRepo.endCycle(activeCycle.id, targetDate)
      setConfirmEarlyEnd(false)
      setShowEndEarlierInput(false)
      await reload()
      await onChanged()
      showToast('Period ended')
    } finally {
      setBusy(false)
    }
  }

  const handleApplyEarlierStart = async () => {
    if (busy || !earlierDate || earlierDate > todayLogicalDate) return
    setBusy(true)
    try {
      if (activeCycle) {
        await cycleRepo.updateCycle({
          ...activeCycle,
          startDate: earlierDate,
        })
        showToast(`Start date updated to ${formatDateForUser(earlierDate)}`)
      } else {
        await cycleRepo.startCycle(earlierDate)
        showToast(`Period started ${formatDateForUser(earlierDate)}`)
      }
      setShowEarlierInput(false)
      await reload()
      await onChanged()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Period tracker"
    >
      <div className="bg-[var(--color-surface)] border border-[var(--color-line)] rounded-[var(--radius-l)] shadow-xl max-w-sm w-full p-5 space-y-4">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-[var(--color-danger)]/12 text-[var(--color-danger)]">
              <Droplets size={18} />
            </div>
            <div>
              <h3 className="text-base font-bold text-[var(--color-ink)]">Cycle Check-in</h3>
              <p className="text-xs text-[var(--color-muted)]">{summary.phaseLabel}</p>
            </div>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label="Close period popup"
            className="p-1.5 rounded-lg text-[var(--color-muted)] hover:bg-[var(--color-bg)] transition-colors"
          >
            <X size={16} />
          </button>
        </div>

        {toastMessage && (
          <div
            role="status"
            className="text-center text-xs font-semibold py-1 px-3 rounded-full bg-[var(--color-ink)] text-[var(--color-surface)]"
          >
            {toastMessage}
          </div>
        )}

        {/* Last / Active Period Summary */}
        <div className="p-3 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] space-y-1">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--color-muted)]">
            {activeCycle ? 'Current period' : 'Last period'}
          </p>
          {lastPeriod ? (
            <div className="text-xs text-[var(--color-ink)] space-y-0.5">
              <p className="font-semibold">
                Started {formatDateForUser(lastPeriod.startDate)}
                {lastPeriod.endDate ? ` · Ended ${formatDateForUser(lastPeriod.endDate)}` : ' · Ongoing'}
              </p>
              <p className="text-[var(--color-muted)]">
                {activeCycle
                  ? `Day ${Math.max(1, daysBetween(activeCycle.startDate, todayLogicalDate) + 1)} today`
                  : `${Math.max(1, daysBetween(lastPeriod.startDate, lastPeriod.endDate!) + 1)} days`}
                {summary.countdownLabel ? ` · ${summary.countdownLabel}` : ''}
              </p>
            </div>
          ) : (
            <p className="text-xs text-[var(--color-muted)]">
              No period logged yet. Tap Start period when bleeding begins.
            </p>
          )}
        </div>

        {forgottenPrompt && activeCycle && (
          <div className="p-3 rounded-[var(--radius-m)] bg-[var(--color-warn)]/12 border border-[var(--color-warn)]/40 text-xs text-[var(--color-ink)] space-y-2">
            <p>
              This period has been open for{' '}
              {daysBetween(activeCycle.startDate, todayLogicalDate) + 1} days — did it end
              earlier?
            </p>
            <button
              type="button"
              onClick={() => setShowEndEarlierInput((v) => !v)}
              className="text-xs font-semibold text-[var(--color-accent)] hover:underline"
            >
              Pick an earlier end date
            </button>
          </div>
        )}

        {/* Instant Start / End Action (no Save step) */}
        <div className="space-y-2">
          {!activeCycle ? (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStartToday(false)}
                className={
                  earlyStartCheck.early
                    ? 'w-full py-1.5 px-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)] text-xs font-medium transition-colors hover:border-[var(--color-line)] disabled:opacity-60'
                    : 'w-full py-2.5 px-4 rounded-xl bg-[var(--color-danger)] hover:opacity-90 text-[var(--color-on-accent,white)] text-sm font-bold shadow-xs transition-opacity disabled:opacity-60'
                }
              >
                Start period
              </button>
              {confirmEarlyStartDays !== null && (
                <div
                  role="alertdialog"
                  aria-label="Start a new period?"
                  className="p-3 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] space-y-2 text-xs"
                >
                  <p className="font-bold text-[var(--color-ink)]">Start a new period?</p>
                  <p className="text-[var(--color-ink-soft)] leading-relaxed">
                    Your last period ended {confirmEarlyStartDays}{' '}
                    {confirmEarlyStartDays === 1 ? 'day' : 'days'} ago, which is earlier than
                    usual. Start a new period anyway?
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmEarlyStartDays(null)}
                      className="px-2.5 py-1 rounded-md border border-[var(--color-line)] text-[var(--color-ink-soft)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleStartToday(true)}
                      className="px-2.5 py-1 rounded-md bg-[var(--color-danger)] text-[var(--color-on-accent,white)] font-semibold"
                    >
                      Start period
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleEndPeriod(todayLogicalDate, false)}
                className="w-full py-2.5 px-4 rounded-xl bg-[var(--color-ink)] text-[var(--color-surface)] hover:opacity-90 text-sm font-bold shadow-xs transition-opacity disabled:opacity-60"
              >
                End period
              </button>
              {confirmEarlyEnd && (
                <div className="p-2.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] space-y-2 text-xs">
                  <p className="text-[var(--color-ink)]">
                    Logged length is under 3 days. End period today anyway?
                  </p>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmEarlyEnd(false)}
                      className="px-2.5 py-1 rounded-md border border-[var(--color-line)] text-[var(--color-muted)]"
                    >
                      Keep active
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleEndPeriod(todayLogicalDate, true)}
                      className="px-2.5 py-1 rounded-md bg-[var(--color-danger)] text-[var(--color-on-accent,white)] font-semibold"
                    >
                      Yes, end today
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Started earlier? date picker */}
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => setShowEarlierInput((v) => !v)}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--color-accent)] hover:underline"
            >
              <CalendarDays size={13} />
              <span>{activeCycle ? 'Started earlier? Adjust start date' : 'Started earlier?'}</span>
            </button>

            {activeCycle && (
              <button
                type="button"
                onClick={() => setShowEndEarlierInput((v) => !v)}
                className="text-xs font-medium text-[var(--color-muted)] hover:text-[var(--color-ink)]"
              >
                Ended earlier?
              </button>
            )}
          </div>

          {showEarlierInput && (
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)]">
              <input
                type="date"
                aria-label="Period start date"
                max={todayLogicalDate}
                value={earlierDate}
                onChange={(e) => setEarlierDate(e.target.value)}
                className="flex-1 text-xs px-2 py-1.5 rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]"
              />
              <button
                type="button"
                disabled={busy || !earlierDate || earlierDate > todayLogicalDate}
                onClick={() => void handleApplyEarlierStart()}
                className="px-3 py-1.5 rounded-md bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-semibold disabled:opacity-50"
              >
                Apply
              </button>
            </div>
          )}

          {showEndEarlierInput && activeCycle && (
            <div className="flex items-center gap-2 p-2.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)]">
              <input
                type="date"
                aria-label="Period end date"
                min={activeCycle.startDate}
                max={todayLogicalDate}
                value={endEarlierDate}
                onChange={(e) => setEndEarlierDate(e.target.value)}
                className="flex-1 text-xs px-2 py-1.5 rounded-md border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]"
              />
              <button
                type="button"
                disabled={
                  busy ||
                  !endEarlierDate ||
                  endEarlierDate < activeCycle.startDate ||
                  endEarlierDate > todayLogicalDate
                }
                onClick={() => void handleEndPeriod(endEarlierDate, true)}
                className="px-3 py-1.5 rounded-md bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-semibold disabled:opacity-50"
              >
                End
              </button>
            </div>
          )}
        </div>

        {/* Open Cycle Page */}
        <div className="pt-2 border-t border-[var(--color-line)]">
          <button
            type="button"
            onClick={() => {
              onClose()
              onOpenCyclePage()
            }}
            className="w-full py-2 px-3 rounded-xl border border-[var(--color-line)] hover:bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] flex items-center justify-center gap-1.5 transition-colors"
          >
            <span>Open Cycle page</span>
            <ExternalLink size={13} />
          </button>
        </div>
      </div>
    </div>
  )
}
