export function formatStudioSheetTitle(params: {
  kindLabel: 'Jar' | 'Trinket' | 'Qubit' | 'Library'
  title?: string
  isNew?: boolean
}): string {
  const trimmed = (params.title ?? '').trim()
  if (params.isNew) {
    return trimmed ? `New ${params.kindLabel} · ${trimmed}` : `New ${params.kindLabel}`
  }
  return trimmed ? `${params.kindLabel} · ${trimmed}` : params.kindLabel
}
