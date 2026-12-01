import React, { useState, useEffect, useCallback } from 'react'
import { Settings, User } from 'lucide-react'
import { DEFAULT_THEME_ID, themeRegistry, applyThemeById } from '../../themes/registry'
import { CHARACTERS } from '../../characters/registry'
import { loadAppSettings, saveAppSetting } from '../../core/settings'
import { isStoragePersisted } from '../../core/export'
import { getBackupStatus, type BackupStatusInfo } from '../../core/fullBackup'
import { LIMITS } from '../../core/limits'
import {
  SettingsRepository,
  ChapterRepository,
  DayRepository,
} from '../../data/repositories'
import type { Day } from '../../data/types'
import { FormEditorScreen } from '../editor/FormEditorScreen'
import { ProfileFormCard } from '../profile/ProfileFormCard'
import { AppearanceCard } from '../profile/AppearanceCard'
import { BackupDataCard } from '../profile/BackupDataCard'

interface ProfileScreenProps {
  archiveReadOnly?: boolean
  onExitArchive?: () => void
  onInspectDate?: (date: string) => void
  onOpenSettings?: () => void
  onSettingsChanged?: () => void
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  archiveReadOnly = false,
  onExitArchive,
  onInspectDate,
  onOpenSettings,
  onSettingsChanged,
}) => {
  const [userName, setUserName] = useState('')
  const [selectedThemeId, setSelectedThemeId] = useState(DEFAULT_THEME_ID)
  const [selectedCharacterId, setSelectedCharacterId] = useState('white-cat')
  const [openChapterDays, setOpenChapterDays] = useState<Day[]>([])
  const [backupStatus, setBackupStatus] = useState<BackupStatusInfo | null>(null)
  const [isPersisted, setIsPersisted] = useState(false)
  const [isFormEditorOpen, setIsFormEditorOpen] = useState(false)
  const [toastMessage, setToastMessage] = useState<string | null>(null)

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg)
    window.setTimeout(() => setToastMessage(null), 2800)
  }, [])

  const loadProfileData = useCallback(async () => {
    const chapterRepo = new ChapterRepository()
    const dayRepo = new DayRepository()

    const [loaded, ch, persisted, status] = await Promise.all([
      loadAppSettings(),
      chapterRepo.getOpenChapter(),
      isStoragePersisted(),
      getBackupStatus(),
    ])

    setUserName(loaded.userName)
    setSelectedThemeId(loaded.themeId)
    setSelectedCharacterId(ch?.characterId || loaded.characterId)
    setIsPersisted(persisted)
    setBackupStatus(status)

    if (ch) {
      const days = await dayRepo.getDaysInDateRange(ch.startDate, ch.plannedEndDate)
      setOpenChapterDays(days.filter((d) => !d.deletedAt))
    } else {
      setOpenChapterDays([])
    }
  }, [])

  useEffect(() => {
    loadProfileData()
  }, [loadProfileData])

  const handleSaveUserName = async (name: string) => {
    setUserName(name)
    const settingsRepo = new SettingsRepository()
    await settingsRepo.setSetting('user_name', name.trim())
    onSettingsChanged?.()
  }

  const handleThemeChange = async (themeId: string) => {
    setSelectedThemeId(themeId)
    applyThemeById(themeId)
    await saveAppSetting('themeId', themeId)
    onSettingsChanged?.()
    showToast(`Switched theme to ${themeRegistry[themeId]?.name || themeId}`)
  }

  const handleCharacterChange = async (charId: string) => {
    setSelectedCharacterId(charId)
    await saveAppSetting('characterId', charId)
    const chapterRepo = new ChapterRepository()
    const openChapter = await chapterRepo.getOpenChapter()
    if (openChapter) {
      await chapterRepo.updateChapter({ ...openChapter, characterId: charId })
    }
    onSettingsChanged?.()
    const char = CHARACTERS.find((c) => c.id === charId)
    showToast(`Selected character: ${char?.name || charId}`)
  }

  return (
    <div className="space-y-4 pb-20">
      {archiveReadOnly && (
        <div className="p-3 rounded-2xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-between gap-2">
          <div className="text-xs">
            <span className="font-bold text-[var(--color-ink)] block">
              Archive Mode (Read-Only)
            </span>
            <span className="text-[11px] text-[var(--color-ink-soft)]">
              Settings, form editing, and data deletion are locked while viewing a closed chapter.
            </span>
          </div>
          {onExitArchive && (
            <button
              type="button"
              onClick={onExitArchive}
              className="px-3 py-1.5 rounded-full bg-[var(--color-accent)] text-white text-xs font-bold shrink-0"
            >
              Exit Archive
            </button>
          )}
        </div>
      )}

      {toastMessage && (
        <div className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-[var(--color-ink)] text-white text-xs font-semibold py-1.5 px-4 rounded-full shadow-lg">
          {toastMessage}
        </div>
      )}

      {/* Profile Header Card: Name + Large visible Settings icon at top right */}
      <div className="sticker-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--color-line)]">
          <div className="flex items-center gap-2">
            <User size={18} className="text-[var(--color-accent)]" />
            <h1 className="text-base font-bold text-[var(--color-ink)]">Profile</h1>
          </div>

          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Settings"
            title="Settings"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] hover:text-[var(--color-accent)] active:scale-95 transition-all"
          >
            <Settings size={18} className="text-[var(--color-accent)]" />
            <span>Settings</span>
          </button>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-bold text-[var(--color-ink)] block">
            Your Name / Display Name
          </label>
          <input
            type="text"
            maxLength={LIMITS.USER_NAME}
            placeholder="Add your name..."
            disabled={archiveReadOnly}
            value={userName}
            onChange={(e) => handleSaveUserName(e.target.value)}
            className="w-full p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] font-semibold text-xs text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)] disabled:opacity-60"
          />
        </div>
      </div>

      <fieldset
        disabled={archiveReadOnly}
        className={archiveReadOnly ? 'opacity-60 pointer-events-none space-y-4' : 'space-y-4'}
      >
        <ProfileFormCard
          openChapterDays={openChapterDays}
          onOpenEditor={() => setIsFormEditorOpen(true)}
          onInspectDate={onInspectDate}
        />

        <AppearanceCard
          selectedThemeId={selectedThemeId}
          selectedCharacterId={selectedCharacterId}
          onSelectTheme={handleThemeChange}
          onSelectCharacter={handleCharacterChange}
        />

        <BackupDataCard
          backupStatus={backupStatus}
          setBackupStatus={setBackupStatus}
          isPersisted={isPersisted}
          setIsPersisted={setIsPersisted}
          onInspectDate={onInspectDate}
          onDataMutated={loadProfileData}
          showToast={showToast}
        />
      </fieldset>

      {isFormEditorOpen && (
        <FormEditorScreen
          isOpen={isFormEditorOpen}
          onClose={() => {
            setIsFormEditorOpen(false)
            loadProfileData()
          }}
        />
      )}
    </div>
  )
}
