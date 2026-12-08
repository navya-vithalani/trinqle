import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import { CURRENT_SCHEMA_VERSION } from '../data/types'
import { DEFAULT_THEME_ID, resolveThemeId } from '../themes/registry'
import { DEFAULT_NOTIFICATION_PREFS, type NotificationPrefs } from './notifications/types'
import { DEFAULT_WINDOW } from './logicalDay'
import { triggerNativeOrWebHaptic, type HapticFeedbackKind } from './native/haptics'
import type { VoiceCloudProvider, VoiceLocalProvider, VoiceMode } from './voice/types'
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
export type CompanionMode = 'roaming' | 'resting' | 'plain'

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
    addedLater: boolean
  }
}

export interface AppSettings {
  schemaVersion: number
  userName: string
  themeId: string
  characterId: string
  characterName: string
  formWindowStart: string // HH:mm
  formWindowEnd: string // HH:mm
  windowStartHour: number
  windowEndHour: number
  weekStart: 'Monday' | 'Sunday'
  timeFormat: '12h' | '24h'
  dateFormat: DateFormatPreset
  haptics: boolean
  dayIdentifiers: DayIdentifierToggles
  modules: ModuleToggles
  cyclePredictions: boolean
  cycleDisclaimerSeen: boolean
  qotdThemes: string[]
  qotdReminderTime: string | null
  notifications: NotificationPrefs
  heatmapMarker: HeatmapMarkerMode
  calendarLayer: CalendarLayerMode
  ceremonyTime: string // HH:mm e.g. "09:00"
  ceremonyReminder: boolean
  backupSchedule: BackupSchedulePreset
  lastBackupAt: number | null
  onboardingDone: boolean
  firstNightPromptShown: boolean
  // Voice dictation, companion capture & greeting settings (v2.2; API keys are strictly device-local)
  voiceMode: VoiceMode
  voiceOnlineEnabled: boolean
  voiceCloudProvider: VoiceCloudProvider
  voiceLocalProvider: VoiceLocalProvider
  voiceDeepgramApiKey: string | null
  voiceGroqApiKey: string | null
  companionMode: CompanionMode
  widgetEnabled: boolean
  greetingSettings: GreetingSettings
  // Device-local PIN & lock keys (Feature 21; never exported in backups)
  pinHash: string | null
  pinSalt: string | null
  pinLockMinutes: number
  pinFailCount: number
  pinLockedUntil: number | null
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
  formWindowStart: '21:00',
  formWindowEnd: '03:00',
  windowStartHour: DEFAULT_WINDOW.startHour,
  windowEndHour: DEFAULT_WINDOW.endHour,
  weekStart: 'Monday',
  timeFormat: '12h',
  dateFormat: 'dmy',
  haptics: true,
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
      addedLater: false,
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
  onboardingDone: false,
  firstNightPromptShown: false,
  voiceMode: 'off',
  voiceOnlineEnabled: false,
  voiceCloudProvider: 'deepgram',
  voiceLocalProvider: 'device',
  voiceDeepgramApiKey: null,
  voiceGroqApiKey: null,
  companionMode: 'resting',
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
  pinRecoveryQuestion: null,
  pinRecoveryHash: null,
  pinRecoverySalt: null,
}

/**
 * Canonical DB keys in `settings` store mapped to each `AppSettings` field.
 */
export const SETTING_DB_KEYS: Record<keyof AppSettings, string> = {
  schemaVersion: 'schemaVersion',
  userName: 'user_name',
  themeId: 'themeId',
  characterId: 'characterId',
  characterName: 'characterName',
  formWindowStart: 'form_window_start',
  formWindowEnd: 'form_window_end',
  windowStartHour: 'windowStartHour',
  windowEndHour: 'windowEndHour',
  weekStart: 'week_start',
  timeFormat: 'time_format',
  dateFormat: 'dateFormat',
  haptics: 'haptics',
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
  onboardingDone: 'onboardingDone',
  firstNightPromptShown: 'firstNightPromptShown',
  voiceMode: 'voiceMode',
  voiceOnlineEnabled: 'voiceOnlineEnabled',
  voiceCloudProvider: 'voiceCloudProvider',
  voiceLocalProvider: 'voiceLocalProvider',
  voiceDeepgramApiKey: 'voiceDeepgramApiKey',
  voiceGroqApiKey: 'voiceGroqApiKey',
  companionMode: 'companionMode',
  widgetEnabled: 'widgetEnabled',
  greetingSettings: 'greetingSettings',
  pinHash: 'pinHash',
  pinSalt: 'pinSalt',
  pinLockMinutes: 'pinLockMinutes',
  pinFailCount: 'pinFailCount',
  pinLockedUntil: 'pinLockedUntil',
  pinRecoveryQuestion: 'pinRecoveryQuestion',
  pinRecoveryHash: 'pinRecoveryHash',
  pinRecoverySalt: 'pinRecoverySalt',
}

/**
 * Keys that stay strictly on-device and are excluded from full backups and exports.
 */
export const DEVICE_LOCAL_SETTING_KEYS: ReadonlySet<string> = new Set([
  'pinHash',
  'pinSalt',
  'pinLockMinutes',
  'pinFailCount',
  'pinLockedUntil',
  'pinRecoveryQuestion',
  'pinRecoveryHash',
  'pinRecoverySalt',
  'native_auto_backup_enabled',
  'native_auto_backup_last_at',
  'native_auto_backup_last_date',
  'native_auto_backup_last_file',
  'native_auto_backup_error',
  'voiceDeepgramApiKey',
  'voiceGroqApiKey',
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

const LEGACY_THEME_STORAGE_KEY = 'trinqle_theme_id'
const LEGACY_DARK_STORAGE_KEY = 'trinqle_dark_mode'
const LEGACY_CHAR_STORAGE_KEY = 'trinqle_character_id'
const LEGACY_CUSTOM_CHARS_KEY = 'trinqle_custom_characters'
const LEGACY_FIRST_NIGHT_KEY = 'trinqle_first_night_prompt_shown'

function readLocalStorageSafe(key: string): string | null {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      return window.localStorage.getItem(key)
    }
    if (typeof globalThis.localStorage !== 'undefined') {
      return globalThis.localStorage.getItem(key)
    }
  } catch {
    // Ignore storage access failures
  }
  return null
}

function removeLocalStorageSafe(key: string): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key)
      return
    }
    if (typeof globalThis.localStorage !== 'undefined') {
      globalThis.localStorage.removeItem(key)
    }
  } catch {
    // Ignore storage access failures
  }
}

/**
 * Migrates any legacy localStorage preferences (`trinqle_theme_id`, `trinqle_dark_mode`,
 * `trinqle_character_id`, `trinqle_first_night_prompt_shown`) into the IndexedDB `settings` table.
 */
async function migrateLegacyPreferencesIfNeeded(
  map: Map<string, unknown>,
  db: TrinqleDB
): Promise<void> {
  const writes: Array<{ key: string; value: unknown }> = []

  const existingTheme = typeof map.get('themeId') === 'string' ? (map.get('themeId') as string) : null
  const legacyLsTheme = readLocalStorageSafe(LEGACY_THEME_STORAGE_KEY)
  const legacyLsDark = readLocalStorageSafe(LEGACY_DARK_STORAGE_KEY) === 'true'

  if (!existingTheme) {
    const resolved = resolveThemeId(legacyLsTheme || DEFAULT_THEME_ID, legacyLsDark)
    map.set('themeId', resolved)
    writes.push({ key: 'themeId', value: resolved })
  } else {
    const resolvedExisting = resolveThemeId(existingTheme, legacyLsDark)
    if (resolvedExisting !== existingTheme) {
      map.set('themeId', resolvedExisting)
      writes.push({ key: 'themeId', value: resolvedExisting })
    }
  }

  if (legacyLsTheme !== null) removeLocalStorageSafe(LEGACY_THEME_STORAGE_KEY)
  if (readLocalStorageSafe(LEGACY_DARK_STORAGE_KEY) !== null) removeLocalStorageSafe(LEGACY_DARK_STORAGE_KEY)

  const existingChar = map.get('characterId')
  const legacyLsChar = readLocalStorageSafe(LEGACY_CHAR_STORAGE_KEY)
  if ((typeof existingChar !== 'string' || !existingChar) && legacyLsChar) {
    map.set('characterId', legacyLsChar)
    writes.push({ key: 'characterId', value: legacyLsChar })
  }
  if (legacyLsChar !== null) removeLocalStorageSafe(LEGACY_CHAR_STORAGE_KEY)
  if (readLocalStorageSafe(LEGACY_CUSTOM_CHARS_KEY) !== null) {
    removeLocalStorageSafe(LEGACY_CUSTOM_CHARS_KEY)
  }

  const existingFirstNight = map.get('firstNightPromptShown')
  const legacyLsFirstNight = readLocalStorageSafe(LEGACY_FIRST_NIGHT_KEY)
  if (existingFirstNight === undefined && legacyLsFirstNight === 'true') {
    map.set('firstNightPromptShown', true)
    writes.push({ key: 'firstNightPromptShown', value: true })
  }
  if (legacyLsFirstNight !== null) removeLocalStorageSafe(LEGACY_FIRST_NIGHT_KEY)

  if (writes.length > 0) {
    await db.settings.bulkPut(writes)
  }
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

export async function loadAppSettings(db: TrinqleDB = defaultDb): Promise<AppSettings> {
  const rows = await db.settings.toArray()
  const map = new Map<string, unknown>(rows.map((r) => [r.key, r.value]))

  await migrateLegacyPreferencesIfNeeded(map, db)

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

  const savedStart = map.get('form_window_start')
  const savedEnd = map.get('form_window_end')
  const legacyStartH =
    typeof map.get('windowStartHour') === 'number'
      ? (map.get('windowStartHour') as number)
      : DEFAULT_APP_SETTINGS.windowStartHour
  const legacyEndH =
    typeof map.get('windowEndHour') === 'number'
      ? (map.get('windowEndHour') as number)
      : DEFAULT_APP_SETTINGS.windowEndHour

  const formWindowStart =
    typeof savedStart === 'string' && savedStart.includes(':')
      ? savedStart
      : `${String(legacyStartH).padStart(2, '0')}:00`
  const formWindowEnd =
    typeof savedEnd === 'string' && savedEnd.includes(':')
      ? savedEnd
      : `${String(legacyEndH).padStart(2, '0')}:00`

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
      addedLater: asBoolean(
        rawExtras.addedLater,
        DEFAULT_APP_SETTINGS.modules.trackingExtras.addedLater
      ),
    },
  }

  const rawQotdThemes = map.get('qotdThemes')
  const qotdThemes = Array.isArray(rawQotdThemes)
    ? rawQotdThemes.filter((t): t is string => typeof t === 'string')
    : [...DEFAULT_APP_SETTINGS.qotdThemes]

  const rawNotifs = (map.get('notifications') || {}) as Partial<NotificationPrefs>
  const notifications: NotificationPrefs = {
    ...DEFAULT_NOTIFICATION_PREFS,
    ...rawNotifs,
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

  const rawVoiceMode = map.get('voiceMode')
  const voiceMode: VoiceMode =
    rawVoiceMode === 'offline' || rawVoiceMode === 'online_first' ? rawVoiceMode : 'off'
  const rawCloudProvider = map.get('voiceCloudProvider')
  const voiceCloudProvider: VoiceCloudProvider =
    rawCloudProvider === 'groq' ? 'groq' : 'deepgram'
  const rawLocalProvider = map.get('voiceLocalProvider')
  const voiceLocalProvider: VoiceLocalProvider =
    rawLocalProvider === 'whisper' ? 'whisper' : 'device'
  const rawDeepgramKey = asNullableString(map.get('voiceDeepgramApiKey'), null)
  const rawGroqKey = asNullableString(map.get('voiceGroqApiKey'), null)

  const rawCompanionMode = map.get('companionMode')
  const companionMode: CompanionMode =
    rawCompanionMode === 'roaming' || rawCompanionMode === 'plain' ? rawCompanionMode : 'resting'

  const greetingSettings = sanitizeGreetingSettings(map.get('greetingSettings'))

  return {
    schemaVersion,
    userName,
    themeId,
    characterId,
    characterName,
    formWindowStart,
    formWindowEnd,
    windowStartHour: parseHourFromHHMM(formWindowStart, legacyStartH),
    windowEndHour: parseHourFromHHMM(formWindowEnd, legacyEndH),
    weekStart,
    timeFormat,
    dateFormat,
    haptics,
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
    ceremonyTime:
      typeof map.get('ceremonyTime') === 'string' &&
      /^([01]\d|2[0-3]):([0-5]\d)$/.test(String(map.get('ceremonyTime')))
        ? String(map.get('ceremonyTime'))
        : DEFAULT_APP_SETTINGS.ceremonyTime,
    ceremonyReminder: asBoolean(
      map.get('ceremonyReminder'),
      DEFAULT_APP_SETTINGS.ceremonyReminder
    ),
    backupSchedule,
    lastBackupAt: asNullableNumber(
      map.get('last_backup_timestamp') ?? map.get('lastBackupAt'),
      null
    ),
    onboardingDone: asBoolean(map.get('onboardingDone'), DEFAULT_APP_SETTINGS.onboardingDone),
    firstNightPromptShown: asBoolean(
      map.get('firstNightPromptShown'),
      DEFAULT_APP_SETTINGS.firstNightPromptShown
    ),
    voiceMode,
    voiceOnlineEnabled: asBoolean(
      map.get('voiceOnlineEnabled'),
      DEFAULT_APP_SETTINGS.voiceOnlineEnabled
    ),
    voiceCloudProvider,
    voiceLocalProvider,
    voiceDeepgramApiKey: rawDeepgramKey && rawDeepgramKey.trim() ? rawDeepgramKey.trim() : null,
    voiceGroqApiKey: rawGroqKey && rawGroqKey.trim() ? rawGroqKey.trim() : null,
    companionMode,
    widgetEnabled: asBoolean(map.get('widgetEnabled'), DEFAULT_APP_SETTINGS.widgetEnabled),
    greetingSettings,
    pinHash: asNullableString(map.get('pinHash'), null),
    pinSalt: asNullableString(map.get('pinSalt'), null),
    pinLockMinutes:
      typeof map.get('pinLockMinutes') === 'number'
        ? (map.get('pinLockMinutes') as number)
        : DEFAULT_APP_SETTINGS.pinLockMinutes,
    pinFailCount:
      typeof map.get('pinFailCount') === 'number' ? (map.get('pinFailCount') as number) : 0,
    pinLockedUntil: asNullableNumber(map.get('pinLockedUntil'), null),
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

  const writes: Array<{ key: string; value: unknown }> = [{ key: dbKey, value: normalizedValue }]
  if (key === 'formWindowStart' && typeof normalizedValue === 'string') {
    writes.push({ key: 'windowStartHour', value: parseHourFromHHMM(normalizedValue, 21) })
  } else if (key === 'formWindowEnd' && typeof normalizedValue === 'string') {
    writes.push({ key: 'windowEndHour', value: parseHourFromHHMM(normalizedValue, 3) })
  }

  await db.settings.bulkPut(writes)
  if (key === 'dateFormat') activeDateFormat = normalizedValue as DateFormatPreset
  if (key === 'timeFormat') activeTimeFormat = normalizedValue as AppSettings['timeFormat']
  if (key === 'haptics') activeHapticsEnabled = Boolean(normalizedValue)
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
    notifySettingsChanged()
  }
}
