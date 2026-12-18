import greetingsData from '../content/greetings.json'
import type { TrinqleDB } from '../data/db'
import { db as defaultDb } from '../data/db'
import { addDays, isDayReviewWindowOpen, logicalDateFromBoundary } from './logicalDay'
import { calculateChapterDuration } from './chapters'
import { deriveTimeValue, type TimeValue } from './timeValue'
import {
  DEFAULT_GREETING_SETTINGS,
  type GreetingSettings,
  type GreetingTone,
  type GreetingTopicKey,
} from './greetingPrefs'
import { loadAppSettings } from './settings'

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
    direct: ['Morning. Day Review opens later at your evening window.'],
  },
  afternoon: {
    warm: ['Good afternoon. Hope the day is flowing nicely.', 'Halfway through the day — hope you’re doing okay.'],
    playful: ['Afternoon check-in wave! How’s the day going?'],
    calm: ['A steady pause in the afternoon.'],
    direct: ['Afternoon. Keep an eye on how the day feels for Day Review.'],
  },
  evening: {
    warm: ['Good evening. Wind down whenever you are ready.', 'Evening! Take a few quiet minutes for yourself.'],
    playful: ['Cozy evening hours! Ready to wrap up today’s story?'],
    calm: ['Evening settles in. Take a breath before writing.'],
    direct: ['Good evening. Ready to log today.'],
  },
  'diary-open': {
    warm: ['Day Review is open whenever you want a few quiet minutes.'],
    playful: ['Day Review is open! Come wrap up today’s thoughts.'],
    calm: ['Today’s Day Review is open and unhurried.'],
    direct: ['Day Review is open. Tap Day Review when you’re ready.'],
  },
  'filled-today': {
    warm: ['Day Review is saved. Rest well when you’re ready.'],
    playful: ['All checked in for today! Gold star for showing up.'],
    calm: ['Today’s page is tucked away safely.'],
    direct: ['Today’s Day Review is saved.'],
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
    dayStartsAt: '03:00',
    dayReviewStart: '21:00',
    dayReviewEnd: '03:00',
    dayReviewAlwaysOpen: false,
    weekStart: 'Monday' as const,
    timeFormat: '12h' as const,
    modules: { cycle: false, trackingExtras: { streaks: false, targets: false } },
  }))

  const dateStr = logicalDateFromBoundary(now, settings.dayStartsAt)
  const [year, month, day] = dateStr.split('-').map(Number)
  const weekday = new Date(year, month - 1, day).getDay()

  const currentHour = now.getHours()
  let timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night'
  if (currentHour >= 5 && currentHour < 12) timeOfDay = 'morning'
  else if (currentHour >= 12 && currentHour < 17) timeOfDay = 'afternoon'
  else if (currentHour >= 17 && currentHour < 22) timeOfDay = 'evening'
  else timeOfDay = 'night'

  const formOpen = isDayReviewWindowOpen(
    now,
    settings.dayReviewStart,
    settings.dayReviewEnd,
    settings.dayReviewAlwaysOpen
  )
  const windowEnd = settings.dayStartsAt || '03:00'

  const allDays = await db.days.filter((d) => !d.deletedAt).toArray()
  const daysOfData = allDays.length

  const todayDay = allDays.find((d) => d.date === dateStr)
  const filledToday = Boolean(todayDay?.savedAt)

  // Streak calculation
  let loggingStreak = filledToday ? 1 : 0
  let checkDate = addDays(dateStr, -1)
  while (allDays.some((d) => d.date === checkDate && Boolean(d.savedAt))) {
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

  // Studio-driven QOTD availability & dynamic Studio aliases over recent days
  const [trinketsAll, qubitsAll, aliasesRec] = await Promise.all([
    db.trinkets.filter((t) => !t.deletedAt && t.validTo === null).toArray(),
    db.qubits.filter((q) => !q.deletedAt && q.validTo === null).toArray(),
    db.settings.get('studio_aliases'),
  ])

  const qotdModuleEnabled = trinketsAll.some(
    (t) => t.importKey === 'qotd' || (t.label.mode === 'auto' && t.label.source === 'qotd')
  )

  const aliasMetrics: Partial<GreetingContext> = {}
  const aliases =
    aliasesRec?.value && typeof aliasesRec.value === 'object'
      ? (aliasesRec.value as Record<string, string>)
      : {}

  const aliasEntries = Object.entries(aliases).filter(([, ref]) => typeof ref === 'string' && ref.includes('.'))
  if (aliasEntries.length > 0) {
    const trinketKeyById = new Map(trinketsAll.map((t) => [t.id, t.importKey]))
    const qubitIdByAlias = new Map<string, { qubitId: string; metric: string }>()
    for (const [aliasName, ref] of aliasEntries) {
      const parts = ref.split('.')
      if (parts.length !== 3) continue
      const [trKey, qKey, metric] = parts
      const matched = qubitsAll.find(
        (q) => q.importKey === qKey && trinketKeyById.get(q.trinketId) === trKey
      )
      if (matched) {
        qubitIdByAlias.set(aliasName, { qubitId: matched.id, metric })
      }
    }

    if (qubitIdByAlias.size > 0) {
      const windowStart = addDays(dateStr, -14)
      const windowEndDate = addDays(dateStr, -1)
      const recentAnswers = await db.answers
        .where('date')
        .between(windowStart, windowEndDate, true, true)
        .filter((a) => !a.deletedAt)
        .toArray()

      const targetQubitIds = new Set(Array.from(qubitIdByAlias.values()).map((v) => v.qubitId))
      const answersByQubitDate = new Map<string, Map<string, number>>()
      for (const ans of recentAnswers) {
        if (!targetQubitIds.has(ans.qubitId)) continue
        let numVal: number | null = null
        if (typeof ans.value === 'number' && Number.isFinite(ans.value)) {
          numVal = ans.value
        } else if (typeof ans.value === 'boolean') {
          numVal = ans.value ? 1 : 0
        } else if (ans.value && typeof ans.value === 'object' && !Array.isArray(ans.value)) {
          if ('start' in ans.value || 'end' in ans.value || 'durationMin' in ans.value) {
            const derived = deriveTimeValue(ans.value as TimeValue)
            if (typeof derived.durationMin === 'number') {
              numVal = derived.durationMin
            }
          }
        }
        if (numVal === null) continue
        const byDate = answersByQubitDate.get(ans.qubitId) ?? new Map<string, number>()
        byDate.set(ans.date, (byDate.get(ans.date) ?? 0) + numVal)
        answersByQubitDate.set(ans.qubitId, byDate)
      }

      const last3Dates = [addDays(dateStr, -1), addDays(dateStr, -2), addDays(dateStr, -3)]
      const baselineDates: string[] = []
      for (let i = 4; i <= 14; i++) baselineDates.push(addDays(dateStr, -i))

      const getValsForDates = (aliasName: string, dates: string[]): number[] => {
        const spec = qubitIdByAlias.get(aliasName)
        if (!spec) return []
        const byDate = answersByQubitDate.get(spec.qubitId)
        if (!byDate) return []
        const out: number[] = []
        for (const d of dates) {
          const v = byDate.get(d)
          if (v !== undefined) out.push(v)
        }
        return out
      }

      const moodVals = getValsForDates('mood', last3Dates)
      if (moodVals.length > 0) {
        const m3 = moodVals.reduce((a, b) => a + b, 0) / moodVals.length
        aliasMetrics.mood3 = Number(m3.toFixed(2))
        const baseVals = getValsForDates('mood', baselineDates)
        if (baseVals.length >= 2) {
          const baseAvg = baseVals.reduce((a, b) => a + b, 0) / baseVals.length
          aliasMetrics.moodDelta = Number((m3 - baseAvg).toFixed(2))
        }
      }

      const sleepVals = getValsForDates('sleepMinutes', last3Dates)
      if (sleepVals.length > 0) {
        const hoursList = sleepVals.map((m) => m / 60)
        aliasMetrics.sleep3Hours = Number(
          (hoursList.reduce((a, b) => a + b, 0) / hoursList.length).toFixed(2)
        )
        aliasMetrics.sleepLowDays3 = hoursList.filter((h) => h < 6).length
      }

      const exSpec = qubitIdByAlias.get('exercise')
      if (exSpec) {
        const exByDate = answersByQubitDate.get(exSpec.qubitId)
        if (exByDate && exByDate.size > 0) {
          aliasMetrics.exerciseDays3 = last3Dates.filter((d) => (exByDate.get(d) ?? 0) > 0).length
        }
      }

      const stSpec = qubitIdByAlias.get('studyMinutes')
      if (stSpec) {
        const stByDate = answersByQubitDate.get(stSpec.qubitId)
        if (stByDate && stByDate.size > 0) {
          aliasMetrics.studyDays3 = last3Dates.filter((d) => (stByDate.get(d) ?? 0) > 0).length
          aliasMetrics.studyMinutes3 = last3Dates.reduce((sum, d) => sum + (stByDate.get(d) ?? 0), 0)
        }
      }

      const waterVals = getValsForDates('water', last3Dates)
      if (waterVals.length > 0) {
        aliasMetrics.water3avg = Number(
          (waterVals.reduce((a, b) => a + b, 0) / waterVals.length).toFixed(2)
        )
      }
    }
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
    qotdModuleEnabled,
    ...aliasMetrics,
  }

  return { context, dateStr }
}
