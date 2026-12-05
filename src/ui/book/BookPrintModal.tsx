import React, { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { BookOpen, FileText, Printer, X } from 'lucide-react'
import { loadChapterExportPayload, type ChapterExportPayload } from '../../core/bookChapterData'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { formatDateForUser } from '../../core/settings'
import { triggerPrintDocument } from '../../core/native/platform'
import { useBackLayer } from '../hooks/useBackLayer'
import { BookPageContent } from './BookPageContent'

export type PrintDocMode = 'book' | 'daily_forms'

interface BookPrintModalProps {
  isOpen: boolean
  chapterId: string
  initialDocMode?: PrintDocMode
  onClose: () => void
}

export const BookPrintModal: React.FC<BookPrintModalProps> = ({
  isOpen,
  chapterId,
  initialDocMode = 'book',
  onClose,
}) => {
  const [docMode, setDocMode] = useState<PrintDocMode>(initialDocMode)
  const [loading, setLoading] = useState(true)
  const [payload, setPayload] = useState<ChapterExportPayload | null>(null)
  const [error, setError] = useState<string | null>(null)
  useBackLayer(isOpen, onClose, { scrollLock: true })

  useEffect(() => {
    if (!isOpen) return
    document.body.classList.add('trinqle-printing')
    setDocMode(initialDocMode)
    let cancelled = false
    setLoading(true)
    setError(null)
    void loadChapterExportPayload(chapterId)
      .then((res) => {
        if (!cancelled) {
          setPayload(res)
          setLoading(false)
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to prepare print preview')
          setLoading(false)
        }
      })
    return () => {
      cancelled = true
      document.body.classList.remove('trinqle-printing')
    }
  }, [chapterId, initialDocMode, isOpen])

  if (!isOpen) return null

  const theme = payload?.assembled.theme
  const colors = theme?.tokens.color

  const modalContent = (
    <div
      className="trinqle-print-portal trinqle-print-modal-chrome fixed inset-0 z-[70] bg-[var(--color-bg)] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-label="PDF print preview"
    >
      {/* Toolbar hidden during actual print */}
      <header className="trinqle-print-hide px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] border-b border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] flex flex-wrap items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <Printer size={16} className="text-[var(--color-accent)] shrink-0" />
          <div>
            <h2 className="text-xs font-extrabold">
              Print / Save as PDF <span className="text-[10px] font-semibold text-[var(--color-warn)]">(Experimental)</span>
            </h2>
            <p className="text-[10px] text-[var(--color-ink-soft)]">
              Zero scroll · Fixed sheets sized cleanly within print margins
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="PDF document type"
            className="inline-flex rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] p-0.5 text-[11px] font-bold"
          >
            <button
              type="button"
              onClick={() => setDocMode('book')}
              aria-pressed={docMode === 'book'}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-full transition-colors ${
                docMode === 'book'
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                  : 'text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
              }`}
            >
              <BookOpen size={12} />
              <span>Storybook PDF</span>
            </button>
            <button
              type="button"
              onClick={() => setDocMode('daily_forms')}
              aria-pressed={docMode === 'daily_forms'}
              className={`inline-flex items-center gap-1 px-3 py-1 rounded-full transition-colors ${
                docMode === 'daily_forms'
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                  : 'text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]'
              }`}
            >
              <FileText size={12} />
              <span>Daily Forms PDF</span>
            </button>
          </div>

          <button
            type="button"
            disabled={loading || !payload}
            onClick={() => triggerPrintDocument('Trinqle Storybook')}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-extrabold active:scale-95 disabled:opacity-45"
          >
            <Printer size={13} />
            <span>Print PDF</span>
          </button>

          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label={getIconAriaLabel('modal_close', { subject: 'print preview' })}
            className="p-1.5 rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] text-[var(--color-ink)]"
          >
            <X size={16} />
          </button>
        </div>
      </header>

      {/* Scrollable on screen, non-scrolling fixed page sheets when printing */}
      <div className="flex-1 overflow-y-auto p-4 sm:p-6">
        {loading ? (
          <div className="py-16 text-center text-xs text-[var(--color-ink-soft)]">Preparing print layout...</div>
        ) : error || !payload || !theme || !colors ? (
          <div className="max-w-md mx-auto p-4 rounded-xl bg-[var(--color-danger)]/15 border border-[var(--color-danger)] text-[var(--color-danger)] text-xs">
            {error || 'Could not load chapter for PDF export.'}
          </div>
        ) : (
          <div className="trinqle-print-root max-w-[780px] mx-auto flex flex-col items-center gap-6">
            {docMode === 'book' ? (
              payload.assembled.pages.map((page) => (
                <div
                  key={page.id}
                  data-print-sheet="book"
                  className="trinqle-print-sheet w-[360px] sm:w-[420px] min-h-[540px] rounded-sm border border-[var(--color-line)] shadow-xl overflow-hidden"
                >
                  <BookPageContent
                    page={page}
                    theme={theme}
                    chartDataset={payload.chartDataset}
                    reducedMotion={true}
                    interactive={false}
                    isPrintMode={true}
                  />
                </div>
              ))
            ) : payload.dailyEntries.length === 0 ? (
              <div className="trinqle-print-sheet w-full max-w-[640px] rounded-xl border border-[var(--color-line)] p-6 text-xs">
                No logged daily forms found in this chapter window.
              </div>
            ) : (
              payload.dailyEntries.map((entry, idx) => (
                <article
                  key={entry.date}
                  data-print-sheet="daily_form"
                  className="trinqle-print-sheet w-full max-w-[660px] rounded-2xl border-2 p-6 space-y-4 shadow-xl"
                  style={{
                    backgroundColor: colors.surface,
                    color: colors.ink,
                    borderColor: colors.line,
                    fontFamily: theme.book?.fontBody || theme.tokens.type.fontBody,
                  }}
                >
                  {/* Day Header */}
                  <header
                    className="flex items-start justify-between gap-3 pb-3 border-b-2"
                    style={{ borderColor: colors.line }}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      {entry.stickerUrl && (
                        <div
                          className="w-12 h-12 rounded-xl border flex items-center justify-center p-1.5 shrink-0"
                          style={{ backgroundColor: colors.bg, borderColor: colors.line }}
                        >
                          <img
                            src={entry.stickerUrl}
                            alt={entry.stickerName || 'Day sticker'}
                            className="w-full h-full object-contain"
                          />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold" style={{ color: colors.inkSoft }}>
                          Day {idx + 1} · {entry.formattedDate} · {payload.assembled.title}
                        </p>
                        <h3
                          className="text-lg font-extrabold leading-snug"
                          style={{ fontFamily: theme.book?.fontTitle || theme.tokens.type.fontDisplay }}
                        >
                          {entry.title || 'Journal entry'}
                        </h3>
                        <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                          {entry.ratingLabel && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-bold"
                              style={{ backgroundColor: colors.bg, borderColor: colors.line }}
                            >
                              {entry.ratingFaceUrl && (
                                <img src={entry.ratingFaceUrl} alt="" className="w-3.5 h-3.5 object-contain" />
                              )}
                              <span>{entry.ratingLabel}</span>
                            </span>
                          )}
                          {entry.word && (
                            <span
                              className="inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold"
                              style={{ backgroundColor: colors.bg, color: colors.accent }}
                            >
                              {entry.word}
                            </span>
                          )}
                          {entry.colorLabel && (
                            <span
                              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10px] font-semibold"
                              style={{ backgroundColor: colors.bg, borderColor: colors.line }}
                            >
                              <span
                                className="w-2.5 h-2.5 rounded-full border border-black/20"
                                style={{ backgroundColor: entry.colorHex }}
                              />
                              <span>{entry.colorLabel}</span>
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] font-bold shrink-0" style={{ color: colors.inkSoft }}>
                      {formatDateForUser(entry.date, { includeYear: false })}
                    </span>
                  </header>

                  {/* 1. Highlights */}
                  {entry.highlights?.trim() && (
                    <section
                      data-print-section="highlights"
                      className="rounded-xl border p-3.5 space-y-1"
                      style={{ backgroundColor: colors.bg, borderColor: colors.line }}
                    >
                      <h4
                        className="text-[10px] font-extrabold uppercase tracking-wider"
                        style={{ color: colors.accent }}
                      >
                        Highlights
                      </h4>
                      <p className="text-xs leading-relaxed whitespace-pre-wrap">{entry.highlights}</p>
                    </section>
                  )}

                  {/* 2. Day Line directly below Highlights — single 24h line labeled by Question Name */}
                  {entry.dayLines.length > 0 && (() => {
                    const palette = colors
                      ? [
                          colors.chart1 || colors.accent,
                          colors.chart2 || colors.accent2,
                          colors.chart3 || colors.accent,
                          colors.chart4 || colors.accent2,
                          colors.chart5 || colors.accent,
                          colors.chart6 || colors.accent2,
                          colors.chart7 || colors.accent,
                          colors.chart8 || colors.accent2,
                        ]
                      : ['var(--color-accent)']
                    return (
                      <section
                        data-print-section="day_line"
                        className="rounded-xl border p-3.5 space-y-2"
                        style={{ backgroundColor: colors.bg, borderColor: colors.line }}
                      >
                        <h4
                          className="text-[10px] font-extrabold uppercase tracking-wider"
                          style={{ color: colors.accent }}
                        >
                          Day Line
                        </h4>
                        <div className="h-3.5 rounded-full bg-black/10 relative overflow-hidden">
                          {entry.dayLines.map((dl, dlIdx) => {
                            const leftPct = Math.max(0, Math.min(97, (dl.startMinutes / 1440) * 100))
                            const widthPct = Math.max(
                              4,
                              Math.min(100 - leftPct, ((dl.endMinutes - dl.startMinutes) / 1440) * 100)
                            )
                            const fill = palette[(dl.colorIndex ?? dlIdx) % palette.length]
                            return (
                              <div
                                key={`${dl.partId}-${dlIdx}`}
                                title={`${dl.questionLabel} · ${dl.rangeLabel}`}
                                className="absolute top-0.5 bottom-0.5 rounded-full"
                                style={{
                                  left: `${leftPct}%`,
                                  width: `${widthPct}%`,
                                  backgroundColor: fill,
                                }}
                              />
                            )
                          })}
                        </div>
                        <div className="flex flex-wrap gap-x-3 gap-y-1 text-[10px] font-semibold">
                          {entry.dayLines.map((dl, dlIdx) => {
                            const fill = palette[(dl.colorIndex ?? dlIdx) % palette.length]
                            return (
                              <span key={`${dl.partId}-legend-${dlIdx}`} className="inline-flex items-center gap-1">
                                <span
                                  className="w-2 h-2 rounded-full shrink-0"
                                  style={{ backgroundColor: fill }}
                                />
                                <span>{dl.questionLabel}</span>
                                <span style={{ color: colors.inkSoft }}>({dl.rangeLabel})</span>
                              </span>
                            )
                          })}
                        </div>
                      </section>
                    )
                  })()}

                  {/* 3. Reading View Form Sections */}
                  {entry.sections.map((sec) => (
                    <section
                      key={sec.id}
                      data-print-section="form_section"
                      className="rounded-xl border p-3.5 space-y-2.5"
                      style={{ backgroundColor: colors.bg, borderColor: colors.line }}
                    >
                      <h4
                        className="text-[10px] font-extrabold uppercase tracking-wider"
                        style={{ color: colors.accent }}
                      >
                        {sec.name}
                      </h4>
                      <div className="space-y-2.5">
                        {sec.questions.map((q, qIdx) => (
                          <div
                            key={`${q.prompt}-${qIdx}`}
                            className="space-y-1 pt-2 first:pt-0 border-t first:border-t-0"
                            style={{ borderColor: colors.line }}
                          >
                            <p className="text-xs font-bold">{q.prompt}</p>
                            {q.sessions.map((sess, sIdx) => (
                              <div key={sess.instance} className="space-y-1">
                                {q.sessions.length > 1 && (
                                  <span
                                    className="text-[10px] font-semibold block"
                                    style={{ color: colors.inkSoft }}
                                  >
                                    Session {sIdx + 1}
                                  </span>
                                )}
                                {sess.parts.map((part, pIdx) => (
                                  <div
                                    key={`${part.label}-${pIdx}`}
                                    className={`text-xs flex ${
                                      part.isLong ? 'flex-col gap-0.5' : 'justify-between gap-3'
                                    }`}
                                  >
                                    <span style={{ color: colors.inkSoft }}>{part.label}</span>
                                    <span className="font-semibold">{part.valueText}</span>
                                  </div>
                                ))}
                                {sess.subQuestions.map((sq, sqIdx) => (
                                  <div
                                    key={`${sq.prompt}-${sqIdx}`}
                                    className="pl-2.5 border-l-2 space-y-0.5 mt-1"
                                    style={{ borderColor: colors.line }}
                                  >
                                    <p className="text-[11px] font-bold">{sq.prompt}</p>
                                    {sq.parts.map((sp, spIdx) => (
                                      <div
                                        key={`${sp.label}-${spIdx}`}
                                        className={`text-[11px] flex ${
                                          sp.isLong ? 'flex-col gap-0.5' : 'justify-between gap-3'
                                        }`}
                                      >
                                        <span style={{ color: colors.inkSoft }}>{sp.label}</span>
                                        <span className="font-semibold">{sp.valueText}</span>
                                      </div>
                                    ))}
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        ))}
                      </div>
                    </section>
                  ))}

                  {/* 4. QOTD at the very end if answered */}
                  {entry.qotd && (
                    <section
                      data-print-section="qotd"
                      className="rounded-xl border-2 p-3.5 space-y-1"
                      style={{ backgroundColor: colors.surface, borderColor: colors.accent }}
                    >
                      <h4
                        className="text-[10px] font-extrabold uppercase tracking-wider"
                        style={{ color: colors.accent }}
                      >
                        Question of the Day
                      </h4>
                      <p className="text-xs font-bold">{entry.qotd.promptText}</p>
                      <p className="text-xs leading-relaxed whitespace-pre-wrap">{entry.qotd.answer}</p>
                    </section>
                  )}
                </article>
              ))
            )}
          </div>
        )}
      </div>
    </div>
  )

  return typeof document !== 'undefined' ? createPortal(modalContent, document.body) : modalContent
}
