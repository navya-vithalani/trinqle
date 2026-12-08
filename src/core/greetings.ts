import greetingsData from '../content/greetings.json'
import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import { addDays, DEFAULT_WINDOW, isWindowOpen, logicalDate } from './logicalDay'
import { calculateChapterDuration } from './chapters'
import {
  DEFAULT_GREETING_SETTINGS,
  type GreetingSettings,
  type GreetingTone,
  type GreetingTopicKey,
} from './greetingPrefs'
import { loadAppSettings } from './settings'
import { buildDailyMetricsTable } from './metrics/calculator'

export interface GreetingContext {
  daysOfData: number
  loggingStreak: number
  missedYesterday: boolean
  missedDaysLast3: number
  filledToday: boolean
  formOpen: boolean
  windowEnd: string
  timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night'
  weekday: number // 0=Sun..6=Sat
  weekStart?: 'Monday' | 'Sunday'
  isWeekStart?: boolean
  chapterNumber: number
  chapterDay: number
  chapterDaysLeft: number
  periodActive: boolean
  periodDay: number
  memorableDayLast3: boolean
  backupDaysAgo: number
  userName?: string
  cycleModuleEnabled?: boolean
  qotdModuleEnabled?: boolean
  // Aliases (optional)
  mood3?: number
  moodDelta?: number
  sleep3Hours?: number
  sleepLowDays3?: number
  exerciseDays3?: number
  studyDays3?: number
  studyMinutes3?: number
  water3avg?: number
  [key: string]: unknown
}

export interface GreetingCondition {
  key: string
  op: '<' | '<=' | '>' | '>=' | '==' | '!=' | 'in'
  value: unknown
}

export interface GreetingRule {
  id: string
  priority: number
  topic?: GreetingTopicKey | 'general'
  when: GreetingCondition[]
  lines: string[]
  toneLines?: Partial<Record<GreetingTone, string[]>>
}

const RULE_TOPIC_MAP: Record<string, GreetingTopicKey | 'general'> = {
  'first-ever': 'general',
  'chapter-first-day': 'general',
  'chapter-ending': 'reminders',
  'sunday-insights': 'streaksProgress',
  'backup-due': 'reminders',
  'missed-many': 'reminders',
  'missed-yesterday': 'reminders',
  learning: 'streaksProgress',
  'filled-today': 'streaksProgress',
  'mood-up': 'streaksProgress',
  'mood-down': 'streaksProgress',
  'mood-low': 'streaksProgress',
  'mood-high': 'streaksProgress',
  'sleep-short': 'streaksProgress',
  'sleep-good': 'streaksProgress',
  'exercise-3': 'streaksProgress',
  'exercise-2': 'streaksProgress',
  'exercise-none': 'streaksProgress',
  'study-3': 'streaksProgress',
  'study-none': 'streaksProgress',
  'water-low': 'streaksProgress',
  'streak-30': 'streaksProgress',
  'streak-14': 'streaksProgress',
  'streak-7': 'streaksProgress',
  'streak-3': 'streaksProgress',
  'period-early': 'cycleComments',
  'period-later': 'cycleComments',
  memorable: 'streaksProgress',
  'monday-morning': 'timeHello',
  'late-open': 'reminders',
  'diary-open': 'reminders',
  morning: 'timeHello',
  afternoon: 'timeHello',
  evening: 'timeHello',
  fallback: 'general',
}

const BUILTIN_QUOTE_AND_QOTD_RULES: GreetingRule[] = [
  {
    id: 'quote-daily',
    priority: 4,
    topic: 'quotes',
    when: [],
    lines: [
      'Small honest notes add up into a clear mirror of who you are becoming.',
      'Not every day needs a headline; noticing quiet details is enough.',
      'Progress rarely announces itself loudly; you only spot it when you look back.',
      'Give yourself the same patience in a notebook that you give a close friend.',
      'What we measure with care shapes what we protect.',
    ],
    toneLines: {
      playful: [
        'One tiny doodle or sentence still counts as keeping the story moving.',
        'Future you is totally going to love reading tonight’s little plot twist.',
      ],
      calm: [
        'Breathe out. Only today belongs on this page.',
        'Quiet evenings leave the clearest ink.',
      ],
      direct: [
        'Short honest entries beat long polished ones left unwritten.',
        'Note what happened, notice one pattern, close the day.',
      ],
    },
  },
  {
    id: 'qotd-nudge',
    priority: 5,
    topic: 'qotdNudges',
    when: [{ key: 'qotdModuleEnabled', op: '==', value: true }],
    lines: [
      'Today’s Question of the Day is waiting whenever you want a quick spark.',
      'One prompt in Question of the Day might unlock a surprise thought today.',
    ],
    toneLines: {
      playful: ['Psst — peek at today’s Question of the Day when you have a spare minute!'],
      calm: ['A gentle Question of the Day sits open for a quiet moment.'],
      direct: ['Today’s Question of the Day is ready to answer.'],
    },
  },
]

const TONE_OVERRIDES: Record<string, Partial<Record<GreetingTone, string[]>>> = {
  morning: {
    warm: ['Good morning. Hope today treats you gently.', 'Morning! A calm start awaits.'],
    playful: ['Rise and shine! Fresh day, fresh page.', 'Morning! Ready for whatever today brings?'],
    calm: ['A quiet morning. Take today at your own pace.', 'Soft start to the morning.'],
    direct: ['Morning. Tonight’s form opens at {{windowEnd}} or your evening window.'],
  },
  afternoon: {
    warm: ['Good afternoon. Hope the day is flowing nicely.', 'Halfway through the day — hope you’re doing okay.'],
    playful: ['Afternoon check-in wave! How’s the day going?'],
    calm: ['A steady pause in the afternoon.'],
    direct: ['Afternoon. Keep an eye on how the day feels for tonight.'],
  },
  evening: {
    warm: ['Good evening. Wind down whenever you are ready.', 'Evening! Take a few quiet minutes for yourself.'],
    playful: ['Cozy evening hours! Ready to wrap up today’s story?'],
    calm: ['Evening settles in. Take a breath before writing.'],
    direct: ['Good evening. Ready to log today.'],
  },
  'diary-open': {
    warm: ['Tonight’s journal is open whenever you want a few quiet minutes.'],
    playful: ['Journal doors are wide open! Come spill tonight’s thoughts.'],
    calm: ['Tonight’s pages are open and unhurried.'],
    direct: ['Nightly journal is open. Tap Tonight’s journal to fill it in.'],
  },
  'filled-today': {
    warm: ['Tonight is all logged. Rest well when you’re ready.'],
    playful: ['All checked in for today! Gold star for showing up.'],
    calm: ['Today’s page is tucked away safely.'],
    direct: ['Today’s entry is complete.'],
  },
  fallback: {
    warm: ['Glad you’re here today.'],
    playful: ['Oh hey! Good to see you here.'],
    calm: ['A quiet space, ready whenever you are.'],
    direct: ['Ready when you are.'],
  },
}

/**
 * Evaluates a single condition against the context.
 */
export function evaluateCondition(cond: GreetingCondition, ctx: GreetingContext): boolean {
  const ctxVal = ctx[cond.key]
  if (ctxVal === undefined) return false

  switch (cond.op) {
    case '==':
      return ctxVal === cond.value
    case '!=':
      return ctxVal !== cond.value
    case '<':
      return (ctxVal as number) < (cond.value as number)
    case '<=':
      return (ctxVal as number) <= (cond.value as number)
    case '>':
      return (ctxVal as number) > (cond.value as number)
    case '>=':
      return (ctxVal as number) >= (cond.value as number)
    case 'in':
      return Array.isArray(cond.value) && cond.value.includes(ctxVal)
    default:
      return false
  }
}

/**
 * Checks whether all conditions of a rule match the context.
 */
export function matchesRule(rule: GreetingRule, ctx: GreetingContext): boolean {
  if (!rule.when || rule.when.length === 0) return true
  return rule.when.every((c) => evaluateCondition(c, ctx))
}

/**
 * Replaces {{key}} tokens with values from the context.
 */
export function interpolateTokens(line: string, ctx: GreetingContext): string {
  return line.replace(/\{\{([a-zA-Z0-9_]+)\}\}/g, (_, key) => {
    const val = ctx[key]
    return val !== undefined && val !== null ? String(val) : ''
  })
}

function hashString(str: string): number {
  let hash = 0
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i)
    hash |= 0
  }
  return Math.abs(hash)
}

export function resolveRuleTopic(rule: GreetingRule): GreetingTopicKey | 'general' {
  if (rule.topic) return rule.topic
  return RULE_TOPIC_MAP[rule.id] ?? 'general'
}

function pickToneLines(rule: GreetingRule, tone: GreetingTone): string[] {
  if (rule.toneLines) {
    const inlineTone = rule.toneLines[tone]
    if (inlineTone && inlineTone.length > 0) return inlineTone
    const defaultInlineTone = rule.toneLines.warm
    if (defaultInlineTone && defaultInlineTone.length > 0) return defaultInlineTone
    return rule.lines
  }
  const mapTone = TONE_OVERRIDES[rule.id]?.[tone]
  if (mapTone && mapTone.length > 0) return mapTone
  return rule.lines
}

export interface EvaluateGreetingsOptions {
  greetingSettings?: GreetingSettings
  includeQuotesAndQotd?: boolean
}

/**
 * Evaluates rules against context, filtering by customizable topics, tone,
 * chattiness, and optional personal lines.
 */
export function evaluateGreetings(
  ctx: GreetingContext,
  dateStr: string,
  rules?: GreetingRule[],
  options: EvaluateGreetingsOptions = {}
): { text: string; ruleId: string } {
  const prefs = options.greetingSettings ?? DEFAULT_GREETING_SETTINGS

  if (prefs.chattiness === 'quiet') {
    return { text: '', ruleId: 'quiet' }
  }

  const baseRules: GreetingRule[] = rules
    ? rules
    : [...(greetingsData.rules as GreetingRule[]), ...BUILTIN_QUOTE_AND_QOTD_RULES]

  // Convert matching custom user lines into active rules
  const customRules: GreetingRule[] = (prefs.customLines ?? [])
    .filter((line) => {
      if (!line.text.trim()) return false
      if (line.timeOfDay && line.timeOfDay !== ctx.timeOfDay) return false
      if (line.weekday !== undefined && line.weekday !== ctx.weekday) return false
      return true
    })
    .map((line) => ({
      id: `custom-${line.id}`,
      priority: 8,
      topic: 'general' as const,
      when: [],
      lines: [line.text.trim()],
    }))

  const combinedRules = [...baseRules, ...customRules]

  const matched = combinedRules.filter((r) => {
    const topic = resolveRuleTopic(r)
    if (topic === 'cycleComments') {
      if (ctx.cycleModuleEnabled === false || !prefs.topics.cycleComments) return false
    } else if (topic === 'qotdNudges') {
      if (ctx.qotdModuleEnabled === false || !prefs.topics.qotdNudges) return false
    } else if (topic !== 'general' && !prefs.topics[topic]) {
      return false
    }
    return matchesRule(r, ctx)
  })

  if (matched.length === 0) {
    const neutralLines = TONE_OVERRIDES.fallback[prefs.tone] ?? ['Ready when you are.']
    const neutralLine = neutralLines[hashString(dateStr) % neutralLines.length]
    return {
      text: interpolateTokens(neutralLine, ctx),
      ruleId: 'fallback',
    }
  }

  const highestPriority = Math.max(...matched.map((r) => r.priority))
  const tierFloor =
    prefs.chattiness === 'chatty' ? Math.max(1, highestPriority - 3) : highestPriority
  const pool = matched.filter((r) => r.priority >= tierFloor)

  const hash = hashString(`${dateStr}-${pool.length}-${prefs.tone}-${prefs.chattiness}`)
  const pickedRule = pool[hash % pool.length]

  const lines = pickToneLines(pickedRule, prefs.tone)
  const lineHash = hashString(`${dateStr}-${pickedRule.id}-${prefs.tone}`)
  const pickedLine = lines[lineHash % lines.length]

  let text = interpolateTokens(pickedLine, ctx).trim()
  const trimmedName = typeof ctx.userName === 'string' ? ctx.userName.trim() : ''
  if (
    trimmedName &&
    !pickedLine.includes('{{userName}}') &&
    !pickedRule.id.startsWith('custom-') &&
    resolveRuleTopic(pickedRule) === 'timeHello'
  ) {
    text = text.replace(/^([A-Za-z ]+?)([.!])/, `$1, ${trimmedName}$2`)
  }

  return {
    text,
    ruleId: pickedRule.id,
  }
}

/**
 * Builds GreetingContext from database state for a given date/time.
 */
export async function buildGreetingContext(
  now: Date,
  db: TrinqleDB = defaultDb
): Promise<{ context: GreetingContext; dateStr: string }> {
  const settings = await loadAppSettings(db).catch(() => ({
    userName: '',
    formWindowStart: '21:00',
    formWindowEnd: '03:00',
    windowStartHour: DEFAULT_WINDOW.startHour,
    windowEndHour: DEFAULT_WINDOW.endHour,
    weekStart: 'Monday' as const,
    timeFormat: '12h' as const,
    modules: { cycle: false, qotd: true, trackingExtras: { streaks: false, targets: false, addedLater: false } },
  }))

  const dateStr = logicalDate(now, undefined, settings.formWindowEnd, settings.formWindowStart)
  const [year, month, day] = dateStr.split('-').map(Number)
  const weekday = new Date(year, month - 1, day).getDay()

  const currentHour = now.getHours()
  let timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night'
  if (currentHour >= 5 && currentHour < 12) timeOfDay = 'morning'
  else if (currentHour >= 12 && currentHour < 17) timeOfDay = 'afternoon'
  else if (currentHour >= 17 && currentHour < 22) timeOfDay = 'evening'
  else timeOfDay = 'night'

  const formOpen = isWindowOpen(now, settings.formWindowStart, settings.formWindowEnd)
  const windowEnd = settings.formWindowEnd || '03:00'

  // DB queries
  const allDays = await db.days.filter((d) => !d.deletedAt).toArray()
  const daysOfData = allDays.length

  const todayDay = allDays.find((d) => d.date === dateStr)
  const filledToday = !!todayDay

  // Streak calculation
  let loggingStreak = filledToday ? 1 : 0
  let checkDate = addDays(dateStr, -1)
  while (allDays.some((d) => d.date === checkDate)) {
    loggingStreak++
    checkDate = addDays(checkDate, -1)
  }

  // Missed yesterday / last 3 days
  const yesterdayStr = addDays(dateStr, -1)
  const missedYesterday = !allDays.some((d) => d.date === yesterdayStr)

  let missedDaysLast3 = 0
  let memorableDayLast3 = false
  for (let i = 1; i <= 3; i++) {
    const dStr = addDays(dateStr, -i)
    const found = allDays.find((d) => d.date === dStr)
    if (!found) {
      missedDaysLast3++
    } else if ((found.dayRating ?? 0) >= 4) {
      memorableDayLast3 = true
    }
  }

  // Chapter info
  const allChapters = await db.chapters.orderBy('startDate').toArray()
  const openChapter = allChapters.find((c) => c.status === 'open') || allChapters[allChapters.length - 1]

  let chapterNumber = 1
  let chapterDay = 1
  let chapterDaysLeft = 28
  if (openChapter) {
    chapterNumber = Math.max(1, allChapters.indexOf(openChapter) + 1)
    const [sy, sm, sd] = openChapter.startDate.split('-').map(Number)
    const startMs = Date.UTC(sy, sm - 1, sd)
    const curMs = Date.UTC(year, month - 1, day)
    chapterDay = Math.max(1, Math.round((curMs - startMs) / 86400000) + 1)
    const totalDays = calculateChapterDuration(openChapter.startDate, openChapter.plannedEndDate)
    chapterDaysLeft = Math.max(0, totalDays - chapterDay)
  }

  // Cycle info
  const activeCycle = await db.cycles
    .filter((c) => !c.deletedAt && !c.endDate)
    .first()
  const periodActive = !!activeCycle
  let periodDay = 0
  if (activeCycle) {
    const [cy, cm, cd] = activeCycle.startDate.split('-').map(Number)
    const startCycleMs = Date.UTC(cy, cm - 1, cd)
    const curMs = Date.UTC(year, month - 1, day)
    periodDay = Math.max(1, Math.round((curMs - startCycleMs) / 86400000) + 1)
  }

  // Backup info
  const backupSetting = await db.settings.get('last_backup_timestamp')
  let backupDaysAgo = 999
  if (backupSetting && typeof backupSetting.value === 'number') {
    backupDaysAgo = Math.round((Date.now() - backupSetting.value) / 86400000)
  }

  // Alias-derived 3-day metrics vs baseline
  const aliasStats: Record<string, number> = {}
  try {
    const aliasRec = await db.settings.get('form_aliases')
    const aliases = (aliasRec?.value as Record<string, string>) || {}
    if (Object.keys(aliases).length > 0 && allDays.length > 0) {
      const [allAnswers, allQuestions, allParts] = await Promise.all([
        db.answers.filter((a) => !a.deletedAt).toArray(),
        db.questions.filter((q) => !q.deletedAt).toArray(),
        db.parts.filter((p) => !p.deletedAt).toArray(),
      ])
      const table = buildDailyMetricsTable(allDays, allAnswers, allQuestions, allParts)
      const recentDates = new Set([
        dateStr,
        addDays(dateStr, -1),
        addDays(dateStr, -2),
        addDays(dateStr, -3),
      ])
      const recentRows = table.rows.filter((r) => recentDates.has(r.date)).slice(-3)

      const avgKey = (metricKey?: string) => {
        if (!metricKey) return undefined
        const vals = recentRows
          .map((r) => r.values[metricKey])
          .filter((v): v is number => v !== null && v !== undefined && !isNaN(v))
        if (vals.length === 0) return undefined
        return vals.reduce((a, b) => a + b, 0) / vals.length
      }

      const baselineAvgKey = (metricKey?: string) => {
        if (!metricKey) return undefined
        const vals = table.rows
          .map((r) => r.values[metricKey])
          .filter((v): v is number => v !== null && v !== undefined && !isNaN(v))
        if (vals.length === 0) return undefined
        return vals.reduce((a, b) => a + b, 0) / vals.length
      }

      const moodAvg3 = avgKey(aliases.mood)
      const moodBase = baselineAvgKey(aliases.mood)
      if (moodAvg3 !== undefined) {
        aliasStats.mood3 = Number(moodAvg3.toFixed(1))
        if (moodBase !== undefined) {
          aliasStats.moodDelta = Number((moodAvg3 - moodBase).toFixed(1))
        }
      }

      if (aliases.sleepMinutes) {
        const sleepVals = recentRows
          .map((r) => r.values[aliases.sleepMinutes])
          .filter((v): v is number => v !== null && v !== undefined && !isNaN(v))
        if (sleepVals.length > 0) {
          const avgHours = sleepVals.reduce((a, b) => a + b, 0) / sleepVals.length / 60
          aliasStats.sleep3Hours = Number(avgHours.toFixed(1))
          aliasStats.sleepLowDays3 = sleepVals.filter((m) => m < 360).length
        }
      }

      if (aliases.exercise) {
        aliasStats.exerciseDays3 = recentRows.filter((r) => (r.values[aliases.exercise] ?? 0) > 0).length
      }

      if (aliases.study) {
        aliasStats.studyDays3 = recentRows.filter((r) => (r.values[aliases.study] ?? 0) > 0).length
      }

      const studyMinAvg = avgKey(aliases.studyMinutes)
      if (studyMinAvg !== undefined) {
        aliasStats.studyMinutes3 = Math.round(studyMinAvg)
      }

      const waterAvg = avgKey(aliases.water)
      if (waterAvg !== undefined) {
        aliasStats.water3avg = Number(waterAvg.toFixed(1))
      }
    }
  } catch {
    // Ignore optional alias derivation errors
  }

  const context: GreetingContext = {
    daysOfData,
    loggingStreak,
    missedYesterday,
    missedDaysLast3,
    filledToday,
    formOpen,
    windowEnd,
    timeOfDay,
    weekday,
    weekStart: settings.weekStart,
    isWeekStart: settings.weekStart === 'Sunday' ? weekday === 0 : weekday === 1,
    chapterNumber,
    chapterDay,
    chapterDaysLeft,
    periodActive,
    periodDay,
    memorableDayLast3,
    backupDaysAgo,
    userName: settings.userName || undefined,
    cycleModuleEnabled: Boolean(settings.modules?.cycle),
    qotdModuleEnabled: Boolean(settings.modules?.qotd),
    ...aliasStats,
  }

  return { context, dateStr }
}
