import React, { useEffect, useState } from 'react'
import { Calendar, ExternalLink, X } from 'lucide-react'
import {
  AnswerRepository,
  DayRepository,
  EntryRepository,
  LibraryRepository,
  StudioRepository,
} from '../../data/repositories'
import type { Answer, Item, MediaAnswerValue, Qubit, Trinket } from '../../data/types'
import { formatAnswerPreview, formatEpochClockTime } from '../../core/answerPreview'
import { DAY_RATING_LABELS } from '../../core/colors'
import type { DashboardChartCard } from '../../core/dashboardCharts'
import { getEntryDisplayLabel } from '../../core/entryDisplay'
import { formatDateForUser } from '../../core/settings'
import { AnswerMediaPreview } from '../components/AnswerMediaPreview'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'

export interface ChartPointDetailRequest {
  card: DashboardChartCard
  date: string
  qubitId?: string
}

interface ChartPointDetailModalProps {
  request: ChartPointDetailRequest | null
  onClose: () => void
  onOpenDay?: (date: string) => void
}

interface DetailRow {
  id: string
  entryLabel: string
  trinketTitle?: string
  timeLabel: string
  valueText: string
  mediaIds?: string[]
  isLongText?: boolean
}

/**
 * Compact inline detail sheet shown when tapping a data point on a Dashboard
 * or Home pinned chart—displays only that specific qubit/metric for that day,
 * with an optional secondary action to open the full day.
 */
export const ChartPointDetailModal: React.FC<ChartPointDetailModalProps> = ({
  request,
  onClose,
  onOpenDay,
}) => {
  const [timeFormat] = useSetting('timeFormat')
  const [loading, setLoading] = useState(false)
  const [rows, setRows] = useState<DetailRow[]>([])
  const [daySummary, setDaySummary] = useState<string | null>(null)
  const [titleOverride, setTitleOverride] = useState<string | null>(null)

  useBackLayer(Boolean(request), onClose, { scrollLock: true })

  useEffect(() => {
    if (!request) {
      setRows([])
      setDaySummary(null)
      setTitleOverride(null)
      return
    }
    let cancelled = false
    setLoading(true)
    setRows([])
    setDaySummary(null)
    setTitleOverride(null)

    const { card, date, qubitId } = request
    const targetQubitId = qubitId || card.qubitId

    const load = async () => {
      const studioRepo = new StudioRepository()
      const entryRepo = new EntryRepository()
      const answerRepo = new AnswerRepository()
      const libRepo = new LibraryRepository()
      const dayRepo = new DayRepository()

      if (card.chartKey === 'day_rating' || card.chartKey === 'entries_count') {
        const [day, entries, trinkets, items] = await Promise.all([
          dayRepo.getDay(date),
          entryRepo.getEntriesForDate(date),
          studioRepo.getTrinkets(undefined, { includeRetired: true }),
          libRepo.getAllItems(),
        ])
        if (cancelled) return
        const trMap = new Map(trinkets.map((t) => [t.id, t]))
        const iMap = new Map(items.map((i) => [i.id, i]))
        if (card.chartKey === 'day_rating') {
          const ratingTxt = day?.dayRating ? DAY_RATING_LABELS[day.dayRating] : 'Not rated'
          setDaySummary(`${ratingTxt}${day?.title ? ` — ${day.title}` : ''}${day?.highlight ? `\n${day.highlight}` : ''}`)
          setRows([])
        } else {
          const live = entries.filter((e) => !e.deletedAt)
          setRows(
            live.map((e) => ({
              id: e.id,
              entryLabel: getEntryDisplayLabel(e, trMap.get(e.trinketId), iMap),
              trinketTitle: trMap.get(e.trinketId)?.title,
              timeLabel: formatEpochClockTime(e.createdAt, timeFormat),
              valueText: '',
            }))
          )
        }
        return
      }

      const [trinkets, qubits, entries, answers, items] = await Promise.all([
        studioRepo.getTrinkets(undefined, { includeRetired: true }),
        studioRepo.getQubits(undefined, { includeRetired: true }),
        entryRepo.getEntriesForDate(date),
        answerRepo.getAnswersForDate(date),
        libRepo.getAllItems(),
      ])
      if (cancelled) return

      const trMap = new Map<string, Trinket>(trinkets.map((t) => [t.id, t]))
      const qMap = new Map<string, Qubit>(qubits.map((q) => [q.id, q]))
      const iMap = new Map<string, Item>(items.map((i) => [i.id, i]))
      const entryMap = new Map(entries.filter((e) => !e.deletedAt).map((e) => [e.id, e]))

      const targetQubit = targetQubitId ? qMap.get(targetQubitId) : undefined
      if (targetQubit && targetQubitId !== card.qubitId) {
        setTitleOverride(targetQubit.title)
      }

      const matchingAnswers: Answer[] = targetQubitId
        ? answers.filter((a) => !a.deletedAt && a.qubitId === targetQubitId && entryMap.has(a.entryId))
        : card.trinketId
          ? answers.filter((a) => !a.deletedAt && a.trinketId === card.trinketId && entryMap.has(a.entryId))
          : []

      const built: DetailRow[] = []
      for (const ans of matchingAnswers) {
        const entry = entryMap.get(ans.entryId)
        const q = qMap.get(ans.qubitId)
        if (!entry || !q) continue
        const tr = trMap.get(entry.trinketId)
        if (
          (q.kind === 'media' || q.kind === 'voice') &&
          ans.value &&
          typeof ans.value === 'object' &&
          'mediaIds' in ans.value
        ) {
          const mv = ans.value as MediaAnswerValue
          built.push({
            id: ans.id,
            entryLabel: getEntryDisplayLabel(entry, tr, iMap),
            trinketTitle: tr?.title,
            timeLabel: formatEpochClockTime(entry.createdAt, timeFormat),
            valueText: '',
            mediaIds: mv.mediaIds,
          })
          continue
        }
        const preview = formatAnswerPreview({
          qubit: q,
          value: ans.value,
          itemsById: iMap,
          timeFormat,
          scaleDelimiter: '/',
          emptyText: '',
        }).text
        if (!preview) continue
        built.push({
          id: ans.id,
          entryLabel: getEntryDisplayLabel(entry, tr, iMap),
          trinketTitle: targetQubitId ? tr?.title : q.title,
          timeLabel: formatEpochClockTime(entry.createdAt, timeFormat),
          valueText: preview,
          isLongText: q.kind === 'text',
        })
      }
      setRows(built)
    }

    void load().finally(() => {
      if (!cancelled) setLoading(false)
    })

    return () => {
      cancelled = true
    }
  }, [request, timeFormat])

  if (!request) return null

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-[80] flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[var(--color-ink)]/50 backdrop-blur-xs"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={`${titleOverride ?? request.card.title} on ${formatDateForUser(request.date)}`}
        className="w-full max-w-md max-h-[75dvh] bg-[var(--color-surface)] border-t-2 sm:border-2 border-[var(--color-line)] rounded-t-3xl sm:rounded-3xl flex flex-col overflow-hidden shadow-2xl"
      >
        <header className="shrink-0 flex items-center justify-between gap-2 px-4 py-3 border-b border-[var(--color-line)] bg-[var(--color-bg)]">
          <div className="min-w-0">
            <p className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--color-accent)]">
              <Calendar size={10} />
              <span>{formatDateForUser(request.date)}</span>
            </p>
            <h3 className="text-sm font-extrabold text-[var(--color-ink)] truncate">
              {titleOverride ?? request.card.title}
            </h3>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label="Close chart detail"
            className="p-1.5 rounded-full hover:bg-[var(--color-surface)] text-[var(--color-ink-soft)] shrink-0"
          >
            <X size={16} />
          </button>
        </header>

        <div className="flex-1 min-h-0 overflow-y-auto p-4 space-y-2.5">
          {loading ? (
            <p className="text-xs text-[var(--color-ink-soft)] text-center py-6">Loading entry…</p>
          ) : daySummary ? (
            <p className="text-xs text-[var(--color-ink)] whitespace-pre-wrap leading-relaxed rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3">
              {daySummary}
            </p>
          ) : rows.length === 0 ? (
            <p className="text-xs text-[var(--color-ink-soft)] text-center py-6 italic">
              Nothing logged for this metric on {formatDateForUser(request.date)}.
            </p>
          ) : (
            rows.map((r) => (
              <div
                key={r.id}
                className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3 space-y-1.5"
              >
                <div className="flex items-baseline justify-between gap-2 text-[10px] text-[var(--color-ink-soft)]">
                  <span className="font-bold text-[var(--color-ink)] truncate">
                    {r.entryLabel}
                    {r.trinketTitle && r.trinketTitle !== r.entryLabel ? ` · ${r.trinketTitle}` : ''}
                  </span>
                  <span className="shrink-0 tabular-nums">{r.timeLabel}</span>
                </div>
                {r.valueText && (
                  <p
                    className={`text-xs text-[var(--color-ink)] break-words whitespace-pre-wrap ${
                      r.isLongText ? 'leading-relaxed' : 'font-bold'
                    }`}
                  >
                    {r.valueText}
                  </p>
                )}
                {r.mediaIds && r.mediaIds.length > 0 && (
                  <AnswerMediaPreview mediaIds={r.mediaIds} compact />
                )}
              </div>
            ))
          )}
        </div>

        {onOpenDay && (
          <footer className="shrink-0 flex justify-end px-4 py-2.5 border-t border-[var(--color-line)] bg-[var(--color-bg)]">
            <button
              type="button"
              onClick={() => {
                const d = request.date
                onClose()
                onOpenDay(d)
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-accent)]"
            >
              <span>Open day</span>
              <ExternalLink size={12} />
            </button>
          </footer>
        )}
      </div>
    </div>
  )
}
