import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { describe, it, expect } from 'vitest'
import { TrinqleDB } from '../data/db'
import { WORDS_LIBRARY_ID, WORDS_LIBRARY_NAME, type Question, type Part } from '../data/types'
import { LibraryRepository } from '../data/repositories'
import { readChapterFrozen } from '../core/freeze'
import { isQuestionVisible, isPartReachable } from '../core/formEngine'
import { SnapshotsDB, listSafetySnapshots, restoreSafetySnapshot } from '../core/snapshots'
import { createZipArchive } from '../core/zip'
import { importFullBackupZip } from '../core/fullBackup'
import { importChapterZip } from '../core/export'
import { seedFreshDemoExperience } from '../tools/demoData'
import { runDataHealthCheck } from '../core/healthCheck'
import { logicalDate } from '../core/logicalDay'

function seedV1Database(dbName: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const v1 = new Dexie(dbName)
    v1.version(1).stores({
      sections: 'id, order, deletedAt',
      questions: 'id, sectionId, parentId, order, deletedAt',
      parts: 'id, questionId, kind, order, level, deletedAt',
      libraries: 'id, deletedAt',
      items: 'id, libraryId, deletedAt',
      days: 'date, chapterId, memorability, mode, backfilled, filledAt, deletedAt',
      answers: 'id, date, questionId, partId, [date+partId], [partId+date], instance, deletedAt',
      answerLinks: 'id, answerId, date, libraryId, itemId, [libraryId+date], [itemId+date], deletedAt',
      cycles: 'id, startDate, endDate, deletedAt',
      chapters: 'id, startDate, status, closedAt, deletedAt',
      chapterAnswers: 'id, [chapterId+promptId], chapterId, promptId, deletedAt',
      baselines: 'id, metricKey, asOfChapterId, deletedAt',
      runs: 'id, at, deletedAt',
      insights: 'id, runId, signature, status, score, deletedAt',
      stickers: 'id, name, builtin, deletedAt',
      settings: 'key',
    })

    v1.open()
      .then(async () => {
        await v1.table('sections').bulkPut([
          { id: 'sec_daily', name: 'Daily', icon: 'sun', order: 0, scope: 'daily', createdAt: 1000, updatedAt: 1000 },
          { id: 'sec_end', name: 'Closing', icon: 'moon', order: 1, scope: 'chapterEnd', createdAt: 1000, updatedAt: 1000 },
        ])
        await v1.table('questions').bulkPut([
          { id: 'q_mood', sectionId: 'sec_daily', label: 'Mood', order: 0, repeats: false, createdAt: 1000, updatedAt: 1000 },
          {
            id: 'q_weekend',
            sectionId: 'sec_daily',
            label: 'Weekend Check',
            order: 1,
            repeats: false,
            schedule: { weekdays: [0, 6] },
            createdAt: 1000,
            updatedAt: 1000,
          },
          {
            id: 'q_period',
            sectionId: 'sec_daily',
            label: 'Cycle Flow',
            order: 2,
            repeats: false,
            special: 'cycle',
            createdAt: 1000,
            updatedAt: 1000,
          },
          {
            id: 'q_closing',
            sectionId: 'sec_end',
            label: 'Chapter Closing',
            order: 0,
            repeats: false,
            createdAt: 1000,
            updatedAt: 1000,
          },
        ])
        await v1.table('parts').bulkPut([
          {
            id: 'p_mood_stars',
            questionId: 'q_mood',
            kind: 'scale',
            label: 'Stars',
            order: 0,
            level: 'core',
            config: { min: 1, max: 5, step: 1, display: 'stars' },
            createdAt: 1000,
            updatedAt: 1000,
          },
          {
            id: 'p_mood_slider',
            questionId: 'q_mood',
            kind: 'scale',
            label: 'Energy',
            order: 1,
            level: 'core',
            config: { min: 0, max: 10, step: 0.5, display: 'slider' },
            createdAt: 1000,
            updatedAt: 1000,
          },
        ])
        await v1.table('days').put({
          date: '2026-09-10',
          chapterId: 'ch_v1_closed',
          title: 'Calm Evening',
          oneliner: 'Read a chapter outside.',
          overallRating: 9,
          memorability: 2,
          mode: 'full',
          expandedMore: true,
          backfilled: false,
          filledAt: 5000,
          tz: 'UTC',
        })
        // Duplicate [date+partId+instance] answer pair + non-0..10 scale answer
        await v1.table('answers').bulkPut([
          {
            id: 'ans_old_dup',
            date: '2026-09-10',
            questionId: 'q_mood',
            partId: 'p_mood_stars',
            instance: 0,
            value: 2,
            createdAt: 4000,
            updatedAt: 4000,
          },
          {
            id: 'ans_new_dup',
            date: '2026-09-10',
            questionId: 'q_mood',
            partId: 'p_mood_stars',
            instance: 0,
            value: 4, // 4 on 1..5 rescales to 7.5 on 0..10
            createdAt: 4000,
            updatedAt: 9000,
          },
        ])
        await v1.table('chapters').put({
          id: 'ch_v1_closed',
          title: 'Autumn',
          startDate: '2026-09-01',
          plannedEndDate: '2026-09-28',
          endDate: '2026-09-28',
          status: 'closed',
          themeId: 'cutesy',
          characterId: 'white-cat',
          photos: [new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], { type: 'image/jpeg' })],
          customPrompts: [{ id: 'cp_1', label: 'Favorite memory' }],
          frozen: {
            formSnapshot: { sections: [], questions: [], parts: [], libraries: [] },
            dashboard: [{ chartId: 'c1', type: 'line', series: [], rendererVersion: 1 }],
            insights: [
              {
                id: 'ins_frozen',
                runId: 'run_1',
                signature: 'sig_1',
                payload: {
                  facts: ['Mood +1'],
                  evidenceDays: [{ date: '2026-09-10', oneliner: 'Read a chapter outside.' }],
                },
                sureness: 7,
                surprise: 6,
                score: 6.5,
                status: 'active',
                createdAt: 5000,
                updatedAt: 5000,
              },
            ],
            themeId: 'cutesy',
            characterId: 'white-cat',
            metadata: { daysFilled: 1 },
          },
          createdAt: 1000,
          updatedAt: 5000,
        })
        await v1.table('chapterAnswers').put({
          id: 'ca_1',
          chapterId: 'ch_v1_closed',
          promptId: 'cp_1',
          value: 'Warm evenings under the trees.',
          createdAt: 5000,
          updatedAt: 5000,
        })
        await v1.table('runs').put({
          id: 'run_1',
          at: 5000,
          trigger: 'manual',
          windowLabel: '28d',
          windowStart: '2026-09-01',
          windowEnd: '2026-09-28',
          nGenerated: 1,
          nAboveBar: 1,
          bar: 6.5,
          createdAt: 5000,
          updatedAt: 5000,
        })
        await v1.table('insights').put({
          id: 'ins_1',
          runId: 'run_1',
          signature: 'sig_1',
          windows: ['28d'],
          payload: {
            facts: ['Fact'],
            evidenceDays: [{ date: '2026-09-10', oneliner: 'Legacy highlight' }],
          },
          sureness: 7,
          surprise: 6,
          score: 6.5,
          status: 'active',
          createdAt: 5000,
          updatedAt: 5000,
        })
        await v1.table('settings').put({ key: 'schemaVersion', value: 1 })
        v1.close()
        resolve()
      })
      .catch(reject)
  })
}

describe('Step 1: Schema v2 Upgrade, Engine, Constraints & Backup Verification', () => {
  it('upgrades a seeded v1 database cleanly to v2 with pre-upgrade snapshot and duplicate answer cleanup', async () => {
    const dbName = `test_v1_upgrade_${Date.now()}_${Math.random().toString(36).slice(2)}`
    const snapDb = new SnapshotsDB(`test_snaps_upgrade_${Date.now()}_${Math.random().toString(36).slice(2)}`)
    await snapDb.open()

    await seedV1Database(dbName)

    const v2Db = new TrinqleDB(dbName, snapDb)
    await v2Db.open()

    // 1. Pre-upgrade safety snapshot captured before schema mutation
    const snaps = await listSafetySnapshots(snapDb)
    expect(snaps).toHaveLength(1)
    expect(snaps[0].reason).toBe('before_schema_upgrade')
    await expect(restoreSafetySnapshot(snaps[0].id, v2Db, snapDb)).rejects.toThrow(
      /Pre-upgrade safety snapshot/i
    )

    // 2. Settings schemaVersion updated to 2
    expect((await v2Db.settings.get('schemaVersion'))?.value).toBe(2)

    // 3. Days converted (oneliner -> highlights, overallRating 9 -> dayRating 5)
    const migratedDay = await v2Db.days.get('2026-09-10')
    expect(migratedDay?.highlights).toBe('Read a chapter outside.')
    expect(migratedDay?.dayRating).toBe(5)
    expect(migratedDay?.updatedAt).toBe(5000)
    expect((migratedDay as unknown as Record<string, unknown> | undefined)?.oneliner).toBeUndefined()
    expect((migratedDay as unknown as Record<string, unknown> | undefined)?.overallRating).toBeUndefined()
    expect((migratedDay as unknown as Record<string, unknown> | undefined)?.memorability).toBeUndefined()
    expect((migratedDay as unknown as Record<string, unknown> | undefined)?.mode).toBeUndefined()

    // 4. Duplicate answer resolved to newest & scale value rescaled (4 on 1..5 -> 7.5 on 0..10)
    const answers = await v2Db.answers.toArray()
    expect(answers).toHaveLength(1)
    expect(answers[0].id).toBe('ans_new_dup')
    expect(answers[0].value).toBe(7.5)

    // 5. Parts converted to display / divisions
    const pStars = await v2Db.parts.get('p_mood_stars')
    expect(pStars?.config).toEqual({ display: 'stars', divisions: 5 })
    const pSlider = await v2Db.parts.get('p_mood_slider')
    expect(pSlider?.config).toEqual({ display: 'slider', divisions: 10 })

    // 6. Questions schedule/scope -> showWhen and special stripped
    const qWeekend = await v2Db.questions.get('q_weekend')
    expect(qWeekend?.showWhen).toEqual({ weekdays: [0, 6] })
    const qClosing = await v2Db.questions.get('q_closing')
    expect(qClosing?.showWhen).toEqual({ chapterDay: { from: 'end', days: [1] } })
    const qPeriod = await v2Db.questions.get('q_period')
    expect((qPeriod as unknown as Record<string, unknown> | undefined)?.special).toBeUndefined()

    // 7. Reserved Words library created & guarded against delete/retire/rename
    const wordsLib = await v2Db.libraries.get(WORDS_LIBRARY_ID)
    expect(wordsLib?.name).toBe(WORDS_LIBRARY_NAME)
    const libRepo = new LibraryRepository(v2Db)
    await expect(libRepo.retireLibrary(WORDS_LIBRARY_ID)).rejects.toThrow(/cannot be retired or deleted/i)
    await expect(libRepo.renameLibrary(WORDS_LIBRARY_ID, 'Other')).rejects.toThrow(/cannot be renamed/i)

    // 8. Chapters photos -> chapterPhotos, frozen -> chapterFrozen (v1 preserved), reflections migrated
    const photos = await v2Db.chapterPhotos.where('chapterId').equals('ch_v1_closed').toArray()
    expect(photos).toHaveLength(1)
    expect(photos[0].isCover).toBe(true)

    const frozenRaw = await v2Db.chapterFrozen.get('ch_v1_closed')
    expect(frozenRaw?.schemaVersion).toBe(1)
    const frozenNormalized = readChapterFrozen(frozenRaw)
    expect(frozenNormalized?.schemaVersion).toBe(1)
    expect(frozenNormalized?.charts[0].chartId).toBe('c1')
    expect(frozenNormalized?.insights[0].payload.evidenceDays[0].highlights).toBe(
      'Read a chapter outside.'
    )

    const ch = await v2Db.chapters.get('ch_v1_closed')
    expect(ch?.reflections?.blocks).toHaveLength(1)
    expect(ch?.reflections?.blocks[0].title).toBe('Favorite memory')
    expect(ch?.reflections?.blocks[0].text).toBe('Warm evenings under the trees.')

    // 9. Insights converted & windowLabel stripped from runs
    const ins = await v2Db.insights.get('ins_1')
    expect(ins?.kind).toBe('numeric')
    expect(ins?.payload.evidenceDays[0].highlights).toBe('Legacy highlight')
    const run = await v2Db.runs.get('run_1')
    expect((run as unknown as Record<string, unknown> | undefined)?.windowLabel).toBeUndefined()
  })

  it('rejects duplicate (date, partId, instance) inserts on answers unique index', async () => {
    const db = new TrinqleDB(`test_unique_ans_${Date.now()}_${Math.random().toString(36).slice(2)}`)
    await db.open()

    await db.answers.put({
      id: 'a1',
      date: '2026-10-15',
      questionId: 'q1',
      partId: 'p1',
      instance: 0,
      value: 7,
      createdAt: 1000,
      updatedAt: 1000,
    })

    await expect(
      db.answers.put({
        id: 'a2',
        date: '2026-10-15',
        questionId: 'q1',
        partId: 'p1',
        instance: 0,
        value: 8,
        createdAt: 1000,
        updatedAt: 2000,
      })
    ).rejects.toThrow()
  })

  it('evaluates v2 showWhen rules (chapterDay, monthDays clamping, yearDate leap clamping, part showWhen)', () => {
    const bounds = { startDate: '2026-02-01', endDate: '2026-02-28' }
    const questions: Question[] = [
      { id: 'q_start', sectionId: 's', label: 'Start', order: 0, repeats: false, showWhen: { chapterDay: { from: 'start', days: [1] } }, createdAt: 0, updatedAt: 0 },
      { id: 'q_end', sectionId: 's', label: 'End', order: 1, repeats: false, showWhen: { chapterDay: { from: 'end', days: [1] } }, createdAt: 0, updatedAt: 0 },
      { id: 'q_month31', sectionId: 's', label: 'MonthEnd', order: 2, repeats: false, showWhen: { monthDays: [31] }, createdAt: 0, updatedAt: 0 },
      { id: 'q_leap', sectionId: 's', label: 'Leap', order: 3, repeats: false, showWhen: { yearDate: { month: 2, day: 29 } }, createdAt: 0, updatedAt: 0 },
      { id: 'q_parts', sectionId: 's', label: 'Parts', order: 4, repeats: false, createdAt: 0, updatedAt: 0 },
    ]
    const parts: Part[] = [
      { id: 'p_gate', questionId: 'q_parts', kind: 'yesno', label: 'Gate', order: 0, level: 'core', gate: true, showWhen: { weekdays: [0] }, config: {}, createdAt: 0, updatedAt: 0 },
      { id: 'p_part_cond', questionId: 'q_parts', kind: 'text', label: 'Sunday Note', order: 1, level: 'extra', showWhen: { weekdays: [0] }, config: {}, createdAt: 0, updatedAt: 0 },
    ]
    const snap = { questions, parts }

    expect(isQuestionVisible(questions[0], snap, [], '2026-02-01', false, 0, new Set(), bounds)).toBe(true)
    expect(isQuestionVisible(questions[0], snap, [], '2026-02-02', false, 0, new Set(), bounds)).toBe(false)
    expect(isQuestionVisible(questions[1], snap, [], '2026-02-28', false, 0, new Set(), bounds)).toBe(true)

    // 31st clamps to Feb 28 in 2026 and Feb 29 in leap year 2028
    expect(isQuestionVisible(questions[2], snap, [], '2026-02-28', false)).toBe(true)
    expect(isQuestionVisible(questions[2], snap, [], '2026-02-27', false)).toBe(false)
    expect(isQuestionVisible(questions[2], snap, [], '2028-02-29', false)).toBe(true)
    expect(isQuestionVisible(questions[2], snap, [], '2028-02-28', false)).toBe(false)

    // Feb 29 anniversary fires Feb 28 in non-leap 2026 and Feb 29 in leap 2028
    expect(isQuestionVisible(questions[3], snap, [], '2026-02-28', false)).toBe(true)
    expect(isQuestionVisible(questions[3], snap, [], '2028-02-28', false)).toBe(false)
    expect(isQuestionVisible(questions[3], snap, [], '2028-02-29', false)).toBe(true)

    // Gate part always reachable even with showWhen; non-gate part respects its own showWhen
    const gateTrue = [
      { id: 'ag', date: '2026-02-02', questionId: 'q_parts', partId: 'p_gate', instance: 0, value: true, createdAt: 0, updatedAt: 0 },
    ]
    // 2026-02-02 is Monday (1), 2026-02-01 is Sunday (0)
    expect(isPartReachable(parts[0], snap, [], '2026-02-02', false)).toBe(true)
    expect(isPartReachable(parts[1], snap, gateTrue, '2026-02-02', false)).toBe(false)
    expect(isPartReachable(parts[1], snap, gateTrue, '2026-02-01', false)).toBe(true)
  })

  it('refuses pre-v2 full backups and v1 chapter ZIP archives', async () => {
    const db = new TrinqleDB(`test_refuse_old_${Date.now()}_${Math.random().toString(36).slice(2)}`)
    await db.open()

    const oldFullBackup = createZipArchive([
      {
        name: 'manifest.json',
        content: JSON.stringify({ formatVersion: 2, kind: 'full_backup', exportedAt: 1000 }),
      },
    ])
    await expect(importFullBackupZip(oldFullBackup, db)).rejects.toThrow(
      /older version|cannot be restored/i
    )

    const oldChapterZip = createZipArchive([
      {
        name: 'manifest.json',
        content: JSON.stringify({ formatVersion: 1, kind: 'chapter', chapterId: 'c1', exportedAt: 1000, filesCount: 1 }),
      },
      { name: 'chapter.json', content: '{}' },
      { name: 'days.json', content: '[]' },
      { name: 'answers.json', content: '[]' },
    ])
    await expect(importChapterZip(oldChapterZip, db)).rejects.toThrow(
      /formatVersion 2/i
    )
  })

  it('seeds clean v2 demo data that passes Data Health Check with zero issues', async () => {
    const db = new TrinqleDB(`test_demo_health_${Date.now()}_${Math.random().toString(36).slice(2)}`)
    await seedFreshDemoExperience(db, 42)
    const today = logicalDate(new Date())
    const report = await runDataHealthCheck(db, today)
    expect(report.orphanedAnswers).toEqual([])
    expect(report.missingPhotoBlobs).toEqual([])
    expect(report.invalidValues).toEqual([])
    expect(report.duplicateRecords).toEqual([])
    expect(report.totalIssues).toBe(0)
  }, 20_000)
})
