import React, { useState } from 'react'
import { X } from 'lucide-react'
import type {
  Item,
  LibraryQubitConfig,
  Qubit,
  ShowWhenOp,
  ShowWhenRule,
} from '../../data/types'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { getChoiceConfig } from '../../core/choice'
import { useBackLayer } from '../hooks/useBackLayer'

interface ShowWhenEditorProps {
  value?: ShowWhenRule
  targetKind: 'jar' | 'trinket' | 'qubit'
  candidateQubits?: Qubit[]
  itemsByLibrary?: Record<string, Item[]>
  showCycleOption: boolean
  onChange: (rule: ShowWhenRule | undefined) => void
}

type RulePopupKind =
  | 'weekdays'
  | 'timeWindow'
  | 'monthDays'
  | 'chapterDay'
  | 'exactDate'
  | 'yearDate'
  | 'answer'
  | null

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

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

function formatWeekdaysText(days?: number[]): string | null {
  if (!days || days.length === 0) return null
  return WEEKDAYS.filter((w) => days.includes(w.idx))
    .map((w) => w.short)
    .join(', ')
}

export const ShowWhenEditor: React.FC<ShowWhenEditorProps> = ({
  value,
  targetKind,
  candidateQubits = [],
  itemsByLibrary = {},
  showCycleOption,
  onChange,
}) => {
  const [masterEnabled, setMasterEnabled] = useState<boolean>(() => Boolean(value))
  const [popup, setPopup] = useState<RulePopupKind>(null)

  const [draftWeekdays, setDraftWeekdays] = useState<number[]>([])
  const [draftFrom, setDraftFrom] = useState('09:00')
  const [draftTo, setDraftTo] = useState('17:00')
  const [draftMonthDaysText, setDraftMonthDaysText] = useState('')
  const [draftChapterFrom, setDraftChapterFrom] = useState<'start' | 'end'>('start')
  const [draftChapterDaysText, setDraftChapterDaysText] = useState('')
  const [draftExactDate, setDraftExactDate] = useState('')
  const [draftYearMonth, setDraftYearMonth] = useState<number>(1)
  const [draftYearDay, setDraftYearDay] = useState<number>(1)
  const [draftAnsQubitId, setDraftAnsQubitId] = useState('')
  const [draftAnsOp, setDraftAnsOp] = useState<ShowWhenOp>('truthy')
  const [draftAnsVal, setDraftAnsVal] = useState<string>('')

  useBackLayer(popup !== null, () => setPopup(null), { scrollLock: true })

  const enabled = masterEnabled || Boolean(value)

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

  const openPopup = (kind: Exclude<RulePopupKind, null>) => {
    if (kind === 'weekdays') {
      setDraftWeekdays(value?.weekdays ?? [1, 2, 3, 4, 5])
    } else if (kind === 'timeWindow') {
      setDraftFrom(value?.timeWindow?.from ?? '09:00')
      setDraftTo(value?.timeWindow?.to ?? '17:00')
    } else if (kind === 'monthDays') {
      setDraftMonthDaysText((value?.monthDays ?? [1]).join(', '))
    } else if (kind === 'chapterDay') {
      setDraftChapterFrom(value?.chapterDay?.from ?? 'start')
      setDraftChapterDaysText((value?.chapterDay?.days ?? [1]).join(', '))
    } else if (kind === 'exactDate') {
      setDraftExactDate(value?.date ?? '')
    } else if (kind === 'yearDate') {
      setDraftYearMonth(value?.yearDate?.month ?? 1)
      setDraftYearDay(value?.yearDate?.day ?? 1)
    } else if (kind === 'answer') {
      if (sameTrinketCandidates.length === 0) return
      const firstId = value?.answer?.qubitId ?? sameTrinketCandidates[0]?.id ?? ''
      setDraftAnsQubitId(firstId)
      setDraftAnsOp(value?.answer?.op ?? 'truthy')
      setDraftAnsVal(
        Array.isArray(value?.answer?.value)
          ? value!.answer!.value.map(String).join(', ')
          : value?.answer?.value !== undefined
            ? String(value.answer.value)
            : ''
      )
    }
    setPopup(kind)
  }

  const handleConfirmPopup = () => {
    if (popup === 'weekdays') {
      patchRule({ weekdays: draftWeekdays.length > 0 ? draftWeekdays : undefined })
    } else if (popup === 'timeWindow') {
      patchRule({ timeWindow: { from: draftFrom, to: draftTo } })
    } else if (popup === 'monthDays') {
      const parsed = parseNumberList(draftMonthDaysText, 1, 31)
      patchRule({ monthDays: parsed.length > 0 ? parsed : undefined })
    } else if (popup === 'chapterDay') {
      const parsed = parseNumberList(draftChapterDaysText, 1, 45)
      patchRule({
        chapterDay: parsed.length > 0 ? { from: draftChapterFrom, days: parsed } : undefined,
      })
    } else if (popup === 'exactDate') {
      patchRule({ date: draftExactDate.trim() || undefined })
    } else if (popup === 'yearDate') {
      patchRule({
        yearDate: {
          month: Math.min(12, Math.max(1, draftYearMonth)),
          day: Math.min(31, Math.max(1, draftYearDay)),
        },
      })
    } else if (popup === 'answer' && draftAnsQubitId) {
      const targetQ = sameTrinketCandidates.find((q) => q.id === draftAnsQubitId)
      let parsedVal: boolean | number | string | Array<string | number> | undefined
      if (draftAnsOp !== 'truthy') {
        if (targetQ?.kind === 'yesno') {
          parsedVal = draftAnsVal !== 'false'
        } else if (targetQ?.kind === 'number' || targetQ?.kind === 'scale') {
          const n = Number(draftAnsVal)
          parsedVal = Number.isFinite(n) ? n : 0
        } else if (draftAnsOp === 'in') {
          parsedVal = draftAnsVal
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        } else {
          parsedVal = draftAnsVal
        }
      }
      patchRule({
        answer: {
          qubitId: draftAnsQubitId,
          op: draftAnsOp,
          ...(parsedVal !== undefined ? { value: parsedVal } : {}),
        },
      })
    }
    setPopup(null)
  }

  const handleClearPopupRule = () => {
    if (popup === 'weekdays') patchRule({ weekdays: undefined })
    else if (popup === 'timeWindow') patchRule({ timeWindow: undefined })
    else if (popup === 'monthDays') patchRule({ monthDays: undefined })
    else if (popup === 'chapterDay') patchRule({ chapterDay: undefined })
    else if (popup === 'exactDate') patchRule({ date: undefined })
    else if (popup === 'yearDate') patchRule({ yearDate: undefined })
    else if (popup === 'answer') patchRule({ answer: undefined })
    setPopup(null)
  }

  const selectedRefQ = sameTrinketCandidates.find((q) => q.id === draftAnsQubitId)
  const selectedRefLibItems =
    selectedRefQ?.kind === 'library'
      ? itemsByLibrary[(selectedRefQ.config as LibraryQubitConfig).libraryId ?? ''] ?? []
      : selectedRefQ?.kind === 'choice'
        ? (getChoiceConfig(selectedRefQ)?.options ?? [])
            .filter((o) => !o.retired)
            .map((o) => ({ id: o.id, name: o.title }))
        : []

  const weekdaysSummary = formatWeekdaysText(value?.weekdays)
  const timeSummary = value?.timeWindow
    ? `${value.timeWindow.from}–${value.timeWindow.to}`
    : null
  const monthDaysSummary =
    value?.monthDays && value.monthDays.length > 0 ? value.monthDays.join(', ') : null
  const chapterSummary = value?.chapterDay
    ? `Day ${value.chapterDay.days.join(', ')} from ${value.chapterDay.from}`
    : null
  const exactDateSummary = value?.date ? value.date : null
  const yearDateSummary = value?.yearDate
    ? `${MONTHS[(value.yearDate.month - 1) % 12] ?? value.yearDate.month} ${value.yearDate.day}`
    : null
  const answerSummary = (() => {
    if (!value?.answer) return null
    const q = candidateQubits.find((c) => c.id === value.answer?.qubitId)
    const name = q ? q.title : 'Field'
    if (value.answer.op === 'truthy') return `${name} is filled / Yes`
    if (value.answer.op === 'in') {
      const choiceOpts = q?.kind === 'choice' ? getChoiceConfig(q)?.options ?? [] : []
      const list = Array.isArray(value.answer.value)
        ? value.answer.value.map((v) => {
            const match = choiceOpts.find((o) => o.id === String(v))
            return match ? match.title : String(v)
          }).join(', ')
        : String(value.answer.value ?? '')
      return `${name} in [${list}]`
    }
    return `${name} = ${String(value.answer.value ?? '')}`
  })()

  const renderConditionPill = (opts: {
    label: string
    active: boolean
    summary: string | null
    disabled?: boolean
    disabledHint?: string
    onClick: () => void
  }) => (
    <div className="flex flex-col gap-1 min-w-0">
      <button
        type="button"
        disabled={opts.disabled}
        aria-pressed={opts.active}
        onClick={opts.onClick}
        className={`w-full px-2.5 py-1.5 rounded-xl border text-[11px] font-bold text-left transition-colors break-words disabled:opacity-45 ${
          opts.active
            ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
            : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)] hover:border-[var(--color-accent)]/60'
        }`}
      >
        {opts.label}
      </button>
      {opts.summary && (
        <span className="px-1 text-[10px] font-medium text-[var(--color-accent)] break-words leading-snug">
          {opts.summary}
        </span>
      )}
      {!opts.summary && opts.disabled && opts.disabledHint && (
        <span className="px-1 text-[10px] text-[var(--color-ink-soft)] break-words leading-snug">
          {opts.disabledHint}
        </span>
      )}
    </div>
  )

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--color-ink)]">
          <input
            type="checkbox"
            checked={enabled}
            onChange={(e) => {
              const nextChecked = e.target.checked
              setMasterEnabled(nextChecked)
              if (!nextChecked) {
                onChange(undefined)
              }
            }}
          />
          <span>Conditional display</span>
        </label>
      </div>

      {enabled && (
        <div className="grid grid-cols-2 gap-2 pt-0.5">
          {renderConditionPill({
            label: 'Day of week',
            active: Boolean(weekdaysSummary),
            summary: weekdaysSummary,
            onClick: () => openPopup('weekdays'),
          })}

          {renderConditionPill({
            label: 'Time window',
            active: Boolean(timeSummary),
            summary: timeSummary,
            onClick: () => openPopup('timeWindow'),
          })}

          {renderConditionPill({
            label: 'Day of month',
            active: Boolean(monthDaysSummary),
            summary: monthDaysSummary,
            onClick: () => openPopup('monthDays'),
          })}

          {renderConditionPill({
            label: 'Chapter day',
            active: Boolean(chapterSummary),
            summary: chapterSummary,
            onClick: () => openPopup('chapterDay'),
          })}

          {renderConditionPill({
            label: 'Exact date',
            active: Boolean(exactDateSummary),
            summary: exactDateSummary,
            onClick: () => openPopup('exactDate'),
          })}

          {renderConditionPill({
            label: 'Annual date',
            active: Boolean(yearDateSummary),
            summary: yearDateSummary,
            onClick: () => openPopup('yearDate'),
          })}

          {showCycleOption &&
            renderConditionPill({
              label:
                value?.cycleActive === false
                  ? 'No period active'
                  : 'Cycle active',
              active: value?.cycleActive !== undefined,
              summary:
                value?.cycleActive === true
                  ? 'Only during cycle days'
                  : value?.cycleActive === false
                    ? 'Only when no period is active'
                    : null,
              onClick: () =>
                patchRule({
                  cycleActive:
                    value?.cycleActive === undefined
                      ? true
                      : value.cycleActive === true
                        ? false
                        : undefined,
                }),
            })}

          {targetKind === 'qubit' &&
            renderConditionPill({
              label: 'When answer',
              active: Boolean(value?.answer),
              summary: answerSummary,
              disabled: sameTrinketCandidates.length === 0,
              disabledHint:
                sameTrinketCandidates.length === 0
                  ? 'Add another qubit to this trinket first'
                  : undefined,
              onClick: () => openPopup('answer'),
            })}
        </div>
      )}

      {/* Focused Rule Config Pop-Up */}
      {popup && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[var(--color-ink)]/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Configure conditional display rule"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPopup(null)
          }}
        >
          <div className="w-full max-w-xs rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--color-line)] pb-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--color-ink)]">
                {popup === 'weekdays'
                  ? 'Day of week'
                  : popup === 'timeWindow'
                    ? 'Time window'
                    : popup === 'monthDays'
                      ? 'Day of month'
                      : popup === 'chapterDay'
                        ? 'Chapter day'
                        : popup === 'exactDate'
                          ? 'Exact date'
                          : popup === 'yearDate'
                            ? 'Annual date'
                            : 'When answer'}
              </h4>
              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close')}
                onClick={() => setPopup(null)}
                className="p-1 rounded-full text-[var(--color-ink-soft)]"
              >
                <X size={14} />
              </button>
            </div>

            {popup === 'weekdays' && (
              <div className="flex flex-wrap gap-1.5">
                {WEEKDAYS.map((wd) => {
                  const active = draftWeekdays.includes(wd.idx)
                  return (
                    <button
                      key={wd.idx}
                      type="button"
                      onClick={() =>
                        setDraftWeekdays((prev) =>
                          prev.includes(wd.idx)
                            ? prev.filter((d) => d !== wd.idx)
                            : [...prev, wd.idx]
                        )
                      }
                      className={`px-2.5 py-1 rounded-full border text-xs font-semibold ${
                        active
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                          : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink)]'
                      }`}
                    >
                      {wd.short}
                    </button>
                  )
                })}
              </div>
            )}

            {popup === 'timeWindow' && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="text-[var(--color-ink-soft)] font-semibold">
                  From
                  <input
                    type="time"
                    value={draftFrom}
                    onChange={(e) => setDraftFrom(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1.5 text-xs text-[var(--color-ink)]"
                  />
                </label>
                <label className="text-[var(--color-ink-soft)] font-semibold">
                  To
                  <input
                    type="time"
                    value={draftTo}
                    onChange={(e) => setDraftTo(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1.5 text-xs text-[var(--color-ink)]"
                  />
                </label>
              </div>
            )}

            {popup === 'monthDays' && (
              <label className="block text-xs font-semibold text-[var(--color-ink-soft)]">
                Dates of month (1-31, comma-separated)
                <input
                  type="text"
                  value={draftMonthDaysText}
                  placeholder="1, 15, 31"
                  onChange={(e) => setDraftMonthDaysText(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                />
              </label>
            )}

            {popup === 'chapterDay' && (
              <div className="space-y-2 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--color-ink-soft)]">Count from</span>
                  <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5">
                    {(
                      [
                        { id: 'start', label: 'Start' },
                        { id: 'end', label: 'End' },
                      ] as const
                    ).map((opt) => {
                      const active = draftChapterFrom === opt.id
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          onClick={() => setDraftChapterFrom(opt.id)}
                          className={`px-2.5 py-0.5 rounded-lg text-[11px] font-bold ${
                            active
                              ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                              : 'text-[var(--color-ink-soft)]'
                          }`}
                        >
                          {opt.label}
                        </button>
                      )
                    })}
                  </div>
                </div>
                <label className="block font-semibold text-[var(--color-ink-soft)]">
                  Day numbers
                  <input
                    type="text"
                    value={draftChapterDaysText}
                    placeholder="1, 7, 14"
                    onChange={(e) => setDraftChapterDaysText(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                  />
                </label>
              </div>
            )}

            {popup === 'exactDate' && (
              <label className="block text-xs font-semibold text-[var(--color-ink-soft)]">
                Show only on date
                <input
                  type="date"
                  value={draftExactDate}
                  onChange={(e) => setDraftExactDate(e.target.value)}
                  className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                />
              </label>
            )}

            {popup === 'yearDate' && (
              <div className="grid grid-cols-2 gap-2 text-xs">
                <label className="font-semibold text-[var(--color-ink-soft)]">
                  Month
                  <select
                    aria-label="Annual month"
                    value={draftYearMonth}
                    onChange={(e) => setDraftYearMonth(Number(e.target.value))}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2 py-1.5 text-xs text-[var(--color-ink)]"
                  >
                    {MONTHS.map((m, idx) => (
                      <option key={m} value={idx + 1}>
                        {m}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="font-semibold text-[var(--color-ink-soft)]">
                  Day
                  <input
                    type="number"
                    min={1}
                    max={31}
                    value={draftYearDay}
                    onChange={(e) => setDraftYearDay(Number(e.target.value || 1))}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                  />
                </label>
              </div>
            )}

            {popup === 'answer' && (
              <div className="space-y-2 text-xs">
                <select
                  aria-label="Target sibling qubit"
                  value={draftAnsQubitId}
                  onChange={(e) => setDraftAnsQubitId(e.target.value)}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                >
                  {sameTrinketCandidates.map((q) => (
                    <option key={q.id} value={q.id}>
                      {q.title}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5 gap-0.5">
                  {(
                    [
                      { id: 'truthy', label: 'Filled / Yes' },
                      { id: 'eq', label: 'Equals' },
                      { id: 'in', label: 'Any of' },
                    ] as const
                  ).map((opt) => {
                    const active = draftAnsOp === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        aria-pressed={active}
                        onClick={() => setDraftAnsOp(opt.id)}
                        className={`px-1.5 py-1 rounded-lg text-[11px] font-bold ${
                          active
                            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                            : 'text-[var(--color-ink-soft)]'
                        }`}
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
                {draftAnsOp !== 'truthy' &&
                  (selectedRefLibItems.length > 0 ? (
                    draftAnsOp === 'in' ? (
                      <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-2">
                        {selectedRefLibItems.map((it) => {
                          const selectedSet = new Set(
                            draftAnsVal
                              .split(',')
                              .map((s) => s.trim())
                              .filter(Boolean)
                          )
                          const checked = selectedSet.has(it.id)
                          return (
                            <button
                              key={it.id}
                              type="button"
                              aria-pressed={checked}
                              onClick={() => {
                                if (checked) selectedSet.delete(it.id)
                                else selectedSet.add(it.id)
                                setDraftAnsVal(Array.from(selectedSet).join(', '))
                              }}
                              className={`px-2 py-1 rounded-full border text-[11px] font-semibold ${
                                checked
                                  ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                                  : 'border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)]'
                              }`}
                            >
                              {it.name}
                            </button>
                          )
                        })}
                      </div>
                    ) : (
                      <select
                        aria-label="Expected item"
                        value={draftAnsVal}
                        onChange={(e) => setDraftAnsVal(e.target.value)}
                        className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                      >
                        <option value="">Choose item...</option>
                        {selectedRefLibItems.map((it) => (
                          <option key={it.id} value={it.id}>
                            {it.name}
                          </option>
                        ))}
                      </select>
                    )
                  ) : selectedRefQ?.kind === 'yesno' ? (
                    <div className="inline-flex rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-0.5">
                      {(
                        [
                          { id: 'true', label: 'Yes' },
                          { id: 'false', label: 'No' },
                        ] as const
                      ).map((opt) => {
                        const active = (draftAnsVal || 'true') === opt.id
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            aria-pressed={active}
                            onClick={() => setDraftAnsVal(opt.id)}
                            className={`px-3 py-1 rounded-lg text-[11px] font-bold ${
                              active
                                ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                                : 'text-[var(--color-ink-soft)]'
                            }`}
                          >
                            {opt.label}
                          </button>
                        )
                      })}
                    </div>
                  ) : (
                    <input
                      type="text"
                      value={draftAnsVal}
                      placeholder={draftAnsOp === 'in' ? 'val1, val2...' : 'Value...'}
                      onChange={(e) => setDraftAnsVal(e.target.value)}
                      className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                    />
                  ))}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={handleClearPopupRule}
                className="px-2.5 py-1.5 rounded-xl border border-[var(--color-danger)]/40 text-xs font-semibold text-[var(--color-danger)]"
              >
                Clear
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPopup(null)}
                  className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPopup}
                  className="px-4 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
                >
                  Apply
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
