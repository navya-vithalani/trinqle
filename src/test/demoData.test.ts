import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { seedDemoDataV3 } from '../tools/demoData'
import { TrinqleDB } from '../data/db'
import { validateStudioImportFile } from '../core/studioPack/validator'
import starterStudioRaw from '../content/starter-studio.json'

describe('Seeded Demo Data Generator (v3)', () => {
  let db: TrinqleDB

  beforeEach(async () => {
    db = new TrinqleDB('test_demodata_v3_' + Math.random().toString(36).slice(2))
    await db.open()
  })

  it('validates unified starter-studio.json cleanly', () => {
    expect(validateStudioImportFile(starterStudioRaw).valid).toBe(true)
  })

  it('seeds open and closed chapters, days, entries, answers, and cycles', async () => {
    const stats = await seedDemoDataV3(db, {
      seed: 42,
      daysCount: 28,
      includeClosedChapter: true,
    })

    expect(stats.chaptersCount).toBe(2)
    expect(stats.daysCount).toBe(28)
    expect(stats.entriesCount).toBeGreaterThan(20)
    expect(stats.answersCount).toBeGreaterThan(20)

    const chapters = await db.chapters.orderBy('startDate').toArray()
    expect(chapters).toHaveLength(2)
    expect(chapters[0].status).toBe('closed')
    expect(chapters[1].status).toBe('open')

    // Closed chapter write protection hook works after seeding
    await expect(
      db.days.put({
        date: chapters[0].startDate,
        chapterId: chapters[0].id,
        updatedAt: Date.now(),
        tz: 'UTC',
      })
    ).rejects.toThrow(/closed/i)

    // Phase 4 showcase spans & overlapping span-linked EntryLink / CaptureLink are seeded
    const spans = await db.spans.toArray()
    expect(spans.some((s) => !s.rejected && s.quote === 'Rahul')).toBe(true)
    expect(spans.some((s) => Boolean(s.rejected) && s.quote === 'park')).toBe(true)
    const spanEntryLinks = (await db.entryLinks.toArray()).filter((l) => Boolean(l.range))
    expect(spanEntryLinks.length).toBeGreaterThanOrEqual(1)
  }, 15_000)
})
