import React, { useRef, useState } from 'react'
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
import { restoreBackupV5Zip } from '../../core/backupV5'
import {
  DEFAULT_CHAPTER_DAYS,
  MAX_CHAPTER_DAYS,
  MIN_CHAPTER_DAYS,
} from '../../core/chapters'
import { addDays, isDayReviewEndValidForBoundary, logicalDateFromBoundary } from '../../core/logicalDay'
import { scheduleChapterStart, startChapterAndClearPractice } from '../../core/practiceMode'
import {
  saveAppSetting,
  updateAppSettings,
  type AppSettings,
} from '../../core/settings'
import { importStudioFile } from '../../core/studioPack/importer'
import { PreferenceTimeInput } from '../components/PreferenceTimeInput'
import { useBackLayer } from '../hooks/useBackLayer'

interface OnboardingModalProps {
  isOpen: boolean
  appSettings: AppSettings
  onComplete: (action?: { openStudio?: { openImport?: boolean }; openGallery?: boolean }) => void
}

const TOTAL_STEPS = 5

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  appSettings,
  onComplete,
}) => {
  useBackLayer(isOpen, () => {}, { blockBack: true, scrollLock: true })

  const [step, setStep] = useState(0)
  const [userName, setUserName] = useState(appSettings.userName || '')
  const [dayStartsAt, setDayStartsAt] = useState(appSettings.dayStartsAt || '03:00')
  const [dayReviewStart, setDayReviewStart] = useState(appSettings.dayReviewStart || '21:00')
  const [dayReviewEnd, setDayReviewEnd] = useState(appSettings.dayReviewEnd || '03:00')
  const [dayReviewAlwaysOpen, setDayReviewAlwaysOpen] = useState(appSettings.dayReviewAlwaysOpen)
  const [timeErr, setTimeErr] = useState<string | null>(null)

  const [cycleEnabled, setCycleEnabled] = useState(Boolean(appSettings.modules.cycle))
  const [studioStatus, setStudioStatus] = useState<string | null>(null)
  const [studioBusy, setStudioBusy] = useState(false)

  const todayDate = logicalDateFromBoundary(new Date(), dayStartsAt)
  const [chapterChoice, setChapterChoice] = useState<'today' | 'schedule' | 'practice'>('today')
  const [scheduleDate, setScheduleDate] = useState(() => addDays(todayDate, 1))
  const [chapterLength, setChapterLength] = useState(DEFAULT_CHAPTER_DAYS)
  const [chapterTitle, setChapterTitle] = useState('')
  const [finishing, setFinishing] = useState(false)

  const backupInputRef = useRef<HTMLInputElement | null>(null)

  if (!isOpen) return null

  const saveDaySettings = async () => {
    await updateAppSettings({
      userName: userName.trim(),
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
    setStudioBusy(true)
    setStudioStatus(null)
    try {
      await importStudioFile(starterStudioRaw, { mode: 'add', effectiveDate: todayDate })
      setStudioStatus('Starter Studio loaded! You can customize anything later in Studio.')
    } catch (err) {
      setStudioStatus(err instanceof Error ? err.message : 'Unable to import Starter Studio')
    } finally {
      setStudioBusy(false)
    }
  }

  const handleRestoreBackup = async (file: File) => {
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

  const finishOnboarding = async (followAction?: {
    openStudio?: { openImport?: boolean }
    openGallery?: boolean
  }) => {
    setFinishing(true)
    try {
      await saveDaySettings()
      if (chapterChoice === 'today') {
        await startChapterAndClearPractice({
          startDate: todayDate,
          lengthDays: chapterLength,
          title: chapterTitle.trim() || undefined,
        })
      } else if (chapterChoice === 'schedule') {
        if (scheduleDate <= todayDate) {
          await startChapterAndClearPractice({
            startDate: todayDate,
            lengthDays: chapterLength,
            title: chapterTitle.trim() || undefined,
          })
        } else {
          await scheduleChapterStart({
            startDate: scheduleDate,
            lengthDays: chapterLength,
            title: chapterTitle.trim() || undefined,
          })
        }
      } else {
        await scheduleChapterStart(null)
      }
      await saveAppSetting('onboardingDone', true)
      onComplete(followAction)
    } finally {
      setFinishing(false)
    }
  }

  const handleNext = async () => {
    if (step === 1 && !dayReviewAlwaysOpen) {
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
    <div
      className="fixed inset-0 z-[85] flex items-center justify-center p-4 bg-[var(--color-bg)]/95 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Welcome to Trinqle"
    >
      <div className="w-full max-w-md rounded-[var(--radius-l)] border-2 border-[var(--color-line)] bg-[var(--color-surface)] shadow-2xl flex flex-col max-h-[90vh] overflow-hidden">
        {/* Progress Header */}
        <header className="px-5 pt-4 pb-3 border-b border-[var(--color-line)] bg-[var(--color-bg)] space-y-2.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Sparkles size={16} className="text-[var(--color-accent)]" />
              <span className="text-sm font-extrabold text-[var(--color-ink)]">
                Welcome to Trinqle
              </span>
            </div>
            <button
              type="button"
              onClick={() => void finishOnboarding()}
              className="text-xs font-semibold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
            >
              Skip setup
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

          {step === 2 && (
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-[var(--color-ink)]">
                  Optional modules
                </h2>
                <p className="text-xs text-[var(--color-ink-soft)]">
                  Everything optional stays off unless you want it. You can change this anytime in Settings.
                </p>
              </div>

              <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Droplets size={16} className="text-[var(--color-accent)]" />
                    <span className="text-xs font-bold text-[var(--color-ink)]">
                      Cycle Tracking
                    </span>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={cycleEnabled}
                    aria-label="Enable Cycle Tracking"
                    onClick={() => setCycleEnabled((v) => !v)}
                    className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                      cycleEnabled ? 'bg-[var(--color-accent)]' : 'bg-[var(--color-line)]'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-5 w-5 transform rounded-full bg-[var(--color-on-accent,white)] shadow-md transition ${
                        cycleEnabled ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
                <p className="text-[11px] text-[var(--color-ink-soft)] leading-relaxed">
                  Observational pattern tracking only — never medical advice and never for contraception.
                </p>
              </div>
            </div>
          )}

          {step === 3 && (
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
                  className="w-full py-2.5 px-4 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold flex items-center justify-center gap-2"
                >
                  <Sparkles size={14} />
                  <span>Use Starter Studio</span>
                </button>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    disabled={studioBusy}
                    onClick={() => void finishOnboarding({ openStudio: { openImport: true } })}
                    className="py-2 px-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] flex items-center justify-center gap-1.5"
                  >
                    <Upload size={13} />
                    <span>Import JSON</span>
                  </button>

                  <button
                    type="button"
                    disabled={studioBusy}
                    onClick={() => void finishOnboarding({ openGallery: true })}
                    className="py-2 px-3 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)] flex items-center justify-center gap-1.5"
                  >
                    <LayoutGrid size={13} />
                    <span>Open Gallery</span>
                  </button>
                </div>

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

              <p className="text-[11px] text-[var(--color-ink-soft)] rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] p-2.5">
                <strong>Getting good insights:</strong> a few daily non-repeating trinkets (like mood, energy, and sleep) give charts and insights the clearest patterns to work with.
              </p>
            </div>
          )}

          {step === 4 && (
            <div className="space-y-3.5">
              <div className="space-y-1">
                <h2 className="text-base font-extrabold text-[var(--color-ink)]">
                  Schedule your first chapter
                </h2>
                <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
                  A chapter is a 20–45 day span that becomes a Storybook. You can start right now, schedule a start date, or practice first.
                </p>
              </div>

              <div className="grid grid-cols-3 gap-1.5">
                {(
                  [
                    { id: 'today', label: 'Start today', icon: Play },
                    { id: 'schedule', label: 'Schedule', icon: Calendar },
                    { id: 'practice', label: 'Practice first', icon: Sparkles },
                  ] as const
                ).map((opt) => {
                  const Icon = opt.icon
                  const active = chapterChoice === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setChapterChoice(opt.id)}
                      className={`py-2 px-2 rounded-xl border text-[11px] font-bold flex flex-col items-center gap-1 ${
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

              {chapterChoice !== 'practice' && (
                <div className="space-y-2.5 rounded-2xl border border-[var(--color-line)] bg-[var(--color-bg)] p-3">
                  <div>
                    <label className="text-[11px] font-bold text-[var(--color-ink)] block mb-1">
                      Chapter 1 title (optional)
                    </label>
                    <input
                      type="text"
                      value={chapterTitle}
                      onChange={(e) => setChapterTitle(e.target.value)}
                      placeholder="e.g. Chapter One"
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
                        value={chapterLength}
                        onChange={(e) =>
                          setChapterLength(
                            Math.max(
                              MIN_CHAPTER_DAYS,
                              Math.min(
                                MAX_CHAPTER_DAYS,
                                Number(e.target.value || DEFAULT_CHAPTER_DAYS)
                              )
                            )
                          )
                        }
                        className="w-full py-1.5 px-2.5 rounded-lg border border-[var(--color-line)] bg-[var(--color-surface)] text-xs text-[var(--color-ink)]"
                      />
                    </div>
                  </div>
                </div>
              )}

              {chapterChoice === 'practice' && (
                <p className="text-xs text-[var(--color-ink-soft)] rounded-xl border border-[var(--color-warn)]/40 bg-[var(--color-warn)]/10 p-3">
                  You&apos;ll start in <strong>Practice Mode</strong>. Past practice entries wipe automatically on day change so you can explore cleanly until Chapter 1 starts.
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
            className="inline-flex items-center gap-1 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold disabled:opacity-50"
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
    </div>
  )
}
