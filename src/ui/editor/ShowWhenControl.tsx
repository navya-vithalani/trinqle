import React, { useState } from 'react'
import type {
  Part,
  ShowWhenRule,
  Library,
  Item,
  LibraryConfig,
  ScaleConfig,
} from '../../data/types'

type ConditionKind =
  | 'always'
  | 'answered'
  | 'equals'
  | 'oneOf'
  | 'cycle'
  | 'weekdays'
  | 'chapterDay'
  | 'monthDays'
  | 'yearDate'
  | 'exactDate'

interface ShowWhenControlProps {
  value?: ShowWhenRule
  candidateParts: Part[]
  libraries: Library[]
  itemsByLibrary: Record<string, Item[]>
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

const MONTHS = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
]

function detectConditionKind(rule?: ShowWhenRule): ConditionKind {
  if (!rule) return 'always'
  if (rule.cycleActive) return 'cycle'
  if (rule.weekdays) return 'weekdays'
  if (rule.chapterDay) return 'chapterDay'
  if (rule.monthDays) return 'monthDays'
  if (rule.yearDate) return 'yearDate'
  if (rule.date !== undefined) return 'exactDate'
  if (rule.partId) {
    if (rule.op === 'in') return 'oneOf'
    if (rule.op === 'eq') return 'equals'
    return 'answered'
  }
  return 'always'
}

export const ShowWhenControl: React.FC<ShowWhenControlProps> = ({
  value,
  candidateParts,
  itemsByLibrary,
  showCycleOption,
  onChange,
}) => {
  const kind = detectConditionKind(value)
  const [chapterDayDraft, setChapterDayDraft] = useState('')
  const [monthDayDraft, setMonthDayDraft] = useState('')

  const answerableParts = candidateParts.filter((p) => p.kind !== 'text' && p.kind !== 'timerange')
  const anyParts = candidateParts

  const handleKindChange = (nextKind: ConditionKind) => {
    if (nextKind === 'always') {
      onChange(undefined)
    } else if (nextKind === 'answered') {
      const firstId = anyParts[0]?.id
      onChange(firstId ? { partId: firstId, op: 'truthy' } : undefined)
    } else if (nextKind === 'equals') {
      const target = answerableParts[0] || anyParts[0]
      if (!target) return onChange(undefined)
      onChange({
        partId: target.id,
        op: 'eq',
        value: target.kind === 'yesno' ? true : target.kind === 'scale' || target.kind === 'number' ? 5 : '',
      })
    } else if (nextKind === 'oneOf') {
      const target = answerableParts[0] || anyParts[0]
      if (!target) return onChange(undefined)
      onChange({
        partId: target.id,
        op: 'in',
        value: [],
      })
    } else if (nextKind === 'cycle') {
      onChange({ cycleActive: true })
    } else if (nextKind === 'weekdays') {
      onChange({ weekdays: [0, 6] })
    } else if (nextKind === 'chapterDay') {
      onChange({ chapterDay: { from: 'start', days: [1] } })
    } else if (nextKind === 'monthDays') {
      onChange({ monthDays: [1] })
    } else if (nextKind === 'yearDate') {
      onChange({ yearDate: { month: 1, day: 1 } })
    } else if (nextKind === 'exactDate') {
      onChange({ date: '' })
    }
  }

  const selectedRefPart = candidateParts.find((p) => p.id === value?.partId)
  const refLibId =
    selectedRefPart?.kind === 'library'
      ? (selectedRefPart.config as Partial<LibraryConfig> | undefined)?.libraryId || ''
      : ''
  const refLibItems = refLibId ? itemsByLibrary[refLibId] || [] : []

  const toggleWeekday = (wd: number) => {
    const cur = value?.weekdays || []
    const next = cur.includes(wd) ? cur.filter((d) => d !== wd) : [...cur, wd]
    onChange({ weekdays: next })
  }

  const addChapterDayNum = () => {
    const n = parseInt(chapterDayDraft, 10)
    if (!Number.isFinite(n) || n < 1) return
    const cur = value?.chapterDay || { from: 'start' as const, days: [] }
    const days = cur.days.includes(n) ? cur.days : [...cur.days, n].sort((a, b) => a - b)
    onChange({ chapterDay: { ...cur, days } })
    setChapterDayDraft('')
  }

  const removeChapterDayNum = (n: number) => {
    const cur = value?.chapterDay
    if (!cur) return
    onChange({ chapterDay: { ...cur, days: cur.days.filter((d) => d !== n) } })
  }

  const toggleMonthDay = (dayNum: number) => {
    const cur = value?.monthDays || []
    const next = cur.includes(dayNum)
      ? cur.filter((d) => d !== dayNum)
      : [...cur, dayNum].sort((a, b) => a - b)
    onChange({ monthDays: next })
  }

  const addCustomMonthDay = () => {
    const n = parseInt(monthDayDraft, 10)
    if (!Number.isFinite(n) || n < 1 || n > 31) return
    const cur = value?.monthDays || []
    if (!cur.includes(n)) {
      onChange({ monthDays: [...cur, n].sort((a, b) => a - b) })
    }
    setMonthDayDraft('')
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center gap-2">
        <span className="text-[11px] font-semibold text-[var(--color-ink-soft)] shrink-0">
          Show when
        </span>
        <select
          aria-label="Show when"
          value={kind}
          onChange={(e) => handleKindChange(e.target.value as ConditionKind)}
          className="flex-1 min-w-0 max-w-full truncate px-2.5 py-1.5 text-xs font-medium rounded-[var(--radius-s)] bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-ink)]"
        >
          <option value="always">Always</option>
          {anyParts.length > 0 && (
            <>
              <option value="answered">When another part is answered</option>
              <option value="equals">When another part equals a value</option>
              <option value="oneOf">When another part is one of several</option>
            </>
          )}
          {showCycleOption && <option value="cycle">While a period is active</option>}
          <option value="weekdays">On certain weekdays</option>
          <option value="chapterDay">On certain chapter days</option>
          <option value="monthDays">On certain days of month</option>
          <option value="yearDate">On a yearly date</option>
          <option value="exactDate">Once on an exact date</option>
        </select>
      </div>

      {/* Inline controls ONLY when not Always */}
      {(kind === 'answered' || kind === 'equals' || kind === 'oneOf') && (
        <div className="space-y-1.5 p-2 rounded-[var(--radius-s)] bg-[var(--color-bg)]/60 border border-[var(--color-line)]">
          <select
            value={value?.partId || ''}
            onChange={(e) => {
              const partId = e.target.value
              const p = candidateParts.find((c) => c.id === partId)
              if (kind === 'answered') {
                onChange({ partId, op: 'truthy' })
              } else if (kind === 'equals') {
                onChange({
                  partId,
                  op: 'eq',
                  value: p?.kind === 'yesno' ? true : p?.kind === 'scale' || p?.kind === 'number' ? 5 : '',
                })
              } else {
                onChange({ partId, op: 'in', value: [] })
              }
            }}
            className="w-full min-w-0 max-w-full truncate px-2 py-1 text-xs rounded-[var(--radius-s)] bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)]"
          >
            {candidateParts.map((p) => (
              <option key={p.id} value={p.id}>
                {p.label} ({p.kind})
              </option>
            ))}
          </select>

          {kind === 'equals' && selectedRefPart && (
            <div>
              {selectedRefPart.kind === 'yesno' ? (
                <div className="flex gap-1.5">
                  {[true, false].map((boolVal) => (
                    <button
                      key={String(boolVal)}
                      type="button"
                      onClick={() =>
                        onChange({ partId: selectedRefPart.id, op: 'eq', value: boolVal })
                      }
                      className={`flex-1 py-1 rounded-[var(--radius-s)] text-xs font-bold border ${
                        value?.value === boolVal
                          ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                          : 'bg-[var(--color-surface)] text-[var(--color-ink)] border-[var(--color-line)]'
                      }`}
                    >
                      {boolVal ? 'Yes' : 'No'}
                    </button>
                  ))}
                </div>
              ) : selectedRefPart.kind === 'library' ? (
                <select
                  value={typeof value?.value === 'string' ? value.value : ''}
                  onChange={(e) =>
                    onChange({ partId: selectedRefPart.id, op: 'eq', value: e.target.value })
                  }
                  className="w-full min-w-0 max-w-full truncate px-2 py-1 text-xs rounded-[var(--radius-s)] bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)]"
                >
                  <option value="">Choose library item...</option>
                  {refLibItems.map((it) => (
                    <option key={it.id} value={it.id}>
                      {it.name}
                    </option>
                  ))}
                </select>
              ) : (
                <input
                  type="number"
                  min={selectedRefPart.kind === 'scale' ? 0 : undefined}
                  max={
                    selectedRefPart.kind === 'scale'
                      ? (selectedRefPart.config as Partial<ScaleConfig>)?.divisions ?? 10
                      : undefined
                  }
                  step="any"
                  value={value?.value !== undefined ? String(value.value) : ''}
                  onChange={(e) =>
                    onChange({
                      partId: selectedRefPart.id,
                      op: 'eq',
                      value: e.target.value === '' ? '' : Number(e.target.value),
                    })
                  }
                  placeholder="Exact value"
                  className="w-full px-2 py-1 text-xs rounded-[var(--radius-s)] bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)]"
                />
              )}
            </div>
          )}

          {kind === 'oneOf' && selectedRefPart && (
            <div>
              {selectedRefPart.kind === 'library' ? (
                <div className="flex flex-wrap gap-1">
                  {refLibItems.length === 0 ? (
                    <span className="text-[11px] text-[var(--color-ink-soft)]">
                      Add items to that library first.
                    </span>
                  ) : (
                    refLibItems.map((it) => {
                      const arr = Array.isArray(value?.value) ? value.value : []
                      const active = arr.includes(it.id)
                      return (
                        <button
                          key={it.id}
                          type="button"
                          onClick={() => {
                            const next = active
                              ? arr.filter((x) => x !== it.id)
                              : [...arr, it.id]
                            onChange({ partId: selectedRefPart.id, op: 'in', value: next })
                          }}
                          className={`px-2 py-0.5 rounded-full text-[11px] font-medium border ${
                            active
                              ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                              : 'bg-[var(--color-surface)] text-[var(--color-ink)] border-[var(--color-line)]'
                          }`}
                        >
                          {it.name}
                        </button>
                      )
                    })
                  )}
                </div>
              ) : (
                <input
                  type="text"
                  value={
                    Array.isArray(value?.value) ? value.value.map(String).join(', ') : ''
                  }
                  onChange={(e) => {
                    const tokens = e.target.value
                      .split(',')
                      .map((t) => t.trim())
                      .filter(Boolean)
                      .map((t) =>
                        selectedRefPart.kind === 'number' || selectedRefPart.kind === 'scale'
                          ? Number(t)
                          : t
                      )
                    onChange({ partId: selectedRefPart.id, op: 'in', value: tokens })
                  }}
                  placeholder="Values (e.g. 1, 2, 3)"
                  className="w-full px-2 py-1 text-xs rounded-[var(--radius-s)] bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)]"
                />
              )}
            </div>
          )}
        </div>
      )}

      {kind === 'weekdays' && (
        <div className="flex flex-wrap gap-1 p-2 rounded-[var(--radius-s)] bg-[var(--color-bg)]/60 border border-[var(--color-line)]">
          {WEEKDAYS.map((wd) => {
            const active = (value?.weekdays || []).includes(wd.idx)
            return (
              <button
                key={wd.idx}
                type="button"
                onClick={() => toggleWeekday(wd.idx)}
                className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                  active
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                    : 'bg-[var(--color-surface)] text-[var(--color-ink-soft)] border-[var(--color-line)]'
                }`}
              >
                {wd.short}
              </button>
            )
          })}
        </div>
      )}

      {kind === 'chapterDay' && (
        <div className="space-y-1.5 p-2 rounded-[var(--radius-s)] bg-[var(--color-bg)]/60 border border-[var(--color-line)]">
          <div className="flex gap-1.5">
            {(['start', 'end'] as const).map((dir) => (
              <button
                key={dir}
                type="button"
                onClick={() =>
                  onChange({
                    chapterDay: {
                      from: dir,
                      days: value?.chapterDay?.days || [1],
                    },
                  })
                }
                className={`flex-1 py-1 rounded-[var(--radius-s)] text-[11px] font-semibold border ${
                  (value?.chapterDay?.from || 'start') === dir
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                    : 'bg-[var(--color-surface)] text-[var(--color-ink)] border-[var(--color-line)]'
                }`}
              >
                {dir === 'start' ? 'From start' : 'From end'}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1 items-center">
            {(value?.chapterDay?.days || []).map((n) => (
              <button
                key={n}
                type="button"
                onClick={() => removeChapterDayNum(n)}
                className="px-2 py-0.5 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-bold"
              >
                {n} ×
              </button>
            ))}
            <input
              type="number"
              min={1}
              value={chapterDayDraft}
              onChange={(e) => setChapterDayDraft(e.target.value)}
              placeholder="Day #"
              className="w-14 px-2 py-0.5 text-xs rounded-[var(--radius-s)] bg-[var(--color-surface)] border border-[var(--color-line)]"
            />
            <button
              type="button"
              onClick={addChapterDayNum}
              className="px-2 py-0.5 rounded-[var(--radius-s)] bg-[var(--color-surface)] border border-[var(--color-line)] text-[11px] font-semibold"
            >
              Add
            </button>
          </div>
        </div>
      )}

      {kind === 'monthDays' && (
        <div className="space-y-1.5 p-2 rounded-[var(--radius-s)] bg-[var(--color-bg)]/60 border border-[var(--color-line)]">
          <div className="flex flex-wrap gap-1 items-center">
            {[1, 5, 10, 15, 20, 28, 31].map((dNum) => {
              const active = (value?.monthDays || []).includes(dNum)
              return (
                <button
                  key={dNum}
                  type="button"
                  onClick={() => toggleMonthDay(dNum)}
                  className={`px-2 py-0.5 rounded text-[11px] font-semibold border ${
                    active
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)] border-[var(--color-accent)]'
                      : 'bg-[var(--color-surface)] text-[var(--color-ink-soft)] border-[var(--color-line)]'
                  }`}
                >
                  {dNum}
                </button>
              )
            })}
            <input
              type="number"
              min={1}
              max={31}
              value={monthDayDraft}
              onChange={(e) => setMonthDayDraft(e.target.value)}
              placeholder="1-31"
              className="w-12 px-1.5 py-0.5 text-[11px] rounded bg-[var(--color-surface)] border border-[var(--color-line)]"
            />
            <button
              type="button"
              onClick={addCustomMonthDay}
              className="px-2 py-0.5 rounded bg-[var(--color-surface)] border border-[var(--color-line)] text-[11px] font-semibold"
            >
              +
            </button>
          </div>
        </div>
      )}

      {kind === 'yearDate' && (
        <div className="grid grid-cols-2 gap-1.5 p-2 rounded-[var(--radius-s)] bg-[var(--color-bg)]/60 border border-[var(--color-line)]">
          <select
            value={value?.yearDate?.month ?? 1}
            onChange={(e) =>
              onChange({
                yearDate: {
                  month: Number(e.target.value),
                  day: value?.yearDate?.day ?? 1,
                },
              })
            }
            className="px-2 py-1 text-xs rounded-[var(--radius-s)] bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)]"
          >
            {MONTHS.map((m, idx) => (
              <option key={m} value={idx + 1}>
                {m}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={1}
            max={31}
            value={value?.yearDate?.day ?? 1}
            onChange={(e) =>
              onChange({
                yearDate: {
                  month: value?.yearDate?.month ?? 1,
                  day: Math.max(1, Math.min(31, Number(e.target.value) || 1)),
                },
              })
            }
            className="px-2 py-1 text-xs rounded-[var(--radius-s)] bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)]"
          />
        </div>
      )}

      {kind === 'exactDate' && (
        <div className="p-2 rounded-[var(--radius-s)] bg-[var(--color-bg)]/60 border border-[var(--color-line)]">
          <input
            type="date"
            value={value?.date || ''}
            onChange={(e) => onChange({ date: e.target.value })}
            className="w-full px-2 py-1 text-xs rounded-[var(--radius-s)] bg-[var(--color-surface)] border border-[var(--color-line)] text-[var(--color-ink)]"
          />
        </div>
      )}
    </div>
  )
}
