import React, { useCallback, useEffect, useState } from 'react'
import { AlertCircle, BookMarked, Trash2, X } from 'lucide-react'
import {
  BOOK_PICK_MAX,
  getChartSpecDisplayTitle,
} from '../../core/book'
import { formatDateForUser } from '../../core/settings'
import { getIconAriaLabel } from '../../core/iconRegistry'
import {
  BookPickRepository,
  ChapterRepository,
  DayRepository,
  InsightRepository,
  QotdRepository,
} from '../../data/repositories'
import type { BookPickType, SavedChartSpec } from '../../data/types'
import { useBackLayer } from '../hooks/useBackLayer'

export interface ReplaceableBookItem {
  id: string
  label: string
  sublabel?: string
}

interface ReplaceBookPickModalProps {
  isOpen: boolean
  chapterId: string
  pickType: BookPickType | 'reflection'
  incomingLabel: string
  onRemoved?: () => void
  onAddIncoming: () => Promise<void>
  onClose: () => void
}

const TYPE_TITLES: Record<BookPickType | 'reflection', string> = {
  highlight: 'Highlights',
  qotd: 'Questions of the Day',
  insight: 'Noticed Patterns',
  chart: 'Charts',
  photo: 'Photos',
  reflection: 'Reflections',
}

export const ReplaceBookPickModal: React.FC<ReplaceBookPickModalProps> = ({
  isOpen,
  chapterId,
  pickType,
  incomingLabel,
  onRemoved,
  onAddIncoming,
  onClose,
}) => {
  const [items, setItems] = useState<ReplaceableBookItem[]>([])
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  useBackLayer(isOpen, onClose, { scrollLock: true })

  const max = BOOK_PICK_MAX[pickType]
  const loadExisting = useCallback(async () => {
    if (!isOpen || !chapterId) return
    setLoading(true)
    try {
      const chapterRepo = new ChapterRepository()
      if (pickType === 'reflection') {
        const refs = await chapterRepo.getReflections(chapterId)
        setItems(
          refs.blocks.map((block) => ({
            id: block.id,
            label: block.title || 'Reflection',
            sublabel: block.source?.date ? formatDateForUser(block.source.date) : undefined,
          }))
        )
        return
      }

      const pickRepo = new BookPickRepository()
      const picks = (await pickRepo.getByChapter(chapterId)).filter(
        (p) => !p.deletedAt && p.type === pickType
      )

      if (pickType === 'highlight') {
        const dayRepo = new DayRepository()
        const days = await dayRepo.getAllDays()
        const byDate = new Map(days.map((d) => [d.date, d]))
        setItems(
          picks.map((pick) => {
            const d = byDate.get(String(pick.ref))
            return {
              id: pick.id,
              label: d?.title || formatDateForUser(String(pick.ref)),
              sublabel: d?.highlights || formatDateForUser(String(pick.ref)),
            }
          })
        )
      } else if (pickType === 'qotd') {
        const entries = await new QotdRepository().getAll()
        const byId = new Map(entries.map((q) => [q.id, q]))
        setItems(
          picks.map((pick) => {
            const entry = byId.get(String(pick.ref))
            return {
              id: pick.id,
              label: entry?.promptText || 'Question of the Day',
              sublabel: entry?.date ? formatDateForUser(entry.date) : undefined,
            }
          })
        )
      } else if (pickType === 'insight') {
        const insightRepo = new InsightRepository()
        const runs = await insightRepo.getAllRuns()
        const insights = runs[0] ? await insightRepo.getInsightsForRun(runs[0].id) : []
        const byId = new Map(insights.map((ins) => [ins.id, ins]))
        setItems(
          picks.map((pick) => {
            const ins = byId.get(String(pick.ref))
            return {
              id: pick.id,
              label: ins?.payload.headline || 'Noticed pattern',
              sublabel: ins?.payload.facts[0],
            }
          })
        )
      } else if (pickType === 'chart') {
        setItems(
          picks.map((pick) => ({
            id: pick.id,
            label:
              typeof pick.ref === 'string'
                ? pick.ref
                : getChartSpecDisplayTitle(pick.ref as SavedChartSpec),
          }))
        )
      } else {
        const photos = await chapterRepo.getChapterPhotos(chapterId)
        const byId = new Map(photos.map((photo) => [photo.id, photo]))
        setItems(
          picks.map((pick) => {
            const photo = byId.get(String(pick.ref))
            return {
              id: pick.id,
              label: photo?.caption || 'Chapter photo',
            }
          })
        )
      }
    } finally {
      setLoading(false)
    }
  }, [chapterId, isOpen, pickType])

  useEffect(() => {
    void loadExisting()
  }, [loadExisting])

  if (!isOpen) return null

  const hasRoom = items.length < max

  const handleRemove = async (id: string) => {
    setBusy(true)
    try {
      if (pickType === 'reflection') {
        const chapterRepo = new ChapterRepository()
        const existing = await chapterRepo.getReflections(chapterId)
        await chapterRepo.saveReflections(
          chapterId,
          existing.blocks.filter((b) => b.id !== id)
        )
      } else {
        await new BookPickRepository().removePick(id)
      }
      setItems((prev) => prev.filter((item) => item.id !== id))
      onRemoved?.()
    } finally {
      setBusy(false)
    }
  }

  const handleConfirm = async () => {
    if (!hasRoom || busy) return
    setBusy(true)
    try {
      await onAddIncoming()
      onClose()
    } finally {
      setBusy(false)
    }
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="alertdialog"
        aria-modal="true"
        aria-label={`${TYPE_TITLES[pickType]} limit reached (max ${max})`}
        className="w-full max-w-[440px] bg-[var(--color-surface)] border-t-2 sm:border-2 border-[var(--color-warn)]/60 rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[85vh] flex flex-col shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="space-y-1">
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-warn)] flex items-center gap-1">
              <AlertCircle size={12} /> {TYPE_TITLES[pickType]} Limit ({items.length} / {max})
            </span>
            <h3 className="text-base font-extrabold text-[var(--color-ink)]">
              This page is full
            </h3>
            <p className="text-xs text-[var(--color-ink-soft)]">
              {hasRoom ? (
                <>
                  Space cleared! You can now add{' '}
                  <span className="font-bold text-[var(--color-ink)]">{incomingLabel}</span>.
                </>
              ) : (
                <>
                  Up to {max} items fit in {TYPE_TITLES[pickType]}. Remove one below to add{' '}
                  <span className="font-bold text-[var(--color-ink)]">{incomingLabel}</span>.
                </>
              )}
            </p>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label={getIconAriaLabel('modal_close', { subject: 'page limit popup' })}
            className="p-1.5 rounded-full hover:bg-[var(--color-bg)] text-[var(--color-ink-soft)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {loading ? (
            <p className="text-xs text-[var(--color-ink-soft)]">Loading current items...</p>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="w-full p-3 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-line)] flex items-center justify-between gap-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="text-xs font-bold text-[var(--color-ink)] break-words">
                    {item.label}
                  </div>
                  {item.sublabel && (
                    <div className="text-[10px] text-[var(--color-ink-soft)] line-clamp-1">
                      {item.sublabel}
                    </div>
                  )}
                </div>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleRemove(item.id)}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-[var(--color-danger)]/12 text-[var(--color-danger)] hover:bg-[var(--color-danger)]/20 text-[11px] font-bold shrink-0 transition-colors disabled:opacity-40"
                >
                  <Trash2 size={12} /> Remove
                </button>
              </div>
            ))
          )}
        </div>

        <div className="flex gap-2">
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)]"
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={!hasRoom || busy}
            onClick={() => void handleConfirm()}
            className="flex-1 py-2.5 rounded-2xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold flex items-center justify-center gap-1.5 disabled:opacity-40"
          >
            <BookMarked size={13} />
            <span>{pickType === 'reflection' ? 'Add to reflections' : 'Add to book'}</span>
          </button>
        </div>
      </div>
    </div>
  )
}
