import React, { useEffect, useRef, useState } from 'react'
import {
  ArrowLeft,
  ArrowRight,
  Calendar,
  Check,
  Droplets,
  LayoutGrid,
  Play,
  Sparkles,
  Upload,
} from 'lucide-react'
import starterStudioRaw from '../../content/starter-studio.json'
import { getAllCharacters } from '../../characters/registry'
import { applyThemeById, DEFAULT_THEME_ID, getAllThemes } from '../../themes/registry'
import { restoreBackupV5Zip } from '../../core/backupV5'
import {
  DEFAULT_CHAPTER_DAYS,
  MAX_CHAPTER_DAYS,
  MIN_CHAPTER_DAYS,
} from '../../core/chapters'
import { LIMITS } from '../../core/limits'
import { addDays, isDayReviewEndValidForBoundary, logicalDateFromBoundary } from '../../core/logicalDay'
import { scheduleChapterStart, startChapterAndClearPractice } from '../../core/practiceMode'
import {
  saveAppSetting,
  updateAppSettings,
  type AppSettings,
} from '../../core/settings'
import {
  listNativeAutoBackups,
  restoreNativeAutoBackupFile,
} from '../../core/native/autoBackup'
import { isNativePlatform } from '../../core/native/platform'
import { syncNativeNotificationsOnBoot } from '../../core/notifications/client'
import { importStudioFile } from '../../core/studioPack/importer'
import { ChapterRepository, StudioRepository } from '../../data/repositories'
import type { Jar, Trinket } from '../../data/types'
import { PreferenceTimeInput } from '../components/PreferenceTimeInput'
import { StudioGalleryModal } from '../studio/StudioGalleryModal'
import { StudioImportExportModal } from '../studio/StudioImportExportModal'
import { useBackLayer } from '../hooks/useBackLayer'

interface OnboardingModalProps {
  isOpen: boolean
  appSettings: AppSettings
  sandboxMode?: boolean
  onSandboxClose?: () => void
  onComplete: (action?: { openStudio?: { openImport?: boolean }; openGallery?: boolean }) => void
}

const TOTAL_STEPS = 6

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  appSettings,
  sandboxMode = false,
  onSandboxClose,
  onComplete,
}) => {
  const [studioImportOpen, setStudioImportOpen] = useState(false)
  const [studioGalleryOpen, setStudioGalleryOpen] = useState(false)
  const [galleryJars, setGalleryJars] = useState<Jar[]>([])
  const [galleryTrinkets, setGalleryTrinkets] = useState<Trinket[]>([])

  useBackLayer(
    isOpen && !studioImportOpen && !studioGalleryOpen,
    () => {
      if (sandboxMode) {
        applyThemeById(appSettings.themeId)
        onSandboxClose?.()
      }
    },
    { blockBack: !sandboxMode, scrollLock: true }
  )

  const [step, setStep] = useState(0)
  const [userName, setUserName] = useState(appSettings.userName || '')
  const [themeId, setThemeId] = useState(appSettings.themeId || DEFAULT_THEME_ID)
  const [characterId, setCharacterId] = useState(appSettings.characterId || 'white-cat')

  const [dayStartsAt, setDayStartsAt] = useState(appSettings.dayStartsAt || '03:00')
  const [dayReviewStart, setDayReviewStart] = useState(appSettings.dayReviewStart || '21:00')
  const [dayReviewEnd, setDayReviewEnd] = useState(appSettings.dayReviewEnd || '03:00')
  const [dayReviewAlwaysOpen, setDayReviewAlwaysOpen] = useState(appSettings.dayReviewAlwaysOpen)
  const [timeErr, setTimeErr] = useState<string | null>(null)

  const [cycleEnabled, setCycleEnabled] = useState(Boolean(appSettings.modules.cycle))
  const [studioStatus, setStudioStatus] = useState<string | null>(null)
  const [studioBusy, setStudioBusy] = useState(false)
  const [nativeAutoBackups, setNativeAutoBackups] = useState<
    Array<{ name: string; mtime?: number; size?: number }>
  >([])

  const todayDate = logicalDateFromBoundary(new Date(), dayStartsAt)
  const [chapterChoice, setChapterChoice] = useState<'today' | 'schedule'>('today')
  const [scheduleDate, setScheduleDate] = useState(() => addDays(todayDate, 1))
  const [chapterLengthInput, setChapterLengthInput] = useState(String(DEFAULT_CHAPTER_DAYS))
  const [chapterTitle, setChapterTitle] = useState('')
  const [openingQuoteText, setOpeningQuoteText] = useState('')
  const [openingQuoteAuthor, setOpeningQuoteAuthor] = useState(appSettings.userName || '')
  const [authorTouched, setAuthorTouched] = useState(false)
  const [finishing, setFinishing] = useState(false)

  const backupInputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!authorTouched) {
      setOpeningQuoteAuthor(userName)
    }
  }, [userName, authorTouched])

  useEffect(() => {
    if (isOpen && step === 1) {
      applyThemeById(themeId)
    }
  }, [isOpen, step, themeId])

  useEffect(() => {
    if (!isOpen) return
    setStep(0)
    setStudioStatus(null)
    setTimeErr(null)
    setFinishing(false)
    if (sandboxMode || !isNativePlatform()) return
    void listNativeAutoBackups()
      .then((list) => setNativeAutoBackups(list))
      .catch(() => {})
  }, [isOpen, sandboxMode])

  if (!isOpen) return null

  const themes = getAllThemes()
  const characters = getAllCharacters()

  const savePreferences = async () => {
    if (sandboxMode) return
    await updateAppSettings({
      userName: userName.trim(),
      themeId,
      characterId,
      dayStartsAt,
      dayReviewStart,
      dayReviewEnd,
      dayReviewAlwaysOpen,
      modules: {
        ...appSettings.modules,
        cycle: cycleEnabled,
      },
      cycleDisclaimerSeen: cycleEnabled ? true : appSettings.cycleDisclaimerSeen,
    })
  }

  const handleLoadStarter = async () => {
    if (sandboxMode) {
      setStudioStatus('Sandbox preview: Starter Studio simulated (live Studio untouched).')
      return
    }
    setStudioBusy(true)
    setStudioStatus(null)
    try {
      await importStudioFile(starterStudioRaw, {
        mode: 'add',
        effectiveDate: todayDate,
        applySettings: false,
      })
      setStudioStatus('Starter Studio loaded! You can customize anything later in Studio.')
    } catch (err) {
      setStudioStatus(err instanceof Error ? err.message : 'Unable to import Starter Studio')
    } finally {
      setStudioBusy(false)
    }
  }

  const handleOpenGalleryInStep = async () => {
    if (sandboxMode) {
      setStudioStatus('Sandbox preview: Preset Gallery disabled while previewing safely.')
      return
    }
    const repo = new StudioRepository()
    const [jars, trinkets] = await Promise.all([
      repo.getJars({ includeRetired: false }),
      repo.getTrinkets(undefined, { includeRetired: false }),
    ])
    setGalleryJars(jars)
    setGalleryTrinkets(trinkets)
    setStudioGalleryOpen(true)
  }

  const handleRestoreBackup = async (file: File) => {
    if (sandboxMode) {
      setStudioStatus('Sandbox preview: backup restore disabled while previewing safely.')
      return
    }
    setStudioBusy(true)
    setStudioStatus(null)
    try {
      const bytes = new Uint8Array(await file.arrayBuffer())
      const res = await restoreBackupV5Zip(bytes)
      await saveAppSetting('onboardingDone', true)
      setStudioStatus(
        res.restoredMediaCount > 0
          ? `Backup restored (+${res.restoredMediaCount} media files)`
          : 'Backup restored!'
      )
      onComplete()
    } catch (err) {
      setStudioStatus(err instanceof Error ? err.message : 'Unable to restore backup ZIP')
    } finally {
      setStudioBusy(false)
    }
  }

  const handleRestoreLatestAutoBackup = async () => {
    const latest = nativeAutoBackups[0]
    if (!latest || sandboxMode) return
    setStudioBusy(true)
    setStudioStatus(null)
    try {
      await restoreNativeAutoBackupFile(latest.name)
      await saveAppSetting('onboardingDone', true)
      setStudioStatus(`Restored ${latest.name}`)
      onComplete()
    } catch (err) {
      setStudioStatus(err instanceof Error ? err.message : 'Unable to restore device auto-backup')
    } finally {
      setStudioBusy(false)
    }
  }

  const handleSkipOrCancel = async () => {
    if (sandboxMode) {
      applyThemeById(appSettings.themeId)
      onSandboxClose?.()
      return
    }
    // Skipping sets a tomorrow scheduled start (Practice Mode today) cleanly if nothing is open
    await scheduleChapterStart({
      startDate: addDays(todayDate, 1),
      lengthDays: DEFAULT_CHAPTER_DAYS,
    })
    await saveAppSetting('onboardingDone', true)
    onComplete()
  }

  const finishOnboarding = async (followAction?: {
    openStudio?: { openImport?: boolean }
    openGallery?: boolean
  }) => {
    if (sandboxMode) {
      applyThemeById(appSettings.themeId)
      onComplete(followAction)
      return
    }
    setFinishing(true)
    try {
      await savePreferences()
      const cleanQuoteText = openingQuoteText.trim() || undefined
      const cleanQuoteAuthor = (openingQuoteAuthor.trim() || userName.trim()) || undefined

      const parsedLen = Number.parseInt(chapterLengthInput, 10)
      const clampedLength = Number.isFinite(parsedLen)
        ? Math.max(MIN_CHAPTER_DAYS, Math.min(MAX_CHAPTER_DAYS, parsedLen))
        : DEFAULT_CHAPTER_DAYS
      setChapterLengthInput(String(clampedLength))

      if (chapterChoice === 'today') {
        await startChapterAndClearPractice({
          startDate: todayDate,
          lengthDays: clampedLength,
          title: chapterTitle.trim() || undefined,
          openingQuoteText: cleanQuoteText,
          openingQuoteAuthor: cleanQuoteAuthor,
        })
      } else {
        const chosenDate = scheduleDate || addDays(todayDate, 1)
        if (chosenDate <= todayDate) {
          await startChapterAndClearPractice({
            startDate: todayDate,
            lengthDays: clampedLength,
            title: chapterTitle.trim() || undefined,
            openingQuoteText: cleanQuoteText,
            openingQuoteAuthor: cleanQuoteAuthor,
          })
        } else {
          await scheduleChapterStart({
            startDate: chosenDate,
            lengthDays: clampedLength,
            title: chapterTitle.trim() || undefined,
            openingQuoteText: cleanQuoteText,
            openingQuoteAuthor: cleanQuoteAuthor,
          })
        }
      }
      await saveAppSetting('onboardingDone', true)
      const openCh = await new ChapterRepository().getOpenChapter().catch(() => undefined)
      void syncNativeNotificationsOnBoot({
        activeChapter: openCh ?? null,
        ceremonyTime: appSettings.ceremonyTime,
        formWindowEnd: dayStartsAt,
        dayReviewStart,
        dayReviewAlwaysOpen,
      }).catch(() => {})
      onComplete(followAction)
    } finally {
      setFinishing(false)
    }
  }

  const handleNext = async () => {
    if (step === 2 && !dayReviewAlwaysOpen) {
      if (!isDayReviewEndValidForBoundary(dayReviewStart, dayReviewEnd, dayStartsAt)) {
        setTimeErr(`Day Review close time (${dayReviewEnd}) cannot cross Day starts at (${dayStartsAt}).`)
        return
      }
    }
    setTimeErr(null)
    if (step < TOTAL_STEPS - 1) {
      setStep((s) => s + 1)
    } else {
      await finishOnboarding()
    }
  }

  return (
    <div className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-[var(--color-bg)]/95 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Welcome to Trinqle"
        className="w-full max-w-md rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] shadow-2xl flex flex-col max-h-[90dvh] overflow-hidden"
      >
        {/* Progress Header */}
        <header className="px-5 pt-4 pb-3 border-b border-[var(--color-line)] bg-[var(--color-bg)] space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Sparkles size={16} className="text-[var(--color-accent)] shrink-0" />
              <span className="text-sm font-extrabold text-[var(--color-ink)]">
                Welcome to Trinqle
              </span>
              {sandboxMode && (
                <span className="text-[10px] font-extrabold px-2 py-0.5 rounded-full bg-[var(--color-warn)]/20 text-[var(--color-warn)]">
                  Sandbox
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={() => void handleSkipOrCancel()}
              className="text-xs font-semibold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] shrink-0"
            >
              {sandboxMode ? 'Exit preview' : 'Skip setup'}
            </button>
          </div>
          <div className="h-1.5 w-full rounded-full bg-[var(--color-line)] overflow-hidden">
            <div
              className="h-full bg-[var(--color-accent)] transition-all duration-300"
              style={{ width: `${((step + 1) / TOTAL_STEPS) * 100}%` }}
            />
          </div>
        </header>

        {/* Body */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
          {step === 0 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-[var(--color-ink)]">
                  Private, offline journaling
                </h2>
                <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
                  Capture a thought, voice note, photo, or clip in two taps. Organize it later when you have time — everything stays on this device.
                </p>
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-[var(--color-ink)] block">
                  What should we call you? (optional)
                </label>
                <input
                  type="text"
                  maxLength={LIMITS.USER_NAME}
                  value={userName}
                  onChange={(e) => setUserName(e.target.value)}
                  placeholder="Your name..."
                  className="w-full py-2.5 px-3 rounded-xl border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-sm font-semibold text-[var(--color-ink)]"
                />
              </div>
            </div>
          )}

          {step === 1 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-[var(--color-ink)]">
                  Theme &amp; Companion
                </h2>
                <p className="text-xs text-[var(--color-ink-soft)]">
                  Pick the look of your journal and your quiet companion. You can change either anytime in Profile.
                </p>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-bold text-[var(--color-ink)] block">Theme</span>
                <div className="grid grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-0.5">
                  {themes.map((t) => {
                    const selected = themeId === t.id
                    const { bg, surface, ink, accent, accent2, line } = t.tokens.color
                    return (
                      <button
                        key={t.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => {
                          setThemeId(t.id)
                          applyThemeById(t.id)
                        }}
                        className={`p-2 rounded-xl border-2 text-left flex flex-col gap-1.5 transition-all ${
                          selected
                            ? 'border-[var(--color-accent)] ring-2 ring-[var(--color-accent)]/25'
                            : 'border-[var(--color-line)]'
                        }`}
                        style={{ backgroundColor: surface, color: ink }}
                      >
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[11px] font-bold break-words whitespace-normal">
                            {t.name}
                          </span>
                          {selected && <Check size={12} style={{ color: accent }} />}
                        </div>
                        <div
                          className="h-4 rounded border flex items-center gap-1 px-1"
                          style={{ backgroundColor: bg, borderColor: line }}
                          aria-hidden="true"
                        >
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: accent }} />
                          <span className="w-2.5 h-2.5 rounded-full" style={{ backgroundColor: accent2 }} />
                        </div>
                      </button>
                    )
                  })}
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs font-bold text-[var(--color-ink)] block">Companion</span>
                <div className="grid grid-cols-3 gap-2 max-h-40 overflow-y-auto pr-0.5">
                  {characters.map((ch) => {
                    const selected = characterId === ch.id
                    return (
                      <button
                        key={ch.id}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => setCharacterId(ch.id)}
                        className={`p-2 rounded-xl border-2 flex flex-col items-center gap-1 text-center transition-all ${
                          selected
                            ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/10'
                            : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                        }`}
                      >
                        <img src={ch.svg} alt={ch.name} className="w-9 h-9 object-contain" />
                        <span className="text-[11px] font-bold text-[var(--color-ink)] break-words whitespace-normal">
                          {ch.name}
                        </span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}

          {step === 2 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-[var(--color-ink)]">
                  Day boundary &amp; Day Review
                </h2>
                <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
                  <strong>Day starts at</strong> decides when yesterday rolls over to today. <strong>Day Review</strong> is your calm evening wrap-up window.
                </p>
              </div>

              <div className="space-y-3 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[var(--color-ink)]">Day starts at</span>
                  <PreferenceTimeInput
                    ariaLabel="Onboarding day starts at"
                    value={dayStartsAt}
                    timeFormat={appSettings.timeFormat}
                    dayBoundaryMode
                    onChange={(v) => {
                      setDayStartsAt(v)
                      setTimeErr(null)
                    }}
                  />
                </div>

                <div className="pt-2 border-t border-[var(--color-line)] space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold text-[var(--color-ink)]">
                      Day Review window
                    </span>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[var(--color-ink)]">
                      <input
                        type="checkbox"
                        checked={dayReviewAlwaysOpen}
                        onChange={(e) => {
                          setDayReviewAlwaysOpen(e.target.checked)
                          setTimeErr(null)
                        }}
                      />
                      <span>Open 24/7</span>
                    </label>
                  </div>

                  {!dayReviewAlwaysOpen && (
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-[10px] text-[var(--color-ink-soft)] block mb-0.5">
                          Opens at
                        </span>
                        <PreferenceTimeInput
                          ariaLabel="Onboarding Day Review opens at"
                          value={dayReviewStart}
                          timeFormat={appSettings.timeFormat}
                          onChange={(v) => {
                            setDayReviewStart(v)
                            setTimeErr(null)
                          }}
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-[var(--color-ink-soft)] block mb-0.5">
                          Closes at
                        </span>
                        <PreferenceTimeInput
                          ariaLabel="Onboarding Day Review closes at"
                          value={dayReviewEnd}
                          timeFormat={appSettings.timeFormat}
                          onChange={(v) => {
                            setDayReviewEnd(v)
                            setTimeErr(null)
                          }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {timeErr && (
                  <p className="text-xs font-semibold text-[var(--color-danger)]">{timeErr}</p>
                )}
              </div>
            </div>
          )}

          {step === 3 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-[var(--color-ink)]">
                  Optional modules
                </h2>
                <p className="text-xs text-[var(--color-ink-soft)]">
                  Everything optional stays off unless you want it. You can change this anytime in Settings.
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2.5">
                    <Droplets size={18} className="text-[var(--color-danger)] shrink-0" />
                    <div>
                      <p className="text-xs font-extrabold text-[var(--color-ink)]">
                        Period &amp; Cycle tracking
                      </p>
                      <p className="text-[11px] text-[var(--color-ink-soft)]">
                        Gentle span logging &amp; optional cycle-day rules in Studio.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={cycleEnabled}
                    aria-label="Enable Period and Cycle tracking"
                    onClick={() => setCycleEnabled((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 rounded-full border-2 border-transparent transition-colors ${
                      cycleEnabled ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
                    }`}
                  >
                    <span
                      className={`inline-block h-5 w-5 rounded-full bg-[var(--color-on-accent,var(--color-surface))] shadow transition ${
                        cycleEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                <p className="text-[10px] text-[var(--color-ink-soft)] pt-1 border-t border-[var(--color-line)]">
                  Observational pattern tracking only — never medical advice and never for contraception.
                </p>
              </div>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3.5">
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-[var(--color-ink)]">
                  Build or load your Studio
                </h2>
                <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
                  Your Studio defines your jars, trinkets, and fields. Start with our balanced Starter Studio, import a file, or keep it empty and build as you go.
                </p>
              </div>

              <div className="space-y-2">
                <button
                  type="button"
                  disabled={studioBusy}
                  onClick={() => void handleLoadStarter()}
                  className="w-full py-2.5 px-4 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Sparkles size={14} />
                  <span>Use Starter Studio</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={studioBusy}
                    onClick={() => {
                      if (sandboxMode) {
                        setStudioStatus('Sandbox preview: JSON import disabled while previewing safely.')
                        return
                      }
                      setStudioImportOpen(true)
                    }}
                    className="py-2 px-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] flex items-center justify-center gap-1.5"
                  >
                    <Upload size={13} />
                    <span>Import JSON</span>
                  </button>

                  <button
                    type="button"
                    disabled={studioBusy}
                    onClick={() => void handleOpenGalleryInStep()}
                    className="py-2 px-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] flex items-center justify-center gap-1.5"
                  >
                    <LayoutGrid size={13} />
                    <span>Open Gallery</span>
                  </button>
                </div>

                {nativeAutoBackups.length > 0 && (
                  <button
                    type="button"
                    disabled={studioBusy}
                    onClick={() => void handleRestoreLatestAutoBackup()}
                    className="w-full py-2 px-3 rounded-xl border border-[var(--color-accent)]/50 bg-[var(--color-accent)]/10 text-xs font-bold text-[var(--color-accent)] flex items-center justify-center gap-1.5"
                  >
                    <Upload size={13} />
                    <span>Restore device backup ({nativeAutoBackups[0].name})</span>
                  </button>
                )}

                <button
                  type="button"
                  disabled={studioBusy}
                  onClick={() => backupInputRef.current?.click()}
                  className="w-full py-2 px-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink-soft)] flex items-center justify-center gap-1.5"
                >
                  <Upload size={13} />
                  <span>Restore a backup ZIP instead</span>
                </button>

                <input
                  ref={backupInputRef}
                  type="file"
                  accept=".zip,application/zip"
                  className="hidden"
                  onChange={(e) => {
                    const f = e.target.files?.[0]
                    e.target.value = ''
                    if (f) void handleRestoreBackup(f)
                  }}
                />
              </div>

              {studioStatus && (
                <p className="rounded-xl border border-[var(--color-accent)]/40 bg-[var(--color-accent)]/10 px-3 py-2 text-xs font-semibold text-[var(--color-ink)]">
                  {studioStatus}
                </p>
              )}
            </div>
          )}

          {step === 5 && (
            <div className="space-y-3.5">
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-[var(--color-ink)]">
                  Start your chapter
                </h2>
                <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
                  A chapter runs 20–45 days and wraps into a Storybook. Start right now or pick a future start date — every day before then runs cleanly in Practice Mode and can be adjusted anytime.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                {(
                  [
                    { id: 'today', label: 'Start today', icon: Play },
                    { id: 'schedule', label: 'Schedule start', icon: Calendar },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon
                  const active = chapterChoice === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setChapterChoice(opt.id)}
                      className={`py-2.5 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 ${
                        active
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/12 text-[var(--color-accent)]'
                          : 'border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-ink-soft)]'
                      }`}
                    >
                      <Icon size={14} />
                      <span>{opt.label}</span>
                    </button>
                  )
                })}
              </div>

              <div className="space-y-2.5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3">
                <div>
                  <label className="text-[11px] font-bold text-[var(--color-ink)] block mb-1">
                    Chapter title (optional)
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.CHAPTER_NAME}
                    value={chapterTitle}
                    onChange={(e) => setChapterTitle(e.target.value)}
                    placeholder="New Chapter"
                    className="w-full py-1.5 px-2.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs text-[var(--color-ink)]"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {chapterChoice === 'schedule' && (
                    <div>
                      <label className="text-[10px] text-[var(--color-ink-soft)] block mb-0.5">
                        Start date
                      </label>
                      <input
                        type="date"
                        value={scheduleDate}
                        min={todayDate}
                        onChange={(e) => setScheduleDate(e.target.value)}
                        className="w-full py-1.5 px-2 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs text-[var(--color-ink)]"
                      />
                    </div>
                  )}
                  <div className={chapterChoice === 'today' ? 'col-span-2' : ''}>
                    <label className="text-[10px] text-[var(--color-ink-soft)] block mb-0.5">
                      Length ({MIN_CHAPTER_DAYS}–{MAX_CHAPTER_DAYS} days)
                    </label>
                    <input
                      type="number"
                      min={MIN_CHAPTER_DAYS}
                      max={MAX_CHAPTER_DAYS}
                      value={chapterLengthInput}
                      onChange={(e) => setChapterLengthInput(e.target.value)}
                      onBlur={() => {
                        const parsed = Number.parseInt(chapterLengthInput, 10)
                        const clamped = Number.isFinite(parsed)
                          ? Math.max(MIN_CHAPTER_DAYS, Math.min(MAX_CHAPTER_DAYS, parsed))
                          : DEFAULT_CHAPTER_DAYS
                        setChapterLengthInput(String(clamped))
                      }}
                      className="w-full py-1.5 px-2.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs text-[var(--color-ink)]"
                    />
                  </div>
                </div>

                <div className="pt-1.5 border-t border-[var(--color-line)] space-y-1.5">
                  <label className="text-[11px] font-bold text-[var(--color-ink)] block">
                    Opening line (unchangeable, shown on Storybook back cover)
                  </label>
                  <input
                    type="text"
                    maxLength={LIMITS.BACK_COVER_TEXT}
                    value={openingQuoteText}
                    onChange={(e) => setOpeningQuoteText(e.target.value)}
                    placeholder="One line to open this chapter..."
                    className="w-full py-1.5 px-2.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs text-[var(--color-ink)]"
                  />
                  <input
                    type="text"
                    maxLength={LIMITS.USER_NAME}
                    value={openingQuoteAuthor}
                    onChange={(e) => {
                      setAuthorTouched(true)
                      setOpeningQuoteAuthor(e.target.value)
                    }}
                    placeholder="Name on quote (optional)"
                    className="w-full py-1 px-2.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] text-[var(--color-ink)]"
                  />
                </div>
              </div>

              {chapterChoice === 'schedule' && scheduleDate > todayDate && (
                <p className="text-[11px] text-[var(--color-ink-soft)] rounded-xl border border-[var(--color-warn)]/40 bg-[var(--color-warn)]/10 p-2.5">
                  Until {scheduleDate}, you&apos;ll explore in <strong>Practice Mode</strong> (past practice entries clear each new day). You can edit this date anytime in Settings or from the Practice banner.
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <footer className="px-5 py-3 border-t border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2">
          <button
            type="button"
            disabled={step === 0 || finishing}
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)] disabled:opacity-40"
          >
            <ArrowLeft size={13} />
            <span>Back</span>
          </button>

          <span className="text-[11px] font-semibold text-[var(--color-ink-soft)]">
            Step {step + 1} of {TOTAL_STEPS}
          </span>

          <button
            type="button"
            disabled={finishing}
            onClick={() => void handleNext()}
            className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold disabled:opacity-50"
          >
            {step === TOTAL_STEPS - 1 ? (
              <>
                <Check size={13} />
                <span>{finishing ? 'Starting...' : 'Done'}</span>
              </>
            ) : (
              <>
                <span>Next</span>
                <ArrowRight size={13} />
              </>
            )}
          </button>
        </footer>
      </div>

      <StudioImportExportModal
        isOpen={studioImportOpen}
        applySettingsByDefault={false}
        onClose={() => setStudioImportOpen(false)}
        onImported={(msg) => {
          setStudioStatus(msg)
        }}
      />

      <StudioGalleryModal
        isOpen={studioGalleryOpen}
        activeJars={galleryJars}
        activeTrinkets={galleryTrinkets}
        selectedJarId={galleryJars[0]?.id ?? null}
        effectiveDate={todayDate}
        onClose={() => setStudioGalleryOpen(false)}
        onImported={async (msg) => {
          setStudioStatus(msg)
          const repo = new StudioRepository()
          const [jars, trinkets] = await Promise.all([
            repo.getJars({ includeRetired: false }),
            repo.getTrinkets(undefined, { includeRetired: false }),
          ])
          setGalleryJars(jars)
          setGalleryTrinkets(trinkets)
        }}
      />
    </div>
  )
}
