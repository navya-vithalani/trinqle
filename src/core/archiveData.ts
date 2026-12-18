import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import type {
  Chapter,
  ChapterFrozen,
  ChapterPhoto,
  Day,
  Entry,
  Item,
  Trinket,
} from '../data/types'
import { buildDayHighlightSentence } from './highlights'
import { logicalDateFromBoundary } from './logicalDay'
import { getDefaultMediaFileAdapter } from './media'

export interface ArchivePhotoRecord {
  id: string
  url: string
  date?: string
  caption?: string
  createdAt: number
}

export interface ArchiveDayPreview {
  day: Day
  highlightPreview: string
  isReadOnly: boolean
}

export interface ArchiveBundleData {
  closedChapters: Chapter[]
  greatDays: ArchiveDayPreview[]
  toughDays: ArchiveDayPreview[]
  photos: ArchivePhotoRecord[]
}

export async function loadFrozenChapterForViewer(
  chapterId: string,
  db: TrinqleDB = defaultDb
): Promise<{ frozen?: ChapterFrozen; photos: ChapterPhoto[] }> {
  const [frozen, photos] = await Promise.all([
    db.chapterFrozen.get(chapterId),
    db.chapterPhotos.where('chapterId').equals(chapterId).filter((p) => !p.deletedAt).toArray(),
  ])
  photos.sort((a, b) => a.order - b.order)
  return { frozen, photos }
}

export async function loadArchiveBundle(db: TrinqleDB = defaultDb): Promise<ArchiveBundleData> {
  const [allChapters, allDays, allEntries, allCaptures, allTrinkets, allItems, allMedia, allChapterPhotos] =
    await Promise.all([
      db.chapters.orderBy('startDate').toArray(),
      db.days.filter((d) => !d.deletedAt).toArray(),
      db.entries.filter((e) => !e.deletedAt).toArray(),
      db.captures.filter((c) => !c.deletedAt).toArray(),
      db.trinkets.filter((t) => !t.deletedAt).toArray(),
      db.items.filter((i) => !i.deletedAt).toArray(),
      db.media.filter((m) => !m.deletedAt && m.kind === 'photo').toArray(),
      db.chapterPhotos.filter((p) => !p.deletedAt).toArray(),
    ])

  const closedChapters = allChapters
    .filter((c) => !c.deletedAt && c.status === 'closed')
    .sort((a, b) => b.startDate.localeCompare(a.startDate))

  const trinketsById = new Map<string, Trinket>(allTrinkets.map((t) => [t.id, t]))
  const itemsById = new Map<string, Item>(allItems.map((i) => [i.id, i]))
  const entriesByDate = new Map<string, Entry[]>()
  for (const e of allEntries) {
    entriesByDate.set(e.date, [...(entriesByDate.get(e.date) ?? []), e])
  }
  const capturesByDate = new Map<string, typeof allCaptures>()
  for (const c of allCaptures) {
    capturesByDate.set(c.date, [...(capturesByDate.get(c.date) ?? []), c])
  }

  const closedRanges = closedChapters.map((c) => ({
    start: c.startDate,
    end: c.endDate || c.plannedEndDate,
  }))
  const isDateClosed = (date: string) =>
    closedRanges.some((r) => date >= r.start && date <= r.end)

  const toPreview = (day: Day): ArchiveDayPreview => {
    const autoHighlight =
      day.highlight ||
      buildDayHighlightSentence({
        date: day.date,
        entries: entriesByDate.get(day.date) ?? [],
        captures: capturesByDate.get(day.date) ?? [],
        trinketsById,
        itemsById,
      }) ||
      ''
    return {
      day,
      highlightPreview: autoHighlight,
      isReadOnly: isDateClosed(day.date),
    }
  }

  const sortedDaysDesc = [...allDays].sort((a, b) => b.date.localeCompare(a.date))
  const greatDays = sortedDaysDesc
    .filter((d) => typeof d.dayRating === 'number' && d.dayRating >= 4)
    .map(toPreview)
  const toughDays = sortedDaysDesc
    .filter((d) => typeof d.dayRating === 'number' && d.dayRating <= 2)
    .map(toPreview)

  const adapter = getDefaultMediaFileAdapter()
  const photos: ArchivePhotoRecord[] = []

  for (const rec of allMedia) {
    const pathToRead = rec.thumbPath || rec.path
    const blob = await adapter.readFile(pathToRead).catch(() => null)
    if (blob && typeof URL !== 'undefined') {
      photos.push({
        id: rec.id,
        url: URL.createObjectURL(blob),
        date: logicalDateFromBoundary(new Date(rec.takenAt || rec.createdAt), '03:00'),
        caption: rec.caption,
        createdAt: rec.createdAt,
      })
    }
  }

  for (const cp of allChapterPhotos) {
    if (cp.blob instanceof Blob && typeof URL !== 'undefined') {
      photos.push({
        id: `cp:${cp.id}`,
        url: URL.createObjectURL(cp.blob),
        caption: cp.caption,
        createdAt: cp.createdAt,
      })
    }
  }

  photos.sort((a, b) => b.createdAt - a.createdAt)

  return {
    closedChapters,
    greatDays,
    toughDays,
    photos,
  }
}
