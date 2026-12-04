import React, { useState } from 'react'
import { ArrowLeft, BookOpen, ChevronDown, List, Pencil } from 'lucide-react'
import { formatDateForUser, type DateFormatPreset } from '../../core/settings'
import { useReadingDay } from './useReadingDay'
import { ReadingHeader } from './ReadingHeader'
import { ReadingPartValue } from './ReadingPartValue'

interface ReadingViewProps {
  date: string
  todayLogicalDate: string
  lockedClosed?: boolean
  timeFormat: '12h' | '24h'
  dateFormat: DateFormatPreset
  reloadTick: number
  onBack: () => void
  onEdit: (date: string, chapterId: string) => void
}

export const ReadingView: React.FC<ReadingViewProps> = ({
  date,
  todayLogicalDate,
  lockedClosed = false,
  timeFormat,
  dateFormat,
  reloadTick,
  onBack,
  onEdit,
}) => {
  const {
    loading,
    day,
    chapter,
    canEdit,
    isClosedChapter,
    sections,
    itemsById,
    customStickers,
  } = useReadingDay(date, todayLogicalDate, lockedClosed, reloadTick)

  const [tocOpen, setTocOpen] = useState(false)
  const formattedDate = formatDateForUser(date, { preset: dateFormat })
  const hasContent = Boolean(day) || sections.length > 0

  const handleScrollToSection = (sectionId: string) => {
    setTocOpen(false)
    const el = document.getElementById(`reading-sec-${sectionId}`)
    el?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div className="min-h-screen bg-[var(--color-bg)] flex flex-col">
      {/* Top Bar: Back | Date | Edit (only for open chapter) */}
      <header className="sticky top-0 z-20 bg-[var(--color-surface)]/95 backdrop-blur-md border-b-2 border-[var(--color-line)] px-4 py-3 pt-[calc(0.75rem+env(safe-area-inset-top))] flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--color-ink)] hover:text-[var(--color-accent)] active:scale-95 shrink-0"
        >
          <ArrowLeft size={18} />
          <span>Back</span>
        </button>

        <div className="text-center min-w-0">
          <span
            className="text-sm font-bold text-[var(--color-ink)] block break-words"
            title={formattedDate}
          >
            {formattedDate}
          </span>
          {isClosedChapter && (
            <span className="text-[10px] font-medium text-[var(--color-ink-soft)] block">
              Closed chapter
            </span>
          )}
        </div>

        <div className="min-w-[60px] flex justify-end shrink-0">
          {!loading && canEdit && chapter && (
            <button
              type="button"
              onClick={() => onEdit(date, chapter.id)}
              className="inline-flex items-center gap-1 px-3 py-1 rounded-[var(--radius-pill)] bg-[var(--color-surface)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-accent)] hover:border-[var(--color-accent)] active:scale-95 shadow-xs"
            >
              <Pencil size={12} />
              <span>Edit</span>
            </button>
          )}
        </div>
      </header>

      {/* Single Calm Scrolling Journal Column */}
      <main className="flex-1 px-4 py-6 max-w-prose w-full mx-auto space-y-6 pb-12">
        {loading ? (
          <div className="py-16 text-center text-sm text-[var(--color-ink-soft)]">
            Opening entry...
          </div>
        ) : !hasContent ? (
          <div className="sticker-card p-8 text-center space-y-3">
            <div className="w-12 h-12 mx-auto rounded-full bg-[var(--color-bg)] border border-[var(--color-line)] flex items-center justify-center text-[var(--color-ink-soft)]">
              <BookOpen size={20} />
            </div>
            <div className="space-y-1">
              <p className="text-base font-semibold text-[var(--color-ink)]">
                No journal entry for {formattedDate}
              </p>
              <p className="text-sm text-[var(--color-ink-soft)]">
                Nothing was saved on this day.
              </p>
            </div>
            {canEdit && chapter && (
              <button
                type="button"
                onClick={() => onEdit(date, chapter.id)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold active:scale-95"
              >
                <Pencil size={13} />
                <span>Fill this day</span>
              </button>
            )}
          </div>
        ) : (
          <>
            <ReadingHeader
              day={day}
              itemsById={itemsById}
              customStickers={customStickers}
              canPickForBook={!isClosedChapter}
            />

            {sections.length > 1 && (
              <nav
                aria-label="Entry sections"
                className="rounded-[var(--radius-m)] bg-[var(--color-surface)] border border-[var(--color-line)] overflow-hidden"
              >
                <button
                  type="button"
                  aria-expanded={tocOpen}
                  onClick={() => setTocOpen((o) => !o)}
                  className="w-full px-3.5 py-2.5 flex items-center justify-between text-xs font-semibold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                >
                  <span className="inline-flex items-center gap-2">
                    <List size={14} className="text-[var(--color-accent)]" />
                    <span>Jump to section ({sections.length})</span>
                  </span>
                  <ChevronDown
                    size={15}
                    className={`transition-transform duration-150 ${tocOpen ? 'rotate-180' : ''}`}
                  />
                </button>
                {tocOpen && (
                  <div className="px-3 pb-2.5 pt-1 border-t border-[var(--color-line)]/60 flex flex-col gap-1">
                    {sections.map((section, idx) => (
                      <button
                        key={section.id}
                        type="button"
                        onClick={() => handleScrollToSection(section.id)}
                        className="w-full text-left px-2.5 py-1.5 rounded-[var(--radius-s)] text-xs font-medium text-[var(--color-ink)] hover:bg-[var(--color-bg)] active:scale-[0.99] flex items-center justify-between"
                      >
                        <span>
                          <span className="text-[var(--color-ink-soft)] mr-2">
                            {idx + 1}.
                          </span>
                          {section.name}
                        </span>
                        <span className="text-[11px] text-[var(--color-ink-soft)]">
                          {section.questions.length}
                        </span>
                      </button>
                    ))}
                  </div>
                )}
              </nav>
            )}

            {sections.length > 0 ? (
              <div className="space-y-6">
                {sections.map((section) => (
                  <section
                    key={section.id}
                    id={`reading-sec-${section.id}`}
                    className="space-y-3 scroll-mt-20"
                  >
                    <h2 className="text-xs font-bold uppercase tracking-wider text-[var(--color-ink-soft)] px-1">
                      {section.name}
                    </h2>

                    <div className="space-y-3">
                      {section.questions.map((qBlock) => (
                        <article
                          key={qBlock.question.id}
                          className="rounded-[var(--radius-m)] bg-[var(--color-surface)] border border-[var(--color-line)] p-4 space-y-3 shadow-xs"
                        >
                          <h3 className="text-base font-bold text-[var(--color-ink)]">
                            {qBlock.question.label}
                          </h3>

                          <div className="space-y-3">
                            {qBlock.sessions.map((session, sIdx) => {
                              const showSessionHeading =
                                Boolean(qBlock.question.repeats) && qBlock.sessions.length > 1
                              return (
                                <div
                                  key={session.instance}
                                  className={
                                    showSessionHeading
                                      ? 'pt-2 border-t border-[var(--color-line)]/70 first:border-t-0 first:pt-0 space-y-2'
                                      : 'space-y-2'
                                  }
                                >
                                  {showSessionHeading && (
                                    <div className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-accent)]">
                                      Session {sIdx + 1}
                                    </div>
                                  )}

                                  <div className="divide-y divide-[var(--color-line)]/50">
                                    {session.parts.map(({ part, value }) => (
                                      <ReadingPartValue
                                        key={part.id}
                                        part={part}
                                        value={value}
                                        itemsById={itemsById}
                                        timeFormat={timeFormat}
                                        chapterId={chapter?.id}
                                        date={date}
                                        questionLabel={qBlock.question.label}
                                        canAddToReflections={!isClosedChapter && !lockedClosed}
                                      />
                                    ))}
                                  </div>

                                  {session.subQuestions.length > 0 && (
                                    <div className="mt-2 pl-3 border-l-2 border-[var(--color-accent)]/35 space-y-2.5">
                                      {session.subQuestions.map((subQ) => (
                                        <div key={subQ.question.id} className="space-y-1">
                                          <h4 className="text-sm font-semibold text-[var(--color-ink)]">
                                            {subQ.question.label}
                                          </h4>
                                          <div className="divide-y divide-[var(--color-line)]/40">
                                            {subQ.parts.map(({ part, value }) => (
                                              <ReadingPartValue
                                                key={part.id}
                                                part={part}
                                                value={value}
                                                itemsById={itemsById}
                                                timeFormat={timeFormat}
                                                chapterId={chapter?.id}
                                                date={date}
                                                questionLabel={subQ.question.label}
                                                canAddToReflections={!isClosedChapter && !lockedClosed}
                                              />
                                            ))}
                                          </div>
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              )
                            })}
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>
                ))}
              </div>
            ) : (
              <p className="text-sm text-[var(--color-ink-soft)] text-center py-4">
                No question answers logged for this day.
              </p>
            )}
          </>
        )}
      </main>
    </div>
  )
}
