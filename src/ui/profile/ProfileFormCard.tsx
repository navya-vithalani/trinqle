import React, { useState } from 'react'
import { FileText, Sliders, Eye, X, ChevronRight } from 'lucide-react'
import type { Day } from '../../data/types'
import { formatDateForUser } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'

interface ProfileFormCardProps {
  openChapterDays: Day[]
  onOpenEditor: () => void
  onInspectDate?: (date: string) => void
}

export const ProfileFormCard: React.FC<ProfileFormCardProps> = ({
  openChapterDays,
  onOpenEditor,
  onInspectDate,
}) => {
  const [isBrowseModalOpen, setIsBrowseModalOpen] = useState(false)
  useBackLayer(isBrowseModalOpen, () => setIsBrowseModalOpen(false), { scrollLock: true })

  return (
    <>
      <div className="sticker-card p-4 space-y-3">
        <div className="flex items-center space-x-2 pb-1 border-b border-[var(--color-line)]">
          <FileText size={18} className="text-[var(--color-accent)]" />
          <h2 className="text-base font-bold text-[var(--color-ink)]">Your Form</h2>
        </div>
        <p className="text-xs text-[var(--color-ink-soft)]">
          Customize sections and parts in the Form Editor, or browse submitted entries in your active chapter.
        </p>

        <div className="grid grid-cols-2 gap-2 pt-1">
          <button
            type="button"
            onClick={onOpenEditor}
            className="flex flex-col items-center justify-center p-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] active:scale-95 transition-all text-center space-y-1"
          >
            <Sliders size={18} className="text-[var(--color-accent)]" />
            <span className="text-xs font-bold text-[var(--color-ink)]">Form Editor</span>
            <span className="text-[9px] text-[var(--color-ink-soft)]">
              Customize questions & parts
            </span>
          </button>

          <button
            type="button"
            onClick={() => setIsBrowseModalOpen(true)}
            className="flex flex-col items-center justify-center p-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] hover:border-[var(--color-accent)] active:scale-95 transition-all text-center space-y-1"
          >
            <Eye size={18} className="text-[var(--color-accent2)]" />
            <span className="text-xs font-bold text-[var(--color-ink)]">Browse Chapter Forms</span>
            <span className="text-[9px] text-[var(--color-ink-soft)]">
              {openChapterDays.length} submitted entries
            </span>
          </button>
        </div>
      </div>

      {isBrowseModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="bg-[var(--color-surface)] w-full max-w-sm rounded-[var(--radius-l)] border-2 border-[var(--color-line)] shadow-2xl p-4 space-y-4 max-h-[85vh] flex flex-col">
            <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-2.5">
              <div className="flex items-center space-x-2">
                <FileText size={16} className="text-[var(--color-accent)]" />
                <h3 className="font-bold text-sm text-[var(--color-ink)]">
                  Browse Current Chapter Forms
                </h3>
              </div>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label="Close browse modal"
                onClick={() => setIsBrowseModalOpen(false)}
                className="p-1 rounded-full text-[var(--color-ink-soft)] hover:bg-[var(--color-line)]/50 active:scale-90"
              >
                <X size={16} />
              </button>
            </div>

            <p className="text-xs text-[var(--color-ink-soft)]">
              Showing submitted entries from the active open chapter. Tap any entry to read it.
            </p>

            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {openChapterDays.length === 0 ? (
                <div className="p-6 text-center text-xs text-[var(--color-ink-soft)] border-2 border-dashed border-[var(--color-line)] rounded-[var(--radius-m)]">
                  No forms submitted in the current chapter yet.
                </div>
              ) : (
                openChapterDays
                  .slice()
                  .sort((a, b) => b.date.localeCompare(a.date))
                  .map((d) => (
                    <button
                      key={d.date}
                      type="button"
                      onClick={() => {
                        setIsBrowseModalOpen(false)
                        onInspectDate?.(d.date)
                      }}
                      className="w-full p-2.5 rounded-[var(--radius-m)] bg-[var(--color-bg)] border border-[var(--color-line)] flex items-center justify-between gap-2 text-left hover:border-[var(--color-accent)] active:scale-95 transition-all"
                    >
                      <div className="min-w-0 flex-1">
                        <span className="font-bold text-xs text-[var(--color-ink)] block break-words">
                          {formatDateForUser(d.date)}
                        </span>
                        <span className="text-[11px] text-[var(--color-ink-soft)] block break-words">
                          {d.title || d.highlights || 'No headline recorded'}
                        </span>
                      </div>
                      <div className="flex items-center space-x-2 shrink-0">
                        {d.editedAt && (
                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-[var(--color-accent2)]/20 text-[var(--color-accent2)] font-bold">
                            Edited
                          </span>
                        )}
                        <ChevronRight size={14} className="text-[var(--color-ink-soft)]" />
                      </div>
                    </button>
                  ))
              )}
            </div>

            <button
              type="button"
              onClick={() => setIsBrowseModalOpen(false)}
              className="w-full py-2 rounded-[var(--radius-pill)] bg-[var(--color-ink)] text-[var(--color-on-ink,white)] font-bold text-xs active:scale-95"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </>
  )
}
