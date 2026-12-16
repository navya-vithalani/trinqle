import { useCallback, useEffect, useMemo, useState } from 'react'
import { LibraryRepository, StudioRepository } from '../../data/repositories'
import type { Item, Jar, Library, Qubit, QubitKind, Trinket } from '../../data/types'
import { generateUUIDv7 } from '../../core/ids'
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

export function useStudioDraft() {
  const [original, setOriginal] = useState<StudioSnapshot>({ jars: [], trinkets: [], qubits: [] })
  const [present, setPresent] = useState<StudioSnapshot>({ jars: [], trinkets: [], qubits: [] })
  const [past, setPast] = useState<StudioSnapshot[]>([])
  const [future, setFuture] = useState<StudioSnapshot[]>([])
  const [libraries, setLibraries] = useState<Library[]>([])
  const [itemsByLibrary, setItemsByLibrary] = useState<Record<string, Item[]>>({})
  const [cycleEnabled, setCycleEnabled] = useState(false)
  const [effectiveDate, setEffectiveDate] = useState(() => logicalDateFromBoundary(new Date(), '03:00'))
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)

  const loadAll = useCallback(async () => {
    setLoading(true)
    try {
      const studioRepo = new StudioRepository()
      const libRepo = new LibraryRepository()
      await libRepo.ensureWordsLibrary()

      const [allJars, allTrinkets, allQubits, activeLibs, allItems, settings] = await Promise.all([
        studioRepo.getJars({ includeRetired: true }),
        studioRepo.getTrinkets(undefined, { includeRetired: true }),
        studioRepo.getQubits(undefined, { includeRetired: true }),
        libRepo.getLibraries(),
        libRepo.getAllItems(),
        loadAppSettings(),
      ])

      const snap: StudioSnapshot = {
        jars: allJars,
        trinkets: allTrinkets,
        qubits: allQubits,
      }
      setOriginal(cloneStudioSnapshot(snap))
      setPresent(cloneStudioSnapshot(snap))
      setPast([])
      setFuture([])
      setLibraries(activeLibs)

      const grouped: Record<string, Item[]> = {}
      for (const it of allItems) {
        if (!it.deletedAt) grouped[it.libraryId] = [...(grouped[it.libraryId] ?? []), it]
      }
      setItemsByLibrary(grouped)
      setCycleEnabled(Boolean(settings.modules.cycle))
      setEffectiveDate(logicalDateFromBoundary(new Date(), settings.dayStartsAt))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadAll()
  }, [loadAll])

  const commitChange = useCallback((updater: (cur: StudioSnapshot) => StudioSnapshot) => {
    setPresent((prev) => {
      const next = updater(cloneStudioSnapshot(prev))
      setPast((p) => [...p.slice(-(MAX_UNDO_STEPS - 1)), cloneStudioSnapshot(prev)])
      setFuture([])
      return next
    })
  }, [])

  const undo = useCallback(() => {
    setPast((p) => {
      if (p.length === 0) return p
      const target = p[p.length - 1]
      setPresent((cur) => {
        setFuture((f) => [cloneStudioSnapshot(cur), ...f.slice(0, MAX_UNDO_STEPS - 1)])
        return cloneStudioSnapshot(target)
      })
      return p.slice(0, -1)
    })
  }, [])

  const redo = useCallback(() => {
    setFuture((f) => {
      if (f.length === 0) return f
      const [target, ...rest] = f
      setPresent((cur) => {
        setPast((p) => [...p.slice(-(MAX_UNDO_STEPS - 1)), cloneStudioSnapshot(cur)])
        return cloneStudioSnapshot(target)
      })
      return rest
    })
  }, [])

  const discardDraft = useCallback(() => {
    setPresent(cloneStudioSnapshot(original))
    setPast([])
    setFuture([])
  }, [original])

  const refreshLibraries = useCallback(async () => {
    const libRepo = new LibraryRepository()
    const [activeLibs, allItems] = await Promise.all([
      libRepo.getLibraries(),
      libRepo.getAllItems(),
    ])
    setLibraries(activeLibs)
    const grouped: Record<string, Item[]> = {}
    for (const it of allItems) {
      if (!it.deletedAt) grouped[it.libraryId] = [...(grouped[it.libraryId] ?? []), it]
    }
    setItemsByLibrary(grouped)
  }, [])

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

  // Mutations
  const createJar = useCallback(
    (input: JarDraftInput): Jar => {
      const now = Date.now()
      const maxOrder = activeJars.reduce((m, j) => Math.max(m, j.order), 0)
      const created: Jar = {
        id: generateUUIDv7(now),
        title: input.title,
        icon: input.icon,
        color: input.color,
        order: maxOrder + 1,
        defaultView: input.defaultView,
        showWhen: input.showWhen,
        validFrom: effectiveDate,
        validTo: null,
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
      commitChange((s) => ({
        ...s,
        jars: s.jars.map((j) =>
          j.id === jarId ? { ...j, ...patch, updatedAt: Date.now() } : j
        ),
      }))
    },
    [commitChange]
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
      commitChange((s) => ({
        ...s,
        jars: s.jars.map((j) => (j.id === jarId ? { ...j, validTo: effectiveDate } : j)),
      }))
    },
    [commitChange, effectiveDate]
  )

  const restoreJar = useCallback(
    (jarId: string) => {
      commitChange((s) => ({
        ...s,
        jars: s.jars.map((j) => (j.id === jarId ? { ...j, validTo: null } : j)),
      }))
    },
    [commitChange]
  )

  const createTrinket = useCallback(
    (jarId: string, title = 'New trinket'): Trinket => {
      const now = Date.now()
      const siblings = activeTrinkets.filter((t) => t.jarId === jarId)
      const maxOrder = siblings.reduce((m, t) => Math.max(m, t.order), 0)
      const created: Trinket = {
        id: generateUUIDv7(now),
        jarId,
        title,
        icon: 'Sparkles',
        order: maxOrder + 1,
        repeats: false,
        gated: false,
        pinToCapture: false,
        label: { mode: 'none' },
        rating: { mode: 'none' },
        children: [],
        suggestOnTag: false,
        validFrom: effectiveDate,
        validTo: null,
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
      commitChange((s) => ({
        ...s,
        trinkets: s.trinkets.map((t) =>
          t.id === updated.id ? { ...updated, updatedAt: Date.now() } : t
        ),
      }))
    },
    [commitChange]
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
      commitChange((s) => ({
        ...s,
        trinkets: s.trinkets.map((t) => (t.id === trinketId ? { ...t, validTo: effectiveDate } : t)),
      }))
    },
    [commitChange, effectiveDate]
  )

  const restoreTrinket = useCallback(
    (trinketId: string) => {
      commitChange((s) => ({
        ...s,
        trinkets: s.trinkets.map((t) => (t.id === trinketId ? { ...t, validTo: null } : t)),
      }))
    },
    [commitChange]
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
        level: 'core',
        config:
          kind === 'scale'
            ? { display: 'triangles' }
            : kind === 'time'
              ? { mode: 'range', snapMinutes: 5 }
              : kind === 'media'
                ? { allows: 'both', maxSeconds: 30 }
                : {},
        inherit: kind === 'time' || kind === 'library',
        showInCalendar: false,
        showOnCycle: false,
        validFrom: effectiveDate,
        validTo: null,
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
      commitChange((s) => ({
        ...s,
        qubits: s.qubits.map((q) =>
          q.id === updated.id ? { ...updated, updatedAt: Date.now() } : q
        ),
      }))
    },
    [commitChange]
  )

  const retireAndReplaceQubit = useCallback(
    (oldQubitId: string, replacement: Qubit): Qubit => {
      const now = Date.now()
      const origQ = original.qubits.find((q) => q.id === oldQubitId)
      const newQ: Qubit = {
        ...replacement,
        id: generateUUIDv7(now + 1),
        validFrom: effectiveDate,
        validTo: null,
        importKey: undefined,
        createdAt: now,
        updatedAt: now,
      }
      commitChange((s) => ({
        ...s,
        qubits: [
          ...s.qubits.map((q) =>
            q.id === oldQubitId
              ? { ...(origQ ?? q), validTo: effectiveDate, updatedAt: now }
              : q
          ),
          newQ,
        ],
      }))
      return newQ
    },
    [original.qubits, effectiveDate, commitChange]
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
      commitChange((s) => ({
        ...s,
        qubits: s.qubits.map((q) => (q.id === qubitId ? { ...q, validTo: effectiveDate } : q)),
      }))
    },
    [commitChange, effectiveDate]
  )

  const restoreQubit = useCallback(
    (qubitId: string) => {
      commitChange((s) => ({
        ...s,
        qubits: s.qubits.map((q) => (q.id === qubitId ? { ...q, validTo: null } : q)),
      }))
    },
    [commitChange]
  )

  const applySave = useCallback(async () => {
    setSaving(true)
    try {
      await commitStudioDraft(original, present, effectiveDate)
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
    itemsByLibrary,
    cycleEnabled,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    diff,
    meaningConflictById,
    undo,
    redo,
    discardDraft,
    reload: loadAll,
    refreshLibraries,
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
    retireAndReplaceQubit,
    reorderQubits,
    retireQubit,
    restoreQubit,
    applySave,
  }
}
