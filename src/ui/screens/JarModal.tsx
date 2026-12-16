import React, { useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, LayoutGrid, List, X } from 'lucide-react'
import { EntryRepository, StudioRepository } from '../../data/repositories'
import type { Entry, Jar, JarDefaultView, Trinket } from '../../data/types'
import { getAppIconShapeClass } from '../../core/appIconShape'
import { getColorSwatch } from '../../core/colors'
import { resolveStudioIconComponent } from '../../core/questionIcons'
import { isTrinketVisible, type ShowWhenContext } from '../../core/showWhen'
import { getIconAriaLabel } from '../../core/iconRegistry'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import { JarFormView, type JarFormViewHandle } from './JarFormView'
import { EntryModal, type OpenEntryRequest } from './EntryModal'
import { EntriesModal } from './EntriesModal'

interface JarModalProps {
  isOpen: boolean
  jarId: string | null
  date: string
  dayBoundaryMinutes: number
  readOnly?: boolean
  showWhenCtx: ShowWhenContext
  onClose: () => void
  onSelectJar: (nextJarId: string) => void
  onChanged?: () => void
}

export const JarModal: React.FC<JarModalProps> = ({
  isOpen,
  jarId,
  date,
  dayBoundaryMinutes,
  readOnly = false,
  showWhenCtx,
  onClose,
  onSelectJar,
  onChanged,
}) => {
  const [themeId] = useSetting('themeId')
  const [jars, setJars] = useState<Jar[]>([])
  const [trinkets, setTrinkets] = useState<Trinket[]>([])
  const [entriesOnDate, setEntriesOnDate] = useState<Entry[]>([])
  const [viewMode, setViewMode] = useState<JarDefaultView>('icons')
  const [formDirty, setFormDirty] = useState(false)
  const [pendingNav, setPendingNav] = useState<(() => void) | null>(null)
  const [activeEntriesTrinketId, setActiveEntriesTrinketId] = useState<string | null>(null)
  const [activeEntryReq, setActiveEntryReq] = useState<OpenEntryRequest | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)

  const formHandleRef = useRef<JarFormViewHandle | null>(null)
  const pointerStartRef = useRef<{ x: number; y: number; startTime: number } | null>(null)

  const loadData = useCallback(async () => {
    if (!isOpen || !jarId) return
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
  }, [isOpen, jarId, date])

  useEffect(() => {
    void loadData()
  }, [loadData])

  useEffect(() => {
    if (!toastMsg) return
    const t = window.setTimeout(() => setToastMsg(null), 2400)
    return () => window.clearTimeout(t)
  }, [toastMsg])

  const jarIdx = jarId ? jars.findIndex((j) => j.id === jarId) : -1
  const jar = jarIdx >= 0 ? jars[jarIdx] : jars[0]
  const visibleTrinkets = jar
    ? trinkets.filter((t) => isTrinketVisible(t, jar, showWhenCtx))
    : []

  const guardedNavigate = useCallback(
    (action: () => void) => {
      if (viewMode === 'form' && formDirty && !readOnly) {
        setPendingNav(() => action)
        return
      }
      action()
    },
    [viewMode, formDirty, readOnly]
  )

  useBackLayer(
    isOpen && !activeEntriesTrinketId && !activeEntryReq && !pendingNav,
    () => guardedNavigate(onClose),
    { scrollLock: true }
  )
  useBackLayer(Boolean(pendingNav), () => setPendingNav(null), { scrollLock: true })

  if (!isOpen || !jarId) return null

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

  const hasPrevJar = jarIdx > 0
  const hasNextJar = jarIdx >= 0 && jarIdx < jars.length - 1
  const jarSwatch = jar ? getColorSwatch(jar.color) : undefined
  const JarIcon = jar ? resolveStudioIconComponent(jar.icon) : null
  const iconShapeClass = getAppIconShapeClass(themeId)

  return (
    <>
      <div
        className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 bg-[var(--color-ink)]/55 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-label={jar ? `${jar.title} jar modal` : 'Jar modal'}
      >
        <div
          className="w-full max-w-md max-h-[92vh] bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] flex flex-col overflow-hidden shadow-2xl"
          onTouchStart={(e) => {
            if (e.touches.length !== 1) return
            pointerStartRef.current = {
              x: e.touches[0].clientX,
              y: e.touches[0].clientY,
              startTime: Date.now(),
            }
          }}
          onTouchEnd={(e) => {
            const start = pointerStartRef.current
            pointerStartRef.current = null
            if (!start || e.changedTouches.length === 0 || jars.length <= 1) return
            const dx = e.changedTouches[0].clientX - start.x
            const dy = e.changedTouches[0].clientY - start.y
            if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.3) {
              if (dx < 0 && hasNextJar) {
                guardedNavigate(() => onSelectJar(jars[jarIdx + 1].id))
              } else if (dx > 0 && hasPrevJar) {
                guardedNavigate(() => onSelectJar(jars[jarIdx - 1].id))
              }
            }
          }}
          onPointerDown={(e) => {
            if (e.pointerType === 'touch') return
            pointerStartRef.current = { x: e.clientX, y: e.clientY, startTime: Date.now() }
          }}
          onPointerUp={(e) => {
            if (e.pointerType === 'touch') return
            const start = pointerStartRef.current
            pointerStartRef.current = null
            if (!start || jars.length <= 1) return
            const dx = e.clientX - start.x
            const dy = e.clientY - start.y
            if (Math.abs(dx) > 64 && Math.abs(dx) > Math.abs(dy) * 1.4) {
              if (dx < 0 && hasNextJar) {
                guardedNavigate(() => onSelectJar(jars[jarIdx + 1].id))
              } else if (dx > 0 && hasPrevJar) {
                guardedNavigate(() => onSelectJar(jars[jarIdx - 1].id))
              }
            }
          }}
        >
          {/* Fixed Header */}
          <header className="shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 border-b-2 border-[var(--color-line)] bg-[var(--color-bg)]">
            <div className="flex items-center gap-2 min-w-0">
              {jar && JarIcon && (
                <span
                  className={`w-8 h-8 ${iconShapeClass} border border-[var(--color-line)] flex items-center justify-center shrink-0`}
                  style={{ backgroundColor: jarSwatch?.hex }}
                >
                  <JarIcon size={16} className="text-[var(--color-ink)]" />
                </span>
              )}
              <div className="min-w-0">
                <h2 className="text-sm font-bold text-[var(--color-ink)] truncate">
                  {jar?.title ?? 'Jar'}
                </h2>
                <p className="text-[10px] text-[var(--color-ink-soft)] truncate">
                  {visibleTrinkets.length} trinket{visibleTrinkets.length === 1 ? '' : 's'}
                  {readOnly ? ' · Read-only' : ''}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {/* View Toggle (Icons | Form) */}
              <div className="flex items-center rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] p-0.5">
                <button
                  type="button"
                  data-icon-id="jar_toggle_view"
                  aria-label="Icons view"
                  onClick={() => guardedNavigate(() => setViewMode('icons'))}
                  className={`p-1.5 rounded-full transition-colors ${
                    viewMode === 'icons'
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                      : 'text-[var(--color-ink-soft)]'
                  }`}
                >
                  <LayoutGrid size={13} />
                </button>
                <button
                  type="button"
                  data-icon-id="jar_toggle_view"
                  aria-label="Form view"
                  onClick={() => setViewMode('form')}
                  className={`p-1.5 rounded-full transition-colors ${
                    viewMode === 'form'
                      ? 'bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))]'
                      : 'text-[var(--color-ink-soft)]'
                  }`}
                >
                  <List size={13} />
                </button>
              </div>

              <button
                type="button"
                data-icon-id="modal_close"
                aria-label={getIconAriaLabel('modal_close')}
                onClick={() => guardedNavigate(onClose)}
                className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)]"
              >
                <X size={15} />
              </button>
            </div>
          </header>

          {toastMsg && (
            <div className="shrink-0 px-4 py-1.5 bg-[var(--color-success)]/15 border-b border-[var(--color-success)]/30 text-xs font-semibold text-[var(--color-success)] text-center">
              {toastMsg}
            </div>
          )}

          {/* Scrollable Body */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 touch-pan-y">
            {!jar ? (
              <div className="py-12 text-center text-xs text-[var(--color-ink-soft)]">
                Loading jar...
              </div>
            ) : viewMode === 'icons' ? (
              visibleTrinkets.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--color-line)] p-6 text-center text-xs text-[var(--color-ink-soft)]">
                  No trinkets active in {jar.title} right now.
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-x-3 gap-y-5 pt-1">
                  {visibleTrinkets.map((t) => {
                    const TIcon = resolveStudioIconComponent(t.icon)
                    const swatch = getColorSwatch(t.color ?? jar.color)
                    const count = entriesOnDate.filter(
                      (e) => !e.deletedAt && e.trinketId === t.id && !e.parentEntryId
                    ).length
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => {
                          if (count > 0) {
                            setActiveEntriesTrinketId(t.id)
                          } else {
                            setActiveEntryReq({ date, trinketId: t.id })
                          }
                        }}
                        className="group flex flex-col items-center gap-1.5 text-center transition-transform active:scale-95"
                      >
                        <div className="relative">
                          <span
                            className={`w-14 h-14 ${iconShapeClass} flex items-center justify-center border-2 border-[var(--color-line)] shadow-sm transition-transform group-hover:scale-105`}
                            style={{ backgroundColor: swatch?.hex ?? 'var(--color-surface)' }}
                          >
                            <TIcon size={24} className="text-[var(--color-ink)]" />
                          </span>
                          {count > 0 && (
                            <span className="absolute -top-1 -right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-[10px] font-bold flex items-center justify-center border border-[var(--color-surface)] shadow-xs">
                              {count}
                            </span>
                          )}
                        </div>
                        <span className="text-xs font-bold text-[var(--color-ink)] leading-tight line-clamp-2 max-w-[96px]">
                          {t.title}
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
                onSaved={(msg) => {
                  setToastMsg(msg)
                  void loadData()
                  onChanged?.()
                }}
              />
            )}
          </div>

          {/* Bottom Corner Navigation Strip for Switching Between Jars */}
          {jars.length > 1 && (
            <footer className="shrink-0 flex items-center justify-between gap-2 px-4 py-2 border-t border-[var(--color-line)] bg-[var(--color-bg)]">
              <div className="flex items-center gap-1.5 overflow-x-auto">
                {jars.map((j, idx) => (
                  <button
                    key={j.id}
                    type="button"
                    aria-label={`Open ${j.title}`}
                    onClick={() => guardedNavigate(() => onSelectJar(j.id))}
                    className={`h-2 rounded-full transition-all ${
                      idx === jarIdx
                        ? 'w-5 bg-[var(--color-accent)]'
                        : 'w-2 bg-[var(--color-line)]'
                    }`}
                  />
                ))}
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-icon-id="jar_prev"
                  disabled={!hasPrevJar}
                  aria-label="Previous jar"
                  onClick={() => guardedNavigate(() => onSelectJar(jars[jarIdx - 1].id))}
                  className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] disabled:opacity-35"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  data-icon-id="jar_next"
                  disabled={!hasNextJar}
                  aria-label="Next jar"
                  onClick={() => guardedNavigate(() => onSelectJar(jars[jarIdx + 1].id))}
                  className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] disabled:opacity-35"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            </footer>
          )}
        </div>

        {/* Form-View Unsaved Changes Prompt */}
        {pendingNav && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/45"
            role="dialog"
            aria-modal="true"
            aria-label="Unsaved form changes"
          >
            <div className="w-full max-w-xs rounded-3xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl">
              <h3 className="text-sm font-bold text-[var(--color-ink)]">Unsaved jar changes</h3>
              <p className="text-xs text-[var(--color-ink-soft)]">
                Save your Form View edits in {jar?.title ?? 'this jar'} before leaving?
              </p>
              <div className="flex flex-col gap-1.5">
                <button
                  type="button"
                  onClick={() => void handlePromptSaveAndProceed()}
                  className="w-full py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold"
                >
                  Save changes
                </button>
                <button
                  type="button"
                  onClick={() => void handlePromptDiscardAndProceed()}
                  className="w-full py-2 rounded-xl border border-[var(--color-danger)]/50 text-[var(--color-danger)] text-xs font-bold"
                >
                  Discard changes
                </button>
                <button
                  type="button"
                  onClick={() => setPendingNav(null)}
                  className="w-full py-1.5 rounded-xl border border-[var(--color-line)] text-xs text-[var(--color-ink-soft)]"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Swipeable Entries Viewer */}
      <EntriesModal
        isOpen={Boolean(activeEntriesTrinketId)}
        date={date}
        trinketId={activeEntriesTrinketId ?? ''}
        dayBoundaryMinutes={dayBoundaryMinutes}
        readOnly={readOnly}
        onClose={() => setActiveEntriesTrinketId(null)}
        onOpenEntry={(req) => {
          setActiveEntriesTrinketId(null)
          setActiveEntryReq(req)
        }}
      />

      {/* Layered Entry Modal */}
      <EntryModal
        isOpen={Boolean(activeEntryReq)}
        date={activeEntryReq?.date ?? date}
        trinketId={activeEntryReq?.trinketId ?? ''}
        entryId={activeEntryReq?.entryId}
        parentEntryId={activeEntryReq?.parentEntryId}
        readOnly={readOnly}
        showWhenCtx={showWhenCtx}
        onClose={() => setActiveEntryReq(null)}
        onSaved={(msg) => {
          setToastMsg(msg)
          void loadData()
          onChanged?.()
        }}
        onOpenLinkedEntry={(req) => setActiveEntryReq(req)}
      />
    </>
  )
}
