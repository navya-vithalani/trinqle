import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { HelpCircle, RefreshCw, Check, Pencil, X, BookMarked } from 'lucide-react'
import type { BookPick, QotdEntry } from '../../data/types'
import { BookPickRepository, QotdRepository } from '../../data/repositories'
import { generateUUIDv7 } from '../../core/ids'
import { LIMITS } from '../../core/limits'
import { toggleBookPick } from '../../core/book'
import { ReplaceBookPickModal } from '../book/ReplaceBookPickModal'
import {
  formatQotdThemeLabel,
  getDefaultQotdBank,
  pickPromptForDate,
} from '../../core/qotd'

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
  const [chapterUsedTexts, setChapterUsedTexts] = useState<string[]>([])
  const [bookPick, setBookPick] = useState<BookPick | null>(null)
  const [limitPromptOpen, setLimitPromptOpen] = useState(false)
  const [isLoaded, setIsLoaded] = useState(false)
  const [isComposing, setIsComposing] = useState(false)
  const [draftAnswer, setDraftAnswer] = useState('')
  const [isSaving, setIsSaving] = useState(false)
  const [isPostSavePrompt, setIsPostSavePrompt] = useState(false)

  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const qotdRepo = useMemo(() => new QotdRepository(), [])
  const bookPickRepo = useMemo(() => new BookPickRepository(), [])
  const bank = useMemo(() => getDefaultQotdBank(), [])

  const loadTodayQotd = useCallback(async () => {
    const all = await qotdRepo.getAll()
    const todayRec = all.find((q) => q.date === todayLogicalDate) || null
    const usedInChapter = all
      .filter(
        (q) =>
          q.date !== todayLogicalDate &&
          (!chapterStartDate || q.date >= chapterStartDate)
      )
      .map((q) => q.promptText)

    let matchedPick: BookPick | null = null
    if (chapterId && todayRec?.id) {
      const picks = await bookPickRepo.getByChapter(chapterId)
      matchedPick = picks.find((p) => p.type === 'qotd' && p.ref === todayRec.id) || null
    }

    setEntry(todayRec)
    setBookPick(matchedPick)
    setChapterUsedTexts(usedInChapter)
    setDraftAnswer(todayRec?.answer || '')
    setIsLoaded(true)
  }, [qotdRepo, bookPickRepo, todayLogicalDate, chapterId, chapterStartDate])

  useEffect(() => {
    if (!enabled) return
    void loadTodayQotd()
  }, [enabled, loadTodayQotd])

  // Expand & focus cleanly after nightly form save when today's QOTD is still unanswered
  useEffect(() => {
    if (!enabled || autoExpandTick === 0 || !isLoaded) return
    if (entry?.answer?.trim()) return
    setIsComposing(true)
    setIsPostSavePrompt(true)
    setDraftAnswer(entry?.answer || '')
    window.setTimeout(() => {
      cardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' })
      textareaRef.current?.focus()
    }, 80)
  }, [enabled, autoExpandTick, isLoaded, entry])

  const validSelectedSet = useMemo(() => {
    const bankThemes = new Set(bank.prompts.map((p) => p.theme))
    const valid = selectedThemes.filter((t) => bankThemes.has(t))
    return valid.length > 0 ? new Set(valid) : null
  }, [bank, selectedThemes])

  const hasSavedAnswer = Boolean(entry?.answer?.trim())

  // Changing selected themes may update today's question ONLY while unanswered
  const activePrompt = useMemo(() => {
    const rerollCount = entry?.rerollCount ?? 0
    if (entry) {
      const entryThemeStillAllowed = !validSelectedSet || validSelectedSet.has(entry.theme)
      if (hasSavedAnswer || entryThemeStillAllowed) {
        return { text: entry.promptText, theme: entry.theme }
      }
    }
    return pickPromptForDate({
      date: todayLogicalDate,
      rerollCount,
      selectedThemes,
      chapterUsedTexts,
      bank,
    })
  }, [entry, hasSavedAnswer, validSelectedSet, todayLogicalDate, selectedThemes, chapterUsedTexts, bank])

  if (!enabled) return null

  const handleReroll = async () => {
    const nextReroll = (entry?.rerollCount ?? 0) + 1
    const nextPrompt = pickPromptForDate({
      date: todayLogicalDate,
      rerollCount: nextReroll,
      selectedThemes,
      chapterUsedTexts: [...chapterUsedTexts, activePrompt.text],
      bank,
    })
    const now = Date.now()
    const nextEntry: QotdEntry = {
      id: entry?.id || generateUUIDv7(now),
      date: todayLogicalDate,
      promptText: nextPrompt.text,
      theme: nextPrompt.theme,
      answer: hasSavedAnswer ? entry?.answer : null,
      rerollCount: nextReroll,
      createdAt: entry?.createdAt ?? now,
      updatedAt: now,
    }
    await qotdRepo.saveEntry(nextEntry)
    setEntry(nextEntry)
    if (!hasSavedAnswer) {
      setDraftAnswer('')
    }
  }

  const handleSave = async () => {
    const clean = draftAnswer.trim()
    setIsSaving(true)
    try {
      const now = Date.now()
      const nextEntry: QotdEntry = {
        id: entry?.id || generateUUIDv7(now),
        date: todayLogicalDate,
        promptText: activePrompt.text,
        theme: activePrompt.theme,
        answer: clean.length > 0 ? clean : null,
        rerollCount: entry?.rerollCount ?? 0,
        createdAt: entry?.createdAt ?? now,
        updatedAt: now,
      }
      await qotdRepo.saveEntry(nextEntry)
      setEntry(nextEntry)
      setDraftAnswer(nextEntry.answer || '')
      setIsComposing(false)
      setIsPostSavePrompt(false)
      onSavedEntry?.()
    } finally {
      setIsSaving(false)
    }
  }

  const handleToggleBookPick = async () => {
    if (!chapterId || !entry?.id) return
    const res = await toggleBookPick({
      chapterId,
      type: 'qotd',
      ref: entry.id,
    })
    if (res.limitReached) {
      setLimitPromptOpen(true)
      return
    }
    setBookPick(res.added ? res.pick ?? null : null)
  }

  const showCounter = draftAnswer.length >= Math.floor(LIMITS.LONG_TEXT * 0.85)

  return (
    <section
      ref={cardRef}
      aria-label="Question of the Day"
      className="sticker-card p-3.5 space-y-2.5"
    >
      {/* Header Row */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <HelpCircle size={15} className="text-[var(--color-accent)] shrink-0" />
          <span className="text-xs font-extrabold text-[var(--color-ink)] truncate">
            Question of the Day
          </span>
          {activePrompt.theme && (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)] shrink-0">
              {formatQotdThemeLabel(activePrompt.theme)}
            </span>
          )}
        </div>

        <button
          type="button"
          data-icon-id="qotd_reroll"
          onClick={handleReroll}
          aria-label="Re-roll question"
          title="Re-roll question"
          className="p-1.5 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-accent)] hover:border-[var(--color-accent)] active:scale-95 transition-all shrink-0"
        >
          <RefreshCw size={13} />
        </button>
      </div>

      {isPostSavePrompt && isComposing && (
        <p className="text-[11px] font-semibold text-[var(--color-accent)]">
          Night saved — want to answer today&apos;s question? (optional)
        </p>
      )}

      {/* Prompt Text */}
      <p className="text-sm font-bold text-[var(--color-ink)] leading-snug">
        {activePrompt.text}
      </p>

      {/* Body: Composing / Answered / Collapsed Unanswered */}
      {isComposing ? (
        <div className="space-y-2 pt-0.5">
          <textarea
            ref={textareaRef}
            rows={3}
            maxLength={LIMITS.LONG_TEXT}
            value={draftAnswer}
            onChange={(e) => setDraftAnswer(e.target.value)}
            placeholder="Write a quick thought..."
            aria-label="Question of the day answer"
            className="w-full p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] focus:border-[var(--color-accent)] bg-[var(--color-bg)] text-xs text-[var(--color-ink)] outline-none resize-none leading-relaxed"
          />
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] text-[var(--color-ink-soft)]">
              {showCounter ? `${draftAnswer.length}/${LIMITS.LONG_TEXT}` : 'Optional · stays private'}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setIsComposing(false)
                  setIsPostSavePrompt(false)
                  setDraftAnswer(entry?.answer || '')
                }}
                className="px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] text-[11px] font-bold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] flex items-center gap-1"
              >
                <X size={12} />
                <span>Skip</span>
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={handleSave}
                className="px-3.5 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-white text-[11px] font-bold flex items-center gap-1 shadow-xs disabled:opacity-50"
              >
                <Check size={12} />
                <span>Save</span>
              </button>
            </div>
          </div>
        </div>
      ) : hasSavedAnswer ? (
        <div className="space-y-2">
          <div className="p-2.5 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] flex items-start justify-between gap-2">
            <p className="text-xs text-[var(--color-ink)] leading-relaxed whitespace-pre-wrap">
              {entry?.answer}
            </p>
            <button
              type="button"
              data-icon-id="qotd_edit"
              onClick={() => {
                setDraftAnswer(entry?.answer || '')
                setIsComposing(true)
                window.setTimeout(() => textareaRef.current?.focus(), 40)
              }}
              aria-label="Edit QOTD answer"
              className="p-1 rounded-lg text-[var(--color-ink-soft)] hover:text-[var(--color-accent)] shrink-0"
            >
              <Pencil size={13} />
            </button>
          </div>
          {chapterId && (
            <div className="flex justify-end">
              <button
                type="button"
                data-icon-id="qotd_add_to_book"
                onClick={handleToggleBookPick}
                aria-label={bookPick ? 'Added to book' : 'Add to book'}
                title={bookPick ? 'Added to book' : 'Add to book'}
                aria-pressed={Boolean(bookPick)}
                className={`p-1.5 rounded-xl border transition-colors ${
                  bookPick
                    ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-white'
                    : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-ink-soft)] hover:border-[var(--color-accent)] hover:text-[var(--color-accent)]'
                }`}
              >
                <BookMarked size={13} />
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              setIsComposing(true)
              window.setTimeout(() => textareaRef.current?.focus(), 40)
            }}
            className="px-3.5 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] text-xs font-bold text-[var(--color-accent)] transition-colors"
          >
            Answer
          </button>
        </div>
      )}

      {chapterId && entry?.id && (
        <ReplaceBookPickModal
          isOpen={limitPromptOpen}
          chapterId={chapterId}
          pickType="qotd"
          incomingLabel={entry.promptText}
          onAddIncoming={async () => {
            const res = await toggleBookPick({
              chapterId,
              type: 'qotd',
              ref: entry.id,
            })
            setBookPick(res.added ? res.pick ?? null : null)
          }}
          onClose={() => setLimitPromptOpen(false)}
        />
      )}
    </section>
  )
}
