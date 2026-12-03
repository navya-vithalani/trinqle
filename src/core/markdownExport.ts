import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import type { Answer, Chapter, Day, Item, Part, QotdEntry, Question, Section } from '../data/types'
import { DAY_RATING_LABELS, getColorSwatch } from './colors'
import { formatDateByPreset, formatTimeByPreference, loadAppSettings } from './settings'
import { getStickerById } from './stickers'
import { createZipArchive, type ZipFileInput } from './zip'

function safeSlug(raw: string): string {
  const slug = raw
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
  return slug || 'chapter'
}

function formatPartAnswerValue(
  part: Part,
  ans: Answer | undefined,
  itemNameMap: Map<string, string>,
  timeFormat: '12h' | '24h'
): string | null {
  if (!ans || ans.deletedAt) return null
  const v = ans.value
  if (v === null || v === undefined || v === '') return null

  if (part.kind === 'yesno') {
    if (typeof v !== 'boolean') return null
    return v ? 'Yes' : 'No'
  }
  if (part.kind === 'number') {
    if (typeof v !== 'number' || !Number.isFinite(v)) return null
    const unit = (part.config as { unit?: string } | undefined)?.unit
    return unit ? `${v} ${unit}` : String(v)
  }
  if (part.kind === 'scale') {
    if (typeof v !== 'number' || !Number.isFinite(v)) return null
    return `${v} / 10`
  }
  if (part.kind === 'text') {
    const s = String(v).trim()
    return s || null
  }
  if (part.kind === 'timerange') {
    const obj = v as { start?: string; end?: string; crossesMidnight?: boolean }
    if (!obj || typeof obj.start !== 'string' || typeof obj.end !== 'string') return null
    const startLabel = formatTimeByPreference(obj.start, timeFormat)
    const endLabel = formatTimeByPreference(obj.end, timeFormat)
    return `${startLabel} - ${endLabel}${obj.crossesMidnight ? ' (+1d)' : ''}`
  }
  if (part.kind === 'library') {
    const ids = Array.isArray(v) ? (v as string[]) : typeof v === 'string' ? [v] : []
    const names = ids.map((id) => itemNameMap.get(id) || id).filter(Boolean)
    return names.length > 0 ? names.join(', ') : null
  }
  if (typeof v === 'object') {
    return JSON.stringify(v)
  }
  return String(v)
}

function buildChapterMarkdown(params: {
  chapterTitle: string
  startDate?: string
  endDate?: string
  summary?: string
  openingQuote?: Chapter['openingQuote']
  closingQuote?: Chapter['closingQuote']
  reflections?: Chapter['reflections']
  days: Day[]
  answersByDate: Map<string, Answer[]>
  qotdByDate: Map<string, QotdEntry[]>
  sections: Section[]
  questions: Question[]
  parts: Part[]
  itemNameMap: Map<string, string>
  dateFormat: 'dmy' | 'mdy' | 'ymd'
  timeFormat: '12h' | '24h'
}): string {
  const {
    chapterTitle,
    startDate,
    endDate,
    summary,
    openingQuote,
    closingQuote,
    reflections,
    days,
    answersByDate,
    qotdByDate,
    sections,
    questions,
    parts,
    itemNameMap,
    dateFormat,
    timeFormat,
  } = params

  const lines: string[] = []
  lines.push(`# ${chapterTitle}`)
  if (startDate && endDate) {
    lines.push(
      `_${formatDateByPreset(startDate, dateFormat)} – ${formatDateByPreset(endDate, dateFormat)}_`
    )
  }
  lines.push('')

  if (summary?.trim()) {
    lines.push('## Summary')
    lines.push(summary.trim())
    lines.push('')
  }

  if (openingQuote?.text?.trim()) {
    lines.push(
      `> **Opening line:** "${openingQuote.text.trim()}" — ${openingQuote.name}, ${formatDateByPreset(openingQuote.date, dateFormat)}`
    )
    lines.push('')
  }

  if (closingQuote?.text?.trim()) {
    lines.push(
      `> **Closing line:** "${closingQuote.text.trim()}" — ${closingQuote.name}, ${formatDateByPreset(closingQuote.date, dateFormat)}`
    )
    lines.push('')
  }

  if (reflections && reflections.blocks.length > 0) {
    lines.push('## Reflections')
    for (const block of [...reflections.blocks].sort((a, b) => a.order - b.order)) {
      const heading = block.title?.trim() || 'Reflection'
      const dateNote = block.source?.date
        ? ` (${formatDateByPreset(block.source.date, dateFormat)})`
        : ''
      lines.push(`### ${heading}${dateNote}`)
      lines.push(block.text.trim())
      lines.push('')
    }
  }

  lines.push('## Daily Entries')
  lines.push('')

  const sortedSections = [...sections]
    .filter((s) => !s.deletedAt)
    .sort((a, b) => a.order - b.order)
  const sortedQuestions = [...questions]
    .filter((q) => !q.deletedAt)
    .sort((a, b) => a.order - b.order)
  const partsByQuestion = new Map<string, Part[]>()
  for (const p of [...parts].filter((x) => !x.deletedAt).sort((a, b) => a.order - b.order)) {
    const arr = partsByQuestion.get(p.questionId) || []
    arr.push(p)
    partsByQuestion.set(p.questionId, arr)
  }

  if (days.length === 0) {
    lines.push('_No logged entries yet._')
    lines.push('')
  }

  for (const day of days) {
    const dateLabel = formatDateByPreset(day.date, dateFormat, { weekday: 'short' })
    const titlePart = day.title?.trim() ? ` — ${day.title.trim()}` : ''
    lines.push(`### ${dateLabel}${titlePart}`)

    const metaBits: string[] = []
    if (day.dayRating) {
      metaBits.push(`Rating: ${DAY_RATING_LABELS[day.dayRating]} (${day.dayRating}/5)`)
    }
    if (day.stickerId) {
      const st = getStickerById(day.stickerId)
      if (st) metaBits.push(`Sticker: ${st.name}`)
    }
    if (day.wordItemId) {
      metaBits.push(`Word: ${itemNameMap.get(day.wordItemId) || day.wordItemId}`)
    }
    if (day.colorKey) {
      const sw = getColorSwatch(day.colorKey)
      if (sw) metaBits.push(`Colour: ${sw.label}`)
    }
    if (metaBits.length > 0) {
      lines.push(`- ${metaBits.join(' | ')}`)
    }

    if (day.highlights?.trim()) {
      lines.push('')
      lines.push(`**Highlights:** ${day.highlights.trim()}`)
    }

    const dayAnswers = (answersByDate.get(day.date) || []).filter((a) => !a.deletedAt)
    const answerByPartInstance = new Map<string, Answer>()
    for (const ans of dayAnswers) {
      answerByPartInstance.set(`${ans.partId}::${ans.instance}`, ans)
    }

    // Group printable lines by section -> question
    const answerLines: string[] = []
    const topQuestions = sortedQuestions.filter((q) => !q.parentId)
    const subQuestionsByParent = new Map<string, Question[]>()
    for (const q of sortedQuestions) {
      if (q.parentId) {
        const list = subQuestionsByParent.get(q.parentId) || []
        list.push(q)
        subQuestionsByParent.set(q.parentId, list)
      }
    }

    for (const sec of sortedSections) {
      const secQuestions = topQuestions.filter((q) => q.sectionId === sec.id)
      const secLines: string[] = []

      for (const q of secQuestions) {
        const qParts = partsByQuestion.get(q.id) || []
        const subQs = subQuestionsByParent.get(q.id) || []
        const allQPartIds = new Set<string>([
          ...qParts.map((p) => p.id),
          ...subQs.flatMap((sq) => (partsByQuestion.get(sq.id) || []).map((sp) => sp.id)),
        ])

        const instances = Array.from(
          new Set(dayAnswers.filter((a) => allQPartIds.has(a.partId)).map((a) => a.instance))
        ).sort((a, b) => a - b)

        for (const inst of instances) {
          const itemLines: string[] = []
          for (const p of qParts) {
            const val = formatPartAnswerValue(
              p,
              answerByPartInstance.get(`${p.id}::${inst}`),
              itemNameMap,
              timeFormat
            )
            if (val !== null) {
              itemLines.push(`  - ${p.label}: ${val}`)
            }
          }
          for (const sq of subQs) {
            for (const sp of partsByQuestion.get(sq.id) || []) {
              const val = formatPartAnswerValue(
                sp,
                answerByPartInstance.get(`${sp.id}::${inst}`),
                itemNameMap,
                timeFormat
              )
              if (val !== null) {
                itemLines.push(`  - ${sq.label} — ${sp.label}: ${val}`)
              }
            }
          }
          if (itemLines.length > 0) {
            const sessionSuffix = instances.length > 1 ? ` (Session ${inst})` : ''
            secLines.push(`- **${q.label}${sessionSuffix}**`)
            secLines.push(...itemLines)
          }
        }
      }

      if (secLines.length > 0) {
        answerLines.push(`#### ${sec.name}`)
        answerLines.push(...secLines)
      }
    }

    if (answerLines.length > 0) {
      lines.push('')
      lines.push(...answerLines)
    }

    const qotds = (qotdByDate.get(day.date) || []).filter((q) => !q.deletedAt && q.answer?.trim())
    for (const qotd of qotds) {
      lines.push('')
      lines.push(`**Question of the Day (${qotd.promptText}):**`)
      lines.push(qotd.answer!.trim())
    }

    lines.push('')
  }

  return lines.join('\n').replace(/\n{3,}/g, '\n\n').trim() + '\n'
}

/**
 * Generates a ZIP file containing one plain-language Markdown (.md) file per chapter
 * (plus any unassigned days if present) with chapter summary, reflections, and all daily writing.
 */
export async function exportWritingMarkdownZip(
  db: TrinqleDB = defaultDb
): Promise<{ filename: string; blob: Blob; filesCount: number; markdownFiles: Record<string, string> }> {
  const [chaptersRaw, daysRaw, answersRaw, sections, questions, parts, items, qotdRaw, settings] =
    await Promise.all([
      db.chapters.toArray(),
      db.days.toArray(),
      db.answers.toArray(),
      db.sections.toArray(),
      db.questions.toArray(),
      db.parts.toArray(),
      db.items.toArray(),
      db.qotdEntries.toArray(),
      loadAppSettings(db),
    ])

  const chapters = chaptersRaw
    .filter((c) => !c.deletedAt)
    .sort((a, b) => a.startDate.localeCompare(b.startDate))
  const days = daysRaw.filter((d) => !d.deletedAt).sort((a, b) => a.date.localeCompare(b.date))
  const answersByDate = new Map<string, Answer[]>()
  for (const ans of answersRaw) {
    if (ans.deletedAt) continue
    const list = answersByDate.get(ans.date) || []
    list.push(ans)
    answersByDate.set(ans.date, list)
  }
  const qotdByDate = new Map<string, QotdEntry[]>()
  for (const q of qotdRaw) {
    if (q.deletedAt) continue
    const list = qotdByDate.get(q.date) || []
    list.push(q)
    qotdByDate.set(q.date, list)
  }
  const itemNameMap = new Map<string, string>(items.map((it: Item) => [it.id, it.name]))

  const zipInputs: ZipFileInput[] = []
  const markdownFiles: Record<string, string> = {}
  const assignedDates = new Set<string>()

  chapters.forEach((ch, idx) => {
    const end = ch.endDate || ch.plannedEndDate
    const chDays = days.filter((d) => d.chapterId === ch.id || (d.date >= ch.startDate && d.date <= end))
    chDays.forEach((d) => assignedDates.add(d.date))
    const title = ch.title?.trim() || `Chapter ${idx + 1}`
    const md = buildChapterMarkdown({
      chapterTitle: title,
      startDate: ch.startDate,
      endDate: end,
      summary: ch.summary,
      openingQuote: ch.openingQuote,
      closingQuote: ch.closingQuote,
      reflections: ch.reflections,
      days: chDays,
      answersByDate,
      qotdByDate,
      sections,
      questions,
      parts,
      itemNameMap,
      dateFormat: settings.dateFormat,
      timeFormat: settings.timeFormat,
    })
    const fname = `${String(idx + 1).padStart(2, '0')}_${safeSlug(title)}.md`
    markdownFiles[fname] = md
    zipInputs.push({ name: fname, content: md })
  })

  const looseDays = days.filter((d) => !assignedDates.has(d.date))
  if (looseDays.length > 0) {
    const md = buildChapterMarkdown({
      chapterTitle: 'Unassigned Journal Entries',
      days: looseDays,
      answersByDate,
      qotdByDate,
      sections,
      questions,
      parts,
      itemNameMap,
      dateFormat: settings.dateFormat,
      timeFormat: settings.timeFormat,
    })
    markdownFiles['unassigned_entries.md'] = md
    zipInputs.push({ name: 'unassigned_entries.md', content: md })
  }

  if (zipInputs.length === 0) {
    const emptyMd = '# Trinqle Writing Export\n\nNo logged chapters or journal entries yet.\n'
    markdownFiles['README.md'] = emptyMd
    zipInputs.push({ name: 'README.md', content: emptyMd })
  }

  const bytes = createZipArchive(zipInputs)
  const blob = new Blob([bytes.buffer as ArrayBuffer], { type: 'application/zip' })
  return {
    filename: 'trinqle_writing_markdown.zip',
    blob,
    filesCount: zipInputs.length,
    markdownFiles,
  }
}
