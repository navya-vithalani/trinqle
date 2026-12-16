import type { Answer, AnswerLink, Day, Part, PartTracking, Question } from '../../legacy/types'
import { deriveSessions, type SessionRecord } from '../sessions'
import { evaluatePartHitOnDate, formatTrackingTargetLabel } from '../tracking'
import { formatValue, formatWeekday } from './phrasing'
import { mannWhitneyU, mean, twoProportionZTest } from './stats'
import type { EvidenceDay, OutcomeSeries, RawCandidate } from './types'

export interface BinaryDriverInput {
  key: string
  label: string
  kind: 'yesno' | 'text' | 'item'
  values: (boolean | null)[]
}

/**
 * Generates the 3rd insight category ('target'):
 * checks target meet rates against day-of-week, day rating / mood outcomes, and habits/items,
 * keeping target analysis separate from regular numeric findings.
 */
export function buildTargetInsightCandidates(params: {
  dates: string[]
  dayByDate: Map<string, Day>
  answers: Answer[]
  answerLinks: AnswerLink[]
  questions: Question[]
  parts: Part[]
  outcomes: OutcomeSeries[]
  binaryDrivers: BinaryDriverInput[]
  dayBoundaryMinutes: number
  discardedSet: Set<string>
  maxTests: number
}): { candidates: RawCandidate[]; testsCount: number } {
  const {
    dates,
    dayByDate,
    answers,
    answerLinks,
    questions,
    parts,
    outcomes,
    binaryDrivers,
    dayBoundaryMinutes,
    discardedSet,
    maxTests,
  } = params

  const targetedParts = parts.filter(
    (p) => !p.deletedAt && Boolean((p.config as { tracking?: PartTracking })?.tracking)
  )
  if (targetedParts.length === 0) {
    return { candidates: [], testsCount: 0 }
  }

  const qMap = new Map(questions.map((q) => [q.id, q]))
  const sessions = deriveSessions({
    answers,
    answerLinks,
    questions,
    parts,
    dayBoundaryMinutes,
  })

  const ansByDatePart = new Map<string, Answer[]>()
  for (const a of answers) {
    if (a.deletedAt) continue
    const k = `${a.date}|${a.partId}`
    const arr = ansByDatePart.get(k) || []
    arr.push(a)
    ansByDatePart.set(k, arr)
  }
  const sessByDatePart = new Map<string, SessionRecord[]>()
  for (const s of sessions) {
    const k = `${s.date}|${s.partId}`
    const arr = sessByDatePart.get(k) || []
    arr.push(s)
    sessByDatePart.set(k, arr)
  }

  const candidates: RawCandidate[] = []
  let testsCount = 0

  for (const part of targetedParts) {
    if (testsCount >= maxTests) break
    const tracking = (part.config as { tracking?: PartTracking })?.tracking
    if (!tracking) continue

    const qLabel = qMap.get(part.questionId)?.label || 'Part'
    const partLabel = `${qLabel} (${part.label})`
    const goalText = formatTrackingTargetLabel(part, tracking)

    const hitByIdx: Array<boolean | null> = dates.map((d) => {
      const res = evaluatePartHitOnDate({
        part,
        tracking,
        dayAnswers: ansByDatePart.get(`${d}|${part.id}`) || [],
        daySessions: sessByDatePart.get(`${d}|${part.id}`) || [],
        dayBoundaryMinutes,
      })
      return res.answered ? res.hit : null
    })

    const answeredIndices = hitByIdx
      .map((h, i) => (h !== null ? i : -1))
      .filter((i) => i >= 0)
    if (answeredIndices.length < 7) continue

    const overallHits = answeredIndices.filter((i) => hitByIdx[i] === true).length
    const overallRatePct = Math.round((overallHits / answeredIndices.length) * 100)

    const makeChartSpec = () =>
      part.kind === 'yesno'
        ? { chartType: 'yesno' as const, questionId: part.questionId, partId: part.id }
        : part.kind === 'timerange'
          ? { chartType: 'timerange' as const, questionId: part.questionId, partId: part.id }
          : { chartType: 'scale_number' as const, questionId: part.questionId, partId: part.id }

    // 1. Target meet rate vs Day of Week
    for (let weekdayNum = 0; weekdayNum < 7; weekdayNum++) {
      if (testsCount >= maxTests) break
      let wdTotal = 0
      let wdHits = 0
      let othTotal = 0
      let othHits = 0
      const evDays: EvidenceDay[] = []

      for (const i of answeredIndices) {
        const dStr = dates[i]
        const isWd = new Date(dStr + 'T00:00:00').getDay() === weekdayNum
        const hit = hitByIdx[i] === true
        if (isWd) {
          wdTotal++
          if (hit) {
            wdHits++
            const dObj = dayByDate.get(dStr)
            evDays.push({ date: dStr, title: dObj?.title, highlights: dObj?.highlights })
          }
        } else {
          othTotal++
          if (hit) othHits++
        }
      }

      if (wdTotal < 3 || othTotal < 6) continue
      testsCount++
      const wdRate = wdHits / wdTotal
      const othRate = othHits / othTotal
      if (Math.abs(wdRate - othRate) < 0.25) continue

      const zTest = twoProportionZTest(wdHits, wdTotal, othHits, othTotal)
      if (zTest.pValue >= 0.05) continue

      const dir = wdRate > othRate ? 'positive' : 'negative'
      const signature = `target_weekday|${part.id}|${weekdayNum}|${dir}`
      if (discardedSet.has(signature)) continue

      const wdPct = Math.round(wdRate * 100)
      const othPct = Math.round(othRate * 100)
      const dayName = formatWeekday(weekdayNum)

      candidates.push({
        test: {
          id: signature,
          testType: 'target_factor',
          driverKey: `weekday:${weekdayNum}`,
          driverLabel: dayName,
          driverKind: 'weekday',
          outcomeKey: `target:${part.id}`,
          outcomeLabel: partLabel,
          outcomeKind: 'target',
          lag: 0,
        },
        kind: 'target',
        n: answeredIndices.length,
        pValue: zTest.pValue,
        effectSize: wdRate - othRate,
        direction: dir,
        headline: `${partLabel} meets target ${dir === 'positive' ? 'more often' : 'less often'} on ${dayName}s (${wdPct}% vs ${othPct}%)`,
        facts: [
          `${goalText} was met on ${wdHits} of ${wdTotal} ${dayName}s (${wdPct}%), compared to ${othPct}% on other days (${overallRatePct}% overall).`,
        ],
        evidenceDays: evDays.slice(0, 5),
        chartSpec: makeChartSpec(),
        surprise: Math.min(10, Math.max(2, Math.abs(wdRate - othRate) * 12)),
        signature,
      })
    }

    // 2. Target Hit vs Day Rating / Mood outcomes
    for (const outcome of outcomes.slice(0, 4)) {
      if (outcome.key.includes(part.id) || testsCount >= maxTests) continue
      const gHit: number[] = []
      const gMiss: number[] = []
      const rawHit: number[] = []
      const rawMiss: number[] = []
      const evDays: EvidenceDay[] = []

      for (const i of answeredIndices) {
        const y = outcome.detrendedValues[i]
        const rawY = outcome.values[i]
        if (y === null || rawY === null) continue
        if (hitByIdx[i] === true) {
          gHit.push(y)
          rawHit.push(rawY)
          const dObj = dayByDate.get(dates[i])
          evDays.push({ date: dates[i], title: dObj?.title, highlights: dObj?.highlights, outcomeValue: rawY })
        } else {
          gMiss.push(y)
          rawMiss.push(rawY)
        }
      }

      if (gHit.length < 3 || gMiss.length < 3) continue
      testsCount++
      const mwu = mannWhitneyU(gHit, gMiss)
      if (mwu.pValue >= 0.05 || Math.abs(mwu.cliffsDelta) < 0.3) continue

      const diff = mean(rawHit) - mean(rawMiss)
      const dir = diff > 0 ? 'positive' : 'negative'
      const signature = `target_outcome|${part.id}|${outcome.key}|${dir}`
      if (discardedSet.has(signature)) continue

      const diffStr = formatValue(Math.abs(diff), outcome.unit)
      candidates.push({
        test: {
          id: signature,
          testType: 'target_factor',
          driverKey: `target:${part.id}`,
          driverLabel: partLabel,
          driverKind: 'target',
          outcomeKey: outcome.key,
          outcomeLabel: outcome.label,
          outcomeKind: outcome.kind,
          unit: outcome.unit,
          lag: 0,
        },
        kind: 'target',
        n: gHit.length + gMiss.length,
        pValue: mwu.pValue,
        effectSize: mwu.cliffsDelta,
        direction: dir,
        headline: `Meeting your ${partLabel} goal aligns with ${dir === 'positive' ? 'higher' : 'lower'} ${outcome.label} (${diffStr})`,
        facts: [
          `On days "${goalText}" was met (${gHit.length}d), ${outcome.label} averaged ${formatValue(mean(rawHit), outcome.unit)} vs ${formatValue(mean(rawMiss), outcome.unit)} on other days (${gMiss.length}d).`,
        ],
        evidenceDays: evDays.slice(0, 5),
        chartSpec: makeChartSpec(),
        surprise: Math.min(10, Math.max(2, Math.abs(mwu.cliffsDelta) * 10)),
        signature,
      })
    }

    // 3. Binary habits / items vs Target Hit Rate
    for (const driver of binaryDrivers) {
      if (driver.key.includes(part.id) || testsCount >= maxTests) continue
      let withHits = 0
      let withTotal = 0
      let withoutHits = 0
      let withoutTotal = 0
      const evDays: EvidenceDay[] = []

      for (const i of answeredIndices) {
        const dv = driver.values[i]
        if (dv === null) continue
        const hit = hitByIdx[i] === true
        if (dv) {
          withTotal++
          if (hit) {
            withHits++
            const dObj = dayByDate.get(dates[i])
            evDays.push({ date: dates[i], title: dObj?.title, highlights: dObj?.highlights })
          }
        } else {
          withoutTotal++
          if (hit) withoutHits++
        }
      }

      if (withTotal < 3 || withoutTotal < 4) continue
      testsCount++
      const r1 = withHits / withTotal
      const r0 = withoutHits / withoutTotal
      if (Math.abs(r1 - r0) < 0.25) continue

      const zTest = twoProportionZTest(withHits, withTotal, withoutHits, withoutTotal)
      if (zTest.pValue >= 0.05) continue

      const dir = r1 > r0 ? 'positive' : 'negative'
      const signature = `target_driver|${driver.key}|${part.id}|${dir}`
      if (discardedSet.has(signature)) continue

      candidates.push({
        test: {
          id: signature,
          testType: 'target_factor',
          driverKey: driver.key,
          driverLabel: driver.label,
          driverKind: driver.kind,
          outcomeKey: `target:${part.id}`,
          outcomeLabel: partLabel,
          outcomeKind: 'target',
          lag: 0,
        },
        kind: 'target',
        n: withTotal + withoutTotal,
        pValue: zTest.pValue,
        effectSize: r1 - r0,
        direction: dir,
        headline: `${partLabel} goal is met ${Math.round(r1 * 100)}% of the time with ${driver.label} (vs ${Math.round(r0 * 100)}%)`,
        facts: [
          `Across ${withTotal} days with ${driver.label}, "${goalText}" landed ${withHits} times (${Math.round(r1 * 100)}%), compared to ${Math.round(r0 * 100)}% without it.`,
        ],
        evidenceDays: evDays.slice(0, 5),
        chartSpec: makeChartSpec(),
        surprise: Math.min(10, Math.max(2, Math.abs(r1 - r0) * 12)),
        signature,
      })
    }
  }

  return { candidates, testsCount }
}
