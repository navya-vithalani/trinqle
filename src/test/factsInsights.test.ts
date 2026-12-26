import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { TrinqleDB } from '../data/db'
import {
  AnswerRepository,
  ChapterRepository,
  DayRepository,
  EntryRepository,
  FactsRepository,
  flushPendingFactsRebuilds,
  StudioRepository,
} from '../data/repositories'
import { FACTS_BUILDER_VERSION } from '../core/factsBuilder'
import { generateV3InsightsFromFacts } from '../core/engine/v3FactsEngine'
import {
  discardV3Insight,
  generateAndSaveV3Insights,
  loadAllV3Insights,
  rateV3Insight,
  restoreV3Insight,
} from '../core/insightsService'
import { addDays } from '../core/logicalDay'
import type { FactRow, Qubit, Trinket } from '../data/types'

function mulberry32(seed: number) {
  let t = seed
  return () => {
    t += 0x6d2b79f5
    let r = Math.imul(t ^ (t >>> 15), 1 | t)
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r)
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296
  }
}

describe('Facts Insights Engine & Persistence', () => {
  it('surfaces planted choice-option & time-of-day effects above bar and excludes curious tier', () => {
    const rng = mulberry32(42)
    const trWorkout: Trinket = {
      id: 'tr_workout',
      jarId: 'jar_1',
      title: 'Workout',
      order: 1,
      repeats: true,
      label: { mode: 'none' },
      rating: { mode: 'none' },
      children: [],
      suggestOnTag: true,
      tagLabel: true,
      pinToCapture: false,
      validFrom: '2026-08-01',
      createdAt: 1,
      updatedAt: 1,
    }
    const qCardio: Qubit = {
      id: 'q_cardio',
      trinketId: 'tr_workout',
      kind: 'yesno',
      title: 'Cardio',
      order: 1,
      level: 'extra',
      config: {
        noOnSavedDay: true,
        choice: { groupId: 'g_w', groupTitle: 'Workout', mode: 'single', display: 'row' },
      },
      inherit: false,
      validFrom: '2026-08-01',
      createdAt: 1,
      updatedAt: 1,
    }
    const qMood: Qubit = {
      id: 'q_mood',
      trinketId: 'tr_workout',
      kind: 'scale',
      title: 'Mood',
      order: 2,
      level: 'extra',
      config: { display: 'slider' },
      inherit: false,
      validFrom: '2026-08-01',
      createdAt: 1,
      updatedAt: 1,
    }
    const qWake: Qubit = {
      id: 'q_wake',
      trinketId: 'tr_workout',
      kind: 'time',
      title: 'Wake',
      order: 3,
      level: 'extra',
      config: { anchor: 'endsOnDay' },
      inherit: false,
      validFrom: '2026-08-01',
      createdAt: 1,
      updatedAt: 1,
    }

    const facts: FactRow[] = []
    for (let i = 0; i < 90; i++) {
      const date = addDays('2026-08-01', i)
      const didCardio = i % 2 === 0
      const wd = new Date(date + 'T12:00:00Z').getUTCDay()
      const wakeOffset = wd === 0 || wd === 6 ? 330 : 210 // Weekends much later wake
      const mood = Math.min(10, Math.max(0, (didCardio ? 8.2 : 3.5) + (rng() - 0.5) * 1.4))
      facts.push({
        date,
        saved: true,
        dayRatingScore: didCardio ? 7.5 : 5,
        metrics: {
          dayRating: didCardio ? 7.5 : 5,
          [`qubit:${qCardio.id}`]: didCardio,
          [`qubit:${qMood.id}`]: Number(mood.toFixed(1)),
          [`qubit:${qWake.id}:startOffsetMin`]: wakeOffset + Math.round((rng() - 0.5) * 20),
        },
        itemIds: [],
        entryRows: [],
        builderVersion: 1,
        updatedAt: 1,
      })
    }

    // Add one practice and one legacy FactRow that must be ignored
    facts.push({
      date: '2026-12-01',
      saved: true,
      practice: true,
      metrics: { [`qubit:${qCardio.id}`]: false, [`qubit:${qMood.id}`]: 10 },
      itemIds: [],
      entryRows: [],
      updatedAt: 1,
    })
    facts.push({
      date: '2025-01-01',
      saved: true,
      legacy: true,
      metrics: { [`qubit:${qCardio.id}`]: false, [`qubit:${qMood.id}`]: 10 },
      itemIds: [],
      entryRows: [],
      updatedAt: 1,
    })

    const out = generateV3InsightsFromFacts({
      facts,
      days: [],
      trinkets: [trWorkout],
      qubits: [qCardio, qMood, qWake],
      items: [],
      options: { bar: 6.5, minShow: 20, dayStartsAtMinutes: 180, timeFormat: '24h' },
    })

    expect(out.windowStart).toBe('2026-08-01')
    expect(out.windowEnd).toBe(addDays('2026-08-01', 89))
    expect(out.nAboveBar).toBeGreaterThanOrEqual(2)

    const cardioMood = out.insights.find(
      (c) =>
        c.test.driverKey === `qubit:${qCardio.id}` &&
        c.test.outcomeKey === `qubit:${qMood.id}`
    )
    expect(cardioMood).toBeDefined()
    expect(cardioMood!.score).toBeGreaterThanOrEqual(6.5)
    expect(cardioMood!.sureness).toBeGreaterThan(6.0)
    expect(cardioMood!.headline).toContain('Workout: Cardio')

    const wakeInsight = out.insights.find(
      (c) => c.test.outcomeKey === `qubit:${qWake.id}:startOffsetMin` && c.score >= 6.5
    )
    expect(wakeInsight).toBeDefined()
    expect(wakeInsight!.facts[0]).toMatch(/\d{2}:\d{2}/)

    // No curious tier or entry-level tests produced
    expect(out.insights.some((c) => c.test.testType.includes('context'))).toBe(false)
  })

  it('keeps false positives below bar on pure null data', () => {
    const rng = mulberry32(999)
    const tr: Trinket = {
      id: 'tr_n',
      jarId: 'j1',
      title: 'Check',
      order: 1,
      repeats: false,
      label: { mode: 'none' },
      rating: { mode: 'none' },
      children: [],
      suggestOnTag: true,
      tagLabel: true,
      pinToCapture: false,
      validFrom: '2026-07-01',
      createdAt: 1,
      updatedAt: 1,
    }
    const qYN: Qubit = {
      id: 'q_b',
      trinketId: 'tr_n',
      kind: 'yesno',
      title: 'Habit',
      order: 1,
      level: 'extra',
      config: { noOnSavedDay: true },
      inherit: false,
      validFrom: '2026-07-01',
      createdAt: 1,
      updatedAt: 1,
    }
    const qScale: Qubit = {
      id: 'q_s',
      trinketId: 'tr_n',
      kind: 'scale',
      title: 'Energy',
      order: 2,
      level: 'extra',
      config: { display: 'slider' },
      inherit: false,
      validFrom: '2026-07-01',
      createdAt: 1,
      updatedAt: 1,
    }

    const facts: FactRow[] = []
    for (let i = 0; i < 90; i++) {
      facts.push({
        date: addDays('2026-07-01', i),
        saved: true,
        dayRatingScore: Math.floor(rng() * 5) * 2.5,
        metrics: {
          dayRating: Math.floor(rng() * 5) * 2.5,
          [`qubit:${qYN.id}`]: rng() > 0.5,
          [`qubit:${qScale.id}`]: Number((rng() * 10).toFixed(1)),
        },
        itemIds: [],
        entryRows: [],
        updatedAt: 1,
      })
    }

    const out = generateV3InsightsFromFacts({
      facts,
      days: [],
      trinkets: [tr],
      qubits: [qYN, qScale],
      items: [],
      options: { bar: 6.5, minShow: 20 },
    })

    expect(out.nAboveBar).toBeLessThan(2)
  })

  describe('integration with Dexie FactsRepository, saved-day absence, rate & discard', () => {
    let db: TrinqleDB

    beforeEach(async () => {
      db = new TrinqleDB(`trinqle-b2-test-${Math.random().toString(36).slice(2)}`)
      await db.open()
    })

    it('saved-day absence turns unanswered yes/no into No and enables Insights generation + rating + discard/restore', async () => {
      const chapters = new ChapterRepository(db)
      const studio = new StudioRepository(db)
      const days = new DayRepository(db)
      const entries = new EntryRepository(db)
      const answers = new AnswerRepository(db)
      const factsRepo = new FactsRepository(db)

      const ch = await chapters.createChapter({ startDate: '2026-09-01', plannedEndDate: '2026-09-30' })
      const jar = await studio.createJar({ title: 'Journal', validFrom: '2026-09-01' })
      const tr = await studio.createTrinket({ jarId: jar.id, title: 'Daily', validFrom: '2026-09-01' })
      const qMed = await studio.createQubit({
        trinketId: tr.id,
        kind: 'yesno',
        title: 'Meditated',
        config: { noOnSavedDay: true },
        validFrom: '2026-09-01',
      })
      const qCalm = await studio.createQubit({
        trinketId: tr.id,
        kind: 'scale',
        title: 'Calm',
        config: { display: 'slider' },
        validFrom: '2026-09-01',
      })

      // 14 days: when meditated (explicit true) Calm=9; other 7 days Meditated left unanswered, Calm=2
      for (let i = 0; i < 14; i++) {
        const dStr = addDays('2026-09-01', i)
        await days.saveDay({ date: dStr, chapterId: ch.id, dayRating: i < 7 ? 5 : 2, updatedAt: Date.now(), tz: 'UTC' })
        const e = await entries.createEntry({ date: dStr, trinketId: tr.id })
        if (i < 7) {
          await answers.replaceEntryAnswers(e.id, {
            [qMed.id]: true,
            [qCalm.id]: 9,
          })
        } else {
          await answers.replaceEntryAnswers(e.id, {
            [qCalm.id]: 2,
          })
        }
      }

      await flushPendingFactsRebuilds(db)

      // Before saving days, qMed has only `true` values (no `false` group) -> no Meditated contrast insight yet
      await generateAndSaveV3Insights({ db })
      const beforeSaved = await loadAllV3Insights(db)
      expect(beforeSaved.some((item) => item.title.includes('Meditated'))).toBe(false)

      // Save all 14 days -> unanswered qMed inside existing entries becomes `false` (No) in B1 facts
      for (let i = 0; i < 14; i++) {
        await days.markDaySaved(addDays('2026-09-01', i), ch.id)
      }
      await factsRepo.rebuildAllFacts()

      const resSaved = await generateAndSaveV3Insights({ db })
      expect(resSaved.createdCount).toBeGreaterThan(0)

      const loaded = await loadAllV3Insights(db)
      const target = loaded.find((item) => item.title.includes('Meditated'))
      expect(target).toBeDefined()

      // Rate, discard, suppress, restore
      await rateV3Insight(target!.insight.id, 5, db)
      const afterRate = await loadAllV3Insights(db)
      expect(afterRate.find((i) => i.insight.id === target!.insight.id)?.insight.rating).toBe(5)

      await discardV3Insight(target!.insight.id, db)
      const afterDiscard = await loadAllV3Insights(db)
      expect(afterDiscard.find((i) => i.insight.id === target!.insight.id)?.insight.status).toBe('discarded')

      const secondRun = await generateAndSaveV3Insights({ db })
      expect(secondRun.createdCount).toBe(0)

      await restoreV3Insight(target!.insight.id, db)
      const afterRestore = await loadAllV3Insights(db)
      expect(afterRestore.find((i) => i.insight.id === target!.insight.id)?.insight.status).toBe('active')
    })

    it('breaks streak calculations across calendar gaps and keeps item: missing on unsaved days', () => {
      const qStretch: Qubit = {
        id: 'q_stretch',
        trinketId: 'tr_daily',
        kind: 'yesno',
        title: 'Stretch',
        order: 1,
        level: 'extra',
        config: {},
        inherit: false,
        validFrom: '2026-08-01',
        validTo: null,
        createdAt: 1,
        updatedAt: 1,
      }
      const qFocus: Qubit = {
        id: 'q_focus',
        trinketId: 'tr_daily',
        kind: 'scale',
        title: 'Focus',
        order: 2,
        level: 'extra',
        config: { display: 'slider', divisions: 10 },
        inherit: false,
        validFrom: '2026-08-01',
        validTo: null,
        createdAt: 1,
        updatedAt: 1,
      }
      const trDaily: Trinket = {
        id: 'tr_daily',
        jarId: 'j_daily',
        title: 'Daily',
        order: 1,
        repeats: false,
        label: { mode: 'none' },
        rating: { mode: 'none' },
        children: [],
        suggestOnTag: false,
        validFrom: '2026-08-01',
        validTo: null,
        createdAt: 1,
        updatedAt: 1,
      }

      // 8 Yes rows with a 5-day calendar gap in the middle -> max consecutive calendar streak is 4 (< 7),
      // so streak tracking must NOT claim an 8-day streak across missing dates.
      const gappedFacts: FactRow[] = []
      const dates = [
        '2026-08-01',
        '2026-08-02',
        '2026-08-03',
        '2026-08-04',
        '2026-08-10',
        '2026-08-11',
        '2026-08-12',
        '2026-08-13',
      ]
      for (const date of dates) {
        gappedFacts.push({
          date,
          saved: true,
          metrics: { [`qubit:${qStretch.id}`]: true, [`qubit:${qFocus.id}`]: 7 },
          itemIds: [],
          entryRows: [],
          updatedAt: 1,
          builderVersion: 1,
        })
      }
      gappedFacts.push({
        date: '2026-08-14',
        saved: false,
        metrics: { [`qubit:${qFocus.id}`]: 2 },
        itemIds: [],
        entryRows: [],
        updatedAt: 1,
        builderVersion: 1,
      })
      const resGap = generateV3InsightsFromFacts({
        facts: gappedFacts,
        days: [],
        trinkets: [trDaily],
        qubits: [qStretch, qFocus],
        items: [],
        options: { trackingExtras: { streaks: true, targets: false } },
      })
      expect(resGap.insights.some((i) => i.signature.startsWith('streak|'))).toBe(false)
    })

    it('keeps heuristic descriptive patterns from distorting inferential BH qValues and surfaces scores & evidenceDays', async () => {
      const ch = await new ChapterRepository(db).createChapter({
        startDate: '2026-09-01',
        plannedEndDate: '2026-09-28',
      })
      const studio = new StudioRepository(db)
      const jar = await studio.createJar({ title: 'Daily', validFrom: '2026-09-01' })
      const tr = await studio.createTrinket({ jarId: jar.id, title: 'Check', validFrom: '2026-09-01' })
      const qWalk = await studio.createQubit({
        trinketId: tr.id,
        kind: 'yesno',
        title: 'Walked',
        config: { noOnSavedDay: true },
        validFrom: '2026-09-01',
      })
      const days = new DayRepository(db)
      const entries = new EntryRepository(db)
      const answers = new AnswerRepository(db)
      for (let i = 0; i < 12; i++) {
        const d = addDays('2026-09-01', i)
        const yes = i % 2 === 0
        await days.saveDay({
          date: d,
          chapterId: ch.id,
          dayRating: yes ? 5 : 1,
          highlight: 'morning sun walk',
          savedAt: Date.now(),
          updatedAt: Date.now(),
          tz: 'UTC',
        })
        const e = await entries.createEntry({ date: d, trinketId: tr.id })
        await answers.setAnswer(e.id, qWalk.id, yes)
      }
      await flushPendingFactsRebuilds(db)
      const factsRepo = new FactsRepository(db)
      await factsRepo.rebuildAllFacts()
      await generateAndSaveV3Insights({ db })
      const items = await loadAllV3Insights(db)
      const walkItem = items.find((item) => item.title.includes('Walked'))
      expect(walkItem).toBeDefined()
      expect(walkItem!.score).toBeGreaterThan(0)
      expect(walkItem!.sureness).toBeGreaterThan(0)
      expect(walkItem!.surprise).toBeGreaterThan(0)
      expect(walkItem!.evidenceDays.length).toBeGreaterThan(0)

      // FACTS_BUILDER_VERSION is bumped to 2 and regenerating updates existing active insight in place
      expect(FACTS_BUILDER_VERSION).toBe(2)
      const originalId = walkItem!.insight.id
      const originalCreatedAt = walkItem!.insight.createdAt
      await rateV3Insight(originalId, 4, db)
      const rerun = await generateAndSaveV3Insights({ db })
      expect(rerun.createdCount).toBe(0)
      const afterRerun = await loadAllV3Insights(db)
      const preserved = afterRerun.find((item) => item.title.includes('Walked'))!
      expect(preserved.insight.id).toBe(originalId)
      expect(preserved.insight.createdAt).toBe(originalCreatedAt)
      expect(preserved.insight.rating).toBe(4)
    })
  })
})
