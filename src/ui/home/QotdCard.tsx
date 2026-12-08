import React, { useCallback, useEffect, useRef, useState } from 'react'
import { MessageCircleQuestion, RefreshCw, Bookmark, Check, Sparkles, X } from 'lucide-react'
import type { QotdEntry } from '../../data/types'
import { BookPickRepository, QotdRepository } from '../../data/repositories'
import { formatQotdThemeLabel, pickPromptForDate } from '../../core/qotd'
import { generateUUIDv7 } from '../../core/ids'
import { useBackLayer } from '../hooks/useBackLayer'
import { DictationButton } from '../voice/DictationButton'

interface QotdCardProps {
  enabled: boolean
  todayLogicalDate: string
  chapterId?: string
  chapterStartDate?: string
  selectedThemes: string[]
  autoExpandTick?: number
  onSavedEntry?: () => void
}

export const QotdCard: React.FC<QotdCardProps> = ({
  enabled,
  todayLogicalDate,
  chapterId,
  chapterStartDate,
  selectedThemes,
  autoExpandTick = 0,
  onSavedEntry,
}) => {
  const [entry, setEntry] = useState<QotdEntry | null>(null)
  const [promptText, setPromptText] = useState<string>('')
  const [promptTheme, setPromptTheme] = useState<string>('reflection')
  const [rerollCount, setRerollCount] = useState<number>(0)
  const [draftAnswer, setDraftAnswer] = useState<string>('')
  const [chapterUsedTexts, setChapterUsedTexts] = useState<string[]>([])
  const [isLoaded, setIsLoaded] = useState<boolean>(false)
  const [isModalOpen, setIsModalOpen] = useState<boolean>(false)
  const [isSaving, setIsSaving] = useState<boolean>(false)
  const [feedback, setFeedback] = useState<string | null>(null)
  const [isInBook, setIsInBook] = useState<boolean>(false)
  const [bookPickId, setBookPickId] = useState<string | null>(null)
  const answerTextareaRef = useRef<HTMLTextAreaElement | null>(null)

  useBackLayer(enabled && isModalOpen, () => setIsModalOpen(false), { scrollLock: true })

  const themesKey = selectedThemes.join('|')

  const loadForDate = useCallback(async () => {
    if (!enabled) return
    const qotdRepo = new QotdRepository()
    const pickRepo = new BookPickRepository()

    const [existing, allEntries] = await Promise.all([
      qotdRepo.getByDate(todayLogicalDate),
      qotdRepo.getAll(),
    ])

    const usedInChapter = allEntries
      .filter(
        (e) =>
          e.date !== todayLogicalDate &&
          (!chapterStartDate || e.date >= chapterStartDate)
      )
      .map((e) => e.promptText)
    setChapterUsedTexts(usedInChapter)

    if (existing) {
      setEntry(existing)
      setPromptText(existing.promptText)
      setPromptTheme(existing.theme)
      setRerollCount(existing.rerollCount ?? 0)
      setDraftAnswer(existing.answer ?? '')

      if (chapterId) {
        const picks = await pickRepo.getByChapter(chapterId)
        const match = picks.find((p) => p.type === 'qotd' && p.ref === existing.id)
        setIsInBook(Boolean(match))
        setBookPickId(match?.id ?? null)
      } else {
        setIsInBook(false)
        setBookPickId(null)
      }
    } else {
      const picked = pickPromptForDate({
        date: todayLogicalDate,
        rerollCount: 0,
        selectedThemes,
        chapterUsedTexts: usedInChapter,
      })
      setEntry(null)
      setPromptText(picked.text)
      setPromptTheme(picked.theme)
      setRerollCount(0)
      setDraftAnswer('')
      setIsInBook(false)
      setBookPickId(null)
    }

    setIsLoaded(true)
  }, [enabled, todayLogicalDate, chapterId, chapterStartDate, themesKey]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    setIsLoaded(false)
    setIsModalOpen(false)
    if (enabled) {
      void loadForDate()
    }
  }, [enabled, loadForDate])

  useEffect(() => {
    if (!enabled || autoExpandTick <= 0) return
    const alreadyDone = Boolean(entry?.doneAt && entry.answer && entry.answer.trim().length > 0)
    if (!alreadyDone) {
      setIsModalOpen(true)
    }
  }, [autoExpandTick, enabled, entry])

  useEffect(() => {
    if (!isModalOpen) return
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsModalOpen(false)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [isModalOpen])

  if (!enabled || !isLoaded) return null

  const isDoneToday = Boolean(entry?.doneAt && entry.answer && entry.answer.trim().length > 0)
  if (isDoneToday) return null

  const themeLabel = formatQotdThemeLabel(promptTheme) || 'Reflection'
  const hasSavedDraft = Boolean(entry?.answer && entry.answer.trim().length > 0)
  const canMarkDone = draftAnswer.trim().length > 0

  const persistEntry = async (overrides?: {
    promptText?: string
    theme?: string
    rerollCount?: number
    answer?: string | null
    doneAt?: number
  }): Promise<QotdEntry> => {
    const qotdRepo = new QotdRepository()
    const now = Date.now()
    const nextEntry: QotdEntry = {
      id: entry?.id ?? generateUUIDv7(now),
      date: todayLogicalDate,
      promptText: overrides?.promptText ?? promptText,
      theme: overrides?.theme ?? promptTheme,
      rerollCount: overrides?.rerollCount ?? rerollCount,
      answer: overrides && 'answer' in overrides ? overrides.answer : draftAnswer.trim() || null,
      doneAt: overrides?.doneAt ?? entry?.doneAt,
      createdAt: entry?.createdAt ?? now,
      updatedAt: now,
    }
    await qotdRepo.saveEntry(nextEntry)
    setEntry(nextEntry)
    return nextEntry
  }

  const handleSave = async () => {
    setIsSaving(true)
    try {
      await persistEntry({ answer: draftAnswer.trim() || null })
      setFeedback('Saved')
      window.setTimeout(() => setFeedback(null), 1800)
      onSavedEntry?.()
    } finally {
      setIsSaving(false)
    }
  }

  const handleDone = async () => {
    if (!canMarkDone) return
    setIsSaving(true)
    try {
      await persistEntry({
        answer: draftAnswer.trim(),
        doneAt: Date.now(),
      })
      setIsModalOpen(false)
      onSavedEntry?.()
    } finally {
      setIsSaving(false)
    }
  }

  const handleReroll = async () => {
    const nextCount = rerollCount + 1
    const picked = pickPromptForDate({
      date: todayLogicalDate,
      rerollCount: nextCount,
      selectedThemes,
      chapterUsedTexts,
    })
    setPromptText(picked.text)
    setPromptTheme(picked.theme)
    setRerollCount(nextCount)

    await persistEntry({
      promptText: picked.text,
      theme: picked.theme,
      rerollCount: nextCount,
      answer: draftAnswer.trim() || null,
    })
    onSavedEntry?.()
  }

  const handleToggleBook = async () => {
    if (!chapterId) return
    const pickRepo = new BookPickRepository()
    const saved = entry ?? (await persistEntry({ answer: draftAnswer.trim() || null }))

    if (isInBook && bookPickId) {
      await pickRepo.removePick(bookPickId)
      setIsInBook(false)
      setBookPickId(null)
    } else {
      const created = await pickRepo.addPick({
        chapterId,
        type: 'qotd',
        ref: saved.id,
      })
      setIsInBook(true)
      setBookPickId(created.id)
    }
    onSavedEntry?.()
  }

  return (
    <>
      <section aria-label="Question of the Day" className="sticker-card p-3.5">
        <div className="flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="flex items-center space-x-2.5 min-w-0 flex-1 text-left"
          >
            <div className="w-8 h-8 rounded-full bg-[var(--color-accent)]/15 text-[var(--color-accent)] flex items-center justify-center shrink-0">
              <MessageCircleQuestion size={16} />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[var(--color-ink)] break-words">
                Question of the day is ready.
              </p>
              <p className="text-[11px] text-[var(--color-ink-soft)] break-words">
                Theme: {themeLabel}.
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => setIsModalOpen(true)}
            className="px-3.5 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold shrink-0 active:scale-95 shadow-xs"
          >
            {hasSavedDraft ? 'Continue' : 'Answer'}
          </button>
        </div>
      </section>

      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Question of the Day dialog"
          onClick={(e) => {
            if (e.target === e.currentTarget) setIsModalOpen(false)
          }}
        >
          <div className="w-full max-w-md bg-[var(--color-surface)] border-2 border-[var(--color-line)] rounded-[var(--radius-l)] p-4 shadow-xl space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center space-x-2 min-w-0">
                <MessageCircleQuestion size={17} className="text-[var(--color-accent)] shrink-0" />
                <h3 className="text-xs font-bold text-[var(--color-ink)] break-words">
                  Question of the Day
                </h3>
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)] shrink-0">
                  {themeLabel}
                </span>
              </div>

              <div className="flex items-center space-x-1 shrink-0">
                <button
                  type="button"
                  data-icon-id="qotd_reroll"
                  aria-label="Re-roll question"
                  onClick={() => void handleReroll()}
                  title="Pick a different question"
                  className="p-1.5 rounded-[var(--radius-s)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:bg-[var(--color-bg)] active:scale-95"
                >
                  <RefreshCw size={14} />
                </button>
                <button
                  type="button"
                  data-icon-id="modal_close"
                  aria-label="Close Question of the Day"
                  onClick={() => setIsModalOpen(false)}
                  className="p-1.5 rounded-[var(--radius-s)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:bg-[var(--color-bg)]"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            <p className="text-sm font-semibold text-[var(--color-ink)] leading-snug">
              {promptText}
            </p>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label
                  htmlFor="qotd-answer-textarea"
                  className="text-[11px] font-semibold text-[var(--color-ink-soft)]"
                >
                  Your answer
                </label>
                <DictationButton
                  targetRef={answerTextareaRef}
                  value={draftAnswer}
                  multiline={true}
                  onInsertText={setDraftAnswer}
                />
              </div>
              <textarea
                id="qotd-answer-textarea"
                ref={answerTextareaRef}
                aria-label="Question of the day answer"
                rows={4}
                value={draftAnswer}
                onChange={(e) => setDraftAnswer(e.target.value)}
                placeholder="Write a quick thought or reflection..."
                className="w-full px-3 py-2 text-xs rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)] resize-none"
              />
            </div>

            <div className="flex items-center justify-between gap-2 pt-1 flex-wrap">
              <div className="flex items-center space-x-2">
                {chapterId && (
                  <button
                    type="button"
                    onClick={() => void handleToggleBook()}
                    aria-label={isInBook ? 'Added to book' : 'Add to book'}
                    className={`flex items-center space-x-1 px-2.5 py-1.5 rounded-[var(--radius-pill)] border text-[11px] font-semibold active:scale-95 ${
                      isInBook
                        ? 'bg-[var(--color-accent)]/15 border-[var(--color-accent)] text-[var(--color-accent)]'
                        : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
                    }`}
                  >
                    <Bookmark size={12} />
                    <span>{isInBook ? 'Added to book' : 'Add to book'}</span>
                  </button>
                )}
                {feedback && (
                  <span className="inline-flex items-center space-x-1 text-[11px] font-semibold text-[var(--color-success)]">
                    <Check size={12} />
                    <span>{feedback}</span>
                  </span>
                )}
              </div>

              <div className="flex items-center space-x-2 ml-auto">
                <button
                  type="button"
                  disabled={isSaving}
                  onClick={() => void handleSave()}
                  className="px-3.5 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink)] text-xs font-semibold hover:border-[var(--color-accent)] active:scale-95 disabled:opacity-50"
                >
                  Save
                </button>
                <button
                  type="button"
                  disabled={isSaving || !canMarkDone}
                  onClick={() => void handleDone()}
                  className="px-4 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold flex items-center space-x-1 shadow-xs active:scale-95 disabled:opacity-45"
                >
                  <Sparkles size={12} />
                  <span>Done</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  )
}
