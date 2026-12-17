import React from 'react'
import { BookMarked } from 'lucide-react'
import { PreferenceTimeInput } from '../components/PreferenceTimeInput'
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
        <span className="text-xs font-bold text-[var(--color-ink)] block min-w-0">
          Closing Ceremony Time
        </span>
        <PreferenceTimeInput
          ariaLabel="Closing ceremony time"
          value={ceremonyTime}
          timeFormat={timeFormat}
          onChange={async (val) => {
            await setCeremonyTime(val)
            await syncPush(val, ceremonyReminder)
            onSettingsChanged?.()
            showToast('Ceremony time updated')
          }}
        />
      </div>

      <div className="flex items-center justify-between gap-3 pt-1">
        <span className="text-xs font-bold text-[var(--color-ink)] block min-w-0">
          Ceremony Reminder
        </span>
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
