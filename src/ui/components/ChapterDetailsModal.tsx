import React, { useState, useEffect } from 'react'
import { X, Calendar, BookOpen, BookMarked, Shield } from 'lucide-react'
import {
  getPlannedEndBounds,
  calculateChapterDuration,
  isPlannedEndDateValid,
  MIN_CHAPTER_DAYS,
  MAX_CHAPTER_DAYS,
} from '../../core/chapters'
import { formatDate } from '../../core/logicalDay'
import { formatDateForUser } from '../../core/settings'
import { LIMITS } from '../../core/limits'
import type { Chapter } from '../../data/types'
import { useScrollLock } from '../hooks/useScrollLock'

interface ChapterDetailsModalProps {
  isOpen: boolean
  chapter: Chapter
  chapterIndex: number
  daysRemaining: number
  todayLogicalDate?: string
  isDevMode?: boolean
  onClose: () => void
  onSaveTitle: (newTitle: string) => Promise<void>
  onSaveSummary?: (newSummary: string) => Promise<void>
  onSavePlannedEndDate: (newPlannedEndDate: string) => Promise<void>
  onOpenBuilder: () => void
  onOpenStorybookPreview?: () => void
  onCloseChapterDev: () => void
}

export const ChapterDetailsModal: React.FC<ChapterDetailsModalProps> = ({
  isOpen,
  chapter,
  chapterIndex,
  daysRemaining,
  todayLogicalDate,
  isDevMode = false,
  onClose,
  onSaveTitle,
  onSaveSummary,
  onSavePlannedEndDate,
  onOpenBuilder,
  onOpenStorybookPreview,
  onCloseChapterDev,
}) => {
  useScrollLock(isOpen)
  const [workingTitle, setWorkingTitle] = useState<string>(
    chapter.title || `Chapter ${chapterIndex}`
  )
  const [workingSummary, setWorkingSummary] = useState<string>(chapter.summary || '')
  const [selectedDate, setSelectedDate] = useState<string>(chapter.plannedEndDate)
  const [error, setError] = useState<string | null>(null)
  const [savingDone, setSavingDone] = useState(false)

  useEffect(() => {
    setSelectedDate(chapter.plannedEndDate)
    setError(null)
    setSavingDone(false)
  }, [chapter.plannedEndDate, isOpen])

  useEffect(() => {
    setWorkingTitle(chapter.title || `Chapter ${chapterIndex}`)
    setWorkingSummary(chapter.summary || '')
  }, [chapter.title, chapter.summary, chapterIndex, isOpen])

  if (!isOpen) return null

  const effectiveToday = todayLogicalDate || formatDate(new Date())
  const bounds = getPlannedEndBounds(chapter.startDate, effectiveToday)
  const duration = calculateChapterDuration(chapter.startDate, selectedDate)
  const isValidDate =
    bounds.canExtend && isPlannedEndDateValid(chapter.startDate, selectedDate, effectiveToday)
  const canAdjustDate = daysRemaining > 2
  const canPreview = daysRemaining <= 2
  const previewsRemaining = Math.max(0, 3 - (chapter.previewCount ?? 0))

  const handleDone = async () => {
    const isNewDate = canAdjustDate && bounds.canExtend && selectedDate !== chapter.plannedEndDate
    const trimmedTitle = workingTitle.trim()
    const isNewTitle =
      trimmedTitle.length > 0 &&
      trimmedTitle !== (chapter.title || `Chapter ${chapterIndex}`)
    const isNewSummary = workingSummary.trim() !== (chapter.summary || '').trim()

    if (isNewDate && !isValidDate) {
      setError(
        `Chapter length must be between ${MIN_CHAPTER_DAYS} and ${MAX_CHAPTER_DAYS} days and at least 3 days after today.`
      )
      return
    }

    setSavingDone(true)
    setError(null)
    try {
      if (isNewDate) {
        await onSavePlannedEndDate(selectedDate)
      }
      if (isNewTitle) {
        await onSaveTitle(trimmedTitle)
      }
      if (isNewSummary && onSaveSummary) {
        await onSaveSummary(workingSummary.trim())
      }
      onClose()
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to save chapter details')
    } finally {
      setSavingDone(false)
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div className="bg-[var(--color-surface)] w-full max-w-sm rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl p-5 space-y-4 max-h-[90vh] overflow-y-auto">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-2.5">
          <div className="flex items-center space-x-2">
            <Calendar size={18} className="text-[var(--color-accent)]" />
            <h3 className="font-bold text-sm text-[var(--color-ink)]">
              Chapter {chapterIndex} Overview
            </h3>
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

        {/* 1. Chapter Title & Summary */}
        <div className="space-y-2.5">
          <div className="space-y-1">
            <label className="block text-xs font-bold text-[var(--color-ink)]">
              Chapter Title
            </label>
            <input
              type="text"
              maxLength={LIMITS.CHAPTER_NAME}
              value={workingTitle}
              onChange={(e) => setWorkingTitle(e.target.value)}
              placeholder="e.g. Health & Habits Reset"
              className="w-full py-2 px-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
            />
          </div>

          <div className="space-y-1">
            <label className="block text-xs font-bold text-[var(--color-ink)]">
              Summary
            </label>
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

        {/* 2. Date Adjustment Controls (Only when > 2 days remain) */}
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
              Chapter end date cannot be extended further (today + 3 days exceeds the {MAX_CHAPTER_DAYS}-day maximum).
            </div>
          )
        ) : (
          <div className="p-2.5 rounded-[var(--radius-m)] bg-[var(--color-warn)]/12 border border-[var(--color-warn)]/35 text-[var(--color-warn)] text-[11px]">
            Final 2 days: Chapter end date is locked while your storybook preview is open.
          </div>
        )}

        {/* 3. Storybook Builder & Last-2-Days Preview */}
        <div className="space-y-2 pt-2 border-t border-[var(--color-line)]">
          <button
            type="button"
            onClick={() => {
              onClose()
              onOpenBuilder()
            }}
            className="w-full py-2.5 px-3 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold flex items-center justify-center space-x-1.5 active:scale-95 shadow-xs"
          >
            <BookOpen size={14} />
            <span>Build your storybook</span>
          </button>

          {canPreview && onOpenStorybookPreview && (
            <button
              type="button"
              disabled={previewsRemaining <= 0}
              onClick={() => {
                onClose()
                onOpenStorybookPreview()
              }}
              className="w-full py-2.5 px-3 rounded-[var(--radius-pill)] bg-[var(--color-surface)] border-2 border-[var(--color-accent)] text-[var(--color-accent)] text-xs font-bold flex items-center justify-center space-x-1.5 active:scale-95 disabled:opacity-45"
            >
              <BookMarked size={14} />
              <span>
                {previewsRemaining > 0
                  ? `Preview (${previewsRemaining} of 3 left)`
                  : 'Preview limit reached (3 / 3)'}
              </span>
            </button>
          )}
        </div>

        {/* 4. Dev Mode Troubleshooting: Close Chapter */}
        {isDevMode && (
          <div className="p-3 rounded-[var(--radius-m)] bg-[var(--color-danger)]/10 border border-[var(--color-danger)]/35 space-y-1.5 pt-2">
            <div className="flex items-center space-x-1 text-[var(--color-danger)] font-bold text-[11px]">
              <Shield size={13} />
              <span>Dev Mode Troubleshooting</span>
            </div>
            <p className="text-[10px] text-[var(--color-danger)]">
              Visible only in Dev Mode for testing the full closing ceremony sequence.
            </p>
            <button
              type="button"
              onClick={() => {
                onClose()
                onCloseChapterDev()
              }}
              className="w-full py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-danger)] text-[var(--color-on-accent,white)] font-bold text-[11px] active:scale-95"
            >
              Close Chapter (Dev Test)
            </button>
          </div>
        )}

        {/* Footer */}
        <div className="pt-2 border-t border-[var(--color-line)]">
          <button
            type="button"
            disabled={savingDone}
            onClick={() => void handleDone()}
            className="w-full py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-ink)] text-[var(--color-on-ink)] font-bold text-xs active:scale-95 disabled:opacity-60"
          >
            {savingDone ? 'Saving...' : 'Done'}
          </button>
        </div>
      </div>
    </div>
  )
}
