export interface AnchoredPanelPos {
  top: number
  left: number
  width: number
  openUpward: boolean
}

export function computeAnchoredPanelPos(
  triggerEl: HTMLElement | null,
  options?: { minWidth?: number; align?: 'left' | 'right'; estimatedHeight?: number }
): AnchoredPanelPos | null {
  if (!triggerEl || typeof window === 'undefined') return null
  const rect = triggerEl.getBoundingClientRect()
  const vw = window.innerWidth
  const vh = window.innerHeight
  const minW = options?.minWidth ?? rect.width
  const width = Math.min(Math.max(rect.width, minW), vw - 16)
  const rawLeft = options?.align === 'right' ? rect.right - width : rect.left
  const left = Math.max(8, Math.min(rawLeft, vw - width - 8))
  const estimatedH = options?.estimatedHeight ?? 220
  const spaceBelow = vh - rect.bottom
  const openUpward = spaceBelow < estimatedH && rect.top > spaceBelow
  return {
    top: openUpward ? Math.max(8, rect.top - 4) : Math.min(vh - 8, rect.bottom + 4),
    left: Math.round(left),
    width: Math.round(width),
    openUpward,
  }
}
