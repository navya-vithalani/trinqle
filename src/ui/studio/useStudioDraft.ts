import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { LibraryRepository, StudioRepository } from '../../data/repositories'
import {
  WORDS_LIBRARY_ID,
  type Item,
  type Jar,
  type Library,
  type Qubit,
  type QubitKind,
  type Trinket,
  type TrinketShape,
  type UnderlineStyle,
} from '../../data/types'
import { generateUUIDv7 } from '../../core/ids'
import { type ColorKey } from '../../core/colors'
import { closeActiveIntervals, reopenActiveIntervals } from '../../core/effectiveDating'
import { LIMITS, clampText } from '../../core/limits'
import { earliestPartialDate, normalizePartialDate } from '../../core/partialDate'
import {
  pickRandomJarColor,
  pickRandomStudioIcon,
  pickRandomTrinketShape,
} from '../../core/studioDefaults'
import { loadAppSettings } from '../../core/settings'
import { logicalDateFromBoundary } from '../../core/logicalDay'
import type { JarDraftInput } from './JarEditorModal'
import {
  checkQubitDraftCompatibility,
  cloneStudioSnapshot,
  commitStudioDraft,
  computeStudioDiff,
  type StudioDiffResult,
  type StudioSnapshot,
} from './studioDraftEngine'

const MAX_UNDO_STEPS = 50
const COALESCE_WINDOW_MS = 500

interface DraftHistoryState {
  past: StudioSnapshot[]
  present: StudioSnapshot
  future: StudioSnapshot[]
}

const EMPTY_SNAPSHOT: StudioSnapshot = {
  jars: [],
  trinkets: [],
  qubits: [],
  libraries: [],
  items: [],
  stagedMerges: [],
}

export function useStudioDraft() {
  const [original, setOriginal] = useState<StudioSnapshot>(EMPTY_SNAPSHOT)
  const [history, setHistory] = useState<DraftHistoryState>({
    past: [],
    present: EMPTY_SNAPSHOT,
    future: [],
  })
  const lastCoalesceRef = useRef<{ key: string; at: number } | null>(null)
  const lastJarIconRef = useRef<string | undefined>(undefined)
  const lastJarColorRef = useRef<ColorKey | undefined>(undefined)
  const lastTrinketIconRef = useRef<string | undefined>(undefined)
  const lastTrinketShapeRef = useRef<TrinketShape | undefined>(undefined)
  const [cycleEnabled, setCycleEnabled] = useState(false)
  const [effectiveDate, setEffectiveDate] = useState(() =>
    logicalDateFromBoundary(new Date(), '03:00')
  )
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const studioRepo = new StudioRepository()
      const libRepo = new LibraryRepository()
      await libRepo.ensureWordsLibrary()

      const [allJars, allTrinkets, allQubits, allLibs, allItems, settings] = await Promise.all([
        studioRepo.getJars({ includeRetired: true }),
        studioRepo.getTrinkets(undefined, { includeRetired: true }),
        studioRepo.getQubits(undefined, { includeRetired: true }),
        libRepo.getAllLibraries(),
        libRepo.getAllItems(),
        loadAppSettings(),
      ])

      const snap: StudioSnapshot = {
        jars: allJars,
        trinkets: allTrinkets,
        qubits: allQubits,
        libraries: allLibs,
        items: allItems,
        stagedMerges: [],
      }
      lastCoalesceRef.current = null
      setOriginal(cloneStudioSnapshot(snap))
      setHistory({
        past: [],
        present: cloneStudioSnapshot(snap),
        future: [],
      })
      setCycleEnabled(Boolean(settings.modules.cycle))
      setEffectiveDate(logicalDateFromBoundary(new Date(), settings.dayStartsAt))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const commitChange = useCallback(
    (updater: (cur: StudioSnapshot) => StudioSnapshot, coalesceKey?: string) => {
      const now = Date.now()
      const prevMeta = lastCoalesceRef.current
      const shouldCoalesce =
        Boolean(coalesceKey) &&
        prevMeta !== null &&
        prevMeta.key === coalesceKey &&
        now - prevMeta.at <= COALESCE_WINDOW_MS
      lastCoalesceRef.current = coalesceKey ? { key: coalesceKey, at: now } : null

      setHistory((h) => {
        const next = updater(cloneStudioSnapshot(h.present))
        if (shouldCoalesce && h.past.length > 0) {
          return {
            past: h.past,
            present: next,
            future: [],
          }
        }
        return {
          past: [...h.past.slice(-(MAX_UNDO_STEPS - 1)), cloneStudioSnapshot(h.present)],
          present: next,
          future: [],
        }
      })
    },
    []
  )

  const undo = useCallback(() => {
    lastCoalesceRef.current = null
    setHistory((h) => {
      if (h.past.length === 0) return h
      const previous = h.past[h.past.length - 1]
      return {
        past: h.past.slice(0, -1),
        present: cloneStudioSnapshot(previous),
        future: [cloneStudioSnapshot(h.present), ...h.future.slice(0, MAX_UNDO_STEPS - 1)],
      }
    })
  }, [])

  const redo = useCallback(() => {
    lastCoalesceRef.current = null
    setHistory((h) => {
      if (h.future.length === 0) return h
      const [next, ...rest] = h.future
      return {
        past: [...h.past.slice(-(MAX_UNDO_STEPS - 1)), cloneStudioSnapshot(h.present)],
        present: cloneStudioSnapshot(next),
        future: rest,
      }
    })
  }, [])

  const discardDraft = useCallback(() => {
    lastCoalesceRef.current = null
    setHistory({
      past: [],
      present: cloneStudioSnapshot(original),
      future: [],
    })
  }, [original])

  const present = history.present

  const libraries = useMemo(
    () => (present.libraries ?? []).filter((l) => !l.deletedAt && !l.retired),
    [present.libraries]
  )
  const retiredLibraries = useMemo(
    () => (present.libraries ?? []).filter((l) => !l.deletedAt && Boolean(l.retired)),
    [present.libraries]
  )
  const allItems = useMemo(
    () => (present.items ?? []).filter((i) => !i.deletedAt),
    [present.items]
  )
  const itemsByLibrary = useMemo(() => {
    const grouped: Record<string, Item[]> = {}
    for (const it of present.items ?? []) {
      if (!it.deletedAt && !it.retired) {
        grouped[it.libraryId] = [...(grouped[it.libraryId] ?? []), it]
      }
    }
    return grouped
  }, [present.items])

  const diff: StudioDiffResult = useMemo(
    () => computeStudioDiff(original, present, effectiveDate),
    [original, present, effectiveDate]
  )

  const meaningConflictById = useMemo(() => {
    const map = new Map<string, string>()
    const origMap = new Map(original.qubits.map((q) => [q.id, q]))
    for (const q of present.qubits) {
      const prev = origMap.get(q.id)
      if (prev && !q.validTo) {
        const msg = checkQubitDraftCompatibility(prev, q)
        if (msg) map.set(q.id, msg)
      }
    }
    return map
  }, [original.qubits, present.qubits])

  const activeJars = useMemo(
    () => present.jars.filter((j) => !j.validTo && !j.deletedAt).sort((a, b) => a.order - b.order),
    [present.jars]
  )
  const activeTrinkets = useMemo(
    () =>
      present.trinkets.filter((t) => !t.validTo && !t.deletedAt).sort((a, b) => a.order - b.order),
    [present.trinkets]
  )
  const activeQubits = useMemo(
    () =>
      present.qubits.filter((q) => !q.validTo && !q.deletedAt).sort((a, b) => a.order - b.order),
    [present.qubits]
  )

  const retiredJars = useMemo(
    () => present.jars.filter((j) => Boolean(j.validTo) && !j.deletedAt),
    [present.jars]
  )
  const retiredTrinkets = useMemo(
    () => present.trinkets.filter((t) => Boolean(t.validTo) && !t.deletedAt),
    [present.trinkets]
  )
  const retiredQubits = useMemo(
    () => present.qubits.filter((q) => Boolean(q.validTo) && !q.deletedAt),
    [present.qubits]
  )

  const createJar = useCallback(
    (input: Partial<JarDraftInput> = {}): Jar => {
      const now = Date.now()
      const maxOrder = activeJars.reduce((m, j) => Math.max(m, j.order), 0)
      const resolvedIcon =
        input.icon ?? pickRandomStudioIcon(activeJars.map((j) => j.icon), lastJarIconRef.current)
      const resolvedColor =
        input.color ?? pickRandomJarColor(activeJars.map((j) => j.color), lastJarColorRef.current)
      lastJarIconRef.current = resolvedIcon
      lastJarColorRef.current = resolvedColor

      const created: Jar = {
        id: generateUUIDv7(now),
        title: input.title ?? 'New jar',
        ...(input.description ? { description: input.description } : {}),
        icon: resolvedIcon,
        color: resolvedColor,
        order: maxOrder + 1,
        layout: input.layout ?? 'tiles',
        showWhen: input.showWhen,
        validFrom: effectiveDate,
        validTo: null,
        activeIntervals: [{ from: effectiveDate, to: null }],
        createdAt: now,
        updatedAt: now,
      }
      commitChange((s) => ({ ...s, jars: [...s.jars, created] }))
      return created
    },
    [activeJars, effectiveDate, commitChange]
  )

  const updateJar = useCallback(
    (jarId: string, patch: JarDraftInput) => {
      const prevJar = present.jars.find((j) => j.id === jarId)
      const isTextOnly =
        Boolean(prevJar) &&
        prevJar!.color === patch.color &&
        prevJar!.icon === patch.icon &&
        prevJar!.layout === patch.layout &&
        JSON.stringify(prevJar!.showWhen ?? null) === JSON.stringify(patch.showWhen ?? null)
      commitChange(
        (s) => {
          const nextJars = s.jars.map((j) =>
            j.id === jarId ? { ...j, ...patch, updatedAt: Date.now() } : j
          )
          const formJarIds = new Set(nextJars.filter((j) => j.layout === 'form').map((j) => j.id))
          const formTrinketIds = new Set(
            s.trinkets.filter((t) => formJarIds.has(t.jarId)).map((t) => t.id)
          )
          const nextTrinkets = s.trinkets.map((t) => {
            const inFormJar = formJarIds.has(t.jarId)
            const filteredChildren = t.children.filter((cid) => !formTrinketIds.has(cid))
            if ((inFormJar && t.pinToCapture) || filteredChildren.length !== t.children.length) {
              return {
                ...t,
                ...(inFormJar ? { pinToCapture: false } : {}),
                children: filteredChildren,
                updatedAt: Date.now(),
              }
            }
            return t
          })
          return { ...s, jars: nextJars, trinkets: nextTrinkets }
        },
        isTextOnly ? `jar-text:${jarId}` : undefined
      )
    },
    [commitChange, present.jars]
  )

  const reorderJars = useCallback(
    (orderedIds: string[]) => {
      const rank = new Map(orderedIds.map((id, idx) => [id, idx + 1]))
      commitChange((s) => ({
        ...s,
        jars: s.jars.map((j) => (rank.has(j.id) ? { ...j, order: rank.get(j.id)! } : j)),
      }))
    },
    [commitChange]
  )

  const retireJar = useCallback(
    (jarId: string) => {
      const existedJar = original.jars.some((j) => j.id === jarId)
      const origTrinketIds = new Set(original.trinkets.map((t) => t.id))
      const origQubitIds = new Set(original.qubits.map((q) => q.id))
      commitChange((s) => {
        const retiredTrinketIds = new Set(s.trinkets.filter((t) => t.jarId === jarId).map((t) => t.id))
        const nextJars = existedJar
          ? s.jars.map((j) =>
              j.id === jarId
                ? {
                    ...j,
                    validTo: effectiveDate,
                    activeIntervals: closeActiveIntervals(j.activeIntervals, j.validFrom, effectiveDate),
                  }
                : j
            )
          : s.jars.filter((j) => j.id !== jarId)
        const nextTrinkets: Trinket[] = []
        for (const t of s.trinkets) {
          if (t.jarId !== jarId) {
            nextTrinkets.push(t)
          } else if (origTrinketIds.has(t.id)) {
            nextTrinkets.push(
              t.validTo
                ? t
                : {
                    ...t,
                    validTo: effectiveDate,
                    pinToCapture: false,
                    activeIntervals: closeActiveIntervals(t.activeIntervals, t.validFrom, effectiveDate),
                  }
            )
          }
        }
        const nextQubits: Qubit[] = []
        for (const q of s.qubits) {
          if (!retiredTrinketIds.has(q.trinketId)) {
            nextQubits.push(q)
          } else if (origQubitIds.has(q.id)) {
            nextQubits.push(
              q.validTo
                ? q
                : {
                    ...q,
                    validTo: effectiveDate,
                    activeIntervals: closeActiveIntervals(q.activeIntervals, q.validFrom, effectiveDate),
                  }
            )
          }
        }
        return { ...s, jars: nextJars, trinkets: nextTrinkets, qubits: nextQubits }
      })
    },
    [original.jars, original.trinkets, original.qubits, commitChange, effectiveDate]
  )

  const restoreJar = useCallback(
    (jarId: string) => {
      commitChange((s) => ({
        ...s,
        jars: s.jars.map((j) =>
          j.id === jarId
            ? {
                ...j,
                validTo: null,
                activeIntervals: reopenActiveIntervals(j.activeIntervals, j.validFrom, j.validTo, effectiveDate),
              }
            : j
        ),
      }))
    },
    [commitChange, effectiveDate]
  )

  const createTrinket = useCallback(
    (jarId: string, title = 'New trinket'): Trinket => {
      const now = Date.now()
      const siblings = activeTrinkets.filter((t) => t.jarId === jarId)
      const maxOrder = siblings.reduce((m, t) => Math.max(m, t.order), 0)
      const resolvedIcon = pickRandomStudioIcon(
        siblings.map((t) => t.icon).filter((i): i is string => Boolean(i)),
        lastTrinketIconRef.current
      )
      const resolvedShape = pickRandomTrinketShape(
        siblings.map((t) => t.shape).filter((s): s is TrinketShape => Boolean(s)),
        lastTrinketShapeRef.current
      )
      lastTrinketIconRef.current = resolvedIcon
      lastTrinketShapeRef.current = resolvedShape
      const created: Trinket = {
        id: generateUUIDv7(now),
        jarId,
        title,
        icon: resolvedIcon,
        shape: resolvedShape,
        order: maxOrder + 1,
        repeats: true,
        pinToCapture: false,
        label: { mode: 'none' },
        rating: { mode: 'none' },
        children: [],
        suggestOnTag: true,
        validFrom: effectiveDate,
        validTo: null,
        activeIntervals: [{ from: effectiveDate, to: null }],
        createdAt: now,
        updatedAt: now,
      }
      commitChange((s) => ({ ...s, trinkets: [...s.trinkets, created] }))
      return created
    },
    [activeTrinkets, effectiveDate, commitChange]
  )

  const updateTrinket = useCallback(
    (updated: Trinket) => {
      const prevTr = present.trinkets.find((t) => t.id === updated.id)
      const titleOnly =
        Boolean(prevTr) &&
        prevTr!.title !== updated.title &&
        prevTr!.jarId === updated.jarId &&
        prevTr!.icon === updated.icon &&
        prevTr!.shape === updated.shape &&
        prevTr!.repeats === updated.repeats &&
        Boolean(prevTr!.pinToCapture) === Boolean(updated.pinToCapture) &&
        JSON.stringify(prevTr!.label) === JSON.stringify(updated.label) &&
        JSON.stringify(prevTr!.rating) === JSON.stringify(updated.rating)
      commitChange(
        (s) => {
          const formJarIds = new Set(s.jars.filter((j) => j.layout === 'form').map((j) => j.id))
          const isInFormJar = formJarIds.has(updated.jarId)
          const formTrinketIds = new Set(
            s.trinkets
              .map((t) => (t.id === updated.id ? updated : t))
              .filter((t) => formJarIds.has(t.jarId))
              .map((t) => t.id)
          )
          return {
            ...s,
            trinkets: s.trinkets.map((t) => {
              if (t.id === updated.id) {
                return {
                  ...updated,
                  pinToCapture: isInFormJar ? false : updated.pinToCapture,
                  children: updated.children.filter((cid) => !formTrinketIds.has(cid) && cid !== updated.id),
                  updatedAt: Date.now(),
                }
              }
              const nextChildren = t.children.filter((cid) => !formTrinketIds.has(cid))
              if (nextChildren.length !== t.children.length) {
                return { ...t, children: nextChildren, updatedAt: Date.now() }
              }
              return t
            }),
          }
        },
        titleOnly ? `trinket-title:${updated.id}` : undefined
      )
    },
    [commitChange, present.trinkets]
  )

  const reorderTrinkets = useCallback(
    (jarId: string, orderedIds: string[]) => {
      const rank = new Map(orderedIds.map((id, idx) => [id, idx + 1]))
      commitChange((s) => ({
        ...s,
        trinkets: s.trinkets.map((t) =>
          rank.has(t.id) ? { ...t, jarId, order: rank.get(t.id)! } : t
        ),
      }))
    },
    [commitChange]
  )

  const retireTrinket = useCallback(
    (trinketId: string) => {
      const existed = original.trinkets.some((t) => t.id === trinketId)
      const origQubitIds = new Set(original.qubits.map((q) => q.id))
      commitChange((s) => {
        const nextTrinkets = existed
          ? s.trinkets.map((t) =>
              t.id === trinketId
                ? {
                    ...t,
                    validTo: effectiveDate,
                    pinToCapture: false,
                    activeIntervals: closeActiveIntervals(t.activeIntervals, t.validFrom, effectiveDate),
                  }
                : t
            )
          : s.trinkets.filter((t) => t.id !== trinketId)
        const nextQubits: Qubit[] = []
        for (const q of s.qubits) {
          if (q.trinketId !== trinketId) {
            nextQubits.push(q)
          } else if (origQubitIds.has(q.id)) {
            nextQubits.push(
              q.validTo
                ? q
                : {
                    ...q,
                    validTo: effectiveDate,
                    activeIntervals: closeActiveIntervals(q.activeIntervals, q.validFrom, effectiveDate),
                  }
            )
          }
        }
        return { ...s, trinkets: nextTrinkets, qubits: nextQubits }
      })
    },
    [original.trinkets, original.qubits, commitChange, effectiveDate]
  )

  const restoreTrinket = useCallback(
    (trinketId: string) => {
      commitChange((s) => ({
        ...s,
        trinkets: s.trinkets.map((t) =>
          t.id === trinketId
            ? {
                ...t,
                validTo: null,
                activeIntervals: reopenActiveIntervals(t.activeIntervals, t.validFrom, t.validTo, effectiveDate),
              }
            : t
        ),
      }))
    },
    [commitChange, effectiveDate]
  )

  const createQubit = useCallback(
    (trinketId: string, kind: QubitKind = 'yesno'): Qubit => {
      const now = Date.now()
      const siblings = activeQubits.filter((q) => q.trinketId === trinketId)
      const maxOrder = siblings.reduce((m, q) => Math.max(m, q.order), 0)
      const created: Qubit = {
        id: generateUUIDv7(now),
        trinketId,
        kind,
        title: `Question ${siblings.length + 1}`,
        order: maxOrder + 1,
        level: 'extra',
        config:
          kind === 'scale'
            ? { display: 'triangles' }
            : kind === 'time'
              ? { anchor: 'endsOnDay' }
              : kind === 'media'
                ? { allows: 'both', maxSeconds: 30 }
                : kind === 'text'
                  ? { multiline: true, tags: true }
                  : kind === 'yesno'
                    ? { noOnSavedDay: true, unansweredOnSavedDay: 'no' }
                    : {},
        inherit: kind === 'time' || kind === 'library',
        showInCalendar: false,
        showOnCycle: false,
        validFrom: effectiveDate,
        validTo: null,
        activeIntervals: [{ from: effectiveDate, to: null }],
        createdAt: now,
        updatedAt: now,
      }
      commitChange((s) => ({ ...s, qubits: [...s.qubits, created] }))
      return created
    },
    [activeQubits, effectiveDate, commitChange]
  )

  const updateQubit = useCallback(
    (updated: Qubit) => {
      const prevQ = present.qubits.find((q) => q.id === updated.id)
      const textOnly =
        Boolean(prevQ) &&
        prevQ!.kind === updated.kind &&
        prevQ!.level === updated.level &&
        prevQ!.inherit === updated.inherit &&
        JSON.stringify(prevQ!.showWhen ?? null) === JSON.stringify(updated.showWhen ?? null)
      commitChange(
        (s) => ({
          ...s,
          qubits: s.qubits.map((q) =>
            q.id === updated.id ? { ...updated, updatedAt: Date.now() } : q
          ),
        }),
        textOnly ? `qubit-text:${updated.id}` : undefined
      )
    },
    [commitChange, present.qubits]
  )

  const reorderQubits = useCallback(
    (trinketId: string, orderedIds: string[]) => {
      const rank = new Map(orderedIds.map((id, idx) => [id, idx + 1]))
      commitChange((s) => ({
        ...s,
        qubits: s.qubits.map((q) =>
          rank.has(q.id) ? { ...q, trinketId, order: rank.get(q.id)! } : q
        ),
      }))
    },
    [commitChange]
  )

  const retireQubit = useCallback(
    (qubitId: string) => {
      const existed = original.qubits.some((q) => q.id === qubitId)
      commitChange((s) => ({
        ...s,
        qubits: existed
          ? s.qubits.map((q) =>
              q.id === qubitId
                ? {
                    ...q,
                    validTo: effectiveDate,
                    activeIntervals: closeActiveIntervals(q.activeIntervals, q.validFrom, effectiveDate),
                  }
                : q
            )
          : s.qubits.filter((q) => q.id !== qubitId),
      }))
    },
    [original.qubits, commitChange, effectiveDate]
  )

  const convertQubitToChoice = useCallback(
    (qubitId: string): string | null => {
      let firstOptId: string | null = null
      const now = Date.now()
      const groupId = generateUUIDv7(now)
      commitChange((s) => {
        const target = s.qubits.find((q) => q.id === qubitId)
        if (!target) return s
        const existed = original.qubits.some((q) => q.id === qubitId)
        const baseMeta = {
          groupId,
          groupTitle: target.title && !target.title.startsWith('Question ') ? target.title : 'Choice',
          mode: 'single' as const,
          display: 'row' as const,
        }
        const opt1: Qubit = {
          id: generateUUIDv7(now + 1),
          trinketId: target.trinketId,
          kind: 'yesno',
          title: 'Option 1',
          order: target.order,
          level: target.level,
          config: { noOnSavedDay: true, unansweredOnSavedDay: 'no', choice: baseMeta },
          inherit: target.inherit,
          showInCalendar: false,
          showOnCycle: target.showOnCycle,
          validFrom: effectiveDate,
          validTo: null,
          activeIntervals: [{ from: effectiveDate, to: null }],
          createdAt: now,
          updatedAt: now,
        }
        const opt2: Qubit = {
          ...opt1,
          id: generateUUIDv7(now + 2),
          title: 'Option 2',
          order: target.order + 1,
        }
        firstOptId = opt1.id

        const nextQubits: Qubit[] = []
        for (const q of s.qubits) {
          if (q.id === qubitId) {
            if (existed) {
              nextQubits.push({ ...q, validTo: effectiveDate })
            }
            nextQubits.push(opt1, opt2)
          } else if (q.trinketId === target.trinketId && q.order > target.order) {
            nextQubits.push({ ...q, order: q.order + 1 })
          } else {
            nextQubits.push(q)
          }
        }
        return { ...s, qubits: nextQubits }
      })
      return firstOptId
    },
    [original.qubits, effectiveDate, commitChange]
  )

  const updateChoiceGroup = useCallback(
    (
      groupId: string,
      patch: {
        groupTitle?: string
        mode?: 'single' | 'multi'
        level?: Qubit['level']
        inherit?: boolean
        showOnCycle?: boolean
        showWhen?: Qubit['showWhen']
        unansweredOnSavedDay?: 'null' | 'no' | 'yes'
      }
    ) => {
      const now = Date.now()
      const groupTitleOnly =
        patch.groupTitle !== undefined &&
        patch.mode === undefined &&
        patch.level === undefined &&
        patch.inherit === undefined &&
        patch.showOnCycle === undefined &&
        !('showWhen' in patch) &&
        patch.unansweredOnSavedDay === undefined
      commitChange(
        (s) => ({
          ...s,
          qubits: s.qubits.map((q) => {
            const cfg = q.config as {
              noOnSavedDay?: boolean
              unansweredOnSavedDay?: 'null' | 'no' | 'yes'
              choice?: { groupId: string; groupTitle: string; mode: 'single' | 'multi'; display: 'row' }
            }
            if (q.validTo || q.deletedAt || cfg?.choice?.groupId !== groupId) return q
            const nextMode = patch.mode ?? cfg.choice.mode
            let nextUnanswered = patch.unansweredOnSavedDay ?? cfg.unansweredOnSavedDay
            if (nextMode === 'single' && nextUnanswered === 'yes') {
              nextUnanswered = 'no'
            }
            return {
              ...q,
              level: patch.level ?? q.level,
              ...(patch.inherit !== undefined ? { inherit: patch.inherit } : {}),
              ...(patch.showOnCycle !== undefined ? { showOnCycle: patch.showOnCycle } : {}),
              ...('showWhen' in patch ? { showWhen: patch.showWhen } : {}),
              config: {
                ...cfg,
                ...(nextUnanswered !== undefined
                  ? {
                      unansweredOnSavedDay: nextUnanswered,
                      noOnSavedDay: nextUnanswered !== 'null',
                    }
                  : {}),
                choice: {
                  ...cfg.choice,
                  ...(patch.groupTitle !== undefined ? { groupTitle: patch.groupTitle } : {}),
                  ...(patch.mode !== undefined ? { mode: patch.mode } : {}),
                },
              },
              updatedAt: now,
            }
          }),
        }),
        groupTitleOnly ? `choice-title:${groupId}` : undefined
      )
    },
    [commitChange]
  )

  const updateChoiceOptionTitle = useCallback(
    (optionId: string, title: string) => {
      const now = Date.now()
      commitChange(
        (s) => ({
          ...s,
          qubits: s.qubits.map((q) => (q.id === optionId ? { ...q, title, updatedAt: now } : q)),
        }),
        `choice-opt:${optionId}`
      )
    },
    [commitChange]
  )

  const addChoiceOption = useCallback(
    (groupId: string) => {
      const now = Date.now()
      commitChange((s) => {
        const members = s.qubits
          .filter(
            (q) =>
              !q.validTo &&
              !q.deletedAt &&
              (q.config as { choice?: { groupId: string } })?.choice?.groupId === groupId
          )
          .sort((a, b) => a.order - b.order)
        if (members.length === 0 || members.length >= 8) return s
        const ref = members[0]
        const insertOrder = members[members.length - 1].order + 1
        const fresh: Qubit = {
          id: generateUUIDv7(now + 1),
          trinketId: ref.trinketId,
          kind: 'yesno',
          title: `Option ${members.length + 1}`,
          order: insertOrder,
          level: ref.level,
          config: { ...(ref.config as Record<string, unknown>) },
          inherit: ref.inherit,
          showInCalendar: false,
          showOnCycle: ref.showOnCycle,
          ...(ref.showWhen ? { showWhen: ref.showWhen } : {}),
          validFrom: effectiveDate,
          validTo: null,
          activeIntervals: [{ from: effectiveDate, to: null }],
          createdAt: now,
          updatedAt: now,
        }
        const shifted = s.qubits.map((q) =>
          q.trinketId === ref.trinketId && q.order >= insertOrder
            ? { ...q, order: q.order + 1 }
            : q
        )
        return { ...s, qubits: [...shifted, fresh] }
      })
    },
    [effectiveDate, commitChange]
  )

  const removeChoiceOption = useCallback(
    (groupId: string, optionId: string) => {
      commitChange((s) => {
        const liveMembers = s.qubits.filter(
          (q) =>
            !q.validTo &&
            !q.deletedAt &&
            (q.config as { choice?: { groupId: string } })?.choice?.groupId === groupId
        )
        if (liveMembers.length <= 2) return s
        const existed = original.qubits.some((q) => q.id === optionId)
        return {
          ...s,
          qubits: existed
            ? s.qubits.map((q) => (q.id === optionId ? { ...q, validTo: effectiveDate } : q))
            : s.qubits.filter((q) => q.id !== optionId),
        }
      })
    },
    [original.qubits, effectiveDate, commitChange]
  )

  const reorderChoiceOptions = useCallback(
    (groupId: string, orderedOptionIds: string[]) => {
      commitChange((s) => {
        const members = s.qubits
          .filter(
            (q) =>
              !q.validTo &&
              !q.deletedAt &&
              (q.config as { choice?: { groupId: string } })?.choice?.groupId === groupId
          )
          .sort((a, b) => a.order - b.order)
        if (members.length === 0) return s
        const orderSlots = members.map((m) => m.order)
        const slotById = new Map<string, number>()
        orderedOptionIds.forEach((id, idx) => {
          if (orderSlots[idx] !== undefined) slotById.set(id, orderSlots[idx])
        })
        return {
          ...s,
          qubits: s.qubits.map((q) =>
            slotById.has(q.id) ? { ...q, order: slotById.get(q.id)! } : q
          ),
        }
      })
    },
    [commitChange]
  )

  const retireChoiceGroup = useCallback(
    (groupId: string) => {
      const origIds = new Set(original.qubits.map((q) => q.id))
      commitChange((s) => {
        const next: Qubit[] = []
        for (const q of s.qubits) {
          const cid = (q.config as { choice?: { groupId: string } })?.choice?.groupId
          if (cid === groupId) {
            if (origIds.has(q.id)) {
              next.push({
                ...q,
                validTo: effectiveDate,
                activeIntervals: closeActiveIntervals(q.activeIntervals, q.validFrom, effectiveDate),
              })
            }
          } else {
            next.push(q)
          }
        }
        return { ...s, qubits: next }
      })
    },
    [original.qubits, effectiveDate, commitChange]
  )

  const restoreQubit = useCallback(
    (qubitId: string) => {
      commitChange((s) => ({
        ...s,
        qubits: s.qubits.map((q) =>
          q.id === qubitId
            ? {
                ...q,
                validTo: null,
                activeIntervals: reopenActiveIntervals(q.activeIntervals, q.validFrom, q.validTo, effectiveDate),
              }
            : q
        ),
      }))
    },
    [commitChange, effectiveDate]
  )

  // --- Staged Libraries & Items ---

  const createLibrary = useCallback(
    (input: {
      name: string
      color?: ColorKey
      underline?: UnderlineStyle
      autoTag?: boolean
    }): Library => {
      const now = Date.now()
      const created: Library = {
        id: generateUUIDv7(now),
        name: clampText(input.name.trim() || 'New library', LIMITS.LIBRARY_NAME),
        color: input.color ?? 'teal',
        underline: input.underline ?? 'solid',
        autoTag: input.autoTag ?? true,
        sinceOnEntryCreate: true,
        sinceOnManagerCreate: true,
        createdAt: now,
        updatedAt: now,
      }
      commitChange((s) => ({ ...s, libraries: [...(s.libraries ?? []), created] }))
      return created
    },
    [commitChange]
  )

  const updateLibrary = useCallback(
    (libraryId: string, patch: Partial<Library>) => {
      const prevLib = (present.libraries ?? []).find((l) => l.id === libraryId)
      const isNameOnly =
        Boolean(prevLib) &&
        patch.name !== undefined &&
        patch.color === undefined &&
        patch.underline === undefined &&
        patch.autoTag === undefined
      commitChange(
        (s) => ({
          ...s,
          libraries: (s.libraries ?? []).map((l) =>
            l.id === libraryId
              ? {
                  ...l,
                  ...patch,
                  name:
                    patch.name !== undefined
                      ? clampText(patch.name, LIMITS.LIBRARY_NAME)
                      : l.name,
                  updatedAt: Date.now(),
                }
              : l
          ),
        }),
        isNameOnly ? `lib-name:${libraryId}` : undefined
      )
    },
    [commitChange, present.libraries]
  )

  const retireLibrary = useCallback(
    (libraryId: string) => {
      if (libraryId === WORDS_LIBRARY_ID) return
      const existed = (original.libraries ?? []).some((l) => l.id === libraryId)
      commitChange((s) => ({
        ...s,
        libraries: existed
          ? (s.libraries ?? []).map((l) =>
              l.id === libraryId ? { ...l, retired: true, updatedAt: Date.now() } : l
            )
          : (s.libraries ?? []).filter((l) => l.id !== libraryId),
      }))
    },
    [original.libraries, commitChange]
  )

  const restoreLibrary = useCallback(
    (libraryId: string) => {
      commitChange((s) => ({
        ...s,
        libraries: (s.libraries ?? []).map((l) =>
          l.id === libraryId ? { ...l, retired: false, updatedAt: Date.now() } : l
        ),
      }))
    },
    [commitChange]
  )

  const createItem = useCallback(
    (libraryId: string, name: string, aliases: string[] = []): Item => {
      const now = Date.now()
      const lib = (present.libraries ?? []).find((l) => l.id === libraryId)
      const shouldSince = lib ? lib.sinceOnManagerCreate !== false : true
      const created: Item = {
        id: generateUUIDv7(now),
        libraryId,
        name: clampText(name.trim(), LIMITS.LIBRARY_ITEM_NAME),
        aliases: aliases.map((a) => clampText(a.trim(), LIMITS.LIBRARY_ITEM_NAME)).filter(Boolean),
        ...(shouldSince ? { since: effectiveDate } : {}),
        createdAt: now,
        updatedAt: now,
      }
      commitChange((s) => ({ ...s, items: [...(s.items ?? []), created] }))
      return created
    },
    [present.libraries, effectiveDate, commitChange]
  )

  const updateItem = useCallback(
    (itemId: string, patch: { name?: string; aliases?: string[]; since?: string | null }) => {
      commitChange((s) => ({
        ...s,
        items: (s.items ?? []).map((it) => {
          if (it.id !== itemId) return it
          const next: Item = {
            ...it,
            ...(patch.name !== undefined
              ? { name: clampText(patch.name.trim(), LIMITS.LIBRARY_ITEM_NAME) }
              : {}),
            ...(patch.aliases !== undefined
              ? {
                  aliases: Array.from(
                    new Set(
                      patch.aliases
                        .map((a) => clampText(a.trim(), LIMITS.LIBRARY_ITEM_NAME))
                        .filter(Boolean)
                    )
                  ),
                }
              : {}),
            updatedAt: Date.now(),
          }
          if (patch.since === null || patch.since === '') {
            delete next.since
          } else if (patch.since !== undefined) {
            const norm = normalizePartialDate(patch.since)
            if (norm) next.since = norm
          }
          return next
        }),
      }))
    },
    [commitChange]
  )

  const retireItem = useCallback(
    (itemId: string) => {
      const existed = (original.items ?? []).some((i) => i.id === itemId)
      commitChange((s) => ({
        ...s,
        items: existed
          ? (s.items ?? []).map((i) =>
              i.id === itemId ? { ...i, retired: true, updatedAt: Date.now() } : i
            )
          : (s.items ?? []).filter((i) => i.id !== itemId),
      }))
    },
    [original.items, commitChange]
  )

  const restoreItem = useCallback(
    (itemId: string) => {
      commitChange((s) => ({
        ...s,
        items: (s.items ?? []).map((i) =>
          i.id === itemId
            ? { ...i, retired: false, mergedInto: undefined, updatedAt: Date.now() }
            : i
        ),
      }))
    },
    [commitChange]
  )

  const stageMergeItems = useCallback(
    (libraryId: string, sourceItemId: string, targetItemId: string) => {
      if (!sourceItemId || !targetItemId || sourceItemId === targetItemId) return
      const now = Date.now()
      commitChange((s) => {
        const itemsList = s.items ?? []
        const source = itemsList.find((i) => i.id === sourceItemId)
        const target = itemsList.find((i) => i.id === targetItemId)
        if (!source || !target) return s
        const mergedAliases = Array.from(
          new Set([
            ...(target.aliases || []),
            ...(source.aliases || []),
            ...(source.name.toLowerCase() !== target.name.toLowerCase() ? [source.name] : []),
          ])
        )
        const mergedSince = earliestPartialDate(target.since, source.since)
        const nextItems = itemsList.map((it) => {
          if (it.id === sourceItemId) {
            return { ...it, mergedInto: targetItemId, retired: true, updatedAt: now }
          }
          if (it.id === targetItemId) {
            const updatedTarget: Item = { ...it, aliases: mergedAliases, updatedAt: now }
            if (mergedSince) updatedTarget.since = mergedSince
            else delete updatedTarget.since
            return updatedTarget
          }
          return it
        })
        return {
          ...s,
          items: nextItems,
          stagedMerges: [
            ...(s.stagedMerges ?? []),
            { id: generateUUIDv7(now), libraryId, sourceItemId, targetItemId },
          ],
        }
      })
    },
    [commitChange]
  )

  const applySave = useCallback(async () => {
    setSaving(true)
    try {
      const freshSettings = await loadAppSettings().catch(() => null)
      const commitDate = freshSettings
        ? logicalDateFromBoundary(new Date(), freshSettings.dayStartsAt)
        : effectiveDate
      await commitStudioDraft(original, present, commitDate)
      await loadAll()
    } finally {
      setSaving(false)
    }
  }, [original, present, effectiveDate, loadAll])

  return {
    loading,
    saving,
    effectiveDate,
    original,
    present,
    activeJars,
    activeTrinkets,
    activeQubits,
    retiredJars,
    retiredTrinkets,
    retiredQubits,
    libraries,
    retiredLibraries,
    allItems,
    itemsByLibrary,
    cycleEnabled,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    diff,
    meaningConflictById,
    undo,
    redo,
    discardDraft,
    reload: loadAll,
    createJar,
    updateJar,
    reorderJars,
    retireJar,
    restoreJar,
    createTrinket,
    updateTrinket,
    reorderTrinkets,
    retireTrinket,
    restoreTrinket,
    createQubit,
    updateQubit,
    reorderQubits,
    retireQubit,
    restoreQubit,
    convertQubitToChoice,
    updateChoiceGroup,
    updateChoiceOptionTitle,
    addChoiceOption,
    removeChoiceOption,
    reorderChoiceOptions,
    retireChoiceGroup,
    createLibrary,
    updateLibrary,
    retireLibrary,
    restoreLibrary,
    createItem,
    updateItem,
    retireItem,
    restoreItem,
    stageMergeItems,
    applySave,
  }
}
