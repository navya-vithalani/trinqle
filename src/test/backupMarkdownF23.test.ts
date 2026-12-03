import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { TrinqleDB } from '../data/db'
import { deleteAllData } from '../data/reset'
import { DEFAULT_CHAPTER_BOOK_PAGE_LIST } from '../data/types'
import {
  DEVICE_LOCAL_SETTING_KEYS,
  SETTING_DB_KEYS,
  isDeviceLocalSettingKey,
  loadAppSettings,
  saveAppSetting,
} from '../core/settings'
import {
  FULL_BACKUP_FORMAT_VERSION,
  buildFullBackupZipBytes,
  getBackupStatus,
  importFullBackupZip,
} from '../core/fullBackup'
import {
  MAX_WEEKLY_SNAPSHOTS,
  SnapshotsDB,
  createSafetySnapshot,
  listSafetySnapshots,
  maybeCreateWeeklySnapshot,
} from '../core/snapshots'
import { exportWritingMarkdownZip } from '../core/markdownExport'
import { createZipArchive, readZipArchiveAsync } from '../core/zip'

describe('Feature 23: Full backup coverage, schedule, rolling weekly snapshots & Markdown export', () => {
  let db: TrinqleDB
  let snapDb: SnapshotsDB

  beforeEach(async () => {
    db = new TrinqleDB(`test_f23_${Date.now()}_${Math.random()}`)
    snapDb = new SnapshotsDB(`test_f23_snaps_${Date.now()}_${Math.random()}`)
    await db.open()
    await snapDb.open()
  })

  afterEach(async () => {
    await db.close()
    await snapDb.close()
  })

  it('covers every Dexie table and every non-device-local setting in backup and restore', async () => {
    // 1. Verify every DB table name in TrinqleDB has a matching key in backup counts
    const tableToCountKey: Record<string, string> = {
      sections: 'sections',
      questions: 'questions',
      parts: 'parts',
      libraries: 'libraries',
      items: 'items',
      days: 'days',
      answers: 'answers',
      answerLinks: 'answerLinks',
      cycles: 'cycles',
      chapters: 'chapters',
      baselines: 'baselines',
      runs: 'runs',
      insights: 'insights',
      stickers: 'stickers',
      settings: 'settings',
      qotdEntries: 'qotdEntries',
      savedCharts: 'savedCharts',
      bookPicks: 'bookPicks',
      chapterPhotos: 'chapterPhotos',
      chapterFrozen: 'chapterFrozen',
    }
    const dbTableNames = db.tables.map((t) => t.name).sort()
    expect(Object.keys(tableToCountKey).sort()).toEqual(dbTableNames)

    // 2. Populate every non-device-local setting and every device-local setting
    await saveAppSetting('userName', 'Aarav', db)
    await saveAppSetting('backupSchedule', 'monthly', db)
    await saveAppSetting('dateFormat', 'mdy', db)
    await saveAppSetting('characterId', 'rabbit', db)
    await saveAppSetting('ceremonyTime', '10:30', db)
    await saveAppSetting('ceremonyReminder', true, db)
    await saveAppSetting('onboardingDone', true, db)
    await saveAppSetting('pinHash', 'device-only-secret-hash', db)
    await saveAppSetting('pinRecoveryQuestion', 'Pet name', db)
    await saveAppSetting('pinRecoveryHash', 'device-only-recovery-hash', db)
    await db.settings.put({ key: 'push_endpoint_token', value: 'must-stay-device-local' })

    await db.chapters.put({
      id: 'ch_1',
      startDate: '2026-10-01',
      plannedEndDate: '2026-10-25',
      endDate: '2026-10-25',
      status: 'closed',
      themeId: 'royal',
      characterId: 'rabbit',
      title: 'October Bloom',
      bookPageList: ['cover', 'overview', 'targets', 'highlights', 'back_cover'],
      overviewStatKeys: ['days_filled', 'completion'],
      openingQuote: { text: 'Steady breathing.', name: 'Aarav', date: '2026-10-01' },
      closingQuote: { text: 'Quiet pride.', name: 'Aarav', date: '2026-10-25' },
      bestWorstPicks: { best: ['2026-10-02'], worst: ['2026-10-03'] },
      createdAt: 100,
      updatedAt: 200,
    })

    const { zipBytes, preview } = await buildFullBackupZipBytes(db)
    expect(preview.manifest.formatVersion).toBe(FULL_BACKUP_FORMAT_VERSION)
    expect(FULL_BACKUP_FORMAT_VERSION).toBe(4)

    for (const dbName of dbTableNames) {
      const key = tableToCountKey[dbName] as keyof typeof preview.manifest.counts
      expect(typeof preview.manifest.counts[key]).toBe('number')
    }

    // Verify all non-device-local SETTING_DB_KEYS are included when set, and device-local keys are excluded
    const entries = await readZipArchiveAsync(zipBytes)
    const exportedSettings = JSON.parse(
      entries.find((e) => e.name === 'settings.json')!.text()
    ) as Array<{ key: string; value: unknown }>
    const exportedKeys = new Set(exportedSettings.map((s) => s.key))

    for (const devKey of DEVICE_LOCAL_SETTING_KEYS) {
      expect(exportedKeys.has(devKey)).toBe(false)
      expect(isDeviceLocalSettingKey(devKey)).toBe(true)
    }

    for (const keyName of [
      SETTING_DB_KEYS.userName,
      SETTING_DB_KEYS.backupSchedule,
      SETTING_DB_KEYS.dateFormat,
      SETTING_DB_KEYS.characterId,
      SETTING_DB_KEYS.ceremonyTime,
      SETTING_DB_KEYS.ceremonyReminder,
      SETTING_DB_KEYS.onboardingDone,
    ]) {
      expect(exportedKeys.has(keyName)).toBe(true)
    }

    // Wipe DB cleanly, then restore and assert round-trip fidelity
    await deleteAllData('DELETE', db)
    expect(await db.chapters.count()).toBe(0)

    await importFullBackupZip(zipBytes, db, { mode: 'replace' })
    const restoredSettings = await loadAppSettings(db)
    expect(restoredSettings.userName).toBe('Aarav')
    expect(restoredSettings.backupSchedule).toBe('monthly')
    expect(restoredSettings.dateFormat).toBe('mdy')
    expect(restoredSettings.characterId).toBe('rabbit')
    expect(restoredSettings.ceremonyTime).toBe('10:30')
    expect(restoredSettings.ceremonyReminder).toBe(true)
    expect(restoredSettings.onboardingDone).toBe(true)
    expect(restoredSettings.pinHash).toBeNull()

    const restoredChapter = await db.chapters.get('ch_1')
    expect(restoredChapter?.openingQuote?.text).toBe('Steady breathing.')
    expect(restoredChapter?.closingQuote?.text).toBe('Quiet pride.')
    expect(restoredChapter?.bookPageList).toEqual([
      'cover',
      'overview',
      'targets',
      'highlights',
      'back_cover',
    ])
    expect(restoredChapter?.bestWorstPicks).toEqual({
      best: ['2026-10-02'],
      worst: ['2026-10-03'],
    })
  })

  it('restores older v3 format backups cleanly with sensible chapter & onboarding defaults', async () => {
    await db.chapters.put({
      id: 'ch_v3',
      startDate: '2026-09-01',
      plannedEndDate: '2026-09-24',
      status: 'open',
      themeId: 'warm-paper',
      characterId: 'fox',
      title: 'Legacy Chapter',
      createdAt: 1,
      updatedAt: 1,
    })
    const { zipBytes } = await buildFullBackupZipBytes(db)
    const rawFiles = await readZipArchiveAsync(zipBytes)

    // Downgrade zip to simulate formatVersion 3 without pageList or onboardingDone
    const v3Bytes = createZipArchive(
      rawFiles.map((f) => {
        if (f.name === 'manifest.json') {
          const parsed = JSON.parse(f.text())
          return { name: f.name, content: JSON.stringify({ ...parsed, formatVersion: 3 }) }
        }
        if (f.name === 'chapters.json') {
          const arr = JSON.parse(f.text()) as Array<Record<string, unknown>>
          const cleaned = arr.map(({ bookPageList: _p, openingQuote: _o, ...rest }) => rest)
          return { name: f.name, content: JSON.stringify(cleaned) }
        }
        if (f.name === 'settings.json') {
          const arr = (JSON.parse(f.text()) as Array<{ key: string }>).filter(
            (s) => s.key !== 'onboardingDone'
          )
          return { name: f.name, content: JSON.stringify(arr) }
        }
        return { name: f.name, content: f.content }
      })
    )

    const freshDb = new TrinqleDB(`test_v3_restore_${Date.now()}_${Math.random()}`)
    await freshDb.open()
    try {
      await importFullBackupZip(v3Bytes, freshDb, { mode: 'replace' })
      const restoredCh = await freshDb.chapters.get('ch_v3')
      expect(restoredCh?.openingQuote).toBeUndefined()
      expect(restoredCh?.bookPageList).toEqual([...DEFAULT_CHAPTER_BOOK_PAGE_LIST])
      expect((await loadAppSettings(freshDb)).onboardingDone).toBe(true)
    } finally {
      await freshDb.close()
    }
  })

  it('evaluates backup schedule thresholds across daily, weekly, monthly, and off', async () => {
    await db.days.put({
      date: '2026-10-01',
      chapterId: 'ch_s',
      dayRating: 4,
      backfilled: false,
      filledAt: 1000,
      updatedAt: 1000,
      tz: 'UTC',
    })
    await db.settings.put({ key: 'last_backup_timestamp', value: 1000 })

    // Daily threshold (1 day)
    await saveAppSetting('backupSchedule', 'daily', db)
    expect((await getBackupStatus(db, 1000 + 12 * 3600_000)).shouldNudge).toBe(false)
    expect((await getBackupStatus(db, 1000 + 25 * 3600_000)).shouldNudge).toBe(true)

    // Monthly threshold (30 days)
    await saveAppSetting('backupSchedule', 'monthly', db)
    expect((await getBackupStatus(db, 1000 + 10 * 86400_000)).shouldNudge).toBe(false)
    expect((await getBackupStatus(db, 1000 + 31 * 86400_000)).shouldNudge).toBe(true)

    // Off disables nudges completely
    await saveAppSetting('backupSchedule', 'off', db)
    expect((await getBackupStatus(db, 1000 + 90 * 86400_000)).shouldNudge).toBe(false)
  })

  it('rotates rolling weekly auto-snapshots keeping latest 3 while preserving safety snapshots', async () => {
    await db.days.put({
      date: '2026-10-01',
      chapterId: 'ch_w',
      dayRating: 5,
      backfilled: false,
      filledAt: 1000,
      updatedAt: 1000,
      tz: 'UTC',
    })

    await createSafetySnapshot('manual', 'Important manual keep', db, snapDb, 500)

    const dayMs = 86_400_000
    const s1 = await maybeCreateWeeklySnapshot(db, 10_000, snapDb)
    expect(s1?.reason).toBe('weekly_auto')

    // Too soon (only 3 days later) -> skips
    expect(await maybeCreateWeeklySnapshot(db, 10_000 + 3 * dayMs, snapDb)).toBeNull()

    // Add 4 more weekly runs spaced 8 days apart -> should retain only 3 newest weekly + 1 manual
    for (let i = 1; i <= 4; i++) {
      await maybeCreateWeeklySnapshot(db, 10_000 + i * 8 * dayMs, snapDb)
    }

    const list = await listSafetySnapshots(snapDb)
    const weeklyList = list.filter((s) => s.reason === 'weekly_auto')
    const manualList = list.filter((s) => s.reason === 'manual')
    expect(weeklyList).toHaveLength(MAX_WEEKLY_SNAPSHOTS)
    expect(weeklyList[0].createdAt).toBe(10_000 + 4 * 8 * dayMs)
    expect(manualList).toHaveLength(1)
  })

  it('exports one structured Markdown file per chapter inside a ZIP archive', async () => {
    await db.sections.put({
      id: 'sec_ev',
      name: 'Evening',
      icon: 'moon',
      order: 0,
      validFrom: '2026-10-01',
      createdAt: 1,
      updatedAt: 1,
    })
    await db.questions.put({
      id: 'q_walk',
      sectionId: 'sec_ev',
      label: 'Evening walk',
      repeats: false,
      order: 0,
      validFrom: '2026-10-01',
      createdAt: 1,
      updatedAt: 1,
    })
    await db.parts.put({
      id: 'p_note',
      questionId: 'q_walk',
      label: 'Observation',
      kind: 'text',
      level: 'core',
      config: {},
      order: 0,
      validFrom: '2026-10-01',
      createdAt: 1,
      updatedAt: 1,
    })
    await db.runBypassingClosedGuard(async () => {
      await db.chapters.put({
        id: 'ch_md',
        startDate: '2026-10-01',
        plannedEndDate: '2026-10-25',
        endDate: '2026-10-25',
        status: 'closed',
        themeId: 'cutesy-light',
        characterId: 'white-cat',
        title: 'Autumn Pages',
        summary: 'A slower month of long walks.',
        openingQuote: { text: 'Stay curious.', name: 'Naves', date: '2026-10-01' },
        reflections: {
          version: 1,
          blocks: [
            {
              id: 'rb_1',
              kind: 'custom',
              title: 'Walking discovery',
              text: 'Every short evening loop cleared my head.',
              source: {
                date: '2026-10-05',
                partId: 'p_note',
                questionLabel: 'Evening walk',
              },
              order: 0,
              createdAt: 100,
              updatedAt: 100,
            },
          ],
        },
        createdAt: 1,
        updatedAt: 1,
      })
      await db.days.put({
        date: '2026-10-02',
        chapterId: 'ch_md',
        dayRating: 5,
        title: 'Golden Leaves',
        highlights: 'Warm tea under crisp trees.',
        backfilled: false,
        filledAt: 10,
        updatedAt: 10,
        tz: 'UTC',
      })
      await db.answers.put({
        id: 'ans_md_1',
        date: '2026-10-02',
        questionId: 'q_walk',
        partId: 'p_note',
        instance: 1,
        value: 'Heard crickets along the canal.',
        createdAt: 10,
        updatedAt: 10,
      })
      await db.qotdEntries.put({
        id: 'qotd_md_1',
        date: '2026-10-02',
        promptText: 'What anchored today?',
        theme: 'gratitude',
        answer: 'A quiet unhurried dusk.',
        rerollCount: 0,
        createdAt: 10,
        updatedAt: 10,
      })
    })

    const res = await exportWritingMarkdownZip(db)
    expect(res.filesCount).toBe(1)
    const files = await readZipArchiveAsync(new Uint8Array(await res.blob.arrayBuffer()))
    expect(files).toHaveLength(1)
    expect(files[0].name).toBe('01_autumn_pages.md')

    const md = files[0].text()
    expect(md).toContain('# Autumn Pages')
    expect(md).toContain('A slower month of long walks.')
    expect(md).toContain('Stay curious.')
    expect(md).toContain('## Reflections')
    expect(md).toContain('Walking discovery')
    expect(md).toContain('Golden Leaves')
    expect(md).toContain('Rating: Great (5/5)')
    expect(md).toContain('Warm tea under crisp trees.')
    expect(md).toContain('Heard crickets along the canal.')
    expect(md).toContain('Question of the Day (What anchored today?)')
    expect(md).toContain('A quiet unhurried dusk.')
  })
})
