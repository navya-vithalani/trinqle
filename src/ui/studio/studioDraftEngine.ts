import {
  DEFAULT_TRINKET_SHAPE,
  type ChoiceGroupMeta,
  type Jar,
  type LibraryQubitConfig,
  MediaQubitConfig,
  NumberQubitConfig,
  Qubit,
  ScaleQubitConfig,
  ShowWhenRule,
  TimeQubitConfig,
  Trinket,
} from '../../data/types'
import { findChoiceTitleValidationError, getChoiceMeta } from '../../core/choiceGroup'
import { describeShowWhenRule } from '../../core/showWhen'
import { AnswerRepository, scheduleFullFactsRebuild, scheduleFullSearchIndexRebuild, StudioRepository } from '../../data/repositories'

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
  jarLayoutWarnings?: string[]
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
    return `kind changed from "${original.kind}" to "${candidate.kind}"`
  }
  if (original.kind === 'library') {
    const oldLib = (original.config as Partial<LibraryQubitConfig>).libraryId
    const newLib = (candidate.config as Partial<LibraryQubitConfig>).libraryId
    if (oldLib !== newLib) {
      return 'library switched on existing qubit'
    }
  }
  if (original.kind === 'number') {
    const oldUnit = ((original.config as Partial<NumberQubitConfig>).unit ?? '').trim()
    const newUnit = ((candidate.config as Partial<NumberQubitConfig>).unit ?? '').trim()
    if (oldUnit !== newUnit) {
      return `unit changed from "${oldUnit || 'none'}" to "${newUnit || 'none'}"`
    }
  }
  return null
}

function stableJson(val: unknown): string {
  return JSON.stringify(val ?? null)
}

function describeRule(rule?: ShowWhenRule): string {
  return rule ? describeShowWhenRule(rule) : 'Always shown'
}

export function computeStudioDiff(
  original: StudioSnapshot,
  draft: StudioSnapshot,
  effectiveDate: string
): StudioDiffResult {
  const summaryLines: string[] = []
  const meaningChangeWarnings: string[] = []
  const jarLayoutWarnings: string[] = []
  const meaningConflicts: Array<{ oldQubitId: string; oldTitle: string; reason: string }> = []

  const origJars = new Map(original.jars.map((j) => [j.id, j]))
  const origTrinkets = new Map(original.trinkets.map((t) => [t.id, t]))
  const origQubits = new Map(original.qubits.map((q) => [q.id, q]))
  const jarNames = new Map(draft.jars.map((j) => [j.id, j.title]))
  const trinketNames = new Map(draft.trinkets.map((t) => [t.id, t.title]))

  // 1. Jars (detailed field changes)
  for (const j of draft.jars) {
    const prev = origJars.get(j.id)
    if (!prev) {
      if (!j.validTo) {
        summaryLines.push(
          `Added jar "${j.title}" (${j.icon}, ${j.color}, ${j.layout === 'form' ? 'Check-in' : 'Moments'})`
        )
      }
      continue
    }
    if (!prev.validTo && j.validTo) {
      summaryLines.push(`Retired jar "${prev.title}"`)
      continue
    }
    if (prev.validTo && !j.validTo) {
      summaryLines.push(`Restored jar "${j.title}"`)
      continue
    }

    const details: string[] = []
    if (prev.title !== j.title) details.push(`renamed "${prev.title}" -> "${j.title}"`)
    if ((prev.description ?? '') !== (j.description ?? '')) details.push('description updated')
    if (prev.icon !== j.icon) details.push(`icon ${prev.icon} -> ${j.icon}`)
    if (prev.color !== j.color) details.push(`color ${prev.color} -> ${j.color}`)
    if (prev.layout !== j.layout) {
      details.push(`type ${prev.layout === 'form' ? 'Check-in' : 'Moments'} -> ${j.layout === 'form' ? 'Check-in' : 'Moments'}`)
      jarLayoutWarnings.push(
        j.layout === 'form'
          ? `Jar "${j.title}": Switching Moments -> Check-in clears quick-capture pins, removes trinkets from Add inside, and discards unsaved form drafts (saved entries stay untouched).`
          : `Jar "${j.title}": Switching Check-in -> Moments discards unsaved form drafts for this jar (saved entries stay untouched).`
      )
    }
    if (prev.order !== j.order) details.push(`position #${prev.order} -> #${j.order}`)
    if (stableJson(prev.showWhen) !== stableJson(j.showWhen)) {
      details.push(`show-when "${describeRule(prev.showWhen)}" -> "${describeRule(j.showWhen)}"`)
    }

    if (details.length > 0) {
      summaryLines.push(`Jar "${j.title}": ${details.join(', ')}`)
    }
  }

  // 2. Trinkets (detailed field changes)
  for (const t of draft.trinkets) {
    const prev = origTrinkets.get(t.id)
    if (!prev) {
      if (!t.validTo) {
        summaryLines.push(
          `Added trinket "${t.title}" in ${jarNames.get(t.jarId) ?? 'jar'}`
        )
      }
      continue
    }
    if (!prev.validTo && t.validTo) {
      summaryLines.push(`Retired trinket "${prev.title}"`)
      continue
    }
    if (prev.validTo && !t.validTo) {
      summaryLines.push(`Restored trinket "${t.title}"`)
      continue
    }

    const details: string[] = []
    if (prev.title !== t.title) details.push(`renamed "${prev.title}" -> "${t.title}"`)
    if (prev.jarId !== t.jarId) {
      details.push(
        `moved jar "${jarNames.get(prev.jarId) ?? 'previous'}" -> "${jarNames.get(t.jarId) ?? 'new'}"`
      )
    }
    if ((prev.icon ?? '') !== (t.icon ?? '')) {
      details.push(`icon ${prev.icon ?? 'default'} -> ${t.icon ?? 'default'}`)
    }
    if ((prev.shape ?? DEFAULT_TRINKET_SHAPE) !== (t.shape ?? DEFAULT_TRINKET_SHAPE)) {
      details.push(`shape ${prev.shape ?? DEFAULT_TRINKET_SHAPE} -> ${t.shape ?? DEFAULT_TRINKET_SHAPE}`)
    }
    if (prev.repeats !== t.repeats) details.push(t.repeats ? 'repeats enabled' : 'repeats disabled')
    if (Boolean(prev.pinToCapture) !== Boolean(t.pinToCapture)) {
      details.push(t.pinToCapture ? 'pinned to quick capture' : 'unpinned from quick capture')
    }
    if (Boolean(prev.suggestOnTag) !== Boolean(t.suggestOnTag)) {
      details.push(t.suggestOnTag ? 'tag shortcut suggestions on' : 'tag shortcut suggestions off')
    }
    if ((prev.tagLabel !== false) !== (t.tagLabel !== false)) {
      details.push(t.tagLabel !== false ? 'label tagging on' : 'label tagging off')
    }
    if (stableJson(prev.label) !== stableJson(t.label)) {
      details.push(`entry label -> ${t.label.mode}`)
    }
    if (stableJson(prev.rating) !== stableJson(t.rating)) {
      details.push(
        `rating -> ${t.rating.mode === 'scale' ? t.rating.display : 'none'}`
      )
    }
    if (stableJson(prev.children) !== stableJson(t.children)) {
      details.push(`allowed sub-entries updated (${t.children.length})`)
    }
    if (prev.order !== t.order) details.push(`position #${prev.order} -> #${t.order}`)
    if (stableJson(prev.showWhen) !== stableJson(t.showWhen)) {
      details.push(`show-when "${describeRule(prev.showWhen)}" -> "${describeRule(t.showWhen)}"`)
    }

    if (details.length > 0) {
      summaryLines.push(`Trinket "${t.title}": ${details.join(', ')}`)
    }
  }

  // 3. Qubits & Choice groups (A4: one group-level summary line per choice group)
  const seenDraftGroups = new Set<string>()
  const origGroupMembers = new Map<string, Qubit[]>()
  for (const q of original.qubits) {
    const meta = getChoiceMeta(q)
    if (meta && !q.validTo && !q.deletedAt) {
      origGroupMembers.set(meta.groupId, [...(origGroupMembers.get(meta.groupId) ?? []), q])
    }
  }
  const draftGroupMembers = new Map<string, Qubit[]>()
  for (const q of draft.qubits) {
    const meta = getChoiceMeta(q)
    if (meta && !q.deletedAt) {
      draftGroupMembers.set(meta.groupId, [...(draftGroupMembers.get(meta.groupId) ?? []), q])
    }
  }

  for (const q of draft.qubits) {
    const choiceMeta = getChoiceMeta(q)
    if (choiceMeta) {
      if (seenDraftGroups.has(choiceMeta.groupId)) continue
      seenDraftGroups.add(choiceMeta.groupId)

      const prevMembers = origGroupMembers.get(choiceMeta.groupId) ?? []
      const curAll = draftGroupMembers.get(choiceMeta.groupId) ?? []
      const curLive = curAll.filter((m) => !m.validTo)

      if (prevMembers.length === 0) {
        if (curLive.length > 0) {
          summaryLines.push(
            `Added choice "${choiceMeta.groupTitle}" in ${trinketNames.get(q.trinketId) ?? 'trinket'} (${choiceMeta.mode === 'single' ? 'pick one' : 'pick several'}, ${curLive.length} options)`
          )
        }
        continue
      }

      if (curLive.length === 0) {
        const prevMeta = getChoiceMeta(prevMembers[0])
        summaryLines.push(`Retired choice "${prevMeta?.groupTitle ?? choiceMeta.groupTitle}"`)
        continue
      }

      const prevMeta: ChoiceGroupMeta | undefined = getChoiceMeta(prevMembers[0])
      const prevTitles = [...prevMembers].sort((a, b) => a.order - b.order).map((m) => m.title)
      const curTitles = [...curLive].sort((a, b) => a.order - b.order).map((m) => m.title)
      const details: string[] = []
      if (prevMeta && prevMeta.groupTitle !== choiceMeta.groupTitle) {
        details.push(`renamed "${prevMeta.groupTitle}" -> "${choiceMeta.groupTitle}"`)
      }
      if (prevMeta && prevMeta.mode !== choiceMeta.mode) {
        details.push(`mode ${prevMeta.mode} -> ${choiceMeta.mode}`)
      }
      if (prevMembers[0].level !== curLive[0].level) {
        details.push(`level ${prevMembers[0].level} -> ${curLive[0].level}`)
      }
      if (stableJson(prevTitles) !== stableJson(curTitles)) {
        details.push(`options [${prevTitles.join(', ')}] -> [${curTitles.join(', ')}]`)
      }
      const prevMinOrder = Math.min(...prevMembers.map((m) => m.order))
      const curMinOrder = Math.min(...curLive.map((m) => m.order))
      if (prevMinOrder !== curMinOrder) {
        details.push(`position #${prevMinOrder} -> #${curMinOrder}`)
      }
      if (stableJson(prevMembers[0].showWhen) !== stableJson(curLive[0].showWhen)) {
        details.push(
          `show-when "${describeRule(prevMembers[0].showWhen)}" -> "${describeRule(curLive[0].showWhen)}"`
        )
      }
      if (details.length > 0) {
        summaryLines.push(`Choice "${choiceMeta.groupTitle}": ${details.join(', ')}`)
      }
      continue
    }

    const prev = origQubits.get(q.id)
    if (!prev) {
      if (!q.validTo) {
        summaryLines.push(
          `Added qubit "${q.title}" (${q.kind}) to ${trinketNames.get(q.trinketId) ?? 'trinket'}`
        )
      }
      continue
    }
    if (!prev.validTo && q.validTo) {
      summaryLines.push(`Retired qubit "${prev.title}"`)
      continue
    }
    if (prev.validTo && !q.validTo) {
      summaryLines.push(`Restored qubit "${q.title}"`)
      continue
    }

    const conflict = checkQubitDraftCompatibility(prev, q)
    if (conflict) {
      meaningConflicts.push({ oldQubitId: prev.id, oldTitle: prev.title, reason: conflict })
      meaningChangeWarnings.push(
        `Retire "${prev.title}" and create new "${q.title}" (${q.kind}): ${conflict}. Historical answers remain untouched.`
      )
      continue
    }

    const details: string[] = []
    if (prev.title !== q.title) details.push(`renamed "${prev.title}" -> "${q.title}"`)
    if (prev.level !== q.level) details.push(`level ${prev.level} -> ${q.level}`)
    if (prev.inherit !== q.inherit) {
      details.push(q.inherit ? 'inherit on' : 'inherit off')
    }
    if (Boolean(prev.showInCalendar) !== Boolean(q.showInCalendar)) {
      details.push(q.showInCalendar ? 'show in calendar on' : 'show in calendar off')
    }
    if (Boolean(prev.showOnCycle) !== Boolean(q.showOnCycle)) {
      details.push(q.showOnCycle ? 'show on cycle on' : 'show on cycle off')
    }
    if (prev.order !== q.order) details.push(`position #${prev.order} -> #${q.order}`)

    if (stableJson(prev.config) !== stableJson(q.config)) {
      if (q.kind === 'scale') {
        const oldD = (prev.config as Partial<ScaleQubitConfig>).display ?? 'slider'
        const newD = (q.config as Partial<ScaleQubitConfig>).display ?? 'slider'
        details.push(oldD !== newD ? `display ${oldD} -> ${newD}` : 'scale settings updated')
      } else if (q.kind === 'time') {
        const oldT = prev.config as Partial<TimeQubitConfig>
        const newT = q.config as Partial<TimeQubitConfig>
        if ((oldT.anchor ?? 'endsOnDay') !== (newT.anchor ?? 'endsOnDay')) {
          details.push(`anchor ${oldT.anchor ?? 'endsOnDay'} -> ${newT.anchor ?? 'endsOnDay'}`)
        } else {
          details.push('time settings updated')
        }
      } else if (q.kind === 'media') {
        const oldM = (prev.config as Partial<MediaQubitConfig>).allows ?? 'both'
        const newM = (q.config as Partial<MediaQubitConfig>).allows ?? 'both'
        if (oldM !== newM) details.push(`allows ${oldM} -> ${newM}`)
      } else {
        details.push('settings updated')
      }
    }

    if (stableJson(prev.showWhen) !== stableJson(q.showWhen)) {
      details.push(`show-when "${describeRule(prev.showWhen)}" -> "${describeRule(q.showWhen)}"`)
    }

    if (details.length > 0) {
      summaryLines.push(`Qubit "${q.title}": ${details.join(', ')}`)
    }
  }

  return {
    effectiveDate,
    hasChanges: summaryLines.length > 0 || meaningConflicts.length > 0 || jarLayoutWarnings.length > 0,
    summaryLines,
    meaningChangeWarnings,
    jarLayoutWarnings,
    meaningConflicts,
  }
}

export async function commitStudioDraft(
  original: StudioSnapshot,
  draft: StudioSnapshot,
  effectiveDate: string
): Promise<void> {
  const choiceIssue = findChoiceTitleValidationError(draft.qubits)
  if (choiceIssue) {
    throw new Error(choiceIssue.message)
  }
  const repo = new StudioRepository()
  const ansRepo = new AnswerRepository()
  const origJars = new Map(original.jars.map((j) => [j.id, j]))
  const origTrinkets = new Map(original.trinkets.map((t) => [t.id, t]))
  const origQubits = new Map(original.qubits.map((q) => [q.id, q]))
  const draftCheckInJarIds = new Set(
    draft.jars.filter((j) => j.layout === 'form').map((j) => j.id)
  )
  const draftCheckInTrinketIds = new Set(
    draft.trinkets.filter((t) => draftCheckInJarIds.has(t.jarId)).map((t) => t.id)
  )

  // 1. Jars
  for (const j of draft.jars) {
    const prev = origJars.get(j.id)
    if (!prev) {
      if (j.validTo) continue
      await repo.createJar({
        id: j.id,
        title: j.title,
        description: j.description,
        icon: j.icon,
        color: j.color,
        order: j.order,
        layout: j.layout,
        showWhen: j.showWhen,
        validFrom: j.validFrom,
      })
    } else {
      if (!prev.validTo && j.validTo) {
        await repo.retireJar(j.id, j.validTo)
        continue
      }
      if (prev.validTo && !j.validTo) await repo.restoreJar(j.id)
      if (
        prev.title !== j.title ||
        (prev.description ?? '') !== (j.description ?? '') ||
        prev.icon !== j.icon ||
        prev.color !== j.color ||
        prev.order !== j.order ||
        prev.layout !== j.layout ||
        stableJson(prev.showWhen) !== stableJson(j.showWhen)
      ) {
        await repo.updateJar(j.id, {
          title: j.title,
          description: j.description,
          icon: j.icon,
          color: j.color,
          order: j.order,
          layout: j.layout,
          showWhen: j.showWhen,
        })
      }
    }
  }

  // 2. Trinkets (enforce Check-in invariants)
  for (const t of draft.trinkets) {
    const isCheckIn = draftCheckInJarIds.has(t.jarId)
    const sanitizedPin = isCheckIn ? false : t.pinToCapture
    const sanitizedChildren = t.children.filter((cid) => !draftCheckInTrinketIds.has(cid))
    const prev = origTrinkets.get(t.id)
    if (!prev) {
      if (t.validTo) continue
      await repo.createTrinket({
        id: t.id,
        jarId: t.jarId,
        title: t.title,
        icon: t.icon,
        shape: t.shape ?? DEFAULT_TRINKET_SHAPE,
        order: t.order,
        repeats: t.repeats,
        pinToCapture: sanitizedPin,
        label: t.label,
        rating: t.rating,
        children: sanitizedChildren,
        suggestOnTag: t.suggestOnTag,
        tagLabel: t.tagLabel,
        showWhen: t.showWhen,
        validFrom: t.validFrom,
      })
    } else {
      if (!prev.validTo && t.validTo) {
        await repo.retireTrinket(t.id, t.validTo)
        continue
      }
      if (prev.validTo && !t.validTo) await repo.restoreTrinket(t.id)
      if (
        prev.jarId !== t.jarId ||
        prev.title !== t.title ||
        prev.icon !== t.icon ||
        (prev.shape ?? DEFAULT_TRINKET_SHAPE) !== (t.shape ?? DEFAULT_TRINKET_SHAPE) ||
        prev.order !== t.order ||
        prev.repeats !== t.repeats ||
        Boolean(prev.pinToCapture) !== Boolean(sanitizedPin) ||
        Boolean(prev.suggestOnTag) !== Boolean(t.suggestOnTag) ||
        (prev.tagLabel !== false) !== (t.tagLabel !== false) ||
        stableJson(prev.label) !== stableJson(t.label) ||
        stableJson(prev.rating) !== stableJson(t.rating) ||
        stableJson(prev.children) !== stableJson(sanitizedChildren) ||
        stableJson(prev.showWhen) !== stableJson(t.showWhen)
      ) {
        await repo.updateTrinket(t.id, {
          jarId: t.jarId,
          title: t.title,
          icon: t.icon,
          shape: t.shape ?? DEFAULT_TRINKET_SHAPE,
          order: t.order,
          repeats: t.repeats,
          pinToCapture: sanitizedPin,
          label: t.label,
          rating: t.rating,
          children: sanitizedChildren,
          suggestOnTag: t.suggestOnTag,
          tagLabel: t.tagLabel,
          showWhen: t.showWhen,
        })
      }
    }
  }

  // 3. Qubits (replace meaning-conflicting ones first, then clean dependent showWhen rules)
  const replacedOldQubitIds = new Set<string>()
  const siblingUpdates: Qubit[] = []

  for (const q of draft.qubits) {
    const prev = origQubits.get(q.id)
    if (!prev) {
      if (q.validTo) continue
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
    } else {
      if (!prev.validTo && q.validTo) {
        if (getChoiceMeta(q)) {
          const existingAnswers = await ansRepo.getAnswersForQubit(q.id)
          if (existingAnswers.length === 0) {
            await repo.softDeleteQubit(q.id)
          } else {
            await repo.retireQubit(q.id, q.validTo)
          }
        } else {
          await repo.retireQubit(q.id, q.validTo)
        }
        continue
      }
      if (prev.validTo && !q.validTo) await repo.restoreQubit(q.id)

      const conflict = checkQubitDraftCompatibility(prev, q)
      if (conflict) {
        replacedOldQubitIds.add(q.id)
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
      } else {
        siblingUpdates.push(q)
      }
    }
  }

  for (const q of siblingUpdates) {
    const prev = origQubits.get(q.id)!
    let nextShowWhen = q.showWhen
    if (nextShowWhen?.answer && replacedOldQubitIds.has(nextShowWhen.answer.qubitId)) {
      const rest: ShowWhenRule = { ...nextShowWhen }
      delete rest.answer
      nextShowWhen = Object.keys(rest).length > 0 ? rest : undefined
    }
    if (
      prev.title !== q.title ||
      prev.order !== q.order ||
      prev.level !== q.level ||
      prev.inherit !== q.inherit ||
      Boolean(prev.showInCalendar) !== Boolean(q.showInCalendar) ||
      Boolean(prev.showOnCycle) !== Boolean(q.showOnCycle) ||
      stableJson(prev.config) !== stableJson(q.config) ||
      stableJson(prev.showWhen) !== stableJson(nextShowWhen)
    ) {
      await repo.updateQubit(q.id, {
        title: q.title,
        level: q.level,
        config: q.config,
        inherit: q.inherit,
        showInCalendar: q.showInCalendar,
        showOnCycle: q.showOnCycle,
        showWhen: nextShowWhen,
        order: q.order,
      })
    }
  }
  scheduleFullFactsRebuild()
  scheduleFullSearchIndexRebuild()
}
