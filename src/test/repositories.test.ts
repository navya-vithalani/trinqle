import { describe, it, expect, beforeEach } from 'vitest'
import 'fake-indexeddb/auto'
import { TrinqleDB } from '../data/db'
import { ChapterRepository, DayRepository, SettingsRepository } from '../data/repositories'
import { loadAppSettings } from '../core/settings'
import { deleteAllData } from '../data/reset'
import type { Day, Answer, ChapterFrozen } from '../data/types'

describe('Repositories & Closed Chapter Write Protection', () => {
  let testDb: TrinqleDB
  let chapterRepo: ChapterRepository
  let dayRepo: DayRepository
  let settingsRepo: SettingsRepository

  beforeEach(async () => {
    testDb = new TrinqleDB(`test_repo_${Date.now()}_${Math.random()}`)
    chapterRepo = new ChapterRepository(testDb)
    dayRepo = new DayRepository(testDb)
    settingsRepo = new SettingsRepository(testDb)
  })

  it('allows saving day and answers for an open chapter', async () => {
    // Create open chapter
    const chapter = await chapterRepo.createChapter({
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-28',
      title: 'Chapter 1',
    })
    expect(chapter.status).toBe('open')

    const date = '2026-10-05'
    const day: Day = {
      date,
      chapterId: chapter.id,
      title: 'Great day',
      highlights: 'Lots accomplished',
      dayRating: 4,
      backfilled: false,
      filledAt: Date.now(),
      updatedAt: Date.now(),
      tz: 'UTC',
    }

    const answers: Answer[] = [
      {
        id: 'ans_1',
        date,
        questionId: 'q_mood',
        partId: 'p_mood_val',
        instance: 0,
        value: 8.5,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ]

    await dayRepo.saveDay(day, answers)

    const savedDay = await dayRepo.getDay(date)
    expect(savedDay).toBeDefined()
    expect(savedDay?.title).toBe('Great day')

    const savedAnswers = await dayRepo.getAnswersForDate(date)
    expect(savedAnswers.length).toBe(1)
    expect(savedAnswers[0].value).toBe(8.5)
  })

  it('strictly rejects writes to a date belonging to a closed chapter', async () => {
    // 1. Create chapter
    const chapter = await chapterRepo.createChapter({
      startDate: '2026-09-01',
      plannedEndDate: '2026-09-28',
      title: 'Chapter 1',
    })

    const frozenMock: ChapterFrozen = {
      chapterId: chapter.id,
      schemaVersion: 2,
      rendererVersion: 1,
      title: 'Closed Chapter 1',
      startDate: chapter.startDate,
      endDate: '2026-09-28',
      themeId: 'cutesy',
      characterId: 'white-cat',
      overviewStats: { daysFilled: 25, totalDays: 28, completionRate: 89, metricStats: {} },
      daysPerRating: { 1: 0, 2: 2, 3: 10, 4: 10, 5: 3 },
      highlights: [],
      qotdEntries: [],
      reflections: [],
      insights: [],
      charts: [],
      dayStrip: [],
      dayLines: [],
      formSnapshotStart: { sections: [], questions: [], parts: [], libraries: [] },
      formSnapshotEnd: { sections: [], questions: [], parts: [], libraries: [] },
      formDiff: [],
      themeTokens: {},
    }

    // 2. Close chapter
    await chapterRepo.closeChapter(chapter.id, frozenMock, 'Closed Chapter 1')

    // 3. Attempt to save or edit a day in that closed chapter
    const dayInClosedChapter: Day = {
      date: '2026-09-15',
      chapterId: chapter.id,
      dayRating: 3,
      backfilled: false,
      filledAt: Date.now(),
      updatedAt: Date.now(),
      tz: 'UTC',
    }

    await expect(dayRepo.saveDay(dayInClosedChapter, [])).rejects.toThrow(
      'Chapter is closed and write-protected'
    )

    // Attempting deleteDay also rejected
    await expect(dayRepo.deleteDay('2026-09-15')).rejects.toThrow(
      'Chapter is closed and write-protected'
    )

    // F10: Direct Dexie writes bypassing repositories are also blocked by DB hooks
    await expect(testDb.days.put(dayInClosedChapter)).rejects.toThrow(
      'Chapter is closed and write-protected'
    )
    await expect(
      testDb.answers.put({
        id: 'ans_bypass',
        date: '2026-09-15',
        questionId: 'q_mood',
        partId: 'p_mood',
        instance: 0,
        value: 5,
        createdAt: 0,
        updatedAt: 0,
      })
    ).rejects.toThrow('Chapter is closed and write-protected')
    await expect(
      testDb.chapters.put({ ...chapter, title: 'Tampered Title' })
    ).rejects.toThrow('Chapter is closed and write-protected')
  })

  it('wipes and resets database cleanly on deleteAllData', async () => {
    // Populate some data
    await chapterRepo.createChapter({
      startDate: '2026-10-01',
      title: 'Temp Chapter',
    })
    await settingsRepo.setSetting('customKey', 'someValue')

    // Invalid confirmation string is rejected
    await expect(deleteAllData('NO', testDb)).rejects.toThrow(
      'Confirmation string must be "DELETE"'
    )

    // Valid confirmation deletes all data
    await deleteAllData('DELETE', testDb)

    const chapters = await chapterRepo.getAllChapters()
    expect(chapters.length).toBe(0)

    // Default settings are re-seeded
    const appSettings = await loadAppSettings(testDb)
    expect(appSettings.timeFormat).toBe('12h')
    expect(appSettings.weekStart).toBe('Monday')
    expect(appSettings.characterName).toBe('Piqsie')
    expect(await settingsRepo.getSetting('time_format')).toBe('12h')
    expect(await settingsRepo.getSetting('week_start')).toBe(1)
    expect(await settingsRepo.getSetting('characterName')).toBe('Piqsie')
  })
})
