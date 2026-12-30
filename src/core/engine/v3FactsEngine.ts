import type {
  Cycle,
  Day,
  FactRow,
  Item,
  NumberQubitConfig,
  Qubit,
  Trinket,
} from '../../data/types'
import { formatChoiceOptionLabel, getChoiceConfig } from '../choice'
import { isActiveOnDate, resolveCanonicalItemId } from '../effectiveDating'
import { addDays } from '../logicalDay'
import {
  composeBinaryDriverPhrasing,
  composeLibraryLagPhrasing,
  composeNumericDriverPhrasing,
  composeWeekdayPhrasing,
  type PhrasingFormatOptions,
} from './phrasing'
import {
  benjaminiHochberg,
  detrendWeekday,
  mannWhitneyU,
  mean,
  spearmanCorrelation,
  twoProportionZTest,
} from './stats'
import type {
  CandidateResult,
  EngineOptions,
  EngineRunOutput,
  EvidenceDay,
  OutcomeSeries,
  RawCandidate,
} from './types'
import {
  collectV3DescriptorCandidates,
  directionFromStats,
  type V3BinaryDriver,
} from './v3Descriptors'
import { collectV3TextCandidates, type V3TextAnswerInput } from './v3TextInsights'

export type { V3TextAnswerInput }

export interface GenerateV3InsightsInput {
  facts: FactRow[]
  days: Day[]
  textAnswers?: V3TextAnswerInput[]
  trinkets: Trinket[]
  qubits: Qubit[]
  items: Item[]
  cycles?: Cycle[]
  options?: EngineOptions & {
    dayStartsAtMinutes?: number
    timeFormat?: '12h' | '24h'
    cycleEnabled?: boolean
  }
}

interface ContinuousDriver {
  key: string
  label: string
  kind: 'timerange' | 'number' | 'scale'
  unit?: string
  values: (number | null)[]
}

const DESCRIPTIVE_TEST_TYPES = new Set([
  'anomaly_outlier',
  'anomaly_stretch',
  'changepoint',
  'streak_record',
  'phrase_frequency',
  'days_alike',
])

function formatQubitInsightLabel(qubit: Qubit, trinketTitle: string | undefined): string {
  return trinketTitle ? `${trinketTitle}: ${qubit.title}` : qubit.title
}

function numericSeries(facts: FactRow[], key: string): (number | null)[] {
  return facts.map((f) => {
    const v = f.metrics[key]
    return typeof v === 'number' && Number.isFinite(v) ? v : null
  })
}

/**
 * Pure deterministic v3 Insights generator fed directly by B1's `FactRow[]` daily table.
 * Excludes practice and legacy rows. Never produces parked items
 * (tag/item-context candidates, entry-level tests, or Curious tier).
 */
export function generateV3InsightsFromFacts(input: GenerateV3InsightsInput): EngineRunOutput {
  const {
    facts: rawFacts,
    days,
    textAnswers = [],
    trinkets,
    qubits,
    items,
    cycles = [],
    options = {},
  } = input

  const bar = options.bar ?? 6.5
  const minShow = options.minShow ?? 20
  const minN = options.minN ?? 5
  const maxTests = options.maxTests ?? 50000
  const discardedSet = new Set(options.discardedSignatures ?? [])
  const phrasingOpts: PhrasingFormatOptions = {
    dayStartsAtMinutes: options.dayStartsAtMinutes ?? 180,
    timeFormat: options.timeFormat ?? '12h',
  }

  const facts = [...rawFacts]
    .filter((f) => !f.practice && !f.legacy)
    .sort((a, b) => a.date.localeCompare(b.date))

  const dates = facts.map((f) => f.date)
  const windowStart = dates[0] || ''
  const windowEnd = dates[dates.length - 1] || ''
  if (facts.length === 0) {
    return { windowStart, windowEnd, nGenerated: 0, nAboveBar: 0, bar, insights: [] }
  }

  const dateToIndex = new Map(dates.map((d, idx) => [d, idx]))
  const factByDate = new Map(facts.map((f) => [f.date, f]))
  const dayByDate = new Map(days.filter((d) => !d.deletedAt && !d.practice).map((d) => [d.date, d]))
  const trinketsById = new Map(trinkets.filter((t) => !t.deletedAt).map((t) => [t.id, t]))
  const itemsById = new Map(items.filter((i) => !i.deletedAt).map((i) => [i.id, i]))
  const qubitsList = qubits.filter((q) => !q.deletedAt)
  const qubitsById = new Map(qubitsList.map((q) => [q.id, q]))
  const effectiveMinN = Math.min(minN, dates.length)

  let testsEvaluated = 0
  let truncated = false
  const lagMaxTests = Math.max(50, Math.floor(maxTests * 0.25))
  const coreMaxTests = Math.max(50, Math.floor(maxTests * 0.55))

  const outcomes: OutcomeSeries[] = []
  const pushOutcome = (
    key: string,
    label: string,
    kind: OutcomeSeries['kind'],
    values: (number | null)[],
    unit?: string
  ) => {
    if (!values.some((v) => v !== null && !Number.isNaN(v))) return
    const dt = detrendWeekday(dates, values)
    outcomes.push({
      key,
      label,
      kind,
      unit,
      values,
      detrendedValues: dt.hasEnoughData ? dt.detrendedValues : values,
      isWeekdayDetrended: dt.hasEnoughData,
    })
  }

  pushOutcome('dayRating', 'Day Rating', 'rating', numericSeries(facts, 'dayRating'), '/10')

  const binaryDrivers: V3BinaryDriver[] = []
  const continuousDrivers: ContinuousDriver[] = []

  // Per-qubit metrics from FactRow.metrics
  for (const q of qubitsList) {
    const tr = trinketsById.get(q.trinketId)
    if (!tr) continue
    const label = formatQubitInsightLabel(q, tr.title)
    const mKey = `qubit:${q.id}`

    if (q.kind === 'yesno') {
      const vals = facts.map((f) => {
        const v = f.metrics[mKey]
        return typeof v === 'boolean' ? v : null
      })
      if (vals.some((v) => v !== null)) {
        binaryDrivers.push({ key: mKey, label, kind: 'yesno', values: vals })
      }
    } else if (q.kind === 'choice') {
      const cfg = getChoiceConfig(q)
      for (const opt of cfg?.options ?? []) {
        const optKey = `qubit:${opt.id}`
        const vals = facts.map((f) => {
          const v = f.metrics[optKey]
          return typeof v === 'boolean' ? v : null
        })
        if (vals.some((v) => v !== null)) {
          binaryDrivers.push({
            key: optKey,
            label: formatChoiceOptionLabel(q, opt),
            kind: 'yesno',
            values: vals,
          })
        }
      }
    } else if (q.kind === 'scale') {
      const vals = numericSeries(facts, mKey)
      pushOutcome(mKey, label, 'scale', vals, '/10')
      continuousDrivers.push({ key: mKey, label, kind: 'scale', unit: '/10', values: vals })
    } else if (q.kind === 'number') {
      const unit = (q.config as Partial<NumberQubitConfig>).unit
      const vals = numericSeries(facts, mKey)
      pushOutcome(mKey, label, 'number', vals, unit)
      continuousDrivers.push({ key: mKey, label, kind: 'number', unit, values: vals })
    } else if (q.kind === 'time') {
      const durVals = numericSeries(facts, mKey)
      if (durVals.some((v) => v !== null)) {
        pushOutcome(mKey, `${label} duration`, 'timerange', durVals, 'minutes')
        continuousDrivers.push({ key: mKey, label: `${label} duration`, kind: 'timerange', unit: 'minutes', values: durVals })
      }
      const startKey = `${mKey}:startOffsetMin`
      const startVals = numericSeries(facts, startKey)
      if (startVals.some((v) => v !== null)) {
        pushOutcome(startKey, `${label} start time`, 'number', startVals, 'timeOfDay')
        continuousDrivers.push({ key: startKey, label: `${label} start time`, kind: 'number', unit: 'timeOfDay', values: startVals })
      }
      const endKey = `${mKey}:endOffsetMin`
      const endVals = numericSeries(facts, endKey)
      if (endVals.some((v) => v !== null)) {
        pushOutcome(endKey, `${label} end time`, 'number', endVals, 'timeOfDay')
      }
    } else if (q.kind === 'text') {
      const vals = facts.map((f) => {
        if (!isActiveOnDate(tr, f.date) || !isActiveOnDate(q, f.date)) return null
        const v = f.metrics[mKey]
        return v === true ? true : v === false ? false : null
      })
      if (vals.some((v) => v === true)) {
        binaryDrivers.push({ key: mKey, label: `${label} note`, kind: 'text', values: vals })
      }
    }
  }

  // Per-trinket repeating counts
  for (const tr of trinketsById.values()) {
    if (tr.repeats) {
      const cKey = `trinket:${tr.id}:count`
      const cVals = numericSeries(facts, cKey)
      if (cVals.some((v) => v !== null && v > 0)) {
        pushOutcome(cKey, `${tr.title} entries`, 'number', cVals, 'entries')
        continuousDrivers.push({ key: cKey, label: `${tr.title} entries`, kind: 'number', unit: 'entries', values: cVals })
      }
    }
  }

  // Canonical item presence from FactRow.itemIds (>= 3 days)
  const itemDatesMap = new Map<string, Set<string>>()
  for (const f of facts) {
    for (const rawId of f.itemIds) {
      const canonical = resolveCanonicalItemId(rawId, itemsById)
      const set = itemDatesMap.get(canonical) ?? new Set<string>()
      set.add(f.date)
      itemDatesMap.set(canonical, set)
    }
  }
  for (const [itemId, dSet] of itemDatesMap.entries()) {
    if (dSet.size < 3) continue
    const item = itemsById.get(itemId)
    const earliestSeen = Array.from(dSet).sort()[0]
    const minEligibleDate =
      item?.since && /^\d{4}-\d{2}-\d{2}$/.test(item.since) && item.since < earliestSeen
        ? item.since
        : earliestSeen
    binaryDrivers.push({
      key: `item:${itemId}`,
      label: item?.name || itemId,
      kind: 'item',
      values: facts.map((f) =>
        dSet.has(f.date) ? true : f.saved && f.date >= minEligibleDate ? false : null
      ),
    })
  }

  const rawCandidates: RawCandidate[] = []

  // 1. Binary driver vs Outcome (Mann-Whitney U, lags 0..3)
  for (const driver of binaryDrivers) {
    if (testsEvaluated >= coreMaxTests) {
      truncated = true
      break
    }
    for (const outcome of outcomes) {
      if (driver.key === outcome.key) continue
      if (testsEvaluated >= coreMaxTests) {
        truncated = true
        break
      }
      for (let lag = 0; lag <= 3; lag++) {
        if (testsEvaluated >= coreMaxTests) {
          truncated = true
          break
        }
        const g1: number[] = []
        const g0: number[] = []
        const raw1: number[] = []
        const raw0: number[] = []
        const ev: EvidenceDay[] = []
        for (let i = 0; i < dates.length; i++) {
          const tIdx = lag === 0 ? i : dateToIndex.get(addDays(dates[i], lag))
          if (tIdx === undefined) continue
          const dVal = driver.values[i]
          const oVal = outcome.detrendedValues[tIdx]
          const rawOVal = outcome.values[tIdx]
          if (dVal === null || oVal === null || rawOVal === null) continue
          const d = dayByDate.get(dates[i])
          if (dVal) {
            g1.push(oVal)
            raw1.push(rawOVal)
            ev.push({ date: dates[i], title: d?.title, highlights: d?.highlight, driverValue: true, outcomeValue: rawOVal })
          } else {
            g0.push(oVal)
            raw0.push(rawOVal)
          }
        }
        if (g1.length >= effectiveMinN && g0.length >= effectiveMinN) {
          testsEvaluated++
          const mwu = mannWhitneyU(g1, g0)
          const rawMean1 = mean(raw1)
          const rawMean0 = mean(raw0)
          const rawDiff = rawMean1 - rawMean0
          if (mwu.cliffsDelta !== 0 && rawDiff !== 0 && Math.sign(mwu.cliffsDelta) !== Math.sign(rawDiff)) {
            continue
          }
          const direction = directionFromStats(mwu.cliffsDelta, rawDiff)
          const signature = `bin|${driver.key}|${outcome.key}|lag:${lag}|${direction}`
          if (discardedSet.has(signature)) continue
          const phrasing = composeBinaryDriverPhrasing(
            driver.label,
            outcome.label,
            rawMean1,
            rawMean0,
            g1.length,
            g0.length,
            lag,
            outcome.unit,
            phrasingOpts
          )
          rawCandidates.push({
            test: {
              id: signature,
              testType: 'binary_outcome',
              driverKey: driver.key,
              driverLabel: driver.label,
              driverKind: driver.kind,
              outcomeKey: outcome.key,
              outcomeLabel: outcome.label,
              outcomeKind: outcome.kind,
              unit: outcome.unit,
              lag,
            },
            kind: 'numeric',
            n: g1.length + g0.length,
            pValue: mwu.pValue,
            effectSize: mwu.cliffsDelta,
            direction,
            headline: phrasing.headline,
            facts: phrasing.facts,
            evidenceDays: ev.slice(-6),
            surprise: Math.min(10.0, Math.max(1.0, Math.abs(mwu.cliffsDelta) * 10.0)),
            signature,
          })
        }
      }
    }
  }

  // 2. Continuous driver vs Outcome (Spearman, lags 0..3)
  for (const driver of continuousDrivers) {
    if (testsEvaluated >= coreMaxTests) {
      truncated = true
      break
    }
    for (const outcome of outcomes) {
      if (driver.key === outcome.key) continue
      if (driver.key.split(':').slice(0, 2).join(':') === outcome.key.split(':').slice(0, 2).join(':')) {
        continue
      }
      if (testsEvaluated >= coreMaxTests) {
        truncated = true
        break
      }
      for (let lag = 0; lag <= 3; lag++) {
        if (testsEvaluated >= coreMaxTests) {
          truncated = true
          break
        }
        const xs: number[] = []
        const ys: number[] = []
        const ev: EvidenceDay[] = []
        for (let i = 0; i < dates.length; i++) {
          const tIdx = lag === 0 ? i : dateToIndex.get(addDays(dates[i], lag))
          if (tIdx === undefined) continue
          const x = driver.values[i]
          const y = outcome.detrendedValues[tIdx]
          const rawY = outcome.values[tIdx]
          if (x === null || y === null || rawY === null) continue
          xs.push(x)
          ys.push(y)
          const d = dayByDate.get(dates[i])
          ev.push({ date: dates[i], title: d?.title, highlights: d?.highlight, driverValue: x, outcomeValue: rawY })
        }
        if (xs.length >= Math.max(5, effectiveMinN)) {
          testsEvaluated++
          const sp = spearmanCorrelation(xs, ys)
          const direction = sp.rho > 0 ? 'positive' : sp.rho < 0 ? 'negative' : 'neutral'
          const signature = `num|${driver.key}|${outcome.key}|lag:${lag}|${direction}`
          if (discardedSet.has(signature)) continue
          const phrasing = composeNumericDriverPhrasing(
            driver.label,
            outcome.label,
            sp.rho,
            xs.length,
            lag,
            driver.unit === 'timeOfDay' ? 'clock time' : driver.unit,
            outcome.unit === 'timeOfDay' ? 'clock time' : outcome.unit
          )
          rawCandidates.push({
            test: {
              id: signature,
              testType: 'numeric_outcome',
              driverKey: driver.key,
              driverLabel: driver.label,
              driverKind: driver.kind,
              outcomeKey: outcome.key,
              outcomeLabel: outcome.label,
              outcomeKind: outcome.kind,
              unit: outcome.unit,
              lag,
            },
            kind: 'numeric',
            n: xs.length,
            pValue: sp.pValue,
            effectSize: sp.rho,
            direction,
            headline: phrasing.headline,
            facts: phrasing.facts,
            evidenceDays: ev.slice(-6),
            surprise: Math.min(10.0, Math.max(1.0, Math.abs(sp.rho) * 10.0)),
            signature,
          })
        }
      }
    }
  }

  // 3. Weekday effects on Outcomes
  for (const outcome of outcomes) {
    for (let wd = 0; wd < 7; wd++) {
      if (testsEvaluated >= maxTests) {
        truncated = true
        break
      }
      const wVals: number[] = []
      const otherVals: number[] = []
      const ev: EvidenceDay[] = []
      for (let i = 0; i < dates.length; i++) {
        const val = outcome.values[i]
        if (val === null) continue
        if (new Date(dates[i] + 'T12:00:00Z').getUTCDay() === wd) {
          wVals.push(val)
          const d = dayByDate.get(dates[i])
          ev.push({ date: dates[i], title: d?.title, highlights: d?.highlight, outcomeValue: val })
        } else {
          otherVals.push(val)
        }
      }
      if (wVals.length >= 3 && otherVals.length >= 6) {
        testsEvaluated++
        const mwu = mannWhitneyU(wVals, otherVals)
        const diff = mwu.mean1 - mwu.mean0
        const dir = directionFromStats(mwu.cliffsDelta, diff)
        const signature = `weekday|${wd}|${outcome.key}|${dir}`
        if (discardedSet.has(signature)) continue
        const phrasing = composeWeekdayPhrasing(wd, outcome.label, mwu.mean1, mwu.mean0, diff, outcome.unit, phrasingOpts)
        rawCandidates.push({
          test: {
            id: signature,
            testType: 'weekday_effect',
            driverKey: `weekday:${wd}`,
            driverLabel: String(wd),
            driverKind: 'weekday',
            outcomeKey: outcome.key,
            outcomeLabel: outcome.label,
            outcomeKind: outcome.kind,
            unit: outcome.unit,
            lag: 0,
          },
          kind: 'numeric',
          n: wVals.length + otherVals.length,
          pValue: mwu.pValue,
          effectSize: mwu.cliffsDelta,
          direction: dir,
          headline: phrasing.headline,
          facts: phrasing.facts,
          evidenceDays: ev.slice(-5),
          surprise: Math.min(10.0, Math.max(1.5, Math.abs(mwu.cliffsDelta) * 9.5)),
          signature,
        })
      }
    }
  }

  // 4. Library lag (Item A at day d -> Item B at day d+1..3)
  let lagTestsEvaluated = 0
  const frequentItems = Array.from(itemDatesMap.entries())
    .filter(([, s]) => s.size >= 3)
    .map(([id, s]) => ({ id, name: itemsById.get(id)?.name || id, datesSet: s }))

  for (let a = 0; a < frequentItems.length && lagTestsEvaluated < lagMaxTests && testsEvaluated < maxTests; a++) {
    for (let b = 0; b < frequentItems.length && lagTestsEvaluated < lagMaxTests && testsEvaluated < maxTests; b++) {
      if (a === b) continue
      const itemA = frequentItems[a]
      const itemB = frequentItems[b]
      for (let lag = 1; lag <= 3; lag++) {
        if (lagTestsEvaluated >= lagMaxTests || testsEvaluated >= maxTests) {
          truncated = true
          break
        }
        let aPresent = 0
        let aAbsent = 0
        let abCount = 0
        let notABCount = 0
        const ev: EvidenceDay[] = []
        for (let i = 0; i < dates.length; i++) {
          const nextDate = addDays(dates[i], lag)
          if (!dateToIndex.has(nextDate)) continue
          if (itemA.datesSet.has(dates[i])) {
            aPresent++
            if (itemB.datesSet.has(nextDate)) {
              abCount++
              ev.push({ date: dates[i], title: itemA.name })
            }
          } else {
            aAbsent++
            if (itemB.datesSet.has(nextDate)) notABCount++
          }
        }
        lagTestsEvaluated++
        if (aPresent >= 3 && aAbsent >= 3 && abCount >= 2) {
          testsEvaluated++
          const propTest = twoProportionZTest(abCount, aPresent, notABCount, aAbsent)
          const pA = abCount / aPresent
          const pNotA = notABCount / aAbsent
          if (pA > pNotA + 0.15) {
            const signature = `library_lag|${itemA.id}|${itemB.id}|lag:${lag}`
            if (discardedSet.has(signature)) continue
            const phrasing = composeLibraryLagPhrasing(itemA.name, itemB.name, lag, pA, pNotA, abCount)
            rawCandidates.push({
              test: {
                id: signature,
                testType: 'library_lag',
                driverKey: `item:${itemA.id}`,
                driverLabel: itemA.name,
                driverKind: 'item',
                outcomeKey: `item:${itemB.id}`,
                outcomeLabel: itemB.name,
                outcomeKind: 'scale',
                lag,
              },
              kind: 'numeric',
              n: aPresent + aAbsent,
              pValue: propTest.pValue,
              effectSize: pA - pNotA,
              direction: 'positive',
              headline: phrasing.headline,
              facts: phrasing.facts,
              evidenceDays: ev.slice(-5),
              surprise: Math.min(10.0, Math.max(2.0, (pA - pNotA) * 12.0)),
              signature,
            })
          }
        }
      }
    }
  }

  // 5. Descriptors, Cycle phases & Opt-in tracking extras
  testsEvaluated = collectV3DescriptorCandidates({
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
    formatQubitLabel: formatQubitInsightLabel,
    rawCandidates,
    maxTests,
    testsEvaluated,
  })

  // 6. Language-agnostic writing insights
  collectV3TextCandidates({
    facts,
    dates,
    factByDate,
    dayByDate,
    textAnswers,
    qubitsById,
    trinketsById,
    outcomes,
    discardedSet,
    phrasingOpts,
    formatQubitLabel: formatQubitInsightLabel,
    rawCandidates,
    maxTests,
    testsEvaluated,
  })

  // BH FDR across inferential hypothesis tests only
  const inferentialIndices: number[] = []
  const inferentialPValues: number[] = []
  rawCandidates.forEach((c, idx) => {
    if (!DESCRIPTIVE_TEST_TYPES.has(c.test.testType)) {
      inferentialIndices.push(idx)
      inferentialPValues.push(c.pValue)
    }
  })
  const inferentialQValues = benjaminiHochberg(inferentialPValues)
  const qValues = rawCandidates.map((c) => c.pValue)
  inferentialIndices.forEach((origIdx, k) => {
    qValues[origIdx] = inferentialQValues[k]
  })

  const scored: CandidateResult[] = rawCandidates.map((cand, idx) => {
    const qVal = qValues[idx]
    const n = cand.n
    const sureness =
      n < 8
        ? Math.min(0.95, Math.max(0.1, (1.0 - qVal) * (n / 8.0) * 0.95))
        : Math.min(10.0, Math.max(0.5, Math.max(0.0, 1.0 - qVal) * 10.0 * Math.min(1.0, Math.sqrt(n / 60.0))))
    const surprise = cand.surprise
    const score = Math.min(10.0, Math.max(0.0, Math.sqrt(sureness * surprise)))
    return {
      test: cand.test,
      kind: cand.kind ?? 'numeric',
      n,
      pValue: cand.pValue,
      qValue: qVal,
      effectSize: cand.effectSize,
      direction: cand.direction,
      headline: cand.headline,
      facts: cand.facts,
      evidenceDays: cand.evidenceDays,
      ...(cand.highlightPhrase ? { highlightPhrase: cand.highlightPhrase } : {}),
      sureness: Number(sureness.toFixed(1)),
      surprise: Number(surprise.toFixed(1)),
      score: Number(score.toFixed(1)),
      signature: cand.signature,
    }
  })

  const deduped = new Map<string, CandidateResult>()
  for (const c of scored) {
    if (!deduped.has(c.signature) || c.score > deduped.get(c.signature)!.score) {
      deduped.set(c.signature, c)
    }
  }

  const allScored = Array.from(deduped.values()).sort((a, b) => b.score - a.score)
  const nGenerated = allScored.length
  const aboveBar = allScored.filter((c) => c.score >= bar)
  const nAboveBar = aboveBar.length

  const MAX_RETURNED = 120
  let selected = aboveBar
  if (selected.length < minShow) {
    const belowBar = allScored.filter((c) => c.score < bar)
    selected = [...selected, ...belowBar.slice(0, minShow - selected.length)]
  }
  if (selected.length > MAX_RETURNED) {
    const textBucket = selected.filter((c) => c.kind === 'text').slice(0, 25)
    const targetBucket = selected.filter((c) => c.kind === 'target').slice(0, 25)
    const reserved = new Set([...textBucket, ...targetBucket].map((c) => c.signature))
    const remaining = selected
      .filter((c) => !reserved.has(c.signature))
      .slice(0, MAX_RETURNED - reserved.size)
    selected = [...textBucket, ...targetBucket, ...remaining].sort((a, b) => b.score - a.score)
  }

  return { windowStart, windowEnd, nGenerated, nAboveBar, bar, truncated, insights: selected }
}
