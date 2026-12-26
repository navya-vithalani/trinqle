import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  AlertTriangle,
  ArrowRight,
  BookMarked,
  CheckCircle2,
  ChevronLeft,
  Lock,
  Sparkles,
  Star,
  X,
} from 'lucide-react'
import type { Chapter, ChapterFrozen } from '../../data/types'
import { ChapterRepository } from '../../data/repositories'
import { getAllCharacters } from '../../characters/registry'
import { getAllThemes } from '../../themes/registry'
import {
  DEFAULT_CHAPTER_TITLE,
  MAX_CHAPTER_DAYS,
  MIN_CHAPTER_DAYS,
  MIN_END_DAYS_FROM_TODAY,
  calculateChapterDuration,
  getChapterDisplayTitle,
  getNextChapterStartBounds,
  isPlannedEndDateValid,
} from '../../core/chapters'
import { LIMITS } from '../../core/limits'
import { DAY_RATING_LABELS, getColorSwatch } from '../../core/colors'
import type { ChapterClosingSummaryV4 } from '../../core/freezeV4'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { addDays } from '../../core/logicalDay'
import { syncChapterCeremonySchedule } from '../../core/notifications/client'
import { formatDateForUser, loadAppSettings, saveAppSetting } from '../../core/settings'
import { createSafetySnapshot } from '../../core/snapshots'
import { BookExportActions } from '../book/BookExportActions'
import { useBackLayer } from '../hooks/useBackLayer'

interface ChapterGateProps {
  isOpen: boolean
  chapter: Chapter
  todayLogicalDate: string
  forced?: boolean
  refreshToken?: number
  onClose: () => void
  onReviewUnsavedDate: (date: string) => void
  onOpenBuilder?: () => void
  onOpenFrozenStorybook?: (chapter: Chapter, frozen: ChapterFrozen) => void
  onChapterClosed: (nextChapter?: Chapter) => Promise<void> | void
}

type CeremonyStep = 'summary' | 'closing_quote' | 'complete'

export const ChapterGate: React.FC<ChapterGateProps> = ({
  isOpen,
  chapter,
  todayLogicalDate,
  forced = false,
  refreshToken = 0,
  onClose,
  onReviewUnsavedDate,
  onOpenBuilder,
  onOpenFrozenStorybook,
  onChapterClosed,
}) => {
  const isInitiallyClosed = chapter.status === 'closed'
  const [step, setStep] = useState<CeremonyStep>(isInitiallyClosed ? 'complete' : 'summary')
  const [loading, setLoading] = useState(!isInitiallyClosed)
  const [summary, setSummary] = useState<ChapterClosingSummaryV4 | null>(null)
  const [showAllUnsaved, setShowAllUnsaved] = useState(false)

  const [userName, setUserName] = useState('')
  const [closingQuoteDraft, setClosingQuoteDraft] = useState('')
  const [isFreezing, setIsFreezing] = useState(false)
  const [closedChapter, setClosedChapter] = useState<Chapter | null>(isInitiallyClosed ? chapter : null)
  const [frozenSnapshot, setFrozenSnapshot] = useState<ChapterFrozen | null>(null)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const [nextFormOpen, setNextFormOpen] = useState(true)
  const [nextTitle, setNextTitle] = useState('')
  const [nextThemeId, setNextThemeId] = useState(chapter.bookThemeId || chapter.themeId)
  const [nextCharacterId, setNextCharacterId] = useState(chapter.characterId)
  const [nextStartDate, setNextStartDate] = useState('')
  const [nextEndDate, setNextEndDate] = useState('')
  const [nextOpeningLine, setNextOpeningLine] = useState('')
  const [isStartingNext, setIsStartingNext] = useState(false)
  const [exportStatus, setExportStatus] = useState<string | null>(null)

  const isDismissBlocked = forced || step === 'complete' || isInitiallyClosed

  useBackLayer(
    isOpen,
    () => {
      if (isDismissBlocked) return
      onClose()
    },
    { scrollLock: true }
  )

  const allThemes = useMemo(() => getAllThemes(), [])
  const allCharacters = useMemo(() => getAllCharacters(), [])

  const resolvedEndDate = useMemo(() => {
    if (todayLogicalDate < chapter.startDate) return chapter.startDate
    if (todayLogicalDate < chapter.plannedEndDate) return todayLogicalDate
    return chapter.plannedEndDate
  }, [todayLogicalDate, chapter.startDate, chapter.plannedEndDate])

  const loadSummary = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    try {
      const [settings, closingSummary] = await Promise.all([
        loadAppSettings(),
        new ChapterRepository().getChapterClosingSummary(
          chapter.id,
          todayLogicalDate,
          resolvedEndDate
        ),
      ])
      setUserName(settings.userName || '')
      setSummary(closingSummary)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to prepare closing summary.')
    } finally {
      setLoading(false)
    }
  }, [chapter.id, todayLogicalDate, resolvedEndDate])

  const initNextChapterDefaults = useCallback(
    (closed: Chapter) => {
      const duration = calculateChapterDuration(
        closed.startDate,
        closed.endDate || closed.plannedEndDate
      )
      const { startDate: resolvedNextStart, bounds } = getNextChapterStartBounds(
        closed,
        todayLogicalDate
      )
      const idealEnd = addDays(
        resolvedNextStart,
        Math.max(MIN_CHAPTER_DAYS, duration) - 1
      )
      const resolvedNextEnd =
        idealEnd < bounds.minDate
          ? bounds.minDate
          : idealEnd > bounds.maxDate
            ? bounds.maxDate
            : idealEnd

      setNextTitle('')
      setNextThemeId(closed.bookThemeId || closed.themeId)
      setNextCharacterId(closed.characterId)
      setNextStartDate(resolvedNextStart)
      setNextEndDate(resolvedNextEnd)
      setNextFormOpen(true)
    },
    [todayLogicalDate]
  )

  useEffect(() => {
    if (!isOpen) return
    if (chapter.status === 'closed') {
      setStep('complete')
      setClosedChapter(chapter)
      setLoading(false)
      initNextChapterDefaults(chapter)
      void Promise.all([
        loadAppSettings(),
        new ChapterRepository().getFrozenChapter(chapter.id),
      ]).then(([settings, frozen]) => {
        setUserName(settings.userName || '')
        setFrozenSnapshot(frozen ?? null)
      })
      return
    }
    void loadSummary()
    // Omit step/closedChapter/callbacks so freezing -> step === 'complete' does not re-fetch open-chapter summary
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, refreshToken, chapter.id, chapter.status])

  useEffect(() => {
    if (!isOpen) {
      setStep('summary')
      setClosedChapter(null)
      setFrozenSnapshot(null)
      setNextFormOpen(true)
      setShowAllUnsaved(false)
      setErrorMsg(null)
      setExportStatus(null)
    }
  }, [isOpen])

  if (!isOpen) return null

  const handleFreezeChapter = async () => {
    setIsFreezing(true)
    setErrorMsg(null)
    try {
      const settings = await loadAppSettings()
      const author = userName.trim() || settings.userName.trim() || 'Author'
      if (userName.trim() && userName.trim() !== settings.userName.trim()) {
        await saveAppSetting('userName', userName.trim())
      }

      const cleanQuote = closingQuoteDraft.trim().slice(0, 200)
      const closingQuote = cleanQuote
        ? { text: cleanQuote, name: author, date: todayLogicalDate }
        : chapter.closingQuote

      await createSafetySnapshot(
        'before_chapter_close',
        `Before closing ${chapter.title || 'Chapter'}`
      ).catch(() => {})

      const { closedChapter: closed, frozen } = await new ChapterRepository().closeChapterV4({
        chapterId: chapter.id,
        endDate: resolvedEndDate,
        todayLogicalDate,
        closingQuote,
      })

      await syncChapterCeremonySchedule({
        ceremonyTime: settings.ceremonyTime,
        dayChangeTime: settings.dayStartsAt,
        ceremonyReminder: settings.ceremonyReminder,
        isClosed: true,
      }).catch(() => {})

      setClosedChapter(closed)
      setFrozenSnapshot(frozen as unknown as ChapterFrozen)
      initNextChapterDefaults(closed)
      setStep('complete')
      await onChapterClosed(undefined)
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to close and freeze chapter.')
    } finally {
      setIsFreezing(false)
    }
  }

  const nextStartInfo = closedChapter
    ? getNextChapterStartBounds(closedChapter, todayLogicalDate)
    : null

  const handleStartNextChapter = async () => {
    if (!closedChapter || !nextStartInfo) return
    const effectiveStart = nextStartDate || nextStartInfo.startDate
    if (!isPlannedEndDateValid(effectiveStart, nextEndDate, todayLogicalDate)) {
      setErrorMsg(
        `Choose an end date ${MIN_CHAPTER_DAYS}–${MAX_CHAPTER_DAYS} days after the chapter starts (at least ${MIN_END_DAYS_FROM_TODAY} days from today).`
      )
      return
    }
    setIsStartingNext(true)
    setErrorMsg(null)
    try {
      const settings = await loadAppSettings()
      const author = userName.trim() || settings.userName.trim() || 'Author'
      const cleanOpening = nextOpeningLine.trim().slice(0, LIMITS.BACK_COVER_TEXT)
      const next = await new ChapterRepository().createNextChapterFrom(closedChapter.id, {
        startDate: effectiveStart,
        title: nextTitle.trim() || undefined,
        themeId: nextThemeId,
        characterId: nextCharacterId,
        plannedEndDate: nextEndDate,
        openingQuote: cleanOpening
          ? { text: cleanOpening, name: author, date: todayLogicalDate }
          : undefined,
      })

      await syncChapterCeremonySchedule({
        plannedEndDate: next.plannedEndDate,
        ceremonyTime: settings.ceremonyTime,
        dayChangeTime: settings.dayStartsAt,
        ceremonyReminder: settings.ceremonyReminder,
        isClosed: false,
      }).catch(() => {})

      await onChapterClosed(next)
      onClose()
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to start next chapter.')
    } finally {
      setIsStartingNext(false)
    }
  }

  const unsavedDates = summary?.unsavedDates ?? []
  const visibleUnsaved = showAllUnsaved ? unsavedDates : unsavedDates.slice(0, 6)

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-3 sm:p-5 bg-[var(--color-ink)]/60 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-label="Closing Ceremony"
    >
      <div className="w-full max-w-md max-h-[92vh] bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl flex flex-col overflow-hidden">
        <header className="shrink-0 px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <BookMarked size={18} className="text-[var(--color-accent)] shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-extrabold text-[var(--color-ink)] break-words">
                {step === 'complete'
                  ? 'Start Next Chapter'
                  : `${getChapterDisplayTitle(chapter.title)} — Closing Ceremony`}
              </h2>
              <p className="text-[11px] text-[var(--color-ink-soft)] break-words">
                {step === 'complete' && closedChapter
                  ? `${getChapterDisplayTitle(closedChapter.title)} · ${formatDateForUser(closedChapter.startDate)} – ${formatDateForUser(closedChapter.endDate || closedChapter.plannedEndDate)}`
                  : `${formatDateForUser(chapter.startDate)} – ${formatDateForUser(resolvedEndDate)}`}
              </p>
            </div>
          </div>
          {!isDismissBlocked && (
            <button
              type="button"
              data-icon-id="modal_close"
              aria-label={getIconAriaLabel('modal_close')}
              onClick={onClose}
              className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] shrink-0"
            >
              <X size={15} />
            </button>
          )}
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-[var(--color-danger)]/45 bg-[var(--color-danger)]/10 px-3 py-2 text-xs font-semibold text-[var(--color-danger)]"
            >
              {errorMsg}
            </div>
          )}

          {loading ? (
            <div className="py-10 text-center text-xs text-[var(--color-ink-soft)]">
              Preparing chapter summary...
            </div>
          ) : step === 'summary' && summary ? (
            <>
              {/* Overview Counts */}
              <div className="grid grid-cols-3 gap-2">
                <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-2.5 text-center">
                  <span className="text-base font-extrabold text-[var(--color-ink)] block">
                    {summary.savedDaysCount}/{summary.totalDays}
                  </span>
                  <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                    Days saved
                  </span>
                </div>
                <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-2.5 text-center">
                  <span className="text-base font-extrabold text-[var(--color-ink)] block">
                    {summary.entriesCount}
                  </span>
                  <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                    Entries
                  </span>
                </div>
                <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-2.5 text-center">
                  <span className="text-base font-extrabold text-[var(--color-ink)] block">
                    {summary.avgDayRating !== undefined ? `${summary.avgDayRating.toFixed(1)}/5` : '—'}
                  </span>
                  <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                    Avg rating
                  </span>
                </div>
              </div>

              {/* Unsaved Days Prompt (Required before freezing) */}
              {unsavedDates.length > 0 && (
                <section
                  aria-label="Unsaved days in chapter"
                  className="rounded-2xl border-2 border-[var(--color-warn)]/50 bg-[var(--color-warn)]/10 p-3.5 space-y-2.5"
                >
                  <div className="flex items-start gap-2">
                    <AlertTriangle size={16} className="text-[var(--color-warn)] shrink-0 mt-0.5" />
                    <div className="space-y-0.5 min-w-0">
                      <h3 className="text-xs font-extrabold text-[var(--color-ink)]">
                        {unsavedDates.length} unsaved {unsavedDates.length === 1 ? 'day' : 'days'} before closing
                      </h3>
                      <p className="text-[11px] text-[var(--color-ink-soft)] leading-snug">
                        Backfilling is impossible once frozen. Review them now, or close anyway to freeze them as-is with no absence claims.
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    {visibleUnsaved.map((dateStr) => (
                      <div
                        key={dateStr}
                        className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl bg-[var(--color-surface)] border border-[var(--color-line)]"
                      >
                        <span className="text-xs font-bold text-[var(--color-ink)]">
                          {formatDateForUser(dateStr)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onReviewUnsavedDate(dateStr)}
                          className="px-2.5 py-1 rounded-lg bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-[11px] font-bold"
                        >
                          Review &amp; save
                        </button>
                      </div>
                    ))}
                  </div>

                  {unsavedDates.length > 6 && (
                    <button
                      type="button"
                      onClick={() => setShowAllUnsaved((prev) => !prev)}
                      className="text-[11px] font-bold text-[var(--color-accent)]"
                    >
                      {showAllUnsaved
                        ? 'Show fewer dates'
                        : `Show all ${unsavedDates.length} unsaved days`}
                    </button>
                  )}
                </section>
              )}

              {/* Counts by Jar */}
              <section className="space-y-2">
                <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)]">
                  Counts by Jar
                </h3>
                {summary.jarCounts.length === 0 ? (
                  <p className="text-xs text-[var(--color-ink-soft)]">
                    No entries recorded in this chapter yet.
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {summary.jarCounts.map((jc) => (
                      <span
                        key={jc.jarId}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)]"
                      >
                        <span
                          aria-hidden="true"
                          className="w-2.5 h-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: getColorSwatch(jc.color)?.hex ?? 'var(--color-accent)' }}
                        />
                        <span>{jc.title}</span>
                        <span className="text-[var(--color-ink-soft)]">{jc.count}</span>
                      </span>
                    ))}
                  </div>
                )}
              </section>

              {/* Best & Toughest Days */}
              {(summary.bestDays.length > 0 || summary.toughDays.length > 0) && (
                <section className="space-y-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)]">
                    Best &amp; Toughest Days
                  </h3>
                  <div className="space-y-1.5">
                    {summary.bestDays.slice(0, 3).map((d) => (
                      <div
                        key={`best-${d.date}`}
                        className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                          <span className="text-[var(--color-ink)]">
                            {formatDateForUser(d.date)}
                            {d.title ? ` · ${d.title}` : ''}
                          </span>
                          {d.dayRating && (
                            <span className="text-[var(--color-success)]">
                              {DAY_RATING_LABELS[d.dayRating]}
                            </span>
                          )}
                        </div>
                        {d.highlightSentence && (
                          <p className="text-[11px] text-[var(--color-ink-soft)] break-words">
                            {d.highlightSentence}
                          </p>
                        )}
                      </div>
                    ))}
                    {summary.toughDays.slice(0, 2).map((d) => (
                      <div
                        key={`tough-${d.date}`}
                        className="rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 space-y-0.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                          <span className="text-[var(--color-ink)]">
                            {formatDateForUser(d.date)}
                            {d.title ? ` · ${d.title}` : ''}
                          </span>
                          {d.dayRating && (
                            <span className="text-[var(--color-danger)]">
                              {DAY_RATING_LABELS[d.dayRating]}
                            </span>
                          )}
                        </div>
                        {d.highlightSentence && (
                          <p className="text-[11px] text-[var(--color-ink-soft)] break-words">
                            {d.highlightSentence}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </section>
              )}

              {/* Starred Entries */}
              {summary.starredEntries.length > 0 && (
                <section className="space-y-2">
                  <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)]">
                    Starred Entries ({summary.starredEntries.length})
                  </h3>
                  <div className="space-y-1.5">
                    {summary.starredEntries.slice(0, 5).map((item) => (
                      <div
                        key={item.entryId}
                        className="flex items-center justify-between gap-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs"
                      >
                        <div className="min-w-0">
                          <p className="font-bold text-[var(--color-ink)] break-words inline-flex items-center gap-1">
                            <Star size={11} className="text-[var(--color-warn)] shrink-0" />
                            <span className="break-words">{item.labelText || item.trinketTitle}</span>
                          </p>
                          <p className="text-[10px] text-[var(--color-ink-soft)] break-words">
                            {formatDateForUser(item.date)} · {item.jarTitle}
                          </p>
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              )}
            </>
          ) : step === 'closing_quote' ? (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3.5 space-y-1">
                <p className="text-xs font-bold text-[var(--color-ink)] inline-flex items-center gap-1.5">
                  <Lock size={13} className="text-[var(--color-accent)]" />
                  <span>Freezing makes this chapter read-only</span>
                </p>
                <p className="text-[11px] text-[var(--color-ink-soft)] leading-relaxed">
                  Your entries, tags, highlights, charts, media copies and Studio definitions for this period will be frozen into a self-contained Storybook. Future Studio edits won&apos;t alter it.
                </p>
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[var(--color-ink)]">
                  Signed by
                </label>
                <input
                  type="text"
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  placeholder="Your name"
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs font-semibold text-[var(--color-ink)]"
                />
              </div>

              <div className="space-y-1">
                <label className="block text-xs font-bold text-[var(--color-ink)]">
                  Closing thought (optional)
                </label>
                <textarea
                  rows={3}
                  maxLength={200}
                  value={closingQuoteDraft}
                  onChange={(e) => setClosingQuoteDraft(e.target.value)}
                  placeholder="One line looking back at this chapter..."
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs text-[var(--color-ink)] resize-none"
                />
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-2xl border border-[var(--color-success)]/40 bg-[var(--color-success)]/10 p-4 text-center space-y-1.5">
                <CheckCircle2 size={28} className="mx-auto text-[var(--color-success)]" />
                <h3 className="text-sm font-extrabold text-[var(--color-ink)] break-words">
                  {getChapterDisplayTitle(closedChapter?.title)} frozen!
                </h3>
                <p className="text-xs text-[var(--color-ink-soft)]">
                  Saved in Archive as an immutable Storybook (schema 4).
                </p>
              </div>

              {closedChapter && (
                <div className="space-y-2">
                  {onOpenFrozenStorybook && frozenSnapshot && (
                    <button
                      type="button"
                      onClick={() => onOpenFrozenStorybook(closedChapter, frozenSnapshot)}
                      className="w-full py-2.5 px-4 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold flex items-center justify-center gap-2"
                    >
                      <BookMarked size={15} />
                      <span>Open Storybook</span>
                    </button>
                  )}

                  <BookExportActions
                    chapterId={closedChapter.id}
                    compact
                    onStatusMessage={setExportStatus}
                  />
                  {exportStatus && (
                    <p className="text-[11px] font-semibold text-[var(--color-success)] text-center">
                      {exportStatus}
                    </p>
                  )}
                </div>
              )}

              {!nextFormOpen ? (
                <button
                  type="button"
                  onClick={() => setNextFormOpen(true)}
                  className="w-full py-2.5 px-4 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] flex items-center justify-center gap-1.5"
                >
                  <Sparkles size={14} className="text-[var(--color-accent)]" />
                  <span>Start Next Chapter</span>
                </button>
              ) : (
                <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3.5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h4 className="text-xs font-extrabold text-[var(--color-ink)] flex items-center gap-1.5">
                      <Sparkles size={13} className="text-[var(--color-accent)]" />
                      <span>Start Next Chapter</span>
                    </h4>
                    {nextStartInfo?.startDate && (
                      <span className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                        Starts {formatDateForUser(nextStartInfo.startDate)}
                      </span>
                    )}
                  </div>
                  {nextStartInfo?.fellBackToToday && (
                    <p className="text-[11px] text-[var(--color-ink-soft)]">
                      Previous chapter wrapped over a month ago, so your next chapter starts today.
                    </p>
                  )}
                  <input
                    type="text"
                    maxLength={LIMITS.CHAPTER_NAME}
                    value={nextTitle}
                    onChange={(e) => setNextTitle(e.target.value)}
                    placeholder={DEFAULT_CHAPTER_TITLE}
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs font-semibold text-[var(--color-ink)]"
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <select
                      aria-label="Next chapter theme"
                      value={nextThemeId}
                      onChange={(e) => setNextThemeId(e.target.value)}
                      className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2 text-xs text-[var(--color-ink)]"
                    >
                      {allThemes.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Next chapter companion"
                      value={nextCharacterId}
                      onChange={(e) => setNextCharacterId(e.target.value)}
                      className="rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-2.5 py-2 text-xs text-[var(--color-ink)]"
                    >
                      {allCharacters.map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <label className="font-bold text-[var(--color-ink-soft)]">
                        Planned end date ({MIN_CHAPTER_DAYS}–{MAX_CHAPTER_DAYS} days)
                      </label>
                      {nextStartInfo?.startDate && nextEndDate && (
                        <span className="font-bold text-[var(--color-ink)]">
                          {calculateChapterDuration(nextStartInfo.startDate, nextEndDate)}d
                        </span>
                      )}
                    </div>
                    <input
                      type="date"
                      value={nextEndDate}
                      min={nextStartInfo?.bounds.minDate}
                      max={nextStartInfo?.bounds.maxDate}
                      onChange={(e) => setNextEndDate(e.target.value)}
                      className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-ink)]"
                    />
                  </div>
                  <input
                    type="text"
                    maxLength={LIMITS.BACK_COVER_TEXT}
                    value={nextOpeningLine}
                    onChange={(e) => setNextOpeningLine(e.target.value)}
                    placeholder="Opening thought (optional)"
                    className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] px-3 py-2 text-xs text-[var(--color-ink)]"
                  />
                  <button
                    type="button"
                    disabled={isStartingNext}
                    onClick={() => void handleStartNextChapter()}
                    className="w-full py-2.5 px-4 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold disabled:opacity-50"
                  >
                    {isStartingNext ? 'Starting...' : 'Start Next Chapter'}
                  </button>
                  {forced && (
                    <button
                      type="button"
                      disabled={isStartingNext}
                      onClick={() => {
                        void saveAppSetting('pendingNextChapterFromId', null).then(() => {
                          void onChapterClosed(undefined)
                          onClose()
                        })
                      }}
                      className="w-full py-2 px-4 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-semibold text-[var(--color-ink-soft)]"
                    >
                      Take a break in Practice Mode
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {step !== 'complete' && (
          <footer className="shrink-0 px-4 py-3 border-t border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2">
            {step === 'summary' && (
              <>
                {onOpenBuilder ? (
                  <button
                    type="button"
                    onClick={() => onOpenBuilder()}
                    className="px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)]"
                  >
                    Customize Storybook
                  </button>
                ) : (
                  <span />
                )}
                <button
                  type="button"
                  disabled={loading || !summary}
                  onClick={() => setStep('closing_quote')}
                  className="px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <span>{unsavedDates.length > 0 ? 'Close anyway' : 'Continue'}</span>
                  <ArrowRight size={14} />
                </button>
              </>
            )}

            {step === 'closing_quote' && (
              <>
                <button
                  type="button"
                  onClick={() => setStep('summary')}
                  className="px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink-soft)] inline-flex items-center gap-1"
                >
                  <ChevronLeft size={14} />
                  <span>Back</span>
                </button>
                <button
                  type="button"
                  disabled={isFreezing}
                  onClick={() => void handleFreezeChapter()}
                  className="px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Lock size={13} />
                  <span>{isFreezing ? 'Freezing...' : 'Close & Freeze Chapter'}</span>
                </button>
              </>
            )}
          </footer>
        )}
      </div>
    </div>
  )
}
