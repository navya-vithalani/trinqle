import type {
  Section,
  Question,
  Part,
  Answer,
  AnswerValue,
  ShowWhenRule,
  TimeRangeValue,
} from '../legacy/types'

export interface FormSnapshot {
  sections?: Section[]
  questions: Question[]
  parts: Part[]
}

export interface ChapterBounds {
  startDate?: string
  endDate?: string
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

/**
 * Evaluates a single ShowWhenRule (answer-based, cycleActive, or date-based).
 */
export function passesShowWhenRule(
  rule: ShowWhenRule | undefined,
  answers: Answer[],
  date: string,
  cycleActive: boolean,
  instance = 0,
  chapterBounds?: ChapterBounds
): boolean {
  if (!rule) return true

  if (rule.cycleActive !== undefined) {
    if (rule.cycleActive !== cycleActive) return false
  }

  if (rule.partId) {
    const ans =
      answers.find((a) => a.partId === rule.partId && a.instance === instance) ??
      answers.find((a) => a.partId === rule.partId && a.instance === 0)
    const val = ans ? ans.value : null

    if (rule.op === 'truthy') {
      if (val === null || val === undefined) return false
      if (typeof val === 'boolean') {
        if (!val) return false
      } else if (typeof val === 'number') {
        if (Number.isNaN(val)) return false
      } else if (typeof val === 'string') {
        if (val.trim().length === 0) return false
      } else if (Array.isArray(val)) {
        if (val.length === 0) return false
      } else if (typeof val === 'object' && 'start' in val && 'end' in val) {
        const tr = val as { start?: unknown; end?: unknown }
        if (!tr.start || !tr.end) return false
      }
    } else if (rule.op === 'eq') {
      if (val !== rule.value) return false
    } else if (rule.op === 'in' && Array.isArray(rule.value)) {
      if (Array.isArray(val)) {
        if (!val.some((entry) => (rule.value as unknown[]).includes(entry))) return false
      } else if (!rule.value.includes(val)) {
        return false
      }
    }
  }

  if (Array.isArray(rule.weekdays) && rule.weekdays.length > 0) {
    const parsed = parseYyyyMmDd(date)
    if (!parsed) return false
    const dayOfWeek = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day)).getUTCDay()
    if (!rule.weekdays.includes(dayOfWeek)) return false
  }

  if (rule.chapterDay && Array.isArray(rule.chapterDay.days) && rule.chapterDay.days.length > 0) {
    if (rule.chapterDay.from === 'start') {
      if (!chapterBounds?.startDate) return false
      const diff = diffCalendarDays(chapterBounds.startDate, date)
      if (diff === null) return false
      const dayNumber = diff + 1
      if (!rule.chapterDay.days.includes(dayNumber)) return false
    } else if (rule.chapterDay.from === 'end') {
      if (!chapterBounds?.endDate) return false
      const diff = diffCalendarDays(date, chapterBounds.endDate)
      if (diff === null) return false
      const dayFromEnd = diff + 1
      if (!rule.chapterDay.days.includes(dayFromEnd)) return false
    }
  }

  if (Array.isArray(rule.monthDays) && rule.monthDays.length > 0) {
    const parsed = parseYyyyMmDd(date)
    if (!parsed) return false
    const maxDay = daysInMonth(parsed.year, parsed.month)
    const matches = rule.monthDays.some((target) => Math.min(target, maxDay) === parsed.day)
    if (!matches) return false
  }

  if (rule.yearDate) {
    const parsed = parseYyyyMmDd(date)
    if (!parsed) return false
    const targetMonth = rule.yearDate.month
    let targetDay = rule.yearDate.day
    if (targetMonth === 2 && targetDay === 29 && !isLeapYear(parsed.year)) {
      targetDay = 28
    }
    if (parsed.month !== targetMonth || parsed.day !== targetDay) return false
  }

  if (typeof rule.date === 'string' && rule.date.length > 0) {
    if (date !== rule.date) return false
  }

  return true
}

/**
 * Checks whether a question is reachable through its showWhen rule
 * and full parentId + parent gate chain.
 */
export function isQuestionVisible(
  q: Question,
  snapshot: FormSnapshot,
  answers: Answer[],
  date: string,
  cycleActive: boolean,
  instance = 0,
  visited = new Set<string>(),
  chapterBounds?: ChapterBounds
): boolean {
  if (visited.has(q.id)) return false
  visited.add(q.id)

  if (!passesShowWhenRule(q.showWhen, answers, date, cycleActive, instance, chapterBounds)) {
    return false
  }

  if (q.parentId) {
    const parent = snapshot.questions.find((cand) => cand.id === q.parentId)
    if (!parent) return false
    if (
      !isQuestionVisible(
        parent,
        snapshot,
        answers,
        date,
        cycleActive,
        instance,
        visited,
        chapterBounds
      )
    ) {
      return false
    }
    const parentGates = snapshot.parts.filter((p) => p.questionId === parent.id && p.gate)
    const gateInst = parent.parentId ? instance : 0
    for (const gp of parentGates) {
      const gateAns = answers.find((a) => a.partId === gp.id && a.instance === gateInst)
      if (!gateAns || gateAns.value !== true) {
        return false
      }
    }
  }

  return true
}

/**
 * Single source of truth for whether a specific part is currently reachable in UI & completeness.
 * Reachable means: owning question is visible through its full parent/gate/showWhen chain,
 * the part's own showWhen passes, and if the part is not a gate on its question, all gate parts on that question are true.
 */
export function isPartReachable(
  part: Part,
  snapshot: FormSnapshot,
  answers: Answer[],
  date: string,
  cycleActive: boolean,
  instance = 0,
  chapterBounds?: ChapterBounds
): boolean {
  const q = snapshot.questions.find((cand) => cand.id === part.questionId)
  if (!q) return false

  if (!isQuestionVisible(q, snapshot, answers, date, cycleActive, instance, new Set(), chapterBounds)) {
    return false
  }

  if (part.gate) {
    return true
  }

  if (!passesShowWhenRule(part.showWhen, answers, date, cycleActive, instance, chapterBounds)) {
    return false
  }

  const qGates = snapshot.parts.filter((p) => p.questionId === q.id && p.gate)
  const gateInst = q.parentId ? instance : 0
  for (const gp of qGates) {
    const gateAns = answers.find((a) => a.partId === gp.id && a.instance === gateInst)
    if (!gateAns || gateAns.value !== true) {
      return false
    }
  }

  return true
}

/**
 * Returns the list of visible questions for a logical date.
 */
export function visibleQuestions(
  snapshot: FormSnapshot,
  date: string,
  answers: Answer[],
  cycleActive: boolean,
  chapterBounds?: ChapterBounds
): Question[] {
  return snapshot.questions.filter((q) =>
    isQuestionVisible(q, snapshot, answers, date, cycleActive, 0, new Set(), chapterBounds)
  )
}

/**
 * Checks whether a part has a complete/valid answer.
 */
export function isPartAnswered(part: Part, value: AnswerValue | undefined): boolean {
  if (part.kind === 'yesno') {
    return typeof value === 'boolean'
  }

  if (value === null || value === undefined || value === '') {
    return false
  }

  if (part.kind === 'scale' || part.kind === 'number') {
    return typeof value === 'number' && !isNaN(value)
  }

  if (part.kind === 'text') {
    return typeof value === 'string' && value.trim().length > 0
  }

  if (part.kind === 'library') {
    if (Array.isArray(value)) {
      return value.length > 0
    }
    return typeof value === 'string' && value.length > 0
  }

  if (part.kind === 'timerange') {
    const tr = value as TimeRangeValue
    return !!(tr && tr.start && tr.end)
  }

  return true
}

export interface CompletenessResult {
  complete: boolean
  missingPartIds: string[]
}

/**
 * Completeness rule:
 * A part is required if and only if it is `core` AND currently reachable (`isPartReachable`).
 * - Core yes/no gates must be answered (true or false). Leaving unselected (undefined) is missing.
 * - Sibling core parts and sub-question core parts under a gate are required ONLY when the gate is true.
 * - A repeating question with its gate on needs at least one complete session; without a gate, every started session must be complete.
 */
export function checkCompleteness(
  snapshot: FormSnapshot,
  date: string,
  answers: Answer[],
  cycleActive: boolean,
  chapterBounds?: ChapterBounds
): CompletenessResult {
  const missingPartIds: string[] = []
  const addMissing = (partId: string) => {
    if (!missingPartIds.includes(partId)) {
      missingPartIds.push(partId)
    }
  }

  const collectMissingForQuestionInstance = (
    q: Question,
    instance: number
  ): string[] => {
    const missing: string[] = []
    const qParts = snapshot.parts.filter((p) => p.questionId === q.id)
    for (const p of qParts) {
      if (p.level !== 'core') continue
      const inst = p.gate && !q.parentId ? 0 : instance
      if (!isPartReachable(p, snapshot, answers, date, cycleActive, instance, chapterBounds)) {
        continue
      }
      const ans = answers.find((a) => a.partId === p.id && a.instance === inst)
      if (!isPartAnswered(p, ans?.value)) {
        missing.push(p.id)
      }
    }

    const childQuestions = snapshot.questions.filter((sq) => sq.parentId === q.id)
    for (const sq of childQuestions) {
      missing.push(...collectMissingForQuestionInstance(sq, instance))
    }

    return missing
  }

  const topLevelQuestions = snapshot.questions.filter((q) => !q.parentId)

  for (const q of topLevelQuestions) {
    if (!isQuestionVisible(q, snapshot, answers, date, cycleActive, 0, new Set(), chapterBounds)) {
      continue
    }

    const qParts = snapshot.parts.filter((p) => p.questionId === q.id)
    const gateParts = qParts.filter((p) => p.gate)

    if (gateParts.length > 0) {
      let allGatesOn = true
      for (const gp of gateParts) {
        const gateAns = answers.find((a) => a.partId === gp.id && a.instance === 0)
        const isGateAnswered = gateAns && typeof gateAns.value === 'boolean'
        if (gp.level === 'core' && !isGateAnswered) {
          addMissing(gp.id)
        }
        if (!gateAns || gateAns.value !== true) {
          allGatesOn = false
        }
      }

      if (!allGatesOn) {
        continue
      }

      if (q.repeats) {
        const subtreeIds = collectSubtreeQuestionIds(q.id, snapshot.questions)
        const gateIds = new Set(gateParts.map((gp) => gp.id))
        const instances = Array.from(
          new Set(
            answers
              .filter((a) => subtreeIds.has(a.questionId) && !gateIds.has(a.partId))
              .map((a) => a.instance)
          )
        )

        if (instances.length === 0) {
          collectMissingForQuestionInstance(q, 0).forEach(addMissing)
        } else {
          const perInstanceMissing = instances.map((inst) =>
            collectMissingForQuestionInstance(q, inst)
          )
          const hasCompleteSession = perInstanceMissing.some((m) => m.length === 0)
          if (!hasCompleteSession) {
            perInstanceMissing[0].forEach(addMissing)
          }
        }
      } else {
        collectMissingForQuestionInstance(q, 0).forEach(addMissing)
      }
    } else if (q.repeats) {
      const subtreeIds = collectSubtreeQuestionIds(q.id, snapshot.questions)
      const instances = Array.from(
        new Set(
          answers
            .filter((a) => subtreeIds.has(a.questionId))
            .map((a) => a.instance)
        )
      )

      if (instances.length === 0) {
        collectMissingForQuestionInstance(q, 0).forEach(addMissing)
      } else {
        for (const inst of instances) {
          collectMissingForQuestionInstance(q, inst).forEach(addMissing)
        }
      }
    } else {
      collectMissingForQuestionInstance(q, 0).forEach(addMissing)
    }
  }

  return {
    complete: missingPartIds.length === 0,
    missingPartIds,
  }
}

function collectSubtreeQuestionIds(rootId: string, allQuestions: Question[]): Set<string> {
  const result = new Set<string>([rootId])
  let added = true
  while (added) {
    added = false
    for (const q of allQuestions) {
      if (q.parentId && result.has(q.parentId) && !result.has(q.id)) {
        result.add(q.id)
        added = true
      }
    }
  }
  return result
}

/**
 * Checks for overlapping sessions among time range answers within the same question,
 * anchored to the logical day boundary so midnight-crossing sessions compare accurately.
 */
export function checkOverlappingTimeRanges(
  timeAnswers: { start: string; end: string; crossesMidnight: boolean }[],
  dayBoundaryMinutes = 180
): boolean {
  if (timeAnswers.length <= 1) return false

  const b = ((Math.round(dayBoundaryMinutes) % 1440) + 1440) % 1440
  const intervals = timeAnswers.map((t) => {
    const [sh, sm] = t.start.split(':').map(Number)
    const [eh, em] = t.end.split(':').map(Number)
    const rawStart = sh * 60 + sm
    const rawEnd = eh * 60 + em
    let duration = rawEnd - rawStart
    if (t.crossesMidnight || duration < 0) {
      duration += 24 * 60
    }
    const startMin = rawStart >= b ? rawStart - b : rawStart + (1440 - b)
    const endMin = startMin + duration
    return { startMin, endMin }
  })

  for (let i = 0; i < intervals.length; i++) {
    for (let j = i + 1; j < intervals.length; j++) {
      const a = intervals[i]
      const bInt = intervals[j]
      if (Math.max(a.startMin, bInt.startMin) < Math.min(a.endMin, bInt.endMin)) {
        return true
      }
    }
  }

  return false
}
