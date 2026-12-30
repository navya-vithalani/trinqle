import React, { useMemo, useState } from 'react'
import { Check, ImagePlus, Search, Trash2, X } from 'lucide-react'
import type {
  BookPick,
  Chapter,
  ChapterPhoto,
  Day,
  Insight,
  Item,
  Jar,
  Library,
  MediaRecord,
  SavedChart,
  Span,
  Trinket,
  Entry,
} from '../../data/types'
import { ChapterRepository } from '../../data/repositories/ChapterRepository'
import { BookPickRepository } from '../../data/repositories/ChartAndPickRepositories'
import { BOOK_PICK_MAX } from '../../core/bookTypes'
import { toggleV4BookPick } from '../../core/bookV4'
import { DAY_RATING_LABELS, getColorSwatch } from '../../core/colors'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { getEntryDisplayLabel } from '../../core/entryDisplay'
import { compressPhoto } from '../../core/photoCompression'
import { formatDateForUser } from '../../core/settings'
import { useBackLayer } from '../hooks/useBackLayer'

export type V4StorybookPickerKind =
  | 'moments'
  | 'photos'
  | 'tagged_passages'
  | 'days'
  | 'charts'
  | 'insights'

interface StorybookPickModalProps {
  isOpen: boolean
  kind: V4StorybookPickerKind
  chapter: Chapter
  entries: Entry[]
  spans: Span[]
  days: Day[]
  insights: Insight[]
  savedCharts: SavedChart[]
  picks: BookPick[]
  chapterPhotos: ChapterPhoto[]
  mediaRecords: MediaRecord[]
  jarsById: Map<string, Jar>
  trinketsById: Map<string, Trinket>
  itemsById: Map<string, Item>
  librariesById: Map<string, Library>
  onPicksChanged: () => Promise<void>
  onPhotosChanged: () => Promise<void>
  onClose: () => void
}

const TITLES: Record<V4StorybookPickerKind, string> = {
  moments: 'Choose moments & nested entries',
  photos: 'Choose photos & video stills',
  tagged_passages: 'Choose tagged passages',
  days: 'Choose days & highlights',
  charts: 'Choose charts',
  insights: 'Choose insights',
}

export const StorybookPickModal: React.FC<StorybookPickModalProps> = ({
  isOpen,
  kind,
  chapter,
  entries,
  spans,
  days,
  insights,
  savedCharts,
  picks,
  chapterPhotos,
  mediaRecords,
  jarsById,
  trinketsById,
  itemsById,
  librariesById,
  onPicksChanged,
  onPhotosChanged,
  onClose,
}) => {
  useBackLayer(isOpen, onClose, { scrollLock: true })

  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const qLower = query.trim().toLowerCase()
  const entriesById = useMemo(() => new Map(entries.map((e) => [e.id, e])), [entries])

  const selectedRefs = useMemo(() => {
    const typeMap: Record<V4StorybookPickerKind, string> = {
      moments: 'moment',
      photos: 'photo',
      tagged_passages: 'tagged_passage',
      days: 'day',
      charts: 'chart',
      insights: 'insight',
    }
    const targetType = typeMap[kind]
    return new Set(
      picks
        .filter((p) => !p.deletedAt && p.type === targetType)
        .map((p) => JSON.stringify(p.ref))
    )
  }, [picks, kind])

  if (!isOpen) return null

  const runToggle = async (
    type: 'moment' | 'photo' | 'tagged_passage' | 'day' | 'chart' | 'insight',
    ref: unknown,
    max?: number
  ) => {
    setBusy(true)
    setErrorMsg(null)
    try {
      const res = await toggleV4BookPick({ chapterId: chapter.id, type, ref, max })
      if (res.limitReached) {
        setErrorMsg(`Limit of ${max} selections reached for this section.`)
        return
      }
      await onPicksChanged()
    } finally {
      setBusy(false)
    }
  }

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return
    setBusy(true)
    setErrorMsg(null)
    try {
      const chRepo = new ChapterRepository()
      for (const file of Array.from(files)) {
        const compressed = await compressPhoto(file, 1200, 0.82)
        const photoRow = await chRepo.addChapterPhoto({
          chapterId: chapter.id,
          blob: compressed.blob,
          isCover: false,
        })
        await toggleV4BookPick({
          chapterId: chapter.id,
          type: 'photo',
          ref: photoRow.id,
          max: BOOK_PICK_MAX.photo,
        })
      }
      await onPhotosChanged()
      await onPicksChanged()
    } catch {
      setErrorMsg('Unable to add photo.')
    } finally {
      setBusy(false)
      e.target.value = ''
    }
  }

  const removeChapterPhoto = async (photo: ChapterPhoto) => {
    setBusy(true)
    try {
      await new ChapterRepository().removeChapterPhoto(photo.id)
      const match = picks.find((p) => !p.deletedAt && p.type === 'photo' && p.ref === photo.id)
      if (match) {
        await new BookPickRepository().removePick(match.id)
      }
      await onPhotosChanged()
      await onPicksChanged()
    } finally {
      setBusy(false)
    }
  }

  const momentEntries = entries
    .filter((e) => !e.deletedAt)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    .filter((e) => {
      if (!qLower) return true
      const tr = trinketsById.get(e.trinketId)
      const lbl = getEntryDisplayLabel(e, tr, itemsById)
      return `${lbl} ${tr?.title ?? ''} ${e.date}`.toLowerCase().includes(qLower)
    })

  const filteredSpans = spans
    .filter((s) => !s.deletedAt && !s.rejected)
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter((s) => {
      if (!qLower) return true
      const item = itemsById.get(s.itemId)
      return `${s.quote} ${item?.name ?? ''} ${s.date}`.toLowerCase().includes(qLower)
    })

  const filteredDays = days
    .filter((d) => !d.deletedAt)
    .sort((a, b) => b.date.localeCompare(a.date))
    .filter((d) =>
      !qLower
        ? true
        : `${d.title ?? ''} ${d.highlight ?? ''} ${d.date}`.toLowerCase().includes(qLower)
    )

  const filteredCharts = savedCharts
    .filter((c) => !c.deletedAt)
    .filter((c) => !qLower || (c.title || '').toLowerCase().includes(qLower))

  const filteredInsights = insights
    .filter((ins) => !ins.deletedAt && ins.status !== 'discarded')
    .filter((ins) => {
      if (!qLower) return true
      const pl = ins.payload as { headline?: unknown }
      return String(pl.headline ?? '').toLowerCase().includes(qLower)
    })

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--color-ink)]/60 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={TITLES[kind]}
        className="w-full max-w-md max-h-[88vh] bg-[var(--color-surface)] border-t-2 sm:border-2 border-[var(--color-line)] rounded-t-3xl sm:rounded-[var(--radius-l)] shadow-2xl flex flex-col overflow-hidden"
      >
        <header className="px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-[var(--color-ink)]">{TITLES[kind]}</h3>
            <p className="text-[11px] font-semibold text-[var(--color-accent)]">
              {selectedRefs.size} selected
            </p>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label={getIconAriaLabel('modal_close')}
            className="p-1.5 rounded-full hover:bg-[var(--color-line)]/40 text-[var(--color-ink-soft)]"
          >
            <X size={16} />
          </button>
        </header>

        {kind !== 'photos' && (
          <div className="px-4 pt-3">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)]">
              <Search size={14} className="text-[var(--color-ink-soft)] shrink-0" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search..."
                className="flex-1 bg-transparent text-xs text-[var(--color-ink)] focus:outline-none"
              />
            </div>
          </div>
        )}

        {errorMsg && (
          <p className="px-4 pt-2 text-[11px] font-bold text-[var(--color-warn)]">{errorMsg}</p>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {kind === 'moments' &&
            (momentEntries.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-soft)]">No moments recorded yet.</p>
            ) : (
              momentEntries.map((entry) => {
                const selected = selectedRefs.has(JSON.stringify(entry.id))
                const tr = trinketsById.get(entry.trinketId)
                const jar = tr ? jarsById.get(tr.jarId) : undefined
                const parent = entry.parentEntryId ? entriesById.get(entry.parentEntryId) : undefined
                const parentTr = parent ? trinketsById.get(parent.trinketId) : undefined
                const displayLbl = getEntryDisplayLabel(entry, tr, itemsById)
                return (
                  <button
                    key={entry.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void runToggle('moment', entry.id, 18)}
                    className={`w-full text-left p-3 rounded-xl border-2 flex items-start justify-between gap-2 ${
                      selected
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/8'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[10px] font-bold text-[var(--color-ink-soft)]">
                        {formatDateForUser(entry.date, { includeYear: false })} · {jar?.title || 'Journal'}
                        {parentTr ? ` · inside ${parentTr.title}` : ''}
                      </p>
                      <p className="text-xs font-bold text-[var(--color-ink)] break-words">
                        {tr?.title || 'Moment'}
                        {displayLbl && displayLbl !== tr?.title ? ` — ${displayLbl}` : ''}
                      </p>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                          : 'border-[var(--color-line)]'
                      }`}
                    >
                      {selected && <Check size={12} />}
                    </span>
                  </button>
                )
              })
            ))}

          {kind === 'tagged_passages' &&
            (filteredSpans.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-soft)]">No tagged passages yet.</p>
            ) : (
              filteredSpans.map((sp) => {
                const selected = selectedRefs.has(JSON.stringify(sp.id))
                const item = itemsById.get(sp.itemId)
                const lib = item ? librariesById.get(item.libraryId) : undefined
                return (
                  <button
                    key={sp.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void runToggle('tagged_passage', sp.id, 15)}
                    className={`w-full text-left p-3 rounded-xl border-2 flex items-start justify-between gap-2 ${
                      selected
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/8'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[10px] font-bold text-[var(--color-ink-soft)]">
                        {formatDateForUser(sp.date, { includeYear: false })} · {item?.name || 'Tag'}
                      </p>
                      <p
                        className="text-xs font-semibold text-[var(--color-ink)] break-words"
                        style={{
                          textDecorationLine: 'underline',
                          textDecorationStyle: lib?.underline ?? 'solid',
                          textDecorationColor:
                            getColorSwatch(lib?.color)?.hex ?? 'var(--color-accent)',
                          textDecorationThickness: '2px',
                        }}
                      >
                        {sp.quote}
                      </p>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                          : 'border-[var(--color-line)]'
                      }`}
                    >
                      {selected && <Check size={12} />}
                    </span>
                  </button>
                )
              })
            ))}

          {kind === 'days' &&
            (filteredDays.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-soft)]">No recorded days in this chapter.</p>
            ) : (
              filteredDays.map((d) => {
                const selected = selectedRefs.has(JSON.stringify(d.date))
                return (
                  <button
                    key={d.date}
                    type="button"
                    disabled={busy}
                    onClick={() => void runToggle('day', d.date, BOOK_PICK_MAX.highlight)}
                    className={`w-full text-left p-3 rounded-xl border-2 flex items-start justify-between gap-2 ${
                      selected
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/8'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-[11px] font-bold text-[var(--color-ink)]">
                        {formatDateForUser(d.date, { includeYear: false })}
                        {d.title ? ` · ${d.title}` : ''}
                        {d.dayRating ? ` · ${DAY_RATING_LABELS[d.dayRating]}` : ''}
                      </p>
                      {d.highlight && (
                        <p className="text-xs text-[var(--color-ink-soft)] line-clamp-2">
                          {d.highlight}
                        </p>
                      )}
                    </div>
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                          : 'border-[var(--color-line)]'
                      }`}
                    >
                      {selected && <Check size={12} />}
                    </span>
                  </button>
                )
              })
            ))}

          {kind === 'charts' &&
            (filteredCharts.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-soft)]">
                Star or pin charts in the Dashboard or Explore to include them here.
              </p>
            ) : (
              filteredCharts.map((c) => {
                const specRef = { id: c.id, title: c.title || 'Chart', ...c.spec }
                const selected = selectedRefs.has(JSON.stringify(specRef))
                return (
                  <button
                    key={c.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void runToggle('chart', specRef, BOOK_PICK_MAX.chart)}
                    className={`w-full text-left p-3 rounded-xl border-2 flex items-center justify-between gap-2 ${
                      selected
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/8'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                    }`}
                  >
                    <span className="text-xs font-bold text-[var(--color-ink)]">
                      {c.title || 'Saved Chart'}
                    </span>
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                          : 'border-[var(--color-line)]'
                      }`}
                    >
                      {selected && <Check size={12} />}
                    </span>
                  </button>
                )
              })
            ))}

          {kind === 'insights' &&
            (filteredInsights.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-soft)]">No noticed insights yet.</p>
            ) : (
              filteredInsights.map((ins) => {
                const selected = selectedRefs.has(JSON.stringify(ins.id))
                const pl = ins.payload as { headline?: unknown; facts?: unknown[] }
                return (
                  <button
                    key={ins.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void runToggle('insight', ins.id, BOOK_PICK_MAX.insight)}
                    className={`w-full text-left p-3 rounded-xl border-2 flex items-start justify-between gap-2 ${
                      selected
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/8'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                    }`}
                  >
                    <div className="min-w-0 space-y-0.5">
                      <p className="text-xs font-bold text-[var(--color-ink)]">
                        {String(pl.headline ?? ins.kind)}
                      </p>
                      {Array.isArray(pl.facts) && pl.facts[0] ? (
                        <p className="text-[11px] text-[var(--color-ink-soft)] line-clamp-2">
                          {String(pl.facts[0])}
                        </p>
                      ) : null}
                    </div>
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                          : 'border-[var(--color-line)]'
                      }`}
                    >
                      {selected && <Check size={12} />}
                    </span>
                  </button>
                )
              })
            ))}

          {kind === 'photos' && (
            <div className="space-y-3">
              <label className="w-full py-2.5 px-3 rounded-xl border border-dashed border-[var(--color-accent)] bg-[var(--color-accent)]/8 text-xs font-bold text-[var(--color-accent)] flex items-center justify-center gap-2 cursor-pointer">
                <ImagePlus size={15} />
                <span>Add chapter photos</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  onChange={(e) => void handlePhotoUpload(e)}
                  className="hidden"
                />
              </label>

              {chapterPhotos
                .filter((p) => !p.isCover)
                .map((photo) => {
                  const selected = selectedRefs.has(JSON.stringify(photo.id))
                  return (
                    <div
                      key={photo.id}
                      className={`p-2.5 rounded-xl border-2 flex items-center justify-between gap-2 ${
                        selected
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/8'
                          : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                      }`}
                    >
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void runToggle('photo', photo.id, BOOK_PICK_MAX.photo)}
                        className="flex-1 text-left flex items-center gap-2 text-xs font-bold text-[var(--color-ink)]"
                      >
                        <span
                          className={`w-4 h-4 rounded border flex items-center justify-center shrink-0 ${
                            selected
                              ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                              : 'border-[var(--color-line)]'
                          }`}
                        >
                          {selected && <Check size={10} />}
                        </span>
                        <span className="truncate">{photo.caption || `Photo #${photo.order}`}</span>
                      </button>
                      <button
                        type="button"
                        data-icon-id="builder_remove_page"
                        aria-label="Remove photo"
                        onClick={() => void removeChapterPhoto(photo)}
                        className="p-1 text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  )
                })}

              {mediaRecords.map((med) => {
                const selected = selectedRefs.has(JSON.stringify(med.id))
                return (
                  <button
                    key={med.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void runToggle('photo', med.id, BOOK_PICK_MAX.photo)}
                    className={`w-full text-left p-2.5 rounded-xl border-2 flex items-center justify-between gap-2 ${
                      selected
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/8'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                    }`}
                  >
                    <span className="text-xs font-bold text-[var(--color-ink)] truncate">
                      {med.kind === 'video' ? 'Video still' : 'Captured photo'}
                      {med.caption ? ` · ${med.caption}` : ''}
                    </span>
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                          : 'border-[var(--color-line)]'
                      }`}
                    >
                      {selected && <Check size={12} />}
                    </span>
                  </button>
                )
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
