import type { CompiledChartModel } from './charts/compiler'
import { formatDateForUser } from './settings'
import type { FrozenChartModel } from '../legacy/types'
import { escapeHtml } from './bookHtmlStyles'

export function isCompiledChartModel(value: unknown): value is CompiledChartModel {
  if (!value || typeof value !== 'object') return false
  const c = value as { kind?: unknown; title?: unknown; spec?: unknown }
  return (
    typeof c.title === 'string' &&
    typeof c.spec === 'object' &&
    c.spec !== null &&
    [
      'yesno_heatmap',
      'scale_number_series',
      'text_heatmap',
      'library_part',
      'library_item',
      'polar_clock',
      'day_lines',
      'timerange_part',
      'custom_xy',
    ].includes(String(c.kind))
  )
}

export function renderCompiledChartSvg(model: CompiledChartModel, accent: string, accent2: string): string {
  if (model.kind === 'scale_number_series') {
    const finite = model.points.filter((p) => typeof p.value === 'number' && !p.isMissing && !p.isUnreachable)
    if (finite.length === 0) {
      return '<p class="muted small">No numeric readings in this chapter window.</p>'
    }
    const vals = finite.map((p) => p.value as number)
    const min = Math.min(...vals)
    const max = Math.max(...vals)
    const span = max - min || 1
    const coords = finite.map((p, idx) => {
      const val = p.value as number
      const x = Math.round(16 + (idx / Math.max(1, finite.length - 1)) * 268)
      const y = Math.round(74 - ((val - min) / span) * 58)
      return { label: formatDateForUser(p.date, { includeYear: false }), value: val, x, y }
    })
    const polyline = coords.map((c) => `${c.x},${c.y}`).join(' ')
    const dots = coords
      .map(
        (c) =>
          `<circle cx="${c.x}" cy="${c.y}" r="3.6" fill="${escapeHtml(accent)}" stroke="#ffffff" stroke-width="1.2" class="chart-dot" tabindex="0" data-tip="${escapeHtml(
            `${c.label}: ${Math.round(c.value * 100) / 100}`
          )}" />`
      )
      .join('')
    return `<svg viewBox="0 0 300 92" class="chart-svg" role="img" aria-label="${escapeHtml(model.title)}">
      <line x1="16" y1="74" x2="284" y2="74" stroke="currentColor" stroke-opacity="0.18" stroke-width="1" />
      <polyline points="${polyline}" fill="none" stroke="${escapeHtml(accent)}" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" />
      ${dots}
    </svg>`
  }

  if (model.kind === 'yesno_heatmap') {
    const cells = model.cells
      .map((cell) => {
        const cls = cell.status === 'yes' ? 'yes' : cell.status === 'no' ? 'no' : 'empty'
        const tip = `${formatDateForUser(cell.date, { includeYear: false })}: ${cell.status}`
        return `<span class="hm-cell ${cls}" tabindex="0" data-tip="${escapeHtml(tip)}" title="${escapeHtml(tip)}">${
          cell.status === 'yes' ? 'Y' : cell.status === 'no' ? 'N' : ''
        }</span>`
      })
      .join('')
    return `<div class="hm-grid">${cells}</div><p class="muted tiny">Yes: ${model.yesCount} · No: ${model.noCount}</p>`
  }

  if (model.kind === 'library_part') {
    const bars = model.items.slice(0, 6)
    const maxCount = Math.max(1, ...bars.map((b) => b.count))
    return `<div class="bar-list">${bars
      .map(
        (b) => `<div class="bar-row" tabindex="0" data-tip="${escapeHtml(`${b.name}: ${b.count}x`)}">
          <span class="bar-label">${escapeHtml(b.name)}</span>
          <span class="bar-track"><span class="bar-fill" style="width:${Math.round(
            (b.count / maxCount) * 100
          )}%;background:${escapeHtml(accent)}"></span></span>
          <span class="bar-val">${b.count}</span>
        </div>`
      )
      .join('')}</div>`
  }

  if (model.kind === 'polar_clock' || model.kind === 'day_lines') {
    const hourBins = new Array<number>(24).fill(0)
    for (const b of model.blocks) {
      const hr = Math.floor(((b.meanStartMinutes % 1440) + 1440) % 1440 / 60)
      hourBins[hr] += b.sessionCount
    }
    const maxBin = Math.max(1, ...hourBins)
    const rects = hourBins
      .map((val, hr) => {
        const h = Math.max(4, Math.round((val / maxBin) * 62))
        const x = 10 + hr * 11.8
        const y = 76 - h
        return `<rect x="${x.toFixed(1)}" y="${y}" width="9" height="${h}" rx="2" fill="${escapeHtml(
          hr % 2 === 0 ? accent : accent2
        )}" fill-opacity="0.82" tabindex="0" data-tip="${escapeHtml(`${hr}:00 · ${val} blocks`)}" />`
      })
      .join('')
    return `<svg viewBox="0 0 300 84" class="chart-svg" role="img" aria-label="${escapeHtml(model.title)}">${rects}</svg>`
  }

  if (model.kind === 'timerange_part') {
    return `<div class="bar-list">
      <div class="bar-row" tabindex="0" data-tip="${escapeHtml(`${model.sessionCount} sessions across ${model.activeDays} days`)}">
        <span class="bar-label">Sessions</span>
        <span class="bar-val">${model.sessionCount} (${model.activeDays}d)</span>
      </div>
      <div class="bar-row" tabindex="0" data-tip="${escapeHtml(`Average ${Math.round(model.avgSessionMinutes)} min/session`)}">
        <span class="bar-label">Avg length</span>
        <span class="bar-val">${Math.round(model.avgSessionMinutes)}m</span>
      </div>
    </div>`
  }

  if (model.kind === 'custom_xy') {
    const valid = model.points.filter((p) => typeof p.x === 'number' && typeof p.y === 'number')
    if (valid.length === 0) return '<p class="muted small">Not enough paired points.</p>'
    const xs = valid.map((p) => p.x)
    const ys = valid.map((p) => p.y)
    const minX = Math.min(...xs)
    const maxX = Math.max(...xs)
    const minY = Math.min(...ys)
    const maxY = Math.max(...ys)
    const dots = valid
      .map((p) => {
        const cx = Math.round(18 + ((p.x - minX) / (maxX - minX || 1)) * 264)
        const cy = Math.round(74 - ((p.y - minY) / (maxY - minY || 1)) * 58)
        return `<circle cx="${cx}" cy="${cy}" r="3.8" fill="${escapeHtml(accent)}" fill-opacity="0.85" tabindex="0" data-tip="${escapeHtml(
          `${formatDateForUser(p.date, { includeYear: false })}: (${p.x}, ${p.y})`
        )}" />`
      })
      .join('')
    return `<svg viewBox="0 0 300 90" class="chart-svg" role="img" aria-label="${escapeHtml(model.title)}">${dots}</svg>`
  }

  return `<p class="muted small">${escapeHtml(model.title)}</p>`
}

export function renderFrozenSnapshotChart(model: FrozenChartModel, accent: string): string {
  const first = Array.isArray(model.series) ? (model.series[0] as Record<string, unknown> | undefined) : undefined
  if (model.type === 'line' && Array.isArray(first?.data)) {
    const values = (first.data as Array<number | null>).filter((v): v is number => typeof v === 'number')
    if (values.length === 0) return '<p class="muted small">Empty line chart</p>'
    const min = Math.min(...values, 0)
    const max = Math.max(...values, 10)
    const pts = values.map((v, i) => {
      const x = Math.round((i / Math.max(1, values.length - 1)) * 280 + 10)
      const y = Math.round(74 - ((v - min) / (max - min || 1)) * 58)
      return { x, y, v, i }
    })
    return `<svg viewBox="0 0 300 88" class="chart-svg" role="img" aria-label="Frozen chart">
      <polyline points="${pts.map((p) => `${p.x},${p.y}`).join(' ')}" fill="none" stroke="${escapeHtml(accent)}" stroke-width="2.5" />
      ${pts
        .map(
          (p) =>
            `<circle cx="${p.x}" cy="${p.y}" r="3.2" fill="${escapeHtml(accent)}" tabindex="0" data-tip="Point ${p.i + 1}: ${p.v}" />`
        )
        .join('')}
    </svg>`
  }
  return `<p class="muted small">${escapeHtml(model.type)} snapshot</p>`
}
