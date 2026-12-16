import type {
  Jar,
  LibraryQubitConfig,
  NumberQubitConfig,
  Qubit,
  Trinket,
} from '../../data/types'
import { StudioRepository } from '../../data/repositories'

export interface StudioSnapshot {
  jars: Jar[]
  trinkets: Trinket[]
  qubits: Qubit[]
}

export interface StudioDiffResult {
  effectiveDate: string
  hasChanges: boolean
  summaryLines: string[]
  meaningChangeWarnings: string[]
  meaningConflicts: Array<{ oldQubitId: string; oldTitle: string; reason: string }>
}

export function cloneStudioSnapshot(snapshot: StudioSnapshot): StudioSnapshot {
  return JSON.parse(JSON.stringify(snapshot)) as StudioSnapshot
}

export function checkQubitDraftCompatibility(
  original: Qubit,
  candidate: Qubit
): string | null {
  if (original.kind !== candidate.kind) {
    return `Kind changed from "${original.kind}" to "${candidate.kind}". Use "Retire & create new" so historical answers remain valid.`
  }
  if (original.kind === 'library') {
    const oldLib = (original.config as Partial<LibraryQubitConfig>).libraryId
    const newLib = (candidate.config as Partial<LibraryQubitConfig>).libraryId
    if (oldLib !== newLib) {
      return 'Library changed on existing qubit. Use "Retire & create new" to switch libraries.'
    }
  }
  if (original.kind === 'number') {
    const oldUnit = ((original.config as Partial<NumberQubitConfig>).unit ?? '').trim()
    const newUnit = ((candidate.config as Partial<NumberQubitConfig>).unit ?? '').trim()
    if (oldUnit !== newUnit) {
      return `Unit changed from "${oldUnit || 'none'}" to "${newUnit || 'none'}". Use "Retire & create new" to change units.`
    }
  }
  return null
}

function stableJson(val: unknown): string {
  return JSON.stringify(val)
}

export function computeStudioDiff(
  original: StudioSnapshot,
  draft: StudioSnapshot,
  effectiveDate: string
): StudioDiffResult {
  const summaryLines: string[] = []
  const meaningChangeWarnings: string[] = []
  const meaningConflicts: Array<{ oldQubitId: string; oldTitle: string; reason: string }> = []

  const origJars = new Map(original.jars.map((j) => [j.id, j]))
  const origTrinkets = new Map(original.trinkets.map((t) => [t.id, t]))
  const origQubits = new Map(original.qubits.map((q) => [q.id, q]))

  // Jars
  for (const j of draft.jars) {
    const prev = origJars.get(j.id)
    if (!prev) {
      summaryLines.push(`New jar: ${j.title}`)
    } else if (!prev.validTo && j.validTo) {
      summaryLines.push(`Retired jar: ${j.title}`)
    } else if (prev.validTo && !j.validTo) {
      summaryLines.push(`Restored jar: ${j.title}`)
    } else if (
      prev.title !== j.title ||
      prev.icon !== j.icon ||
      prev.color !== j.color ||
      prev.defaultView !== j.defaultView ||
      prev.order !== j.order ||
      stableJson(prev.showWhen) !== stableJson(j.showWhen)
    ) {
      summaryLines.push(`Updated jar: ${j.title}`)
    }
  }

  // Trinkets
  for (const t of draft.trinkets) {
    const prev = origTrinkets.get(t.id)
    if (!prev) {
      summaryLines.push(`New trinket: ${t.title}`)
    } else if (!prev.validTo && t.validTo) {
      summaryLines.push(`Retired trinket: ${t.title}`)
    } else if (prev.validTo && !t.validTo) {
      summaryLines.push(`Restored trinket: ${t.title}`)
    } else if (
      prev.title !== t.title ||
      prev.jarId !== t.jarId ||
      prev.icon !== t.icon ||
      prev.color !== t.color ||
      prev.repeats !== t.repeats ||
      prev.gated !== t.gated ||
      prev.pinToCapture !== t.pinToCapture ||
      prev.order !== t.order ||
      stableJson(prev.label) !== stableJson(t.label) ||
      stableJson(prev.rating) !== stableJson(t.rating) ||
      stableJson(prev.children) !== stableJson(t.children) ||
      stableJson(prev.showWhen) !== stableJson(t.showWhen)
    ) {
      summaryLines.push(`Updated trinket: ${t.title}`)
    }
  }

  // Qubits
  for (const q of draft.qubits) {
    const prev = origQubits.get(q.id)
    if (!prev) {
      summaryLines.push(`New qubit: ${q.title} (${q.kind})`)
    } else if (!prev.validTo && q.validTo) {
      summaryLines.push(`Retired qubit: ${q.title}`)
    } else if (prev.validTo && !q.validTo) {
      summaryLines.push(`Restored qubit: ${q.title}`)
    } else {
      const conflict = checkQubitDraftCompatibility(prev, q)
      if (conflict) {
        meaningConflicts.push({ oldQubitId: prev.id, oldTitle: prev.title, reason: conflict })
        meaningChangeWarnings.push(`${q.title}: ${conflict}`)
      }
      if (
        prev.title !== q.title ||
        prev.trinketId !== q.trinketId ||
        prev.level !== q.level ||
        prev.inherit !== q.inherit ||
        prev.showInCalendar !== q.showInCalendar ||
        prev.showOnCycle !== q.showOnCycle ||
        prev.order !== q.order ||
        stableJson(prev.config) !== stableJson(q.config) ||
        stableJson(prev.showWhen) !== stableJson(q.showWhen)
      ) {
        summaryLines.push(`Updated qubit: ${q.title}`)
      }
    }
  }

  return {
    effectiveDate,
    hasChanges: summaryLines.length > 0 || meaningConflicts.length > 0,
    summaryLines,
    meaningChangeWarnings,
    meaningConflicts,
  }
}

export async function commitStudioDraft(
  original: StudioSnapshot,
  draft: StudioSnapshot,
  effectiveDate: string
): Promise<void> {
  const repo = new StudioRepository()
  const origJars = new Map(original.jars.map((j) => [j.id, j]))
  const origTrinkets = new Map(original.trinkets.map((t) => [t.id, t]))
  const origQubits = new Map(original.qubits.map((q) => [q.id, q]))

  // 1. Jars
  for (const j of draft.jars) {
    const prev = origJars.get(j.id)
    if (!prev) {
      await repo.createJar({
        id: j.id,
        title: j.title,
        icon: j.icon,
        color: j.color,
        order: j.order,
        defaultView: j.defaultView,
        showWhen: j.showWhen,
        validFrom: j.validFrom,
      })
      if (j.validTo) {
        await repo.retireJar(j.id, j.validTo)
      }
    } else {
      if (!prev.validTo && j.validTo) await repo.retireJar(j.id, j.validTo)
      if (prev.validTo && !j.validTo) await repo.restoreJar(j.id)
      if (
        prev.title !== j.title ||
        prev.icon !== j.icon ||
        prev.color !== j.color ||
        prev.order !== j.order ||
        prev.defaultView !== j.defaultView ||
        stableJson(prev.showWhen) !== stableJson(j.showWhen)
      ) {
        await repo.updateJar(j.id, {
          title: j.title,
          icon: j.icon,
          color: j.color,
          order: j.order,
          defaultView: j.defaultView,
          showWhen: j.showWhen,
        })
      }
    }
  }

  // 2. Trinkets
  for (const t of draft.trinkets) {
    const prev = origTrinkets.get(t.id)
    if (!prev) {
      await repo.createTrinket({
        id: t.id,
        jarId: t.jarId,
        title: t.title,
        icon: t.icon,
        color: t.color,
        order: t.order,
        repeats: t.repeats,
        gated: t.gated,
        pinToCapture: t.pinToCapture,
        label: t.label,
        rating: t.rating,
        children: t.children,
        showWhen: t.showWhen,
        validFrom: t.validFrom,
      })
      if (t.validTo) {
        await repo.retireTrinket(t.id, t.validTo)
      }
    } else {
      if (!prev.validTo && t.validTo) await repo.retireTrinket(t.id, t.validTo)
      if (prev.validTo && !t.validTo) await repo.restoreTrinket(t.id)
      if (
        prev.jarId !== t.jarId ||
        prev.title !== t.title ||
        prev.icon !== t.icon ||
        prev.color !== t.color ||
        prev.order !== t.order ||
        prev.repeats !== t.repeats ||
        prev.gated !== t.gated ||
        prev.pinToCapture !== t.pinToCapture ||
        stableJson(prev.label) !== stableJson(t.label) ||
        stableJson(prev.rating) !== stableJson(t.rating) ||
        stableJson(prev.children) !== stableJson(t.children) ||
        stableJson(prev.showWhen) !== stableJson(t.showWhen)
      ) {
        await repo.updateTrinket(t.id, {
          jarId: t.jarId,
          title: t.title,
          icon: t.icon,
          color: t.color,
          order: t.order,
          repeats: t.repeats,
          gated: t.gated,
          pinToCapture: t.pinToCapture,
          label: t.label,
          rating: t.rating,
          children: t.children,
          showWhen: t.showWhen,
        })
      }
    }
  }

  // 3. Qubits
  for (const q of draft.qubits) {
    const prev = origQubits.get(q.id)
    if (!prev) {
      await repo.createQubit({
        id: q.id,
        trinketId: q.trinketId,
        kind: q.kind,
        title: q.title,
        order: q.order,
        level: q.level,
        config: q.config,
        inherit: q.inherit,
        showInCalendar: q.showInCalendar,
        showOnCycle: q.showOnCycle,
        showWhen: q.showWhen,
        validFrom: q.validFrom,
      })
      if (q.validTo) {
        await repo.retireQubit(q.id, q.validTo)
      }
    } else {
      if (!prev.validTo && q.validTo) await repo.retireQubit(q.id, q.validTo)
      if (prev.validTo && !q.validTo) await repo.restoreQubit(q.id)

      const conflict = checkQubitDraftCompatibility(prev, q)
      if (conflict) {
        await repo.retireAndCreateNewQubit(
          q.id,
          {
            kind: q.kind,
            title: q.title,
            level: q.level,
            config: q.config,
            inherit: q.inherit,
            showInCalendar: q.showInCalendar,
            showOnCycle: q.showOnCycle,
            showWhen: q.showWhen,
          },
          effectiveDate
        )
      } else if (
        prev.trinketId !== q.trinketId ||
        prev.title !== q.title ||
        prev.order !== q.order ||
        prev.level !== q.level ||
        prev.inherit !== q.inherit ||
        prev.showInCalendar !== q.showInCalendar ||
        prev.showOnCycle !== q.showOnCycle ||
        stableJson(prev.config) !== stableJson(q.config) ||
        stableJson(prev.showWhen) !== stableJson(q.showWhen)
      ) {
        await repo.updateQubit(q.id, {
          title: q.title,
          level: q.level,
          config: q.config,
          inherit: q.inherit,
          showInCalendar: q.showInCalendar,
          showOnCycle: q.showOnCycle,
          showWhen: q.showWhen,
          order: q.order,
        })
      }
    }
  }
}
