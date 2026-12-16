import { describe, it, expect } from 'vitest'
import {
  describeShowWhenRule,
  isInTimeWindow,
  isJarActiveNow,
  isQubitVisible,
  isTrinketVisible,
  passesShowWhenRule,
  type ShowWhenContext,
} from '../core/showWhen'
import type { Jar, Qubit, Trinket } from '../data/types'

const baseJar: Jar = {
  id: 'jar_1',
  title: 'Evening',
  icon: 'Moon',
  color: 'indigo' as never,
  order: 1,
  defaultView: 'icons',
  validFrom: '2026-01-01',
  validTo: null,
  createdAt: 1,
  updatedAt: 1,
}

const baseTrinket: Trinket = {
  id: 'tr_1',
  jarId: 'jar_1',
  title: 'Sleep',
  order: 1,
  repeats: false,
  gated: false,
  label: { mode: 'none' },
  rating: { mode: 'none' },
  children: [],
  suggestOnTag: false,
  validFrom: '2026-01-01',
  validTo: null,
  createdAt: 1,
  updatedAt: 1,
}

const baseQubit: Qubit = {
  id: 'q_1',
  trinketId: 'tr_1',
  kind: 'number',
  title: 'Dose',
  order: 1,
  level: 'core',
  config: {},
  inherit: false,
  validFrom: '2026-01-01',
  validTo: null,
  createdAt: 1,
  updatedAt: 1,
}

describe('ShowWhen Rules Engine (v3)', () => {
  it('evaluates weekdays, monthDays, chapterDay, cycleActive, and exact dates', () => {
    const ctx: ShowWhenContext = {
      date: '2026-12-16', // Wednesday (3)
      cycleActive: true,
      chapterBounds: { startDate: '2026-12-01', endDate: '2026-12-30' },
    }

    expect(passesShowWhenRule({ weekdays: [3, 5] }, ctx)).toBe(true)
    expect(passesShowWhenRule({ weekdays: [1, 2] }, ctx)).toBe(false)
    expect(passesShowWhenRule({ monthDays: [16] }, ctx)).toBe(true)
    expect(passesShowWhenRule({ monthDays: [1, 15] }, ctx)).toBe(false)
    expect(passesShowWhenRule({ chapterDay: { from: 'start', days: [16] } }, ctx)).toBe(true)
    expect(passesShowWhenRule({ cycleActive: true }, ctx)).toBe(true)
    expect(passesShowWhenRule({ cycleActive: true }, { ...ctx, cycleActive: false })).toBe(false)
    expect(passesShowWhenRule({ date: '2026-12-16' }, ctx)).toBe(true)
  })

  it('respects timeWindow live on Home while ignoring timeWindow in Day Review', () => {
    const timedJar: Jar = {
      ...baseJar,
      showWhen: { timeWindow: { from: '19:00', to: '23:00' } },
    }
    const midday = new Date(2026, 11, 16, 13, 0, 0)
    const evening = new Date(2026, 11, 16, 20, 30, 0)

    expect(isInTimeWindow({ from: '19:00', to: '23:00' }, midday, '03:00')).toBe(false)
    expect(isInTimeWindow({ from: '19:00', to: '23:00' }, evening, '03:00')).toBe(true)

    expect(isJarActiveNow(timedJar, { date: '2026-12-16', now: midday })).toBe(false)
    expect(isJarActiveNow(timedJar, { date: '2026-12-16', now: evening })).toBe(true)
    expect(
      isJarActiveNow(timedJar, { date: '2026-12-16', now: midday, ignoreTimeWindow: true })
    ).toBe(true)
  })

  it('evaluates same-trinket answer conditions only on qubits', () => {
    const dependentQubit: Qubit = {
      ...baseQubit,
      showWhen: { answer: { qubitId: 'q_trigger', op: 'eq', value: true } },
    }
    expect(
      isQubitVisible(dependentQubit, {
        date: '2026-12-16',
        answers: [
          {
            id: 'a1',
            entryId: 'e1',
            trinketId: 'tr_1',
            qubitId: 'q_trigger',
            date: '2026-12-16',
            value: true,
            createdAt: 1,
            updatedAt: 1,
          },
        ],
      })
    ).toBe(true)

    expect(
      isQubitVisible(dependentQubit, {
        date: '2026-12-16',
        answers: [],
      })
    ).toBe(false)

    // Trinket checks effective dating + showWhen against jar state
    expect(isTrinketVisible(baseTrinket, baseJar, { date: '2026-12-16' })).toBe(true)
    expect(describeShowWhenRule({ weekdays: [1, 3] }).length).toBeGreaterThan(0)
  })
})
