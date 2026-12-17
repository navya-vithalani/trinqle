import type { Answer, AnswerValue, Jar, Qubit, ShowWhenRule, Trinket } from '../data/types'
import { isActiveOnDate } from './effectiveDating'

export interface ShowWhenContext {
  date: string // YYYY-MM-DD
  now?: Date
  dayStartsAt?: string // HH:mm, default '03:00'
  cycleActive?: boolean
  chapterBounds?: { startDate?: string; endDate?: string }
  answers?: Answer[]
  ignoreTimeWindow?: boolean
}

function parseHHMM(hhmm: string | undefined, fallbackMin: number): number {
  if (!hhmm || typeof hhmm !== 'string') return fallbackMin
  const [hStr, mStr] = hhmm.trim().split(':')
  const h = parseInt(hStr, 10)
  const m = parseInt(mStr ?? '0', 10)
  if (!Number.isFinite(h) || h < 0 || h > 23) return fallbackMin
  const safeM = Number.isFinite(m) && m >= 0 && m <= 59 ? m : 0
  return h * 60 + safeM
}

function parseYyyyMmDd(dateStr: string): { year: number; month: number; day: number } | null {
  const parts = dateStr.split('-').map(Number)
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null
  return { year: parts[0], month: parts[1], day: parts[2] }
}

function daysInMonth(year: number, month: number): number {
  return new Date(Date.UTC(year, month, 0)).getUTCDate()
}

function isLeapYear(year: number): boolean {
  return (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0
}

function diffCalendarDays(fromDate: string, toDate: string): number | null {
  const a = parseYyyyMmDd(fromDate)
  const b = parseYyyyMmDd(toDate)
  if (!a || !b) return null
  const msA = Date.UTC(a.year, a.month - 1, a.day)
  const msB = Date.UTC(b.year, b.month - 1, b.day)
  return Math.round((msB - msA) / 86_400_000)
}

export function isInTimeWindow(
  window: { from: string; to: string },
  now: Date = new Date(),
  dayStartsAt = '03:00'
): boolean {
  const dayStartMin = parseHHMM(dayStartsAt, 180)
  const nowClock = now.getHours() * 60 + now.getMinutes()
  const fromClock = parseHHMM(window.from, 0)
  const toClock = parseHHMM(window.to, 0)

  if (fromClock === toClock) return true

  const offset = (clockMin: number) => (clockMin - dayStartMin + 1440) % 1440
  const nowOff = offset(nowClock)
  const fromOff = offset(fromClock)
  let toOff = offset(toClock)
  if (toOff === 0) toOff = 1440

  if (fromOff < toOff) {
    return nowOff >= fromOff && nowOff < toOff
  }
  return nowOff >= fromOff || nowOff < toOff
}

function isAnswerTruthy(val: AnswerValue | undefined): boolean {
  if (val === null || val === undefined) return false
  if (typeof val === 'boolean') return val
  if (typeof val === 'number') return !Number.isNaN(val) && val !== 0
  if (typeof val === 'string') return val.trim().length > 0
  if (Array.isArray(val)) return val.length > 0
  if (typeof val === 'object') {
    if ('mediaIds' in val) return val.mediaIds.length > 0
    if ('url' in val) return val.url.trim().length > 0
    return Boolean(val.start || val.end || val.durationMin !== undefined || val.at)
  }
  return false
}

export function passesShowWhenRule(
  rule: ShowWhenRule | undefined,
  ctx: ShowWhenContext
): boolean {
  if (!rule) return true

  if (rule.cycleActive !== undefined) {
    if (rule.cycleActive !== Boolean(ctx.cycleActive)) return false
  }

  if (Array.isArray(rule.weekdays) && rule.weekdays.length > 0) {
    const parsed = parseYyyyMmDd(ctx.date)
    if (!parsed) return false
    const wd = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)).getUTCDay()
    if (!rule.weekdays.includes(wd)) return false
  }

  if (rule.chapterDay && Array.isArray(rule.chapterDay.days) && rule.chapterDay.days.length > 0) {
    if (rule.chapterDay.from === 'start') {
      if (!ctx.chapterBounds?.startDate) return false
      const diff = diffCalendarDays(ctx.chapterBounds.startDate, ctx.date)
      if (diff === null || !rule.chapterDay.days.includes(diff + 1)) return false
    } else {
      if (!ctx.chapterBounds?.endDate) return false
      const diff = diffCalendarDays(ctx.date, ctx.chapterBounds.endDate)
      if (diff === null || !rule.chapterDay.days.includes(diff + 1)) return false
    }
  }

  if (Array.isArray(rule.monthDays) && rule.monthDays.length > 0) {
    const parsed = parseYyyyMmDd(ctx.date)
    if (!parsed) return false
    const maxDay = daysInMonth(parsed.year, parsed.month)
    if (!rule.monthDays.some((target) => Math.min(target, maxDay) === parsed.day)) return false
  }

  if (rule.yearDate) {
    const parsed = parseYyyyMmDd(ctx.date)
    if (!parsed) return false
    const targetMonth = rule.yearDate.month
    let targetDay = rule.yearDate.day
    if (targetMonth === 2 && targetDay === 29 && !isLeapYear(parsed.year)) {
      targetDay = 28
    }
    if (parsed.month !== targetMonth || parsed.day !== targetDay) return false
  }

  if (typeof rule.date === 'string' && rule.date.length > 0) {
    if (ctx.date !== rule.date) return false
  }

  if (rule.timeWindow && !ctx.ignoreTimeWindow) {
    if (!isInTimeWindow(rule.timeWindow, ctx.now ?? new Date(), ctx.dayStartsAt ?? '03:00')) {
      return false
    }
  }

  if (rule.answer) {
    const ans = (ctx.answers ?? []).find((a) => !a.deletedAt && a.qubitId === rule.answer!.qubitId)
    const val = ans?.value
    if (rule.answer.op === 'truthy') {
      if (!isAnswerTruthy(val)) return false
    } else if (rule.answer.op === 'eq') {
      if (Array.isArray(val)) {
        if (val.length !== 1 || val[0] !== rule.answer.value) return false
      } else if (val !== rule.answer.value) {
        return false
      }
    } else if (rule.answer.op === 'in' && Array.isArray(rule.answer.value)) {
      if (Array.isArray(val)) {
        if (!val.some((entry) => (rule.answer!.value as unknown[]).includes(entry))) return false
      } else if (!rule.answer.value.includes(val)) {
        return false
      }
    }
  }

  return true
}

export function isJarActiveNow(jar: Jar, ctx: ShowWhenContext): boolean {
  if (!isActiveOnDate(jar, ctx.date)) return false
  return passesShowWhenRule(jar.showWhen, ctx)
}

export function isTrinketVisible(trinket: Trinket, jar: Jar | undefined, ctx: ShowWhenContext): boolean {
  if (!isActiveOnDate(trinket, ctx.date)) return false
  if (jar && !isActiveOnDate(jar, ctx.date)) return false
  if (jar && !passesShowWhenRule(jar.showWhen, ctx)) return false
  return passesShowWhenRule(trinket.showWhen, ctx)
}

export function isQubitVisible(qubit: Qubit, ctx: ShowWhenContext): boolean {
  if (!isActiveOnDate(qubit, ctx.date)) return false
  return passesShowWhenRule(qubit.showWhen, ctx)
}

const WEEKDAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

export function describeShowWhenRule(rule: ShowWhenRule | undefined): string {
  if (!rule) return 'Always active'
  const parts: string[] = []
  if (rule.timeWindow) {
    parts.push(`Open from ${rule.timeWindow.from} to ${rule.timeWindow.to}`)
  }
  if (rule.weekdays && rule.weekdays.length > 0) {
    parts.push(`On ${rule.weekdays.map((d) => WEEKDAY_NAMES[d] ?? d).join(', ')}`)
  }
  if (rule.monthDays && rule.monthDays.length > 0) {
    parts.push(`On day ${rule.monthDays.join(', ')} of the month`)
  }
  if (rule.chapterDay && rule.chapterDay.days.length > 0) {
    parts.push(
      `Chapter day ${rule.chapterDay.days.join(', ')} (${rule.chapterDay.from === 'end' ? 'from end' : 'from start'})`
    )
  }
  if (rule.yearDate) {
    parts.push(`Yearly on ${rule.yearDate.month}/${rule.yearDate.day}`)
  }
  if (rule.date) {
    parts.push(`Only on ${rule.date}`)
  }
  if (rule.cycleActive === true) {
    parts.push('Only while a period is active')
  } else if (rule.cycleActive === false) {
    parts.push('Only when no period is active')
  }
  if (rule.answer) {
    if (rule.answer.op === 'truthy') {
      parts.push('When referenced answer is filled')
    } else if (rule.answer.op === 'eq') {
      parts.push(`When referenced answer equals ${String(rule.answer.value)}`)
    } else if (rule.answer.op === 'in' && Array.isArray(rule.answer.value)) {
      parts.push(`When referenced answer matches (${rule.answer.value.length})`)
    }
  }
  return parts.length > 0 ? parts.join(' · ') : 'Conditional rule'
}
