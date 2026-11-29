import type { SavedChart, SavedChartSpec } from '../../data/types'
import { SavedChartRepository } from '../../data/repositories'
import { MAX_HOME_CHARTS } from '../limits'

export { MAX_HOME_CHARTS }

export type DashboardChartCategory =
  | 'yesno'
  | 'scale_number'
  | 'timerange'
  | 'text'
  | 'library_part'
  | 'library_item'

export const DASHBOARD_CATEGORIES: Array<{ id: DashboardChartCategory; label: string }> = [
  { id: 'yesno', label: 'Yes/No' },
  { id: 'scale_number', label: 'Scale & number' },
  { id: 'timerange', label: 'Time range' },
  { id: 'text', label: 'Text' },
  { id: 'library_part', label: 'Library by part' },
  { id: 'library_item', label: 'Library by item' },
]

/**
 * Produces a canonical lookup key for a chart spec so live Dashboard cards match SavedChart rows.
 */
export function getSpecKey(spec: SavedChartSpec): string {
  switch (spec.chartType) {
    case 'yesno':
    case 'scale_number':
    case 'timerange':
    case 'text':
    case 'library_part':
      return `${spec.chartType}:${spec.questionId || ''}:${spec.partId || ''}`
    case 'library_item':
      return `library_item:${spec.libraryId || ''}:${spec.itemId || ''}`
    case 'polar_clock':
    case 'day_lines':
      return 'timerange_overview'
    case 'line':
    case 'scatter':
      return `custom:${spec.chartType}:${spec.outcomeKey || ''}:${spec.factorKey || ''}:${spec.lag ?? 0}:${spec.range || 'chapter'}:${spec.startDate || ''}:${spec.endDate || ''}`
  }
}

export function getSpecCategory(spec: SavedChartSpec): DashboardChartCategory {
  switch (spec.chartType) {
    case 'yesno':
      return 'yesno'
    case 'scale_number':
    case 'line':
    case 'scatter':
      return 'scale_number'
    case 'timerange':
    case 'polar_clock':
    case 'day_lines':
      return 'timerange'
    case 'text':
      return 'text'
    case 'library_part':
      return 'library_part'
    case 'library_item':
      return 'library_item'
  }
}

export function findSavedChartForSpec(
  savedCharts: SavedChart[],
  spec: SavedChartSpec
): SavedChart | undefined {
  const key = getSpecKey(spec)
  return savedCharts.find((c) => !c.deletedAt && getSpecKey(c.spec) === key)
}

export async function toggleSavedChartStar(
  repo: SavedChartRepository,
  savedCharts: SavedChart[],
  params: { title: string; spec: SavedChartSpec; existing?: SavedChart }
): Promise<SavedChart> {
  const existing = params.existing ?? findSavedChartForSpec(savedCharts, params.spec)
  if (existing) {
    return repo.saveChart({
      id: existing.id,
      kind: existing.kind,
      title: params.title || existing.title,
      spec: existing.spec,
      starred: !existing.starred,
      onHome: existing.onHome,
      homeOrder: existing.homeOrder,
    })
  }
  return repo.saveChart({
    kind: 'premade',
    title: params.title,
    spec: params.spec,
    starred: true,
    onHome: false,
  })
}

export type HomePinResult =
  | { status: 'updated'; chart: SavedChart }
  | { status: 'needs_replace'; currentHomeCharts: SavedChart[] }

export async function toggleSavedChartHome(
  repo: SavedChartRepository,
  savedCharts: SavedChart[],
  params: {
    title: string
    spec: SavedChartSpec
    kind?: 'premade' | 'custom'
    existing?: SavedChart
    replaceChartId?: string
  }
): Promise<HomePinResult> {
  const existing = params.existing ?? findSavedChartForSpec(savedCharts, params.spec)
  const currentHome = savedCharts
    .filter((c) => !c.deletedAt && c.onHome)
    .sort((a, b) => (a.homeOrder ?? 999) - (b.homeOrder ?? 999))

  if (existing?.onHome) {
    const updated = await repo.saveChart({
      id: existing.id,
      kind: existing.kind,
      title: params.title || existing.title,
      spec: existing.spec,
      starred: existing.starred,
      onHome: false,
      homeOrder: undefined,
    })
    return { status: 'updated', chart: updated }
  }

  // Enforce 5-chart Home cap
  if (currentHome.length >= MAX_HOME_CHARTS) {
    if (!params.replaceChartId) {
      return { status: 'needs_replace', currentHomeCharts: currentHome }
    }
    const targetToReplace = currentHome.find((c) => c.id === params.replaceChartId)
    if (!targetToReplace) {
      return { status: 'needs_replace', currentHomeCharts: currentHome }
    }

    const inheritedOrder = targetToReplace.homeOrder ?? MAX_HOME_CHARTS - 1
    await repo.saveChart({
      id: targetToReplace.id,
      kind: targetToReplace.kind,
      title: targetToReplace.title,
      spec: targetToReplace.spec,
      starred: targetToReplace.starred,
      onHome: false,
      homeOrder: undefined,
    })

    const saved = await repo.saveChart({
      id: existing?.id,
      kind: existing?.kind ?? params.kind ?? 'premade',
      title: params.title || existing?.title,
      spec: existing?.spec ?? params.spec,
      starred: existing?.starred ?? false,
      onHome: true,
      homeOrder: inheritedOrder,
    })
    return { status: 'updated', chart: saved }
  }

  const nextOrder =
    currentHome.length === 0
      ? 0
      : Math.max(...currentHome.map((c) => c.homeOrder ?? 0)) + 1

  const saved = await repo.saveChart({
    id: existing?.id,
    kind: existing?.kind ?? params.kind ?? 'premade',
    title: params.title || existing?.title,
    spec: existing?.spec ?? params.spec,
    starred: existing?.starred ?? false,
    onHome: true,
    homeOrder: nextOrder,
  })
  return { status: 'updated', chart: saved }
}
