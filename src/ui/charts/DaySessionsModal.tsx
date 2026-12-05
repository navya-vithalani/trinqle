import React from 'react'
import { X, Clock, ExternalLink, Tag } from 'lucide-react'
import type { Item } from '../../data/types'
import { formatDurationMinutes, type SessionRecord } from '../../core/sessions'
import { formatDateForUser, formatTimeByPreference } from '../../core/settings'
import { SingleDayPolarClock } from './PolarClockVisual'
import { getSeriesStyle } from './palette'
import { useBackLayer } from '../hooks/useBackLayer'

interface DaySessionsModalProps {
  date: string
  dayNumber?: number
  sessions: SessionRecord[]
  partColorMap: Map<string, number>
  items: Item[]
  boundaryMinutes: number
  timeFormat: '12h' | '24h'
  onClose: () => void
  onNavigateToDay?: (date: string) => void
}

export const DaySessionsModal: React.FC<DaySessionsModalProps> = ({
  date,
  dayNumber,
  sessions,
  partColorMap,
  items,
  boundaryMinutes,
  timeFormat,
  onClose,
  onNavigateToDay,
}) => {
  const itemMap = new Map(items.map((it) => [it.id, it.name]))
  const totalMins = sessions.reduce((acc, s) => acc + s.durationMinutes, 0)
  useBackLayer(true, onClose, { scrollLock: true })

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-black/60 backdrop-blur-xs animate-fadeIn"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-[440px] bg-[var(--color-surface)] border-t-2 sm:border-2 border-[var(--color-line)] rounded-t-3xl sm:rounded-3xl p-5 space-y-4 max-h-[85vh] flex flex-col shadow-2xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div>
            <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-accent)]">
              {dayNumber ? `Day ${dayNumber} • ` : ''}
              {formatDateForUser(date)}
            </span>
            <h3 className="text-base font-extrabold text-[var(--color-ink)] flex items-center gap-1.5">
              <Clock size={17} className="text-[var(--color-accent)]" />
              Day sessions ({sessions.length})
            </h3>
          </div>
          <button
            type="button"
            data-icon-id="modal_close"
            onClick={onClose}
            aria-label="Close day sessions"
            className="p-1.5 rounded-full hover:bg-[var(--color-bg)] text-[var(--color-ink-soft)]"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex items-center justify-center gap-4 p-3 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-line)]">
          <SingleDayPolarClock
            sessions={sessions}
            partColorMap={partColorMap}
            boundaryMinutes={boundaryMinutes}
            timeFormat={timeFormat}
            size={128}
            label={formatDateForUser(date)}
          />
          <div className="space-y-1 text-xs">
            <div className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)]">
              Logged time
            </div>
            <div className="text-lg font-extrabold text-[var(--color-ink)]">
              {formatDurationMinutes(totalMins)}
            </div>
            <div className="text-[11px] text-[var(--color-ink-soft)]">
              {sessions.length} session{sessions.length === 1 ? '' : 's'}
            </div>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto space-y-2 pr-1">
          {sessions.length === 0 ? (
            <p className="text-xs text-[var(--color-ink-soft)] text-center py-6">
              No time-range sessions recorded on this day.
            </p>
          ) : (
            sessions.map((s) => {
              const st = getSeriesStyle(partColorMap.get(s.partId) ?? 0)
              return (
                <div
                  key={s.id}
                  className="p-3 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-line)] space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className="w-2.5 h-2.5 rounded-full shrink-0"
                        style={{ backgroundColor: st.color }}
                      />
                      <span className="text-xs font-bold text-[var(--color-ink)] break-words">
                        {s.questionLabel} &gt; {s.partLabel}
                      </span>
                    </div>
                    <span className="text-[11px] font-bold text-[var(--color-accent)] shrink-0">
                      {formatDurationMinutes(s.durationMinutes)}
                    </span>
                  </div>
                  <div className="text-[11px] text-[var(--color-ink-soft)] pl-4">
                    {formatTimeByPreference(s.startClock, timeFormat)} –{' '}
                    {formatTimeByPreference(s.endClock, timeFormat)}
                    {s.crossesMidnight ? ' (next morning)' : ''}
                  </div>
                  {s.itemIds.length > 0 && (
                    <div className="flex flex-wrap gap-1 pl-4 pt-0.5">
                      {s.itemIds.map((id) => (
                        <span
                          key={id}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--color-surface)] border border-[var(--color-line)] text-[10px] font-semibold text-[var(--color-ink)]"
                        >
                          <Tag size={10} className="text-[var(--color-accent)]" />
                          {itemMap.get(id) || id}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
              )
            })
          )}
        </div>

        <div className="flex gap-2">
          {onNavigateToDay && (
            <button
              type="button"
              onClick={() => {
                onNavigateToDay(date)
                onClose()
              }}
              className="flex-1 py-2.5 rounded-2xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold flex items-center justify-center gap-1.5"
            >
              <ExternalLink size={14} />
              Open reading view
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="flex-1 py-2.5 rounded-2xl bg-[var(--color-bg)] border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)]"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  )
}
