import type {
  Cycle,
  Day,
  FactRow,
  Qubit,
  QubitTracking,
  Trinket,
} from '../../data/types'
import { calculateAdaptiveBaseline, calculateCycleStats, daysBetween } from '../cycle'
import { addDays } from '../logicalDay'
import { evaluateWindowTarget } from '../timeValue'
import {
  composeAnomalyOutlierPhrasing,
  composeBestDaysPhrasing,
  composeChangePointPhrasing,
  composeRoughStretchPhrasing,
  composeStreakRecordPhrasing,
  formatValue,
  type PhrasingFormatOptions,
} from './phrasing'
import {
  calculateRobustZ,
  detectChangePoints,
  mannWhitneyU,
  mean,
  normalTwoTailedP,
  standardDeviation,
  twoProportionZTest,
} from './stats'
import type { EngineOptions, EvidenceDay, OutcomeSeries, RawCandidate } from './types'

export interface V3BinaryDriver {
  key: string
  label: string
  kind: 'yesno' | 'text' | 'item'
  values: (boolean | null)[]
}

export function directionFromStats(delta: number, diff: number): 'positive' | 'negative' | 'neutral' {
  if (delta > 0) return 'positive'
  if (delta < 0) return 'negative'
  if (diff > 0) return 'positive'
  if (diff < 0) return 'negative'
  return 'neutral'
}

export function collectV3DescriptorCandidates(params: {
  facts: FactRow[]
  dates: string[]
  windowEnd: string
  dayByDate: Map<string, Day>
  outcomes: OutcomeSeries[]
  binaryDrivers: V3BinaryDriver[]
  qubitsList: Qubit[]
  trinketsById: Map<string, Trinket>
  cycles: Cycle[]
  options: EngineOptions & { cycleEnabled?: boolean }
  effectiveMinN: number
  discardedSet: Set<string>
  phrasingOpts: PhrasingFormatOptions
  formatQubitLabel: (qubit: Qubit, trinketTitle: string | undefined) => string
  rawCandidates: RawCandidate[]
  maxTests: number
  testsEvaluated: number
}): number {
  const {
    facts,
    dates,
    windowEnd,
    dayByDate,
    outcomes,
    binaryDrivers,
    qubitsList,
    trinketsById,
    cycles,
    options,
    effectiveMinN,
    discardedSet,
    phrasingOpts,
    formatQubitLabel,
    rawCandidates,
    maxTests,
  } = params
  let testsEvaluated = params.testsEvaluated

  // Changepoints (CUSUM step shifts), single-day outliers, rough/peak stretches
  for (const outcome of outcomes) {
    const validPairs = dates
      .map((d, idx) => ({ date: d, val: outcome.values[idx] }))
      .filter((p): p is { date: string; val: number } => p.val !== null && !Number.isNaN(p.val))

    if (validPairs.length >= 25) {
      testsEvaluated++
      const cp = detectChangePoints(
        validPairs.map((p) => p.date),
        validPairs.map((p) => p.val)
      )
      if (cp) {
        const signature = `changepoint|${outcome.key}|${cp.splitDate.slice(0, 7)}`
        if (!discardedSet.has(signature)) {
          const phrasing = composeChangePointPhrasing(
            outcome.label,
            cp.splitDate,
            cp.preMean,
            cp.postMean,
            cp.diff,
            outcome.unit,
            phrasingOpts
          )
          const stdVal = standardDeviation(validPairs.map((p) => p.val)) || 1.0
          rawCandidates.push({
            test: {
              id: signature,
              testType: 'changepoint',
              driverKey: outcome.key,
              driverLabel: outcome.label,
              driverKind: 'derived',
              outcomeKey: outcome.key,
              outcomeLabel: outcome.label,
              outcomeKind: outcome.kind,
              unit: outcome.unit,
              lag: 0,
            },
            kind: 'numeric',
            n: validPairs.length,
            pValue: cp.pValue,
            effectSize: cp.diff,
            direction: cp.diff > 0 ? 'positive' : 'negative',
            headline: phrasing.headline,
            facts: phrasing.facts,
            evidenceDays: [],
            surprise: Math.min(10.0, Math.max(3.0, (Math.abs(cp.diff) / stdVal) * 4.0)),
            signature,
          })
        }
      }
    }

    if (validPairs.length >= 10) {
      const zRes = calculateRobustZ(validPairs.map((p) => p.val))
      if (zRes.mad > 0) {
        let bestIdx = -1
        let bestAbsZ = 0
        for (let i = 0; i < zRes.zScores.length; i++) {
          const az = Math.abs(zRes.zScores[i])
          if (az >= 3.0 && az > bestAbsZ) {
            bestAbsZ = az
            bestIdx = i
          }
        }
        if (bestIdx >= 0) {
          testsEvaluated++
          const pt = validPairs[bestIdx]
          const z = zRes.zScores[bestIdx]
          const sig = `outlier|${outcome.key}|${pt.date}`
          if (!discardedSet.has(sig)) {
            const phrasing = composeAnomalyOutlierPhrasing(
              outcome.label,
              pt.date,
              pt.val,
              zRes.medianVal,
              z,
              outcome.unit,
              phrasingOpts
            )
            const d = dayByDate.get(pt.date)
            rawCandidates.push({
              test: {
                id: sig,
                testType: 'anomaly_outlier',
                driverKey: outcome.key,
                driverLabel: outcome.label,
                driverKind: 'derived',
                outcomeKey: outcome.key,
                outcomeLabel: outcome.label,
                outcomeKind: outcome.kind,
                unit: outcome.unit,
                lag: 0,
              },
              kind: 'numeric',
              n: validPairs.length,
              pValue: normalTwoTailedP(Math.abs(z)),
              effectSize: z,
              direction: z > 0 ? 'positive' : 'negative',
              headline: phrasing.headline,
              facts: phrasing.facts,
              evidenceDays: [
                { date: pt.date, title: d?.title, highlights: d?.highlight, outcomeValue: pt.val },
              ],
              surprise: Math.min(10.0, Math.max(2.5, Math.abs(z) * 2.2)),
              signature: sig,
            })
          }
        }

        // Consecutive rough or peak stretch >= 3 calendar days
        for (const isLow of [true, false]) {
          let curRun: typeof validPairs = []
          let bestRun: typeof validPairs = []
          for (let i = 0; i < validPairs.length; i++) {
            const z = zRes.zScores[i]
            if (isLow ? z <= -1.2 : z >= 1.2) {
              const prev = curRun[curRun.length - 1]
              curRun = prev && daysBetween(prev.date, validPairs[i].date) !== 1
                ? [validPairs[i]]
                : [...curRun, validPairs[i]]
              if (curRun.length > bestRun.length) bestRun = [...curRun]
            } else {
              curRun = []
            }
          }
          if (bestRun.length >= 3) {
            testsEvaluated++
            const startD = bestRun[0].date
            const endD = bestRun[bestRun.length - 1].date
            const sig = `stretch|${outcome.key}|${startD}|${endD}|${isLow ? 'low' : 'high'}`
            if (!discardedSet.has(sig)) {
              const avgV = mean(bestRun.map((r) => r.val))
              const phrasing = composeRoughStretchPhrasing(
                outcome.label,
                startD,
                endD,
                bestRun.length,
                avgV,
                zRes.medianVal,
                isLow,
                outcome.unit,
                phrasingOpts
              )
              rawCandidates.push({
                test: {
                  id: sig,
                  testType: 'anomaly_stretch',
                  driverKey: outcome.key,
                  driverLabel: outcome.label,
                  driverKind: 'derived',
                  outcomeKey: outcome.key,
                  outcomeLabel: outcome.label,
                  outcomeKind: outcome.kind,
                  unit: outcome.unit,
                  lag: 0,
                },
                kind: 'numeric',
                n: validPairs.length,
                pValue: Math.max(0.002, 1 / (bestRun.length * 10)),
                effectSize: bestRun.length,
                direction: isLow ? 'negative' : 'positive',
                headline: phrasing.headline,
                facts: phrasing.facts,
                evidenceDays: bestRun.slice(-5).map((r) => ({
                  date: r.date,
                  outcomeValue: r.val,
                })),
                surprise: Math.min(10.0, Math.max(2.5, bestRun.length * 1.4)),
                signature: sig,
              })
            }
          }
        }
      }
    }
  }

  // Best days in common (top quartile dayRating)
  const ratedFacts = facts.filter((f) => typeof f.metrics.dayRating === 'number')
  if (ratedFacts.length >= 12) {
    const sortedByRating = [...ratedFacts].sort(
      (a, b) => Number(b.metrics.dayRating ?? 0) - Number(a.metrics.dayRating ?? 0)
    )
    const topN = Math.max(3, Math.floor(sortedByRating.length * 0.25))
    const topDates = new Set(sortedByRating.slice(0, topN).map((f) => f.date))
    const restDates = new Set(sortedByRating.slice(topN).map((f) => f.date))

    for (const driver of binaryDrivers) {
      let topHit = 0
      let restHit = 0
      let restTotal = 0
      let topTotal = 0
      for (let i = 0; i < dates.length; i++) {
        const dv = driver.values[i]
        if (dv === null) continue
        if (topDates.has(dates[i])) {
          topTotal++
          if (dv) topHit++
        } else if (restDates.has(dates[i])) {
          restTotal++
          if (dv) restHit++
        }
      }
      if (topTotal >= 3 && restTotal >= 5) {
        testsEvaluated++
        const topPct = topHit / topTotal
        const restPct = restHit / restTotal
        if (topPct > restPct + 0.15) {
          const propTest = twoProportionZTest(topHit, topTotal, restHit, restTotal)
          const sig = `best_days|${driver.key}`
          if (!discardedSet.has(sig)) {
            const phrasing = composeBestDaysPhrasing(driver.label, topPct, restPct, topTotal)
            rawCandidates.push({
              test: {
                id: sig,
                testType: 'best_days',
                driverKey: driver.key,
                driverLabel: driver.label,
                driverKind: driver.kind,
                outcomeKey: 'dayRating',
                outcomeLabel: 'Day Rating',
                outcomeKind: 'rating',
                lag: 0,
              },
              kind: 'numeric',
              n: topTotal + restTotal,
              pValue: propTest.pValue,
              effectSize: topPct - restPct,
              direction: 'positive',
              headline: phrasing.headline,
              facts: phrasing.facts,
              evidenceDays: Array.from(topDates).sort().slice(-5).map((date) => ({ date })),
              surprise: Math.min(10.0, Math.max(2.0, (topPct - restPct) * 10.0)),
              signature: sig,
            })
          }
        }
      }
    }
  }

  // Cycle phase effects (only when Cycle module active)
  if (options.cycleEnabled && cycles.length > 0 && testsEvaluated < maxTests) {
    const activeCycles = [...cycles]
      .filter((c) => !c.deletedAt)
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
    if (activeCycles.length > 0) {
      const cycleBaseline = calculateAdaptiveBaseline(activeCycles)
      const cycleStats = calculateCycleStats(activeCycles)
      const estLen = Math.round(cycleBaseline.averageLengthDays || 28)
      const isCycleRegular = cycleStats.hasEnoughData && cycleStats.isRegular
      const phaseDefs = [
        { key: 'menstrual', label: 'Menstrual (Flow) days' },
        { key: 'luteal', label: 'Pre-period (5 days before)' },
        { key: 'follicular', label: 'Post-period week' },
      ]

      const flowEndOffsetOf = (c: Cycle) =>
        c.endDate
          ? Math.max(0, daysBetween(c.startDate, c.endDate))
          : Math.max(4, Math.min(10, daysBetween(c.startDate, windowEnd)))

      const getDatePhase = (dStr: string): string | null => {
        for (const c of activeCycles) {
          const sinceStart = daysBetween(c.startDate, dStr)
          if (sinceStart >= 0 && sinceStart <= flowEndOffsetOf(c)) return 'menstrual'
        }
        for (let idx = 0; idx < activeCycles.length; idx++) {
          const c = activeCycles[idx]
          const daysUntilStart = daysBetween(dStr, c.startDate)
          if (daysUntilStart >= 1 && daysUntilStart <= 5) return 'luteal'
          const flowEndOffset = flowEndOffsetOf(c)
          const sinceStart = daysBetween(c.startDate, dStr)
          if (
            idx === activeCycles.length - 1 &&
            isCycleRegular &&
            sinceStart >= Math.max(flowEndOffset + 8, estLen - 5) &&
            sinceStart < estLen
          ) {
            return 'luteal'
          }
        }
        for (const c of activeCycles) {
          const flowEndOffset = flowEndOffsetOf(c)
          const sinceStart = daysBetween(c.startDate, dStr)
          if (sinceStart > flowEndOffset && sinceStart <= flowEndOffset + 7) return 'follicular'
        }
        return null
      }

      const cycleScopeStart = addDays(activeCycles[0].startDate, -5)
      for (const phase of phaseDefs) {
        for (const outcome of outcomes) {
          if (testsEvaluated >= maxTests) break
          const pVals: number[] = []
          const oVals: number[] = []
          const ev: EvidenceDay[] = []
          for (let i = 0; i < dates.length; i++) {
            if (dates[i] < cycleScopeStart) continue
            const val = outcome.values[i]
            if (val === null) continue
            if (getDatePhase(dates[i]) === phase.key) {
              pVals.push(val)
              ev.push({ date: dates[i], outcomeValue: val })
            } else {
              oVals.push(val)
            }
          }
          if (pVals.length >= 3 && oVals.length >= 5) {
            testsEvaluated++
            const mwu = mannWhitneyU(pVals, oVals)
            const diff = mwu.mean1 - mwu.mean0
            const dir = directionFromStats(mwu.cliffsDelta, diff)
            const sig = `cycle|${phase.key}|${outcome.key}|${dir}`
            if (discardedSet.has(sig)) continue
            const diffStr = formatValue(Math.abs(diff), outcome.unit === 'timeOfDay' ? 'minutes' : outcome.unit)
            const mean1Str = formatValue(mwu.mean1, outcome.unit, phrasingOpts)
            const mean0Str = formatValue(mwu.mean0, outcome.unit, phrasingOpts)
            const dirWord = outcome.unit === 'timeOfDay'
              ? diff >= 0 ? 'later' : 'earlier'
              : diff >= 0 ? 'higher' : 'lower'
            rawCandidates.push({
              test: {
                id: sig,
                testType: 'cycle_phase',
                driverKey: `cycle:${phase.key}`,
                driverLabel: phase.label,
                driverKind: 'cycle',
                outcomeKey: outcome.key,
                outcomeLabel: outcome.label,
                outcomeKind: outcome.kind,
                unit: outcome.unit,
                lag: 0,
              },
              kind: 'numeric',
              n: pVals.length + oVals.length,
              pValue: mwu.pValue,
              effectSize: mwu.cliffsDelta,
              direction: dir,
              headline: `${phase.label}: ${outcome.label} averages ${diffStr} ${dirWord}`,
              facts: [
                `During ${phase.label.toLowerCase()}, ${outcome.label} averaged ${mean1Str} across ${pVals.length} days vs ${mean0Str} across ${oVals.length} other days.`,
              ],
              evidenceDays: ev.slice(-5),
              surprise: Math.min(10.0, Math.max(1.5, Math.abs(mwu.cliffsDelta) * 10.0)),
              signature: sig,
            })
          }
        }
      }
    }
  }

  // Opt-in tracking extras: streaks
  if (options.trackingExtras?.streaks) {
    for (const driver of binaryDrivers) {
      if (driver.kind !== 'yesno') continue
      let longest = 0
      let cur = 0
      let prevHitDate: string | null = null
      for (let i = 0; i < driver.values.length; i++) {
        const curDate = facts[i]?.date
        if (driver.values[i] === true && curDate) {
          cur = prevHitDate && daysBetween(prevHitDate, curDate) === 1 ? cur + 1 : 1
          prevHitDate = curDate
          if (cur > longest) longest = cur
        } else {
          cur = 0
          prevHitDate = null
        }
      }
      if (longest >= 7) {
        const sig = `streak|${driver.key}`
        if (!discardedSet.has(sig)) {
          const phrasing = composeStreakRecordPhrasing(driver.label, longest, false)
          rawCandidates.push({
            test: {
              id: sig,
              testType: 'streak_record',
              driverKey: driver.key,
              driverLabel: driver.label,
              driverKind: 'yesno',
              outcomeKey: driver.key,
              outcomeLabel: driver.label,
              outcomeKind: 'scale',
              lag: 0,
            },
            kind: 'numeric',
            n: driver.values.length,
            pValue: Math.max(0.001, 1.0 / (longest * 2.0)),
            effectSize: longest,
            direction: 'positive',
            headline: phrasing.headline,
            facts: phrasing.facts,
            evidenceDays: [],
            surprise: Math.min(10.0, Math.max(2.0, (longest / 7.0) * 3.0)),
            signature: sig,
          })
        }
      }
    }
  }

  // Opt-in tracking extras: targets
  if (options.trackingExtras?.targets) {
    for (const q of qubitsList) {
      const tracking = (q.config as { tracking?: QubitTracking }).tracking
      if (!tracking) continue
      const label = formatQubitLabel(q, trinketsById.get(q.trinketId)?.title)
      const mKey = `qubit:${q.id}`
      const hitSeries = facts.map((f) => {
        if (tracking.mode === 'window') {
          const sOff = f.metrics[`qubit:${q.id}:startOffsetMin`]
          const eOff = f.metrics[`qubit:${q.id}:endOffsetMin`]
          return evaluateWindowTarget({
            startOffsetMin: typeof sOff === 'number' ? sOff : null,
            endOffsetMin: typeof eOff === 'number' ? eOff : null,
            windowStart: tracking.start,
            windowEnd: tracking.end,
            toleranceMin: tracking.toleranceMin,
            dayStartsAtMinutes: phrasingOpts.dayStartsAtMinutes,
          })
        }
        const val = f.metrics[mKey]
        if (val === null || val === undefined) return null
        if (tracking.mode === 'yesno' && typeof val === 'boolean') {
          return tracking.want === 'yes' ? val === true : val === false
        }
        if (tracking.mode === 'compare' && typeof val === 'number') {
          if (tracking.op === 'gte') return val >= tracking.value
          if (tracking.op === 'lte') return val <= tracking.value
          return Math.abs(val - tracking.value) <= 1e-6
        }
        if (tracking.mode === 'duration' && typeof val === 'number') {
          if (tracking.op === 'gte') return val >= tracking.minutes
          if (tracking.op === 'lte') return val <= tracking.minutes
          return Math.abs(val - tracking.minutes) <= 1e-6
        }
        return null
      })

      for (const outcome of outcomes) {
        if (outcome.key === mKey || testsEvaluated >= maxTests) continue
        const hitVals: number[] = []
        const missVals: number[] = []
        for (let i = 0; i < dates.length; i++) {
          const h = hitSeries[i]
          const ov = outcome.detrendedValues[i]
          if (h === null || ov === null) continue
          if (h) hitVals.push(ov)
          else missVals.push(ov)
        }
        if (hitVals.length >= effectiveMinN && missVals.length >= effectiveMinN) {
          testsEvaluated++
          const mwu = mannWhitneyU(hitVals, missVals)
          const diff = mwu.mean1 - mwu.mean0
          const dir = directionFromStats(mwu.cliffsDelta, diff)
          const sig = `target|${mKey}|${outcome.key}|${dir}`
          if (discardedSet.has(sig)) continue
          const diffStr = formatValue(Math.abs(diff), outcome.unit === 'timeOfDay' ? 'minutes' : outcome.unit)
          const dirWord = outcome.unit === 'timeOfDay'
            ? dir === 'positive' ? 'later' : 'earlier'
            : dir === 'positive' ? 'higher' : 'lower'
          rawCandidates.push({
            test: {
              id: sig,
              testType: 'target_factor',
              driverKey: mKey,
              driverLabel: label,
              driverKind: 'target',
              outcomeKey: outcome.key,
              outcomeLabel: outcome.label,
              outcomeKind: outcome.kind,
              unit: outcome.unit,
              lag: 0,
            },
            kind: 'target',
            n: hitVals.length + missVals.length,
            pValue: mwu.pValue,
            effectSize: mwu.cliffsDelta,
            direction: dir,
            headline: `When meeting your ${label} target, ${outcome.label} averages ${diffStr} ${dirWord}`,
            facts: [
              `Target met on ${hitVals.length} of ${hitVals.length + missVals.length} logged days.`,
            ],
            evidenceDays: [],
            surprise: Math.min(10.0, Math.max(1.5, Math.abs(mwu.cliffsDelta) * 10.0)),
            signature: sig,
          })
        }
      }
    }
  }

  return testsEvaluated
}
