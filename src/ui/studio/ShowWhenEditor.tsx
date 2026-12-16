import React, { useState } from 'react'
import type {
  Item,
  LibraryQubitConfig,
  Qubit,
  ShowWhenRule,
} from '../../data/types'
import { describeShowWhenRule } from '../../core/showWhen'

interface ShowWhenEditorProps {
  value?: ShowWhenRule
  targetKind: 'jar' | 'trinket' | 'qubit'
  candidateQubits?: Qubit[]
  itemsByLibrary?: Record<string, Item[]>
  showCycleOption: boolean
  onChange: (rule: ShowWhenRule | undefined) => void
}

const WEEKDAYS = [
  { idx: 1, short: 'Mon' },
  { idx: 2, short: 'Tue' },
  { idx: 3, short: 'Wed' },
  { idx: 4, short: 'Thu' },
  { idx: 5, short: 'Fri' },
  { idx: 6, short: 'Sat' },
  { idx: 0, short: 'Sun' },
]

function parseNumberList(raw: string, min: number, max: number): number[] {
  return Array.from(
    new Set(
      raw
        .split(/[\s,]+/)
        .map((s) => Number(s.trim()))
        .filter((n) => Number.isInteger(n) && n >= min && n <= max)
    )
  ).sort((a, b) => a - b)
}

export const ShowWhenEditor: React.FC<ShowWhenEditorProps> = ({
  value,
  targetKind,
  candidateQubits = [],
  itemsByLibrary = {},
  showCycleOption,
  onChange,
}) => {
  const [monthDaysText, setMonthDaysText] = useState(
    () => (value?.monthDays ? value.monthDays.join(', ') : '')
  )
  const [chapterDaysText, setChapterDaysText] = useState(
    () => (value?.chapterDay ? value.chapterDay.days.join(', ') : '')
  )

  const patchRule = (patch: Partial<ShowWhenRule>) => {
    const next: ShowWhenRule = { ...(value ?? {}), ...patch }
    for (const k of Object.keys(next) as Array<keyof ShowWhenRule>) {
      const v = next[k]
      if (v === undefined) delete next[k]
      if (Array.isArray(v) && v.length === 0) delete next[k]
    }
    if (targetKind === 'jar') {
      delete next.answer
    }
    onChange(Object.keys(next).length > 0 ? next : undefined)
  }

  const sameTrinketCandidates =
    targetKind === 'qubit'
      ? candidateQubits.filter((q) => !q.deletedAt && !q.validTo)
      : []

  const selectedAnswerQubit = value?.answer
    ? sameTrinketCandidates.find((q) => q.id === value.answer?.qubitId)
    : undefined

  return (
    <div className="space-y-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold text-[var(--color-ink)]">Show when</p>
          <p className="text-[11px] text-[var(--color-ink-soft)]">
            {value ? describeShowWhenRule(value) : 'Always shown'}
          </p>
        </div>
        {value && (
          <button
            type="button"
            onClick={() => {
              setMonthDaysText('')
              setChapterDaysText('')
              onChange(undefined)
            }}
            className="text-[11px] font-semibold px-2.5 py-1 rounded-lg border border-[var(--color-line)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
          >
            Always show
          </button>
        )}
      </div>

      {/* Weekdays */}
      <div>
        <span className="block text-[11px] font-semibold text-[var(--color-ink-soft)] mb-1">
          Days of week
        </span>
        <div className="flex flex-wrap gap-1">
          {WEEKDAYS.map((wd) => {
            const selected = Boolean(value?.weekdays?.includes(wd.idx))
            return (
              <button
                key={wd.idx}
                type="button"
                onClick={() => {
                  const cur = value?.weekdays ?? []
                  const next = selected
                    ? cur.filter((d) => d !== wd.idx)
                    : [...cur, wd.idx]
                  patchRule({ weekdays: next.length ? next : undefined })
                }}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold border transition-colors ${
                  selected
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                    : 'bg-[var(--color-surface)] text-[var(--color-ink-soft)] border-[var(--color-line)]'
                }`}
              >
                {wd.short}
              </button>
            )
          })}
        </div>
      </div>

      {/* Time window */}
      <div className="grid grid-cols-2 gap-2">
        <label className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
          Time window from
          <input
            type="time"
            value={value?.timeWindow?.from ?? ''}
            onChange={(e) => {
              const from = e.target.value
              const to = value?.timeWindow?.to ?? ''
              if (!from && !to) patchRule({ timeWindow: undefined })
              else patchRule({ timeWindow: { from: from || '00:00', to: to || '23:59' } })
            }}
            className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
          />
        </label>
        <label className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
          Time window to
          <input
            type="time"
            value={value?.timeWindow?.to ?? ''}
            onChange={(e) => {
              const to = e.target.value
              const from = value?.timeWindow?.from ?? ''
              if (!from && !to) patchRule({ timeWindow: undefined })
              else patchRule({ timeWindow: { from: from || '00:00', to: to || '23:59' } })
            }}
            className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
          />
        </label>
      </div>
      {targetKind === 'jar' && value?.timeWindow && (
        <p className="text-[10px] text-[var(--color-ink-soft)]">
          Live Home window only: inactive jars appear muted on Home and are always reachable during Day Review.
        </p>
      )}

      {/* Month days & Chapter day */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <label className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
          Days of month (1-31)
          <input
            type="text"
            value={monthDaysText}
            placeholder="e.g. 1, 15"
            onChange={(e) => {
              setMonthDaysText(e.target.value)
              const parsed = parseNumberList(e.target.value, 1, 31)
              patchRule({ monthDays: parsed.length ? parsed : undefined })
            }}
            className="mt-1 w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
          />
        </label>
        <div className="space-y-1">
          <span className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
            Chapter day
          </span>
          <div className="flex gap-1.5">
            <select
              value={value?.chapterDay?.from ?? 'start'}
              onChange={(e) => {
                const days = value?.chapterDay?.days ?? parseNumberList(chapterDaysText, 1, 90)
                if (!days.length) return
                patchRule({
                  chapterDay: { from: e.target.value as 'start' | 'end', days },
                })
              }}
              className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
            >
              <option value="start">From start</option>
              <option value="end">From end</option>
            </select>
            <input
              type="text"
              value={chapterDaysText}
              placeholder="e.g. 1, 7"
              onChange={(e) => {
                setChapterDaysText(e.target.value)
                const parsed = parseNumberList(e.target.value, 1, 90)
                patchRule({
                  chapterDay: parsed.length
                    ? { from: value?.chapterDay?.from ?? 'start', days: parsed }
                    : undefined,
                })
              }}
              className="flex-1 min-w-0 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
            />
          </div>
        </div>
      </div>

      {/* Cycle active */}
      {showCycleOption && (
        <label className="flex items-center gap-2 text-xs text-[var(--color-ink)]">
          <input
            type="checkbox"
            checked={Boolean(value?.cycleActive)}
            onChange={(e) => patchRule({ cycleActive: e.target.checked ? true : undefined })}
          />
          <span>Only when period tracking is active on this day</span>
        </label>
      )}

      {/* Answer rule — qubits inside same trinket only */}
      {targetKind === 'qubit' && sameTrinketCandidates.length > 0 && (
        <div className="space-y-2 pt-2 border-t border-[var(--color-line)]">
          <span className="block text-[11px] font-semibold text-[var(--color-ink-soft)]">
            Show based on another qubit in this trinket
          </span>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
            <select
              value={value?.answer?.qubitId ?? ''}
              onChange={(e) => {
                const qubitId = e.target.value
                if (!qubitId) {
                  patchRule({ answer: undefined })
                  return
                }
                const target = sameTrinketCandidates.find((q) => q.id === qubitId)
                patchRule({
                  answer: {
                    qubitId,
                    op: target?.kind === 'yesno' ? 'eq' : 'truthy',
                    value: target?.kind === 'yesno' ? true : undefined,
                  },
                })
              }}
              className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
            >
              <option value="">No qubit condition</option>
              {sameTrinketCandidates.map((q) => (
                <option key={q.id} value={q.id}>
                  {q.title} ({q.kind})
                </option>
              ))}
            </select>

            {value?.answer && (
              <select
                value={value.answer.op}
                onChange={(e) => {
                  const op = e.target.value as 'truthy' | 'eq' | 'in'
                  patchRule({
                    answer: {
                      qubitId: value.answer!.qubitId,
                      op,
                      value: op === 'truthy' ? undefined : op === 'in' ? [] : value.answer!.value,
                    },
                  })
                }}
                className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
              >
                <option value="truthy">Is answered</option>
                <option value="eq">Equals</option>
                <option value="in">Matches one of</option>
              </select>
            )}
          </div>

          {value?.answer && value.answer.op !== 'truthy' && selectedAnswerQubit && (
            <div className="pt-1">
              {selectedAnswerQubit.kind === 'yesno' && value.answer.op === 'eq' ? (
                <select
                  value={value.answer.value === false ? 'false' : 'true'}
                  onChange={(e) =>
                    patchRule({
                      answer: {
                        ...value.answer!,
                        value: e.target.value === 'true',
                      },
                    })
                  }
                  className="rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
                >
                  <option value="true">Yes</option>
                  <option value="false">No</option>
                </select>
              ) : selectedAnswerQubit.kind === 'library' ? (
                <div className="flex flex-wrap gap-1">
                  {(
                    itemsByLibrary[(selectedAnswerQubit.config as LibraryQubitConfig).libraryId] ??
                    []
                  ).map((item) => {
                    const selectedList = Array.isArray(value.answer?.value)
                      ? (value.answer!.value as string[])
                      : value.answer?.value
                        ? [String(value.answer.value)]
                        : []
                    const active = selectedList.includes(item.id)
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          if (value.answer!.op === 'eq') {
                            patchRule({
                              answer: { ...value.answer!, value: item.id },
                            })
                          } else {
                            const next = active
                              ? selectedList.filter((id) => id !== item.id)
                              : [...selectedList, item.id]
                            patchRule({
                              answer: { ...value.answer!, value: next },
                            })
                          }
                        }}
                        className={`px-2 py-0.5 rounded-full text-[11px] border ${
                          active
                            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                            : 'bg-[var(--color-surface)] text-[var(--color-ink)] border-[var(--color-line)]'
                        }`}
                      >
                        {item.name}
                      </button>
                    )
                  })}
                </div>
              ) : (
                <input
                  type="text"
                  value={
                    Array.isArray(value.answer.value)
                      ? value.answer.value.join(', ')
                      : String(value.answer.value ?? '')
                  }
                  placeholder={value.answer.op === 'in' ? 'Comma-separated values' : 'Exact value'}
                  onChange={(e) => {
                    const raw = e.target.value
                    const nextVal =
                      value.answer!.op === 'in'
                        ? raw
                            .split(',')
                            .map((s) => s.trim())
                            .filter(Boolean)
                        : selectedAnswerQubit.kind === 'number' || selectedAnswerQubit.kind === 'scale'
                          ? Number(raw)
                          : raw
                    patchRule({
                      answer: { ...value.answer!, value: nextVal },
                    })
                  }}
                  className="w-full rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] px-2 py-1 text-xs text-[var(--color-ink)]"
                />
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
