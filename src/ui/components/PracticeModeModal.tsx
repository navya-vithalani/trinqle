import React, { useEffect, useState } from 'react'
import { Calendar, Play, Sparkles, Trash2 } from 'lucide-react'
import { ChapterRepository } from '../../data/repositories'
import {
  DEFAULT_CHAPTER_DAYS,
  MAX_CHAPTER_DAYS,
  MIN_CHAPTER_DAYS,
  hasHadRealChapter,
  isRealChapter,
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
import { Modal } from './Modal'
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
  const [userName] = useSetting('userName')
  const [title, setTitle] = useState('')
  const [startDate, setStartDate] = useState('')
  const [lengthInput, setLengthInput] = useState(String(DEFAULT_CHAPTER_DAYS))
  const [openingQuoteText, setOpeningQuoteText] = useState('')
  const [openingQuoteAuthor, setOpeningQuoteAuthor] = useState('')
  const [practiceCount, setPracticeCount] = useState(0)
  const [hasRealChapter, setHasRealChapter] = useState(false)
  const [lastClosedEndDate, setLastClosedEndDate] = useState<string | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const minStartDate =
    lastClosedEndDate && addDays(lastClosedEndDate, 1) > todayLogicalDate
      ? addDays(lastClosedEndDate, 1)
      : todayLogicalDate

  useEffect(() => {
    if (!isOpen) return
    setErrorMsg(null)
    setTitle(scheduledChapterStart?.title ?? '')
    setLengthInput(String(scheduledChapterStart?.lengthDays ?? DEFAULT_CHAPTER_DAYS))
    setOpeningQuoteText(scheduledChapterStart?.openingQuoteText ?? '')
    setOpeningQuoteAuthor(scheduledChapterStart?.openingQuoteAuthor ?? userName ?? '')

    void Promise.all([
      getPracticeDataSummary().catch(() => ({ total: 0 })),
      new ChapterRepository().getAllChapters().catch(() => []),
    ]).then(([summary, chapters]) => {
      setPracticeCount(summary.total)
      setHasRealChapter(hasHadRealChapter(chapters))
      const closedEnds = chapters
        .filter((c) => isRealChapter(c) && c.status === 'closed')
        .map((c) => c.endDate || c.plannedEndDate)
        .sort()
      const latestClosed = closedEnds.length > 0 ? closedEnds[closedEnds.length - 1] : null
      setLastClosedEndDate(latestClosed)
      const effectiveMin =
        latestClosed && addDays(latestClosed, 1) > todayLogicalDate
          ? addDays(latestClosed, 1)
          : todayLogicalDate
      const defaultStart =
        scheduledChapterStart?.startDate && scheduledChapterStart.startDate >= effectiveMin
          ? scheduledChapterStart.startDate
          : addDays(effectiveMin, 1)
      setStartDate(defaultStart)
    })
  }, [isOpen, scheduledChapterStart, todayLogicalDate, userName])

  const getClampedLength = (): number => {
    const parsed = Number.parseInt(lengthInput, 10)
    if (!Number.isFinite(parsed)) return DEFAULT_CHAPTER_DAYS
    return Math.max(MIN_CHAPTER_DAYS, Math.min(MAX_CHAPTER_DAYS, parsed))
  }

  const handleStartNow = async () => {
    const clampedLen = getClampedLength()
    setLengthInput(String(clampedLen))
    setBusy(true)
    setErrorMsg(null)
    try {
      await startChapterAndClearPractice({
        startDate: minStartDate,
        lengthDays: clampedLen,
        title: title.trim() || undefined,
        openingQuoteText: openingQuoteText.trim() || undefined,
        openingQuoteAuthor: openingQuoteAuthor.trim() || undefined,
      })
      onChanged(
        minStartDate > todayLogicalDate
          ? `Chapter starting ${formatDateForUser(minStartDate)}!`
          : 'Chapter started!'
      )
      onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start chapter.')
    } finally {
      setBusy(false)
    }
  }

  const handleSaveSchedule = async () => {
    if (!startDate) return
    const clampedLen = getClampedLength()
    setLengthInput(String(clampedLen))
    const effectiveStart = startDate < minStartDate ? minStartDate : startDate
    setBusy(true)
    setErrorMsg(null)
    try {
      if (effectiveStart <= todayLogicalDate) {
        await startChapterAndClearPractice({
          startDate: effectiveStart,
          lengthDays: clampedLen,
          title: title.trim() || undefined,
          openingQuoteText: openingQuoteText.trim() || undefined,
          openingQuoteAuthor: openingQuoteAuthor.trim() || undefined,
        })
        onChanged('Chapter started!')
      } else {
        await scheduleChapterStart({
          startDate: effectiveStart,
          lengthDays: clampedLen,
          title: title.trim() || undefined,
          openingQuoteText: openingQuoteText.trim() || undefined,
          openingQuoteAuthor: openingQuoteAuthor.trim() || undefined,
        })
        onChanged(`Chapter scheduled for ${formatDateForUser(effectiveStart)}`)
      }
      onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to save chapter schedule.')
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
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={hasRealChapter ? 'Practice Break' : 'Practice Mode'}
      ariaLabel="Practice Mode"
      size="sm"
      headerIcon={<Sparkles size={17} className="text-[var(--color-warn)]" />}
      bodyClassName="space-y-3.5"
    >
      <div className="rounded-xl border border-[var(--color-warn)]/40 bg-[var(--color-warn)]/10 p-3 space-y-1 text-xs text-[var(--color-ink)]">
        <p className="font-bold">
          {hasRealChapter
            ? 'Taking a breather between chapters.'
            : 'Try everything before your chapter begins.'}
        </p>
        <p className="text-[11px] text-[var(--color-ink-soft)] leading-relaxed">
          Your Studio, libraries, closed chapters, and settings stay permanent. Entries and captures created in Practice Mode clear automatically on each new day and when your next chapter starts.
        </p>
        {scheduledChapterStart && (
          <p className="text-[11px] font-bold text-[var(--color-accent)] pt-0.5">
            Scheduled start: {formatDateForUser(scheduledChapterStart.startDate)} ({scheduledChapterStart.lengthDays} days)
          </p>
        )}
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--color-danger)]/50 bg-[var(--color-danger)]/10 px-3 py-2 text-xs font-semibold text-[var(--color-danger)] break-words whitespace-normal"
        >
          {errorMsg}
        </div>
      )}

      <div className="space-y-2.5">
        <div className="space-y-1">
          <label className="text-xs font-bold text-[var(--color-ink)] block">
            Chapter title (optional)
          </label>
          <input
            type="text"
            maxLength={LIMITS.CHAPTER_NAME}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="New Chapter"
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
              min={minStartDate}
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

        {(!startDate || startDate <= todayLogicalDate) && (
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
        )}
      </div>

      <div className="space-y-2 pt-1">
        <button
          type="button"
          disabled={busy}
          onClick={() => void handleStartNow()}
          className="w-full py-2.5 px-4 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-50"
        >
          <Play size={13} />
          <span>
            {minStartDate > todayLogicalDate
              ? `Start on ${formatDateForUser(minStartDate)}`
              : 'Start chapter today'}
          </span>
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
    </Modal>
  )
}
