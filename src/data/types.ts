import type { ColorKey } from '../core/colors'
import type { TimeAnchor, TimeValue } from '../core/timeValue'

export const WORDS_LIBRARY_ID = 'lib_words'
export const WORDS_LIBRARY_NAME = 'Words'
export const CURRENT_SCHEMA_VERSION = 4
export const MAX_PINNED_CAPTURE_TRINKETS = 3
export const MAX_ENTRY_NESTING_DEPTH = 3

export interface BaseRecord {
  id: string
  createdAt: number
  updatedAt: number
  deletedAt?: number
}

export interface EffectiveInterval {
  from: string // YYYY-MM-DD
  to?: string | null // YYYY-MM-DD (exclusive end date when retired)
}

export interface EffectiveDatedRecord extends BaseRecord {
  validFrom: string // YYYY-MM-DD
  validTo?: string | null // YYYY-MM-DD (exclusive end date when retired)
  activeIntervals?: EffectiveInterval[]
}

export type UnderlineStyle = 'solid' | 'dotted' | 'dashed' | 'wavy' | 'double'
export type JarLayout = 'tiles' | 'form'
export type JarDefaultView = JarLayout // alias for legacy v1 import types only
export type TrinketShape =
  | 'circle'
  | 'square'
  | 'triangle'
  | 'star'
  | 'hexagon'
  | 'diamond'
  | 'blob'
  | 'squircle'
  | 'scallop'
  | 'shield'
  | 'leaf'
  | 'pebble'
  | 'cloud'
  | 'clover'
  | 'octagon'
  | 'arch'
export const TRINKET_SHAPES: readonly TrinketShape[] = [
  'circle',
  'square',
  'triangle',
  'star',
  'hexagon',
  'diamond',
  'blob',
  'squircle',
  'scallop',
  'shield',
  'leaf',
  'pebble',
  'cloud',
  'clover',
  'octagon',
  'arch',
] as const
export const DEFAULT_TRINKET_SHAPE: TrinketShape = 'circle'
export type ScaleDisplayType = 'stars' | 'slider' | 'blocks' | 'triangles'
export type QubitLevel = 'core' | 'extra'

export const FIXED_SCALE_DIVISIONS: Record<ScaleDisplayType, number> = {
  slider: 10,
  blocks: 10,
  stars: 5,
  triangles: 7,
}

export function getFixedScaleDivisions(display?: string): number {
  if (display === 'triangles' || display === 'faces') {
    return FIXED_SCALE_DIVISIONS.triangles
  }
  if (display === 'stars' || display === 'blocks' || display === 'slider') {
    return FIXED_SCALE_DIVISIONS[display]
  }
  return FIXED_SCALE_DIVISIONS.slider
}

export type ShowWhenOp = 'eq' | 'truthy' | 'in'

export interface ShowWhenRule {
  weekdays?: number[] // 0 = Sun .. 6 = Sat
  monthDays?: number[] // 1..31
  chapterDay?: { from: 'start' | 'end'; days: number[] } // 1-indexed
  yearDate?: { month: number; day: number } // month 1..12, day 1..31
  date?: string // YYYY-MM-DD
  cycleActive?: boolean
  timeWindow?: { from: string; to: string } // HH:mm
  answer?: {
    qubitId: string
    op: ShowWhenOp
    value?: unknown
  }
}

export interface StudioImportShowWhenRule extends Omit<ShowWhenRule, 'answer'> {
  answer?: {
    qubitKey: string
    op: ShowWhenOp
    value?: unknown
  }
}

export type QubitTracking =
  | { mode: 'yesno'; want: 'yes' | 'no' }
  | { mode: 'compare'; op: 'gte' | 'lte' | 'eq'; value: number }
  | { mode: 'duration'; op: 'gte' | 'lte' | 'eq'; minutes: number }
  | { mode: 'window'; start: string; end: string; toleranceMin: number }

export type QubitKind =
  | 'yesno'
  | 'choice'
  | 'scale'
  | 'number'
  | 'text'
  | 'time'
  | 'library'
  | 'media'
  | 'voice'
  | 'link'

export type NumberAggregate = 'sum' | 'avg' | 'last'

export type ChoiceMode = 'single' | 'multi'
export type ChoiceDisplay = 'buttons' | 'dropdown'
export type ChoiceUnansweredMode = 'no' | 'null'

export interface ChoiceOption {
  id: string
  title: string
  importKey?: string
  retired?: boolean
}

export interface ChoiceQubitConfig {
  mode: ChoiceMode
  display: ChoiceDisplay
  options: ChoiceOption[]
  unansweredOnSavedDay?: ChoiceUnansweredMode // default 'no'
}

export type YesNoUnansweredMode = 'null' | 'no' | 'yes'

export interface YesNoQubitConfig {
  noOnSavedDay?: boolean // legacy 2-way field: true/undefined = 'no', false = 'null'
  unansweredOnSavedDay?: YesNoUnansweredMode // explicit 3-way behavior on saved day ('null' | 'no' | 'yes')
  tracking?: QubitTracking
}

export function getYesNoUnansweredMode(
  config?: QubitConfig | Partial<YesNoQubitConfig> | Record<string, unknown>
): YesNoUnansweredMode {
  const mode = config && (config as Partial<YesNoQubitConfig>).unansweredOnSavedDay
  if (mode === 'null' || mode === 'no' || mode === 'yes') {
    return mode
  }
  return config && (config as Partial<YesNoQubitConfig>).noOnSavedDay === false ? 'null' : 'no'
}

export function resolveYesNoDefaultBoolean(
  config?: QubitConfig | Partial<YesNoQubitConfig> | Record<string, unknown>
): boolean | null {
  const mode = getYesNoUnansweredMode(config)
  if (mode === 'yes') return true
  if (mode === 'no') return false
  return null
}

export interface ScaleQubitConfig {
  display: ScaleDisplayType
  tracking?: QubitTracking
}

export interface NumberQubitConfig {
  unit?: string
  min?: number
  max?: number
  step?: number
  aggregate?: NumberAggregate
  zeroOnSavedDay?: boolean
  tracking?: QubitTracking
}

export interface TextQubitConfig {
  multiline: boolean
  maxLength?: number
  tags?: boolean // default true
}

export interface TimeQubitConfig {
  anchor?: TimeAnchor
  tracking?: QubitTracking
}

export interface LibraryQubitConfig {
  libraryId: string
  multi: boolean
  creatable: boolean
  max?: number
  autofill?: string
}

export type MediaAllows = 'photo' | 'video' | 'both'

export interface MediaQubitConfig {
  allows: MediaAllows
  maxPhotos?: number
  maxSeconds?: number // default and hard limit 30 for video
}

export interface VoiceQubitConfig {
  maxSeconds?: number // default 300
}

export type LinkQubitConfig = Record<string, never>

export type QubitConfig =
  | YesNoQubitConfig
  | ChoiceQubitConfig
  | ScaleQubitConfig
  | NumberQubitConfig
  | TextQubitConfig
  | TimeQubitConfig
  | LibraryQubitConfig
  | MediaQubitConfig
  | VoiceQubitConfig
  | Record<string, unknown>

export interface Jar extends EffectiveDatedRecord {
  title: string
  description?: string
  icon: string
  color: ColorKey
  order: number
  layout: JarLayout
  showWhen?: ShowWhenRule
  importKey?: string
}

export type TrinketLabelConfig =
  | { mode: 'none' }
  | { mode: 'text' }
  | { mode: 'library'; libraryId: string }
  | { mode: 'auto'; source: 'qotd' }

export interface Trinket extends EffectiveDatedRecord {
  jarId: string
  title: string
  icon?: string
  shape?: TrinketShape
  order: number
  repeats: boolean
  label: TrinketLabelConfig
  children: string[] // trinket ids suggested first in 'Add inside'
  suggestOnTag: boolean
  tagLabel?: boolean // default true when label.mode === 'text' (false when mode === 'auto')
  pinToCapture?: boolean
  showWhen?: ShowWhenRule
  importKey?: string
}

export interface Qubit extends EffectiveDatedRecord {
  trinketId: string
  kind: QubitKind
  title: string
  order: number
  level: QubitLevel
  config: QubitConfig
  showInCalendar?: boolean
  showOnCycle?: boolean
  showWhen?: ShowWhenRule
  importKey?: string
}

export interface Library extends BaseRecord {
  name: string
  color: ColorKey
  underline: UnderlineStyle
  autoTag: boolean
  sinceOnEntryCreate?: boolean
  sinceOnManagerCreate?: boolean
  retired?: boolean
  importKey?: string
}

export interface Item extends BaseRecord {
  libraryId: string
  name: string
  aliases: string[]
  since?: string | null
  retired?: boolean
  mergedInto?: string
}

export type EntryLabelValue = { text: string } | { itemId: string }

export interface EntryLabelMeta {
  source: string
  promptId?: string
  rerolls?: number
}

export interface Entry extends BaseRecord {
  date: string // YYYY-MM-DD
  trinketId: string
  instance: number // 1-based display order among this trinket's entries on date
  at?: string // YYYY-MM-DDTHH:mm (earliest start across own time answers)
  source?: string
  externalId?: string
  parentEntryId?: string
  label?: EntryLabelValue
  labelMeta?: EntryLabelMeta
  starred?: boolean
  practice?: boolean
}

export interface EntryLink extends BaseRecord {
  fromEntryId: string
  toEntryId: string
  fromDate: string // YYYY-MM-DD of fromEntryId
  label?: string
  sourceType?: 'answer' | 'entryLabel'
  sourceId?: string
  range?: { start: number; end: number }
  quote?: string
  practice?: boolean
}

export interface MediaAnswerValue {
  mediaIds: string[]
}

export interface LinkAnswerValue {
  url: string
  title?: string
}

export type AnswerValue =
  | boolean
  | number
  | string
  | string[] // Item IDs for library qubits
  | TimeValue
  | MediaAnswerValue
  | LinkAnswerValue
  | null

export interface Answer extends BaseRecord {
  entryId: string
  date: string // denormalized from Entry.date
  trinketId: string // denormalized from Entry.trinketId
  qubitId: string
  value: AnswerValue
  practice?: boolean
}

export interface AnswerLink extends BaseRecord {
  answerId: string
  date: string
  libraryId: string
  itemId: string
  practice?: boolean
}

export type CaptureType = 'text' | 'voice' | 'photo' | 'video'
export type CaptureStatus = 'inbox' | 'kept' | 'filed'

export interface Capture extends BaseRecord {
  at: number
  date: string // logical YYYY-MM-DD
  type: CaptureType
  label: string
  labelAuto: boolean
  text?: string
  mediaId?: string
  transcript?: string
  status: CaptureStatus
  practice?: boolean
}

export interface CaptureLink extends BaseRecord {
  captureId: string
  entryId: string
  date?: string
  usedAnswerId?: string
  range?: { start: number; end: number }
  practice?: boolean
}

export type MediaKind = 'photo' | 'video' | 'audio'
export type MediaSource = 'camera' | 'gallery' | 'recorder'

export interface MediaRecord extends BaseRecord {
  kind: MediaKind
  mime: string
  bytes: number
  durationSec?: number
  width?: number
  height?: number
  path: string
  thumbPath?: string
  takenAt: number
  source: MediaSource
  caption?: string
  practice?: boolean
}

export type SpanSourceType = 'answer' | 'entryLabel' | 'capture' | 'captureTranscript'

export interface Span extends BaseRecord {
  sourceType: SpanSourceType
  sourceId: string
  date: string
  start: number
  end: number
  quote: string
  itemId: string
  rating?: number // 0..10
  auto?: boolean
  rejected?: boolean
  practice?: boolean
}

export type DayRating = 1 | 2 | 3 | 4 | 5

export interface Day {
  date: string // PK YYYY-MM-DD
  chapterId?: string
  title?: string
  dayRating?: DayRating
  stickerId?: string
  wordItemId?: string
  colorKey?: ColorKey
  highlight?: string
  backfilled?: boolean
  savedAt?: number
  editedAt?: number
  updatedAt: number
  tz: string
  practice?: boolean
  deletedAt?: number
}

export interface ChapterQuote {
  text: string
  name: string
  date: string
}

export type ChapterStatus = 'open' | 'closed'

export interface Chapter extends BaseRecord {
  title?: string
  summary?: string
  startDate: string
  plannedEndDate: string
  endDate?: string
  status: ChapterStatus
  legacy?: boolean
  imported?: boolean
  themeId: string
  characterId: string
  bookThemeId?: string
  backCoverText?: string
  bookPageList?: string[]
  overviewStatKeys?: string[]
  bestWorstPicks?: { best: string[]; worst: string[] }
  openingQuote?: ChapterQuote
  closingQuote?: ChapterQuote
  closedAt?: number
}

export type V4BookSectionKind =
  | 'cover'
  | 'overview'
  | 'moments'
  | 'days_highlights'
  | 'reading_view'
  | 'day_lines'
  | 'charts'
  | 'insights'
  | 'photos'
  | 'back_cover'

export interface FrozenV4JarCount {
  jarId: string
  title: string
  color: ColorKey
  count: number
}

export interface FrozenV4DayCard {
  date: string
  title?: string
  dayRating?: DayRating
  highlightSentence: string
  stickerId?: string
  wordText?: string
  colorKey?: ColorKey
}

export interface FrozenV4StarredEntry {
  entryId: string
  date: string
  jarId: string
  jarTitle: string
  trinketId: string
  trinketTitle: string
  labelText: string
}

export interface FrozenV4MediaRef {
  id: string
  kind: MediaKind | 'chapter_photo'
  mime: string
  width?: number
  height?: number
  durationSec?: number
  caption?: string
  isCover?: boolean
  order?: number
  dataUrl?: string
  thumbDataUrl?: string
}

export interface FrozenV4DayLineSession {
  key: string
  label: string
  trinketTitle: string
  startOffsetMin: number
  endOffsetMin?: number
  isPoint?: boolean
  colorIndex: number
}

export interface FrozenV4DayLine {
  date: string
  sessions: FrozenV4DayLineSession[]
}

export interface FrozenV4ChartSnapshot {
  id: string
  title: string
  cardType: string
  spec: Record<string, unknown>
}

export interface FrozenV4DayRecord extends Day {
  highlightSentence?: string
  wordText?: string
}

export interface ChapterFrozenV4 {
  chapterId: string // PK
  schemaVersion: 4
  rendererVersion: number
  frozenAt: number
  title?: string
  summary?: string
  startDate: string
  endDate: string
  themeId: string
  characterId: string
  bookThemeId?: string
  backCoverText?: string
  pageList?: V4BookSectionKind[]
  openingQuote?: ChapterQuote
  closingQuote?: ChapterQuote
  studioSnapshot: {
    jars: Jar[]
    trinkets: Trinket[]
    qubits: Qubit[]
    libraries: Library[]
    items: Item[]
  }
  days: FrozenV4DayRecord[]
  entries: Entry[]
  answers: Answer[]
  entryLinks: EntryLink[]
  spans: Span[]
  captures: Capture[]
  facts: FactRow[]
  insights: Insight[]
  picks: BookPick[]
  mediaRefs: FrozenV4MediaRef[]
  overviewStats: {
    daysFilled: number
    savedDaysCount: number
    unsavedDaysCount: number
    unsavedDates: string[]
    totalDays: number
    completionRate: number
    avgDayRating?: number
    entriesCount: number
    daysPerRating: Record<DayRating, number>
    jarCounts: FrozenV4JarCount[]
  }
  bestDays: FrozenV4DayCard[]
  toughDays: FrozenV4DayCard[]
  starredEntries: FrozenV4StarredEntry[]
  dayLines: FrozenV4DayLine[]
  charts: FrozenV4ChartSnapshot[]
  themeTokens: Record<string, unknown>
}

export interface ChapterFrozen {
  chapterId: string // PK
  schemaVersion: number
  rendererVersion: number
  [key: string]: unknown
}

export interface ChapterPhoto extends BaseRecord {
  chapterId: string
  blob: Blob
  order: number
  caption?: string
  isCover: boolean
}

export interface BookPick extends BaseRecord {
  chapterId: string
  type: string
  ref: unknown
  order: number
}

export interface Cycle extends BaseRecord {
  startDate: string
  endDate?: string
}

export interface Sticker extends BaseRecord {
  name: string
  mime: string
  blob?: Blob | string
  builtin: boolean
}

export interface Insight extends BaseRecord {
  runId: string
  signature: string
  kind: string
  tier?: 'main' | 'curious'
  payload: Record<string, unknown>
  sureness: number
  surprise: number
  score: number
  rating?: 1 | 2 | 3 | 4 | 5
  status: 'active' | 'discarded'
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

export interface Baseline extends BaseRecord {
  metricKey: string
  weekdayMean: number[]
  weekdaySd: number[]
  n: number
  asOfChapterId: string
}

export interface SavedChart extends BaseRecord {
  kind: 'premade' | 'custom'
  title?: string
  spec: Record<string, unknown>
  starred: boolean
  onHome: boolean
  homeOrder?: number
}

export interface Setting {
  key: string
  value: unknown
}

export interface JarFormDraftEntry {
  localId: string
  entryId?: string // existing entry id if editing saved entry
  trinketId: string
  parentEntryId?: string
  label?: EntryLabelValue
  labelMeta?: EntryLabelMeta
  starred?: boolean
  answers: Record<string, AnswerValue> // keyed by qubitId
  deleted?: boolean
  loadedUpdatedAt?: number
}

export interface CopiedSpanSeed {
  start: number
  end: number
  quote: string
  itemId: string
  rating?: number
  auto?: boolean
  rejected?: boolean
}

export interface DraftSpanItem {
  id: string
  start: number
  end: number
  quote: string
  itemId: string
  rating?: number
  auto?: boolean
  rejected?: boolean
}

export interface CaptureAttachContext {
  captureId: string
  mode: 'file' | 'make' | 'attach'
  range?: { start: number; end: number }
  usedTextQubitId?: string
  usedMediaQubitId?: string
  moveExistingChildren?: boolean
  copiedSpans?: CopiedSpanSeed[]
}

export interface EntryDraftNodeSnapshot {
  localId: string
  entryId?: string
  trinketId: string
  starred: boolean
  labelText: string
  labelItemId: string
  labelMeta?: EntryLabelMeta
  answers: Record<string, AnswerValue>
  stagedSpansBySource?: Record<string, DraftSpanItem[]>
  linksToAdd: Array<{
    targetEntryId: string
    label?: string
    sourceType?: 'answer' | 'entryLabel'
    sourceId?: string
    range?: { start: number; end: number }
    quote?: string
  }>
  linksToRemove?: string[]
  deleted?: boolean
  children: EntryDraftNodeSnapshot[]
}

export interface EntryDraftPayload {
  draftId: string
  date: string
  trinketId: string
  entryId?: string
  parentEntryId?: string
  captureAttachContext?: CaptureAttachContext
  node: EntryDraftNodeSnapshot
  savedAsDraft?: boolean
  savedBaselineNode?: EntryDraftNodeSnapshot
  updatedAt: number
}

export interface JarFormDraft {
  id: string // `${jarId}::${date}`
  jarId: string
  date: string
  entries: JarFormDraftEntry[]
  savedBaselineEntries?: JarFormDraftEntry[]
  entryDraft?: EntryDraftPayload
  savedAsDraft?: boolean
  updatedAt: number
}

export interface FactTimeInterval {
  startOffsetMin: number
  endOffsetMin: number
}

export interface FactRow {
  date: string // PK YYYY-MM-DD
  chapterId?: string
  saved: boolean
  practice?: boolean
  legacy?: boolean
  dayRatingScore?: number | null
  metrics: Record<string, number | boolean | null>
  itemIds: string[]
  mergedTimeIntervals?: Record<string, FactTimeInterval[]>
  timePoints?: Record<string, number[]>
  entryRows: Array<{
    entryId: string
    trinketId: string
    parentEntryId?: string
    values: Record<string, number | boolean | null>
    itemIds: string[]
  }>
  builderVersion?: number
  updatedAt: number
}

export interface SearchIndexDoc {
  id: string
  kind: 'entry' | 'capture' | 'day'
  date: string
  refId: string
  tokens: string[]
  updatedAt: number
}

// Studio import/export JSON schema (architecture section 11)
export interface StudioImportLabel {
  mode: 'none' | 'text' | 'library'
  libraryKey?: string
}

export interface StudioImportQubit {
  key: string
  title: string
  kind: QubitKind
  level: QubitLevel
  showInCalendar?: boolean
  showOnCycle?: boolean
  showWhen?: StudioImportShowWhenRule
  config?: Record<string, unknown>
}

export interface StudioImportTrinket {
  key: string
  title: string
  icon?: string
  color?: ColorKey
  shape?: TrinketShape
  repeats?: boolean
  pinToCapture?: boolean
  suggestOnTag?: boolean
  tagLabel?: boolean
  label?: StudioImportLabel
  children?: string[]
  showWhen?: StudioImportShowWhenRule
  qubits: StudioImportQubit[]
}

export interface StudioImportJar {
  key: string
  title: string
  description?: string
  icon: string
  color: ColorKey
  layout?: JarLayout
  defaultView?: 'icons' | 'form'
  showWhen?: StudioImportShowWhenRule
  trinkets: StudioImportTrinket[]
}

export interface StudioImportLibrary {
  key: string
  name: string
  color: ColorKey
  underline: UnderlineStyle
  autoTag?: boolean
  sinceOnEntryCreate?: boolean
  sinceOnManagerCreate?: boolean
  retired?: boolean
  items?: Array<{ name: string; aliases?: string[]; since?: string }>
}

export interface StudioImportPreset {
  id:
    | 'qotd'
    | 'gratitude'
    | 'sleep-log'
    | 'mood-check-in'
    | 'photo-moment'
    | 'weekly-review'
  jarKey: string
  options?: { themes?: string[] }
}

export interface StudioImportFile {
  format: 'trinqle-studio'
  formatVersion: 1 | 2
  meta?: {
    name?: string
    description?: string
    author?: string
  }
  settings?: {
    dayStartsAt?: string
    dayReview?: { from?: string; to?: string; alwaysOpen?: boolean }
    // TEMP(v3.0.0 -> v3.0.1): Ignored legacy Studio JSON field; kept only to emit deprecation warning.
    capture?: { videoMaxSeconds?: number }
  }
  aliases?: Record<string, string>
  libraries?: StudioImportLibrary[]
  jars?: StudioImportJar[]
  presets?: StudioImportPreset[]
}
