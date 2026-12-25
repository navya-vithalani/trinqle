import type { EntryDraftNode } from '../../core/entryValidation'

export function getNodeAtPath(root: EntryDraftNode, path: number[]): EntryDraftNode {
  let cur = root
  for (const idx of path) {
    if (cur.children[idx]) cur = cur.children[idx]
  }
  return cur
}

export function pathsEqual(a: number[] | null, b: number[] | null): boolean {
  if (!a || !b) return false
  if (a.length !== b.length) return false
  return a.every((v, idx) => v === b[idx])
}

export function updateNodeAtPath(
  root: EntryDraftNode,
  path: number[],
  updater: (node: EntryDraftNode) => EntryDraftNode
): EntryDraftNode {
  if (path.length === 0) return updater(root)
  const [head, ...rest] = path
  const nextChildren = root.children.map((child, idx) =>
    idx === head ? updateNodeAtPath(child, rest, updater) : child
  )
  return { ...root, children: nextChildren }
}

export function collectDraftTrinketIds(node: EntryDraftNode, acc: Set<string>): void {
  if (!node.deleted) {
    acc.add(node.trinketId)
    for (const child of node.children) {
      collectDraftTrinketIds(child, acc)
    }
  }
}

export function collectDraftNodeMediaIds(
  node: EntryDraftNode,
  acc = new Set<string>()
): Set<string> {
  if (!node.deleted) {
    for (const val of Object.values(node.answers)) {
      if (val && typeof val === 'object' && !Array.isArray(val) && 'mediaIds' in val) {
        const ids = (val as { mediaIds?: unknown }).mediaIds
        if (Array.isArray(ids)) {
          for (const id of ids) {
            if (typeof id === 'string' && id.length > 0) acc.add(id)
          }
        }
      }
    }
    for (const child of node.children) {
      collectDraftNodeMediaIds(child, acc)
    }
  }
  return acc
}
