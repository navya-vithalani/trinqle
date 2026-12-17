import React from 'react'
import { BookMarked } from 'lucide-react'
import { formatTimeByPreference } from '../../core/settings'
import { useSetting } from '../hooks/useSetting'
import { ChapterRepository } from '../../data/repositories'
import { syncChapterCeremonySchedule } from '../../core/notifications/client'

interface StorybookSettingsCardProps {
  onSettingsChanged?: () => void
  showToast: (msg: string) => void
}

export const StorybookSettingsCard: React.FC<StorybookSettingsCardProps> = ({
  onSettingsChanged,
  showToast,
}) => {
  const [ceremonyTime, setCeremonyTime] = useSetting('ceremonyTime')
  const [ceremonyReminder, setCeremonyReminder] = useSetting('ceremonyReminder')
  const [dayStartsAt] = useSetting('dayStartsAt')
  const [timeFormat] = useSetting('timeFormat')

  const syncPush = async (nextTime: string, nextReminder: boolean) => {
    const active = await new ChapterRepository().getOpenChapter().catch(() => undefined)
    await syncChapterCeremonySchedule({
      plannedEndDate: active?.plannedEndDate,
      ceremonyTime: nextTime,
      dayChangeTime: dayStartsAt,
      ceremonyReminder: nextReminder,
      isClosed: !active,
    }).catch(() => {})
  }

  return (
    <div className="sticker-card p-4 space-y-3.5">
      <div className="pb-1 border-b border-[var(--color-line)] flex items-center gap-2">
        <BookMarked size={16} className="text-[var(--color-accent)]" />
        <h2 className="text-sm font-bold text-[var(--color-ink)]">Storybook</h2>
      </div>

      <div
        role="alert"
        className="rounded-[var(--radius-m)] border border-[var(--color-warn)]/45 bg-[var(--color-warn)]/10 px-3 py-2 text-[11px] font-semibold text-[var(--color-ink)] leading-snug"
      >
        Closing ceremony time &amp; reminders are currently ignored until Chapters and Storybook closing ship (Phase 3 / Phase 6).
      </div>

      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <span className="text-xs font-bold text-[var(--color-ink)] block">
            Closing Ceremony Time ({formatTimeByPreference(ceremonyTime, timeFormat)})
          </span>
          <span className="text-[10px] text-[var(--color-ink-soft)] block leading-snug">
            Locks for ceremony after this hour on the logical day after your chapter&apos;s end date.
          </span>
        </div>
        <input
          type="time"
          aria-label="Closing ceremony time"
          value={ceremonyTime}
          onChange={async (e) => {
            const val = e.target.value || '09:00'
            await setCeremonyTime(val)
            await syncPush(val, ceremonyReminder)
            onSettingsChanged?.()
            showToast('Ceremony time updated')
          }}
          className="w-24 shrink-0 p-1.5 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)] text-center"
        />
      </div>

      <div className="flex items-center justify-between gap-3 pt-1">
        <div className="min-w-0">
          <span className="text-xs font-bold text-[var(--color-ink)] block">
            Ceremony Reminder
          </span>
          <span className="text-[10px] text-[var(--color-ink-soft)] block leading-snug">
            Sends one local notification at ceremony time when reminders are enabled. Cancelled if end date moves or chapter closes.
          </span>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={ceremonyReminder}
          aria-label="Ceremony reminder"
          onClick={async () => {
            const next = !ceremonyReminder
            await setCeremonyReminder(next)
            await syncPush(ceremonyTime, next)
            onSettingsChanged?.()
            showToast(next ? 'Ceremony reminder enabled' : 'Ceremony reminder disabled')
          }}
          className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus:outline-none ${
            ceremonyReminder ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
          }`}
        >
          <span
            className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
              ceremonyReminder ? 'translate-x-5' : 'translate-x-0'
            }`}
          />
        </button>
      </div>
    </div>
  )
}
