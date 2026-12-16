import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Droplets, Inbox, Moon, Plus, Sparkles, Upload } from 'lucide-react'
import {
  CycleRepository,
  EntryRepository,
  StudioRepository,
} from '../../data/repositories'
import type { Cycle, Entry, Jar, Trinket } from '../../data/types'
import { getAppIconShapeClass } from '../../core/appIconShape'
import { getColorSwatch } from '../../core/colors'
import { resolveStudioIconComponent } from '../../core/questionIcons'
import { describeShowWhenRule, isJarActiveNow, type ShowWhenContext } from '../../core/showWhen'
import { buildGreetingContext, evaluateGreetings } from '../../core/greetings'
import { logicalDateFromBoundary } from '../../core/logicalDay'
import type { AppSettings } from '../../core/settings'
import { CharacterStage } from '../components/CharacterStage'
import { JarModal } from './JarModal'

interface HomeScreenProps {
  appSettings: AppSettings
  onOpenStudio: (options?: { openImport?: boolean; sample?: 'starter' | 'analytic' }) => void
  onOpenCyclePopup?: () => void
  onOpenCyclePage?: () => void
}

export const HomeScreen: React.FC<HomeScreenProps> = ({
  appSettings,
  onOpenStudio,
  onOpenCyclePopup,
  onOpenCyclePage,
}) => {
  const [openJarId, setOpenJarId] = useState<string | null>(null)
  const [jars, setJars] = useState<Jar[]>([])
  const [trinkets, setTrinkets] = useState<Trinket[]>([])
  const [entriesOnDate, setEntriesOnDate] = useState<Entry[]>([])
  const [cycles, setCycles] = useState<Cycle[]>([])
  const [greetingText, setGreetingText] = useState('')
  const [inactiveJarPrompt, setInactiveJarPrompt] = useState<Jar | null>(null)
  const [loading, setLoading] = useState(true)

  const todayDate = useMemo(
    () => logicalDateFromBoundary(new Date(), appSettings.dayStartsAt),
    [appSettings.dayStartsAt]
  )

  const [hoursStr, minsStr] = appSettings.dayStartsAt.split(':')
  const dayBoundaryMinutes = Number(hoursStr || 3) * 60 + Number(minsStr || 0)

  const loadHome = useCallback(async () => {
    setLoading(true)
    try {
      const studioRepo = new StudioRepository()
      const entryRepo = new EntryRepository()
      const cycleRepo = new CycleRepository()

      const [activeJars, activeTrinkets, dayEntries, allCycles, greet] = await Promise.all([
        studioRepo.getJars(),
        studioRepo.getTrinkets(),
        entryRepo.getEntriesForDate(todayDate),
        cycleRepo.getAllCycles(),
        buildGreetingContext(new Date()).catch(() => null),
      ])

      setJars(activeJars)
      setTrinkets(activeTrinkets)
      setEntriesOnDate(dayEntries)
      setCycles(allCycles)

      if (greet) {
        const evaluated = evaluateGreetings(greet.context, greet.dateStr, undefined, {
          greetingSettings: appSettings.greetingSettings,
        })
        setGreetingText(evaluated.text)
      }
    } finally {
      setLoading(false)
    }
  }, [todayDate, appSettings.greetingSettings])

  useEffect(() => {
    void loadHome()
  }, [loadHome])

  const cycleActiveToday = useMemo(
    () =>
      cycles.some(
        (c) => !c.deletedAt && c.startDate <= todayDate && (!c.endDate || c.endDate >= todayDate)
      ),
    [cycles, todayDate]
  )

  const showWhenCtx: ShowWhenContext = useMemo(
    () => ({
      date: todayDate,
      now: new Date(),
      dayStartsAt: appSettings.dayStartsAt,
      cycleActive: cycleActiveToday,
    }),
    [todayDate, appSettings.dayStartsAt, cycleActiveToday]
  )

  const entryCountByJar = useMemo(() => {
    const jarByTrinket = new Map(trinkets.map((t) => [t.id, t.jarId]))
    const counts = new Map<string, number>()
    for (const entry of entriesOnDate) {
      if (entry.parentEntryId) continue
      const jId = jarByTrinket.get(entry.trinketId)
      if (jId) counts.set(jId, (counts.get(jId) ?? 0) + 1)
    }
    return counts
  }, [trinkets, entriesOnDate])

  const jarShapeClass = getAppIconShapeClass(appSettings.themeId)

  return (
    <div className="space-y-5 pb-6">
      {/* Companion Greeting Card */}
      <section className="space-y-2">
        <CharacterStage
          characterId={appSettings.characterId}
          characterName={appSettings.userName || undefined}
          greetingText={greetingText || 'Calm capture, whenever you have a moment.'}
        />
      </section>

      {/* Cycle quick bar when module enabled */}
      {appSettings.modules.cycle && (
        <section className="sticker-card px-4 py-3 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <Droplets size={16} className="text-[var(--color-accent)] shrink-0" />
            <span className="text-xs font-bold text-[var(--color-ink)] truncate">
              {cycleActiveToday ? 'Period active today' : 'Cycle tracking'}
            </span>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {onOpenCyclePopup && (
              <button
                type="button"
                onClick={onOpenCyclePopup}
                className="px-2.5 py-1 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-[11px] font-semibold text-[var(--color-ink)]"
              >
                Quick log
              </button>
            )}
            {onOpenCyclePage && (
              <button
                type="button"
                onClick={onOpenCyclePage}
                className="px-2.5 py-1 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-[11px] font-bold"
              >
                Open Cycle
              </button>
            )}
          </div>
        </section>
      )}

      {/* Jar App-Icon Grid or Empty-Studio Starter */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wide text-[var(--color-ink-soft)]">
            Jars
          </h2>
          <button
            type="button"
            onClick={() => onOpenStudio()}
            className="text-xs font-semibold text-[var(--color-accent)]"
          >
            Edit in Studio
          </button>
        </div>

        {loading ? (
          <div className="sticker-card p-6 text-center text-xs text-[var(--color-ink-soft)]">
            Loading jars...
          </div>
        ) : jars.length === 0 ? (
          <div className="sticker-card p-5 space-y-3 text-center">
            <div className="w-10 h-10 rounded-full mx-auto flex items-center justify-center border border-[var(--color-line)] bg-[var(--color-bg)] text-[var(--color-accent)]">
              <Sparkles size={18} />
            </div>
            <div className="space-y-1">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">
                Start your Studio
              </h3>
              <p className="text-xs text-[var(--color-ink-soft)]">
                Your Studio starts empty. Create your first jar or import a sample or custom Studio JSON.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => onOpenStudio()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
              >
                <Plus size={14} />
                <span>Create in Studio</span>
              </button>
              <button
                type="button"
                onClick={() => onOpenStudio({ openImport: true, sample: 'starter' })}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-bg)] text-xs font-bold text-[var(--color-ink)]"
              >
                <Upload size={14} />
                <span>Import Studio</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-3 sm:grid-cols-4 gap-x-3 gap-y-5 pt-1">
            {jars.map((jar) => {
              const Icon = resolveStudioIconComponent(jar.icon)
              const swatch = getColorSwatch(jar.color)
              const activeNow = isJarActiveNow(jar, showWhenCtx)
              const count = entryCountByJar.get(jar.id) ?? 0
              return (
                <button
                  key={jar.id}
                  type="button"
                  onClick={() => {
                    if (activeNow) {
                      setOpenJarId(jar.id)
                    } else {
                      setInactiveJarPrompt(jar)
                    }
                  }}
                  className={`group flex flex-col items-center gap-1.5 text-center transition-all active:scale-95 ${
                    activeNow ? '' : 'opacity-45 grayscale-[40%]'
                  }`}
                >
                  <div className="relative">
                    <span
                      className={`w-14 h-14 ${jarShapeClass} flex items-center justify-center border-2 border-[var(--color-line)] shadow-sm transition-transform group-hover:scale-105`}
                      style={{ backgroundColor: swatch?.hex ?? 'var(--color-surface)' }}
                    >
                      <Icon size={24} className="text-[var(--color-ink)]" />
                    </span>
                    {count > 0 && (
                      <span className="absolute -top-1 -right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-[10px] font-bold flex items-center justify-center border border-[var(--color-surface)] shadow-xs">
                        {count}
                      </span>
                    )}
                  </div>
                  <span className="text-xs font-bold text-[var(--color-ink)] leading-tight line-clamp-2 max-w-[96px]">
                    {jar.title}
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </section>

      {/* Inactive Jar Explanation Drawer */}
      {inactiveJarPrompt && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-4 bg-[var(--color-ink)]/45"
          role="dialog"
          aria-modal="true"
          aria-label="Inactive jar options"
        >
          <div className="w-full max-w-sm rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-5 space-y-3 shadow-xl">
            <h3 className="text-sm font-bold text-[var(--color-ink)]">
              {inactiveJarPrompt.title} is outside its active schedule
            </h3>
            <p className="text-xs text-[var(--color-ink-soft)]">
              Rule: {describeShowWhenRule(inactiveJarPrompt.showWhen)}
            </p>
            <div className="flex flex-wrap justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setInactiveJarPrompt(null)}
                className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  setInactiveJarPrompt(null)
                  onOpenStudio()
                }}
                className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
              >
                Change settings
              </button>
              <button
                type="button"
                onClick={() => {
                  const id = inactiveJarPrompt.id
                  setInactiveJarPrompt(null)
                  setOpenJarId(id)
                }}
                className="px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
              >
                Open anyway
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Phase 2 & Phase 3 Placeholders on Home */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="rounded-2xl border-2 border-dashed border-[var(--color-line)] bg-[var(--color-surface)] p-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-ink)]">
            <Inbox size={14} className="text-[var(--color-accent)]" />
            <span>Inbox &amp; Quick Capture</span>
          </div>
          <p className="text-[11px] font-semibold text-[var(--color-accent)]">
            Placeholder until phase 2
          </p>
        </div>

        <div className="rounded-2xl border-2 border-dashed border-[var(--color-line)] bg-[var(--color-surface)] p-3.5 space-y-1">
          <div className="flex items-center gap-1.5 text-xs font-bold text-[var(--color-ink)]">
            <Moon size={14} className="text-[var(--color-accent)]" />
            <span>Day Review &amp; Heatmap</span>
          </div>
          <p className="text-[11px] font-semibold text-[var(--color-accent)]">
            Placeholder until phase 3
          </p>
        </div>
      </div>

      {/* Near-Full-Screen Swipeable Jar Pop-Up */}
      <JarModal
        isOpen={Boolean(openJarId)}
        jarId={openJarId}
        date={todayDate}
        dayBoundaryMinutes={dayBoundaryMinutes}
        showWhenCtx={showWhenCtx}
        onClose={() => {
          setOpenJarId(null)
          void loadHome()
        }}
        onSelectJar={(nextJarId) => setOpenJarId(nextJarId)}
        onChanged={() => void loadHome()}
      />
    </div>
  )
}
