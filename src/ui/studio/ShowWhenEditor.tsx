import React, { useState } from 'react'
import { X } from 'lucide-react'
import type {
  Item,
  LibraryQubitConfig,
  Qubit,
  ShowWhenOp,
  ShowWhenRule,
} from '../../data/types'
import { describeShowWhenRule } from '../../core/showWhen'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'

interface ShowWhenEditorProps {
  value?: ShowWhenRule
  targetKind: 'jar' | 'trinket' | 'qubit'
  candidateQubits?: Qubit[]
  itemsByLibrary?: Record<string, Item[]>
  showCycleOption: boolean
  onChange: (rule: ShowWhenRule | undefined) => void
}

type RulePopupKind = 'weekdays' | 'timeWindow' | 'monthDays' | 'chapterDay' | 'answer' | null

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
  const [masterEnabled, setMasterEnabled] = useState<boolean>(() => Boolean(value))
  const [popup, setPopup] = useState<RulePopupKind>(null)

  // Local dialog drafts
  const [draftWeekdays, setDraftWeekdays] = useState<number[]>([])
  const [draftFrom, setDraftFrom] = useState('09:00')
  const [draftTo, setDraftTo] = useState('17:00')
  const [draftMonthDaysText, setDraftMonthDaysText] = useState('')
  const [draftChapterFrom, setDraftChapterFrom] = useState<'start' | 'end'>('start')
  const [draftChapterDaysText, setDraftChapterDaysText] = useState('')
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

  const openPopup = (kind: RulePopupKind) => {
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
    } else if (kind === 'answer') {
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

  const toggleRuleCheckbox = (kind: Exclude<RulePopupKind, null>) => {
    const isChecked =
      kind === 'weekdays'
        ? Boolean(value?.weekdays?.length)
        : kind === 'timeWindow'
          ? Boolean(value?.timeWindow)
          : kind === 'monthDays'
            ? Boolean(value?.monthDays?.length)
            : kind === 'chapterDay'
              ? Boolean(value?.chapterDay)
              : Boolean(value?.answer)

    if (isChecked) {
      if (kind === 'weekdays') patchRule({ weekdays: undefined })
      else if (kind === 'timeWindow') patchRule({ timeWindow: undefined })
      else if (kind === 'monthDays') patchRule({ monthDays: undefined })
      else if (kind === 'chapterDay') patchRule({ chapterDay: undefined })
      else if (kind === 'answer') patchRule({ answer: undefined })
      return
    }
    openPopup(kind)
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

  const selectedRefQ = sameTrinketCandidates.find((q) => q.id === draftAnsQubitId)
  const selectedRefLibItems =
    selectedRefQ?.kind === 'library'
      ? itemsByLibrary[(selectedRefQ.config as LibraryQubitConfig).libraryId ?? ''] ?? []
      : []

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
          <span>Show when</span>
        </label>
        {value && (
          <span className="text-[11px] font-medium text-[var(--color-accent)] truncate max-w-[58%]">
            {describeShowWhenRule(value)}
          </span>
        )}
      </div>

      {enabled && (
        <div className="pl-5 grid grid-cols-2 gap-1.5 text-[11px]">
          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              id="sw-weekdays"
              checked={Boolean(value?.weekdays?.length)}
              onChange={() => toggleRuleCheckbox('weekdays')}
            />
            <button
              type="button"
              onClick={() => openPopup('weekdays')}
              className="text-left font-medium text-[var(--color-ink)] hover:text-[var(--color-accent)] truncate"
            >
              Day of week
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              id="sw-time"
              checked={Boolean(value?.timeWindow)}
              onChange={() => toggleRuleCheckbox('timeWindow')}
            />
            <button
              type="button"
              onClick={() => openPopup('timeWindow')}
              className="text-left font-medium text-[var(--color-ink)] hover:text-[var(--color-accent)] truncate"
            >
              Time window
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              id="sw-monthdays"
              checked={Boolean(value?.monthDays?.length)}
              onChange={() => toggleRuleCheckbox('monthDays')}
            />
            <button
              type="button"
              onClick={() => openPopup('monthDays')}
              className="text-left font-medium text-[var(--color-ink)] hover:text-[var(--color-accent)] truncate"
            >
              Day of month
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <input
              type="checkbox"
              id="sw-chapter"
              checked={Boolean(value?.chapterDay)}
              onChange={() => toggleRuleCheckbox('chapterDay')}
            />
            <button
              type="button"
              onClick={() => openPopup('chapterDay')}
              className="text-left font-medium text-[var(--color-ink)] hover:text-[var(--color-accent)] truncate"
            >
              Chapter day
            </button>
          </div>

          {showCycleOption && (
            <label className="flex items-center gap-1.5 font-medium text-[var(--color-ink)]">
              <input
                type="checkbox"
                checked={Boolean(value?.cycleActive)}
                onChange={(e) =>
                  patchRule({ cycleActive: e.target.checked ? true : undefined })
                }
              />
              <span>Cycle active</span>
            </label>
          )}

          {targetKind === 'qubit' && sameTrinketCandidates.length > 0 && (
            <div className="flex items-center gap-1.5">
              <input
                type="checkbox"
                id="sw-answer"
                checked={Boolean(value?.answer)}
                onChange={() => toggleRuleCheckbox('answer')}
              />
              <button
                type="button"
                onClick={() => openPopup('answer')}
                className="text-left font-medium text-[var(--color-ink)] hover:text-[var(--color-accent)] truncate"
              >
                Sibling answer
              </button>
            </div>
          )}
        </div>
      )}

      {/* Focused Rule Config Pop-Up */}
      {popup && (
        <div
          className="fixed inset-0 z-[75] flex items-center justify-center p-4 bg-[var(--color-ink)]/50 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          aria-label="Configure show when rule"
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
                        : 'Sibling answer'}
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
                <label className="block font-semibold text-[var(--color-ink-soft)]">
                  Count from
                  <select
                    value={draftChapterFrom}
                    onChange={(e) => setDraftChapterFrom(e.target.value as 'start' | 'end')}
                    className="mt-1 w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                  >
                    <option value="start">Start of chapter</option>
                    <option value="end">End of chapter (1 = last day)</option>
                  </select>
                </label>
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

            {popup === 'answer' && (
              <div className="space-y-2 text-xs">
                <select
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
                <select
                  value={draftAnsOp}
                  onChange={(e) => setDraftAnsOp(e.target.value as ShowWhenOp)}
                  className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                >
                  <option value="truthy">Is filled / Yes</option>
                  <option value="eq">Equals</option>
                  <option value="in">Matches any</option>
                </select>
                {draftAnsOp !== 'truthy' && (
                  selectedRefLibItems.length > 0 ? (
                    <select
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
                  ) : (
                    <input
                      type="text"
                      value={draftAnsVal}
                      placeholder="Value..."
                      onChange={(e) => setDraftAnsVal(e.target.value)}
                      className="w-full rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-xs text-[var(--color-ink)]"
                    />
                  )
                )}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-1">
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
      )}
    </div>
  )
}
