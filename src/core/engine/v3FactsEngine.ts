import type {
  AnswerValue,
  Cycle,
  Day,
  FactRow,
  Item,
  NumberQubitConfig,
  Qubit,
  QubitTracking,
  Trinket,
  YesNoQubitConfig,
} from '../../data/types'
import { calculateAdaptiveBaseline, calculateCycleStats, daysBetween } from '../cycle'
import { formatChoiceOptionLabel } from '../choiceGroup'
import { resolveCanonicalItemId, isActiveOnDate } from '../effectiveDating'
import { addDays } from '../logicalDay'
import { evaluateWindowTarget } from '../timeValue'
import {
  composeAnomalyOutlierPhrasing,
  composeBinaryDriverPhrasing,
  composeBestDaysPhrasing,
  composeChangePointPhrasing,
  composeLibraryLagPhrasing,
  composeNumericDriverPhrasing,
  composeRoughStretchPhrasing,
  composeStreakRecordPhrasing,
  composeWeekdayPhrasing,
  formatValue,
  type PhrasingFormatOptions,
} from './phrasing'
import {
  benjaminiHochberg,
  calculateRobustZ,
  detectChangePoints,
  detrendWeekday,
  mannWhitneyU,
  mean,
  normalTwoTailedP,
  spearmanCorrelation,
  standardDeviation,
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

export interface V3TextAnswerInput {
  date: string
  qubitId: string
  value: AnswerValue
}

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

interface BinaryDriver {
  key: string
  label: string
  kind: 'yesno' | 'text' | 'item'
  values: (boolean | null)[]
}

interface ContinuousDriver {
  key: string
  label: string
  kind: 'timerange' | 'number' | 'scale'
  unit?: string
  values: (number | null)[]
}

function tokenizeWords(raw: string): string[] {
  const cleaned = raw
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s'-]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  if (!cleaned) return []
  return cleaned.split(' ').filter((w) => w.length >= 2)
}

function extractNgrams(tokens: string[], minLen = 2, maxLen = 4): string[] {
  const out = new Set<string>()
  for (let i = 0; i < tokens.length; i++) {
    for (let len = minLen; len <= maxLen && i + len <= tokens.length; len++) {
      const slice = tokens.slice(i, i + len)
      if (new Set(slice).size === 1) continue
      out.add(slice.join(' '))
    }
  }
  return Array.from(out)
}

function formatQubitInsightLabel(qubit: Qubit, trinketTitle: string | undefined): string {
  if (qubit.kind === 'yesno' && (qubit.config as Partial<YesNoQubitConfig>).choice) {
    return formatChoiceOptionLabel(qubit)
  }
  return trinketTitle ? `${trinketTitle}: ${qubit.title}` : qubit.title
}

function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0
  let inter = 0
  for (const tok of a) {
    if (b.has(tok)) inter++
  }
  const union = a.size + b.size - inter
  return union > 0 ? inter / union : 0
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
    return {
      windowStart,
      windowEnd,
      nGenerated: 0,
      nAboveBar: 0,
      bar,
      insights: [],
    }
  }

  const dateToIndex = new Map(dates.map((d, idx) => [d, idx]))
  const factByDate = new Map(facts.map((f) => [f.date, f]))
  const dayByDate = new Map(
    days.filter((d) => !d.deletedAt && !d.practice).map((d) => [d.date, d])
  )
  const trinketsById = new Map(trinkets.filter((t) => !t.deletedAt).map((t) => [t.id, t]))
  const itemsById = new Map(items.filter((i) => !i.deletedAt).map((i) => [i.id, i]))
  const qubitsList = qubits.filter((q) => !q.deletedAt)
  const qubitsById = new Map(qubitsList.map((q) => [q.id, q]))
  const effectiveMinN = Math.min(minN, dates.length)

  let testsEvaluated = 0
  let truncated = false
  const lagMaxTests = Math.max(50, Math.floor(maxTests * 0.25))
  const coreMaxTests = Math.max(50, Math.floor(maxTests * 0.55))
  const descriptorMaxTests = Math.max(50, maxTests)

  const DESCRIPTIVE_TEST_TYPES = new Set([
    'anomaly_outlier',
    'anomaly_stretch',
    'changepoint',
    'streak_record',
    'phrase_frequency',
    'days_alike',
  ])

  // Build outcomes & drivers strictly from B1 FactRows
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

  const ratingVals = facts.map((f) =>
    typeof f.metrics.dayRating === 'number' ? f.metrics.dayRating : null
  )
  pushOutcome('dayRating', 'Day Rating', 'rating', ratingVals, '/10')

  const binaryDrivers: BinaryDriver[] = []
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
    } else if (q.kind === 'scale') {
      const vals = facts.map((f) => {
        const v = f.metrics[mKey]
        return typeof v === 'number' && Number.isFinite(v) ? v : null
      })
      pushOutcome(mKey, label, 'scale', vals, '/10')
      continuousDrivers.push({ key: mKey, label, kind: 'scale', unit: '/10', values: vals })
    } else if (q.kind === 'number') {
      const unit = (q.config as Partial<NumberQubitConfig>).unit
      const vals = facts.map((f) => {
        const v = f.metrics[mKey]
        return typeof v === 'number' && Number.isFinite(v) ? v : null
      })
      pushOutcome(mKey, label, 'number', vals, unit)
      continuousDrivers.push({ key: mKey, label, kind: 'number', unit, values: vals })
    } else if (q.kind === 'time') {
      const durVals = facts.map((f) => {
        const v = f.metrics[mKey]
        return typeof v === 'number' && Number.isFinite(v) ? v : null
      })
      if (durVals.some((v) => v !== null)) {
        pushOutcome(mKey, `${label} duration`, 'timerange', durVals, 'minutes')
        continuousDrivers.push({
          key: mKey,
          label: `${label} duration`,
          kind: 'timerange',
          unit: 'minutes',
          values: durVals,
        })
      }

      const startKey = `qubit:${q.id}:startOffsetMin`
      const startVals = facts.map((f) => {
        const v = f.metrics[startKey]
        return typeof v === 'number' && Number.isFinite(v) ? v : null
      })
      if (startVals.some((v) => v !== null)) {
        pushOutcome(startKey, `${label} start time`, 'number', startVals, 'timeOfDay')
        continuousDrivers.push({
          key: startKey,
          label: `${label} start time`,
          kind: 'number',
          unit: 'timeOfDay',
          values: startVals,
        })
      }

      const endKey = `qubit:${q.id}:endOffsetMin`
      const endVals = facts.map((f) => {
        const v = f.metrics[endKey]
        return typeof v === 'number' && Number.isFinite(v) ? v : null
      })
      if (endVals.some((v) => v !== null)) {
        pushOutcome(endKey, `${label} end time`, 'number', endVals, 'timeOfDay')
      }
    } else if (q.kind === 'text') {
      const vals = facts.map((f) => {
        if (!isActiveOnDate(tr, f.date) || !isActiveOnDate(q, f.date)) return null
        const v = f.metrics[mKey]
        if (v === true) return true
        if (v === false) return false
        return null
      })
      if (vals.some((v) => v === true)) {
        binaryDrivers.push({ key: mKey, label: `${label} note`, kind: 'text', values: vals })
      }
    }
  }

  // Per-trinket scale ratings & repeating counts from FactRow.metrics
  for (const tr of trinketsById.values()) {
    if (tr.rating?.mode === 'scale') {
      const rKey = `trinket:${tr.id}:rating`
      const rVals = facts.map((f) => {
        const v = f.metrics[rKey]
        return typeof v === 'number' && Number.isFinite(v) ? v : null
      })
      pushOutcome(rKey, `${tr.title} rating`, 'scale', rVals, '/10')
      continuousDrivers.push({ key: rKey, label: `${tr.title} rating`, kind: 'scale', unit: '/10', values: rVals })
    }
    if (tr.repeats) {
      const cKey = `trinket:${tr.id}:count`
      const cVals = facts.map((f) => {
        const v = f.metrics[cKey]
        return typeof v === 'number' && Number.isFinite(v) ? v : null
      })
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
    const itemName = item?.name || itemId
    const earliestSeen = Array.from(dSet).sort()[0]
    const minEligibleDate =
      item?.since && /^\d{4}-\d{2}-\d{2}$/.test(item.since) && item.since < earliestSeen
        ? item.since
        : earliestSeen
    binaryDrivers.push({
      key: `item:${itemId}`,
      label: itemName,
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
            ev.push({
              date: dates[i],
              title: d?.title,
              highlights: d?.highlight,
              driverValue: true,
              outcomeValue: rawOVal,
            })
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
          const direction =
            mwu.cliffsDelta > 0
              ? 'positive'
              : mwu.cliffsDelta < 0
                ? 'negative'
                : rawDiff > 0
                  ? 'positive'
                  : rawDiff < 0
                    ? 'negative'
                    : 'neutral'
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
            evidenceDays: ev.slice(0, 6),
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
        // Avoid correlating same qubit's duration with its own startOffsetMin as trivial unless distinct qubits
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
          ev.push({
            date: dates[i],
            title: d?.title,
            highlights: d?.highlight,
            driverValue: x,
            outcomeValue: rawY,
          })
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
            evidenceDays: ev.slice(0, 6),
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
        const dayOfWeek = new Date(dates[i] + 'T12:00:00Z').getUTCDay()
        if (dayOfWeek === wd) {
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
        const dir =
          mwu.cliffsDelta > 0
            ? 'positive'
            : mwu.cliffsDelta < 0
              ? 'negative'
              : diff > 0
                ? 'positive'
                : diff < 0
                  ? 'negative'
                  : 'neutral'
        const signature = `weekday|${wd}|${outcome.key}|${dir}`
        if (discardedSet.has(signature)) continue

        const phrasing = composeWeekdayPhrasing(
          wd,
          outcome.label,
          mwu.mean1,
          mwu.mean0,
          diff,
          outcome.unit,
          phrasingOpts
        )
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
          evidenceDays: ev.slice(0, 5),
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

  for (let a = 0; a < frequentItems.length && lagTestsEvaluated < lagMaxTests && testsEvaluated < descriptorMaxTests; a++) {
    for (let b = 0; b < frequentItems.length && lagTestsEvaluated < lagMaxTests && testsEvaluated < descriptorMaxTests; b++) {
      if (a === b) continue
      const itemA = frequentItems[a]
      const itemB = frequentItems[b]
      for (let lag = 1; lag <= 3; lag++) {
        if (lagTestsEvaluated >= lagMaxTests || testsEvaluated >= descriptorMaxTests) {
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
          const hasA = itemA.datesSet.has(dates[i])
          const hasBNext = itemB.datesSet.has(nextDate)
          if (hasA) {
            aPresent++
            if (hasBNext) {
              abCount++
              ev.push({ date: dates[i], title: itemA.name })
            }
          } else {
            aAbsent++
            if (hasBNext) notABCount++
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
            const phrasing = composeLibraryLagPhrasing(
              itemA.name,
              itemB.name,
              lag,
              pA,
              pNotA,
              abCount
            )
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
              evidenceDays: ev.slice(0, 5),
              surprise: Math.min(10.0, Math.max(2.0, (pA - pNotA) * 12.0)),
              signature,
            })
          }
        }
      }
    }
  }

  // 5. Changepoints (CUSUM step shifts), Single-day Outliers, Rough/Peak Stretches
  for (const outcome of outcomes) {
    const validPairs = dates
      .map((d, idx) => ({ date: d, val: outcome.values[idx] }))
      .filter((p): p is { date: string; val: number } => p.val !== null && !Number.isNaN(p.val))

    if (validPairs.length >= 25) {
      testsEvaluated++
      const datesArr = validPairs.map((p) => p.date)
      const valsArr = validPairs.map((p) => p.val)
      const cp = detectChangePoints(datesArr, valsArr)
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
          const stdVal = standardDeviation(valsArr) || 1.0
          const surprise = Math.min(10.0, Math.max(3.0, (Math.abs(cp.diff) / stdVal) * 4.0))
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
            surprise,
            signature,
          })
        }
      }
    }

    if (validPairs.length >= 10) {
      const zRes = calculateRobustZ(validPairs.map((p) => p.val))
      if (zRes.mad > 0) {
        // Strongest outlier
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
            const pVal = normalTwoTailedP(Math.abs(z))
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
              pValue: pVal,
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
            const hit = isLow ? z <= -1.2 : z >= 1.2
            if (hit) {
              const prev = curRun[curRun.length - 1]
              if (prev && daysBetween(prev.date, validPairs[i].date) !== 1) {
                curRun = [validPairs[i]]
              } else {
                curRun.push(validPairs[i])
              }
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
                evidenceDays: bestRun.slice(0, 5).map((r) => ({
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

  // 6. Best Days in Common (Top quartile dayRating)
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
              evidenceDays: Array.from(topDates).slice(0, 5).map((date) => ({ date })),
              surprise: Math.min(10.0, Math.max(2.0, (topPct - restPct) * 10.0)),
              signature: sig,
            })
          }
        }
      }
    }
  }

  // 7. Cycle Phase Effects (only when Cycle module active)
  if (options.cycleEnabled && cycles.length > 0 && testsEvaluated < maxTests) {
    const activeCycles = [...cycles]
      .filter((c) => !c.deletedAt)
      .sort((a, b) => a.startDate.localeCompare(b.startDate))
    if (activeCycles.length > 0) {
      const cycleBaseline = calculateAdaptiveBaseline(activeCycles)
      const cycleStats = calculateCycleStats(activeCycles)
      const estLen = Math.round(cycleBaseline.averageLengthDays || 28)
      const isCycleRegular =
        cycleStats.hasEnoughData && cycleStats.stdDevDays !== null && cycleStats.stdDevDays <= 6
      const toUtcMs = (ymd: string) => new Date(ymd + 'T00:00:00Z').getTime()
      const dayDiff = (fromYmd: string, toYmd: string) =>
        Math.round((toUtcMs(toYmd) - toUtcMs(fromYmd)) / 86400000)

      const phaseDefs = [
        { key: 'menstrual', label: 'Menstrual (Flow) days' },
        { key: 'luteal', label: 'Pre-period (5 days before)' },
        { key: 'follicular', label: 'Post-period week' },
      ]

      const getDatePhase = (dStr: string): string | null => {
        for (let idx = 0; idx < activeCycles.length; idx++) {
          const c = activeCycles[idx]
          const flowEndOffset = c.endDate
            ? Math.max(0, dayDiff(c.startDate, c.endDate))
            : Math.max(4, Math.min(10, dayDiff(c.startDate, windowEnd)))
          const sinceStart = dayDiff(c.startDate, dStr)
          if (sinceStart >= 0 && sinceStart <= flowEndOffset) return 'menstrual'
        }
        for (let idx = 0; idx < activeCycles.length; idx++) {
          const c = activeCycles[idx]
          const daysUntilStart = dayDiff(dStr, c.startDate)
          if (daysUntilStart >= 1 && daysUntilStart <= 5) return 'luteal'
          const flowEndOffset = c.endDate
            ? Math.max(0, dayDiff(c.startDate, c.endDate))
            : Math.max(4, Math.min(10, dayDiff(c.startDate, windowEnd)))
          const sinceStart = dayDiff(c.startDate, dStr)
          if (
            idx === activeCycles.length - 1 &&
            isCycleRegular &&
            sinceStart >= Math.max(flowEndOffset + 8, estLen - 5) &&
            sinceStart < estLen
          ) {
            return 'luteal'
          }
        }
        for (let idx = 0; idx < activeCycles.length; idx++) {
          const c = activeCycles[idx]
          const flowEndOffset = c.endDate
            ? Math.max(0, dayDiff(c.startDate, c.endDate))
            : Math.max(4, Math.min(10, dayDiff(c.startDate, windowEnd)))
          const sinceStart = dayDiff(c.startDate, dStr)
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
            const dir =
              mwu.cliffsDelta > 0
                ? 'positive'
                : mwu.cliffsDelta < 0
                  ? 'negative'
                  : diff > 0
                    ? 'positive'
                    : diff < 0
                      ? 'negative'
                      : 'neutral'
            const sig = `cycle|${phase.key}|${outcome.key}|${dir}`
            if (discardedSet.has(sig)) continue
            const diffStr = formatValue(Math.abs(diff), outcome.unit === 'timeOfDay' ? 'minutes' : outcome.unit)
            const mean1Str = formatValue(mwu.mean1, outcome.unit, phrasingOpts)
            const mean0Str = formatValue(mwu.mean0, outcome.unit, phrasingOpts)
            const dirWord =
              outcome.unit === 'timeOfDay'
                ? diff >= 0
                  ? 'later'
                  : 'earlier'
                : diff >= 0
                  ? 'higher'
                  : 'lower'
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
              evidenceDays: ev.slice(0, 5),
              surprise: Math.min(10.0, Math.max(1.5, Math.abs(mwu.cliffsDelta) * 10.0)),
              signature: sig,
            })
          }
        }
      }
    }
  }

  // 8. Switchable Tracking Extras: Streaks & Targets (opt-in only)
  if (options.trackingExtras?.streaks) {
    for (const driver of binaryDrivers) {
      if (driver.kind !== 'yesno') continue
      let longest = 0
      let cur = 0
      let prevHitDate: string | null = null
      for (let i = 0; i < driver.values.length; i++) {
        const val = driver.values[i]
        const curDate = facts[i]?.date
        if (val === true && curDate) {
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

  if (options.trackingExtras?.targets) {
    for (const q of qubitsList) {
      const cfg = q.config as { tracking?: QubitTracking }
      const tracking = cfg.tracking
      if (!tracking) continue
      const tr = trinketsById.get(q.trinketId)
      const label = formatQubitInsightLabel(q, tr?.title)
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
          const dir =
            mwu.cliffsDelta > 0
              ? 'positive'
              : mwu.cliffsDelta < 0
                ? 'negative'
                : diff > 0
                  ? 'positive'
                  : diff < 0
                    ? 'negative'
                    : 'neutral'
          const sig = `target|${mKey}|${outcome.key}|${dir}`
          if (discardedSet.has(sig)) continue
          const diffStr = formatValue(Math.abs(diff), outcome.unit === 'timeOfDay' ? 'minutes' : outcome.unit)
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
            headline: `When meeting your ${label} target, ${outcome.label} averages ${diffStr} ${dir === 'positive' ? 'higher' : 'lower'}`,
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

  // 9. Language-agnostic Text Writing Insights (phrases + days that read alike)
  interface WrittenPiece {
    date: string
    sourceKey: string
    sourceLabel: string
    text: string
    tokens: string[]
    tokenSet: Set<string>
  }
  const writtenPieces: WrittenPiece[] = []
  for (const d of dayByDate.values()) {
    if (!factByDate.has(d.date)) continue
    if (d.highlight && d.highlight.trim().length > 0) {
      const toks = tokenizeWords(d.highlight)
      if (toks.length >= 2) {
        writtenPieces.push({
          date: d.date,
          sourceKey: 'highlight',
          sourceLabel: 'Daily highlight',
          text: d.highlight.trim(),
          tokens: toks,
          tokenSet: new Set(toks),
        })
      }
    }
  }
  for (const ans of textAnswers) {
    if (!factByDate.has(ans.date) || typeof ans.value !== 'string') continue
    const q = qubitsById.get(ans.qubitId)
    if (!q || q.kind !== 'text') continue
    const tr = trinketsById.get(q.trinketId)
    const toks = tokenizeWords(ans.value)
    if (toks.length >= 2) {
      writtenPieces.push({
        date: ans.date,
        sourceKey: `qubit:${q.id}`,
        sourceLabel: formatQubitInsightLabel(q, tr?.title),
        text: ans.value.trim(),
        tokens: toks,
        tokenSet: new Set(toks),
      })
    }
  }

  if (facts.length >= 6 && writtenPieces.length >= 3) {
    // Phrase frequency across distinct dates
    const phraseDates = new Map<string, Set<string>>()
    for (const p of writtenPieces) {
      for (const gram of extractNgrams(p.tokens)) {
        const set = phraseDates.get(gram) ?? new Set<string>()
        set.add(p.date)
        phraseDates.set(gram, set)
      }
    }
    const repeatedPhrases = Array.from(phraseDates.entries())
      .filter(([, ds]) => ds.size >= 3)
      .sort((a, b) => b[1].size - a[1].size)
      .slice(0, 15)

    for (const [phrase, ds] of repeatedPhrases) {
      const sig = `phrase_freq|${phrase}`
      if (!discardedSet.has(sig)) {
        const pct = Math.round((ds.size / facts.length) * 100)
        rawCandidates.push({
          test: {
            id: sig,
            testType: 'phrase_frequency',
            driverKey: phrase,
            driverLabel: phrase,
            driverKind: 'phrase',
            outcomeKey: 'writing',
            outcomeLabel: 'Writing',
            outcomeKind: 'scale',
            lag: 0,
          },
          kind: 'text',
          n: facts.length,
          pValue: Math.max(0.005, 1 / (ds.size * 5)),
          effectSize: pct / 100,
          direction: 'neutral',
          headline: `Repeated phrase in your writing: "${phrase}"`,
          facts: [`Appeared across ${ds.size} distinct days (${pct}% of logged days).`],
          evidenceDays: Array.from(ds).slice(0, 5).map((date) => ({ date })),
          highlightPhrase: phrase,
          surprise: Math.min(8.5, Math.max(2.0, ds.size * 1.1)),
          signature: sig,
        })
      }

      // Test top phrases against outcomes
      for (const outcome of outcomes.slice(0, 6)) {
        if (testsEvaluated >= maxTests) break
        const g1: number[] = []
        const g0: number[] = []
        for (let i = 0; i < dates.length; i++) {
          const ov = outcome.detrendedValues[i]
          if (ov === null) continue
          if (ds.has(dates[i])) g1.push(ov)
          else g0.push(ov)
        }
        if (g1.length >= 3 && g0.length >= 5) {
          testsEvaluated++
          const mwu = mannWhitneyU(g1, g0)
          const diff = mwu.mean1 - mwu.mean0
          const dir = diff > 0 ? 'positive' : diff < 0 ? 'negative' : 'neutral'
          const sigP = `phrase_driver|${phrase}|${outcome.key}|${dir}`
          if (!discardedSet.has(sigP)) {
            rawCandidates.push({
              test: {
                id: sigP,
                testType: 'phrase_driver',
                driverKey: phrase,
                driverLabel: `"${phrase}"`,
                driverKind: 'phrase',
                outcomeKey: outcome.key,
                outcomeLabel: outcome.label,
                outcomeKind: outcome.kind,
                unit: outcome.unit,
                lag: 0,
              },
              kind: 'text',
              n: g1.length + g0.length,
              pValue: mwu.pValue,
              effectSize: mwu.cliffsDelta,
              direction: dir,
              headline: `When writing "${phrase}", ${outcome.label} was ${dir === 'positive' ? 'higher' : 'lower'}`,
              facts: [
                `${outcome.label} averaged ${formatValue(mwu.mean1, outcome.unit, phrasingOpts)} on "${phrase}" days vs ${formatValue(mwu.mean0, outcome.unit, phrasingOpts)} otherwise.`,
              ],
              evidenceDays: Array.from(ds).slice(0, 5).map((date) => ({ date })),
              highlightPhrase: phrase,
              surprise: Math.min(10.0, Math.max(2.0, Math.abs(mwu.cliffsDelta) * 9.5)),
              signature: sigP,
            })
          }
        }
      }
    }

    // Days that read alike (strictly within same sourceKey)
    const bySource = new Map<string, WrittenPiece[]>()
    for (const p of writtenPieces) {
      const list = bySource.get(p.sourceKey) ?? []
      list.push(p)
      bySource.set(p.sourceKey, list)
    }
    for (const [sKey, list] of bySource.entries()) {
      if (list.length < 4) continue
      const recent = list.slice(-40)
      let bestPair: { a: WrittenPiece; b: WrittenPiece; sim: number } | null = null
      for (let i = 0; i < recent.length; i++) {
        for (let j = i + 1; j < recent.length; j++) {
          if (recent[i].date === recent[j].date) continue
          if (recent[i].tokenSet.size < 4 || recent[j].tokenSet.size < 4) continue
          const sim = jaccardSimilarity(recent[i].tokenSet, recent[j].tokenSet)
          if (sim >= 0.45 && (!bestPair || sim > bestPair.sim)) {
            bestPair = { a: recent[i], b: recent[j], sim }
          }
        }
      }
      if (bestPair) {
        const sig = `days_alike|${sKey}|${bestPair.a.date}|${bestPair.b.date}`
        if (!discardedSet.has(sig)) {
          const pct = Math.round(bestPair.sim * 100)
          rawCandidates.push({
            test: {
              id: sig,
              testType: 'days_alike',
              driverKey: sKey,
              driverLabel: bestPair.a.sourceLabel,
              driverKind: 'phrase',
              outcomeKey: sKey,
              outcomeLabel: bestPair.a.sourceLabel,
              outcomeKind: 'scale',
              lag: 0,
            },
            kind: 'text',
            n: list.length,
            pValue: Math.max(0.005, 1 - bestPair.sim),
            effectSize: bestPair.sim,
            direction: 'neutral',
            headline: `Two ${bestPair.a.sourceLabel} entries read closely alike (${pct}% overlap)`,
            facts: [`${bestPair.a.date} and ${bestPair.b.date} share very similar wording.`],
            evidenceDays: [
              { date: bestPair.a.date, highlights: bestPair.a.text },
              { date: bestPair.b.date, highlights: bestPair.b.text },
            ],
            surprise: Math.min(8.5, Math.max(2.5, bestPair.sim * 9.0)),
            signature: sig,
          })
        }
      }
    }
  }

  // BH FDR across inferential hypothesis tests only (avoid skewing q-values with heuristic counts/milestones)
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
        : Math.min(
            10.0,
            Math.max(0.5, Math.max(0.0, 1.0 - qVal) * 10.0 * Math.min(1.0, Math.sqrt(n / 60.0)))
          )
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

  return {
    windowStart,
    windowEnd,
    nGenerated,
    nAboveBar,
    bar,
    truncated,
    insights: selected,
  }
}
