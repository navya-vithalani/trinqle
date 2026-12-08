import React, { useMemo, useRef, useState } from 'react'
import {
  Sparkles,
  BookOpen,
  BarChart3,
  Sliders,
  ShieldCheck,
  Heart,
  Upload,
  ChevronLeft,
  ChevronRight,
  Clock,
  Compass,
  Check,
  Smartphone,
} from 'lucide-react'
import starterPackRaw from '../../content/starter-form-pack.json'
import { CHARACTERS, getCharacter } from '../../characters/registry'
import { themeRegistry, getAllThemes, applyThemeById } from '../../themes/registry'
import { DEFAULT_CHAPTER_DAYS, getPlannedEndBounds } from '../../core/chapters'
import { addDays, logicalDate } from '../../core/logicalDay'
import { isNativePlatform } from '../../core/native/platform'
import { LIMITS } from '../../core/limits'
import {
  formatDateForUser,
  formatTimeByPreference,
  loadAppSettings,
  saveAppSetting,
  updateAppSettings,
  type AppSettings,
} from '../../core/settings'
import { importFormPack } from '../../data/formPack/importer'
import { ChapterRepository, DayRepository } from '../../data/repositories'
import type { FormPack } from '../../data/types'
import { ImportDialog } from '../dialogs/ImportDialog'
import { CharacterStage } from '../components/CharacterStage'
import { useBackLayer } from '../hooks/useBackLayer'

interface OnboardingModalProps {
  isOpen: boolean
  guideOnly?: boolean
  sandboxMode?: boolean
  initialSettings: AppSettings
  onCompleted: () => void
  onCloseGuide?: () => void
  onSandboxClose?: () => void
  onOpenIconGuide?: () => void
  onOpenTermsPrivacy?: () => void
}

interface CarouselSlide {
  id: string
  kicker: string
  title: string
  body: string
  accentNote?: string
  icon: React.ComponentType<{ size?: number; className?: string }>
}

const SLIDES: CarouselSlide[] = [
  {
    id: 'welcome',
    kicker: 'Welcome to Trinqle',
    title: 'A quiet room for your real days',
    body: 'Everything you write here lives solely on your own device. No accounts, no cloud sync, no algorithms, and no AI reading over your shoulder.',
    accentNote: 'Built to feel calm, offline-first, and wholly yours.',
    icon: Heart,
  },
  {
    id: 'form',
    kicker: 'Nightly Ritual',
    title: 'A gentle form that bends to your life',
    body: 'Shape sections, scales, time blocks, and reusable tag libraries to fit your own rhythm—even if you skip days or log late into the night.',
    accentNote: 'Your form can evolve anytime without rewriting yesterday.',
    icon: Sliders,
  },
  {
    id: 'storybook',
    kicker: 'Chapters & Keepsake',
    title: 'Turn seasons of your life into a Storybook',
    body: 'Each 20 to 45 day chapter ends in a closing ceremony, sealing its charts, highlights, reflections, and opening & closing lines into a visual book you keep forever.',
    accentNote: 'Flip through web spreads, print clean sheets, or export standalone HTML.',
    icon: BookOpen,
  },
  {
    id: 'insights',
    kicker: 'Dashboard & Insights',
    title: 'See patterns quietly emerge',
    body: 'Pin favorite charts to Home, spot streaks and target habits, and uncover honest local statistics drawn strictly from your own nights.',
    accentNote: 'Every calculation runs right on your phone.',
    icon: BarChart3,
  },
  {
    id: 'modules',
    kicker: 'Optional Modules',
    title: 'Turn on only what serves this season',
    body: 'Enable menstrual Cycle tracking with phase overlays, Tracking extras for goals and streaks, or Question of the Day prompts whenever you wish.',
    accentNote: 'Every module stays reversible in Settings.',
    icon: Sparkles,
  },
  {
    id: 'privacy',
    kicker: 'Your Device, Your Keepsake',
    title: 'Protect and back up your archive',
    body: 'Because nothing leaves your phone or tablet, save Full Backup ZIPs now and then, lock the app with a PIN if shared, and explore every button below.',
    accentNote: 'Private by design from the first page to the last.',
    icon: ShieldCheck,
  },
]

function detectInstallHint(): { show: boolean; isIos: boolean; message: string } {
  if (isNativePlatform() || typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { show: false, isIos: false, message: '' }
  }
  const nav = navigator as Navigator & { standalone?: boolean }
  const isStandalone =
    window.matchMedia?.('(display-mode: standalone)').matches || nav.standalone === true
  if (isStandalone) return { show: false, isIos: false, message: '' }

  const ua = navigator.userAgent || ''
  const isIos = /iPhone|iPad|iPod/i.test(ua)
  if (isIos) {
    return {
      show: true,
      isIos: true,
      message:
        'Using iPhone or iPad Safari? Tap Share -> Add to Home Screen so iOS preserves your offline storage and enables reminders.',
    }
  }
  return {
    show: true,
    isIos: false,
    message:
      'Viewing in a browser tab: installing Trinqle from your browser menu keeps it one tap away offline and improves persistent storage.',
  }
}

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  isOpen,
  guideOnly = false,
  sandboxMode = false,
  initialSettings,
  onCompleted,
  onCloseGuide,
  onSandboxClose,
  onOpenIconGuide,
  onOpenTermsPrivacy,
}) => {
  const [stage, setStage] = useState<'carousel' | 'setup'>('carousel')
  useBackLayer(
    isOpen,
    () => {
      if (guideOnly) {
        onCloseGuide?.()
      } else if (sandboxMode) {
        onSandboxClose?.()
      }
    },
    { blockBack: !guideOnly && !sandboxMode, scrollLock: true }
  )
  const [slideIdx, setSlideIdx] = useState(0)
  const [setupStep, setSetupStep] = useState<1 | 2 | 3 | 4 | 5>(1)

  // Setup state initialized sensibly from initialSettings
  const [userName, setUserName] = useState(initialSettings.userName || '')
  const [formWindowStart, setFormWindowStart] = useState(initialSettings.formWindowStart || '21:00')
  const [formWindowEnd, setFormWindowEnd] = useState(initialSettings.formWindowEnd || '03:00')
  const [cycleEnabled, setCycleEnabled] = useState(Boolean(initialSettings.modules.cycle))
  const [trackingExtrasEnabled, setTrackingExtrasEnabled] = useState(
    Boolean(
      initialSettings.modules.trackingExtras?.streaks ||
        initialSettings.modules.trackingExtras?.targets
    )
  )
  const [qotdEnabled, setQotdEnabled] = useState(
    initialSettings.modules.qotd !== undefined ? Boolean(initialSettings.modules.qotd) : true
  )
  const [formChoice, setFormChoice] = useState<'starter' | 'empty'>('starter')

  const [themeId, setThemeId] = useState(initialSettings.themeId || 'cutesy-light')
  const [characterId, setCharacterId] = useState(initialSettings.characterId || 'white-cat')
  const [chapterTitle, setChapterTitle] = useState('New Chapter')

  const setupTodayLogical = useMemo(
    () => logicalDate(new Date(), undefined, formWindowEnd, formWindowStart),
    [formWindowEnd, formWindowStart]
  )
  const dateBounds = useMemo(() => getPlannedEndBounds(setupTodayLogical), [setupTodayLogical])
  const [plannedEndDate, setPlannedEndDate] = useState(() =>
    addDays(logicalDate(new Date(), undefined, initialSettings.formWindowEnd, initialSettings.formWindowStart), DEFAULT_CHAPTER_DAYS - 1)
  )
  const [openingLine, setOpeningLine] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  // Restore backup file flow
  const fileInputRef = useRef<HTMLInputElement | null>(null)
  const [restoreFile, setRestoreFile] = useState<File | null>(null)
  const [isRestoreOpen, setIsRestoreOpen] = useState(false)

  const installHint = useMemo(() => detectInstallHint(), [])
  const allThemes = useMemo(() => getAllThemes(), [])
  const activeChar = getCharacter(characterId)
  const activeTheme = themeRegistry[themeId] || allThemes[0]

  if (!isOpen) return null

  const effectivePlannedEnd =
    plannedEndDate >= dateBounds.minDate && plannedEndDate <= dateBounds.maxDate
      ? plannedEndDate
      : addDays(setupTodayLogical, DEFAULT_CHAPTER_DAYS - 1)

  const handleOpenRestorePicker = () => {
    fileInputRef.current?.click()
  }

  const handleRestoreFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    e.target.value = ''
    setRestoreFile(file)
    setIsRestoreOpen(true)
  }

  const handleRestoreSuccess = async () => {
    setIsRestoreOpen(false)
    setRestoreFile(null)
    const [reloaded, chCount, dayCount] = await Promise.all([
      loadAppSettings(),
      new ChapterRepository().getChaptersCount(),
      new DayRepository().getTotalDaysCount(),
    ])
    if (!reloaded.onboardingDone && (chCount > 0 || dayCount > 0)) {
      await saveAppSetting('onboardingDone', true)
    } else if (!reloaded.onboardingDone) {
      await saveAppSetting('onboardingDone', true)
    }
    onCompleted()
  }

  const handleSeedDemoFromOnboarding = async () => {
    if (sandboxMode) {
      onSandboxClose?.()
      onCompleted()
      return
    }
    setBusy(true)
    setErrorMsg(null)
    try {
      const { seedFreshDemoExperience } = await import('../../tools/demoData')
      await seedFreshDemoExperience()
      await saveAppSetting('onboardingDone', true)
      onCompleted()
    } catch (e: unknown) {
      setErrorMsg(e instanceof Error ? e.message : 'Unable to prepare demo journal')
    } finally {
      setBusy(false)
    }
  }

  const handleFinishSetup = async () => {
    if (sandboxMode) {
      onSandboxClose?.()
      onCompleted()
      return
    }
    if (busy) return
    setBusy(true)
    setErrorMsg(null)
    try {
      const startHour = parseInt(formWindowStart.split(':')[0] || '21', 10)
      const endHour = parseInt(formWindowEnd.split(':')[0] || '3', 10)
      const trimmedName = userName.trim()

      applyThemeById(themeId)
      if (formChoice === 'starter') {
        await importFormPack(starterPackRaw as unknown as FormPack, 'replace')
      }

      const chapterRepo = new ChapterRepository()
      const existingOpen = await chapterRepo.getOpenChapter()
      if (!existingOpen) {
        const trimmedLine = openingLine.trim()
        await chapterRepo.createChapter({
          startDate: setupTodayLogical,
          plannedEndDate: effectivePlannedEnd,
          themeId,
          characterId,
          title: chapterTitle.trim() || 'New Chapter',
          openingQuote: trimmedLine
            ? {
                text: trimmedLine,
                name: trimmedName || 'Me',
                date: setupTodayLogical,
              }
            : undefined,
        })
      }

      // Commit settings + onboardingDone atomically AFTER form pack & Chapter 1 are ready
      await updateAppSettings({
        userName: trimmedName,
        formWindowStart,
        formWindowEnd,
        windowStartHour: Number.isFinite(startHour) ? startHour : 21,
        windowEndHour: Number.isFinite(endHour) ? endHour : 3,
        modules: {
          ...initialSettings.modules,
          cycle: cycleEnabled,
          qotd: qotdEnabled,
          trackingExtras: {
            streaks: trackingExtrasEnabled,
            targets: trackingExtrasEnabled,
            addedLater: trackingExtrasEnabled,
          },
        },
        themeId,
        characterId,
        characterName: activeChar.name,
        onboardingDone: true,
      })
      onCompleted()
    } catch (e: unknown) {
      setErrorMsg(e instanceof Error ? e.message : 'Could not finish onboarding setup')
    } finally {
      setBusy(false)
    }
  }

  const currentSlide = SLIDES[slideIdx]
  const SlideIcon = currentSlide.icon

  return (
    <div
      className="fixed inset-0 z-[72] bg-[var(--color-bg)] flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={guideOnly ? 'Welcome guide' : 'Trinqle onboarding'}
    >
      <div className="w-full max-w-[440px] bg-[var(--color-surface)] border-2 border-[var(--color-line)] rounded-[var(--radius-l)] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]">
        {sandboxMode && (
          <div className="px-4 py-1.5 bg-[var(--color-accent2)] text-[var(--color-on-accent,white)] text-[11px] font-bold flex items-center justify-between gap-2 shrink-0">
            <span>Sandbox Onboarding Preview · Nothing saved</span>
            <button
              type="button"
              onClick={() => onSandboxClose?.()}
              className="px-2 py-0.5 rounded-full bg-[var(--color-surface)]/25 hover:bg-[var(--color-surface)]/35 text-[10px] font-extrabold shrink-0"
            >
              Exit Sandbox
            </button>
          </div>
        )}
        {/* Top bar */}
        <header className="px-4 py-3 border-b border-[var(--color-line)] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-sm font-extrabold tracking-tight text-[var(--color-accent)]">
              Trinqle
            </span>
            <span className="text-[11px] font-semibold text-[var(--color-ink-soft)] truncate">
              {stage === 'carousel'
                ? `${slideIdx + 1} of ${SLIDES.length}`
                : `Setup · Step ${setupStep} of 5`}
            </span>
          </div>

          {stage === 'carousel' ? (
            <button
              type="button"
              onClick={() => {
                if (guideOnly) {
                  onCloseGuide?.()
                } else {
                  setStage('setup')
                }
              }}
              className="text-xs font-bold text-[var(--color-accent)] hover:underline px-2 py-1"
            >
              {guideOnly ? 'Close' : 'Skip'}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setStage('carousel')}
              className="text-[11px] font-semibold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] px-2 py-1"
            >
              Review guide
            </button>
          )}
        </header>

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-4">
          {stage === 'carousel' ? (
            <div key={currentSlide.id} className="space-y-4 animate-in fade-in duration-300">
              <div className="flex items-center justify-between">
                <span className="px-2.5 py-1 rounded-full bg-[var(--color-accent)]/12 text-[var(--color-accent)] text-[10px] font-extrabold uppercase tracking-wider">
                  {currentSlide.kicker}
                </span>
                <div className="w-10 h-10 rounded-2xl bg-[var(--color-accent)]/12 text-[var(--color-accent)] flex items-center justify-center">
                  <SlideIcon size={20} />
                </div>
              </div>

              {slideIdx === 0 && (
                <div className="rounded-[var(--radius-m)] overflow-hidden">
                  <CharacterStage
                    characterId={characterId}
                    greetingText="Welcome home. Let’s build a calm space for your days."
                    ambientMood="excited"
                  />
                </div>
              )}

              <div className="space-y-2">
                <h2 className="text-xl font-extrabold text-[var(--color-ink)] leading-snug">
                  {currentSlide.title}
                </h2>
                <p className="text-sm text-[var(--color-ink-soft)] leading-relaxed">
                  {currentSlide.body}
                </p>
                {currentSlide.accentNote && (
                  <p className="text-xs font-semibold text-[var(--color-accent)]">
                    {currentSlide.accentNote}
                  </p>
                )}
              </div>

              {slideIdx === 0 && installHint.show && (
                <div className="p-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] flex items-start gap-2.5 text-xs">
                  <Smartphone size={16} className="text-[var(--color-accent)] shrink-0 mt-0.5" />
                  <p className="text-[var(--color-ink-soft)] leading-snug">
                    {installHint.message}
                  </p>
                </div>
              )}

              {slideIdx === SLIDES.length - 1 && (onOpenIconGuide || onOpenTermsPrivacy) && (
                <div className="p-3 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] space-y-2">
                  <p className="text-[11px] font-bold text-[var(--color-ink-soft)] uppercase tracking-wider">
                    Reference &amp; Transparency
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {onOpenIconGuide && (
                      <button
                        type="button"
                        onClick={onOpenIconGuide}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
                      >
                        <Compass size={14} className="text-[var(--color-accent)]" />
                        <span>Icon guide</span>
                      </button>
                    )}
                    {onOpenTermsPrivacy && (
                      <button
                        type="button"
                        onClick={onOpenTermsPrivacy}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] hover:border-[var(--color-accent)]"
                      >
                        <ShieldCheck size={14} className="text-[var(--color-accent)]" />
                        <span>Terms and Privacy</span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Progress dots */}
              <div className="flex items-center justify-center gap-1.5 pt-2" aria-label="Intro progress">
                {SLIDES.map((s, idx) => (
                  <button
                    key={s.id}
                    type="button"
                    aria-label={`Slide ${idx + 1}: ${s.kicker}`}
                    onClick={() => setSlideIdx(idx)}
                    className={`h-2 rounded-full transition-all ${
                      idx === slideIdx
                        ? 'w-6 bg-[var(--color-accent)]'
                        : 'w-2 bg-[var(--color-line)] hover:bg-[var(--color-ink-soft)]/50'
                    }`}
                  />
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {setupStep === 1 && (
                <div className="space-y-3">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-accent)]">
                    Step 1 · Your Name
                  </span>
                  <h2 className="text-lg font-extrabold text-[var(--color-ink)]">
                    What should your Storybook call you?
                  </h2>
                  <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
                    Your name gently appears in greetings and beside quotes on each chapter’s back
                    cover. You can always change or clear it later in Profile.
                  </p>
                  <input
                    type="text"
                    maxLength={LIMITS.USER_NAME}
                    aria-label="Your name"
                    placeholder="Your display name (optional)..."
                    value={userName}
                    onChange={(e) => setUserName(e.target.value)}
                    className="w-full p-3 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-sm font-semibold text-[var(--color-ink)] focus:outline-none focus:border-[var(--color-accent)]"
                  />
                </div>
              )}

              {setupStep === 2 && (
                <div className="space-y-3">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-accent)]">
                    Step 2 · Logical Day
                  </span>
                  <h2 className="text-lg font-extrabold text-[var(--color-ink)]">
                    When does your day change?
                  </h2>
                  <p className="text-xs text-[var(--color-ink-soft)] leading-relaxed">
                    Night owls don’t live strictly by midnight. Set your nightly window and the hour
                    when one day gives way to the next. For example, at{' '}
                    {formatTimeByPreference('02:00', initialSettings.timeFormat)} before an{' '}
                    {formatTimeByPreference('03:00', initialSettings.timeFormat)} boundary it still
                    counts as yesterday.
                  </p>
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <label className="space-y-1 text-xs">
                      <span className="font-bold text-[var(--color-ink)] flex items-center gap-1">
                        <Clock size={12} className="text-[var(--color-accent)]" />
                        Night opens at
                      </span>
                      <input
                        type="time"
                        aria-label="Night opens at"
                        value={formWindowStart}
                        onChange={(e) => setFormWindowStart(e.target.value)}
                        className="w-full p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-center"
                      />
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="font-bold text-[var(--color-ink)] flex items-center gap-1">
                        <Clock size={12} className="text-[var(--color-accent)]" />
                        Day changes at
                      </span>
                      <input
                        type="time"
                        aria-label="Day changes at"
                        value={formWindowEnd}
                        onChange={(e) => setFormWindowEnd(e.target.value)}
                        className="w-full p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-center"
                      />
                    </label>
                  </div>
                </div>
              )}

              {setupStep === 3 && (
                <div className="space-y-3">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-accent)]">
                    Step 3 · Optional Modules
                  </span>
                  <h2 className="text-lg font-extrabold text-[var(--color-ink)]">
                    Choose helpful extras
                  </h2>
                  <p className="text-xs text-[var(--color-ink-soft)]">
                    Toggle any companion tools you want right now. Every switch stays changeable in Settings.
                  </p>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={cycleEnabled}
                      onClick={() => setCycleEnabled((v) => !v)}
                      className={`w-full text-left p-3 rounded-[var(--radius-m)] border-2 flex items-center justify-between gap-3 transition-colors ${
                        cycleEnabled
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/8'
                          : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                      }`}
                    >
                      <div>
                        <span className="text-xs font-extrabold text-[var(--color-ink)] block">
                          Cycle Tracking
                        </span>
                        <span className="text-[11px] text-[var(--color-ink-soft)]">
                          Period calendar, symptoms &amp; cycle-phase curve overlays.
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                          cycleEnabled
                            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                            : 'bg-[var(--color-line)] text-[var(--color-ink-soft)]'
                        }`}
                      >
                        {cycleEnabled ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={trackingExtrasEnabled}
                      onClick={() => setTrackingExtrasEnabled((v) => !v)}
                      className={`w-full text-left p-3 rounded-[var(--radius-m)] border-2 flex items-center justify-between gap-3 transition-colors ${
                        trackingExtrasEnabled
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/8'
                          : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                      }`}
                    >
                      <div>
                        <span className="text-xs font-extrabold text-[var(--color-ink)] block">
                          Tracking Extras
                        </span>
                        <span className="text-[11px] text-[var(--color-ink-soft)]">
                          Habit streaks, daily/weekly target meters, &amp; added-later flags.
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                          trackingExtrasEnabled
                            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                            : 'bg-[var(--color-line)] text-[var(--color-ink-soft)]'
                        }`}
                      >
                        {trackingExtrasEnabled ? 'ON' : 'OFF'}
                      </span>
                    </button>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={qotdEnabled}
                      onClick={() => setQotdEnabled((v) => !v)}
                      className={`w-full text-left p-3 rounded-[var(--radius-m)] border-2 flex items-center justify-between gap-3 transition-colors ${
                        qotdEnabled
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/8'
                          : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                      }`}
                    >
                      <div>
                        <span className="text-xs font-extrabold text-[var(--color-ink)] block">
                          Question of the Day
                        </span>
                        <span className="text-[11px] text-[var(--color-ink-soft)]">
                          A thoughtful optional prompt beneath your daily check-in.
                        </span>
                      </div>
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold shrink-0 ${
                          qotdEnabled
                            ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,white)]'
                            : 'bg-[var(--color-line)] text-[var(--color-ink-soft)]'
                        }`}
                      >
                        {qotdEnabled ? 'ON' : 'OFF'}
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {setupStep === 4 && (
                <div className="space-y-3">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-accent)]">
                    Step 4 · Your Nightly Form
                  </span>
                  <h2 className="text-lg font-extrabold text-[var(--color-ink)]">
                    How would you like to begin?
                  </h2>
                  <p className="text-xs text-[var(--color-ink-soft)]">
                    Start with Trinqle’s rich starter pack (editable anytime) or a completely clean
                    blank canvas.
                  </p>

                  <div className="space-y-2.5">
                    <button
                      type="button"
                      onClick={() => setFormChoice('starter')}
                      aria-pressed={formChoice === 'starter'}
                      className={`w-full text-left p-3.5 rounded-[var(--radius-m)] border-2 flex items-start justify-between gap-2 transition-colors ${
                        formChoice === 'starter'
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/10'
                          : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                      }`}
                    >
                      <div>
                        <span className="text-xs font-extrabold text-[var(--color-ink)] block">
                          Sample starter pack (Recommended)
                        </span>
                        <span className="text-[11px] text-[var(--color-ink-soft)]">
                          Morning, Afternoon, Evening, Health &amp; Sleep sections ready to personalize.
                        </span>
                      </div>
                      {formChoice === 'starter' && (
                        <Check size={16} className="text-[var(--color-accent)] shrink-0 mt-0.5" />
                      )}
                    </button>

                    <button
                      type="button"
                      onClick={() => setFormChoice('empty')}
                      aria-pressed={formChoice === 'empty'}
                      className={`w-full text-left p-3.5 rounded-[var(--radius-m)] border-2 flex items-start justify-between gap-2 transition-colors ${
                        formChoice === 'empty'
                          ? 'border-[var(--color-accent)] bg-[var(--color-accent)]/10'
                          : 'border-[var(--color-line)] bg-[var(--color-bg)]'
                      }`}
                    >
                      <div>
                        <span className="text-xs font-extrabold text-[var(--color-ink)] block">
                          Empty form (start from scratch)
                        </span>
                        <span className="text-[11px] text-[var(--color-ink-soft)]">
                          Start blank and craft your own sections in the Form Editor.
                        </span>
                      </div>
                      {formChoice === 'empty' && (
                        <Check size={16} className="text-[var(--color-accent)] shrink-0 mt-0.5" />
                      )}
                    </button>
                  </div>

                  <div className="pt-2 border-t border-[var(--color-line)]">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleSeedDemoFromOnboarding()}
                      className="w-full py-2 px-3 rounded-[var(--radius-pill)] border border-dashed border-[var(--color-accent2)] bg-[var(--color-accent2)]/10 text-[11px] font-bold text-[var(--color-ink)] hover:bg-[var(--color-accent2)]/20 disabled:opacity-50"
                    >
                      {busy
                        ? 'Preparing demo journal...'
                        : 'See the scope of the app using fresh demo data'}
                    </button>
                  </div>
                </div>
              )}

              {setupStep === 5 && (
                <div className="space-y-3">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[var(--color-accent)]">
                    Step 5 · Begin Your Chapter
                  </span>
                  <h2 className="text-lg font-extrabold text-[var(--color-ink)]">
                    Name &amp; set the tone for your chapter
                  </h2>

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[var(--color-ink)] block">
                      Working title
                    </label>
                    <input
                      type="text"
                      maxLength={LIMITS.CHAPTER_NAME}
                      aria-label="Chapter working title"
                      value={chapterTitle}
                      onChange={(e) => setChapterTitle(e.target.value)}
                      placeholder="New Chapter"
                      className="w-full p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold text-[var(--color-ink)]"
                    />
                  </div>

                  <div className="grid grid-cols-2 gap-2.5">
                    <label className="space-y-1 text-xs">
                      <span className="font-bold text-[var(--color-ink)] block">Theme</span>
                      <select
                        aria-label="First chapter theme"
                        value={themeId}
                        onChange={(e) => {
                          setThemeId(e.target.value)
                          applyThemeById(e.target.value)
                        }}
                        className="w-full p-2 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold"
                      >
                        {allThemes.map((t) => (
                          <option key={t.id} value={t.id}>
                            {t.name}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label className="space-y-1 text-xs">
                      <span className="font-bold text-[var(--color-ink)] block">Companion</span>
                      <select
                        aria-label="First chapter companion"
                        value={characterId}
                        onChange={(e) => setCharacterId(e.target.value)}
                        className="w-full p-2 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold"
                      >
                        {CHARACTERS.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  {/* Quick swatch & companion preview */}
                  <div className="p-2.5 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] flex items-center gap-3">
                    <img
                      src={activeChar.svg}
                      alt={activeChar.name}
                      className="w-9 h-9 object-contain shrink-0"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-[var(--color-ink)] break-words">
                        {activeTheme?.name} · {activeChar.name}
                      </p>
                      <p className="text-[10px] text-[var(--color-ink-soft)] break-words">
                        Chapter companion &amp; palette
                      </p>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <label className="font-bold text-[var(--color-ink)]">Planned end date</label>
                      <span className="text-[10px] text-[var(--color-ink-soft)]">
                        20–45 days ({formatDateForUser(dateBounds.minDate)} –{' '}
                        {formatDateForUser(dateBounds.maxDate)})
                      </span>
                    </div>
                    <input
                      type="date"
                      aria-label="Planned end date"
                      min={dateBounds.minDate}
                      max={dateBounds.maxDate}
                      value={effectivePlannedEnd}
                      onChange={(e) => setPlannedEndDate(e.target.value)}
                      className="w-full p-2 rounded-[var(--radius-m)] border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-semibold"
                    />
                  </div>

                  <div className="space-y-1">
                    <label className="text-xs font-bold text-[var(--color-ink)] block">
                      Opening line
                    </label>
                    <textarea
                      rows={2}
                      maxLength={200}
                      aria-label="Opening line"
                      placeholder="One line about what you expect or hope for this chapter..."
                      value={openingLine}
                      onChange={(e) => setOpeningLine(e.target.value)}
                      className="w-full p-2.5 rounded-[var(--radius-m)] border-2 border-[var(--color-line)] bg-[var(--color-bg)] text-xs text-[var(--color-ink)] resize-none"
                    />
                    <p className="text-[10px] font-semibold text-[var(--color-warn)]">
                      This opening line cannot be changed once your chapter begins.
                    </p>
                  </div>
                </div>
              )}

              {errorMsg && (
                <p className="text-xs font-bold text-[var(--color-danger)] bg-[var(--color-danger)]/10 border border-[var(--color-danger)]/30 rounded-lg p-2">
                  {errorMsg}
                </p>
              )}
            </div>
          )}
        </div>

        {/* Footer controls */}
        <footer className="px-4 py-3 border-t border-[var(--color-line)] bg-[var(--color-bg)] flex items-center justify-between gap-2 shrink-0">
          {!guideOnly && !sandboxMode ? (
            <>
              <input
                ref={fileInputRef}
                type="file"
                accept=".zip,application/zip,application/x-zip-compressed,application/octet-stream"
                onChange={handleRestoreFileChange}
                className="hidden"
                aria-label="Choose backup file to restore"
              />
              <button
                type="button"
                onClick={handleOpenRestorePicker}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-[11px] font-bold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] hover:border-[var(--color-accent)]"
              >
                <Upload size={12} />
                <span>Restore backup</span>
              </button>
            </>
          ) : (
            <span />
          )}

          <div className="flex items-center gap-2">
            {stage === 'carousel' ? (
              <>
                {slideIdx > 0 && (
                  <button
                    type="button"
                    onClick={() => setSlideIdx((i) => Math.max(0, i - 1))}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)]"
                  >
                    <ChevronLeft size={14} />
                    <span>Previous</span>
                  </button>
                )}
                {slideIdx < SLIDES.length - 1 ? (
                  <button
                    type="button"
                    onClick={() => setSlideIdx((i) => Math.min(SLIDES.length - 1, i + 1))}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
                  >
                    <span>Next</span>
                    <ChevronRight size={14} />
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      if (guideOnly) onCloseGuide?.()
                      else setStage('setup')
                    }}
                    className="px-4 py-2 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
                  >
                    {guideOnly ? 'Done' : 'Begin setup'}
                  </button>
                )}
              </>
            ) : (
              <>
                {setupStep > 1 && (
                  <button
                    type="button"
                    onClick={() => setSetupStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4 | 5) : s))}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-[var(--radius-pill)] border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)]"
                  >
                    <ChevronLeft size={14} />
                    <span>Previous</span>
                  </button>
                )}
                {setupStep < 5 ? (
                  <button
                    type="button"
                    onClick={() => setSetupStep((s) => (s < 5 ? ((s + 1) as 1 | 2 | 3 | 4 | 5) : s))}
                    className="inline-flex items-center gap-1 px-4 py-2 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
                  >
                    <span>Continue</span>
                    <ChevronRight size={14} />
                  </button>
                ) : (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleFinishSetup()}
                    className="px-4 py-2 rounded-[var(--radius-pill)] bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold disabled:opacity-50"
                  >
                    {busy ? 'Creating chapter...' : 'Start first chapter'}
                  </button>
                )}
              </>
            )}
          </div>
        </footer>
      </div>

      {isRestoreOpen && (
        <ImportDialog
          isOpen={isRestoreOpen}
          initialFile={restoreFile}
          onClose={() => {
            setIsRestoreOpen(false)
            setRestoreFile(null)
          }}
          onSuccess={() => void handleRestoreSuccess()}
        />
      )}
    </div>
  )
}
