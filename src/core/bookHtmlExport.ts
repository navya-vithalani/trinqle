import type { BookRenderedPage, BookTextChunk, BookTocEntry } from './book'
import { compileChartSpec, type ChartDatasetInput, type CompiledChartModel } from './charts/compiler'
import { loadChapterExportPayload, type ChapterExportPayload } from './bookChapterData'
import { sanitizeSvg } from '../characters/sanitizer'
import { buildEmbeddedThemeFontCss } from './exportFonts'
import { buildStorybookCss, escapeHtml, serializeForInlineScript } from './bookHtmlStyles'
import { isCompiledChartModel, renderCompiledChartSvg, renderFrozenSnapshotChart } from './bookHtmlCharts'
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
    const fallbackCoverPhoto =
      payload.photos.find((p) => p.isCover) || payload.photos[0]
    const coverUrl =
      data.coverDataUrl ||
      (data.coverPhotoId ? payload.photoDataUrls[data.coverPhotoId] : undefined) ||
      (fallbackCoverPhoto ? payload.photoDataUrls[fallbackCoverPhoto.id] : undefined)
    const cleanFrontMascot = payload.characterSvgText
      ? sanitizeSvg(payload.characterSvgText)
      : null
    const mascotHtml =
      cleanFrontMascot?.valid && cleanFrontMascot.cleanSvg
        ? `<div class="mascot-stage" role="button" tabindex="0" aria-label="Tap companion" title="Tap mascot">${cleanFrontMascot.cleanSvg}</div>`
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
    const rawSideSvg = payload.characterSideSvgText || payload.characterSvgText
    const cleanSideMascot = rawSideSvg ? sanitizeSvg(rawSideSvg) : null
    const mascotHtml =
      cleanSideMascot?.valid && cleanSideMascot.cleanSvg
        ? `<div class="mascot-stage mascot-small" role="button" tabindex="0" aria-label="Tap companion">${cleanSideMascot.cleanSvg}</div>`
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
        const frozenInner = (item.data as FrozenChartModel | undefined)?.model
        if (isCompiledChartModel(frozenInner)) {
          model = frozenInner
        } else if (isCompiledChartModel(item.data)) {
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
          ${ins.payload.facts.map((f) => `<p class="small">• ${escapeHtml(f)}</p>`).join('')}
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
    const list = data.days || data.dayStrip || []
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
        let svg = '<p class="muted small">No values recorded.</p>'
        if (valid.length > 0) {
          if (ch.kind === 'bar') {
            const barWidth = Math.max(4, Math.min(18, Math.floor(236 / valid.length) - 2))
            const bars = valid
              .map((p, idx) => {
                const v = p.value as number
                const h = Math.max(3, Math.round(((v - min) / span) * 44))
                const x = Math.round(12 + (idx / Math.max(1, valid.length)) * 236)
                const y = 56 - h
                const tip = `${formatDateForUser(p.date, { includeYear: false })}: ${Math.round(v * 100) / 100}`
                return `<rect x="${x}" y="${y}" width="${barWidth}" height="${h}" rx="2" fill="${escapeHtml(accent)}" tabindex="0" data-tip="${escapeHtml(tip)}" />`
              })
              .join('')
            svg = `<svg viewBox="0 0 260 66" class="chart-svg">${bars}</svg>`
          } else {
            const pts = valid.map((p, idx) => {
              const v = p.value as number
              const x = Math.round(12 + (idx / Math.max(1, valid.length - 1)) * 236)
              const y = Math.round(54 - ((v - min) / span) * 42)
              return { x, y, v, date: p.date }
            })
            const polyline = pts.map((pt) => `${pt.x},${pt.y}`).join(' ')
            const dots = pts
              .map((pt) => {
                const tip = `${formatDateForUser(pt.date, { includeYear: false })}: ${Math.round(pt.v * 100) / 100}`
                return `<circle cx="${pt.x}" cy="${pt.y}" r="3.2" fill="${escapeHtml(accent)}" tabindex="0" data-tip="${escapeHtml(tip)}" />`
              })
              .join('')
            svg = `<svg viewBox="0 0 260 66" class="chart-svg"><polyline fill="none" stroke="${escapeHtml(accent)}" stroke-width="2.2" points="${polyline}" />${dots}</svg>`
          }
        }
        return `<div class="chart-card" data-chart-card><div class="chart-head"><span class="chart-title">${escapeHtml(ch.title)}</span>${ch.summary.mean !== undefined ? `<span class="tiny muted">avg ${ch.summary.mean}</span>` : ''}</div>${svg}<div class="chart-tip" data-chart-tip>Hover or tap points for values</div></div>`
      })
      .join('')
  } else if (page.section === 'v4_insights') {
    const { insights = [] } = page.data as { insights: V3Insight[] }
    bodyHtml = insights
      .map((ins) => {
        const pl = ins.payload as { headline?: unknown; facts?: unknown[] }
        const factsHtml = Array.isArray(pl.facts)
          ? pl.facts.map((f) => `<p class="small">• ${escapeHtml(String(f))}</p>`).join('')
          : ''
        return `<div class="entry-card"><div class="entry-meta">${escapeHtml(String(pl.headline ?? ins.kind))}</div>${factsHtml}</div>`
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

export async function generateStorybookHtml(payload: ChapterExportPayload): Promise<string> {
  const { assembled, chartDataset, dailyEntries } = payload
  const fontCss = await buildEmbeddedThemeFontCss(assembled.theme)
  const css = buildStorybookCss(payload, fontCss).replace(/<\/style/gi, '<\\/style')

  const pageHtmlList = assembled.pages.map((p) => renderBookPageInner(p, payload, chartDataset))
  const pageSections = assembled.pages.map((p) => p.section)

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
    pageSections,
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
  var pageSections = DATA.pageSections || [];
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
    var i = 1;
    while (i < pages.length - 1) {
      var isCurBestWorst = pageSections[i] === 'best_worst';
      var isNextBestWorst = i + 1 < pages.length - 1 && pageSections[i + 1] === 'best_worst';
      if (!isCurBestWorst && isNextBestWorst) {
        slots.push({
          left: pages[i],
          right: null,
          startIdx: i,
          endIdx: i,
          label: 'Page ' + i
        });
        i += 1;
        continue;
      }
      var rightPage = i + 1 < pages.length - 1 ? pages[i + 1] : null;
      slots.push({
        left: pages[i],
        right: rightPage,
        startIdx: i,
        endIdx: rightPage ? i + 1 : i,
        label: 'Pages ' + i + (rightPage ? '-' + (i + 1) : '')
      });
      i += rightPage ? 2 : 1;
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
