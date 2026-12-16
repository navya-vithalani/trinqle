import type { ColorKey } from '../core/colors'

/**
 * Data model types for Trinqle v2 (schemaVersion 2).
 * Every entity (except Day, Setting, and ChapterFrozen) contains `{ id: UUID, createdAt, updatedAt, deletedAt? }`.
 */

export const WORDS_LIBRARY_ID = 'lib_words'
export const WORDS_LIBRARY_NAME = 'Words'
export const CURRENT_SCHEMA_VERSION = 2

export interface BaseRecord {
  id: string
  createdAt: number
  updatedAt: number
  deletedAt?: number
}

export interface Section extends BaseRecord {
  name: string
  icon: string
  order: number
  validFrom?: string | null
  validTo?: string | null
}

export interface ShowWhenRule {
  // Answer-based condition
  partId?: string
  op?: 'eq' | 'truthy' | 'in'
  value?: unknown
  // Cycle condition
  cycleActive?: boolean
  // Date-based conditions (exactly one condition per rule)
  weekdays?: number[] // 0 = Sunday .. 6 = Saturday
  chapterDay?: { from: 'start' | 'end'; days: number[] } // 1-indexed
  monthDays?: number[] // 1..31 (clamped to month length)
  yearDate?: { month: number; day: number } // month 1..12, day 1..31
  date?: string // YYYY-MM-DD (once)
}

export interface Question extends BaseRecord {
  sectionId: string
  parentId?: string
  label: string
  icon?: string
  order: number
  repeats: boolean
  showWhen?: ShowWhenRule
  validFrom?: string | null
  validTo?: string | null
}

export type PartKind = 'yesno' | 'scale' | 'number' | 'text' | 'timerange' | 'library'
export type PartLevel = 'core' | 'extra'

export type PartTracking =
  | { mode: 'yesno'; want: 'yes' | 'no' }
  | { mode: 'compare'; op: 'gte' | 'lte' | 'eq'; value: number }
  | { mode: 'duration'; op: 'gte' | 'lte' | 'eq'; minutes: number }
  | { mode: 'window'; start: string; end: string; toleranceMin: number }

export interface YesNoConfig {
  tracking?: PartTracking
}

export type ScaleDisplayType = 'stars' | 'slider' | 'blocks' | 'faces'

export const FIXED_SCALE_DIVISIONS: Record<ScaleDisplayType, number> = {
  slider: 10,
  blocks: 10,
  stars: 5,
  faces: 5,
}

export function getFixedScaleDivisions(display?: string): number {
  if (display === 'stars' || display === 'faces' || display === 'blocks' || display === 'slider') {
    return FIXED_SCALE_DIVISIONS[display]
  }
  return FIXED_SCALE_DIVISIONS.slider
}

export interface ScaleConfig {
  display: ScaleDisplayType
  divisions: number
  icon?: string
  tracking?: PartTracking
}

export interface NumberConfig {
  unit?: string
  min?: number
  max?: number
  step?: number
  aggregate?: 'sum' | 'mean'
  tracking?: PartTracking
}

export interface TextConfig {
  multiline?: boolean
}

export interface TimeRangeConfig {
  snapMinutes?: number
  tracking?: PartTracking
}

export interface LibraryConfig {
  libraryId: string
  multi: boolean
  creatable: boolean
}

export type PartConfig =
  | YesNoConfig
  | ScaleConfig
  | NumberConfig
  | TextConfig
  | TimeRangeConfig
  | LibraryConfig
  | Record<string, unknown>

export interface Part extends BaseRecord {
  questionId: string
  kind: PartKind
  label: string
  order: number
  level: PartLevel
  gate?: boolean
  showWhen?: ShowWhenRule
  showOnCycle?: boolean
  showInCalendar?: boolean
  config: PartConfig
  validFrom?: string | null
  validTo?: string | null
}

export interface Library extends BaseRecord {
  name: string
  retired?: boolean
}

export interface Item extends BaseRecord {
  libraryId: string
  name: string
  retired?: boolean
  mergedInto?: string
}

export type DayRating = 1 | 2 | 3 | 4 | 5

export interface Day {
  date: string // Primary Key YYYY-MM-DD
  chapterId: string
  title?: string
  highlights?: string
  dayRating?: DayRating
  stickerId?: string
  wordItemId?: string
  colorKey?: ColorKey
  backfilled: boolean
  filledAt: number
  editedAt?: number
  updatedAt: number
  tz: string
  deletedAt?: number
}

export interface TimeRangeValue {
  start: string // HH:mm
  end: string // HH:mm
  crossesMidnight: boolean
  startDayOffset?: number // 0 = current day, -1 = wrapped into previous evening
}

export type AnswerValue =
  | boolean
  | number
  | string
  | TimeRangeValue
  | string[] // Item IDs for library answers
  | null

export interface Answer extends BaseRecord {
  date: string
  questionId: string
  partId: string
  instance: number
  value: AnswerValue
}

export interface AnswerLink extends BaseRecord {
  answerId: string
  date: string
  libraryId: string
  itemId: string
}

export interface Cycle extends BaseRecord {
  startDate: string
  endDate?: string
}

export interface ReflectionBlock {
  id: string
  kind: 'preset' | 'custom' | 'answer'
  presetKey?: string
  title: string
  text: string
  source?: {
    date: string
    partId: string
    questionLabel: string
  }
  order: number
  createdAt: number
  updatedAt: number
}

export interface ChapterReflections {
  version: 1
  blocks: ReflectionBlock[]
}

export interface FormSnapshotData {
  sections: Section[]
  questions: Question[]
  parts: Part[]
  libraries: Library[]
}

export interface FrozenChartModel {
  chartId: string
  type: string
  series: unknown[]
  axes?: unknown
  labels?: string[]
  rendererVersion: number
  model?: unknown
}

export interface QotdEntry extends BaseRecord {
  date: string // Unique YYYY-MM-DD
  promptText: string
  theme: string
  answer?: string | null
  rerollCount: number
  doneAt?: number
}

export interface SavedChartSpec {
  chartType: 'yesno' | 'scale_number' | 'timerange' | 'text' | 'library_part' | 'library_item' | 'line' | 'scatter' | 'polar_clock' | 'day_lines'
  partId?: string
  questionId?: string
  libraryId?: string
  itemId?: string
  outcomeKey?: string
  factorKey?: string
  lag?: number
  range?: 'chapter' | 'all' | 'custom'
  startDate?: string
  endDate?: string
  filters?: Record<string, unknown>
}

export interface SavedChart extends BaseRecord {
  kind: 'premade' | 'custom'
  title?: string
  spec: SavedChartSpec
  starred: boolean
  onHome: boolean
  homeOrder?: number
}

export type BookPickType = 'highlight' | 'qotd' | 'insight' | 'chart' | 'photo'

export interface BookPick extends BaseRecord {
  chapterId: string
  type: BookPickType
  ref: string | SavedChartSpec // day date, qotd entry id, insight id, or chart spec
  order: number
}

export interface ChapterPhoto extends BaseRecord {
  chapterId: string
  blob: Blob
  order: number
  caption?: string
  isCover: boolean
}

export interface FrozenFormDiffItem {
  kind: 'section' | 'question' | 'part'
  id: string
  label: string
  change: 'added' | 'retired' | 'modified'
}

export interface FrozenDayIdentifierStrip {
  date: string
  title?: string
  highlights?: string
  dayRating?: DayRating
  stickerId?: string
  wordText?: string
  colorKey?: ColorKey
}

export interface FrozenDayLineSession {
  partId: string
  label: string
  questionLabel?: string
  colorIndex?: number
  startMinutes: number
  endMinutes: number
}

export interface FrozenDayLine {
  date: string
  sessions: FrozenDayLineSession[]
}

export interface FrozenTargetStat {
  partId: string
  label: string
  questionLabel: string
  targetLabel: string
  hits: number
  totalDays: number
  hitRatePct: number
  currentStreak: number
}

export interface ChapterFrozen {
  chapterId: string // Primary Key
  schemaVersion: number
  rendererVersion: number
  title?: string
  summary?: string
  startDate: string
  endDate: string
  themeId: string
  characterId: string
  bookThemeId?: string
  pageList?: BookSectionKind[]
  overviewStatKeys?: BookOverviewStatKey[]
  selectedOverviewStats?: Array<{ key: BookOverviewStatKey; label: string; value: string }>
  backCoverText?: string
  openingQuote?: ChapterQuote
  closingQuote?: ChapterQuote
  bestWorstPicks?: { best: string[]; worst: string[] }
  pickedPhotoIds?: string[]
  overviewStats: {
    daysFilled: number
    totalDays: number
    completionRate: number
    avgDayRating?: number
    metricStats?: Record<string, {
      metricKey: string
      n: number
      mean: number
      median: number
      min: number
      max: number
      fillRate: number
    }>
  }
  daysPerRating: Record<DayRating, number>
  highlights: Array<{
    date: string
    title?: string
    highlights: string
    dayRating?: DayRating
    stickerId?: string
    wordText?: string
    colorKey?: ColorKey
    showText?: boolean
    showTitle?: boolean
    showIdentifier?: boolean
  }>
  qotdEntries: QotdEntry[]
  reflections: ReflectionBlock[]
  insights: Insight[]
  charts: FrozenChartModel[]
  dayStrip: FrozenDayIdentifierStrip[]
  dayLines: FrozenDayLine[]
  targetStats?: FrozenTargetStat[]
  qotdSummary?: { totalAnswered: number; distinctThemes: number }
  formSnapshotStart: FormSnapshotData
  formSnapshotEnd: FormSnapshotData
  formDiff: FrozenFormDiffItem[]
  themeTokens: Record<string, unknown>
}

export type BookSectionKind =
  | 'cover'
  | 'overview'
  | 'day_strip'
  | 'highlights'
  | 'qotd'
  | 'reflections'
  | 'photos'
  | 'charts'
  | 'day_lines'
  | 'targets'
  | 'insights'
  | 'best_worst'
  | 'form_diff'
  | 'back_cover'

export type BookOverviewStatKey =
  | 'days_filled'
  | 'completion'
  | 'average_rating'
  | 'rating_counts'
  | 'longest_streak'
  | 'highlights_written'
  | 'qotd_answered'
  | 'photos_added'

export const DEFAULT_CHAPTER_BOOK_PAGE_LIST: readonly BookSectionKind[] = [
  'cover',
  'overview',
  'day_strip',
  'highlights',
  'qotd',
  'reflections',
  'photos',
  'charts',
  'day_lines',
  'targets',
  'insights',
  'best_worst',
  'form_diff',
  'back_cover',
]

export const DEFAULT_CHAPTER_OVERVIEW_STATS: readonly BookOverviewStatKey[] = [
  'days_filled',
  'completion',
  'average_rating',
]

export interface ChapterQuote {
  text: string
  name: string
  date: string
}

export interface HighlightDisplayPrefs {
  text?: boolean
  title?: boolean
  identifier?: boolean
}

export type ChapterStatus = 'open' | 'closed'

export interface Chapter extends BaseRecord {
  title?: string
  summary?: string
  startDate: string
  plannedEndDate: string
  endDate?: string
  status: ChapterStatus
  themeId: string
  characterId: string
  bookThemeId?: string
  backCoverText?: string
  bookPageList?: BookSectionKind[]
  overviewStatKeys?: BookOverviewStatKey[]
  highlightDisplay?: Record<string, HighlightDisplayPrefs>
  openingQuote?: ChapterQuote
  closingQuote?: ChapterQuote
  bestWorstPicks?: { best: string[]; worst: string[] }
  previewCount?: number
  reflections?: ChapterReflections
  formSnapshotStart?: FormSnapshotData
  closedAt?: number
}

export interface Baseline extends BaseRecord {
  metricKey: string
  weekdayMean: number[]
  weekdaySd: number[]
  n: number
  asOfChapterId: string
}

export interface Run extends BaseRecord {
  at: number
  trigger: 'sunday' | 'manual'
  windowStart: string
  windowEnd: string
  nGenerated: number
  nAboveBar: number
  bar: number
}

export interface Insight extends BaseRecord {
  runId: string
  signature: string
  kind: 'numeric' | 'text' | 'target'
  payload: {
    headline?: string
    facts: string[]
    evidenceDays: { date: string; title?: string; highlights?: string }[]
    highlightPhrase?: string
    chartSpec?: SavedChartSpec
  }
  sureness: number
  surprise: number
  score: number
  rating?: 1 | 2 | 3 | 4 | 5
  status: 'active' | 'discarded'
}

export interface Sticker extends BaseRecord {
  name: string
  mime: string
  blob?: Blob | string
  builtin: boolean
}

export interface Setting {
  key: string
  value: unknown
}

export interface FormPack {
  formatVersion: number
  kind: 'form-pack'
  name: string
  aliases?: Record<string, string>
  libraries: {
    id: string
    name: string
    items: string[]
  }[]
  sections: {
    id: string
    name: string
    icon: string
    order: number
  }[]
  questions: {
    id: string
    sectionId: string
    parentId?: string
    label: string
    icon?: string
    order: number
    repeats: boolean
    showWhen?: ShowWhenRule
    parts: {
      id: string
      kind: PartKind
      label: string
      order: number
      level: PartLevel
      gate?: boolean
      showWhen?: ShowWhenRule
      showOnCycle?: boolean
      showInCalendar?: boolean
      config: PartConfig
    }[]
  }[]
}
