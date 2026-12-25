import React, { useEffect, useState } from 'react'
import { Calendar, Play, Sparkles, Trash2, X } from 'lucide-react'
import {
  DEFAULT_CHAPTER_DAYS,
  MAX_CHAPTER_DAYS,
  MIN_CHAPTER_DAYS,
} from '../../core/chapters'
import { addDays } from '../../core/logicalDay'
import {
  clearPracticeData,
  getPracticeDataSummary,
  scheduleChapterStart,
  startChapterAndClearPractice,
} from '../../core/practiceMode'
import { formatDateForUser, type ScheduledChapterStart } from '../../core/settings'
import { LIMITS } from '../../core/limits'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'

interface PracticeModeModalProps {
  isOpen: boolean
  todayLogicalDate: string
  scheduledChapterStart: ScheduledChapterStart | null
  onClose: () => void
  onChanged: (msg: string) => void
}

export const PracticeModeModal: React.FC<PracticeModeModalProps> = ({
  isOpen,
  todayLogicalDate,
  scheduledChapterStart,
  onClose,
  onChanged,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })

  const [userName] = useSetting('userName')
  const [title, setTitle] = useState('')
  const [startDate, setStartDate] = useState('')
  const [lengthInput, setLengthInput] = useState(String(DEFAULT_CHAPTER_DAYS))
  const [openingQuoteText, setOpeningQuoteText] = useState('')
  const [openingQuoteAuthor, setOpeningQuoteAuthor] = useState('')
  const [practiceCount, setPracticeCount] = useState(0)
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    setTitle(scheduledChapterStart?.title ?? '')
    setStartDate(scheduledChapterStart?.startDate ?? addDays(todayLogicalDate, 1))
    setLengthInput(String(scheduledChapterStart?.lengthDays ?? DEFAULT_CHAPTER_DAYS))
    setOpeningQuoteText(scheduledChapterStart?.openingQuoteText ?? '')
    setOpeningQuoteAuthor(scheduledChapterStart?.openingQuoteAuthor ?? userName ?? '')
    void getPracticeDataSummary()
      .then((s) => setPracticeCount(s.total))
      .catch(() => setPracticeCount(0))
  }, [isOpen, scheduledChapterStart, todayLogicalDate, userName])

  if (!isOpen) return null

  const getClampedLength = (): number => {
    const parsed = Number.parseInt(lengthInput, 10)
    if (!Number.isFinite(parsed)) return DEFAULT_CHAPTER_DAYS
    return Math.max(MIN_CHAPTER_DAYS, Math.min(MAX_CHAPTER_DAYS, parsed))
  }

  const handleStartToday = async () => {
    const clampedLen = getClampedLength()
    setLengthInput(String(clampedLen))
    setBusy(true)
    try {
      await startChapterAndClearPractice({
        startDate: todayLogicalDate,
        lengthDays: clampedLen,
        title: title.trim() || undefined,
        openingQuoteText: openingQuoteText.trim() || undefined,
        openingQuoteAuthor: openingQuoteAuthor.trim() || undefined,
      })
      onChanged('Chapter 1 started!')
      onClose()
    } finally {
      setBusy(false)
    }
  }

  const handleSaveSchedule = async () => {
    if (!startDate) return
    const clampedLen = getClampedLength()
    setLengthInput(String(clampedLen))
    setBusy(true)
    try {
      if (startDate <= todayLogicalDate) {
        await startChapterAndClearPractice({
          startDate: todayLogicalDate,
          lengthDays: clampedLen,
          title: title.trim() || undefined,
          openingQuoteText: openingQuoteText.trim() || undefined,
          openingQuoteAuthor: openingQuoteAuthor.trim() || undefined,
        })
        onChanged('Chapter 1 started!')
      } else {
        await scheduleChapterStart({
          startDate,
          lengthDays: clampedLen,
          title: title.trim() || undefined,
          openingQuoteText: openingQuoteText.trim() || undefined,
          openingQuoteAuthor: openingQuoteAuthor.trim() || undefined,
        })
        onChanged(`Chapter 1 scheduled for ${formatDateForUser(startDate)}`)
      }
      onClose()
    } finally {
      setBusy(false)
    }
  }

  const handleClearPractice = async () => {
    setBusy(true)
    try {
      await clearPracticeData()
      setPracticeCount(0)
      onChanged('Practice data cleared')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Practice Mode"
    >
      <div className="w-full max-w-sm rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-5 space-y-4 shadow-2xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-2.5">
          <div className="flex items-center gap-2">
            <Sparkles size={17} className="text-[var(--color-warn)]" />
            <h3 className="text-sm font-extrabold text-[var(--color-ink)]">Practice Mode</h3>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            aria-label="Close Practice Mode"
            onClick={onClose}
            className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-line)]/50"
          >
            <X size={18} />
          </button>
        </div>

        <div className="rounded-xl border border-[var(--color-warn)]/40 bg-[var(--color-warn)]/10 p-3 space-y-1 text-xs text-[var(--color-ink)]">
          <p className="font-bold">Try everything before Chapter 1 begins.</p>
          <p className="text-[11px] text-[var(--color-ink-soft)] leading-relaxed">
            Your Studio, libraries, and settings stay permanent. Entries and captures created in Practice Mode clear automatically on each new day and when Chapter 1 starts.
          </p>
          {scheduledChapterStart && (
            <p className="text-[11px] font-bold text-[var(--color-accent)] pt-0.5">
              Scheduled start: {formatDateForUser(scheduledChapterStart.startDate)} ({scheduledChapterStart.lengthDays} days)
            </p>
          )}
        </div>

        <div className="space-y-2.5">
          <div className="space-y-1">
            <label className="text-xs font-bold text-[var(--color-ink)] block">
              Chapter 1 title (optional)
            </label>
            <input
              type="text"
              maxLength={LIMITS.CHAPTER_NAME}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Fresh Start"
              className="w-full py-2 px-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--color-ink)] block">
                Start date
              </label>
              <input
                type="date"
                value={startDate}
                min={todayLogicalDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full py-2 px-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-[var(--color-ink)] block">
                Length ({MIN_CHAPTER_DAYS}–{MAX_CHAPTER_DAYS}d)
              </label>
              <input
                type="number"
                min={MIN_CHAPTER_DAYS}
                max={MAX_CHAPTER_DAYS}
                value={lengthInput}
                onChange={(e) => setLengthInput(e.target.value)}
                onBlur={() => setLengthInput(String(getClampedLength()))}
                className="w-full py-2 px-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs font-bold text-[var(--color-ink)] block">
              Opening line (unchangeable, shown on back cover)
            </label>
            <input
              type="text"
              maxLength={LIMITS.BACK_COVER_TEXT}
              value={openingQuoteText}
              onChange={(e) => setOpeningQuoteText(e.target.value)}
              placeholder="A note or intention to open this chapter..."
              className="w-full py-2 px-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
            />
            <input
              type="text"
              maxLength={LIMITS.USER_NAME}
              value={openingQuoteAuthor}
              onChange={(e) => setOpeningQuoteAuthor(e.target.value)}
              placeholder="Author name (optional)"
              className="w-full py-1.5 px-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] text-[var(--color-ink)]"
            />
          </div>
        </div>

        <div className="space-y-2 pt-1">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleStartToday()}
            className="w-full py-2.5 px-4 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Play size={13} />
            <span>Start Chapter 1 today</span>
          </button>

          <button
            type="button"
            disabled={busy || !startDate}
            onClick={() => void handleSaveSchedule()}
            className="w-full py-2 px-4 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] flex items-center justify-center gap-1.5 disabled:opacity-50"
          >
            <Calendar size={13} className="text-[var(--color-accent)]" />
            <span>Save scheduled start</span>
          </button>

          {scheduledChapterStart && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                await scheduleChapterStart(null)
                onChanged('Scheduled start cleared (staying in Practice Mode)')
                onClose()
              }}
              className="w-full py-1.5 text-[11px] font-semibold text-[var(--color-ink-soft)] underline"
            >
              Decide later (clear schedule)
            </button>
          )}
        </div>

        {practiceCount > 0 && (
          <div className="pt-2 border-t border-[var(--color-line)]">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleClearPractice()}
              className="w-full py-2 px-3 rounded-xl border border-[var(--color-danger)]/40 bg-[var(--color-danger)]/10 text-[var(--color-danger)] text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <Trash2 size={13} />
              <span>Clear practice data ({practiceCount})</span>
            </button>
          </div>
        )}
      </div>
    </div>
  )
}
