import type { Answer, AnswerLink, Day, Item, Part, Question } from '../../legacy/types'
import {
  deriveSessions,
  formatDurationMinutes,
  minutesSinceBoundaryToClock,
  type SessionRecord,
} from '../sessions'
import { formatValue } from './phrasing'
import { detrendWeekday, mannWhitneyU, mean, spearmanCorrelation } from './stats'
import type { EvidenceDay, OutcomeSeries, RawCandidate } from './types'

export interface SessionAnalysisOutput {
  candidates: RawCandidate[]
  derivedOutcomes: OutcomeSeries[]
  testsCount: number
}

/**
 * Computes repeating session-level metrics (sessions/day, total/longest duration,
 * first start / last end / midpoint) and within-session links to outcomes, clustering
 * same-day sessions into one day observation while reporting both session & day counts.
 */
export function buildSessionInsightCandidates(params: {
  dates: string[]
  dayByDate: Map<string, Day>
  answers: Answer[]
  answerLinks: AnswerLink[]
  questions: Question[]
  parts: Part[]
  items: Item[]
  outcomes: OutcomeSeries[]
  dayBoundaryMinutes: number
  discardedSet: Set<string>
  maxTests: number
  effectiveMinN: number
}): SessionAnalysisOutput {
  const {
    dates,
    dayByDate,
    answers,
    answerLinks,
    questions,
    parts,
    items,
    outcomes,
    dayBoundaryMinutes,
    discardedSet,
    maxTests,
    effectiveMinN,
  } = params

  const sessions = deriveSessions({
    answers,
    answerLinks,
    questions,
    parts,
    dayBoundaryMinutes,
  })
  if (sessions.length === 0) {
    return { candidates: [], derivedOutcomes: [], testsCount: 0 }
  }

  const itemMap = new Map(items.map((i) => [i.id, i]))
  const qMap = new Map(questions.map((q) => [q.id, q]))
  const byPart = new Map<string, SessionRecord[]>()
  for (const s of sessions) {
    const arr = byPart.get(s.partId) || []
    arr.push(s)
    byPart.set(s.partId, arr)
  }

  const candidates: RawCandidate[] = []
  const derivedOutcomes: OutcomeSeries[] = []
  let testsCount = 0

  for (const [partId, list] of byPart.entries()) {
    if (testsCount >= maxTests) break
    const part = parts.find((p) => p.id === partId)
    if (!part) continue
    const q = qMap.get(part.questionId)
    const partName = `${q?.label || 'Block'}: ${part.label}`

    // Group sessions by date
    const byDate = new Map<string, SessionRecord[]>()
    for (const s of list) {
      const arr = byDate.get(s.date) || []
      arr.push(s)
      byDate.set(s.date, arr)
    }

    const multiSessionDays = Array.from(byDate.values()).filter((arr) => arr.length >= 2).length
    const isTrulyRepeating = Boolean(q?.repeats) && multiSessionDays >= 2

    // Feed derived time-of-day series into outcomes using first / longest session per day (never averaged)
    const longestForDay = (dayS: SessionRecord[]) =>
      dayS
        .slice()
        .sort((a, b) => b.durationMinutes - a.durationMinutes || a.startMinutes - b.startMinutes)[0]

    const startSeries = dates.map((d) => {
      const dayS = byDate.get(d)
      if (!dayS || dayS.length === 0) return null
      return Math.min(...dayS.map((s) => s.startMinutes))
    })
    const endSeries = dates.map((d) => {
      const dayS = byDate.get(d)
      if (!dayS || dayS.length === 0) return null
      return longestForDay(dayS).endMinutes
    })
    const midSeries = dates.map((d) => {
      const dayS = byDate.get(d)
      if (!dayS || dayS.length === 0) return null
      return longestForDay(dayS).midpointMinutes
    })

    const registerSeries = (key: string, label: string, values: (number | null)[], unit?: string) => {
      if (values.filter((v) => v !== null).length < 5) return
      const dt = detrendWeekday(dates, values)
      derivedOutcomes.push({
        key,
        label,
        kind: 'timerange',
        unit,
        values,
        detrendedValues: dt.hasEnoughData ? dt.detrendedValues : values,
        isWeekdayDetrended: dt.hasEnoughData,
      })
    }

    registerSeries(`session.${partId}.firstStart`, `${partName} first start`, startSeries, 'min')
    registerSeries(`session.${partId}.lastEnd`, `${partName} last end`, endSeries, 'min')

    if (!isTrulyRepeating) continue

    const countSeries = dates.map((d) => byDate.get(d)?.length ?? null)
    const totalSeries = dates.map((d) => {
      const dayS = byDate.get(d)
      return dayS ? dayS.reduce((acc, s) => acc + s.durationMinutes, 0) : null
    })
    const longestSeries = dates.map((d) => {
      const dayS = byDate.get(d)
      return dayS ? Math.max(...dayS.map((s) => s.durationMinutes)) : null
    })

    registerSeries(`session.${partId}.count`, `${partName} sessions/day`, countSeries)
    registerSeries(`session.${partId}.longest`, `${partName} longest session`, longestSeries, 'min')

    const metricDefs: Array<{
      id: string
      label: string
      series: (number | null)[]
      unit?: string
    }> = [
      { id: 'count', label: `${partName} daily session count`, series: countSeries },
      { id: 'longest', label: `${partName} longest session`, series: longestSeries, unit: 'min' },
      { id: 'total', label: `${partName} total session time`, series: totalSeries, unit: 'min' },
      { id: 'first_start', label: `${partName} start time`, series: startSeries, unit: 'clock' },
      { id: 'midpoint', label: `${partName} time-of-day midpoint`, series: midSeries, unit: 'clock' },
    ]

    for (const met of metricDefs) {
      for (const outcome of outcomes.slice(0, 5)) {
        if (outcome.key.includes(partId) || testsCount >= maxTests) continue
        const xVals: number[] = []
        const yVals: number[] = []
        let pairedSessions = 0
        const evDays: EvidenceDay[] = []

        for (let i = 0; i < dates.length; i++) {
          const x = met.series[i]
          const y = outcome.detrendedValues[i]
          const rawY = outcome.values[i]
          if (x === null || y === null || rawY === null) continue
          xVals.push(x)
          yVals.push(y)
          pairedSessions += byDate.get(dates[i])?.length ?? 1
          const dayObj = dayByDate.get(dates[i])
          evDays.push({
            date: dates[i],
            title: dayObj?.title,
            highlights: dayObj?.highlights,
            driverValue:
              met.unit === 'clock'
                ? minutesSinceBoundaryToClock(x, dayBoundaryMinutes, '24h')
                : x,
            outcomeValue: rawY,
          })
        }

        if (xVals.length < Math.max(5, effectiveMinN)) continue
        testsCount++
        const sp = spearmanCorrelation(xVals, yVals)
        if (Math.abs(sp.rho) < 0.28 || sp.pValue >= 0.05) continue

        const dir = sp.rho > 0 ? 'positive' : 'negative'
        const signature = `session_metric|${partId}|${met.id}|${outcome.key}|${dir}`
        if (discardedSet.has(signature)) continue

        const isClock = met.unit === 'clock'
        const headline = isClock
          ? `${dir === 'positive' ? 'Later' : 'Earlier'} ${met.label} links to higher ${outcome.label}`
          : `${dir === 'positive' ? 'More' : 'Less'} ${met.label} coincides with higher ${outcome.label}`

        const facts = [
          `Spearman rho = ${sp.rho.toFixed(2)} across ${pairedSessions} sessions clustered over ${xVals.length} days (one day-level summary per day).`,
          isClock
            ? `Timing shifts around ${minutesSinceBoundaryToClock(mean(xVals), dayBoundaryMinutes, '12h')} correlate with ${outcome.label}.`
            : `Daily values averaged ${met.unit === 'min' ? formatDurationMinutes(mean(xVals)) : mean(xVals).toFixed(1)} across active days.`,
        ]

        candidates.push({
          test: {
            id: signature,
            testType: 'session_metric',
            driverKey: `${q?.id || 'q'}.${partId}.${met.id}`,
            driverLabel: met.label,
            driverKind: 'session',
            outcomeKey: outcome.key,
            outcomeLabel: outcome.label,
            outcomeKind: outcome.kind,
            unit: outcome.unit,
            lag: 0,
          },
          kind: 'numeric',
          n: xVals.length,
          pValue: sp.pValue,
          effectSize: sp.rho,
          direction: dir,
          headline,
          facts,
          evidenceDays: evDays.slice(0, 5),
          chartSpec: { chartType: 'timerange', questionId: part.questionId, partId: part.id },
          surprise: Math.min(10, Math.max(2, Math.abs(sp.rho) * 10)),
          signature,
        })
      }
    }

    // Within-session item link vs primary outcome (clustered at day level, reporting session + day counts)
    const dayRatingOutcome = outcomes.find((o) => o.key === 'derived.dayRating') || outcomes[0]
    if (dayRatingOutcome) {
      const partItemDays = new Map<string, { days: Set<string>; sessionCount: number }>()
      for (const s of list) {
        for (const itemId of s.itemIds) {
          const entry = partItemDays.get(itemId) || { days: new Set<string>(), sessionCount: 0 }
          entry.days.add(s.date)
          entry.sessionCount++
          partItemDays.set(itemId, entry)
        }
      }

      for (const [itemId, info] of partItemDays.entries()) {
        if (info.days.size < 3 || testsCount >= maxTests) continue
        const g1: number[] = []
        const g0: number[] = []
        const raw1: number[] = []
        const raw0: number[] = []
        const evDays: EvidenceDay[] = []

        for (let i = 0; i < dates.length; i++) {
          const dayS = byDate.get(dates[i])
          const y = dayRatingOutcome.detrendedValues[i]
          const rawY = dayRatingOutcome.values[i]
          if (!dayS || dayS.length === 0 || y === null || rawY === null) continue
          if (info.days.has(dates[i])) {
            g1.push(y)
            raw1.push(rawY)
            const dObj = dayByDate.get(dates[i])
            evDays.push({
              date: dates[i],
              title: dObj?.title,
              highlights: dObj?.highlights,
              outcomeValue: rawY,
            })
          } else {
            g0.push(y)
            raw0.push(rawY)
          }
        }

        if (g1.length < 3 || g0.length < 4) continue
        testsCount++
        const mwu = mannWhitneyU(g1, g0)
        if (mwu.pValue >= 0.05 || Math.abs(mwu.cliffsDelta) < 0.3) continue

        const diff = mean(raw1) - mean(raw0)
        const dir = diff > 0 ? 'positive' : 'negative'
        const itemName = itemMap.get(itemId)?.name || itemId
        const signature = `session_item|${partId}|${itemId}|${dayRatingOutcome.key}|${dir}`
        if (discardedSet.has(signature)) continue

        candidates.push({
          test: {
            id: signature,
            testType: 'session_metric',
            driverKey: `item:${itemId}`,
            driverLabel: itemName,
            driverKind: 'item',
            outcomeKey: dayRatingOutcome.key,
            outcomeLabel: dayRatingOutcome.label,
            outcomeKind: dayRatingOutcome.kind,
            unit: dayRatingOutcome.unit,
            lag: 0,
          },
          kind: 'numeric',
          n: g1.length + g0.length,
          pValue: mwu.pValue,
          effectSize: mwu.cliffsDelta,
          direction: dir,
          headline: `Sessions tagged "${itemName}" in ${part.label} shift ${dayRatingOutcome.label} (${diff >= 0 ? '+' : '-'}${formatValue(Math.abs(diff), dayRatingOutcome.unit)})`,
          facts: [
            `Clustered across ${info.sessionCount} sessions on ${g1.length} days (vs ${g0.length} other session days): ${dayRatingOutcome.label} averaged ${formatValue(mean(raw1), dayRatingOutcome.unit)} vs ${formatValue(mean(raw0), dayRatingOutcome.unit)}.`,
          ],
          evidenceDays: evDays.slice(0, 5),
          chartSpec: {
            chartType: 'scatter',
            outcomeKey: dayRatingOutcome.key,
            factorKey: `item:${itemId}`,
            lag: 0,
            range: 'all',
          },
          surprise: Math.min(10, Math.max(2, Math.abs(mwu.cliffsDelta) * 10)),
          signature,
        })
      }
    }
  }

  return { candidates, derivedOutcomes, testsCount }
}
