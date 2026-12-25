import type { BookRenderedPage, BookTextChunk, BookTocEntry } from './book'
import { compileChartSpec, type ChartDatasetInput, type CompiledChartModel } from './charts/compiler'
import { loadChapterExportPayload, type ChapterExportPayload } from './bookChapterData'
import { buildEmbeddedThemeFontCss } from './exportFonts'
import { formatDateForUser } from './settings'
import { normalizeDayClockSegments } from './timeValue'
import type {
  ChapterFrozen,
  ChapterPhoto,
  DayRating,
  FrozenChartModel,
  FrozenDayIdentifierStrip,
  FrozenDayLine,
  FrozenFormDiffItem,
  FrozenTargetStat,
  Insight,
} from '../legacy/types'
import { DAY_RATING_LABELS, getColorSwatch } from './colors'
import type {
  ChapterFrozenV4,
  FrozenV4DayCard,
  FrozenV4DayLine,
  FrozenV4MediaRef,
  Insight as V3Insight,
} from '../data/types'
import type {
  CompiledV4BookChart,
  V4MomentItem,
  V4ReadingDayGroup,
} from './bookV4'

interface OverviewPageData {
  summary?: string
  daysPerRating: Record<DayRating, number>
  overviewStats: ChapterFrozen['overviewStats']
  tocEntries?: BookTocEntry[]
}

function formatInlineMarkdownHtml(escapedLine: string): string {
  return escapedLine
    .replace(/`([^`\n]+?)`/g, '<code style="padding:1px 4px;border-radius:4px;background:rgba(128,128,128,0.14);font-family:monospace;font-size:0.9em;">$1</code>')
    .replace(/\*\*([^*\n]+?)\*\*|__([^_\n]+?)__/g, (_, a: string, b: string) => `<strong>${a ?? b}</strong>`)
    .replace(/~~([^~\n]+?)~~/g, '<del>$1</del>')
    .replace(/\*([^*\n]+?)\*|_([^_\n]+?)_/g, (_, a: string, b: string) => `<em>${a ?? b}</em>`)
    .replace(/\[([^\]]+?)\]\((https?:\/\/[^)\s]+?|mailto:[^)\s]+?)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer" style="text-decoration:underline;">$1</a>')
}

function renderMarkdownTextHtml(rawText: string): string {
  const lines = String(rawText ?? '').replace(/\r\n/g, '\n').split('\n')
  const parts: string[] = []
  let i = 0
  while (i < lines.length) {
    const line = lines[i]
    if (line.trim() === '') {
      i++
      continue
    }
    const hMatch = /^(#{1,3})\s+(.+)$/.exec(line)
    if (hMatch) {
      parts.push(`<div style="font-weight:700;margin-top:4px;">${formatInlineMarkdownHtml(escapeHtml(hMatch[2]))}</div>`)
      i++
      continue
    }
    if (/^>\s?/.test(line)) {
      const qLines: string[] = []
      while (i < lines.length && /^>\s?/.test(lines[i])) {
        qLines.push(`<p style="margin:0;">${formatInlineMarkdownHtml(escapeHtml(lines[i].replace(/^>\s?/, '')))}</p>`)
        i++
      }
      parts.push(`<blockquote style="margin:4px 0;padding-left:8px;border-left:2px solid currentColor;opacity:0.85;font-style:italic;">${qLines.join('')}</blockquote>`)
      continue
    }
    if (/^[-*]\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^[-*]\s+/.test(lines[i])) {
        items.push(`<li>${formatInlineMarkdownHtml(escapeHtml(lines[i].replace(/^[-*]\s+/, '')))}</li>`)
        i++
      }
      parts.push(`<ul style="margin:4px 0;padding-left:18px;">${items.join('')}</ul>`)
      continue
    }
    if (/^\d+\.\s+/.test(line)) {
      const items: string[] = []
      while (i < lines.length && /^\d+\.\s+/.test(lines[i])) {
        items.push(`<li>${formatInlineMarkdownHtml(escapeHtml(lines[i].replace(/^\d+\.\s+/, '')))}</li>`)
        i++
      }
      parts.push(`<ol style="margin:4px 0;padding-left:18px;">${items.join('')}</ol>`)
      continue
    }
    const paraLines: string[] = []
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3})\s+/.test(lines[i]) &&
      !/^>\s?/.test(lines[i]) &&
      !/^[-*]\s+/.test(lines[i]) &&
      !/^\d+\.\s+/.test(lines[i])
    ) {
      paraLines.push(formatInlineMarkdownHtml(escapeHtml(lines[i])))
      i++
    }
    parts.push(`<p class="entry-text">${paraLines.join('<br />')}</p>`)
  }
  return parts.join('')
}

function renderChunksHtml(chunks: BookTextChunk[]): string {
  return chunks
    .map(
      (c) => `<div class="entry-card">
        ${
          c.heading || c.meta
            ? `<div class="entry-meta">${escapeHtml(c.heading || '')}${
                c.meta ? ` · ${escapeHtml(c.meta)}` : ''
              }${c.isContinuation ? ' (cont.)' : ''}</div>`
            : ''
        }
        ${renderMarkdownTextHtml(c.text)}
      </div>`
    )
    .join('')
}

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')
}

function serializeForInlineScript(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e')
}

function isCompiledChartModel(value: unknown): value is CompiledChartModel {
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

function renderCompiledChartSvg(model: CompiledChartModel, accent: string, accent2: string): string {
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

function renderFrozenSnapshotChart(model: FrozenChartModel, accent: string): string {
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

function renderBookPageInner(
  page: BookRenderedPage,
  payload: ChapterExportPayload,
  dataset: ChartDatasetInput | undefined
): string {
  const { theme } = payload.assembled
  const skin = theme.book
  const c = theme.tokens.color
  const accent = c.accent
  const accent2 = c.accent2
  const palette = [
    c.chart1 || accent,
    c.chart2 || accent2,
    c.chart3 || accent,
    c.chart4 || accent2,
    c.chart5 || accent,
    c.chart6 || accent2,
    c.chart7 || accent,
    c.chart8 || accent2,
  ]
  const coverGrad = skin?.coverGradients
    ? `linear-gradient(135deg, ${skin.coverGradients[0]}, ${skin.coverGradients[1]})`
    : accent
  const coverStyle = `background-color:${escapeHtml(
    skin?.coverGradients?.[0] || accent
  )};color:${escapeHtml(skin?.coverInk || '#ffffff')};background-image:${escapeHtml(
    skin?.coverPatternCss ? `${skin.coverPatternCss}, ${coverGrad}` : coverGrad
  )};`
  const pageStyle = `background:${escapeHtml(skin?.pageBg || theme.tokens.color.surface)};color:${escapeHtml(
    theme.tokens.color.ink
  )};${skin?.pagePatternCss ? `background-image:${escapeHtml(skin.pagePatternCss)};` : ''}`

  if (page.section === 'cover') {
    const data = page.data as {
      title: string
      summary?: string
      startDate: string
      endDate: string
      coverPhotoId?: string
      coverDataUrl?: string
    }
    const coverUrl =
      data.coverDataUrl ||
      (data.coverPhotoId ? payload.photoDataUrls[data.coverPhotoId] : undefined)
    const mascotHtml = payload.characterSvgText
      ? `<div class="mascot-stage" role="button" tabindex="0" aria-label="Tap companion" title="Tap mascot">${payload.characterSvgText}</div>`
      : ''
    return `<article class="book-sheet book-cover" style="${coverStyle}">
      <div class="cover-top">
        <span class="pill-badge">CHAPTER STORYBOOK</span>
        <h1>${escapeHtml(data.title)}</h1>
        <p class="date-span">${escapeHtml(formatDateForUser(data.startDate))} - ${escapeHtml(
      formatDateForUser(data.endDate)
    )}</p>
      </div>
      ${coverUrl ? `<div class="cover-photo"><img src="${escapeHtml(coverUrl)}" alt="Chapter cover photo" /></div>` : ''}
      ${data.summary ? `<p class="cover-summary">${escapeHtml(data.summary)}</p>` : ''}
      ${mascotHtml}
    </article>`
  }

  if (page.section === 'back_cover') {
    const data = page.data as {
      openingQuote?: { text: string; name: string; date: string }
      closingQuote?: { text: string; name: string; date: string }
      backCoverText?: string
    }
    const mascotHtml =
      payload.characterSideSvgText || payload.characterSvgText
        ? `<div class="mascot-stage mascot-small" role="button" tabindex="0" aria-label="Tap companion">${
            payload.characterSideSvgText || payload.characterSvgText
          }</div>`
        : ''
    return `<article class="book-sheet book-back" style="${coverStyle}">
      <div class="back-quotes">
        ${
          data.openingQuote
            ? `<blockquote class="quote-box"><span class="quote-label">OPENING LINE</span><p>&ldquo;${escapeHtml(
                data.openingQuote.text
              )}&rdquo;</p><footer>— ${escapeHtml(data.openingQuote.name)}, ${escapeHtml(
                formatDateForUser(data.openingQuote.date, { includeYear: false })
              )}</footer></blockquote>`
            : ''
        }
        ${
          data.closingQuote
            ? `<blockquote class="quote-box"><span class="quote-label">CLOSING LINE</span><p>&ldquo;${escapeHtml(
                data.closingQuote.text
              )}&rdquo;</p><footer>— ${escapeHtml(data.closingQuote.name)}, ${escapeHtml(
                formatDateForUser(data.closingQuote.date, { includeYear: false })
              )}</footer></blockquote>`
            : ''
        }
        ${data.backCoverText ? `<p class="back-note">${escapeHtml(data.backCoverText)}</p>` : ''}
      </div>
      ${mascotHtml}
      <p class="colophon">Preserved offline by Trinqle</p>
    </article>`
  }

  let bodyHtml = ''
  const statNote = (page.data as { statNote?: string } | undefined)?.statNote

  if (page.section === 'overview') {
    const d = page.data as OverviewPageData
    const ratingsHtml = ([5, 4, 3, 2, 1] as const)
      .map((r) => {
        const count = d.daysPerRating[r] || 0
        const pct =
          d.overviewStats.daysFilled > 0 ? Math.round((count / d.overviewStats.daysFilled) * 100) : 0
        return `<div class="rating-row"><span>${escapeHtml(
          DAY_RATING_LABELS[r]
        )}</span><span class="rating-track"><span class="rating-fill" style="width:${pct}%;background:${escapeHtml(
          accent
        )}"></span></span><span>${count}d</span></div>`
      })
      .join('')
    const tocHtml = (d.tocEntries || []).length
      ? `<div class="toc-box"><p class="panel-title">Contents</p>${(d.tocEntries || [])
          .map(
            (t) => `<button type="button" class="toc-link" data-toc-page="${t.pageIndex}">
              <span>${escapeHtml(t.label)}</span>
              <span class="toc-page-num">p. ${t.pageNumber}</span>
            </button>`
          )
          .join('')}</div>`
      : ''
    bodyHtml = `${d.summary ? `<p class="muted small">${escapeHtml(d.summary)}</p>` : ''}
      <div class="panel-box"><p class="panel-title">Mood &amp; Day Ratings</p>${ratingsHtml}</div>
      ${tocHtml}`
  } else if (page.section === 'day_strip') {
    const { dayStrip = [] } = page.data as { dayStrip?: FrozenDayIdentifierStrip[] }
    bodyHtml = `<div class="strip-grid">${dayStrip
      .map((it) => {
        const swatch = getColorSwatch(it.colorKey)
        return `<div class="strip-tile" title="${escapeHtml(it.title || it.date)}">
          <div class="strip-top"><span>${escapeHtml(
            formatDateForUser(it.date, { includeYear: false })
          )}</span>${
          swatch ? `<span class="swatch-dot" style="background:${escapeHtml(swatch.hex)}"></span>` : ''
        }</div>
          ${it.wordText ? `<div class="strip-word">${escapeHtml(it.wordText)}</div>` : ''}
          ${it.title ? `<div class="strip-title">${escapeHtml(it.title)}</div>` : ''}
        </div>`
      })
      .join('')}</div>`
  } else if (
    page.section === 'highlights' ||
    page.section === 'qotd' ||
    page.section === 'reflections'
  ) {
    const { chunks = [] } = page.data as { chunks?: BookTextChunk[] }
    bodyHtml = renderChunksHtml(chunks)
  } else if (page.section === 'photos') {
    const { photos = [], captionChunks = [] } = page.data as {
      photos?: ChapterPhoto[]
      captionChunks?: BookTextChunk[]
    }
    const photoGrid = photos.length
      ? `<div class="photo-grid">${photos
          .map((ph) => {
            const src = payload.photoDataUrls[ph.id]
            return `<figure class="photo-card">${
              src ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(ph.caption || 'Chapter memory')}" />` : ''
            }${ph.caption ? `<figcaption>${escapeHtml(ph.caption)}</figcaption>` : ''}</figure>`
          })
          .join('')}</div>`
      : ''
    const captions = captionChunks.length ? renderChunksHtml(captionChunks) : ''
    bodyHtml = `${photoGrid}${captions}`
  } else if (page.section === 'charts') {
    const { charts = [] } = page.data as {
      charts?: Array<{ id: string; title: string; data: unknown }>
    }
    bodyHtml = charts
      .map((item) => {
        let model: CompiledChartModel | null = null
        let snapshot: FrozenChartModel | null = null
        if (isCompiledChartModel(item.data)) {
          model = item.data
        } else if (dataset && item.data && typeof item.data === 'object' && 'chartType' in item.data) {
          model = compileChartSpec(item.data as never, dataset)
        } else if (item.data && typeof item.data === 'object' && 'chartId' in item.data) {
          snapshot = item.data as FrozenChartModel
        }
        const chartBody = model
          ? renderCompiledChartSvg(model, accent, accent2)
          : snapshot
            ? renderFrozenSnapshotChart(snapshot, accent)
            : `<p class="muted small">${escapeHtml(item.title)}</p>`

        return `<div class="chart-card" data-chart-card>
          <div class="chart-head">
            <span class="chart-title">${escapeHtml(model?.title || item.title)}</span>
            <button type="button" class="chart-expand-btn" data-chart-expand aria-label="Toggle expand chart">Expand</button>
          </div>
          <div class="chart-body">${chartBody}</div>
          <div class="chart-tip" data-chart-tip>Hover or tap points for values</div>
        </div>`
      })
      .join('')
  } else if (page.section === 'day_lines') {
    const { dayLines = [] } = page.data as { dayLines?: FrozenDayLine[] }
    const legendItems: Array<{ label: string; color: string }> = []
    const seenLegend = new Set<string>()
    dayLines.forEach((row) => {
      row.sessions.forEach((s, idx) => {
        const qLabel = s.questionLabel || s.label
        if (!seenLegend.has(qLabel)) {
          seenLegend.add(qLabel)
          legendItems.push({
            label: qLabel,
            color: palette[(s.colorIndex ?? idx) % palette.length],
          })
        }
      })
    })
    const legendHtml = legendItems.length
      ? `<div class="dayline-legend">${legendItems
          .map(
            (it) =>
              `<span class="legend-chip"><span class="swatch-dot" style="background:${escapeHtml(
                it.color
              )}"></span>${escapeHtml(it.label)}</span>`
          )
          .join('')}</div>`
      : ''
    bodyHtml = `${legendHtml}<div class="daylines-list">${dayLines
      .map(
        (row) => `<div class="dayline-row">
        <span class="dayline-date">${escapeHtml(
          formatDateForUser(row.date, { includeYear: false })
        )}</span>
        <span class="dayline-bar">${row.sessions
          .map((s, idx) => {
            const left = Math.max(0, Math.min(97, (s.startMinutes / 1440) * 100))
            const width = Math.max(
              4,
              Math.min(100 - left, ((s.endMinutes - s.startMinutes) / 1440) * 100)
            )
            const fill = palette[(s.colorIndex ?? idx) % palette.length]
            const qLabel = s.questionLabel || s.label
            return `<span class="dayline-seg" title="${escapeHtml(
              qLabel
            )}" style="left:${left.toFixed(1)}%;width:${width.toFixed(1)}%;background:${escapeHtml(fill)}"></span>`
          })
          .join('')}</span>
      </div>`
      )
      .join('')}</div>`
  } else if (page.section === 'targets') {
    const { targets = [] } = page.data as { targets?: FrozenTargetStat[] }
    bodyHtml = `<div class="targets-list">${targets
      .map(
        (tg) => `<div class="target-card">
        <div class="target-head">
          <span class="target-title">${escapeHtml(tg.questionLabel || tg.label)}</span>
          <span class="target-pct">${tg.hitRatePct}%</span>
        </div>
        <div class="bar-track"><span class="bar-fill" style="width:${tg.hitRatePct}%;background:${escapeHtml(
          accent
        )}"></span></div>
        <div class="target-meta">${escapeHtml(tg.targetLabel || tg.label)} &middot; ${tg.hits} / ${tg.totalDays} days</div>
      </div>`
      )
      .join('')}</div>`
  } else if (page.section === 'insights') {
    const data = page.data as { insights?: Insight[]; chunks?: BookTextChunk[] }
    if (data.chunks) {
      bodyHtml = renderChunksHtml(data.chunks)
    } else {
      bodyHtml = (data.insights || [])
        .map(
          (ins) => `<div class="entry-card">
          <div class="entry-meta">${escapeHtml(ins.payload.headline)}</div>
          ${ins.payload.facts.slice(0, 3).map((f) => `<p class="small">• ${escapeHtml(f)}</p>`).join('')}
        </div>`
        )
        .join('')
    }
  } else if (page.section === 'best_worst') {
    const data = page.data as {
      bestWorstPicks?: { best: string[]; worst: string[] }
      days?: FrozenDayIdentifierStrip[]
      dayStrip?: FrozenDayIdentifierStrip[]
    }
    const list = (data.days || data.dayStrip || []).slice(0, 4)
    const bestSet = new Set(data.bestWorstPicks?.best || [])
    bodyHtml = `<div class="bw-list">${list
      .map((it) => {
        const isBest = bestSet.has(it.date)
        const hl = (it.highlights || '').trim()
        const dateLabel = formatDateForUser(it.date)
        const tag = `<div class="bw-head"><span class="bw-tag">${isBest ? 'BEST' : 'TOUGH'} · ${escapeHtml(
          dateLabel
        )}</span>${hl ? '<span class="bw-hint">Tap for highlight</span>' : ''}</div>`
        const title = `<p class="entry-text">${escapeHtml(it.title || it.wordText || 'Logged day')}</p>`
        if (hl) {
          return `<button type="button" class="bw-card ${isBest ? 'best' : 'worst'} bw-clickable" data-bw-card aria-expanded="false">${tag}${title}<div class="bw-hl" hidden>${escapeHtml(hl)}</div></button>`
        }
        return `<div class="bw-card ${isBest ? 'best' : 'worst'}">${tag}${title}</div>`
      })
      .join('')}</div>`
  } else if (page.section === 'form_diff') {
    const { formDiff = [] } = page.data as { formDiff?: FrozenFormDiffItem[] }
    bodyHtml = formDiff
      .map(
        (item) => `<div class="diff-row">
        <span class="diff-kind">${escapeHtml(item.kind.toUpperCase())}</span>
        <span>${escapeHtml(item.label)}</span>
      </div>`
      )
      .join('')
  } else if (page.section === 'v4_overview') {
    const d = page.data as {
      summary?: string
      overviewStats: ChapterFrozenV4['overviewStats']
      tocEntries?: BookTocEntry[]
    }
    const jarHtml = d.overviewStats.jarCounts
      .map((jc) => `<span class="legend-chip"><span class="swatch-dot" style="background:${escapeHtml(getColorSwatch(jc.color)?.hex ?? accent)}"></span>${escapeHtml(jc.title)} (${jc.count})</span>`)
      .join('')
    const tocHtml = (d.tocEntries ?? []).length
      ? `<div class="toc-box"><p class="panel-title">Contents</p>${(d.tocEntries ?? [])
          .map((t) => `<button type="button" class="toc-link" data-toc-page="${t.pageIndex}"><span>${escapeHtml(t.label)}</span><span class="toc-page-num">p. ${t.pageNumber}</span></button>`)
          .join('')}</div>`
      : ''
    bodyHtml = `${d.summary ? `<p class="muted small">${escapeHtml(d.summary)}</p>` : ''}
      <div class="stat-grid">
        <div class="stat-card"><span class="stat-val">${d.overviewStats.completionRate}%</span><span class="stat-lbl">${d.overviewStats.daysFilled}/${d.overviewStats.totalDays} days</span></div>
        <div class="stat-card"><span class="stat-val">${d.overviewStats.entriesCount}</span><span class="stat-lbl">Entries</span></div>
      </div>
      ${jarHtml ? `<div class="dayline-legend">${jarHtml}</div>` : ''}
      ${tocHtml}`
  } else if (page.section === 'v4_moments') {
    const { items = [] } = page.data as { items: V4MomentItem[] }
    bodyHtml = items
      .map((item) => {
        const tpHtml = item.taggedPassages
          .map(
            (tp) =>
              `<span style="text-decoration:underline ${tp.underline} ${escapeHtml(
                getColorSwatch(tp.color)?.hex ?? accent
              )} 2px;margin-right:6px;">${escapeHtml(tp.quote)}</span>`
          )
          .join('')
        const ansHtml = item.answerSummaries
          .slice(0, 3)
          .map((a) => `<p class="small"><span class="muted">${escapeHtml(a.label)}:</span> ${escapeHtml(a.valueText)}</p>`)
          .join('')
        return `<div class="entry-card">
          <div class="entry-meta">${escapeHtml(item.jarTitle)} · ${escapeHtml(item.trinketTitle)} · ${escapeHtml(formatDateForUser(item.date, { includeYear: false }))}</div>
          <p class="entry-text" style="font-weight:700;">${escapeHtml(item.labelText || item.trinketTitle)}${typeof item.rating === 'number' ? ` (${item.rating}/10)` : ''}</p>
          ${tpHtml ? `<p class="small" style="margin-top:3px;">${tpHtml}</p>` : ''}
          ${ansHtml}
        </div>`
      })
      .join('')
  } else if (page.section === 'v4_days_highlights') {
    const { cards = [] } = page.data as { cards: FrozenV4DayCard[] }
    bodyHtml = cards
      .map(
        (card) => `<div class="entry-card">
        <div class="entry-meta">${escapeHtml(formatDateForUser(card.date, { includeYear: false }))}${card.title ? ` · ${escapeHtml(card.title)}` : ''}${card.wordText ? ` · ${escapeHtml(card.wordText)}` : ''}${card.dayRating ? ` · ${escapeHtml(DAY_RATING_LABELS[card.dayRating])}` : ''}</div>
        ${card.highlightSentence ? `<p class="small">${escapeHtml(card.highlightSentence)}</p>` : ''}
      </div>`
      )
      .join('')
  } else if (page.section === 'v4_reading_view') {
    const { dayGroups = [] } = page.data as { dayGroups: V4ReadingDayGroup[] }
    bodyHtml = dayGroups
      .map((dg) => {
        const jarsHtml = dg.jarGroups
          .map((jg) => {
            const entriesHtml = jg.entries
              .map((node) => {
                const ansHtml = node.answers
                  .map((a) => {
                    if (!a.spans || a.spans.length === 0) {
                      return `<p class="tiny"><span class="muted">${escapeHtml(a.label)}:</span> <span>${escapeHtml(a.valueText)}</span></p>`
                    }
                    const text = a.valueText
                    const sortedSpans = [...a.spans]
                      .filter((sp) => sp.start >= 0 && sp.end > sp.start && sp.end <= text.length)
                      .sort((x, y) => x.start - y.start || x.end - y.end)
                    let cursor = 0
                    const partsHtml: string[] = []
                    for (const sp of sortedSpans) {
                      if (sp.start < cursor) continue
                      if (sp.start > cursor) {
                        partsHtml.push(escapeHtml(text.slice(cursor, sp.start)))
                      }
                      const swatchHex = escapeHtml(getColorSwatch(sp.color)?.hex ?? accent)
                      partsHtml.push(
                        `<span title="${escapeHtml(sp.tagName)}" style="text-decoration:underline ${escapeHtml(
                          sp.underline
                        )} ${swatchHex} 2px;">${escapeHtml(text.slice(sp.start, sp.end))}</span>`
                      )
                      cursor = sp.end
                    }
                    if (cursor < text.length) {
                      partsHtml.push(escapeHtml(text.slice(cursor)))
                    }
                    const renderedValue = partsHtml.length > 0 ? partsHtml.join('') : escapeHtml(text)
                    return `<p class="tiny"><span class="muted">${escapeHtml(a.label)}:</span> <span>${renderedValue}</span></p>`
                  })
                  .join('')
                return `<div style="padding-left:${node.depth * 10}px;margin-top:4px;">
                  <p class="small" style="font-weight:700;">${escapeHtml(node.trinketTitle)}${node.labelText && node.labelText !== node.trinketTitle ? ` — ${escapeHtml(node.labelText)}` : ''}</p>
                  ${ansHtml}
                </div>`
              })
              .join('')
            return `<div class="rv-block" style="margin-top:6px;"><p class="rv-block-title">${escapeHtml(jg.jarTitle)}</p>${entriesHtml}</div>`
          })
          .join('')
        return `<div class="entry-card">
          <div class="entry-meta">${escapeHtml(formatDateForUser(dg.date, { includeYear: false }))}${dg.title ? ` · ${escapeHtml(dg.title)}` : ''}${dg.wordText ? ` · ${escapeHtml(dg.wordText)}` : ''}</div>
          ${dg.highlightSentence ? `<p class="small muted">${escapeHtml(dg.highlightSentence)}</p>` : ''}
          ${jarsHtml}
        </div>`
      })
      .join('')
  } else if (page.section === 'v4_day_lines') {
    const { dayLines = [] } = page.data as { dayLines: FrozenV4DayLine[] }
    bodyHtml = dayLines
      .map((row) => {
        const bars = row.sessions
          .flatMap((s, idx) => {
            const bg = escapeHtml(palette[(s.colorIndex ?? idx) % palette.length])
            const titleAttr = escapeHtml(`${s.trinketTitle}: ${s.label}`)
            if (s.isPoint) {
              const normMin = ((s.startOffsetMin % 1440) + 1440) % 1440
              const lp = Math.max(0, Math.min(97.5, (normMin / 1440) * 100))
              return [
                `<span title="${titleAttr}" style="position:absolute;top:2px;bottom:2px;left:${lp.toFixed(1)}%;width:2.5%;border-radius:999px;background:${bg};"></span>`,
              ]
            }
            return normalizeDayClockSegments(s.startOffsetMin, s.endOffsetMin).map((seg) => {
              const lp = (seg.startMin / 1440) * 100
              const wp = Math.max(3, Math.min(100 - lp, ((seg.endMin - seg.startMin) / 1440) * 100))
              return `<span title="${titleAttr}" style="position:absolute;top:2px;bottom:2px;left:${lp.toFixed(1)}%;width:${wp.toFixed(1)}%;border-radius:999px;background:${bg};"></span>`
            })
          })
          .join('')
        return `<div class="bar-row"><span class="bar-label">${escapeHtml(formatDateForUser(row.date, { includeYear: false }))}</span><span class="bar-track" style="position:relative;height:12px;">${bars}</span></div>`
      })
      .join('')
  } else if (page.section === 'v4_charts') {
    const { charts = [] } = page.data as { charts: CompiledV4BookChart[] }
    bodyHtml = charts
      .map((ch) => {
        const valid = ch.points.filter((p) => typeof p.value === 'number')
        const vals = valid.map((p) => p.value as number)
        const min = vals.length ? Math.min(...vals, 0) : 0
        const max = vals.length ? Math.max(...vals, min + 1) : 10
        const span = max - min || 1
        const svg =
          valid.length === 0
            ? '<p class="muted small">No values recorded.</p>'
            : `<svg viewBox="0 0 260 66" class="chart-svg"><polyline fill="none" stroke="${escapeHtml(accent)}" stroke-width="2.2" points="${valid
                .map((p, idx) => `${Math.round(12 + (idx / Math.max(1, valid.length - 1)) * 236)},${Math.round(54 - (((p.value as number) - min) / span) * 42)}`)
                .join(' ')}" /></svg>`
        return `<div class="chart-card"><div class="chart-head"><span class="chart-title">${escapeHtml(ch.title)}</span>${ch.summary.mean !== undefined ? `<span class="tiny muted">avg ${ch.summary.mean}</span>` : ''}</div>${svg}</div>`
      })
      .join('')
  } else if (page.section === 'v4_insights') {
    const { insights = [] } = page.data as { insights: V3Insight[] }
    bodyHtml = insights
      .map((ins) => {
        const pl = ins.payload as { headline?: unknown; facts?: unknown[] }
        return `<div class="entry-card"><div class="entry-meta">${escapeHtml(String(pl.headline ?? ins.kind))}</div>${Array.isArray(pl.facts) && pl.facts[0] ? `<p class="small">${escapeHtml(String(pl.facts[0]))}</p>` : ''}</div>`
      })
      .join('')
  } else if (page.section === 'v4_photos') {
    const { media = [] } = page.data as { media: FrozenV4MediaRef[] }
    bodyHtml = `<div class="photo-grid">${media
      .map((m) => {
        const src = m.dataUrl || m.thumbDataUrl || payload.photoDataUrls[m.id]
        return `<figure class="photo-card">${src ? `<img src="${escapeHtml(src)}" alt="${escapeHtml(m.caption || 'Memory')}" />` : ''}${m.caption ? `<figcaption>${escapeHtml(m.caption)}</figcaption>` : ''}</figure>`
      })
      .join('')}</div>`
  }

  return `<article class="book-sheet" style="${pageStyle}">
    <header class="sheet-head">
      <h2>${escapeHtml(page.title)}</h2>
      ${page.pageNumber !== null ? `<span class="page-num">${page.pageNumber}</span>` : ''}
    </header>
    <div class="sheet-body">${
      statNote ? `<p class="stat-note">${escapeHtml(statNote)}</p>` : ''
    }${bodyHtml}</div>
  </article>`
}

function buildStorybookCss(payload: ChapterExportPayload, fontCss: string): string {
  const { theme } = payload.assembled
  const c = theme.tokens.color
  const t = theme.tokens.type
  return `${fontCss}
:root {
  --bg: ${c.bg};
  --surface: ${c.surface};
  --ink: ${c.ink};
  --ink-soft: ${c.inkSoft};
  --line: ${c.line};
  --accent: ${c.accent};
  --accent2: ${c.accent2};
  --font-display: ${theme.book?.fontTitle || t.fontDisplay};
  --font-body: ${theme.book?.fontBody || t.fontBody};
}
* { box-sizing: border-box; }
body {
  margin: 0;
  min-height: 100vh;
  background: radial-gradient(circle at top, var(--surface), var(--bg));
  color: var(--ink);
  font-family: var(--font-body);
  display: flex;
  flex-direction: column;
  position: relative;
  overflow-x: hidden;
}
.bg-fx {
  position: fixed;
  inset: 0;
  pointer-events: none;
  z-index: 0;
  overflow: hidden;
  --mx: 0px;
  --my: 0px;
}
.bg-orb {
  position: absolute;
  border-radius: 999px;
  filter: blur(52px);
  opacity: 0.24;
  transition: transform 0.25s ease-out;
}
.bg-orb-1 {
  width: 380px;
  height: 380px;
  top: -90px;
  left: -60px;
  background: radial-gradient(circle, var(--accent), transparent 72%);
  transform: translate3d(var(--mx), var(--my), 0);
  animation: orbFloatA 16s ease-in-out infinite alternate;
}
.bg-orb-2 {
  width: 420px;
  height: 420px;
  bottom: -110px;
  right: -70px;
  background: radial-gradient(circle, var(--accent2), transparent 72%);
  transform: translate3d(calc(var(--mx) * -1), calc(var(--my) * -1), 0);
  animation: orbFloatB 19s ease-in-out infinite alternate;
}
@keyframes orbFloatA { 0% { margin-top: 0; margin-left: 0; } 100% { margin-top: 34px; margin-left: 44px; } }
@keyframes orbFloatB { 0% { margin-bottom: 0; margin-right: 0; } 100% { margin-bottom: 36px; margin-right: 40px; } }
.topbar {
  position: relative;
  z-index: 1;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding: 12px 18px;
  background: var(--surface);
  border-bottom: 2px solid var(--line);
}
.brand-title { font-family: var(--font-display); font-weight: 700; font-size: 16px; margin: 0; }
.brand-sub { font-size: 11px; color: var(--ink-soft); margin: 2px 0 0; }
.view-toggle { display: inline-flex; gap: 6px; background: var(--bg); padding: 4px; border-radius: 999px; border: 1.5px solid var(--line); }
.view-btn {
  border: 0; border-radius: 999px; padding: 7px 14px; font-size: 12px; font-weight: 700;
  background: transparent; color: var(--ink-soft); cursor: pointer; font-family: inherit;
}
.view-btn.active { background: var(--accent); color: #fff; }
.stage { position: relative; z-index: 1; flex: 1; display: flex; flex-direction: column; align-items: center; justify-content: center; padding: 18px 12px 26px; gap: 14px; }
.hidden { display: none !important; }
.spread-wrap { display: flex; align-items: center; justify-content: center; gap: 12px; width: 100%; max-width: 820px; perspective: 1800px; }
.nav-arrow {
  width: 38px; height: 38px; border-radius: 999px; border: 1.5px solid var(--line); background: var(--surface);
  color: var(--ink); font-weight: 800; font-size: 16px; cursor: pointer; flex-shrink: 0;
}
.nav-arrow:disabled { opacity: 0.3; cursor: default; }
.book-frame {
  position: relative;
  display: flex; border-radius: 18px; overflow: hidden; box-shadow: 0 24px 60px rgba(0,0,0,0.28);
  border: 2px solid var(--line); background: var(--surface); transform-style: preserve-3d;
}
.turn-leaf {
  position: absolute;
  top: 0;
  bottom: 0;
  width: 50%;
  left: 50%;
  pointer-events: none;
  opacity: 0;
  z-index: 6;
  background: linear-gradient(90deg, rgba(0,0,0,0.16), var(--surface) 18%, var(--bg) 92%, rgba(0,0,0,0.08));
  box-shadow: 0 8px 24px rgba(0,0,0,0.18);
  backface-visibility: hidden;
  transform-origin: left center;
}
.turn-leaf.turn-next {
  left: 50%;
  width: 50%;
  transform-origin: left center;
  animation: pageTurnNext 0.38s cubic-bezier(0.22, 0.8, 0.32, 1);
}
.turn-leaf.turn-prev {
  left: 0;
  width: 50%;
  transform-origin: right center;
  background: linear-gradient(-90deg, rgba(0,0,0,0.16), var(--surface) 18%, var(--bg) 92%, rgba(0,0,0,0.08));
  animation: pageTurnPrev 0.38s cubic-bezier(0.22, 0.8, 0.32, 1);
}
.turn-leaf.single-slot { left: 0; width: 100%; transform-origin: left center; }
@keyframes pageTurnNext {
  0% { opacity: 0.92; transform: rotateY(0deg); }
  50% { opacity: 0.95; transform: rotateY(-90deg); }
  100% { opacity: 0; transform: rotateY(-180deg); }
}
@keyframes pageTurnPrev {
  0% { opacity: 0.92; transform: rotateY(0deg); }
  50% { opacity: 0.95; transform: rotateY(90deg); }
  100% { opacity: 0; transform: rotateY(180deg); }
}
@media (prefers-reduced-motion: reduce) {
  .bg-orb { animation: none; transform: none !important; }
  .turn-leaf { animation: none !important; display: none; }
}
.book-slot { width: 320px; height: 455px; overflow: hidden; position: relative; }
.book-slot + .book-slot { border-left: 2px solid rgba(0,0,0,0.16); }
.book-sheet { width: 100%; height: 100%; padding: 18px; display: flex; flex-direction: column; gap: 10px; overflow-y: auto; }
.book-cover, .book-back { justify-content: space-between; text-align: center; }
.book-cover h1 { font-family: var(--font-display); font-size: 22px; margin: 8px 0 4px; line-height: 1.2; }
.pill-badge { display: inline-block; font-size: 10px; font-weight: 800; letter-spacing: 0.1em; padding: 3px 10px; border-radius: 999px; border: 1px solid currentColor; opacity: 0.85; }
.date-span { font-size: 11px; opacity: 0.85; margin: 0; }
.cover-photo img { width: 100%; max-height: 150px; object-fit: cover; border-radius: 12px; border: 2px solid rgba(255,255,255,0.4); }
.cover-summary { font-size: 12px; line-height: 1.45; margin: 0; }
.mascot-stage { width: 108px; height: 108px; margin: 0 auto; cursor: pointer; transition: transform 0.25s cubic-bezier(0.34,1.56,0.64,1); }
.mascot-stage.mascot-small { width: 82px; height: 82px; }
.mascot-stage svg { width: 100%; height: 100%; animation: mascotFloat 3.4s ease-in-out infinite; }
.mascot-stage:hover, .mascot-stage.pop { transform: scale(1.1) translateY(-4px); }
@keyframes mascotFloat { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-4px); } }
.sheet-head { display: flex; align-items: baseline; justify-content: space-between; border-bottom: 1.5px solid var(--line); padding-bottom: 6px; }
.sheet-head h2 { margin: 0; font-size: 14px; font-family: var(--font-display); }
.page-num { font-size: 11px; color: var(--ink-soft); font-weight: 700; }
.sheet-body { flex: 1; display: flex; flex-direction: column; gap: 8px; }
.stat-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 6px; }
.stat-card { border: 1.5px solid var(--line); border-radius: 10px; padding: 7px 9px; background: var(--bg); }
.stat-val { display: block; font-size: 15px; font-weight: 800; color: var(--accent); }
.stat-lbl { display: block; font-size: 10px; color: var(--ink-soft); }
.panel-box, .entry-card, .chart-card, .target-card, .toc-box { border: 1.5px solid var(--line); border-radius: 12px; padding: 10px; background: rgba(255,255,255,0.45); }
.stat-note { margin: 0; padding: 5px 9px; border-radius: 999px; font-size: 10px; font-weight: 800; color: var(--accent); border: 1px solid var(--line); background: var(--bg); align-self: flex-start; }
.toc-box { display: flex; flex-direction: column; gap: 3px; }
.toc-link {
  display: flex; align-items: center; justify-content: space-between; width: 100%; border: 0;
  border-radius: 8px; padding: 5px 7px; font-size: 11px; font-weight: 700; text-align: left;
  background: transparent; color: var(--ink); cursor: pointer; font-family: inherit;
}
.toc-link:hover { background: var(--bg); color: var(--accent); }
.toc-page-num { font-size: 10px; color: var(--ink-soft); font-weight: 700; }
.targets-list { display: flex; flex-direction: column; gap: 7px; }
.target-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; margin-bottom: 4px; }
.target-title { font-size: 11px; font-weight: 800; }
.target-pct { font-size: 11px; font-weight: 800; color: var(--accent); }
.target-meta { font-size: 10px; color: var(--ink-soft); margin-top: 4px; }
.dayline-legend { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 4px; }
.legend-chip { display: inline-flex; align-items: center; gap: 4px; font-size: 9.5px; font-weight: 700; padding: 2px 7px; border-radius: 999px; border: 1px solid var(--line); background: var(--bg); }
.panel-title { margin: 0 0 6px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.05em; }
.rating-row { display: grid; grid-template-columns: 48px 1fr 28px; align-items: center; gap: 6px; font-size: 10px; margin: 4px 0; }
.rating-track { height: 7px; border-radius: 999px; background: rgba(0,0,0,0.1); overflow: hidden; }
.rating-fill { display: block; height: 100%; border-radius: 999px; }
.strip-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 5px; }
.strip-tile { border: 1px solid var(--line); border-radius: 8px; padding: 5px; font-size: 9px; background: var(--bg); min-height: 44px; }
.strip-top { display: flex; justify-content: space-between; align-items: center; color: var(--ink-soft); font-weight: 700; }
.swatch-dot { width: 8px; height: 8px; border-radius: 999px; display: inline-block; }
.strip-word { font-weight: 800; color: var(--accent); margin-top: 2px; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.strip-title { opacity: 0.85; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.entry-meta { font-size: 10px; font-weight: 800; color: var(--accent); margin-bottom: 3px; }
.entry-text { margin: 0; font-size: 12px; line-height: 1.45; white-space: pre-wrap; }
.small { font-size: 11px; line-height: 1.4; margin: 0; }
.tiny { font-size: 10px; margin: 4px 0 0; }
.muted { color: var(--ink-soft); }
.photo-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
.photo-card { margin: 0; border-radius: 10px; overflow: hidden; border: 1.5px solid var(--line); background: var(--bg); }
.photo-card img { width: 100%; height: 110px; object-fit: cover; display: block; }
.photo-card figcaption { padding: 4px 6px; font-size: 10px; }
.chart-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 6px; }
.chart-title { font-size: 11px; font-weight: 800; }
.chart-expand-btn { border: 1px solid var(--line); background: var(--surface); color: var(--ink); border-radius: 999px; font-size: 10px; font-weight: 700; padding: 2px 8px; cursor: pointer; }
.chart-card.expanded .chart-svg { height: 145px; }
.chart-svg { width: 100%; height: 92px; display: block; }
.chart-tip { font-size: 10px; color: var(--ink-soft); margin-top: 4px; min-height: 14px; }
.hm-grid { display: grid; grid-template-columns: repeat(7, 1fr); gap: 3px; }
.hm-cell { height: 18px; border-radius: 4px; font-size: 9px; font-weight: 700; display: flex; align-items: center; justify-content: center; border: 1px solid var(--line); }
.hm-cell.yes { background: var(--accent); color: #fff; border-color: var(--accent); }
.bar-row { display: grid; grid-template-columns: 70px 1fr 24px; align-items: center; gap: 6px; font-size: 10px; margin: 4px 0; }
.bar-label { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.bar-track { height: 8px; border-radius: 999px; background: rgba(0,0,0,0.08); overflow: hidden; }
.bar-fill { display: block; height: 100%; border-radius: 999px; }
.dayline-row { display: flex; align-items: center; gap: 8px; font-size: 10px; margin: 4px 0; }
.dayline-date { width: 52px; color: var(--ink-soft); font-weight: 700; flex-shrink: 0; }
.dayline-bar { flex: 1; height: 12px; border-radius: 999px; background: rgba(0,0,0,0.08); position: relative; overflow: hidden; }
.dayline-seg { position: absolute; top: 2px; bottom: 2px; border-radius: 999px; }
.bw-list { display: grid; gap: 6px; }
.bw-card { border-radius: 10px; padding: 7px 9px; border: 1.5px solid var(--line); background: var(--bg); text-align: left; width: 100%; font-family: inherit; color: var(--ink); }
.bw-clickable { cursor: pointer; transition: border-color .15s ease, transform .12s ease; }
.bw-clickable:hover { border-color: var(--accent); transform: translateY(-1px); }
.bw-head { display: flex; align-items: center; justify-content: space-between; gap: 6px; margin-bottom: 2px; }
.bw-tag { font-size: 9px; font-weight: 800; color: var(--accent); }
.bw-hint { font-size: 8px; opacity: 0.72; font-weight: 700; }
.bw-hl { margin-top: 6px; padding-top: 5px; border-top: 1px dashed var(--line); font-size: 10px; line-height: 1.45; color: var(--ink-soft); }
.diff-row { display: flex; align-items: center; gap: 8px; font-size: 11px; padding: 5px 8px; border-radius: 8px; border: 1px solid var(--line); }
.diff-kind { font-size: 9px; font-weight: 800; color: var(--accent); }
.quote-box { margin: 0 0 10px; padding: 12px; border-radius: 12px; background: rgba(0,0,0,0.16); border: 1px solid rgba(255,255,255,0.28); text-align: left; }
.quote-label { font-size: 9px; font-weight: 800; letter-spacing: 0.08em; opacity: 0.85; display: block; margin-bottom: 4px; }
.quote-box p { margin: 0; font-style: italic; font-size: 12px; }
.quote-box footer { font-size: 10px; margin-top: 5px; opacity: 0.85; }
.colophon { font-size: 10px; opacity: 0.72; margin: 0; }
.controls-bar { display: flex; align-items: center; gap: 10px; width: 100%; max-width: 440px; }
.controls-bar input[type="range"] { flex: 1; accent-color: var(--accent); }
.controls-label { font-size: 11px; font-weight: 700; color: var(--ink-soft); min-width: 72px; text-align: center; }
.daily-shell { width: 100%; max-width: 680px; display: flex; flex-direction: column; gap: 12px; }
.daily-nav { display: flex; align-items: center; justify-content: space-between; gap: 8px; padding: 10px 14px; border-radius: 16px; background: var(--surface); border: 2px solid var(--line); }
.daily-pill-strip { display: flex; gap: 6px; overflow-x: auto; padding-bottom: 4px; }
.day-pill { border: 1.5px solid var(--line); background: var(--surface); color: var(--ink-soft); border-radius: 999px; padding: 5px 11px; font-size: 11px; font-weight: 700; cursor: pointer; white-space: nowrap; font-family: inherit; }
.day-pill.active { background: var(--accent); color: #fff; border-color: var(--accent); }
.daily-card { background: var(--surface); border: 2px solid var(--line); border-radius: 20px; padding: 20px; box-shadow: 0 18px 42px rgba(0,0,0,0.12); display: flex; flex-direction: column; gap: 14px; }
.daily-header { display: flex; align-items: flex-start; gap: 12px; border-bottom: 1.5px solid var(--line); padding-bottom: 12px; }
.sticker-frame { width: 52px; height: 52px; border-radius: 12px; border: 1.5px solid var(--line); background: var(--bg); display: flex; align-items: center; justify-content: center; padding: 6px; flex-shrink: 0; }
.sticker-frame img { width: 100%; height: 100%; object-fit: contain; }
.badge-row { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
.chip { display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 700; padding: 3px 9px; border-radius: 999px; border: 1px solid var(--line); background: var(--bg); }
.chip img { width: 14px; height: 14px; object-fit: contain; }
.rv-block { border: 1.5px solid var(--line); border-radius: 14px; padding: 12px 14px; background: var(--bg); }
.rv-block-title { margin: 0 0 8px; font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.06em; color: var(--accent); }
.rv-q { padding: 8px 0; border-top: 1px solid var(--line); }
.rv-q:first-of-type { border-top: 0; padding-top: 0; }
.rv-q-prompt { margin: 0 0 4px; font-size: 13px; font-weight: 700; }
.rv-part { display: flex; justify-content: space-between; gap: 10px; font-size: 12px; padding: 2px 0; }
.rv-part.long { flex-direction: column; gap: 3px; }
.rv-part-val { font-weight: 700; }
.qotd-box { border: 2px solid var(--accent); border-radius: 14px; padding: 12px 14px; background: var(--surface); }
@media (max-width: 720px) {
  .book-slot { width: min(92vw, 340px); height: 455px; }
  .book-slot.hide-mobile { display: none; }
}
`
}

export async function generateStorybookHtml(payload: ChapterExportPayload): Promise<string> {
  const { assembled, chartDataset, dailyEntries } = payload
  const fontCss = await buildEmbeddedThemeFontCss(assembled.theme)
  const css = buildStorybookCss(payload, fontCss)

  const pageHtmlList = assembled.pages.map((p) => renderBookPageInner(p, payload, chartDataset))

  const c = assembled.theme.tokens.color
  const palette = [
    c.chart1 || c.accent,
    c.chart2 || c.accent2,
    c.chart3 || c.accent,
    c.chart4 || c.accent2,
    c.chart5 || c.accent,
    c.chart6 || c.accent2,
    c.chart7 || c.accent,
    c.chart8 || c.accent2,
  ]

  const bootstrapData = serializeForInlineScript({
    pages: pageHtmlList,
    dailyEntries,
    palette,
  })

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>${escapeHtml(assembled.title)} - Trinqle Storybook</title>
<style>${css}</style>
</head>
<body>
  <div id="bgFX" class="bg-fx" aria-hidden="true">
    <div class="bg-orb bg-orb-1"></div>
    <div class="bg-orb bg-orb-2"></div>
  </div>
  <header class="topbar">
    <div>
      <h1 class="brand-title">${escapeHtml(assembled.title)}</h1>
      <p class="brand-sub">${escapeHtml(formatDateForUser(assembled.startDate))} - ${escapeHtml(
    formatDateForUser(assembled.endDate)
  )}</p>
    </div>
    <div class="view-toggle" role="group" aria-label="View switcher">
      <button type="button" class="view-btn active" data-mode-btn="book" aria-pressed="true">Storybook</button>
      <button type="button" class="view-btn" data-mode-btn="daily" aria-pressed="false">Daily Forms (${dailyEntries.length})</button>
    </div>
  </header>

  <main class="stage">
    <section id="bookView" aria-label="Storybook viewer">
      <div class="spread-wrap">
        <button type="button" id="prevBookBtn" class="nav-arrow" aria-label="Previous page">&lsaquo;</button>
        <div id="bookFrame" class="book-frame">
          <div id="slotLeft" class="book-slot"></div>
          <div id="slotRight" class="book-slot hide-mobile"></div>
          <div id="turnLeaf" class="turn-leaf" aria-hidden="true"></div>
        </div>
        <button type="button" id="nextBookBtn" class="nav-arrow" aria-label="Next page">&rsaquo;</button>
      </div>
      <div class="controls-bar" style="margin:12px auto 0;">
        <input id="bookSlider" type="range" min="0" max="0" value="0" aria-label="Jump to page" />
        <span id="bookCounter" class="controls-label">1 / 1</span>
      </div>
    </section>

    <section id="dailyView" class="daily-shell hidden" aria-label="Daily Forms Carousel">
      <div class="daily-nav">
        <button type="button" id="prevDayBtn" class="nav-arrow" aria-label="Previous day">&lsaquo;</button>
        <div style="text-align:center;">
          <strong id="dailyTitleLabel" style="font-size:13px;">Daily Forms</strong>
          <div id="dailyCounterLabel" class="muted tiny">Day 1 of ${dailyEntries.length} (loops continuously)</div>
        </div>
        <button type="button" id="nextDayBtn" class="nav-arrow" aria-label="Next day">&rsaquo;</button>
      </div>
      <div id="dailyPills" class="daily-pill-strip" aria-label="Select day"></div>
      <div id="dailyCardMount"></div>
    </section>
  </main>

<script>
(function() {
  var DATA = ${bootstrapData};
  var pages = DATA.pages || [];
  var entries = DATA.dailyEntries || [];
  var palette = DATA.palette && DATA.palette.length ? DATA.palette : ['var(--accent)'];
  var mode = 'book';
  var bookIdx = 0;
  var dayIdx = 0;

  var bgFx = document.getElementById('bgFX');
  var bookView = document.getElementById('bookView');
  var dailyView = document.getElementById('dailyView');
  var modeBtns = document.querySelectorAll('[data-mode-btn]');
  var bookFrame = document.getElementById('bookFrame');
  var slotLeft = document.getElementById('slotLeft');
  var slotRight = document.getElementById('slotRight');
  var turnLeaf = document.getElementById('turnLeaf');
  var prevBookBtn = document.getElementById('prevBookBtn');
  var nextBookBtn = document.getElementById('nextBookBtn');
  var bookSlider = document.getElementById('bookSlider');
  var bookCounter = document.getElementById('bookCounter');

  var prevDayBtn = document.getElementById('prevDayBtn');
  var nextDayBtn = document.getElementById('nextDayBtn');
  var dailyCounterLabel = document.getElementById('dailyCounterLabel');
  var dailyPills = document.getElementById('dailyPills');
  var dailyCardMount = document.getElementById('dailyCardMount');

  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function isDesktopSpread() {
    return window.innerWidth > 720;
  }

  function getSlots() {
    if (!isDesktopSpread()) {
      return pages.map(function(p, idx) {
        return { left: p, right: null, startIdx: idx, endIdx: idx, label: (idx + 1) + ' / ' + pages.length };
      });
    }
    var slots = [];
    if (pages.length > 0) slots.push({ left: pages[0], right: null, startIdx: 0, endIdx: 0, label: 'Cover' });
    for (var i = 1; i < pages.length - 1; i += 2) {
      var rightPage = i + 1 < pages.length - 1 ? pages[i + 1] : null;
      slots.push({
        left: pages[i],
        right: rightPage,
        startIdx: i,
        endIdx: rightPage ? i + 1 : i,
        label: 'Pages ' + i + (rightPage ? '-' + (i + 1) : '')
      });
    }
    if (pages.length > 1) {
      var last = pages.length - 1;
      slots.push({ left: pages[last], right: null, startIdx: last, endIdx: last, label: 'Back cover' });
    }
    return slots;
  }

  function jumpToPageIndex(pageIdx) {
    var slots = getSlots();
    for (var s = 0; s < slots.length; s++) {
      if (pageIdx >= slots[s].startIdx && pageIdx <= slots[s].endIdx) {
        if (s !== bookIdx) {
          var dir = s > bookIdx ? 'next' : 'prev';
          bookIdx = s;
          renderBook(dir);
        }
        return;
      }
    }
  }

  function wirePageInteractions(root) {
    root.querySelectorAll('[data-toc-page]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var targetIdx = Number(btn.getAttribute('data-toc-page') || '0');
        jumpToPageIndex(targetIdx);
      });
    });
    root.querySelectorAll('.mascot-stage').forEach(function(m) {
      m.addEventListener('click', function() {
        m.classList.add('pop');
        setTimeout(function() { m.classList.remove('pop'); }, 280);
      });
    });
    root.querySelectorAll('[data-chart-card]').forEach(function(card) {
      var btn = card.querySelector('[data-chart-expand]');
      var tip = card.querySelector('[data-chart-tip]');
      if (btn) {
        btn.addEventListener('click', function() {
          var expanded = card.classList.toggle('expanded');
          btn.textContent = expanded ? 'Collapse' : 'Expand';
        });
      }
      card.querySelectorAll('[data-tip]').forEach(function(el) {
        var show = function() { if (tip) tip.textContent = el.getAttribute('data-tip') || ''; };
        el.addEventListener('mouseenter', show);
        el.addEventListener('click', show);
        el.addEventListener('focus', show);
      });
    });
    root.querySelectorAll('[data-bw-card]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        var hl = btn.querySelector('.bw-hl');
        var hint = btn.querySelector('.bw-hint');
        if (!hl) return;
        var nextOpen = hl.hasAttribute('hidden');
        if (nextOpen) {
          hl.removeAttribute('hidden');
          btn.setAttribute('aria-expanded', 'true');
          if (hint) hint.textContent = 'Hide highlight';
        } else {
          hl.setAttribute('hidden', '');
          btn.setAttribute('aria-expanded', 'false');
          if (hint) hint.textContent = 'Tap for highlight';
        }
      });
    });
  }

  function renderBook(dir) {
    var slots = getSlots();
    if (slots.length === 0) return;
    if (bookIdx >= slots.length) bookIdx = slots.length - 1;
    if (bookIdx < 0) bookIdx = 0;
    var slot = slots[bookIdx];
    slotLeft.innerHTML = slot.left || '';
    if (slot.right && isDesktopSpread()) {
      slotRight.style.display = 'block';
      slotRight.innerHTML = slot.right;
    } else {
      slotRight.style.display = 'none';
      slotRight.innerHTML = '';
    }
    wirePageInteractions(bookFrame);
    if (turnLeaf) {
      turnLeaf.classList.remove('turn-next', 'turn-prev', 'single-slot');
      if (!slot.right || !isDesktopSpread()) turnLeaf.classList.add('single-slot');
      if (dir === 'next') { void turnLeaf.offsetWidth; turnLeaf.classList.add('turn-next'); }
      if (dir === 'prev') { void turnLeaf.offsetWidth; turnLeaf.classList.add('turn-prev'); }
    }
    bookSlider.max = String(Math.max(0, slots.length - 1));
    bookSlider.value = String(bookIdx);
    bookCounter.textContent = (bookIdx + 1) + ' / ' + slots.length;
    prevBookBtn.disabled = bookIdx <= 0;
    nextBookBtn.disabled = bookIdx >= slots.length - 1;
  }

  function renderDailyCarousel() {
    if (!entries.length) {
      dailyCounterLabel.textContent = 'No logged days in this chapter';
      dailyCardMount.innerHTML = '<div class="daily-card"><p class="muted small">No logged daily forms found for this chapter.</p></div>';
      dailyPills.innerHTML = '';
      return;
    }
    dayIdx = ((dayIdx % entries.length) + entries.length) % entries.length;
    var entry = entries[dayIdx];
    dailyCounterLabel.textContent = 'Day ' + (dayIdx + 1) + ' of ' + entries.length + ' (endless loop)';

    dailyPills.innerHTML = entries.map(function(e, i) {
      return '<button type="button" class="day-pill' + (i === dayIdx ? ' active' : '') + '" data-day-pill="' + i + '">' + esc(e.formattedDate) + '</button>';
    }).join('');
    dailyPills.querySelectorAll('[data-day-pill]').forEach(function(btn) {
      btn.addEventListener('click', function() {
        dayIdx = Number(btn.getAttribute('data-day-pill') || '0');
        renderDailyCarousel();
      });
    });
    var activePill = dailyPills.querySelector('.day-pill.active');
    if (activePill && activePill.scrollIntoView) activePill.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });

    var html = '<article class="daily-card">';
    html += '<div class="daily-header">';
    if (entry.stickerUrl) {
      html += '<div class="sticker-frame"><img src="' + esc(entry.stickerUrl) + '" alt="' + esc(entry.stickerName || 'Sticker') + '" /></div>';
    }
    html += '<div style="min-width:0;flex:1;">';
    html += '<div class="muted tiny">' + esc(entry.formattedDate) + '</div>';
    html += '<h2 style="margin:2px 0 0;font-size:18px;font-family:var(--font-display);">' + esc(entry.title || 'Journal entry') + '</h2>';
    html += '<div class="badge-row">';
    if (entry.ratingLabel) {
      html += '<span class="chip">';
      if (entry.ratingFaceUrl) html += '<img src="' + esc(entry.ratingFaceUrl) + '" alt="" />';
      html += esc(entry.ratingLabel) + '</span>';
    }
    if (entry.word) html += '<span class="chip">' + esc(entry.word) + '</span>';
    if (entry.colorLabel) html += '<span class="chip"><span class="swatch-dot" style="background:' + esc(entry.colorHex || '#888') + '"></span>' + esc(entry.colorLabel) + '</span>';
    if (entry.backfilled) html += '<span class="chip">Backfilled</span>';
    html += '</div></div></div>';

    if (entry.highlights) {
      html += '<div class="rv-block"><p class="rv-block-title">Highlights</p><p class="entry-text">' + esc(entry.highlights) + '</p></div>';
    }

    if (entry.dayLines && entry.dayLines.length > 0) {
      html += '<div class="rv-block"><p class="rv-block-title">Day Line</p>';
      html += '<div class="dayline-bar" style="height:14px;margin-bottom:6px;">';
      html += entry.dayLines.map(function(dl, idx) {
        var left = Math.max(0, Math.min(97, (dl.startMinutes / 1440) * 100));
        var width = Math.max(4, Math.min(100 - left, ((dl.endMinutes - dl.startMinutes) / 1440) * 100));
        var fill = palette[(dl.colorIndex != null ? dl.colorIndex : idx) % palette.length];
        var qLabel = dl.questionLabel || dl.label;
        return '<span class="dayline-seg" title="' + esc(qLabel + ' · ' + dl.rangeLabel) + '" style="left:' + left.toFixed(1) + '%;width:' + width.toFixed(1) + '%;background:' + esc(fill) + '"></span>';
      }).join('');
      html += '</div><div class="dayline-legend">';
      html += entry.dayLines.map(function(dl, idx) {
        var fill = palette[(dl.colorIndex != null ? dl.colorIndex : idx) % palette.length];
        var qLabel = dl.questionLabel || dl.label;
        return '<span class="legend-chip"><span class="swatch-dot" style="background:' + esc(fill) + '"></span>' + esc(qLabel) + ' <span class="muted">(' + esc(dl.rangeLabel) + ')</span></span>';
      }).join('');
      html += '</div></div>';
    }

    (entry.sections || []).forEach(function(sec) {
      html += '<div class="rv-block"><p class="rv-block-title">' + esc(sec.name) + '</p>';
      sec.questions.forEach(function(q) {
        html += '<div class="rv-q"><p class="rv-q-prompt">' + esc(q.prompt) + '</p>';
        q.sessions.forEach(function(sess, sIdx) {
          if (q.sessions.length > 1) html += '<div class="muted tiny" style="margin:4px 0;">Session ' + (sIdx + 1) + '</div>';
          sess.parts.forEach(function(p) {
            html += '<div class="rv-part' + (p.isLong ? ' long' : '') + '"><span class="muted">' + esc(p.label) + '</span><span class="rv-part-val">' + esc(p.valueText) + '</span></div>';
          });
          sess.subQuestions.forEach(function(sq) {
            html += '<div style="padding-left:10px;border-left:2px solid var(--line);margin-top:4px;"><div class="tiny" style="font-weight:700;">' + esc(sq.prompt) + '</div>';
            sq.parts.forEach(function(sp) {
              html += '<div class="rv-part' + (sp.isLong ? ' long' : '') + '"><span class="muted">' + esc(sp.label) + '</span><span class="rv-part-val">' + esc(sp.valueText) + '</span></div>';
            });
            html += '</div>';
          });
        });
        html += '</div>';
      });
      html += '</div>';
    });

    if (entry.qotd) {
      html += '<div class="qotd-box"><p class="rv-block-title">Question of the Day</p><p class="small" style="font-weight:700;margin-bottom:4px;">' + esc(entry.qotd.promptText) + '</p><p class="entry-text">' + esc(entry.qotd.answer) + '</p></div>';
    }

    html += '</article>';
    dailyCardMount.innerHTML = html;
  }

  function setMode(nextMode) {
    mode = nextMode;
    modeBtns.forEach(function(b) {
      var active = b.getAttribute('data-mode-btn') === mode;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', active ? 'true' : 'false');
    });
    bookView.classList.toggle('hidden', mode !== 'book');
    dailyView.classList.toggle('hidden', mode !== 'daily');
    if (mode === 'daily') renderDailyCarousel();
    else renderBook();
  }

  modeBtns.forEach(function(b) {
    b.addEventListener('click', function() { setMode(b.getAttribute('data-mode-btn') || 'book'); });
  });

  prevBookBtn.addEventListener('click', function() { bookIdx--; renderBook('prev'); });
  nextBookBtn.addEventListener('click', function() { bookIdx++; renderBook('next'); });
  bookSlider.addEventListener('input', function() {
    var next = Number(bookSlider.value);
    var dir = next > bookIdx ? 'next' : 'prev';
    bookIdx = next;
    renderBook(dir);
  });

  prevDayBtn.addEventListener('click', function() { dayIdx--; renderDailyCarousel(); });
  nextDayBtn.addEventListener('click', function() { dayIdx++; renderDailyCarousel(); });

  var touchX = null;
  document.addEventListener('touchstart', function(e) { touchX = e.touches && e.touches[0] ? e.touches[0].clientX : null; }, { passive: true });
  document.addEventListener('touchend', function(e) {
    if (touchX == null || !e.changedTouches || !e.changedTouches[0]) return;
    var dx = e.changedTouches[0].clientX - touchX;
    touchX = null;
    if (Math.abs(dx) < 48) return;
    if (mode === 'book') {
      if (dx < 0 && !nextBookBtn.disabled) { bookIdx++; renderBook('next'); }
      if (dx > 0 && !prevBookBtn.disabled) { bookIdx--; renderBook('prev'); }
    } else {
      if (dx < 0) dayIdx++;
      else dayIdx--;
      renderDailyCarousel();
    }
  }, { passive: true });

  document.addEventListener('keydown', function(e) {
    if (e.key === 'ArrowRight') {
      if (mode === 'book' && !nextBookBtn.disabled) { bookIdx++; renderBook('next'); }
      else if (mode === 'daily') { dayIdx++; renderDailyCarousel(); }
    } else if (e.key === 'ArrowLeft') {
      if (mode === 'book' && !prevBookBtn.disabled) { bookIdx--; renderBook('prev'); }
      else if (mode === 'daily') { dayIdx--; renderDailyCarousel(); }
    }
  });

  window.addEventListener('pointermove', function(e) {
    if (!bgFx) return;
    var xRatio = (e.clientX / (window.innerWidth || 1)) - 0.5;
    var yRatio = (e.clientY / (window.innerHeight || 1)) - 0.5;
    bgFx.style.setProperty('--mx', (xRatio * 38).toFixed(1) + 'px');
    bgFx.style.setProperty('--my', (yRatio * 34).toFixed(1) + 'px');
  }, { passive: true });

  window.addEventListener('resize', function() { if (mode === 'book') renderBook(); });
  renderBook();
})();
</script>
</body>
</html>`
}

export async function exportChapterHtml(chapterId: string): Promise<{
  filename: string
  blob: Blob
  html: string
}> {
  const payload = await loadChapterExportPayload(chapterId)
  const html = await generateStorybookHtml(payload)
  const safeTitle = (payload.assembled.title || 'storybook')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  const filename = `${safeTitle || 'chapter'}_storybook.html`
  const blob = new Blob([html], { type: 'text/html;charset=utf-8' })
  return { filename, blob, html }
}
