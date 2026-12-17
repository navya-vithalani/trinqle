import React, { useState, useEffect, useCallback, useRef } from 'react'
import { FolderArchive, Settings, Sparkles, Upload, User } from 'lucide-react'
import { DEFAULT_THEME_ID, themeRegistry, applyThemeById } from '../../themes/registry'
import { CHARACTERS } from '../../characters/registry'
import { loadAppSettings, saveAppSetting } from '../../core/settings'
import { isStoragePersisted } from '../../core/export'
import { LIMITS } from '../../core/limits'
import {
  LibraryRepository,
  SettingsRepository,
  StudioRepository,
} from '../../data/repositories'
import { AppearanceCard } from '../profile/AppearanceCard'
import { StudioScreen } from '../studio/StudioScreen'

interface ProfileScreenProps {
  onOpenSettings?: () => void
  onSettingsChanged?: () => void
  initialOpenStudio?: boolean
  onOpenStudio?: (options?: { openImport?: boolean; sample?: 'starter' | 'analytic' }) => void
}

export const ProfileScreen: React.FC<ProfileScreenProps> = ({
  onOpenSettings,
  onSettingsChanged,
  initialOpenStudio = false,
  onOpenStudio,
}) => {
  const [userName, setUserName] = useState('')
  const [selectedThemeId, setSelectedThemeId] = useState(DEFAULT_THEME_ID)
  const [selectedCharacterId, setSelectedCharacterId] = useState('white-cat')
  const [studioCounts, setStudioCounts] = useState({ jars: 0, trinkets: 0, qubits: 0, libs: 0 })
  const [isPersisted, setIsPersisted] = useState(false)
  const [isStudioOpen, setIsStudioOpen] = useState(initialOpenStudio)
  const [studioInitialImport, setStudioInitialImport] = useState(false)
  const [toastMessage, setToastMessage] = useState<string | null>(null)
  const saveNameTimerRef = useRef<number | null>(null)

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg)
    window.setTimeout(() => setToastMessage(null), 2800)
  }, [])

  const loadProfileData = useCallback(async () => {
    const studioRepo = new StudioRepository()
    const libRepo = new LibraryRepository()
    const [loaded, jars, trinkets, qubits, libs, persisted] = await Promise.all([
      loadAppSettings(),
      studioRepo.getJars(),
      studioRepo.getTrinkets(),
      studioRepo.getQubits(),
      libRepo.getLibraries(),
      isStoragePersisted(),
    ])
    setUserName(loaded.userName)
    setSelectedThemeId(loaded.themeId)
    setSelectedCharacterId(loaded.characterId)
    setStudioCounts({
      jars: jars.length,
      trinkets: trinkets.length,
      qubits: qubits.length,
      libs: libs.length,
    })
    setIsPersisted(persisted)
  }, [])

  useEffect(() => {
    void loadProfileData()
    return () => {
      if (saveNameTimerRef.current !== null) {
        window.clearTimeout(saveNameTimerRef.current)
      }
    }
  }, [loadProfileData])

  const persistUserName = async (val: string) => {
    const trimmed = val.trim().slice(0, LIMITS.USER_NAME)
    await saveAppSetting('userName', trimmed)
    const repo = new SettingsRepository()
    await repo.setSetting('userName', trimmed)
    onSettingsChanged?.()
  }

  const handleSaveUserName = (val: string) => {
    const clamped = val.slice(0, LIMITS.USER_NAME)
    setUserName(clamped)
    if (saveNameTimerRef.current !== null) {
      window.clearTimeout(saveNameTimerRef.current)
    }
    saveNameTimerRef.current = window.setTimeout(() => {
      saveNameTimerRef.current = null
      void persistUserName(clamped)
    }, 250)
  }

  const handleThemeChange = async (id: string) => {
    const theme = Object.values(themeRegistry).find((t) => t.id === id)
    if (!theme) return
    setSelectedThemeId(id)
    applyThemeById(id)
    await saveAppSetting('themeId', id)
    onSettingsChanged?.()
    showToast(`Theme switched to ${theme.name}`)
  }

  const handleCharacterChange = async (id: string) => {
    const char = CHARACTERS.find((c) => c.id === id)
    if (!char) return
    setSelectedCharacterId(id)
    await saveAppSetting('characterId', id)
    onSettingsChanged?.()
    showToast(`Companion is now ${char.name}`)
  }

  if (isStudioOpen) {
    return (
      <StudioScreen
        initialOpenImport={studioInitialImport}
        onBack={() => {
          setIsStudioOpen(false)
          setStudioInitialImport(false)
          void loadProfileData()
        }}
      />
    )
  }

  return (
    <div className="space-y-6 pb-8">
      {toastMessage && (
        <div
          role="status"
          className="fixed top-16 left-1/2 -translate-x-1/2 z-50 bg-[var(--color-ink)] text-[var(--color-on-ink,white)] text-xs font-semibold py-1.5 px-4 rounded-full shadow-lg"
        >
          {toastMessage}
        </div>
      )}

      {/* Header + Display Name */}
      <div className="sticker-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 pb-2 border-b border-[var(--color-line)]">
          <div className="flex items-center space-x-2">
            <User size={18} className="text-[var(--color-accent)]" />
            <h1 className="text-base font-bold text-[var(--color-ink)]">Profile &amp; Studio</h1>
          </div>
          {onOpenSettings && (
            <button
              type="button"
              onClick={onOpenSettings}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)] active:scale-95 transition-all"
            >
              <Settings size={16} className="text-[var(--color-accent)]" />
              <span>Settings</span>
            </button>
          )}
        </div>

        <div className="space-y-1">
          <label className="text-xs font-bold text-[var(--color-ink)] block">
            Your Name / Display Name
          </label>
          <input
            type="text"
            maxLength={LIMITS.USER_NAME}
            placeholder="Add your name..."
            value={userName}
            onChange={(e) => handleSaveUserName(e.target.value)}
            onBlur={() => {
              if (saveNameTimerRef.current !== null) {
                window.clearTimeout(saveNameTimerRef.current)
                saveNameTimerRef.current = null
                void persistUserName(userName)
              }
            }}
            className="w-full p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] font-semibold text-xs text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)]"
          />
        </div>
      </div>

      {/* Studio Card */}
      <div className="sticker-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--color-line)]">
          <div className="flex items-center gap-2">
            <Sparkles size={16} className="text-[var(--color-accent)]" />
            <h2 className="text-sm font-bold text-[var(--color-ink)]">Your Studio</h2>
          </div>
          <span className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
            {studioCounts.jars} jars · {studioCounts.trinkets} trinkets · {studioCounts.qubits} qubits
          </span>
        </div>

        <p className="text-xs text-[var(--color-ink-soft)]">
          Customize jars, trinkets, qubits, and libraries ({studioCounts.libs} active).
        </p>

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => {
              if (onOpenStudio) {
                onOpenStudio({})
              } else {
                setStudioInitialImport(false)
                setIsStudioOpen(true)
              }
            }}
            className="py-2.5 px-3 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
          >
            Open Studio
          </button>
          <button
            type="button"
            onClick={() => {
              if (onOpenStudio) {
                onOpenStudio({ openImport: true })
              } else {
                setStudioInitialImport(true)
                setIsStudioOpen(true)
              }
            }}
            className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-[var(--radius-pill)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)]"
          >
            <Upload size={13} />
            <span>Import / Export</span>
          </button>
        </div>
      </div>

      {/* Appearance */}
      <AppearanceCard
        selectedThemeId={selectedThemeId}
        selectedCharacterId={selectedCharacterId}
        onSelectTheme={(id) => void handleThemeChange(id)}
        onSelectCharacter={(id) => void handleCharacterChange(id)}
      />

      {/* Full Backup Placeholder (Phase 2) */}
      <div className="sticker-card p-4 space-y-2 border-dashed">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <FolderArchive size={16} className="text-[var(--color-accent)]" />
            <h2 className="text-sm font-bold text-[var(--color-ink)]">Backups &amp; Export</h2>
          </div>
          <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full border border-[var(--color-line)] text-[var(--color-ink-soft)]">
            {isPersisted ? 'Storage persisted' : 'Best-effort storage'}
          </span>
        </div>
        <p className="text-xs font-semibold text-[var(--color-accent)]">
          Placeholder until phase 2
        </p>
        <p className="text-xs text-[var(--color-ink-soft)]">
          Encrypted &amp; JSON full backups and media zip restore arrive in Phase 2. Studio JSON import/export works above today.
        </p>
      </div>
    </div>
  )
}
