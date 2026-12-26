import React, { useEffect, useMemo, useRef, useState } from 'react'
import {
  Bookmark,
  ChevronLeft,
  ChevronRight,
  Edit2,
  GitBranch,
  Inbox,
  Mic,
  Sparkles,
  X,
} from 'lucide-react'
import {
  resolveYesNoDefaultBoolean,
  type AnswerValue,
  type DayRating,
  type Entry,
  type MediaAnswerValue,
  type Qubit,
} from '../../data/types'
import { getWeekStripDates, loadDayPageBundle, type DayPageBundle } from '../../core/dayPage'
import { addDays, logicalDateFromBoundary } from '../../core/logicalDay'
import { DAY_RATING_LABELS, getColorSwatch } from '../../core/colors'
import { buildDisplayQubitItems, resolveChoiceGroupSelection } from '../../core/choiceGroup'
import { getEntryDisplayLabel, resolveEffectiveAnswersForEntry } from '../../core/inheritance'
import { formatDateForUser } from '../../core/settings'
import { RATING_FACE_STICKERS } from '../../core/stickers'
import { isQubitVisible } from '../../core/showWhen'
import { formatTimeValueDisplay, type TimeValue } from '../../core/timeValue'
import { PhotoViewer, type PhotoViewerItem } from '../components/PhotoViewer'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import { TaggedText } from '../tagging/TaggedText'
import { buildRenderUnderlines } from '../tagging/tagHighlightHelper'

const FACE_URLS = Object.fromEntries(
  RATING_FACE_STICKERS.map((f) => [f.rating, f.url])
) as Record<DayRating, string>

interface DayPageModalProps {
  isOpen: boolean
  date: string
  onClose: () => void
  onNavigateDate: (nextDate: string) => void
  onOpenDayReview?: (req: { date: string; readOnly?: boolean }) => void
}

export const DayPageModal: React.FC<DayPageModalProps> = ({
  isOpen,
  date,
  onClose,
  onNavigateDate,
  onOpenDayReview,
}) => {
  const [dayStartsAt] = useSetting('dayStartsAt')
  const [weekStart] = useSetting('weekStart')
  const [timeFormat] = useSetting('timeFormat')
  const [bundle, setBundle] = useState<DayPageBundle | null>(null)
  const [loading, setLoading] = useState(false)
  const [viewerIndex, setViewerIndex] = useState<number | null>(null)
  const urlsRef = useRef<string[]>([])

  useBackLayer(isOpen && viewerIndex === null, onClose, { scrollLock: true })

  const todayLogicalDate = useMemo(
    () => logicalDateFromBoundary(new Date(), dayStartsAt),
    [dayStartsAt]
  )

  useEffect(() => {
    if (!isOpen || !date) return
    let cancelled = false
    setLoading(true)
    void loadDayPageBundle(date)
      .then((loaded) => {
        if (cancelled) {
          for (const asset of loaded.mediaAssetsById.values()) {
            for (const u of [asset.url, asset.thumbUrl, asset.fullUrl]) {
              if (u && u.startsWith('blob:')) URL.revokeObjectURL(u)
            }
          }
          return
        }
        for (const u of urlsRef.current) {
          if (u.startsWith('blob:')) URL.revokeObjectURL(u)
        }
        urlsRef.current = Array.from(loaded.mediaAssetsById.values()).flatMap((a) =>
          [a.url, a.thumbUrl, a.fullUrl].filter((u): u is string => Boolean(u))
        )
        setBundle(loaded)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [isOpen, date])

  useEffect(() => {
    return () => {
      for (const u of urlsRef.current) {
        if (u.startsWith('blob:')) URL.revokeObjectURL(u)
      }
      urlsRef.current = []
    }
  }, [])

  const weekDates = useMemo(
    () => getWeekStripDates(date, weekStart),
    [date, weekStart]
  )

  const photoViewerList: PhotoViewerItem[] = useMemo(() => {
    if (!bundle) return []
    const items: PhotoViewerItem[] = []
    for (const asset of bundle.mediaAssetsById.values()) {
      if (asset.kind === 'photo') {
        items.push({
          id: asset.mediaId,
          url: asset.fullUrl || asset.url,
          caption: asset.caption,
          date: bundle.date,
        })
      }
    }
    return items
  }, [bundle])

  if (!isOpen) return null

  const prevDate = addDays(date, -1)
  const nextDate = addDays(date, 1)
  const canGoNext = nextDate <= todayLogicalDate

  const renderAnswerValue = (
    q: Qubit,
    val: AnswerValue | undefined,
    entryId: string,
    inheritedLabel?: string,
    qubitVisibleOnDay = true
  ): React.ReactNode => {
    if (val === undefined || val === null) {
      if (bundle?.day?.savedAt && q.kind === 'yesno' && qubitVisibleOnDay) {
        const defBool = resolveYesNoDefaultBoolean(q.config)
        if (defBool === false) {
          return <span className="italic text-[var(--color-ink-soft)]">No (unanswered)</span>
        }
        if (defBool === true) {
          return <span className="italic text-[var(--color-ink-soft)]">Yes (unanswered)</span>
        }
      }
      return null
    }
    if (q.kind === 'yesno') return val ? 'Yes' : 'No'
    if (q.kind === 'scale') return `${String(val)} / 10`
    if (q.kind === 'number') {
      const unit = (q.config as { unit?: string }).unit
      return unit ? `${String(val)} ${unit}` : String(val)
    }
    if (q.kind === 'time') return formatTimeValueDisplay(val as TimeValue, timeFormat)
    if (q.kind === 'library') {
      const ids = Array.isArray(val) ? val : [String(val)]
      return ids.map((id) => bundle?.itemsById.get(String(id))?.name || String(id)).join(', ')
    }
    if (q.kind === 'link' && typeof val === 'object' && 'url' in val) {
      const link = val as { url: string; title?: string }
      return (
        <a
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="underline text-[var(--color-accent)] break-all"
        >
          {link.title || link.url}
        </a>
      )
    }
    if ((q.kind === 'media' || q.kind === 'voice') && typeof val === 'object' && 'mediaIds' in val && bundle) {
      const mv = val as MediaAnswerValue
      return (
        <div className="flex flex-wrap gap-1.5 pt-1">
          {mv.mediaIds.map((mId) => {
            const asset = bundle.mediaAssetsById.get(mId)
            if (!asset) return null
            if (asset.kind === 'photo') {
              const pIdx = photoViewerList.findIndex((p) => p.id === mId)
              return (
                <button
                  key={mId}
                  type="button"
                  onClick={() => pIdx >= 0 && setViewerIndex(pIdx)}
                  className="w-16 h-16 rounded-xl overflow-hidden border border-[var(--color-line)]"
                  aria-label="Inspect photo"
                >
                  <img src={asset.thumbUrl || asset.url} alt="" className="w-full h-full object-cover" />
                </button>
              )
            }
            if (asset.kind === 'audio') {
              return (
                <audio key={mId} controls src={asset.fullUrl || asset.url} className="h-8 max-w-full" />
              )
            }
            return (
              <video
                key={mId}
                controls
                src={asset.fullUrl || asset.url}
                poster={asset.thumbUrl}
                className="w-28 h-20 rounded-xl object-cover"
              />
            )
          })}
        </div>
      )
    }
    if (q.kind === 'text' && typeof val === 'string' && !inheritedLabel && bundle) {
      const ownAns = (bundle.answersByEntryId.get(entryId) ?? []).find((a) => a.qubitId === q.id)
      if (ownAns) {
        return (
          <TaggedText
            text={val}
            spans={buildRenderUnderlines(
              bundle.spansBySourceKey.get(`answer:${ownAns.id}`) ?? [],
              bundle.librariesById,
              bundle.itemsById
            )}
          />
        )
      }
    }
    return String(val)
  }

  const renderEntryTree = (entry: Entry, childrenByParent: Map<string, Entry[]>, depth = 0): React.ReactNode => {
    if (!bundle) return null
    const tr = bundle.trinketsById.get(entry.trinketId)
    const qubits = bundle.qubitsByTrinketId.get(entry.trinketId) ?? []
    const entriesById = new Map(bundle.entries.map((e) => [e.id, e]))
    const effective = resolveEffectiveAnswersForEntry({
      entry,
      qubits,
      entriesById,
      answersByEntryId: bundle.answersByEntryId,
      qubitsById: bundle.qubitsById,
      trinketsById: bundle.trinketsById,
      itemsById: bundle.itemsById,
    })
    const entAns = bundle.answersByEntryId.get(entry.id) ?? []
    const children = childrenByParent.get(entry.id) ?? []

    return (
      <div
        key={entry.id}
        className={`rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 space-y-2 ${
          depth > 0 ? 'ml-3 border-l-2 border-l-[var(--color-accent)]' : ''
        }`}
      >
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              {depth > 0 && <GitBranch size={12} className="text-[var(--color-accent)] shrink-0" />}
              <h4 className="text-xs font-extrabold text-[var(--color-ink)] break-words">
                {entry.label && 'text' in entry.label ? (
                  <TaggedText
                    text={entry.label.text}
                    spans={buildRenderUnderlines(
                      bundle.spansBySourceKey.get(`entryLabel:${entry.id}`) ?? [],
                      bundle.librariesById,
                      bundle.itemsById
                    )}
                  />
                ) : (
                  getEntryDisplayLabel(entry, tr, bundle.itemsById)
                )}
              </h4>
            </div>
            {tr && entry.label && (
              <p className="text-[10px] font-semibold text-[var(--color-ink-soft)]">{tr.title}</p>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {entry.rating !== undefined && (
              <span className="px-1.5 py-0.5 rounded bg-[var(--color-surface)] border border-[var(--color-line)] text-[10px] font-bold">
                {entry.rating}/10
              </span>
            )}
            {entry.starred && (
              <Bookmark size={12} className="text-[var(--color-accent)] fill-[var(--color-accent)]" />
            )}
          </div>
        </div>

        <div className="space-y-1">
          {buildDisplayQubitItems(qubits).map((item) => {
            const showCtx = {
              date: bundle.date,
              dayStartsAt: bundle.dayStartsAt,
              cycleActive: bundle.cycleActive,
              chapterBounds: bundle.chapter
                ? {
                    startDate: bundle.chapter.startDate,
                    endDate: bundle.chapter.endDate || bundle.chapter.plannedEndDate,
                  }
                : undefined,
              answers: entAns,
              ignoreTimeWindow: true,
            }
            if (item.type === 'choiceGroup') {
              const visibleOptions = item.options.filter(
                (o) => effective.get(o.id)?.value !== undefined || isQubitVisible(o, showCtx)
              )
              if (visibleOptions.length === 0) return null
              const sel = resolveChoiceGroupSelection(
                visibleOptions,
                (id) => effective.get(id)?.value,
                { isSaved: Boolean(bundle?.day?.savedAt) }
              )
              if (!sel) return null
              const inheritedFrom = sel.selectedOptions
                .map((o) => effective.get(o.id)?.inheritedFrom)
                .find(Boolean)
              return (
                <div key={`choice-${item.groupId}`} className="text-[11px] flex flex-wrap gap-1.5">
                  <span className="font-semibold text-[var(--color-ink-soft)]">
                    {item.meta.groupTitle}:
                  </span>
                  <span className="text-[var(--color-ink)] break-words">
                    {sel.text}
                    {inheritedFrom ? (
                      <span className="italic text-[var(--color-ink-soft)]">
                        {' '}
                        (from {inheritedFrom.label})
                      </span>
                    ) : null}
                  </span>
                </div>
              )
            }
            const q = item.qubit
            const eff = effective.get(q.id)
            const qVisible = isQubitVisible(q, showCtx)
            const rendered = renderAnswerValue(q, eff?.value, entry.id, eff?.inheritedFrom?.label, qVisible)
            if (!rendered && !entAns.some((a) => a.qubitId === q.id)) return null
            if (!rendered) return null
            return (
              <div key={q.id} className="text-[11px] flex flex-wrap gap-1.5">
                <span className="font-semibold text-[var(--color-ink-soft)]">{q.title}:</span>
                <span className="text-[var(--color-ink)] break-words">
                  {rendered}
                  {eff?.inheritedFrom ? (
                    <span className="italic text-[var(--color-ink-soft)]">
                      {' '}
                      (from {eff.inheritedFrom.label})
                    </span>
                  ) : null}
                </span>
              </div>
            )
          })}
        </div>

        {children.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {children.map((ch) => renderEntryTree(ch, childrenByParent, depth + 1))}
          </div>
        )}
      </div>
    )
  }

  // Group entries by owning jar cleanly
  const jarGroups = (() => {
    if (!bundle) return []
    const childrenByParent = new Map<string, Entry[]>()
    const roots: Entry[] = []
    const entryIds = new Set(bundle.entries.map((e) => e.id))
    for (const e of bundle.entries) {
      if (e.parentEntryId && entryIds.has(e.parentEntryId)) {
        const list = childrenByParent.get(e.parentEntryId) ?? []
        list.push(e)
        childrenByParent.set(e.parentEntryId, list)
      } else {
        roots.push(e)
      }
    }

    const byJar = new Map<string, Entry[]>()
    for (const r of roots) {
      const tr = bundle.trinketsById.get(r.trinketId)
      const jId = tr?.jarId ?? 'other'
      const list = byJar.get(jId) ?? []
      list.push(r)
      byJar.set(jId, list)
    }

    return Array.from(byJar.entries()).map(([jarId, rootEntries]) => ({
      jar: bundle.jarsById.get(jarId),
      jarId,
      rootEntries,
      childrenByParent,
    }))
  })()

  return (
    <>
      <div
        onClick={onClose}
        className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--color-ink)]/55 backdrop-blur-xs"
      >
        <div
          onClick={(e) => e.stopPropagation()}
          role="dialog"
          aria-modal="true"
          aria-label={`Day page for ${formatDateForUser(date)}`}
          className="w-full max-w-[440px] max-h-[94vh] bg-[var(--color-surface)] border-t-2 sm:border-2 border-[var(--color-line)] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
        >
          {/* Top Navigation Header + Week Strip */}
          <header className="shrink-0 bg-[var(--color-bg)] border-b-2 border-[var(--color-line)] px-4 pt-3 pb-2.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1 min-w-0">
                <button
                  type="button"
                  data-icon-id="back_arrow"
                  onClick={() => onNavigateDate(prevDate)}
                  aria-label="Previous day"
                  className="p-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]"
                >
                  <ChevronLeft size={15} />
                </button>
                <div className="px-1.5 min-w-0">
                  <h2 className="text-sm font-extrabold text-[var(--color-ink)] truncate">
                    {formatDateForUser(date)}
                  </h2>
                  <p className="text-[10px] font-semibold text-[var(--color-ink-soft)]">
                    {bundle?.readOnly ? 'Closed chapter · Read-only' : bundle?.day?.savedAt ? 'Saved day' : 'Open day'}
                  </p>
                </div>
                <button
                  type="button"
                  data-icon-id="companion_restore"
                  disabled={!canGoNext}
                  onClick={() => canGoNext && onNavigateDate(nextDate)}
                  aria-label="Next day"
                  className="p-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] disabled:opacity-35"
                >
                  <ChevronRight size={15} />
                </button>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                {onOpenDayReview && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose()
                      onOpenDayReview({ date, readOnly: Boolean(bundle?.readOnly) })
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-accent)]"
                  >
                    <Edit2 size={12} />
                    <span>{bundle?.readOnly ? 'Review' : 'Edit'}</span>
                  </button>
                )}
                <button
                  type="button"
                  data-icon-id="modal_close"
                  onClick={onClose}
                  aria-label="Close day page"
                  className="p-1.5 rounded-full hover:bg-[var(--color-surface)] text-[var(--color-ink-soft)]"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* 7-day Week Strip */}
            <div className="grid grid-cols-7 gap-1" role="navigation" aria-label="Week strip">
              {weekDates.map((wd) => {
                const isSelected = wd === date
                const isFuture = wd > todayLogicalDate
                const dayNum = wd.slice(8, 10)
                return (
                  <button
                    key={wd}
                    type="button"
                    disabled={isFuture}
                    onClick={() => onNavigateDate(wd)}
                    aria-current={isSelected ? 'date' : undefined}
                    className={`py-1 rounded-xl text-[11px] font-bold border transition-colors ${
                      isFuture
                        ? 'opacity-30 border-transparent text-[var(--color-ink-soft)]'
                        : isSelected
                          ? 'bg-[var(--color-accent)] border-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                          : 'bg-[var(--color-surface)] border-[var(--color-line)] text-[var(--color-ink)] hover:border-[var(--color-accent)]'
                    }`}
                  >
                    {dayNum}
                  </button>
                )
              })}
            </div>
          </header>

          {/* Scrollable Day Content */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-4">
            {loading || !bundle ? (
              <p className="text-xs text-[var(--color-ink-soft)] text-center py-8">Loading day…</p>
            ) : (
              <>
                {/* Header Summary: Highlight Sentence, Title, Rating, Word, Written Highlight */}
                <section className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-0.5">
                      {bundle.day?.title && (
                        <h3 className="text-base font-extrabold text-[var(--color-ink)] break-words">
                          {bundle.day.title}
                        </h3>
                      )}
                      {bundle.day?.wordItemId && (
                        <p className="text-[11px] font-bold text-[var(--color-accent)]">
                          Word: {bundle.itemsById.get(bundle.day.wordItemId)?.name ?? bundle.day.wordItemId}
                        </p>
                      )}
                    </div>

                    {bundle.day?.dayRating && (
                      <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] shrink-0">
                        {FACE_URLS[bundle.day.dayRating] && (
                          <img src={FACE_URLS[bundle.day.dayRating]} alt="" className="w-4 h-4" />
                        )}
                        <span className="text-[11px] font-bold text-[var(--color-ink)]">
                          {DAY_RATING_LABELS[bundle.day.dayRating]}
                        </span>
                      </div>
                    )}
                  </div>

                  {bundle.highlightSentence && (
                    <div className="rounded-xl bg-[var(--color-surface)] border border-[var(--color-line)]/80 px-3 py-2 flex items-start gap-2">
                      <Sparkles size={13} className="text-[var(--color-accent)] shrink-0 mt-0.5" />
                      <p className="text-xs text-[var(--color-ink)] leading-relaxed break-words">
                        {bundle.highlightSentence}
                      </p>
                    </div>
                  )}

                  {bundle.day?.highlight && (
                    <p className="text-xs text-[var(--color-ink)] leading-relaxed break-words">
                      {bundle.day.highlight}
                    </p>
                  )}
                </section>

                {/* Captures Section */}
                {bundle.captures.length > 0 && (
                  <section className="space-y-2" aria-label="Captures on this day">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)] flex items-center gap-1.5">
                      <Inbox size={12} />
                      <span>Captures ({bundle.captures.length})</span>
                    </h3>
                    <div className="space-y-2">
                      {bundle.captures.map((cap) => {
                        const asset = cap.mediaId ? bundle.mediaAssetsById.get(cap.mediaId) : undefined
                        const capSpans = bundle.spansBySourceKey.get(`capture:${cap.id}`) ?? []
                        return (
                          <div
                            key={cap.id}
                            className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2 text-[10px]">
                              <span className="font-extrabold text-[var(--color-ink)]">{cap.label}</span>
                              <span className="px-2 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] font-semibold capitalize text-[var(--color-ink-soft)]">
                                {cap.type} · {cap.status}
                              </span>
                            </div>
                            {cap.text && (
                              <p className="text-xs text-[var(--color-ink)] break-words">
                                <TaggedText
                                  text={cap.text}
                                  spans={buildRenderUnderlines(
                                    capSpans,
                                    bundle.librariesById,
                                    bundle.itemsById
                                  )}
                                />
                              </p>
                            )}
                            {cap.transcript && (
                              <p className="text-[11px] italic text-[var(--color-ink-soft)] flex items-start gap-1">
                                <Mic size={11} className="shrink-0 mt-0.5" />
                                <span>{cap.transcript}</span>
                              </p>
                            )}
                            {asset && asset.kind === 'photo' && (
                              <button
                                type="button"
                                onClick={() => {
                                  const idx = photoViewerList.findIndex((p) => p.id === asset.mediaId)
                                  if (idx >= 0) setViewerIndex(idx)
                                }}
                                className="w-24 h-20 rounded-xl overflow-hidden border border-[var(--color-line)]"
                                aria-label="Inspect capture photo"
                              >
                                <img src={asset.thumbUrl || asset.url} alt="" className="w-full h-full object-cover" />
                              </button>
                            )}
                            {asset && asset.kind === 'audio' && (
                              <audio controls src={asset.fullUrl || asset.url} className="h-8 w-full" />
                            )}
                            {asset && asset.kind === 'video' && (
                              <video
                                controls
                                src={asset.fullUrl || asset.url}
                                poster={asset.thumbUrl}
                                className="w-40 h-28 rounded-xl object-cover"
                              />
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </section>
                )}

                {/* Entries Grouped by Jar (with nesting tree) */}
                {jarGroups.length > 0 ? (
                  <section className="space-y-3" aria-label="Entries grouped by jar">
                    <h3 className="text-xs font-extrabold uppercase tracking-wider text-[var(--color-ink-soft)]">
                      Entries ({bundle.entries.length})
                    </h3>
                    {jarGroups.map((grp) => {
                      const swatch = grp.jar ? getColorSwatch(grp.jar.color) : null
                      return (
                        <div key={grp.jarId} className="space-y-2">
                          <div className="flex items-center gap-2 px-0.5">
                            {swatch && (
                              <span
                                className="w-2.5 h-2.5 rounded-full shrink-0"
                                style={{ backgroundColor: swatch.hex }}
                              />
                            )}
                            <span className="text-xs font-extrabold text-[var(--color-ink)]">
                              {grp.jar?.title ?? 'Jar'}
                            </span>
                          </div>
                          <div className="space-y-2">
                            {grp.rootEntries.map((root) => renderEntryTree(root, grp.childrenByParent))}
                          </div>
                        </div>
                      )
                    })}
                  </section>
                ) : (
                  bundle.captures.length === 0 &&
                  !bundle.day && (
                    <div className="py-10 text-center text-xs text-[var(--color-ink-soft)]">
                      Nothing logged on {formatDateForUser(date)}.
                    </div>
                  )
                )}
              </>
            )}
          </div>
        </div>
      </div>

      <PhotoViewer
        photos={photoViewerList}
        initialIndex={viewerIndex ?? 0}
        isOpen={viewerIndex !== null}
        onClose={() => setViewerIndex(null)}
      />
    </>
  )
}
