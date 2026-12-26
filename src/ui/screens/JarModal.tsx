import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { ChapterRepository, DraftRepository, EntryRepository, StudioRepository } from '../../data/repositories'
import type { Entry, EntryDraftPayload, Jar, Trinket } from '../../data/types'
import { getAppIconShapeClass } from '../../core/appIconShape'
import { getColorSwatch } from '../../core/colors'
import { resolveStudioIconComponent } from '../../core/questionIcons'
import { isTrinketVisible, type ShowWhenContext } from '../../core/showWhen'
import { useBackLayer } from '../hooks/useBackLayer'
import { useSetting } from '../hooks/useSetting'
import { useVisualViewportInset } from '../hooks/useVisualViewportInset'
import { TrinketShapeTile } from '../components/TrinketShapeTile'
import { JarFormView, type JarFormViewHandle } from './JarFormView'
import type { OpenEntryRequest } from './EntryModal'
import { EntriesModal } from './EntriesModal'

const EntryModal = lazy(() =>
  import('./EntryModal').then((m) => ({ default: m.EntryModal }))
)
const TrinketHistoryModal = lazy(() =>
  import('./TrinketHistoryModal').then((m) => ({ default: m.TrinketHistoryModal }))
)

interface JarModalProps {
  isOpen: boolean
  jarId: string | null
  date: string
  dayBoundaryMinutes: number
  readOnly?: boolean
  showWhenCtx: ShowWhenContext
  onClose: () => void
  onSelectJar?: (nextJarId: string) => void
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
  const { maxModalHeight } = useVisualViewportInset(isOpen)
  const [jars, setJars] = useState<Jar[]>([])
  const [trinkets, setTrinkets] = useState<Trinket[]>([])
  const [entriesOnDate, setEntriesOnDate] = useState<Entry[]>([])
  const [entryDraftsOnDate, setEntryDraftsOnDate] = useState<EntryDraftPayload[]>([])
  const [loading, setLoading] = useState(false)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [formDirty, setFormDirty] = useState(false)
  const [pendingNav, setPendingNav] = useState<(() => void) | null>(null)
  const [activeEntriesTrinketId, setActiveEntriesTrinketId] = useState<string | null>(null)
  const [activeHistoryTrinketId, setActiveHistoryTrinketId] = useState<string | null>(null)
  const [activeEntryReq, setActiveEntryReq] = useState<OpenEntryRequest | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const [isPracticeMode, setIsPracticeMode] = useState(false)

  const formHandleRef = useRef<JarFormViewHandle | null>(null)

  const loadData = useCallback(async () => {
    if (!isOpen || !jarId) return
    setLoading(true)
    setLoadError(null)
    try {
      const studioRepo = new StudioRepository()
      const entryRepo = new EntryRepository()
      const chapterRepo = new ChapterRepository()
      const draftRepo = new DraftRepository()
      const [allJars, jarTrinkets, dayEntries, openChapter, allEntryDrafts] = await Promise.all([
        studioRepo.getJars(),
        studioRepo.getTrinkets(jarId),
        entryRepo.getEntriesForDate(date),
        chapterRepo.getOpenChapter(),
        draftRepo.listEntryDrafts().catch(() => []),
      ])
      setJars(allJars)
      setTrinkets(jarTrinkets)
      setEntriesOnDate(dayEntries)
      setEntryDraftsOnDate(allEntryDrafts.filter((d) => d.date === date && !d.parentEntryId))
      setIsPracticeMode(!openChapter)
    } catch (err: unknown) {
      setLoadError(err instanceof Error ? err.message : 'Unable to load jar')
    } finally {
      setLoading(false)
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

  const isFormLayout = jar?.layout === 'form'

  const guardedNavigate = useCallback(
    (action: () => void) => {
      if (isFormLayout && formDirty && !readOnly) {
        setPendingNav(() => action)
        return
      }
      action()
    },
    [isFormLayout, formDirty, readOnly]
  )

  useBackLayer(
    isOpen && !activeEntriesTrinketId && !activeHistoryTrinketId && !activeEntryReq && !pendingNav,
    () => guardedNavigate(onClose),
    { scrollLock: true }
  )
  useBackLayer(Boolean(pendingNav), () => setPendingNav(null), { scrollLock: true })

  if (!isOpen || !jarId) return null

  const handlePromptSaveAndProceed = async () => {
    if (saving) return
    setSaving(true)
    try {
      const ok = await formHandleRef.current?.saveJar()
      const fn = pendingNav
      setPendingNav(null)
      if (ok !== false) {
        fn?.()
      }
    } finally {
      setSaving(false)
    }
  }

  const handlePromptSaveDraftAndProceed = async () => {
    if (saving) return
    setSaving(true)
    try {
      const ok = await formHandleRef.current?.saveDraft()
      const fn = pendingNav
      setPendingNav(null)
      if (ok !== false) {
        onChanged?.()
        fn?.()
      }
    } finally {
      setSaving(false)
    }
  }

  const handlePromptDiscardAndProceed = async () => {
    if (saving) return
    setSaving(true)
    try {
      await formHandleRef.current?.discardDraft()
      const fn = pendingNav
      setPendingNav(null)
      fn?.()
    } finally {
      setSaving(false)
    }
  }

  const jarSwatch = jar ? getColorSwatch(jar.color) : undefined
  const JarIcon = jar ? resolveStudioIconComponent(jar.icon) : null
  const iconShapeClass = getAppIconShapeClass(themeId)

  return (
    <>
      <div className="fixed inset-0 z-40 flex items-center justify-center p-2.5 sm:p-5 bg-[var(--color-ink)]/55 backdrop-blur-xs">
        <div
          role="dialog"
          aria-modal="true"
          aria-label={jar ? `${jar.title} jar modal` : 'Jar modal'}
          className="w-full max-w-md h-[92dvh] bg-[var(--color-surface)] rounded-[var(--radius-l)] border-2 border-[var(--color-line)] flex flex-col overflow-hidden shadow-2xl"
          style={{ maxHeight: maxModalHeight }}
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
                <div className="flex items-center gap-1.5 flex-wrap">
                  <h2 className="text-sm font-bold text-[var(--color-ink)] break-words whitespace-normal">
                    {jar?.title ?? 'Jar'}
                  </h2>
                  {isPracticeMode && (
                    <span
                      title="No active chapter yet — saved as Practice"
                      className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-[var(--color-warn)]/15 border border-[var(--color-warn)]/50 text-[var(--color-warn)] shrink-0"
                    >
                      Practice
                    </span>
                  )}
                </div>
                <p className="text-[10px] text-[var(--color-ink-soft)] break-words whitespace-normal">
                  {visibleTrinkets.length} trinket{visibleTrinkets.length === 1 ? '' : 's'}
                  {readOnly ? ' · Read-only' : ''}
                </p>
              </div>
            </div>

            {onSelectJar && jars.length > 1 && jarIdx >= 0 && (
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  data-icon-id="jar_prev"
                  aria-label="Previous jar"
                  onClick={() => {
                    const prevIdx = (jarIdx - 1 + jars.length) % jars.length
                    guardedNavigate(() => onSelectJar(jars[prevIdx].id))
                  }}
                  className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                >
                  <ChevronLeft size={14} />
                </button>
                <button
                  type="button"
                  data-icon-id="jar_next"
                  aria-label="Next jar"
                  onClick={() => {
                    const nextIdx = (jarIdx + 1) % jars.length
                    guardedNavigate(() => onSelectJar(jars[nextIdx].id))
                  }}
                  className="p-1.5 rounded-full border border-[var(--color-line)] bg-[var(--color-surface)] text-[var(--color-ink-soft)] hover:text-[var(--color-ink)]"
                >
                  <ChevronRight size={14} />
                </button>
              </div>
            )}
          </header>

          {jar?.description?.trim() && (
            <div className="shrink-0 px-4 py-2 border-b border-[var(--color-line)]/70 bg-[var(--color-bg)]/50 text-xs text-[var(--color-ink-soft)] leading-snug">
              {jar.description}
            </div>
          )}

          {toastMsg && (
            <div className="shrink-0 px-4 py-1.5 bg-[var(--color-success)]/15 border-b border-[var(--color-success)]/30 text-xs font-semibold text-[var(--color-success)] text-center">
              {toastMsg}
            </div>
          )}

          {/* Scrollable Body */}
          <div className="flex-1 min-h-0 overflow-y-auto p-4 touch-pan-y">
            {loadError ? (
              <div className="py-10 text-center space-y-2">
                <p className="text-xs font-semibold text-[var(--color-danger)]">{loadError}</p>
                <button
                  type="button"
                  onClick={() => void loadData()}
                  className="px-3 py-1.5 rounded-xl border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink)]"
                >
                  Retry
                </button>
              </div>
            ) : !jar ? (
              <div className="py-12 text-center text-xs text-[var(--color-ink-soft)]">
                {loading || jars.length === 0 ? 'Loading jar...' : 'Jar not found.'}
              </div>
            ) : !isFormLayout ? (
              visibleTrinkets.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-[var(--color-line)] p-6 text-center text-xs text-[var(--color-ink-soft)]">
                  No trinkets active in {jar?.title ?? 'this jar'} right now.
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-x-3 gap-y-5 pt-1">
                  {visibleTrinkets.map((t) => {
                    const tEntries = entriesOnDate.filter(
                      (e) => !e.deletedAt && e.trinketId === t.id && !e.parentEntryId
                    )
                    const count = tEntries.length
                    const nonRepeatDraft = !t.repeats
                      ? entryDraftsOnDate.find((d) => d.trinketId === t.id)
                      : undefined
                    return (
                      <div key={t.id} className="flex flex-col items-center gap-1 text-center">
                        <button
                          type="button"
                          onClick={() => {
                            if (!t.repeats && nonRepeatDraft) {
                              setActiveEntryReq({
                                date,
                                trinketId: t.id,
                                entryId: nonRepeatDraft.entryId ?? tEntries[0]?.id,
                                resumeDraft: nonRepeatDraft,
                              })
                            } else if (!t.repeats && count === 1) {
                              setActiveEntryReq({ date, trinketId: t.id, entryId: tEntries[0].id })
                            } else if (count > 0) {
                              setActiveEntriesTrinketId(t.id)
                            } else {
                              setActiveEntryReq({ date, trinketId: t.id })
                            }
                          }}
                          className="group flex flex-col items-center gap-1.5 text-center transition-transform active:scale-95"
                        >
                          <div className="relative">
                            <span className="inline-block transition-transform group-hover:scale-105">
                              <TrinketShapeTile
                                shape={t.shape}
                                trinketId={t.id}
                                color={jar.color}
                                icon={t.icon}
                                size="lg"
                              />
                            </span>
                            {count > 0 ? (
                              <span className="absolute -top-1 -right-1 min-w-[20px] h-[20px] px-1 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-[10px] font-bold flex items-center justify-center border border-[var(--color-surface)] shadow-xs">
                                {count}
                              </span>
                            ) : nonRepeatDraft ? (
                              <span className="absolute -top-1 -right-1 px-1.5 h-[18px] rounded-full bg-[var(--color-warn)] text-[var(--color-on-warn,white)] text-[9px] font-bold flex items-center justify-center border border-[var(--color-surface)] shadow-xs">
                                Draft
                              </span>
                            ) : null}
                          </div>
                          <span className="text-xs font-bold text-[var(--color-ink)] leading-tight break-words whitespace-normal max-w-[96px]">
                            {t.title}
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveHistoryTrinketId(t.id)}
                          aria-label={`History for ${t.title}`}
                          className="text-[10px] font-semibold text-[var(--color-ink-soft)] hover:text-[var(--color-accent)]"
                        >
                          History
                        </button>
                      </div>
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
                onDraftSaved={(msg) => {
                  setToastMsg(msg)
                  void loadData()
                  onChanged?.()
                }}
              />
            )}
          </div>

          {/* Footer: Exit + Save draft / Save in Check-in jar, compact Exit in Moments jar */}
          {isFormLayout ? (
            <footer className="shrink-0 flex items-center justify-between gap-2 px-4 py-2.5 border-t-2 border-[var(--color-line)] bg-[var(--color-surface)]">
              <button
                type="button"
                onClick={() => guardedNavigate(onClose)}
                className="px-3.5 py-2 rounded-xl border border-[var(--color-line)] text-xs font-bold text-[var(--color-ink-soft)] hover:bg-[var(--color-bg)] transition-colors"
              >
                Exit
              </button>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={readOnly || saving}
                  onClick={async () => {
                    if (saving) return
                    setSaving(true)
                    try {
                      const ok = await formHandleRef.current?.saveDraft()
                      if (ok) {
                        onChanged?.()
                        onClose()
                      }
                    } finally {
                      setSaving(false)
                    }
                  }}
                  className="px-3 py-2 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink)] disabled:opacity-45"
                >
                  Save draft
                </button>
                <button
                  type="button"
                  disabled={readOnly || saving}
                  onClick={async () => {
                    if (saving) return
                    setSaving(true)
                    try {
                      await formHandleRef.current?.saveJar()
                    } finally {
                      setSaving(false)
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-[var(--color-accent)] text-[var(--color-on-accent,var(--color-surface))] text-xs font-bold disabled:opacity-45 transition-opacity"
                >
                  {saving ? 'Saving...' : 'Save'}
                </button>
              </div>
            </footer>
          ) : (
            <footer className="shrink-0 flex items-center justify-start px-3 py-2 border-t border-[var(--color-line)]/50 bg-[var(--color-bg)]/50">
              <button
                type="button"
                onClick={onClose}
                className="px-3.5 py-1.5 rounded-xl border border-[var(--color-line)] bg-[var(--color-surface)] text-xs font-bold text-[var(--color-ink-soft)] hover:text-[var(--color-ink)] active:scale-95 transition-all"
              >
                Exit
              </button>
            </footer>
          )}
        </div>

        {/* Form-View Unsaved Changes Prompt */}
        {pendingNav && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[var(--color-ink)]/45">
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Unsaved form changes"
              className="w-full max-w-xs rounded-3xl border-2 border-[var(--color-line)] bg-[var(--color-surface)] p-4 space-y-3 shadow-2xl"
            >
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
                  onClick={() => void handlePromptSaveDraftAndProceed()}
                  className="w-full py-2 rounded-xl border border-[var(--color-accent)]/50 bg-[var(--color-bg)] text-[var(--color-accent)] text-xs font-bold"
                >
                  Save as draft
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
        showWhenCtx={showWhenCtx}
        onClose={() => setActiveEntriesTrinketId(null)}
        onOpenHistory={(trId) => {
          setActiveEntriesTrinketId(null)
          setActiveHistoryTrinketId(trId)
        }}
        onOpenEntry={(req) => {
          setActiveEntriesTrinketId(null)
          setActiveEntryReq(req)
        }}
      />

      {activeHistoryTrinketId && (
        <Suspense fallback={null}>
          <TrinketHistoryModal
            isOpen
            trinketId={activeHistoryTrinketId}
            onClose={() => setActiveHistoryTrinketId(null)}
          />
        </Suspense>
      )}

      {/* Layered Entry Modal */}
      {activeEntryReq && (
        <Suspense fallback={null}>
          <EntryModal
            isOpen
            date={activeEntryReq.date}
            trinketId={activeEntryReq.trinketId}
            entryId={activeEntryReq.entryId}
            parentEntryId={activeEntryReq.parentEntryId}
            resumeDraft={activeEntryReq.resumeDraft}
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
        </Suspense>
      )}
    </>
  )
}
