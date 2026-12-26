import type { Chapter, ChapterFrozenV4, ChapterPhoto, Day, V4BookSectionKind } from '../data/types'
import type { Theme } from '../themes/types'

export const BOOK_PICK_MAX = {
  highlight: 10,
  qotd: 10,
  reflection: 10,
  chart: 8,
  insight: 8,
  photo: 10,
} as const

export const CSS_MULTICOLUMN_PAGE_BOX = {
  pageWidthPx: 320,
  pageHeightPx: 440,
  columnGapPx: 32,
  fontSizePx: 14,
  lineHeight: 1.55,
} as const

export type AnyBookSectionKind =
  | V4BookSectionKind
  | 'v4_overview'
  | 'v4_moments'
  | 'v4_days_highlights'
  | 'v4_reading_view'
  | 'v4_day_lines'
  | 'v4_charts'
  | 'v4_insights'
  | 'v4_photos'

export interface BookTocEntry {
  section: AnyBookSectionKind
  label: string
  pageIndex: number
  pageNumber: number
}

export interface BookRenderedPage {
  id: string
  pageNumber: number | null
  section: 'cover' | 'back_cover' | AnyBookSectionKind
  title?: string
  continuation?: boolean
  partIndex?: number
  partCount?: number
  data: unknown
}

export interface AssembledBook {
  chapterId: string
  title: string
  summary?: string
  startDate: string
  endDate: string
  theme: Theme
  characterId: string
  backCoverText?: string
  coverPhotoBlob?: Blob
  innerPageCount: number
  pages: BookRenderedPage[]
}

export interface DailyEntryPart {
  label: string
  valueText: string
  isLong?: boolean
}

export interface DailyEntrySubQuestion {
  prompt: string
  parts: DailyEntryPart[]
}

export interface DailyEntrySession {
  instance: number
  parts: DailyEntryPart[]
  subQuestions: DailyEntrySubQuestion[]
}

export interface DailyEntryQuestion {
  prompt: string
  sessions: DailyEntrySession[]
}

export interface DailyEntrySection {
  id: string
  name: string
  questions: DailyEntryQuestion[]
}

export interface DailyEntryDayLineItem {
  partId: string
  label: string
  questionLabel: string
  colorIndex: number
  startMinutes: number
  endMinutes: number
  rangeLabel: string
}

export interface ChapterDailyEntry {
  date: string
  formattedDate: string
  title?: string
  highlights?: string
  dayRating?: Day['dayRating']
  ratingLabel?: string
  ratingFaceUrl?: string
  word?: string
  colorLabel?: string
  colorHex?: string
  stickerName?: string
  stickerUrl?: string
  backfilled?: boolean
  edited?: boolean
  dayLines: DailyEntryDayLineItem[]
  sections: DailyEntrySection[]
  qotd?: {
    promptText: string
    answer: string
  }
}

export interface ChapterExportPayload {
  chapter: Chapter
  frozen?: ChapterFrozenV4
  photos: ChapterPhoto[]
  assembled: AssembledBook
  photoDataUrls: Record<string, string>
  characterSvgText?: string
  characterSideSvgText?: string
  dailyEntries: ChapterDailyEntry[]
}
