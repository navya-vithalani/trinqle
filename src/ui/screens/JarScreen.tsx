import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ArrowLeft, ChevronLeft, ChevronRight, LayoutGrid, List } from 'lucide-react'
import { EntryRepository, StudioRepository } from '../../data/repositories'
import type { Entry, Jar, JarDefaultView, Trinket } from '../../data/types'
import { getColorSwatch } from '../../core/colors'
import { resolveStudioIconComponent } from '../../core/questionIcons'
import { isTrinketVisible, type ShowWhenContext } from '../../core/showWhen'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { JarFormView, type JarFormViewHandle } from './JarFormView'
import type { OpenEntryRequest } from './EntryScreen'

interface JarScreenProps {
  jarId: string
  date: string
  readOnly?: boolean
  showWhenCtx: ShowWhenContext
  onBack: () => void
  onSelectJar: (nextJarId: string) => void
  onOpenEntries: (trinketId: string) => void
  onOpenEntry: (req: OpenEntryRequest) => void
}

export const JarScreen: React.FC<JarScreenProps> = ({
  jarId,
  date,
  readOnly = false,
  showWhenCtx,
  onBack,
  onSelectJar,
  onOpenEntries,
  onOpenEntry,
}) => {
  const [jars, setJars] = useState<Jar[]>([])
  const [trinkets, setTrinkets] = useState<Trinket[]>([])
  const [entriesOnDate, setEntriesOnDate] = useState<Entry[]>([])
  const [viewMode, setViewMode] = useState<JarDefaultView>('icons')
  const [formDirty, setFormDirty] = useState(false)
  const [pendingNav, setPendingNav] = useState<(() => void) | null>(null)
  const formHandleRef = useRef<JarFormViewHandle | null>(null)
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null)

  const loadData = useCallback(async () => {
    const studioRepo = new StudioRepository()
    const entryRepo = new EntryRepository()
    const [allJars, jarTrinkets, dayEntries] = await Promise.all([
      studioRepo.getJars(),
      studioRepo.getTrinkets(jarId),
      entryRepo.getEntriesForDate(date),
    ])
    setJars(allJars)
    setTrinkets(jarTrinkets)
    setEntriesOnDate(dayEntries)

    const currentJar = allJars.find((j) => j.id === jarId)
    if (currentJar) {
      setViewMode(currentJar.defaultView)
    }
  }, [jarId, date])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const jarIdx = jars.findIndex((j) => j.id === jarId)
  const jar = jarIdx >= 0 ? jars[jarIdx] : jars[0]
  const visibleTrinkets = jar
    ? trinkets.filter((t) => isTrinketVisible(t, jar, showWhenCtx))
    : []

  const guardedNavigate = (action: () => void) => {
    if (viewMode === 'form' && formDirty && !readOnly) {
      setPendingNav(() => action)
      return
    }
    action()
  }

  const handlePromptSaveAndProceed = async () => {
    await formHandleRef.current?.saveJar()
    const fn = pendingNav
    setPendingNav(null)
    fn?.()
  }

  const handlePromptDiscardAndProceed = async () => {
    await formHandleRef.current?.discardDraft()
    const fn = pendingNav
    setPendingNav(null)
    fn?.()
  }

  if (!jar) {
    return (
      <div className="space-y-4">
        <button
          type="button"
          data-icon-id="back_arrow"
          onClick={onBack}
          aria-label={getIconAriaLabel('back_arrow')}
          className="p-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)]"
        >
          <ArrowLeft size={16} />
        </button>
        <p className="text-xs text-[var(--color-ink-soft)]">Jar not found.</p>
      </div>
    )
  }

  const JarIcon = resolveStudioIconComponent(jar.icon)
  const swatch = getColorSwatch(jar.color)

  return (
    <div
      className="space-y-4 pb-8"
      onPointerDown={(e) => {
        if (viewMode !== 'icons') return
        pointerStartRef.current = { x: e.clientX, y: e.clientY }
      }}
      onPointerUp={(e) => {
        const start = pointerStartRef.current
        pointerStartRef.current = null
        if (!start || viewMode !== 'icons' || jars.length <= 1) return
        const dx = e.clientX - start.x
        const dy = e.clientY - start.y
        if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.3) {
          if (dx < 0 && jarIdx < jars.length - 1) onSelectJar(jars[jarIdx + 1].id)
          if (dx > 0 && jarIdx > 0) onSelectJar(jars[jarIdx - 1].id)
        }
      }}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          data-icon-id="back_arrow"
          onClick={() => guardedNavigate(onBack)}
          aria-label={getIconAriaLabel('back_arrow')}
          className="p-2 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink)] shrink-0"
        >
          <ArrowLeft size={16} />
        </button>

        <div className="flex items-center gap-1.5 min-w-0">
          {jars.length > 1 && (
            <button
              type="button"
              data-icon-id="jar_prev"
              disabled={jarIdx <= 0}
              onClick={() => guardedNavigate(() => onSelectJar(jars[jarIdx - 1].id))}
              aria-label={getIconAriaLabel('jar_prev')}
              className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] disabled:opacity-30"
            >
              <ChevronLeft size={14} />
            </button>
          )}
          <div className="flex items-center gap-2 min-w-0">
            <span
              className="w-7 h-7 rounded-full flex items-center justify-center border border-[var(--color-line)] shrink-0"
              style={{ backgroundColor: swatch?.hex }}
            >
              <JarIcon size={14} className="text-[var(--color-ink)]" />
            </span>
            <h1 className="text-base font-bold text-[var(--color-ink)] truncate">{jar.title}</h1>
          </div>
          {jars.length > 1 && (
            <button
              type="button"
              data-icon-id="jar_next"
              disabled={jarIdx >= jars.length - 1}
              onClick={() => guardedNavigate(() => onSelectJar(jars[jarIdx + 1].id))}
              aria-label={getIconAriaLabel('jar_next')}
              className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] disabled:opacity-30"
            >
              <ChevronRight size={14} />
            </button>
          )}
        </div>

        <button
          type="button"
          data-icon-id="jar_toggle_view"
          onClick={() =>
            guardedNavigate(() =>
              setViewMode((prev) => (prev === 'icons' ? 'form' : 'icons'))
            )
          }
          aria-label={getIconAriaLabel('jar_toggle_view', { active: viewMode === 'form' })}
          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] shrink-0"
        >
          {viewMode === 'icons' ? <List size={14} /> : <LayoutGrid size={14} />}
          <span>{viewMode === 'icons' ? 'Form' : 'Icons'}</span>
        </button>
      </div>

      {/* Dirty Form Exit Prompt */}
      {pendingNav && (
        <div className="rounded-2xl border border-[var(--color-accent)] bg-[var(--color-surface)] p-4 space-y-3 shadow-lg">
          <p className="text-xs font-bold text-[var(--color-ink)]">
            Save your changes to {jar.title} before leaving Form view?
          </p>
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => setPendingNav(null)}
              className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
            >
              Keep editing
            </button>
            <button
              type="button"
              onClick={() => void handlePromptDiscardAndProceed()}
              className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs font-semibold text-[var(--color-ink)]"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={() => void handlePromptSaveAndProceed()}
              className="px-3 py-1.5 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-xs font-bold"
            >
              Save jar
            </button>
          </div>
        </div>
      )}

      {viewMode === 'icons' ? (
        visibleTrinkets.length === 0 ? (
          <div className="rounded-2xl border border-[var(--color-line)] bg-[var(--color-surface)] p-6 text-center text-xs text-[var(--color-ink-soft)]">
            No visible trinkets inside {jar.title} today.
          </div>
        ) : (
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
            {visibleTrinkets.map((trinket) => {
              const Icon = resolveStudioIconComponent(trinket.icon)
              const count = entriesOnDate.filter(
                (e) => e.trinketId === trinket.id && !e.parentEntryId
              ).length
              return (
                <button
                  key={trinket.id}
                  type="button"
                  onClick={() => {
                    if (count === 0 && !readOnly) {
                      onOpenEntry({ date, trinketId: trinket.id })
                    } else {
                      onOpenEntries(trinket.id)
                    }
                  }}
                  className="relative flex flex-col items-center justify-center gap-2 rounded-3xl border border-[var(--color-line)] bg-[var(--color-surface)] p-4 text-center hover:border-[var(--color-accent)] transition-colors shadow-xs"
                >
                  {count > 0 && (
                    <span className="absolute top-2.5 right-2.5 min-w-[20px] h-5 px-1.5 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,white)] text-[10px] font-bold flex items-center justify-center">
                      {count}
                    </span>
                  )}
                  <span
                    className="w-11 h-11 rounded-2xl flex items-center justify-center border border-[var(--color-line)] bg-[var(--color-bg)]"
                  >
                    <Icon size={20} className="text-[var(--color-ink)]" />
                  </span>
                  <span className="text-xs font-bold text-[var(--color-ink)] leading-snug break-words">
                    {trinket.title}
                  </span>
                </button>
              )
            })}
          </div>
        )
      ) : (
        <JarFormView
          jar={jar}
          date={date}
          readOnly={readOnly}
          showWhenCtx={showWhenCtx}
          onDirtyChange={setFormDirty}
          handleRef={formHandleRef}
          onSaved={() => void loadData()}
        />
      )}
    </div>
  )
}
