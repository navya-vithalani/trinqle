import React, { useMemo, useState } from 'react'
import { InlineDropdown } from '../components/InlineDropdown'
import { MessageSquareHeart, Plus, Trash2 } from 'lucide-react'
import {
  DEFAULT_GREETING_SETTINGS,
  type CustomGreetingLine,
  type GreetingChattiness,
  type GreetingTone,
  type GreetingTopicKey,
} from '../../core/greetingPrefs'
import { evaluateGreetings, type GreetingContext } from '../../core/greetings'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useSetting } from '../hooks/useSetting'

interface PiqsieGreetingsCardProps {
  onSettingsChanged?: () => void
}

const TONE_OPTIONS: ReadonlyArray<{ value: GreetingTone; label: string }> = [
  { value: 'warm', label: 'Warm' },
  { value: 'playful', label: 'Playful' },
  { value: 'calm', label: 'Calm' },
  { value: 'direct', label: 'Direct' },
]

const CHATTINESS_OPTIONS: ReadonlyArray<{
  value: GreetingChattiness
  label: string
}> = [
  { value: 'quiet', label: 'Quiet' },
  { value: 'normal', label: 'Normal' },
  { value: 'chatty', label: 'Chatty' },
]

const TOPIC_OPTIONS: ReadonlyArray<{ key: GreetingTopicKey; label: string }> = [
  { key: 'timeHello', label: 'Time-of-day hellos' },
  { key: 'streaksProgress', label: 'Streaks & progress' },
  { key: 'reminders', label: 'Form & chapter reminders' },
  { key: 'quotes', label: 'Motivational quotes' },
  { key: 'qotdNudges', label: 'Question of the Day nudges' },
  { key: 'cycleComments', label: 'Cycle comments' },
]

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export const PiqsieGreetingsCard: React.FC<PiqsieGreetingsCardProps> = ({
  onSettingsChanged,
}) => {
  const [greetingSettings, setGreetingSettings] = useSetting('greetingSettings')
  const [modules] = useSetting('modules')
  const [userName] = useSetting('userName')
  const [characterName] = useSetting('characterName')

  const [newLineText, setNewLineText] = useState('')
  const [newLineTime, setNewLineTime] = useState<'any' | 'morning' | 'afternoon' | 'evening' | 'night'>('any')
  const [newLineWeekday, setNewLineWeekday] = useState<string>('any')

  const effective = greetingSettings ?? DEFAULT_GREETING_SETTINGS

  const previewText = useMemo(() => {
    const sampleCtx: GreetingContext = {
      daysOfData: 12,
      loggingStreak: 4,
      missedYesterday: false,
      missedDaysLast3: 0,
      filledToday: false,
      formOpen: true,
      windowEnd: '03:00',
      timeOfDay: 'evening',
      weekday: new Date().getDay(),
      chapterNumber: 1,
      chapterDay: 12,
      chapterDaysLeft: 16,
      periodActive: false,
      periodDay: 0,
      memorableDayLast3: true,
      backupDaysAgo: 2,
      userName: userName?.trim() || undefined,
      cycleModuleEnabled: Boolean(modules.cycle),
      qotdModuleEnabled: Boolean(modules.qotd),
    }
    const res = evaluateGreetings(sampleCtx, '2026-12-09', undefined, {
      greetingSettings: effective,
    })
    return res.text || 'Quiet mode is active (no greeting banner shown).'
  }, [effective, modules.cycle, modules.qotd, userName])

  const commit = async (next: typeof effective) => {
    await setGreetingSettings(next)
    onSettingsChanged?.()
  }

  const handleAddCustomLine = async () => {
    const trimmed = newLineText.trim()
    if (!trimmed) return
    const nextLine: CustomGreetingLine = {
      id: `line_${Date.now()}`,
      text: trimmed.slice(0, 140),
      timeOfDay: newLineTime === 'any' ? undefined : newLineTime,
      weekday: newLineWeekday === 'any' ? undefined : Number(newLineWeekday),
    }
    await commit({
      ...effective,
      customLines: [...effective.customLines, nextLine].slice(0, 20),
    })
    setNewLineText('')
    setNewLineTime('any')
    setNewLineWeekday('any')
  }

  const visibleTopics = TOPIC_OPTIONS.filter(
    (t) => t.key !== 'cycleComments' || Boolean(modules.cycle)
  )

  return (
    <section className="sticker-card p-4 space-y-3.5" aria-label="Companion greetings settings">
      <div className="pb-1 border-b border-[var(--color-line)] flex items-center gap-2">
        <MessageSquareHeart size={16} className="text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">
          {characterName?.trim() || 'Piqsie'} greetings
        </h2>
      </div>

      {/* Live Preview */}
      <div className="p-2.5 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)]">
        <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--color-ink-soft)] block">
          Live preview
        </span>
        <p className="text-xs text-[var(--color-ink)] mt-0.5 leading-snug">{previewText}</p>
      </div>

      {/* Tone */}
      <div className="space-y-1.5">
        <span className="text-xs font-bold text-[var(--color-ink)] block">Tone</span>
        <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Greeting tone">
          {TONE_OPTIONS.map((opt) => {
            const active = effective.tone === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => void commit({ ...effective, tone: opt.value })}
                className={`min-h-[38px] px-2 py-1 rounded-[var(--radius-m)] border text-[11px] font-bold transition-colors ${
                  active
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)]'
                    : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                }`}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* How chatty */}
      <div className="space-y-1.5">
        <span className="text-xs font-bold text-[var(--color-ink)] block">How chatty</span>
        <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Greeting frequency">
          {CHATTINESS_OPTIONS.map((opt) => {
            const active = effective.chattiness === opt.value
            return (
              <button
                key={opt.value}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => void commit({ ...effective, chattiness: opt.value })}
                className={`min-h-[38px] px-2 py-1 rounded-[var(--radius-m)] border text-[11px] font-bold transition-colors ${
                  active
                    ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-ink)]'
                    : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                }`}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* Topics */}
      <div className="space-y-1.5">
        <span className="text-xs font-bold text-[var(--color-ink)] block">Topics</span>
        <div className="space-y-1.5">
          {visibleTopics.map((topic) => {
            const enabled = effective.topics[topic.key]
            return (
              <div key={topic.key} className="flex items-center justify-between gap-2">
                <span className="text-xs text-[var(--color-ink)]">{topic.label}</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={enabled}
                  aria-label={topic.label}
                  onClick={() =>
                    void commit({
                      ...effective,
                      topics: {
                        ...effective.topics,
                        [topic.key]: !enabled,
                      },
                    })
                  }
                  className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                    enabled ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
                  }`}
                >
                  <span
                    className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                      enabled ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )
          })}
        </div>
      </div>

      {/* Your own lines */}
      <div className="pt-2 border-t border-[var(--color-line)]/70 space-y-2">
        <span className="text-xs font-bold text-[var(--color-ink)] block">Your own lines</span>
        <div className="space-y-1.5">
          <input
            type="text"
            maxLength={140}
            aria-label="Add custom greeting line"
            value={newLineText}
            onChange={(e) => setNewLineText(e.target.value)}
            placeholder="Add a personal reminder or quote..."
            className="w-full rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] px-3 py-2 text-xs text-[var(--color-ink)]"
          />
          <div className="flex flex-wrap items-center gap-1.5">
            <InlineDropdown
              ariaLabel="Custom line time of day"
              value={newLineTime}
              options={[
                { value: 'any', label: 'Any time' },
                { value: 'morning', label: 'Morning' },
                { value: 'afternoon', label: 'Afternoon' },
                { value: 'evening', label: 'Evening' },
                { value: 'night', label: 'Night' },
              ]}
              onChange={(val) =>
                setNewLineTime(val as 'any' | 'morning' | 'afternoon' | 'evening' | 'night')
              }
              className="rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--color-ink)]"
            />
            <InlineDropdown
              ariaLabel="Custom line weekday"
              value={newLineWeekday}
              options={[
                { value: 'any', label: 'Every day' },
                ...WEEKDAY_NAMES.map((dayName, idx) => ({ value: String(idx), label: dayName })),
              ]}
              onChange={setNewLineWeekday}
              className="rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] px-2.5 py-1.5 text-[11px] font-semibold text-[var(--color-ink)]"
            />
            <button
              type="button"
              disabled={!newLineText.trim()}
              onClick={() => void handleAddCustomLine()}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[11px] font-bold disabled:opacity-45"
            >
              <Plus size={12} />
              <span>Add line</span>
            </button>
          </div>
        </div>

        {effective.customLines.length > 0 && (
          <ul className="space-y-1.5 pt-1">
            {effective.customLines.map((line) => (
              <li
                key={line.id}
                className="flex items-center justify-between gap-2 p-2 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)]/60"
              >
                <div className="min-w-0 flex-1">
                  <p className="text-xs text-[var(--color-ink)] break-words">{line.text}</p>
                  <p className="text-[10px] text-[var(--color-ink-soft)]">
                    {line.timeOfDay ?? 'Any time'} ·{' '}
                    {line.weekday !== undefined ? WEEKDAY_NAMES[line.weekday] : 'Every day'}
                  </p>
                </div>
                <button
                  type="button"
                  data-icon-id="form_delete_item"
                  aria-label={getIconAriaLabel('form_delete_item')}
                  onClick={() =>
                    void commit({
                      ...effective,
                      customLines: effective.customLines.filter((l) => l.id !== line.id),
                    })
                  }
                  className="p-1.5 rounded-full text-[var(--color-ink-soft)] hover:text-[var(--color-danger)]"
                >
                  <Trash2 size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
