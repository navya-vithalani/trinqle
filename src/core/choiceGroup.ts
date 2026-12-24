import type { AnswerValue, ChoiceGroupMeta, Qubit, YesNoQubitConfig } from '../data/types'

export const MIN_CHOICE_OPTIONS = 2
export const MAX_CHOICE_OPTIONS = 8

export function getChoiceMeta(qubit: Qubit): ChoiceGroupMeta | undefined {
  if (qubit.kind !== 'yesno') return undefined
  const choice = (qubit.config as YesNoQubitConfig | undefined)?.choice
  return choice && choice.groupId ? choice : undefined
}

export function isChoiceQubit(qubit: Qubit): boolean {
  return Boolean(getChoiceMeta(qubit))
}

export function getChoiceGroupId(qubit: Qubit): string | undefined {
  return getChoiceMeta(qubit)?.groupId
}

export function formatChoiceOptionLabel(qubit: Qubit): string {
  const meta = getChoiceMeta(qubit)
  return meta ? `${meta.groupTitle}: ${qubit.title}` : qubit.title
}

export type DisplayQubitItem =
  | { type: 'qubit'; qubit: Qubit }
  | { type: 'choiceGroup'; groupId: string; meta: ChoiceGroupMeta; options: Qubit[] }

/**
 * Groups choice members sharing `config.choice.groupId` into one display item
 * at the first member's position while preserving sort order.
 */
export function buildDisplayQubitItems(qubits: Qubit[]): DisplayQubitItem[] {
  const sorted = [...qubits].sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
  const items: DisplayQubitItem[] = []
  const groupIdx = new Map<string, number>()

  for (const q of sorted) {
    const meta = getChoiceMeta(q)
    if (!meta) {
      items.push({ type: 'qubit', qubit: q })
      continue
    }
    const existingIdx = groupIdx.get(meta.groupId)
    if (existingIdx !== undefined) {
      const target = items[existingIdx]
      if (target && target.type === 'choiceGroup') {
        target.options.push(q)
      }
    } else {
      groupIdx.set(meta.groupId, items.length)
      items.push({
        type: 'choiceGroup',
        groupId: meta.groupId,
        meta,
        options: [q],
      })
    }
  }
  return items
}

/**
 * Reorders qubits (including dragging a whole choice group via `choice:<groupId>` or any
 * member `qubit:<id>`) while keeping every choice group contiguous.
 */
export function reorderQubitsWithChoiceBlock(
  qubits: Qubit[],
  activeDragToken: string,
  overDragToken: string
): string[] {
  const items = buildDisplayQubitItems(qubits)
  const getToken = (item: DisplayQubitItem) =>
    item.type === 'choiceGroup' ? `choice:${item.groupId}` : `qubit:${item.qubit.id}`

  const findItemIndex = (token: string) => {
    const direct = items.findIndex((it) => getToken(it) === token)
    if (direct >= 0) return direct
    if (token.startsWith('qubit:')) {
      const qId = token.slice('qubit:'.length)
      return items.findIndex(
        (it) => it.type === 'choiceGroup' && it.options.some((o) => o.id === qId)
      )
    }
    return -1
  }

  const fromIdx = findItemIndex(activeDragToken)
  const toIdx = findItemIndex(overDragToken)
  if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) {
    return items.flatMap((it) =>
      it.type === 'choiceGroup' ? it.options.map((o) => o.id) : [it.qubit.id]
    )
  }

  const next = [...items]
  const [moved] = next.splice(fromIdx, 1)
  next.splice(toIdx, 0, moved)

  return next.flatMap((it) =>
    it.type === 'choiceGroup' ? it.options.map((o) => o.id) : [it.qubit.id]
  )
}

export function isCoreChoiceGroupFilled(
  options: Qubit[],
  answers: Record<string, AnswerValue>,
  inheritedValues?: Map<string, AnswerValue>
): boolean {
  return options.some((opt) => {
    const val = answers[opt.id] !== undefined ? answers[opt.id] : inheritedValues?.get(opt.id)
    return val === true
  })
}
