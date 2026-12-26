import {
  DEFAULT_TRINKET_SHAPE,
  getYesNoUnansweredMode,
  type ChoiceGroupMeta,
  type Item,
  type Jar,
  type Library,
  type LibraryQubitConfig,
  MediaQubitConfig,
  NumberQubitConfig,
  Qubit,
  ScaleQubitConfig,
  ShowWhenRule,
  TimeQubitConfig,
  Trinket,
  type YesNoQubitConfig,
} from '../../data/types'
import { findChoiceTitleValidationError, getChoiceMeta } from '../../core/choiceGroup'
import { describeShowWhenRule } from '../../core/showWhen'
import {
  AnswerRepository,
  LibraryRepository,
  scheduleFullFactsRebuild,
  scheduleFullSearchIndexRebuild,
  StudioRepository,
} from '../../data/repositories'

export interface StagedItemMerge {
  id: string
  libraryId: string
  sourceItemId: string
  targetItemId: string
}

export interface StudioSnapshot {
  jars: Jar[]
  trinkets: Trinket[]
  qubits: Qubit[]
  libraries?: Library[]
  items?: Item[]
  stagedMerges?: StagedItemMerge[]
}

export interface StudioDiffResult {
  effectiveDate: string
  hasChanges: boolean
  summaryLines: string[]
  meaningChangeWarnings: string[]
  jarLayoutWarnings?: string[]
  validationErrors?: string[]
  meaningConflicts: Array<{ oldQubitId: string; oldTitle: string; reason: string }>
}

export function cloneStudioSnapshot(snapshot: StudioSnapshot): StudioSnapshot {
  return JSON.parse(
    JSON.stringify({
      jars: snapshot.jars,
      trinkets: snapshot.trinkets,
      qubits: snapshot.qubits,
      ...(snapshot.libraries ? { libraries: snapshot.libraries } : {}),
      ...(snapshot.items ? { items: snapshot.items } : {}),
      ...(snapshot.stagedMerges ? { stagedMerges: snapshot.stagedMerges } : {}),
    })
  ) as StudioSnapshot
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
  const validationErrors: string[] = []
  const meaningConflicts: Array<{ oldQubitId: string; oldTitle: string; reason: string }> = []

  const origJars = new Map(original.jars.map((j) => [j.id, j]))
  const origTrinkets = new Map(original.trinkets.map((t) => [t.id, t]))
  const origQubits = new Map(original.qubits.map((q) => [q.id, q]))
  const origLibs = new Map((original.libraries ?? []).map((l) => [l.id, l]))
  const origItems = new Map((original.items ?? []).map((i) => [i.id, i]))
  const jarNames = new Map(draft.jars.map((j) => [j.id, j.title]))
  const trinketNames = new Map(draft.trinkets.map((t) => [t.id, t.title]))
  const libNames = new Map((draft.libraries ?? []).map((l) => [l.id, l.name]))
  const itemNames = new Map((draft.items ?? []).map((i) => [i.id, i.name]))

  const choiceIssue = findChoiceTitleValidationError(
    draft.qubits.filter((q) => !q.validTo && !q.deletedAt)
  )
  if (choiceIssue) {
    validationErrors.push(choiceIssue.message)
  }
  for (const t of draft.trinkets) {
    if (t.validTo || t.deletedAt) continue
    if (t.label.mode === 'library' && !t.label.libraryId) {
      validationErrors.push(`Trinket "${t.title}" has Library label selected without a library.`)
    }
  }
  for (const q of draft.qubits) {
    if (q.validTo || q.deletedAt) continue
    if (q.kind === 'library' && !(q.config as Partial<LibraryQubitConfig>).libraryId) {
      validationErrors.push(`Qubit "${q.title}" requires a library to be selected.`)
    }
  }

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
      const prevUnans = getYesNoUnansweredMode(prevMembers[0].config as Partial<YesNoQubitConfig>)
      const curUnans = getYesNoUnansweredMode(curLive[0].config as Partial<YesNoQubitConfig>)
      if (prevUnans !== curUnans) {
        details.push(`saved-day default ${prevUnans} -> ${curUnans}`)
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
      for (const sib of draft.qubits) {
        if (sib.validTo || sib.deletedAt || sib.id === q.id) continue
        if (sib.showWhen?.answer?.qubitId === prev.id) {
          meaningChangeWarnings.push(
            prev.kind === q.kind
              ? `Dependent condition on "${sib.title}" will be remapped to the new "${q.title}".`
              : `Dependent condition on "${sib.title}" will be cleared because "${prev.title}" changed kind.`
          )
        }
      }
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

  // 4. Staged Libraries & Items
  for (const lib of draft.libraries ?? []) {
    if (lib.deletedAt) continue
    const prev = origLibs.get(lib.id)
    if (!prev) {
      if (!lib.retired) summaryLines.push(`Added library "${lib.name}" (${lib.color}, ${lib.underline})`)
      continue
    }
    if (!prev.retired && lib.retired) {
      summaryLines.push(`Retired library "${prev.name}"`)
      continue
    }
    if (prev.retired && !lib.retired) {
      summaryLines.push(`Restored library "${lib.name}"`)
      continue
    }
    const details: string[] = []
    if (prev.name !== lib.name) details.push(`renamed "${prev.name}" -> "${lib.name}"`)
    if (prev.color !== lib.color) details.push(`color ${prev.color} -> ${lib.color}`)
    if (prev.underline !== lib.underline) details.push(`underline ${prev.underline} -> ${lib.underline}`)
    if (Boolean(prev.autoTag) !== Boolean(lib.autoTag)) {
      details.push(lib.autoTag ? 'auto-tag on' : 'auto-tag off')
    }
    if ((prev.sinceOnEntryCreate !== false) !== (lib.sinceOnEntryCreate !== false)) {
      details.push('entry-since preference updated')
    }
    if ((prev.sinceOnManagerCreate !== false) !== (lib.sinceOnManagerCreate !== false)) {
      details.push('manager-since preference updated')
    }
    if (details.length > 0) {
      summaryLines.push(`Library "${lib.name}": ${details.join(', ')}`)
    }
  }

  const mergedSourceIds = new Set((draft.stagedMerges ?? []).map((m) => m.sourceItemId))
  for (const m of draft.stagedMerges ?? []) {
    summaryLines.push(
      `Merged item "${itemNames.get(m.sourceItemId) ?? m.sourceItemId}" into "${
        itemNames.get(m.targetItemId) ?? m.targetItemId
      }"`
    )
  }

  for (const it of draft.items ?? []) {
    if (it.deletedAt || mergedSourceIds.has(it.id)) continue
    const prev = origItems.get(it.id)
    const libName = libNames.get(it.libraryId) ?? 'library'
    if (!prev) {
      if (!it.retired) summaryLines.push(`Added item "${it.name}" to ${libName}`)
      continue
    }
    if (!prev.retired && it.retired) {
      summaryLines.push(`Retired item "${prev.name}" in ${libName}`)
      continue
    }
    if (prev.retired && !it.retired) {
      summaryLines.push(`Restored item "${it.name}" in ${libName}`)
      continue
    }
    const details: string[] = []
    if (prev.name !== it.name) details.push(`renamed "${prev.name}" -> "${it.name}"`)
    if (stableJson(prev.aliases) !== stableJson(it.aliases)) details.push('aliases updated')
    if ((prev.since ?? '') !== (it.since ?? '')) details.push('since date updated')
    if (details.length > 0) {
      summaryLines.push(`Item "${it.name}" (${libName}): ${details.join(', ')}`)
    }
  }

  return {
    effectiveDate,
    hasChanges: summaryLines.length > 0 || meaningConflicts.length > 0 || jarLayoutWarnings.length > 0,
    summaryLines,
    meaningChangeWarnings,
    jarLayoutWarnings,
    validationErrors,
    meaningConflicts,
  }
}

export async function commitStudioDraft(
  original: StudioSnapshot,
  draft: StudioSnapshot,
  effectiveDate: string
): Promise<void> {
  const activeQubits = draft.qubits.filter((q) => !q.validTo && !q.deletedAt)
  const choiceIssue = findChoiceTitleValidationError(activeQubits)
  if (choiceIssue) {
    throw new Error(choiceIssue.message)
  }
  for (const t of draft.trinkets) {
    if (!t.validTo && !t.deletedAt && t.label.mode === 'library' && !t.label.libraryId) {
      throw new Error(`Trinket "${t.title}" requires a label library before saving.`)
    }
  }
  for (const q of activeQubits) {
    if (q.kind === 'library' && !(q.config as Partial<LibraryQubitConfig>).libraryId) {
      throw new Error(`Qubit "${q.title}" requires a library before saving.`)
    }
  }

  const repo = new StudioRepository()
  const libRepo = new LibraryRepository()
  const ansRepo = new AnswerRepository()

  await repo.runAtomicTransaction(async () => {
    const origLibs = new Map((original.libraries ?? []).map((l) => [l.id, l]))
    const origItems = new Map((original.items ?? []).map((i) => [i.id, i]))
    const mergedSourceIds = new Set((draft.stagedMerges ?? []).map((m) => m.sourceItemId))

    for (const lib of draft.libraries ?? []) {
      if (lib.deletedAt) continue
      const prev = origLibs.get(lib.id)
      if (!prev) {
        if (lib.retired) continue
        await libRepo.createLibrary({
          id: lib.id,
          name: lib.name,
          color: lib.color,
          underline: lib.underline,
          autoTag: lib.autoTag,
          sinceOnEntryCreate: lib.sinceOnEntryCreate,
          sinceOnManagerCreate: lib.sinceOnManagerCreate,
        })
      } else {
        if (!prev.retired && lib.retired) {
          await libRepo.retireLibrary(lib.id)
        } else if (prev.retired && !lib.retired) {
          await libRepo.restoreLibrary(lib.id)
        }
        if (
          prev.name !== lib.name ||
          prev.color !== lib.color ||
          prev.underline !== lib.underline ||
          Boolean(prev.autoTag) !== Boolean(lib.autoTag) ||
          (prev.sinceOnEntryCreate !== false) !== (lib.sinceOnEntryCreate !== false) ||
          (prev.sinceOnManagerCreate !== false) !== (lib.sinceOnManagerCreate !== false)
        ) {
          await libRepo.updateLibrary(lib.id, {
            name: lib.name,
            color: lib.color,
            underline: lib.underline,
            autoTag: lib.autoTag,
            sinceOnEntryCreate: lib.sinceOnEntryCreate,
            sinceOnManagerCreate: lib.sinceOnManagerCreate,
          })
        }
      }
    }

    for (const it of draft.items ?? []) {
      if (it.deletedAt) continue
      const prev = origItems.get(it.id)
      if (!prev && !it.retired && !mergedSourceIds.has(it.id)) {
        await libRepo.createItem(it.libraryId, it.name, {
          id: it.id,
          aliases: it.aliases,
          since: it.since,
        })
      }
    }

    for (const m of draft.stagedMerges ?? []) {
      await libRepo.mergeItems(m.libraryId, m.sourceItemId, m.targetItemId)
    }

    for (const it of draft.items ?? []) {
      if (it.deletedAt || mergedSourceIds.has(it.id)) continue
      const prev = origItems.get(it.id)
      if (!prev) continue
      if (!prev.retired && it.retired) {
        await libRepo.retireItem(it.id)
      } else if (prev.retired && !it.retired) {
        await libRepo.restoreItem(it.id)
      }
      if (prev.name !== it.name) {
        await libRepo.renameItem(it.id, it.name)
      }
      if (stableJson(prev.aliases) !== stableJson(it.aliases)) {
        await libRepo.updateItemAliases(it.id, it.aliases)
      }
      if ((prev.since ?? '') !== (it.since ?? '')) {
        await libRepo.updateItemSince(it.id, it.since ?? null)
      }
    }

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
          validFrom: effectiveDate,
        })
      } else {
        if (!prev.validTo && j.validTo) {
          await repo.retireJar(j.id, effectiveDate)
          continue
        }
        if (prev.validTo && !j.validTo) await repo.restoreJar(j.id, effectiveDate)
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
      const sanitizedChildren = t.children.filter(
        (cid) => !draftCheckInTrinketIds.has(cid) && cid !== t.id
      )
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
          validFrom: effectiveDate,
        })
      } else {
        if (!prev.validTo && t.validTo) {
          await repo.retireTrinket(t.id, effectiveDate)
          continue
        }
        if (prev.validTo && !t.validTo) await repo.restoreTrinket(t.id, effectiveDate)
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

    // 3. Qubits (replace meaning-conflicting ones first, then remap/clean dependent showWhen rules)
    const replacedOldToNew = new Map<string, { newId: string; kindChanged: boolean }>()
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
          validFrom: effectiveDate,
        })
      } else {
        if (!prev.validTo && q.validTo) {
          if (getChoiceMeta(q)) {
            const existingAnswers = await ansRepo.getAnswersForQubit(q.id)
            if (existingAnswers.length === 0) {
              await repo.softDeleteQubit(q.id)
            } else {
              await repo.retireQubit(q.id, effectiveDate)
            }
          } else {
            await repo.retireQubit(q.id, effectiveDate)
          }
          continue
        }
        if (prev.validTo && !q.validTo) await repo.restoreQubit(q.id, effectiveDate)

        const conflict = checkQubitDraftCompatibility(prev, q)
        if (conflict) {
          const { created } = await repo.retireAndCreateNewQubit(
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
          replacedOldToNew.set(q.id, {
            newId: created.id,
            kindChanged: prev.kind !== q.kind,
          })
        } else {
          siblingUpdates.push(q)
        }
      }
    }

    for (const q of siblingUpdates) {
      const prev = origQubits.get(q.id)!
      let nextShowWhen = q.showWhen
      const depReplacement = nextShowWhen?.answer
        ? replacedOldToNew.get(nextShowWhen.answer.qubitId)
        : undefined
      if (depReplacement && nextShowWhen?.answer) {
        if (!depReplacement.kindChanged) {
          nextShowWhen = {
            ...nextShowWhen,
            answer: { ...nextShowWhen.answer, qubitId: depReplacement.newId },
          }
        } else {
          const rest: ShowWhenRule = { ...nextShowWhen }
          delete rest.answer
          nextShowWhen = Object.keys(rest).length > 0 ? rest : undefined
        }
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
  })

  scheduleFullFactsRebuild()
  scheduleFullSearchIndexRebuild()
}
