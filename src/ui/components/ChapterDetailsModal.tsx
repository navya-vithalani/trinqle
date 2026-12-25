import React, { useEffect, useState } from 'react'
import { X, Calendar, BookMarked, Save, Lock } from 'lucide-react'
import type { Chapter } from '../../data/types'
import {
  DEFAULT_CHAPTER_TITLE,
  MAX_CHAPTER_DAYS,
  MIN_CHAPTER_DAYS,
  MIN_END_DAYS_FROM_TODAY,
  calculateChapterDuration,
  canAdjustChapterEndDate,
  getPlannedEndBounds,
  isPlannedEndDateValid,
} from '../../core/chapters'
import { LIMITS } from '../../core/limits'
import { formatDateForUser } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'

interface ChapterDetailsModalProps {
  isOpen: boolean
  chapter: Chapter | null
  todayLogicalDate: string
  daysRemaining: number
  isPreviewOnly?: boolean
  onClose: () => void
  onSaveDetails: (updates: {
    title?: string
    summary?: string
    plannedEndDate?: string
  }) => Promise<void>
  onOpenStorybookBuilder: () => void
  onOpenClosingCeremony?: () => void
}

/**
 * Chapter Overview popup showing title, summary, planned end date,
 * Storybook Builder launcher, and Closing Ceremony trigger.
 */
export const ChapterDetailsModal: React.FC<ChapterDetailsModalProps> = ({
  isOpen,
  chapter,
  todayLogicalDate,
  daysRemaining,
  isPreviewOnly = false,
  onClose,
  onSaveDetails,
  onOpenStorybookBuilder,
  onOpenClosingCeremony,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })

  const [workingTitle, setWorkingTitle] = useState('')
  const [workingSummary, setWorkingSummary] = useState('')
  const [selectedDate, setSelectedDate] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  useEffect(() => {
    if (isOpen && chapter) {
      setWorkingTitle(chapter.title || '')
      setWorkingSummary(chapter.summary || '')
      setSelectedDate(chapter.plannedEndDate)
      setError(null)
    }
  }, [isOpen, chapter])

  if (!isOpen || !chapter) return null

  const canAdjustDate = canAdjustChapterEndDate(daysRemaining)
  const bounds = getPlannedEndBounds(chapter.startDate, todayLogicalDate)
  const duration = calculateChapterDuration(chapter.startDate, selectedDate || chapter.plannedEndDate)

  const handleSave = async () => {
    if (isPreviewOnly) {
      onClose()
      return
    }
    if (canAdjustDate && !isPlannedEndDateValid(chapter.startDate, selectedDate, todayLogicalDate)) {
      setError(
        `End date must keep chapter ${MIN_CHAPTER_DAYS}–${MAX_CHAPTER_DAYS} days long and at least ${MIN_END_DAYS_FROM_TODAY} days away.`
      )
      return
    }

    setIsSaving(true)
    try {
      await onSaveDetails({
        title: workingTitle.trim() || undefined,
        summary: workingSummary.trim() || undefined,
        plannedEndDate: canAdjustDate ? selectedDate : undefined,
      })
      onClose()
    } catch {
      setError('Failed to save chapter details.')
    } finally {
      setIsSaving(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Chapter Overview"
    >
      <div className="bg-[var(--color-surface)] w-full max-w-sm rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-2.5">
          <div className="flex items-center space-x-2">
            <Calendar size={18} className="text-[var(--color-accent)]" />
            <h3 className="font-bold text-sm text-[var(--color-ink)]">Chapter Overview</h3>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label="Close chapter popup"
            className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-line)]/50 active:scale-95"
          >
            <X size={18} />
          </button>
        </div>

        {isPreviewOnly && (
          <div className="rounded-xl border border-dashed border-[var(--color-accent)]/50 bg-[var(--color-accent)]/8 px-3 py-2 text-[11px] font-semibold text-[var(--color-accent)]">
            Practice mode preview — start your chapter from Practice Mode when you are ready to keep lasting chapters.
          </div>
        )}

        <div className="space-y-2.5">
          <div className="space-y-1">
            <label className="block text-xs font-bold text-[var(--color-ink)]">Chapter Title</label>
            <input
              type="text"
              maxLength={LIMITS.CHAPTER_NAME}
              value={workingTitle}
              onChange={(e) => setWorkingTitle(e.target.value)}
              placeholder={DEFAULT_CHAPTER_TITLE}
              className="w-full py-2 px-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold text-[var(--color-ink)]">Summary</label>
            <textarea
              rows={2}
              maxLength={LIMITS.CHAPTER_SUMMARY}
              value={workingSummary}
              onChange={(e) => setWorkingSummary(e.target.value)}
              placeholder="A short note about this chapter..."
              className="w-full py-2 px-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs text-[var(--color-ink)] resize-none"
            />
          </div>
        </div>

        {canAdjustDate ? (
          bounds.canExtend ? (
            <div className="space-y-2 pt-2 border-t border-[var(--color-line)]">
              <div className="flex items-center justify-between">
                <label className="block text-xs font-bold text-[var(--color-ink)]">
                  Planned End Date
                </label>
                <span className="text-[10px] text-[var(--color-ink-soft)]">
                  {MIN_CHAPTER_DAYS}–{MAX_CHAPTER_DAYS} days
                </span>
              </div>
              <input
                type="date"
                value={selectedDate}
                min={bounds.minDate}
                max={bounds.maxDate}
                onChange={(e) => {
                  setSelectedDate(e.target.value)
                  setError(null)
                }}
                className="w-full py-2 px-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
              />
              <div className="flex items-center justify-between text-[11px] text-[var(--color-ink-soft)]">
                <span>Started: {formatDateForUser(chapter.startDate)}</span>
                <span>
                  Planned length: <strong>{duration} days</strong>
                </span>
              </div>
              {error && <p className="text-xs text-[var(--color-danger)] font-semibold">{error}</p>}
            </div>
          ) : (
            <div className="p-2.5 rounded-[var(--radius-m)] bg-[var(--color-warn)]/12 border border-[var(--color-warn)]/35 text-[var(--color-warn)] text-[11px]">
              Chapter end date cannot be extended further ({MAX_CHAPTER_DAYS}-day maximum).
            </div>
          )
        ) : (
          <div className="p-2.5 rounded-[var(--radius-m)] bg-[var(--color-warn)]/12 border border-[var(--color-warn)]/35 text-[var(--color-warn)] text-[11px]">
            Final 2 days — end date is now locked while you build your storybook.
          </div>
        )}

        <div className="pt-2 border-t border-[var(--color-line)] space-y-2">
          {daysRemaining <= 2 ? (
            <button
              type="button"
              onClick={() => {
                onClose()
                onOpenStorybookBuilder()
              }}
              className="w-full py-2.5 px-3 rounded-[var(--radius-m)] bg-[var(--color-warn)]/15 hover:bg-[var(--color-warn)]/25 border border-[var(--color-warn)]/40 text-xs font-bold text-[var(--color-ink)] flex items-center justify-between transition-colors"
            >
              <span className="flex items-center space-x-2">
                <BookMarked size={15} className="text-[var(--color-warn)]" />
                <span>Open Storybook Builder</span>
              </span>
              <span className="text-[10px] font-bold text-[var(--color-warn)]">Ready</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => {
                onClose()
                onOpenStorybookBuilder()
              }}
              className="w-full py-2 px-3 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] text-xs font-semibold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] flex items-center justify-between transition-colors"
            >
              <span className="flex items-center space-x-2">
                <BookMarked size={14} className="opacity-70" />
                <span>Open Storybook Builder</span>
              </span>
              <span className="text-[10px] opacity-75">Curate</span>
            </button>
          )}
          {!isPreviewOnly && chapter.status === 'open' && onOpenClosingCeremony && (
            <button
              type="button"
              onClick={() => {
                onClose()
                onOpenClosingCeremony()
              }}
              className="w-full py-2 px-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] text-xs font-bold text-[var(--color-ink)] flex items-center justify-between transition-colors"
            >
              <span className="flex items-center space-x-2">
                <Lock size={14} className="text-[var(--color-accent)]" />
                <span>Close &amp; Freeze Chapter</span>
              </span>
              <span className="text-[10px] text-[var(--color-ink-soft)]">Ceremony</span>
            </button>
          )}
        </div>

        <div className="flex justify-end space-x-2 pt-2 border-t border-[var(--color-line)]">
          <button
            type="button"
            onClick={onClose}
            className="py-2 px-4 rounded-[var(--radius-pill)] text-xs font-bold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
          >
            Close
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="py-2 px-5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] font-bold text-xs sticker-button flex items-center space-x-1.5 disabled:opacity-50"
          >
            <Save size={14} />
            <span>{isSaving ? 'Saving...' : 'Save Details'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
