import 'fake-indexeddb/auto'
import { describe, it, expect } from 'vitest'
import { TrinqleDB } from '../data/db'
import { exportFullBackupZip, importFullBackupZip } from '../core/fullBackup'
import { DEFAULT_GREETING_SETTINGS } from '../core/greetingPrefs'
import { loadAppSettings, saveAppSetting } from '../core/settings'
import {
  evaluateCondition,
  interpolateTokens,
  evaluateGreetings,
  type GreetingContext,
  type GreetingRule,
} from '../core/greetings'

describe('Greetings Engine (Phase 3)', () => {
  const baseContext: GreetingContext = {
    daysOfData: 10,
    loggingStreak: 5,
    missedYesterday: false,
    missedDaysLast3: 0,
    filledToday: false,
    formOpen: true,
    windowEnd: '03:00',
    timeOfDay: 'evening',
    weekday: 3,
    chapterNumber: 2,
    chapterDay: 12,
    chapterDaysLeft: 16,
    periodActive: false,
    periodDay: 0,
    memorableDayLast3: false,
    backupDaysAgo: 2,
  }

  it('evaluates comparison operators correctly', () => {
    expect(
      evaluateCondition({ key: 'daysOfData', op: '==', value: 10 }, baseContext)
    ).toBe(true)
    expect(
      evaluateCondition({ key: 'daysOfData', op: '>', value: 5 }, baseContext)
    ).toBe(true)
    expect(
      evaluateCondition({ key: 'daysOfData', op: '<', value: 5 }, baseContext)
    ).toBe(false)
    expect(
      evaluateCondition(
        { key: 'timeOfDay', op: 'in', value: ['evening', 'night'] },
        baseContext
      )
    ).toBe(true)
  })

  it('interpolates context tokens cleanly', () => {
    const template = 'Chapter {{chapterNumber}} has {{chapterDaysLeft}} days left.'
    expect(interpolateTokens(template, baseContext)).toBe(
      'Chapter 2 has 16 days left.'
    )
  })

  it('prioritizes higher priority tiers', () => {
    const rules: GreetingRule[] = [
      {
        id: 'low',
        priority: 2,
        when: [{ key: 'formOpen', op: '==', value: true }],
        lines: ['Low priority line.'],
      },
      {
        id: 'high',
        priority: 9,
        when: [{ key: 'loggingStreak', op: '>=', value: 5 }],
        lines: ['High streak tier: {{loggingStreak}} in a row.'],
      },
    ]

    const result = evaluateGreetings(baseContext, '2026-10-15', rules)
    expect(result.ruleId).toBe('high')
    expect(result.text).toBe('High streak tier: 5 in a row.')
  })

  it('matches first-ever greeting on empty daysOfData', () => {
    const freshContext: GreetingContext = {
      ...baseContext,
      daysOfData: 0,
      loggingStreak: 0,
    }

    const rules: GreetingRule[] = [
      {
        id: 'first-ever',
        priority: 10,
        when: [{ key: 'daysOfData', op: '==', value: 0 }],
        lines: ['Hi, nice to meet you.'],
      },
      {
        id: 'fallback',
        priority: 1,
        when: [],
        lines: ['Hello.'],
      },
    ]

    const res = evaluateGreetings(freshContext, '2026-10-01', rules)
    expect(res.ruleId).toBe('first-ever')
    expect(res.text).toBe('Hi, nice to meet you.')
  })

  it('supports customizable tones, topic switches, quiet mode, custom conditional lines, and backup round-trip', async () => {
    const richContext: GreetingContext = {
      ...baseContext,
      timeOfDay: 'morning',
      periodActive: true,
      periodDay: 1,
      cycleModuleEnabled: true,
      qotdModuleEnabled: true,
      userName: 'Naves',
    }

    // 1. Quiet chattiness returns empty string
    const quiet = evaluateGreetings(richContext, '2026-12-09', undefined, {
      greetingSettings: { ...DEFAULT_GREETING_SETTINGS, chattiness: 'quiet' },
    })
    expect(quiet.text).toBe('')
    expect(quiet.ruleId).toBe('quiet')

    // 2. Tone selection + name token preservation
    const playfulRules: GreetingRule[] = [
      {
        id: 'morning',
        priority: 5,
        topic: 'timeHello',
        when: [{ key: 'timeOfDay', op: '==', value: 'morning' }],
        lines: ['Default morning.'],
        toneLines: {
          playful: ['Rise and shine, {{userName}}!'],
          direct: ['Morning. Ready.'],
        },
      },
    ]
    const playful = evaluateGreetings(richContext, '2026-12-09', playfulRules, {
      greetingSettings: { ...DEFAULT_GREETING_SETTINGS, tone: 'playful' },
    })
    expect(playful.text).toBe('Rise and shine, Naves!')

    const fallbackTone = evaluateGreetings(richContext, '2026-12-09', playfulRules, {
      greetingSettings: { ...DEFAULT_GREETING_SETTINGS, tone: 'calm' },
    })
    expect(fallbackTone.text).toBe('Default morning, Naves.')

    // 3. Cycle topic disabled or Cycle module off excludes cycle rules
    const cycleRules: GreetingRule[] = [
      {
        id: 'period-early',
        priority: 9,
        topic: 'cycleComments',
        when: [{ key: 'periodActive', op: '==', value: true }],
        lines: ['Period day {{periodDay}} care.'],
      },
      {
        id: 'morning',
        priority: 3,
        topic: 'timeHello',
        when: [],
        lines: ['Good morning.'],
      },
    ]
    const withCycleOff = evaluateGreetings(
      { ...richContext, cycleModuleEnabled: false },
      '2026-12-09',
      cycleRules
    )
    expect(withCycleOff.ruleId).toBe('morning')

    const withCycleTopicOff = evaluateGreetings(richContext, '2026-12-09', cycleRules, {
      greetingSettings: {
        ...DEFAULT_GREETING_SETTINGS,
        topics: { ...DEFAULT_GREETING_SETTINGS.topics, cycleComments: false },
      },
    })
    expect(withCycleTopicOff.ruleId).toBe('morning')

    // 4. Custom lines filter by optional timeOfDay & weekday
    const customMatch = evaluateGreetings(richContext, '2026-12-09', [], {
      greetingSettings: {
        ...DEFAULT_GREETING_SETTINGS,
        customLines: [
          { id: 'c1', text: 'Evening only line', timeOfDay: 'evening' },
          { id: 'c2', text: 'Wednesday morning boost, {{userName}}!', timeOfDay: 'morning', weekday: 3 },
        ],
      },
    })
    expect(customMatch.ruleId).toBe('custom-c2')
    expect(customMatch.text).toBe('Wednesday morning boost, Naves!')

    // 5. Greeting settings survive Full Backup ZIP export & replace restore
    const db = new TrinqleDB(`test_greet_bk_${Date.now()}_${Math.random()}`)
    await db.open()
    await saveAppSetting(
      'greetingSettings',
      {
        tone: 'calm',
        chattiness: 'chatty',
        topics: { ...DEFAULT_GREETING_SETTINGS.topics, quotes: false },
        customLines: [{ id: 'saved1', text: 'Keep breathing gently.', timeOfDay: 'night' }],
      },
      db
    )
    const { zipBytes } = await exportFullBackupZip(db)
    const restoredDb = new TrinqleDB(`test_greet_restore_${Date.now()}_${Math.random()}`)
    await restoredDb.open()
    await importFullBackupZip(zipBytes, restoredDb, { mode: 'replace' })
    const restored = await loadAppSettings(restoredDb)
    expect(restored.greetingSettings.tone).toBe('calm')
    expect(restored.greetingSettings.chattiness).toBe('chatty')
    expect(restored.greetingSettings.topics.quotes).toBe(false)
    expect(restored.greetingSettings.customLines).toHaveLength(1)
    expect(restored.greetingSettings.customLines[0].text).toBe('Keep breathing gently.')
  })
})
