import React, { useEffect, useState } from 'react'
import { Calendar, Play, Sparkles, Trash2 } from 'lucide-react'
import { ChapterRepository } from '../../data/repositories'
import type { Chapter } from '../../data/types'
import {
  DEFAULT_CHAPTER_DAYS,
  MAX_CHAPTER_DAYS,
  MIN_CHAPTER_DAYS,
  getChapterDisplayTitle,
  getChapterProgress,
  hasHadRealChapter,
  isRealChapter,
} from '../../core/chapters'
import { addDays, logicalDateFromBoundary } from '../../core/logicalDay'
import { LIMITS } from '../../core/limits'
import {
  clearPracticeData,
  getPracticeDataSummary,
  scheduleChapterStart,
  startChapterAndClearPractice,
} from '../../core/practiceMode'
import { formatDateForUser } from '../../core/settings'
import { useSetting } from '../hooks/useSetting'

interface ChapterScheduleCardProps {
  onSettingsChanged?: () => void
  showToast: (msg: string) => void
}

export const ChapterScheduleCard: React.FC<ChapterScheduleCardProps> = ({
  onSettingsChanged,
  showToast,
}) => {
  const [dayStartsAt] = useSetting('dayStartsAt')
  const [userName] = useSetting('userName')
  const [scheduledStart] = useSetting('scheduledChapterStart')
  const [openChapter, setOpenChapter] = useState<Chapter | null>(null)
  const [hasRealChapter, setHasRealChapter] = useState(false)
  const [lastClosedEndDate, setLastClosedEndDate] = useState<string | null>(null)
  const [practiceTotal, setPracticeTotal] = useState(0)
  const [startDateInput, setStartDateInput] = useState('')
  const [lengthInput, setLengthInput] = useState(String(DEFAULT_CHAPTER_DAYS))
  const [openingQuoteText, setOpeningQuoteText] = useState('')
  const [openingQuoteAuthor, setOpeningQuoteAuthor] = useState('')
  const [busy, setBusy] = useState(false)

  const todayDate = logicalDateFromBoundary(new Date(), dayStartsAt)
  const minStartDate =
    lastClosedEndDate && addDays(lastClosedEndDate, 1) > todayDate
      ? addDays(lastClosedEndDate, 1)
      : todayDate

  const refresh = async () => {
    const [allChapters, pSummary] = await Promise.all([
      new ChapterRepository().getAllChapters(),
      getPracticeDataSummary(),
    ])
    const ch = allChapters.find((c) => c.status === 'open')
    const closedEnds = allChapters
      .filter((c) => isRealChapter(c) && c.status === 'closed')
      .map((c) => c.endDate || c.plannedEndDate)
      .sort()
    setOpenChapter(ch ?? null)
    setHasRealChapter(hasHadRealChapter(allChapters))
    setLastClosedEndDate(closedEnds.length > 0 ? closedEnds[closedEnds.length - 1] : null)
    setPracticeTotal(pSummary.total)
  }

  useEffect(() => {
    void refresh()
  }, [])

  useEffect(() => {
    const defaultStart =
      scheduledStart?.startDate && scheduledStart.startDate >= minStartDate
        ? scheduledStart.startDate
        : addDays(minStartDate, 1)
    setStartDateInput(defaultStart)
    setLengthInput(String(scheduledStart?.lengthDays ?? DEFAULT_CHAPTER_DAYS))
    setOpeningQuoteText(scheduledStart?.openingQuoteText ?? '')
    setOpeningQuoteAuthor(scheduledStart?.openingQuoteAuthor ?? userName ?? '')
  }, [scheduledStart, minStartDate, userName])

  const getClampedLength = () => {
    const parsed = Number.parseInt(lengthInput, 10)
    if (!Number.isFinite(parsed)) return DEFAULT_CHAPTER_DAYS
    return Math.max(MIN_CHAPTER_DAYS, Math.min(MAX_CHAPTER_DAYS, parsed))
  }

  const progress = openChapter ? getChapterProgress(openChapter, todayDate) : null

  return (
    <div className="sticker-card p-4 space-y-3">
      <div className="pb-1 border-b border-[var(--color-line)] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Calendar size={16} className="text-[var(--color-accent)]" />
          <h2 className="text-sm font-bold text-[var(--color-ink)]">Chapter &amp; Practice Mode</h2>
        </div>
        <span
          className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
            openChapter
              ? 'bg-[var(--color-success)]/15 text-[var(--color-success)]'
              : 'bg-[var(--color-warn)]/15 text-[var(--color-warn)]'
          }`}
        >
          {openChapter ? 'Active Chapter' : hasRealChapter ? 'Between Chapters' : 'Practice Mode'}
        </span>
      </div>

      {openChapter && progress ? (
        <div className="space-y-1 text-xs text-[var(--color-ink-soft)]">
          <p className="font-bold text-[var(--color-ink)]">
            {getChapterDisplayTitle(openChapter.title)} — Day {progress.currentDayNumber} of {progress.totalDays}
          </p>
          <p>
            Started {formatDateForUser(openChapter.startDate)} · Planned end{' '}
            {formatDateForUser(openChapter.plannedEndDate)}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="rounded-xl border border-[var(--color-warn)]/40 bg-[var(--color-warn)]/10 p-3 text-xs space-y-1">
            <div className="flex items-center gap-1.5 font-bold text-[var(--color-ink)]">
              <Sparkles size={13} className="text-[var(--color-warn)]" />
              <span>{hasRealChapter ? 'Practice Break is active' : 'Practice Mode is active'}</span>
            </div>
            <p className="text-[11px] text-[var(--color-ink-soft)]">
              Past practice entries clear automatically on day rollover and when your next chapter starts. Closed chapters stay safe.
            </p>
            {scheduledStart && (
              <p className="text-[11px] font-bold text-[var(--color-accent)]">
                Scheduled start: {formatDateForUser(scheduledStart.startDate)} ({scheduledStart.lengthDays} days)
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className="text-[10px] text-[var(--color-ink-soft)] block mb-0.5">
                Start date
              </label>
              <input
                type="date"
                value={startDateInput}
                min={minStartDate}
                onChange={(e) => setStartDateInput(e.target.value)}
                className="w-full py-1.5 px-2.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs text-[var(--color-ink)]"
              />
            </div>
            <div>
              <label className="text-[10px] text-[var(--color-ink-soft)] block mb-0.5">
                Length ({MIN_CHAPTER_DAYS}–{MAX_CHAPTER_DAYS}d)
              </label>
              <input
                type="number"
                min={MIN_CHAPTER_DAYS}
                max={MAX_CHAPTER_DAYS}
                value={lengthInput}
                onChange={(e) => setLengthInput(e.target.value)}
                onBlur={() => setLengthInput(String(getClampedLength()))}
                className="w-full py-1.5 px-2.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs text-[var(--color-ink)]"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-[10px] font-bold text-[var(--color-ink-soft)] block">
              Opening line (unchangeable, shown on Storybook back cover)
            </label>
            <input
              type="text"
              maxLength={LIMITS.BACK_COVER_TEXT}
              value={openingQuoteText}
              onChange={(e) => setOpeningQuoteText(e.target.value)}
              placeholder="A line or intention to open your chapter..."
              className="w-full py-1.5 px-2.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs text-[var(--color-ink)]"
            />
            <input
              type="text"
              maxLength={LIMITS.USER_NAME}
              value={openingQuoteAuthor}
              onChange={(e) => setOpeningQuoteAuthor(e.target.value)}
              placeholder="Author name (optional)"
              className="w-full py-1 px-2.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] text-[var(--color-ink)]"
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                const lengthDays = getClampedLength()
                setLengthInput(String(lengthDays))
                setBusy(true)
                try {
                  await startChapterAndClearPractice({
                    startDate: minStartDate,
                    lengthDays,
                    openingQuoteText: openingQuoteText.trim() || undefined,
                    openingQuoteAuthor: openingQuoteAuthor.trim() || undefined,
                  })
                  await refresh()
                  onSettingsChanged?.()
                  showToast('Chapter started')
                } finally {
                  setBusy(false)
                }
              }}
              className="flex-1 py-2 px-3 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold inline-flex items-center justify-center gap-1"
            >
              <Play size={12} />
              <span>{minStartDate > todayDate ? `Start ${formatDateForUser(minStartDate)}` : 'Start today'}</span>
            </button>

            <button
              type="button"
              disabled={busy || !startDateInput}
              onClick={async () => {
                const lengthDays = getClampedLength()
                setLengthInput(String(lengthDays))
                setBusy(true)
                try {
                  const effectiveStart = startDateInput < minStartDate ? minStartDate : startDateInput
                  if (effectiveStart <= todayDate) {
                    await startChapterAndClearPractice({
                      startDate: effectiveStart,
                      lengthDays,
                      openingQuoteText: openingQuoteText.trim() || undefined,
                      openingQuoteAuthor: openingQuoteAuthor.trim() || undefined,
                    })
                    showToast('Chapter started')
                  } else {
                    await scheduleChapterStart({
                      startDate: effectiveStart,
                      lengthDays,
                      openingQuoteText: openingQuoteText.trim() || undefined,
                      openingQuoteAuthor: openingQuoteAuthor.trim() || undefined,
                    })
                    showToast(`Scheduled for ${formatDateForUser(effectiveStart)}`)
                  }
                  await refresh()
                  onSettingsChanged?.()
                } finally {
                  setBusy(false)
                }
              }}
              className="flex-1 py-2 px-3 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)]"
            >
              Schedule start
            </button>
          </div>

          {practiceTotal > 0 && (
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await clearPracticeData()
                  await refresh()
                  onSettingsChanged?.()
                  showToast('Practice data cleared')
                } finally {
                  setBusy(false)
                }
              }}
              className="w-full py-2 px-3 rounded-xl border border-[var(--color-danger)]/40 bg-[var(--color-danger)]/10 text-[var(--color-danger)] text-xs font-bold inline-flex items-center justify-center gap-1.5"
            >
              <Trash2 size={13} />
              <span>Clear practice data ({practiceTotal})</span>
            </button>
          )}
        </div>
      )}
    </div>
  )
}
