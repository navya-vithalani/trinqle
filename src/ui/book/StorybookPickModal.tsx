import React, { useMemo, useState } from 'react'
import { Check, ImagePlus, Search, Trash2, X } from 'lucide-react'
import {
  BOOK_PICK_MAX,
  getChartSpecDisplayTitle,
  matchesBookPickRef,
  toggleBookPick,
} from '../../core/book'
import { compressPhoto } from '../../core/photoCompression'
import { DAY_RATING_LABELS } from '../../core/colors'
import { formatDateForUser } from '../../core/settings'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { LIMITS } from '../../core/limits'
import { BookPickRepository, ChapterRepository } from '../../data/repositories'
import type {
  BookPick,
  Chapter,
  ChapterPhoto,
  Day,
  HighlightDisplayPrefs,
  Insight,
  QotdEntry,
  SavedChart,
  SavedChartSpec,
} from '../../data/types'
import { useBackLayer } from '../hooks/useBackLayer'

export type StorybookPickerKind =
  | 'highlights'
  | 'qotd'
  | 'charts'
  | 'insights'
  | 'photos'
  | 'best_worst'

interface StorybookPickModalProps {
  isOpen: boolean
  kind: StorybookPickerKind
  chapter: Chapter
  days: Day[]
  qotdEntries: QotdEntry[]
  insights: Insight[]
  savedCharts: SavedChart[]
  picks: BookPick[]
  photos: ChapterPhoto[]
  onPicksChanged: () => Promise<void>
  onChapterUpdated: (chapter: Chapter) => Promise<void>
  onPhotosChanged: () => Promise<void>
  onClose: () => void
}

const TITLES: Record<StorybookPickerKind, string> = {
  highlights: 'Choose highlights',
  qotd: 'Choose QOTD answers',
  charts: 'Choose charts',
  insights: 'Choose noticed patterns',
  photos: 'Choose photos',
  best_worst: 'Choose best & worst days',
}

export const StorybookPickModal: React.FC<StorybookPickModalProps> = ({
  isOpen,
  kind,
  chapter,
  days,
  qotdEntries,
  insights,
  savedCharts,
  picks,
  photos,
  onPicksChanged,
  onChapterUpdated,
  onPhotosChanged,
  onClose,
}) => {
  const [query, setQuery] = useState('')
  useBackLayer(isOpen, onClose, { scrollLock: true })
  const [busy, setBusy] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)

  const normalizedQuery = query.trim().toLowerCase()

  const activePicks = useMemo(() => picks.filter((p) => !p.deletedAt), [picks])
  const selectedHighlightDates = useMemo(
    () => new Set(activePicks.filter((p) => p.type === 'highlight').map((p) => String(p.ref))),
    [activePicks]
  )
  const selectedQotdIds = useMemo(
    () => new Set(activePicks.filter((p) => p.type === 'qotd').map((p) => String(p.ref))),
    [activePicks]
  )
  const selectedInsightIds = useMemo(
    () => new Set(activePicks.filter((p) => p.type === 'insight').map((p) => String(p.ref))),
    [activePicks]
  )
  const selectedChartPicks = useMemo(
    () => activePicks.filter((p) => p.type === 'chart'),
    [activePicks]
  )
  const selectedPhotoIds = useMemo(
    () => new Set(activePicks.filter((p) => p.type === 'photo').map((p) => String(p.ref))),
    [activePicks]
  )

  if (!isOpen) return null

  const runTogglePick = async (
    type: 'highlight' | 'qotd' | 'insight' | 'chart' | 'photo',
    ref: string | SavedChartSpec
  ) => {
    setBusy(true)
    setErrorMsg(null)
    try {
      const res = await toggleBookPick({ chapterId: chapter.id, type, ref })
      if (res.limitReached) {
        setErrorMsg(`Limit of ${BOOK_PICK_MAX[type]} reached. Deselect one item first.`)
        return
      }
      await onPicksChanged()
    } finally {
      setBusy(false)
    }
  }

  const updateHighlightFlag = async (
    date: string,
    field: keyof HighlightDisplayPrefs,
    value: boolean
  ) => {
    const existing = chapter.highlightDisplay?.[date] || {
      text: true,
      title: true,
      identifier: false,
    }
    const nextPrefs = { ...existing, [field]: value }
    await onChapterUpdated({
      ...chapter,
      highlightDisplay: {
        ...(chapter.highlightDisplay || {}),
        [date]: nextPrefs,
      },
    })
  }

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files
    if (!files || files.length === 0) return
    setBusy(true)
    setErrorMsg(null)
    try {
      const chapterRepo = new ChapterRepository()
      const remaining = Math.max(0, BOOK_PICK_MAX.photo - selectedPhotoIds.size)
      const list = Array.from(files)
      let addedToBook = 0
      for (let i = 0; i < list.length; i++) {
        const compressed = await compressPhoto(list[i])
        const photoRow = await chapterRepo.addChapterPhoto({
          chapterId: chapter.id,
          blob: compressed.blob,
          caption: '',
          isCover: false,
          order: photos.length + i,
        })
        if (addedToBook < remaining) {
          await toggleBookPick({ chapterId: chapter.id, type: 'photo', ref: photoRow.id })
          addedToBook += 1
        }
      }
      await onPhotosChanged()
      await onPicksChanged()
      if (list.length > remaining) {
        setErrorMsg(`Uploaded photos. At most ${BOOK_PICK_MAX.photo} can be picked for the book.`)
      }
    } finally {
      setBusy(false)
      e.target.value = ''
    }
  }

  const updatePhotoCaption = async (photo: ChapterPhoto, caption: string) => {
    await new ChapterRepository().updateChapterPhoto({
      ...photo,
      caption: caption.slice(0, LIMITS.DAY_TITLE),
    })
    await onPhotosChanged()
  }

  const removePhoto = async (photo: ChapterPhoto) => {
    await new ChapterRepository().deleteChapterPhoto(photo.id)
    const matching = activePicks.find(
      (p) => p.type === 'photo' && String(p.ref) === photo.id
    )
    if (matching) {
      await new BookPickRepository().removePick(matching.id)
    }
    await onPhotosChanged()
    await onPicksChanged()
  }

  const countLabel =
    kind === 'highlights'
      ? `${selectedHighlightDates.size} / ${BOOK_PICK_MAX.highlight}`
      : kind === 'qotd'
        ? `${selectedQotdIds.size} / ${BOOK_PICK_MAX.qotd}`
        : kind === 'charts'
          ? `${selectedChartPicks.length} / ${BOOK_PICK_MAX.chart}`
          : kind === 'insights'
            ? `${selectedInsightIds.size} / ${BOOK_PICK_MAX.insight}`
            : kind === 'photos'
              ? `${selectedPhotoIds.size} / ${BOOK_PICK_MAX.photo}`
              : `${(chapter.bestWorstPicks?.best.length || 0) + (chapter.bestWorstPicks?.worst.length || 0)} / 8`

  const highlightDays = days
    .filter((d) => !d.deletedAt && Boolean(d.highlights?.trim()))
    .filter((d) =>
      !normalizedQuery
        ? true
        : `${d.title || ''} ${d.highlights || ''} ${d.date}`.toLowerCase().includes(normalizedQuery)
    )
    .sort((a, b) => b.date.localeCompare(a.date))

  const answeredQotd = qotdEntries
    .filter((q) => !q.deletedAt && Boolean(q.answer?.trim()))
    .filter((q) =>
      !normalizedQuery
        ? true
        : `${q.promptText} ${q.answer || ''} ${q.theme}`.toLowerCase().includes(normalizedQuery)
    )
    .sort((a, b) => b.date.localeCompare(a.date))

  const chartOptions = (() => {
    const entries: Array<{ key: string; title: string; spec: SavedChartSpec }> = savedCharts
      .filter((c) => !c.deletedAt)
      .map((c) => ({
        key: c.id,
        title: c.title || getChartSpecDisplayTitle(c.spec),
        spec: c.spec,
      }))
    for (const pick of selectedChartPicks) {
      if (typeof pick.ref === 'object' && pick.ref !== null) {
        const spec = pick.ref as SavedChartSpec
        if (!entries.some((e) => matchesBookPickRef(e.spec, spec))) {
          entries.push({
            key: pick.id,
            title: getChartSpecDisplayTitle(spec),
            spec,
          })
        }
      }
    }
    return entries.filter((e) =>
      !normalizedQuery ? true : e.title.toLowerCase().includes(normalizedQuery)
    )
  })()

  const activeInsights = insights
    .filter((ins) => !ins.deletedAt && ins.status !== 'discarded')
    .filter((ins) =>
      !normalizedQuery
        ? true
        : `${ins.payload.headline} ${ins.payload.facts.join(' ')}`
            .toLowerCase()
            .includes(normalizedQuery)
    )

  const galleryPhotos = photos.filter((p) => !p.deletedAt && !p.isCover)

  const nonNeutralDays = days
    .filter((d) => !d.deletedAt && d.dayRating !== undefined && d.dayRating !== 3)
    .sort((a, b) => b.date.localeCompare(a.date))
  const bestCandidates = nonNeutralDays.filter((d) => d.dayRating === 5 || d.dayRating === 4)
  const worstCandidates = nonNeutralDays.filter((d) => d.dayRating === 1 || d.dayRating === 2)
  const chosenBest = new Set(chapter.bestWorstPicks?.best || [])
  const chosenWorst = new Set(chapter.bestWorstPicks?.worst || [])

  const toggleBestWorstDay = async (bucket: 'best' | 'worst', date: string) => {
    const currentBest = [...chosenBest]
    const currentWorst = [...chosenWorst]
    const target = bucket === 'best' ? currentBest : currentWorst
    const idx = target.indexOf(date)
    if (idx >= 0) {
      target.splice(idx, 1)
    } else {
      if (target.length >= 4) {
        setErrorMsg(`At most 4 ${bucket} days can be selected.`)
        return
      }
      target.push(date)
    }
    setErrorMsg(null)
    await onChapterUpdated({
      ...chapter,
      bestWorstPicks: { best: currentBest, worst: currentWorst },
    })
  }

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/65 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={TITLES[kind]}
        className="w-full max-w-md max-h-[88vh] bg-[var(--color-surface)] border-t-2 sm:border-2 border-[var(--color-line)] rounded-t-3xl sm:rounded-[var(--radius-l)] shadow-2xl flex flex-col overflow-hidden"
      >
        <div className="px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-extrabold text-[var(--color-ink)]">{TITLES[kind]}</h3>
            <p className="text-[11px] font-semibold text-[var(--color-accent)]">
              {countLabel} selected
            </p>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label={getIconAriaLabel('modal_close', { subject: 'picker' })}
            className="p-1.5 rounded-full hover:bg-[var(--color-line)]/40 text-[var(--color-ink-soft)]"
          >
            <X size={18} />
          </button>
        </div>

        {(kind === 'highlights' || kind === 'qotd' || kind === 'charts' || kind === 'insights') && (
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

        <div className="flex-1 overflow-y-auto p-4 space-y-2.5">
          {kind === 'highlights' &&
            (highlightDays.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-soft)]">No highlights written yet.</p>
            ) : (
              highlightDays.map((d) => {
                const selected = selectedHighlightDates.has(d.date)
                const prefs = chapter.highlightDisplay?.[d.date] || {
                  text: true,
                  title: true,
                  identifier: false,
                }
                return (
                  <div
                    key={d.date}
                    className={`p-3 rounded-xl border-2 space-y-2 ${
                      selected
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/5'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                    }`}
                  >
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runTogglePick('highlight', d.date)}
                      className="w-full text-left flex items-start justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-bold text-[var(--color-ink)]">
                          {formatDateForUser(d.date)}
                          {d.title ? ` · ${d.title}` : ''}
                        </div>
                        <p className="text-xs text-[var(--color-ink-soft)] line-clamp-2 mt-0.5">
                          {d.highlights}
                        </p>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                          selected
                            ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                            : 'border-[var(--color-line)]'
                        }`}
                      >
                        {selected && <Check size={12} />}
                      </span>
                    </button>

                    {selected && (
                      <div className="flex flex-wrap items-center gap-3 pt-1 border-t border-[var(--color-line)] text-[11px]">
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={prefs.text !== false}
                            onChange={(e) =>
                              void updateHighlightFlag(d.date, 'text', e.target.checked)
                            }
                          />
                          <span>Highlight text</span>
                        </label>
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={prefs.title !== false}
                            onChange={(e) =>
                              void updateHighlightFlag(d.date, 'title', e.target.checked)
                            }
                          />
                          <span>Title</span>
                        </label>
                        <label className="inline-flex items-center gap-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={Boolean(prefs.identifier)}
                            onChange={(e) =>
                              void updateHighlightFlag(d.date, 'identifier', e.target.checked)
                            }
                          />
                          <span>Day identifier</span>
                        </label>
                      </div>
                    )}
                  </div>
                )
              })
            ))}

          {kind === 'qotd' &&
            (answeredQotd.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-soft)]">No QOTD answers saved yet.</p>
            ) : (
              answeredQotd.map((q) => {
                const selected = selectedQotdIds.has(q.id)
                return (
                  <button
                    key={q.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void runTogglePick('qotd', q.id)}
                    className={`w-full text-left p-3 rounded-xl border-2 flex items-start justify-between gap-2 ${
                      selected
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/5'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-[11px] font-bold text-[var(--color-ink)]">
                        {formatDateForUser(q.date)} · {q.promptText}
                      </div>
                      <p className="text-xs text-[var(--color-ink-soft)] line-clamp-2 mt-0.5">
                        {q.answer}
                      </p>
                    </div>
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)]'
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
            (chartOptions.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-soft)]">
                Save or star charts in Dashboard / Explore to pick them here.
              </p>
            ) : (
              chartOptions.map((c) => {
                const selected = selectedChartPicks.some((p) => matchesBookPickRef(p.ref, c.spec))
                return (
                  <button
                    key={c.key}
                    type="button"
                    disabled={busy}
                    onClick={() => void runTogglePick('chart', c.spec)}
                    className={`w-full text-left p-3 rounded-xl border-2 flex items-center justify-between gap-2 ${
                      selected
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/5'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                    }`}
                  >
                    <span className="text-xs font-bold text-[var(--color-ink)] truncate">
                      {c.title}
                    </span>
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)]'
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
            (activeInsights.length === 0 ? (
              <p className="text-xs text-[var(--color-ink-soft)]">No generated insights yet.</p>
            ) : (
              activeInsights.map((ins) => {
                const selected = selectedInsightIds.has(ins.id)
                return (
                  <button
                    key={ins.id}
                    type="button"
                    disabled={busy}
                    onClick={() => void runTogglePick('insight', ins.id)}
                    className={`w-full text-left p-3 rounded-xl border-2 flex items-start justify-between gap-2 ${
                      selected
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/5'
                        : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--color-ink)]">
                        {ins.payload.headline}
                      </div>
                      {ins.payload.facts[0] && (
                        <p className="text-[11px] text-[var(--color-ink-soft)] line-clamp-2 mt-0.5">
                          {ins.payload.facts[0]}
                        </p>
                      )}
                    </div>
                    <span
                      className={`w-5 h-5 rounded-md border flex items-center justify-center shrink-0 ${
                        selected
                          ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)]'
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
              <label className="w-full py-2.5 px-3 rounded-xl border-2 border-dashed border-[var(--color-accent)]/60 bg-[var(--color-accent)]/5 text-xs font-bold text-[var(--color-accent)] flex items-center justify-center gap-1.5 cursor-pointer hover:bg-[var(--color-accent)]/10">
                <ImagePlus size={14} />
                <span>Add from device gallery</span>
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  disabled={busy}
                  onChange={(e) => void handlePhotoUpload(e)}
                  className="hidden"
                />
              </label>

              {galleryPhotos.length === 0 ? (
                <p className="text-xs text-[var(--color-ink-soft)] text-center py-4">
                  No photos uploaded for this chapter yet.
                </p>
              ) : (
                galleryPhotos.map((photo) => {
                  const selected = selectedPhotoIds.has(photo.id)
                  const thumbUrl = URL.createObjectURL(photo.blob)
                  return (
                    <div
                      key={photo.id}
                      className={`p-2.5 rounded-xl border-2 space-y-2 ${
                        selected
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/5'
                          : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                      }`}
                    >
                      <div className="flex items-center gap-2.5">
                        <img
                          src={thumbUrl}
                          alt={photo.caption || 'Chapter memory'}
                          onLoad={() => URL.revokeObjectURL(thumbUrl)}
                          className="w-14 h-14 rounded-lg object-cover shrink-0 border border-[var(--color-line)]"
                        />
                        <div className="flex-1 min-w-0 space-y-1">
                          <input
                            type="text"
                            maxLength={LIMITS.DAY_TITLE}
                            defaultValue={photo.caption || ''}
                            placeholder="Optional photo label..."
                            onBlur={(e) => void updatePhotoCaption(photo, e.target.value)}
                            className="w-full px-2 py-1 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs text-[var(--color-ink)]"
                          />
                        </div>
                        <button
                          type="button"
                          data-icon-id="pick_toggle_include"
                          onClick={() => void runTogglePick('photo', photo.id)}
                          aria-label={getIconAriaLabel('pick_toggle_include', { active: selected })}
                          className={`w-6 h-6 rounded-md border flex items-center justify-center shrink-0 ${
                            selected
                              ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                              : 'border-[var(--color-line)]'
                          }`}
                        >
                          {selected && <Check size={12} />}
                        </button>
                        <button
                          type="button"
                          data-icon-id="builder_remove_page"
                          onClick={() => void removePhoto(photo)}
                          aria-label="Delete photo"
                          className="p-1.5 rounded-lg text-[var(--color-danger)] hover:bg-[var(--color-danger)]/10 shrink-0"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  )
                })
              )}
            </div>
          )}

          {kind === 'best_worst' && (
            <div className="space-y-4">
              <div className="space-y-1.5">
                <h4 className="text-xs font-extrabold text-[var(--color-ink)]">
                  Best days ({chosenBest.size} / 4)
                </h4>
                {bestCandidates.length === 0 ? (
                  <p className="text-[11px] text-[var(--color-ink-soft)]">
                    No Great or Good days recorded yet.
                  </p>
                ) : (
                  bestCandidates.map((d) => {
                    const selected = chosenBest.has(d.date)
                    return (
                      <button
                        key={d.date}
                        type="button"
                        onClick={() => void toggleBestWorstDay('best', d.date)}
                        className={`w-full text-left p-2.5 rounded-xl border-2 flex items-center justify-between gap-2 text-xs ${
                          selected
                            ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/5'
                            : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                        }`}
                      >
                        <span className="truncate font-semibold">
                          {formatDateForUser(d.date)} · {d.title || DAY_RATING_LABELS[d.dayRating!]}
                        </span>
                        <span className="text-[10px] font-bold opacity-75 shrink-0">
                          {DAY_RATING_LABELS[d.dayRating!]}
                        </span>
                      </button>
                    )
                  })
                )}
              </div>

              <div className="space-y-1.5">
                <h4 className="text-xs font-extrabold text-[var(--color-ink)]">
                  Worst days ({chosenWorst.size} / 4)
                </h4>
                {worstCandidates.length === 0 ? (
                  <p className="text-[11px] text-[var(--color-ink-soft)]">
                    No Awful or Low days recorded yet.
                  </p>
                ) : (
                  worstCandidates.map((d) => {
                    const selected = chosenWorst.has(d.date)
                    return (
                      <button
                        key={d.date}
                        type="button"
                        onClick={() => void toggleBestWorstDay('worst', d.date)}
                        className={`w-full text-left p-2.5 rounded-xl border-2 flex items-center justify-between gap-2 text-xs ${
                          selected
                            ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/5'
                            : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                        }`}
                      >
                        <span className="truncate font-semibold">
                          {formatDateForUser(d.date)} · {d.title || DAY_RATING_LABELS[d.dayRating!]}
                        </span>
                        <span className="text-[10px] font-bold opacity-75 shrink-0">
                          {DAY_RATING_LABELS[d.dayRating!]}
                        </span>
                      </button>
                    )
                  })
                )}
              </div>
            </div>
          )}
        </div>

        <div className="px-4 py-3 border-t border-[var(--color-line)] bg-[var(--color-bg)]">
          <button
            type="button"
            onClick={onClose}
            className="w-full py-2.5 rounded-[var(--radius-pill)] bg-[var(--color-ink)] text-[var(--color-on-ink,white)] text-xs font-bold active:scale-95"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  )
}
