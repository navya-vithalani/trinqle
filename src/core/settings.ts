import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import type { ScaleDisplayType } from '../data/types'
import { CURRENT_SCHEMA_VERSION } from '../data/types'
import { DEFAULT_THEME_ID, resolveThemeId } from '../themes/registry'
import { DEFAULT_NOTIFICATION_PREFS, type NotificationPrefs } from './notifications/types'
import { triggerNativeOrWebHaptic, type HapticFeedbackKind } from './native/haptics'
import type { VoiceMode } from './voice/types'
import {
  DEFAULT_GREETING_SETTINGS,
  sanitizeGreetingSettings,
  type GreetingSettings,
} from './greetingPrefs'

export type { BackupSchedulePreset as BackupSchedule }
export type DateFormatPreset = 'dmy' | 'mdy' | 'ymd'
export type HeatmapMarkerMode = 'face' | 'sticker' | 'swatch'
export type CalendarLayerMode = 'completion' | 'rating' | 'cycle' | 'custom'
export type BackupSchedulePreset = 'daily' | 'weekly' | 'monthly' | 'off'
export type CompanionMode = 'roaming' | 'resting' | 'plain' | 'hidden'

export interface CompanionPosition {
  xRatio: number
  yRatio: number
}

export interface ScheduledChapterStart {
  startDate: string // YYYY-MM-DD
  lengthDays: number // 20..45
  title?: string
  openingQuoteText?: string
  openingQuoteAuthor?: string
}

export interface DayIdentifierToggles {
  sticker: boolean
  word: boolean
  colour: boolean
}

export interface ModuleToggles {
  cycle: boolean
  qotd: boolean
  trackingExtras: {
    streaks: boolean
    targets: boolean
  }
}

export interface AppSettings {
  schemaVersion: number
  userName: string
  themeId: string
  characterId: string
  characterName: string
  // Independent Day & Review settings (v3 section 14.4)
  dayStartsAt: string // HH:mm (default '03:00')
  dayReviewStart: string // HH:mm (default '21:00')
  dayReviewEnd: string // HH:mm (default '03:00')
  dayReviewAlwaysOpen: boolean
  weekStart: 'Monday' | 'Sunday'
  timeFormat: '12h' | '24h'
  dateFormat: DateFormatPreset
  haptics: boolean
  tagRatingDisplay: ScaleDisplayType
  dayIdentifiers: DayIdentifierToggles
  modules: ModuleToggles
  cyclePredictions: boolean
  cycleDisclaimerSeen: boolean
  qotdThemes: string[]
  qotdReminderTime: string | null
  notifications: NotificationPrefs
  heatmapMarker: HeatmapMarkerMode
  calendarLayer: CalendarLayerMode
  ceremonyTime: string // HH:mm e.g. '09:00'
  ceremonyReminder: boolean
  backupSchedule: BackupSchedulePreset
  lastBackupAt: number | null
  lastFullBackupAt: number | null
  lastDataBackupAt: number | null
  onboardingDone: boolean
  firstNightPromptShown: boolean
  pendingNextChapterFromId: string | null
  scheduledChapterStart: ScheduledChapterStart | null
  voiceMode: VoiceMode
  companionMode: CompanionMode
  companionPosition: CompanionPosition | null
  widgetEnabled: boolean
  greetingSettings: GreetingSettings
  // Device-local PIN & lock keys (never exported in backups)
  pinHash: string | null
  pinSalt: string | null
  pinLockMinutes: number
  pinFailCount: number
  pinLockedUntil: number | null
  pinBlockScreenshots: boolean
  pinRecoveryQuestion: string | null
  pinRecoveryHash: string | null
  pinRecoverySalt: string | null
}

export const DEFAULT_QOTD_THEMES: string[] = []

export const DEFAULT_APP_SETTINGS: AppSettings = {
  schemaVersion: CURRENT_SCHEMA_VERSION,
  userName: '',
  themeId: DEFAULT_THEME_ID,
  characterId: 'white-cat',
  characterName: 'Piqsie',
  dayStartsAt: '03:00',
  dayReviewStart: '21:00',
  dayReviewEnd: '03:00',
  dayReviewAlwaysOpen: false,
  weekStart: 'Monday',
  timeFormat: '12h',
  dateFormat: 'dmy',
  haptics: true,
  tagRatingDisplay: 'triangles',
  dayIdentifiers: {
    sticker: true,
    word: false,
    colour: false,
  },
  modules: {
    cycle: false,
    qotd: true,
    trackingExtras: {
      streaks: false,
      targets: false,
    },
  },
  cyclePredictions: true,
  cycleDisclaimerSeen: false,
  qotdThemes: [...DEFAULT_QOTD_THEMES],
  qotdReminderTime: null,
  notifications: { ...DEFAULT_NOTIFICATION_PREFS },
  heatmapMarker: 'face',
  calendarLayer: 'completion',
  ceremonyTime: '09:00',
  ceremonyReminder: true,
  backupSchedule: 'weekly',
  lastBackupAt: null,
  lastFullBackupAt: null,
  lastDataBackupAt: null,
  onboardingDone: false,
  firstNightPromptShown: false,
  pendingNextChapterFromId: null,
  scheduledChapterStart: null,
  voiceMode: 'off',
  companionMode: 'resting',
  companionPosition: null,
  widgetEnabled: true,
  greetingSettings: {
    ...DEFAULT_GREETING_SETTINGS,
    topics: { ...DEFAULT_GREETING_SETTINGS.topics },
    customLines: [],
  },
  pinHash: null,
  pinSalt: null,
  pinLockMinutes: 1,
  pinFailCount: 0,
  pinLockedUntil: null,
  pinBlockScreenshots: false,
  pinRecoveryQuestion: null,
  pinRecoveryHash: null,
  pinRecoverySalt: null,
}

export const SETTING_DB_KEYS: Record<keyof AppSettings, string> = {
  schemaVersion: 'schemaVersion',
  userName: 'user_name',
  themeId: 'themeId',
  characterId: 'characterId',
  characterName: 'characterName',
  dayStartsAt: 'day_starts_at',
  dayReviewStart: 'day_review_start',
  dayReviewEnd: 'day_review_end',
  dayReviewAlwaysOpen: 'day_review_always_open',
  weekStart: 'week_start',
  timeFormat: 'time_format',
  dateFormat: 'dateFormat',
  haptics: 'haptics',
  tagRatingDisplay: 'tagRatingDisplay',
  dayIdentifiers: 'dayIdentifiers',
  modules: 'modules',
  cyclePredictions: 'cyclePredictions',
  cycleDisclaimerSeen: 'cycleDisclaimerSeen',
  qotdThemes: 'qotdThemes',
  qotdReminderTime: 'qotdReminderTime',
  notifications: 'notifications',
  heatmapMarker: 'heatmapMarker',
  calendarLayer: 'calendarLayer',
  ceremonyTime: 'ceremonyTime',
  ceremonyReminder: 'ceremonyReminder',
  backupSchedule: 'backupSchedule',
  lastBackupAt: 'last_backup_timestamp',
  lastFullBackupAt: 'last_full_backup_timestamp',
  lastDataBackupAt: 'last_data_backup_timestamp',
  onboardingDone: 'onboardingDone',
  firstNightPromptShown: 'firstNightPromptShown',
  pendingNextChapterFromId: 'pendingNextChapterFromId',
  scheduledChapterStart: 'scheduledChapterStart',
  voiceMode: 'voiceMode',
  companionMode: 'companionMode',
  companionPosition: 'companionPosition',
  widgetEnabled: 'widgetEnabled',
  greetingSettings: 'greetingSettings',
  pinHash: 'pinHash',
  pinSalt: 'pinSalt',
  pinLockMinutes: 'pinLockMinutes',
  pinFailCount: 'pinFailCount',
  pinLockedUntil: 'pinLockedUntil',
  pinBlockScreenshots: 'pinBlockScreenshots',
  pinRecoveryQuestion: 'pinRecoveryQuestion',
  pinRecoveryHash: 'pinRecoveryHash',
  pinRecoverySalt: 'pinRecoverySalt',
}

export const DEVICE_LOCAL_SETTING_KEYS: ReadonlySet<string> = new Set([
  'pinHash',
  'pinSalt',
  'pinLockMinutes',
  'pinFailCount',
  'pinLockedUntil',
  'pinBlockScreenshots',
  'pinRecoveryQuestion',
  'pinRecoveryHash',
  'pinRecoverySalt',
  'native_notifications_enabled',
  'native_auto_backup_enabled',
  'native_auto_backup_last_at',
  'native_auto_backup_last_date',
  'native_auto_backup_last_file',
  'native_auto_backup_error',
])

const SENSITIVE_SETTING_RE = /(token|vapid|secret|push|apikey|^pin[_A-Z])/i

export function isDeviceLocalSettingKey(key: string): boolean {
  return DEVICE_LOCAL_SETTING_KEYS.has(key) || SENSITIVE_SETTING_RE.test(key)
}

type SettingsListener = () => void
const settingsListeners = new Set<SettingsListener>()

export function subscribeSettings(listener: SettingsListener): () => void {
  settingsListeners.add(listener)
  return () => {
    settingsListeners.delete(listener)
  }
}

export function notifySettingsChanged(): void {
  for (const listener of settingsListeners) {
    listener()
  }
}

export function parseHourFromHHMM(hhmm: string | undefined, fallback: number): number {
  if (!hhmm || typeof hhmm !== 'string') return fallback
  const [hStr] = hhmm.split(':')
  const h = parseInt(hStr, 10)
  if (isNaN(h) || h < 0 || h > 23) return fallback
  return h
}

const MONTH_ABBR = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

export interface UserDateFormatOptions {
  includeDay?: boolean
  includeYear?: boolean
  monthStyle?: 'numeric' | 'short' | 'long'
  weekday?: 'short'
  preset?: DateFormatPreset
}

let activeDateFormat: DateFormatPreset = DEFAULT_APP_SETTINGS.dateFormat
let activeTimeFormat: AppSettings['timeFormat'] = DEFAULT_APP_SETTINGS.timeFormat
let activeHapticsEnabled: boolean = DEFAULT_APP_SETTINGS.haptics

export function formatDateByPreset(
  dateStr: string,
  preset: DateFormatPreset = 'dmy',
  options: UserDateFormatOptions = {}
): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return dateStr
  const [y, mStr, dStr] = dateStr.split('-')
  const mIdx = parseInt(mStr, 10) - 1
  const dNum = parseInt(dStr, 10)
  const includeDay = options.includeDay !== false
  const includeYear = options.includeYear !== false
  const month =
    options.monthStyle === 'numeric'
      ? mStr
      : options.monthStyle === 'long'
        ? MONTH_NAMES[mIdx] || mStr
        : MONTH_ABBR[mIdx] || mStr

  let result: string
  if (preset === 'ymd') {
    result = includeYear
      ? `${y}-${mStr}${includeDay ? `-${dStr}` : ''}`
      : includeDay
        ? `${mStr}-${dStr}`
        : month
  } else {
    const day = includeDay ? String(dNum) : ''
    const year = includeYear ? y : ''
    if (preset === 'mdy') {
      result = [month, day].filter(Boolean).join(' ')
      if (year) result = `${result}, ${year}`
    } else {
      result = [day, month, year].filter(Boolean).join(' ')
    }
  }

  if (options.weekday === 'short') {
    const weekday = new Date(Date.UTC(Number(y), mIdx, dNum)).getUTCDay()
    const weekdayName = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][weekday]
    result = `${weekdayName}, ${result}`
  }
  return result
}

export function formatDateForUser(
  dateStr: string,
  options: UserDateFormatOptions = {}
): string {
  return formatDateByPreset(dateStr, options.preset || activeDateFormat, options)
}

export function getActiveDateFormat(): DateFormatPreset {
  return activeDateFormat
}

export function formatHeaderLogicalDate(
  logicalDateStr: string,
  preset: DateFormatPreset = activeDateFormat
): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(logicalDateStr)) return logicalDateStr
  const [y, mStr, dStr] = logicalDateStr.split('-').map(Number)
  const shortDate = formatDateByPreset(logicalDateStr, preset, { includeYear: false })
  const weekday = new Date(Date.UTC(y, mStr - 1, dStr)).getUTCDay()
  const weekdayName = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][weekday]
  return `${shortDate} · ${weekdayName}`
}

export function formatDateTimeForUser(value: number | string | Date): string {
  const date = value instanceof Date ? value : new Date(value)
  if (!Number.isFinite(date.getTime())) return String(value)
  const dateStr = [
    String(date.getFullYear()).padStart(4, '0'),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
  const timeStr = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`
  return `${formatDateForUser(dateStr)} · ${formatTimeByPreference(timeStr, activeTimeFormat)}`
}

export function triggerHapticTick(
  enabled: boolean,
  durationMs = 15,
  kind: HapticFeedbackKind = 'tick',
  minIntervalMs = 0
): void {
  triggerNativeOrWebHaptic(enabled, durationMs, kind, minIntervalMs)
}

export function triggerHapticIfEnabled(
  durationMs = 15,
  kind: HapticFeedbackKind = 'tick',
  minIntervalMs = 0
): void {
  triggerNativeOrWebHaptic(activeHapticsEnabled, durationMs, kind, minIntervalMs)
}

export function formatTimeByPreference(t: string, timeFormat: '12h' | '24h' = '12h'): string {
  if (!t || !t.includes(':')) return t
  const [hStr, mStr = '00'] = t.split(':')
  const parsedH = parseInt(hStr, 10)
  const parsedM = parseInt(mStr, 10)
  if (!Number.isFinite(parsedH) || !Number.isFinite(parsedM)) return t
  const hNorm = ((parsedH % 24) + 24) % 24
  const mNorm = Math.max(0, Math.min(59, parsedM))
  const mPadded = String(mNorm).padStart(2, '0')
  if (timeFormat === '24h') {
    return `${String(hNorm).padStart(2, '0')}:${mPadded}`
  }
  const ampm = hNorm >= 12 ? 'PM' : 'AM'
  const h12 = hNorm % 12 || 12
  return `${h12}:${mPadded} ${ampm}`
}

function asBoolean(val: unknown, fallback: boolean): boolean {
  return typeof val === 'boolean' ? val : fallback
}

function asNullableString(val: unknown, fallback: string | null): string | null {
  if (val === null) return null
  return typeof val === 'string' ? val : fallback
}

function asNullableNumber(val: unknown, fallback: number | null): number | null {
  if (val === null) return null
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback
}

const HHMM_RE = /^([01]\d|2[0-3]):([0-5]\d)$/

function asHHMM(val: unknown, fallback: string): string {
  return typeof val === 'string' && HHMM_RE.test(val) ? val : fallback
}

export async function loadAppSettings(db: TrinqleDB = defaultDb): Promise<AppSettings> {
  const rows = await db.settings.toArray()
  const map = new Map<string, unknown>(rows.map((r) => [r.key, r.value]))

  const schemaVersion =
    typeof map.get('schemaVersion') === 'number'
      ? (map.get('schemaVersion') as number)
      : DEFAULT_APP_SETTINGS.schemaVersion

  const userName =
    typeof map.get('user_name') === 'string'
      ? (map.get('user_name') as string)
      : DEFAULT_APP_SETTINGS.userName

  const themeId = resolveThemeId(
    typeof map.get('themeId') === 'string' ? (map.get('themeId') as string) : DEFAULT_THEME_ID
  )

  const characterId =
    typeof map.get('characterId') === 'string' && (map.get('characterId') as string).trim()
      ? (map.get('characterId') as string)
      : DEFAULT_APP_SETTINGS.characterId

  const characterName =
    typeof map.get('characterName') === 'string' && (map.get('characterName') as string).trim()
      ? (map.get('characterName') as string)
      : DEFAULT_APP_SETTINGS.characterName

  const dayStartsAt = asHHMM(map.get('day_starts_at'), DEFAULT_APP_SETTINGS.dayStartsAt)
  const dayReviewStart = asHHMM(map.get('day_review_start'), DEFAULT_APP_SETTINGS.dayReviewStart)
  const dayReviewEnd = asHHMM(map.get('day_review_end'), DEFAULT_APP_SETTINGS.dayReviewEnd)
  const dayReviewAlwaysOpen = asBoolean(
    map.get('day_review_always_open'),
    DEFAULT_APP_SETTINGS.dayReviewAlwaysOpen
  )

  const rawWeek = map.get('week_start') ?? map.get('weekStart')
  const weekStart: 'Monday' | 'Sunday' =
    rawWeek === 'Sunday' || rawWeek === 0 ? 'Sunday' : 'Monday'

  const rawTime = map.get('time_format') ?? map.get('timeFormat')
  const timeFormat: '12h' | '24h' =
    rawTime === '24-hour' || rawTime === '24h' ? '24h' : '12h'

  const rawDateFormat = map.get('dateFormat')
  const dateFormat: DateFormatPreset =
    rawDateFormat === 'mdy' || rawDateFormat === 'ymd' ? rawDateFormat : 'dmy'
  activeDateFormat = dateFormat
  activeTimeFormat = timeFormat

  const rawDayId = (map.get('dayIdentifiers') || {}) as Partial<DayIdentifierToggles>
  const dayIdentifiers: DayIdentifierToggles = {
    sticker: asBoolean(rawDayId.sticker, DEFAULT_APP_SETTINGS.dayIdentifiers.sticker),
    word: asBoolean(rawDayId.word, DEFAULT_APP_SETTINGS.dayIdentifiers.word),
    colour: asBoolean(rawDayId.colour, DEFAULT_APP_SETTINGS.dayIdentifiers.colour),
  }

  const rawModules = (map.get('modules') || {}) as Partial<ModuleToggles>
  const rawExtras = (rawModules.trackingExtras || {}) as Partial<ModuleToggles['trackingExtras']>
  const modules: ModuleToggles = {
    cycle: asBoolean(rawModules.cycle, DEFAULT_APP_SETTINGS.modules.cycle),
    qotd: asBoolean(rawModules.qotd, DEFAULT_APP_SETTINGS.modules.qotd),
    trackingExtras: {
      streaks: asBoolean(rawExtras.streaks, DEFAULT_APP_SETTINGS.modules.trackingExtras.streaks),
      targets: asBoolean(rawExtras.targets, DEFAULT_APP_SETTINGS.modules.trackingExtras.targets),
    },
  }

  const rawQotdThemes = map.get('qotdThemes')
  const qotdThemes = Array.isArray(rawQotdThemes)
    ? rawQotdThemes.filter((t): t is string => typeof t === 'string')
    : [...DEFAULT_APP_SETTINGS.qotdThemes]

  const rawNotifsObj =
    map.get('notifications') && typeof map.get('notifications') === 'object' && !Array.isArray(map.get('notifications'))
      ? (map.get('notifications') as Record<string, unknown>)
      : {}
  const notifications: NotificationPrefs = {
    dailyReminder: asBoolean(rawNotifsObj.dailyReminder, DEFAULT_NOTIFICATION_PREFS.dailyReminder),
    dailyReminderTime: asHHMM(rawNotifsObj.dailyReminderTime, DEFAULT_NOTIFICATION_PREFS.dailyReminderTime),
    mondayInsights: asBoolean(rawNotifsObj.mondayInsights, DEFAULT_NOTIFICATION_PREFS.mondayInsights ?? false),
    mondayInsightsTime: asHHMM(rawNotifsObj.mondayInsightsTime, DEFAULT_NOTIFICATION_PREFS.mondayInsightsTime || '09:00'),
    qotdReminder: asBoolean(rawNotifsObj.qotdReminder, DEFAULT_NOTIFICATION_PREFS.qotdReminder ?? true),
    qotdReminderTime: asHHMM(rawNotifsObj.qotdReminderTime, DEFAULT_NOTIFICATION_PREFS.qotdReminderTime || '10:00'),
    chapterEnding: asBoolean(rawNotifsObj.chapterEnding, DEFAULT_NOTIFICATION_PREFS.chapterEnding),
    ceremonyReminder: asBoolean(rawNotifsObj.ceremonyReminder, DEFAULT_NOTIFICATION_PREFS.ceremonyReminder ?? true),
    ceremonyTime: asHHMM(rawNotifsObj.ceremonyTime, DEFAULT_NOTIFICATION_PREFS.ceremonyTime || '09:00'),
    ceremonyTargetDate: asNullableString(rawNotifsObj.ceremonyTargetDate, DEFAULT_NOTIFICATION_PREFS.ceremonyTargetDate ?? '') ?? '',
    chapterPlannedEndDate:
      typeof rawNotifsObj.chapterPlannedEndDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(rawNotifsObj.chapterPlannedEndDate)
        ? rawNotifsObj.chapterPlannedEndDate
        : undefined,
  }

  const rawHeatmapMarker = map.get('heatmapMarker')
  const heatmapMarker: HeatmapMarkerMode =
    rawHeatmapMarker === 'sticker' || rawHeatmapMarker === 'swatch' ? rawHeatmapMarker : 'face'

  const rawCalendarLayer = map.get('calendarLayer')
  const calendarLayer: CalendarLayerMode =
    rawCalendarLayer === 'rating' || rawCalendarLayer === 'cycle' || rawCalendarLayer === 'custom'
      ? rawCalendarLayer
      : 'completion'

  const rawBackupSchedule = map.get('backupSchedule')
  const backupSchedule: BackupSchedulePreset =
    rawBackupSchedule === 'daily' || rawBackupSchedule === 'monthly' || rawBackupSchedule === 'off'
      ? rawBackupSchedule
      : 'weekly'

  const haptics = asBoolean(map.get('haptics'), DEFAULT_APP_SETTINGS.haptics)
  activeHapticsEnabled = haptics

  const rawTagRatingDisplay = map.get('tagRatingDisplay')
  const tagRatingDisplay: ScaleDisplayType =
    rawTagRatingDisplay === 'stars' ||
    rawTagRatingDisplay === 'blocks' ||
    rawTagRatingDisplay === 'slider' ||
    rawTagRatingDisplay === 'triangles'
      ? rawTagRatingDisplay
      : DEFAULT_APP_SETTINGS.tagRatingDisplay

  const rawVoiceMode = map.get('voiceMode')
  const voiceMode: VoiceMode =
    rawVoiceMode === 'on' || rawVoiceMode === 'offline' || rawVoiceMode === 'online_first'
      ? 'on'
      : 'off'

  const rawCompanionMode = map.get('companionMode')
  const companionMode: CompanionMode =
    rawCompanionMode === 'roaming' ||
    rawCompanionMode === 'plain' ||
    rawCompanionMode === 'hidden'
      ? rawCompanionMode
      : 'resting'

  const rawCompanionPos = map.get('companionPosition')
  let companionPosition: CompanionPosition | null = null
  if (rawCompanionPos && typeof rawCompanionPos === 'object') {
    const posObj = rawCompanionPos as Partial<CompanionPosition>
    if (
      typeof posObj.xRatio === 'number' &&
      Number.isFinite(posObj.xRatio) &&
      typeof posObj.yRatio === 'number' &&
      Number.isFinite(posObj.yRatio)
    ) {
      companionPosition = {
        xRatio: Math.min(1, Math.max(0, posObj.xRatio)),
        yRatio: Math.min(1, Math.max(0, posObj.yRatio)),
      }
    }
  }

  const greetingSettings = sanitizeGreetingSettings(map.get('greetingSettings'))

  const rawSched = map.get('scheduledChapterStart') as Partial<ScheduledChapterStart> | null | undefined
  const scheduledChapterStart: ScheduledChapterStart | null =
    rawSched &&
    typeof rawSched === 'object' &&
    typeof rawSched.startDate === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(rawSched.startDate)
      ? {
          startDate: rawSched.startDate,
          lengthDays:
            typeof rawSched.lengthDays === 'number' && Number.isFinite(rawSched.lengthDays)
              ? Math.max(20, Math.min(45, Math.round(rawSched.lengthDays)))
              : 28,
          ...(typeof rawSched.title === 'string' && rawSched.title.trim()
            ? { title: rawSched.title.trim() }
            : {}),
          ...(typeof rawSched.openingQuoteText === 'string' && rawSched.openingQuoteText.trim()
            ? { openingQuoteText: rawSched.openingQuoteText.trim() }
            : {}),
          ...(typeof rawSched.openingQuoteAuthor === 'string' && rawSched.openingQuoteAuthor.trim()
            ? { openingQuoteAuthor: rawSched.openingQuoteAuthor.trim() }
            : {}),
        }
      : null

  return {
    schemaVersion,
    userName,
    themeId,
    characterId,
    characterName,
    dayStartsAt,
    dayReviewStart,
    dayReviewEnd,
    dayReviewAlwaysOpen,
    weekStart,
    timeFormat,
    dateFormat,
    haptics,
    tagRatingDisplay,
    dayIdentifiers,
    modules,
    cyclePredictions: asBoolean(map.get('cyclePredictions'), DEFAULT_APP_SETTINGS.cyclePredictions),
    cycleDisclaimerSeen: asBoolean(
      map.get('cycleDisclaimerSeen'),
      DEFAULT_APP_SETTINGS.cycleDisclaimerSeen
    ),
    qotdThemes,
    qotdReminderTime: asNullableString(map.get('qotdReminderTime'), null),
    notifications,
    heatmapMarker,
    calendarLayer,
    ceremonyTime: asHHMM(map.get('ceremonyTime'), DEFAULT_APP_SETTINGS.ceremonyTime),
    ceremonyReminder: asBoolean(
      map.get('ceremonyReminder'),
      DEFAULT_APP_SETTINGS.ceremonyReminder
    ),
    backupSchedule,
    lastBackupAt: asNullableNumber(
      map.get('last_backup_timestamp') ?? map.get('lastBackupAt'),
      null
    ),
    lastFullBackupAt: asNullableNumber(map.get('last_full_backup_timestamp'), null),
    lastDataBackupAt: asNullableNumber(map.get('last_data_backup_timestamp'), null),
    onboardingDone: asBoolean(map.get('onboardingDone'), DEFAULT_APP_SETTINGS.onboardingDone),
    firstNightPromptShown: asBoolean(
      map.get('firstNightPromptShown'),
      DEFAULT_APP_SETTINGS.firstNightPromptShown
    ),
    pendingNextChapterFromId: asNullableString(map.get('pendingNextChapterFromId'), null),
    scheduledChapterStart,
    voiceMode,
    companionMode,
    companionPosition,
    widgetEnabled: asBoolean(map.get('widgetEnabled'), DEFAULT_APP_SETTINGS.widgetEnabled),
    greetingSettings,
    pinHash: asNullableString(map.get('pinHash'), null),
    pinSalt: asNullableString(map.get('pinSalt'), null),
    pinLockMinutes: (() => {
      const raw = map.get('pinLockMinutes')
      return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0
        ? Math.floor(raw)
        : DEFAULT_APP_SETTINGS.pinLockMinutes
    })(),
    pinFailCount: (() => {
      const raw = map.get('pinFailCount')
      return typeof raw === 'number' && Number.isFinite(raw) && raw >= 0 ? Math.floor(raw) : 0
    })(),
    pinLockedUntil: (() => {
      const raw = asNullableNumber(map.get('pinLockedUntil'), null)
      return raw !== null && Number.isFinite(raw) && raw >= 0 ? raw : null
    })(),
    pinBlockScreenshots: asBoolean(map.get('pinBlockScreenshots'), false),
    pinRecoveryQuestion: asNullableString(map.get('pinRecoveryQuestion'), null),
    pinRecoveryHash: asNullableString(map.get('pinRecoveryHash'), null),
    pinRecoverySalt: asNullableString(map.get('pinRecoverySalt'), null),
  }
}

export async function saveAppSetting<K extends keyof AppSettings>(
  key: K,
  value: AppSettings[K],
  db: TrinqleDB = defaultDb
): Promise<void> {
  const dbKey = SETTING_DB_KEYS[key]
  const normalizedValue =
    key === 'themeId' && typeof value === 'string' ? (resolveThemeId(value) as AppSettings[K]) : value

  await db.settings.put({ key: dbKey, value: normalizedValue })
  if (key === 'dateFormat') activeDateFormat = normalizedValue as DateFormatPreset
  if (key === 'timeFormat') activeTimeFormat = normalizedValue as AppSettings['timeFormat']
  if (key === 'haptics') activeHapticsEnabled = Boolean(normalizedValue)
  if (key === 'dayStartsAt') {
    void import('../data/repositories/FactsRepository').then((m) => m.scheduleFullFactsRebuild(db))
  }
  notifySettingsChanged()
}

export async function updateAppSettings(
  patch: Partial<AppSettings>,
  db: TrinqleDB = defaultDb
): Promise<void> {
  const writes: Array<{ key: string; value: unknown }> = []
  for (const [k, v] of Object.entries(patch) as Array<[keyof AppSettings, unknown]>) {
    if (v === undefined) continue
    const dbKey = SETTING_DB_KEYS[k]
    if (!dbKey) continue
    const val = k === 'themeId' && typeof v === 'string' ? resolveThemeId(v) : v
    writes.push({ key: dbKey, value: val })
  }
  if (writes.length > 0) {
    await db.settings.bulkPut(writes)
    if (patch.dateFormat) activeDateFormat = patch.dateFormat
    if (patch.timeFormat) activeTimeFormat = patch.timeFormat
    if (typeof patch.haptics === 'boolean') activeHapticsEnabled = patch.haptics
    if (patch.dayStartsAt) {
      void import('../data/repositories/FactsRepository').then((m) => m.scheduleFullFactsRebuild(db))
    }
    notifySettingsChanged()
  }
}
