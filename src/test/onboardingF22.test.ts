import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import starterPackRaw from '../content/starter-form-pack.json'
import { validateFormPack } from '../data/formPack/validator'
import { TrinqleDB } from '../data/db'
import { deleteAllData } from '../data/reset'
import { logicalDate, msUntilNextLogicalDayBoundary } from '../core/logicalDay'
import { formatHeaderLogicalDate, loadAppSettings, saveAppSetting } from '../core/settings'
import type { FormPack, ScaleConfig } from '../data/types'

describe('Feature 22: Header logical date, fresh-install reset & starter pack v2', () => {
  let db: TrinqleDB

  beforeEach(async () => {
    db = new TrinqleDB(`test_f22_${Date.now()}_${Math.random()}`)
    await db.open()
  })

  afterEach(async () => {
    await db.close()
  })

  it('formats header logical date across presets and respects day-change boundary before and after cutoff', () => {
    // 02:30 on 2026-12-03 with 03:00 day boundary counts as 2026-12-02 (Wednesday)
    const beforeBoundary = new Date(2026, 11, 3, 2, 30, 0)
    const logicalBefore = logicalDate(beforeBoundary, undefined, '03:00', '21:00')
    expect(logicalBefore).toBe('2026-12-02')
    expect(formatHeaderLogicalDate(logicalBefore, 'dmy')).toBe('2 Dec · Wed')
    expect(formatHeaderLogicalDate(logicalBefore, 'mdy')).toBe('Dec 2 · Wed')
    expect(formatHeaderLogicalDate(logicalBefore, 'ymd')).toBe('12-02 · Wed')

    // 30 minutes remain until 03:00 boundary timer triggers
    const msWait = msUntilNextLogicalDayBoundary(beforeBoundary, '03:00')
    expect(msWait).toBeGreaterThan(29 * 60_000)
    expect(msWait).toBeLessThan(31 * 60_000)

    // 03:05 on 2026-12-03 crosses to 2026-12-03 (Thursday)
    const afterBoundary = new Date(2026, 11, 3, 3, 5, 0)
    const logicalAfter = logicalDate(afterBoundary, undefined, '03:00', '21:00')
    expect(logicalAfter).toBe('2026-12-03')
    expect(formatHeaderLogicalDate(logicalAfter, 'dmy')).toBe('3 Dec · Thu')
  })

  it('leaves onboardingDone unset after deleteAllData so next launch counts as a fresh install', async () => {
    await saveAppSetting('onboardingDone', true, db)
    expect((await loadAppSettings(db)).onboardingDone).toBe(true)

    await deleteAllData('DELETE', db)
    expect((await loadAppSettings(db)).onboardingDone).toBe(false)
    expect(await db.settings.get('onboardingDone')).toBeUndefined()
  })

  it('validates starter-form-pack.json against current v2 schema with display/divisions on every scale', () => {
    const pack = starterPackRaw as unknown as FormPack
    expect(pack.formatVersion).toBe(2)

    const validation = validateFormPack(pack)
    expect(validation.errors).toEqual([])
    expect(validation.valid).toBe(true)

    for (const q of pack.questions) {
      for (const p of q.parts) {
        if (p.kind === 'scale') {
          const cfg = p.config as ScaleConfig
          expect(cfg?.display).toBeDefined()
          expect(typeof cfg?.divisions).toBe('number')
        }
      }
    }
  })
})
