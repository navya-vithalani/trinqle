// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { Blob as NodeBlob } from 'node:buffer'
import { describe, it, expect, beforeEach } from 'vitest'
import Dexie from 'dexie'
import { db, TrinqleDB } from '../data/db'
import {
  AnswerRepository,
  CaptureRepository,
  EntryRepository,
  LibraryRepository,
  StudioRepository,
  emptyTrash,
  getTrashSummary,
} from '../data/repositories'
import {
  BACKUP_DATA_OVERDUE_DAYS,
  BACKUP_FORMAT_VERSION,
  BACKUP_FULL_OVERDUE_CHAPTERS,
  BACKUP_V5_FORMAT,
  BACKUP_V5_VERSION,
  buildBackupV5ZipBytes,
  exportBackupV5Blob,
  getBackupStatus,
  restoreBackupV5Zip,
} from '../core/backupV5'
import { isValidTimeValue } from '../core/timeValue'
import {
  DEFAULT_APP_SETTINGS,
  SETTING_DB_KEYS,
  loadAppSettings,
  updateAppSettings,
} from '../core/settings'
import { createZipArchive } from '../core/zip'
import { InMemoryMediaFileAdapter, saveMedia } from '../core/media'
import {
  SnapshotsDB,
  createSafetySnapshot,
  exportSafetySnapshotZip,
  listSafetySnapshots,
  maybeCreateWeeklySnapshot,
  pruneLegacyV2Snapshots,
  restoreSafetySnapshot,
} from '../core/snapshots'
import { fixDataHealthIssues, runDataHealthCheck } from '../core/healthCheck'
import { deleteAllData } from '../data/reset'

describe('Backup Archives, Safety Snapshots, Data Health & Trash', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it('exports & restores Backup v5 Data and Full ZIPs byte-for-byte, rejects v2 archives, and warns cleanly on missing media', async () => {
    const adapter = new InMemoryMediaFileAdapter()
    const studioRepo = new StudioRepository(db)
    const entryRepo = new EntryRepository(db)
    const capRepo = new CaptureRepository(db)

    const jar = await studioRepo.createJar({ title: 'Journal', color: 'sage', icon: 'BookOpen' })
    const trinket = await studioRepo.createTrinket({ jarId: jar.id, title: 'Moment' })

    const rawBytes = new Uint8Array([11, 22, 33, 44, 55, 66])
    const mediaRec = await saveMedia(
      {
        kind: 'audio',
        blob: new Blob([rawBytes], { type: 'audio/webm' }),
        mime: 'audio/webm',
        durationSec: 4,
        source: 'recorder',
      },
      { db, fileAdapter: adapter }
    )
    const cap = await capRepo.createCapture({
      type: 'voice',
      mediaId: mediaRec.id,
      date: '2026-04-02',
      label: 'Rainy porch',
    })
    const ent = await entryRepo.createEntry({
      date: '2026-04-02',
      trinketId: trinket.id,
      label: { text: 'Felt calm' },
    })

    // Data-only ZIP excludes media binaries
    const dataZip = await buildBackupV5ZipBytes({
      includeMedia: false,
      db,
      fileAdapter: adapter,
    })
    expect(dataZip.manifest.kind).toBe('data')

    // Full ZIP includes media binaries
    const fullZip = await buildBackupV5ZipBytes({
      includeMedia: true,
      db,
      fileAdapter: adapter,
    })
    expect(fullZip.manifest.kind).toBe('full')
    expect(fullZip.missingMediaFiles).toEqual([])

    // Wipe DB + file adapter, then restore from Full ZIP
    const snapDb = new SnapshotsDB('test_snaps_restore')
    await snapDb.delete()
    await snapDb.open()
    await db.captures.clear()
    await db.entries.clear()
    await db.media.clear()
    await adapter.clearAll()

    const restoreRes = await restoreBackupV5Zip(fullZip.bytes, {
      db,
      fileAdapter: adapter,
      snapshotsDb: snapDb,
    })
    expect(restoreRes.restoredMediaCount).toBe(1)
    expect(restoreRes.missingMediaPaths).toEqual([])
    expect((await db.captures.get(cap.id))?.label).toBe('Rainy porch')
    const restoredEnt = await db.entries.get(ent.id)
    expect(restoredEnt?.label && 'text' in restoredEnt.label ? restoredEnt.label.text : undefined).toBe('Felt calm')
    const restoredBlob = await adapter.readFile(mediaRec.path)
    expect(restoredBlob).not.toBeNull()
    expect(new Uint8Array(await restoredBlob!.arrayBuffer())).toEqual(rawBytes)

    // Restoring Data-only ZIP onto an empty media adapter succeeds while reporting missing media path
    await adapter.clearAll()
    const dataRestoreRes = await restoreBackupV5Zip(dataZip.bytes, {
      db,
      fileAdapter: adapter,
      snapshotsDb: snapDb,
      skipSnapshot: true,
    })
    expect(dataRestoreRes.missingMediaPaths).toContain(mediaRec.path)

    // Legacy v2 backup ZIP is cleanly rejected with Archive -> Import ZIP guidance
    const legacyZip = createZipArchive([
      {
        name: 'manifest.json',
        content: JSON.stringify({ format: 'trinqle-chapter', formatVersion: 3 }),
      },
    ])
    await expect(
      restoreBackupV5Zip(legacyZip, { db, fileAdapter: adapter, snapshotsDb: snapDb })
    ).rejects.toThrow(/Archive -> Import ZIP/i)

    await snapDb.delete()
  })

  it('writes safety snapshots before destructive actions, runs weekly snapshot retention, detects & fixes health issues, and empties trash', async () => {
    const adapter = new InMemoryMediaFileAdapter()
    const snapDb = new SnapshotsDB('test_snaps_health')
    await snapDb.delete()
    await snapDb.open()

    const studioRepo = new StudioRepository(db)
    const entryRepo = new EntryRepository(db)
    const answerRepo = new AnswerRepository(db)
    const capRepo = new CaptureRepository(db)

    const jar = await studioRepo.createJar({ title: 'Mind', color: 'lavender', icon: 'Sparkles' })
    const trinket = await studioRepo.createTrinket({ jarId: jar.id, title: 'Note' })
    const qText = await studioRepo.createQubit({ trinketId: trinket.id, kind: 'text', title: 'Thought' })
    const validEntry = await entryRepo.createEntry({
      date: '2026-04-02',
      trinketId: trinket.id,
      label: { text: 'Valid' },
    })
    await answerRepo.setAnswer(validEntry.id, qText.id, 'All good')

    // Seed weekly snapshot check
    const weekly = await maybeCreateWeeklySnapshot({ db, snapshotsDb: snapDb })
    expect(weekly?.reason).toBe('weekly_auto')
    expect(await maybeCreateWeeklySnapshot({ db, snapshotsDb: snapDb })).toBeNull()

    // Plant a legacy v2 snapshot row to verify v3 ignores it
    await snapDb.snapshots.put({
      id: 'legacy-v2',
      formatVersion: 2,
      reason: 'manual',
      label: 'Legacy',
      createdAt: Date.now() - 1000,
      chaptersCount: 1,
      daysCount: 10,
      answersCount: 20,
      sizeBytes: 10,
      payload: new Uint8Array([1]),
    })
    const v3Snaps = await listSafetySnapshots(snapDb)
    expect(v3Snaps.some((s) => s.id === 'legacy-v2')).toBe(false)

    // Plant orphan entry & untracked media file for Data Health Check
    await db.entries.put({
      id: 'orphan-entry',
      date: '2026-04-02',
      trinketId: 'missing-trinket',
      instance: 0,
      createdAt: Date.now(),
      updatedAt: Date.now(),
    })
    const unrefMedia = await saveMedia(
      {
        kind: 'audio',
        blob: new Blob([new Uint8Array([7, 7, 7])], { type: 'audio/webm' }),
        mime: 'audio/webm',
        source: 'recorder',
      },
      { db, fileAdapter: adapter }
    )
    await adapter.writeFile('media/untracked_trash.bin', new Blob([new Uint8Array([1])]))

    const report = await runDataHealthCheck({ db, fileAdapter: adapter })
    expect(report.orphanEntryIds).toContain('orphan-entry')
    expect(report.unreferencedMediaIds).toContain(unrefMedia.id)
    expect(report.untrackedMediaPaths).toContain('media/untracked_trash.bin')

    const fixRes = await fixDataHealthIssues(report, {
      db,
      fileAdapter: adapter,
      snapshotsDb: snapDb,
    })
    expect(fixRes.cleanedCount).toBeGreaterThanOrEqual(3)
    const afterFixSnaps = await listSafetySnapshots(snapDb)
    expect(afterFixSnaps.some((s) => s.reason === 'before_health_fix')).toBe(true)

    // Empty trash purges soft-deleted items & unreferenced media, leaving live records intact
    const liveCap = await capRepo.createCapture({ type: 'text', text: 'Keep me', date: '2026-04-02' })
    const deadCap = await capRepo.createCapture({ type: 'text', text: 'Purge me', date: '2026-04-02' })
    await capRepo.softDeleteCapture(deadCap.id)
    const trashBefore = await getTrashSummary(db)
    expect(trashBefore.deletedCaptures).toBe(1)
    expect(trashBefore.deletedEntries).toBe(1) // orphan-entry soft-deleted by health fix

    const purged = await emptyTrash({ db, fileAdapter: adapter })
    expect(purged.purgedCaptures).toBe(1)
    expect(purged.purgedEntries).toBe(1)
    expect(await db.captures.get(liveCap.id)).toBeDefined()
    expect(await db.captures.get(deadCap.id)).toBeUndefined()

    // deleteAllData writes before_delete_all snapshot before clearing primary data
    await createSafetySnapshot('manual', 'Manual checkpoint', { db, snapshotsDb: snapDb })
    await deleteAllData('DELETE', db, { fileAdapter: adapter, snapshotsDb: snapDb })
    expect(await db.entries.count()).toBe(0)
    const snapsAfterReset = await listSafetySnapshots(snapDb)
    const resetSnap = snapsAfterReset.find((s) => s.reason === 'before_delete_all')
    expect(resetSnap).toBeDefined()

    // Restoring that snapshot brings validEntry & liveCap right back
    await restoreSafetySnapshot(resetSnap!.id, { db, snapshotsDb: snapDb })
    expect(await db.entries.get(validEntry.id)).toBeDefined()
    expect(await db.captures.get(liveCap.id)).toBeDefined()

    await snapDb.delete()
  })

  it('tracks Full vs Data backup timestamps and flags overdue after 3 closed chapters or 30 days', async () => {
    const adapter = new InMemoryMediaFileAdapter()
    const studioRepo = new StudioRepository(db)
    const jar = await studioRepo.createJar({ title: 'Daily', color: 'sage', icon: 'Sun' })
    const trinket = await studioRepo.createTrinket({ jarId: jar.id, title: 'Note' })
    await new EntryRepository(db).createEntry({
      date: '2026-04-02',
      trinketId: trinket.id,
      label: { text: 'Fresh entry' },
    })

    // Exporting Full ZIP stamps lastFullBackupAt; Data ZIP stamps lastDataBackupAt
    await exportBackupV5Blob({ includeMedia: true, db, fileAdapter: adapter })
    const afterFull = await loadAppSettings(db)
    expect(afterFull.lastFullBackupAt).toBeTypeOf('number')

    await exportBackupV5Blob({ includeMedia: false, db, fileAdapter: adapter })
    const afterData = await loadAppSettings(db)
    expect(afterData.lastDataBackupAt).toBeTypeOf('number')

    // 2 closed chapters since lastFullBackupAt + fresh data backup -> NOT overdue
    const now = Date.now()
    for (let i = 1; i <= BACKUP_FULL_OVERDUE_CHAPTERS - 1; i += 1) {
      await db.chapters.put({
        id: `ch-${i}`,
        title: `Chapter ${i}`,
        startDate: '2026-01-01',
        plannedEndDate: '2026-01-28',
        endDate: '2026-01-28',
        status: 'closed',
        themeId: DEFAULT_APP_SETTINGS.themeId,
        characterId: DEFAULT_APP_SETTINGS.characterId,
        createdAt: now + i * 10,
        updatedAt: now + i * 10,
        closedAt: now + i * 10,
      })
    }
    const statusBefore3 = await getBackupStatus(db)
    expect(statusBefore3.closedChaptersSinceFullBackup).toBe(2)
    expect(statusBefore3.isOverdue).toBe(false)

    // 3rd closed chapter since lastFullBackupAt triggers overdue ('chapters')
    await db.chapters.put({
      id: 'ch-3',
      title: 'Chapter 3',
      startDate: '2026-02-01',
      plannedEndDate: '2026-02-28',
      endDate: '2026-02-28',
      status: 'closed',
      themeId: DEFAULT_APP_SETTINGS.themeId,
      characterId: DEFAULT_APP_SETTINGS.characterId,
      createdAt: now + 50,
      updatedAt: now + 50,
      closedAt: now + 50,
    })
    const statusAt3 = await getBackupStatus(db)
    expect(statusAt3.isOverdue).toBe(true)
    expect(statusAt3.overdueReason).toBe('chapters')

    // Reset full backup to recent, push lastDataBackupAt >= 30 days ago -> triggers overdue ('days')
    await updateAppSettings({ lastFullBackupAt: Date.now() + 100 }, db)
    await db.settings.put({
      key: SETTING_DB_KEYS.lastDataBackupAt,
      value: Date.now() - BACKUP_DATA_OVERDUE_DAYS * 24 * 60 * 60 * 1000 - 1000,
    })
    const statusDays = await getBackupStatus(db)
    expect(statusDays.isOverdue).toBe(true)
    expect(statusDays.overdueReason).toBe('days')
  })

  it('restores closed chapters and their historical entries cleanly while keeping closed-chapter write protection active', async () => {
    const adapter = new InMemoryMediaFileAdapter()
    const snapDb = new SnapshotsDB('test_snaps_closed_restore')
    await snapDb.delete()
    await snapDb.open()

    const now = Date.now()
    await db.chapters.put({
      id: 'ch-closed-1',
      title: 'January',
      startDate: '2026-01-01',
      plannedEndDate: '2026-01-28',
      status: 'open',
      themeId: DEFAULT_APP_SETTINGS.themeId,
      characterId: DEFAULT_APP_SETTINGS.characterId,
      createdAt: now,
      updatedAt: now,
    })

    const studioRepo = new StudioRepository(db)
    const jar = await studioRepo.createJar({ title: 'Journal', color: 'sage', icon: 'Sun' })
    const trinket = await studioRepo.createTrinket({ jarId: jar.id, title: 'Note' })
    const entry = await new EntryRepository(db).createEntry({
      date: '2026-01-10',
      trinketId: trinket.id,
      label: { text: 'Archived day' },
    })

    await db.runBypassingClosedGuard(async () => {
      await db.chapters.update('ch-closed-1', {
        status: 'closed',
        endDate: '2026-01-28',
        closedAt: now,
      })
    })

    const fullZip = await buildBackupV5ZipBytes({
      includeMedia: true,
      db,
      fileAdapter: adapter,
    })

    await restoreBackupV5Zip(fullZip.bytes, {
      db,
      fileAdapter: adapter,
      snapshotsDb: snapDb,
    })

    const restoredEntry = await db.entries.get(entry.id)
    expect(restoredEntry?.practice).toBeUndefined()
    expect((await db.chapters.get('ch-closed-1'))?.status).toBe('closed')

    // Closed chapter must remain write-protected immediately after restore
    await expect(
      new EntryRepository(db).createEntry({
        date: '2026-01-11',
        trinketId: trinket.id,
        label: { text: 'Should fail' },
      })
    ).rejects.toThrow(/closed/i)

    await snapDb.delete()
  })

  it('emptyTrash and fixDataHealthIssues handle closed-chapter soft-deleted rows and orphan spans cleanly', async () => {
    const adapter = new InMemoryMediaFileAdapter()
    const snapDb = new SnapshotsDB(`snaps-closed-${Date.now()}`)
    await snapDb.open()

    const now = Date.now()
    await db.chapters.put({
      id: 'ch-closed-trash',
      title: 'February',
      startDate: '2026-02-01',
      plannedEndDate: '2026-02-28',
      status: 'open',
      themeId: DEFAULT_APP_SETTINGS.themeId,
      characterId: DEFAULT_APP_SETTINGS.characterId,
      createdAt: now,
      updatedAt: now,
    })

    const studioRepo = new StudioRepository(db)
    const capRepo = new CaptureRepository(db)
    const entryRepo = new EntryRepository(db)
    const jar = await studioRepo.createJar({ title: 'Journal', color: 'sage', icon: 'Sun', validFrom: '2026-02-01' })
    const trinket = await studioRepo.createTrinket({ jarId: jar.id, title: 'Note', validFrom: '2026-02-01' })

    const deadEntry = await entryRepo.createEntry({ date: '2026-02-05', trinketId: trinket.id, label: { text: 'Trash entry' } })
    await entryRepo.softDeleteEntry(deadEntry.id)

    const deadCap = await capRepo.createCapture({ type: 'text', text: 'Trash capture', date: '2026-02-06' })
    await capRepo.softDeleteCapture(deadCap.id)

    await db.spans.put({
      id: 'orphan-span-closed',
      sourceType: 'entryLabel',
      sourceId: 'nonexistent-entry-id',
      itemId: 'item-x',
      date: '2026-02-07',
      start: 0,
      end: 5,
      quote: 'hello',
      createdAt: now,
      updatedAt: now,
    })

    await db.runBypassingClosedGuard(async () => {
      await db.chapters.update('ch-closed-trash', {
        status: 'closed',
        endDate: '2026-02-28',
        closedAt: now,
      })
    })
    await db.refreshChapterGuardCache()

    const report = await runDataHealthCheck({ db, fileAdapter: adapter })
    expect(report.orphanSpanIds).toContain('orphan-span-closed')
    const fixRes = await fixDataHealthIssues(report, { db, fileAdapter: adapter, snapshotsDb: snapDb })
    expect(fixRes.cleanedCount).toBeGreaterThanOrEqual(1)
    expect((await db.spans.get('orphan-span-closed'))?.deletedAt).toBeDefined()

    const purged = await emptyTrash({ db, fileAdapter: adapter })
    expect(purged.purgedEntries).toBe(1)
    expect(purged.purgedCaptures).toBe(1)
    expect(await db.entries.get(deadEntry.id)).toBeUndefined()
    expect(await db.captures.get(deadCap.id)).toBeUndefined()
    expect(await db.spans.get('orphan-span-closed')).toBeUndefined()

    await snapDb.delete()
  })

  it('Dexie db.version(2) upgrades legacy time shapes, defaultView->layout, trinket.color, entries.at, and unset anchor -> startsOnDay', async () => {
    const dbName = `trinqle_v1_upgrade_${Date.now()}`
    const now = Date.now()
    const v1 = new Dexie(dbName)
    v1.version(1).stores({
      jars: 'id, order, validFrom, validTo, importKey, deletedAt',
      trinkets: 'id, jarId, order, validFrom, validTo, importKey, deletedAt',
      qubits: 'id, trinketId, order, kind, level, validFrom, validTo, importKey, deletedAt',
      libraries: 'id, name, retired, importKey, deletedAt',
      items: 'id, libraryId, name, *aliases, retired, mergedInto, deletedAt',
      entries: 'id, [date+trinketId], parentEntryId, trinketId, date, practice, deletedAt',
      entryLinks: 'id, fromEntryId, toEntryId, fromDate, deletedAt',
      answers: 'id, &[entryId+qubitId], entryId, date, trinketId, qubitId, practice, deletedAt',
      answerLinks: 'id, answerId, date, libraryId, itemId, practice, deletedAt',
      captures: 'id, date, type, status, at, mediaId, practice, deletedAt',
      captureLinks: 'id, captureId, entryId, usedAnswerId, date, practice, deletedAt',
      media: 'id, kind, takenAt, practice, deletedAt',
      spans: 'id, [sourceType+sourceId], itemId, date, practice, deletedAt',
      days: 'date, chapterId, savedAt, practice, deletedAt',
      chapters: 'id, status, startDate, plannedEndDate, endDate, legacy, deletedAt',
      chapterFrozen: 'chapterId, schemaVersion',
      chapterPhotos: 'id, chapterId, order, isCover, deletedAt',
      bookPicks: 'id, chapterId, type, order, deletedAt',
      cycles: 'id, startDate, endDate, deletedAt',
      stickers: 'id, name, builtin, deletedAt',
      insights: 'id, runId, signature, kind, tier, score, status, deletedAt',
      runs: 'id, at, trigger, deletedAt',
      baselines: 'id, metricKey, asOfChapterId, deletedAt',
      savedCharts: 'id, kind, starred, onHome, homeOrder, deletedAt',
      settings: 'key',
      drafts: 'id, &[jarId+date], jarId, date, updatedAt',
      facts: 'date, chapterId, updatedAt',
      searchIndex: 'id, kind, date, refId, updatedAt',
    })
    await v1.open()

    await v1.table('settings').put({ key: 'day_starts_at', value: '03:00' })
    await v1.table('jars').bulkPut([
      {
        id: 'j-tiles',
        title: 'Moments',
        icon: 'Sparkles',
        color: 'amber',
        order: 1,
        defaultView: 'icons',
        validFrom: '2026-12-01',
        validTo: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'j-form',
        title: 'Daily Check',
        icon: 'Heart',
        color: 'rose',
        order: 2,
        defaultView: 'form',
        validFrom: '2026-12-01',
        validTo: null,
        createdAt: now,
        updatedAt: now,
      },
    ])
    await v1.table('trinkets').put({
      id: 't-sleep',
      jarId: 'j-form',
      title: 'Sleep & Timing',
      icon: 'Moon',
      color: 'cobalt',
      shape: 'circle',
      order: 1,
      repeats: false,
      label: { mode: 'none' },
      rating: { mode: 'none' },
      children: [],
      suggestOnTag: false,
      validFrom: '2026-12-01',
      validTo: null,
      createdAt: now,
      updatedAt: now,
    })
    await v1.table('qubits').bulkPut([
      // No stored anchor -> MUST fall back to OLD default 'startsOnDay' during migration
      {
        id: 'q-time-legacy',
        trinketId: 't-sleep',
        kind: 'time',
        title: 'Timing',
        order: 1,
        level: 'extra',
        config: { mode: 'range', accepts: ['start', 'end', 'duration', 'at'], snapMinutes: 15 },
        inherit: true,
        validFrom: '2026-12-01',
        validTo: null,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'q-time-ends',
        trinketId: 't-sleep',
        kind: 'time',
        title: 'Sleep endsOnDay',
        order: 2,
        level: 'extra',
        config: { anchor: 'endsOnDay', mode: 'range', snapMinutes: 10 },
        inherit: true,
        validFrom: '2026-12-01',
        validTo: null,
        createdAt: now,
        updatedAt: now,
      },
    ])

    const cases = [
      { id: 'e-eq', qId: 'q-time-legacy', val: { start: '14:00', end: '14:00' } },
      { id: 'e-range', qId: 'q-time-legacy', val: { start: '01:00', end: '02:30' } },
      { id: 'e-ends-range', qId: 'q-time-ends', val: { start: '23:00', end: '07:00' } },
      { id: 'e-start-dur', qId: 'q-time-legacy', val: { start: '22:00', durationMin: 90 } },
      { id: 'e-end-dur', qId: 'q-time-legacy', val: { end: '07:00', durationMin: 480 } },
      { id: 'e-lone-end', qId: 'q-time-legacy', val: { end: '19:30' } },
      { id: 'e-lone-start', qId: 'q-time-legacy', val: { start: '09:15' } },
      { id: 'e-at', qId: 'q-time-legacy', val: { at: '11:45', editOrder: ['start'] } },
      { id: 'e-dur-only', qId: 'q-time-legacy', val: { durationMin: 45 } },
      { id: 'e-bad', qId: 'q-time-legacy', val: { durationMin: 0 } },
    ]
    for (const c of cases) {
      await v1.table('entries').put({
        id: c.id,
        date: '2026-12-10',
        trinketId: 't-sleep',
        instance: 1,
        createdAt: now,
        updatedAt: now,
      })
      await v1.table('answers').put({
        id: `a-${c.id}`,
        entryId: c.id,
        date: '2026-12-10',
        trinketId: 't-sleep',
        qubitId: c.qId,
        value: c.val,
        createdAt: now,
        updatedAt: now,
      })
    }
    v1.close()

    const upgraded = new TrinqleDB(dbName)
    await upgraded.open()
    try {
      const summary = upgraded.lastV2MigrationSummary
      expect(summary).toBeDefined()
      expect(summary!.jarsConverted).toBe(2)
      expect(summary!.trinketsCleaned).toBe(1)
      expect(summary!.qubitsCleaned).toBe(2)
      expect(summary!.timeRuleCounts).toMatchObject({
        start_eq_end_to_point: 1,
        start_end_to_range: 2,
        start_dur_to_range: 1,
        end_dur_to_range: 1,
        lone_end_to_point: 1,
        lone_start_to_point: 1,
        at_to_point: 1,
        duration_only: 1,
        unconvertible: 1,
      })
      expect(summary!.unconvertibleTimeAnswers).toBe(1)

      const jTiles = (await upgraded.jars.get('j-tiles')) as Record<string, unknown> | undefined
      const jForm = (await upgraded.jars.get('j-form')) as Record<string, unknown> | undefined
      expect(jTiles?.layout).toBe('tiles')
      expect(jForm?.layout).toBe('form')
      expect('defaultView' in (jForm ?? {})).toBe(false)

      const trSleep = (await upgraded.trinkets.get('t-sleep')) as Record<string, unknown> | undefined
      expect('color' in (trSleep ?? {})).toBe(false)

      const qLegacy = await upgraded.qubits.get('q-time-legacy')
      expect(qLegacy?.config).toEqual({ anchor: 'startsOnDay' })

      expect((await upgraded.answers.get('a-e-eq'))?.value).toEqual({ start: '2026-12-10T14:00' })
      // Unset anchor defaulted to old startsOnDay: 01:00 < 03:00 -> next calendar day 2026-12-11
      expect((await upgraded.answers.get('a-e-range'))?.value).toEqual({
        start: '2026-12-11T01:00',
        end: '2026-12-11T02:30',
      })
      // Explicit endsOnDay anchor resolves sleep 23:00..07:00 ending on 2026-12-10
      expect((await upgraded.answers.get('a-e-ends-range'))?.value).toEqual({
        start: '2026-12-09T23:00',
        end: '2026-12-10T07:00',
      })
      expect((await upgraded.answers.get('a-e-start-dur'))?.value).toEqual({
        start: '2026-12-10T22:00',
        end: '2026-12-10T23:30',
      })
      expect((await upgraded.answers.get('a-e-end-dur'))?.value).toEqual({
        start: '2026-12-09T23:00',
        end: '2026-12-10T07:00',
      })
      expect((await upgraded.answers.get('a-e-lone-end'))?.value).toEqual({ start: '2026-12-10T19:30' })
      expect((await upgraded.answers.get('a-e-lone-start'))?.value).toEqual({ start: '2026-12-10T09:15' })
      expect((await upgraded.answers.get('a-e-at'))?.value).toEqual({ start: '2026-12-10T11:45' })
      expect((await upgraded.answers.get('a-e-dur-only'))?.value).toEqual({ durationMin: 45 })
      expect((await upgraded.answers.get('a-e-bad'))?.deletedAt).toBeDefined()

      // Validate all active migrated answers & entries.at
      const activeAnswers = await upgraded.answers.filter((a) => !a.deletedAt).toArray()
      expect(activeAnswers.every((a) => isValidTimeValue(a.value))).toBe(true)
      expect((await upgraded.entries.get('e-eq'))?.at).toBe('2026-12-10T14:00')
      expect((await upgraded.entries.get('e-ends-range'))?.at).toBe('2026-12-09T23:00')
      expect((await upgraded.entries.get('e-dur-only'))?.at).toBeUndefined()
    } finally {
      await upgraded.delete()
    }
  })

  it('Backup restore upgrades v5 archives to v6 and SnapshotsDB preserves & restores both v5 and v6 snapshots', async () => {
    const adapter = new InMemoryMediaFileAdapter()
    const snapDb = new SnapshotsDB(`snaps-multi-${Date.now()}`)
    await snapDb.delete()
    await snapDb.open()
    const now = Date.now()

    // Seed live DB to verify exported formatVersion === 6
    const builtV6 = await buildBackupV5ZipBytes({ includeMedia: false, db, fileAdapter: adapter })
    expect(builtV6.manifest.formatVersion).toBe(BACKUP_FORMAT_VERSION)

    // Craft a synthetic Backup v5 ZIP covering all A.1 rows
    const emptyCounts = {
      jars: 1,
      trinkets: 1,
      qubits: 1,
      libraries: 0,
      items: 0,
      entries: 9,
      entryLinks: 0,
      answers: 9,
      answerLinks: 0,
      captures: 0,
      captureLinks: 0,
      media: 0,
      spans: 0,
      days: 0,
      chapters: 0,
      chapterFrozen: 0,
      chapterPhotos: 0,
      bookPicks: 0,
      cycles: 0,
      stickers: 0,
      insights: 0,
      runs: 0,
      savedCharts: 0,
      settings: 1,
    }
    const v5Tables: Record<string, unknown[]> = {
      jars: [
        {
          id: 'j-v5',
          title: 'V5 Check',
          icon: 'Sun',
          color: 'teal',
          order: 1,
          defaultView: 'form',
          validFrom: '2026-11-01',
          validTo: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      trinkets: [
        {
          id: 't-v5',
          jarId: 'j-v5',
          title: 'Log',
          color: 'amber',
          shape: 'circle',
          order: 1,
          repeats: true,
          label: { mode: 'none' },
          rating: { mode: 'none' },
          children: [],
          suggestOnTag: false,
          validFrom: '2026-11-01',
          validTo: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      qubits: [
        {
          id: 'q-v5',
          trinketId: 't-v5',
          kind: 'time',
          title: 'When',
          order: 1,
          level: 'extra',
          config: { snapMinutes: 15 },
          inherit: true,
          validFrom: '2026-11-01',
          validTo: null,
          createdAt: now,
          updatedAt: now,
        },
      ],
      entries: [
        { id: 'v5-e1', date: '2026-11-05', trinketId: 't-v5', instance: 1, createdAt: now, updatedAt: now },
        { id: 'v5-e2', date: '2026-11-05', trinketId: 't-v5', instance: 2, createdAt: now, updatedAt: now },
        { id: 'v5-e3', date: '2026-11-05', trinketId: 't-v5', instance: 3, createdAt: now, updatedAt: now },
        { id: 'v5-e4', date: '2026-11-05', trinketId: 't-v5', instance: 4, createdAt: now, updatedAt: now },
        { id: 'v5-e5', date: '2026-11-05', trinketId: 't-v5', instance: 5, createdAt: now, updatedAt: now },
        { id: 'v5-e6', date: '2026-11-05', trinketId: 't-v5', instance: 6, createdAt: now, updatedAt: now },
        { id: 'v5-e7', date: '2026-11-05', trinketId: 't-v5', instance: 7, createdAt: now, updatedAt: now },
        { id: 'v5-e8', date: '2026-11-05', trinketId: 't-v5', instance: 8, createdAt: now, updatedAt: now },
        { id: 'v5-e9', date: '2026-11-05', trinketId: 't-v5', instance: 9, createdAt: now, updatedAt: now },
      ],
      answers: [
        { id: 'v5-a1', entryId: 'v5-e1', date: '2026-11-05', trinketId: 't-v5', qubitId: 'q-v5', value: { start: '10:00', end: '10:00' }, createdAt: now, updatedAt: now },
        { id: 'v5-a2', entryId: 'v5-e2', date: '2026-11-05', trinketId: 't-v5', qubitId: 'q-v5', value: { start: '23:00', end: '01:00' }, createdAt: now, updatedAt: now },
        { id: 'v5-a3', entryId: 'v5-e3', date: '2026-11-05', trinketId: 't-v5', qubitId: 'q-v5', value: { start: '12:00', durationMin: 45 }, createdAt: now, updatedAt: now },
        { id: 'v5-a4', entryId: 'v5-e4', date: '2026-11-05', trinketId: 't-v5', qubitId: 'q-v5', value: { end: '08:00', durationMin: 60 }, createdAt: now, updatedAt: now },
        { id: 'v5-a5', entryId: 'v5-e5', date: '2026-11-05', trinketId: 't-v5', qubitId: 'q-v5', value: { end: '18:00' }, createdAt: now, updatedAt: now },
        { id: 'v5-a6', entryId: 'v5-e6', date: '2026-11-05', trinketId: 't-v5', qubitId: 'q-v5', value: { start: '07:30' }, createdAt: now, updatedAt: now },
        { id: 'v5-a7', entryId: 'v5-e7', date: '2026-11-05', trinketId: 't-v5', qubitId: 'q-v5', value: { at: '16:15' }, createdAt: now, updatedAt: now },
        { id: 'v5-a8', entryId: 'v5-e8', date: '2026-11-05', trinketId: 't-v5', qubitId: 'q-v5', value: { durationMin: 20 }, createdAt: now, updatedAt: now },
        { id: 'v5-a9', entryId: 'v5-e9', date: '2026-11-05', trinketId: 't-v5', qubitId: 'q-v5', value: {}, createdAt: now, updatedAt: now },
      ],
      settings: [{ key: 'day_starts_at', value: '03:00' }],
    }
    const v5Zip = createZipArchive([
      {
        name: 'manifest.json',
        content: JSON.stringify({
          format: BACKUP_V5_FORMAT,
          formatVersion: BACKUP_V5_VERSION,
          kind: 'data',
          appSchemaVersion: 3,
          createdAt: now,
          counts: emptyCounts,
        }),
      },
      ...Object.entries(v5Tables).map(([name, rows]) => ({
        name: `data/${name}.json`,
        content: JSON.stringify(rows),
      })),
    ])

    const v5Res = await restoreBackupV5Zip(v5Zip, { db, fileAdapter: adapter, snapshotsDb: snapDb })
    expect(v5Res.migrationSummary).toBeDefined()
    expect(v5Res.migrationSummary!.jarsConverted).toBe(1)
    expect(v5Res.migrationSummary!.trinketsCleaned).toBe(1)
    expect(v5Res.migrationSummary!.unconvertibleTimeAnswers).toBe(1)
    expect((await db.jars.get('j-v5'))?.layout).toBe('form')
    expect((await db.answers.get('v5-a2'))?.value).toEqual({
      start: '2026-11-05T23:00',
      end: '2026-11-06T01:00',
    })
    expect((await db.entries.get('v5-e4'))?.at).toBe('2026-11-05T07:00')

    // Multi-version SnapshotsDB: keeps both v5 and v6, prunes ONLY legacy v2, restores v5 cleanly
    await snapDb.snapshots.bulkPut([
      {
        id: 'snap-v2',
        formatVersion: 2,
        reason: 'manual',
        label: 'Old v2',
        createdAt: now - 3000,
        chaptersCount: 1,
        daysCount: 1,
        answersCount: 1,
        sizeBytes: 10,
        payload: new Uint8Array([1]),
      },
      {
        id: 'snap-v5',
        formatVersion: 5,
        reason: 'manual',
        label: 'Saved v5',
        createdAt: now - 2000,
        chaptersCount: 0,
        daysCount: 0,
        entriesCount: 9,
        answersCount: 9,
        sizeBytes: v5Zip.byteLength,
        payload: v5Zip,
      },
    ])
    const snapV6 = await createSafetySnapshot('manual', 'Saved v6', { db, snapshotsDb: snapDb })
    expect(snapV6.formatVersion).toBe(BACKUP_FORMAT_VERSION)

    const listedBefore = await listSafetySnapshots(snapDb)
    expect(listedBefore.some((s) => s.id === 'snap-v2')).toBe(false)
    expect(listedBefore.some((s) => s.id === 'snap-v5')).toBe(true)
    expect(listedBefore.some((s) => s.id === snapV6.id)).toBe(true)

    const prunedLegacy = await pruneLegacyV2Snapshots(snapDb)
    expect(prunedLegacy).toBe(1)
    expect(await snapDb.snapshots.get('snap-v5')).toBeDefined()
    expect(await snapDb.snapshots.get(snapV6.id)).toBeDefined()

    await db.entries.clear()
    await restoreSafetySnapshot('snap-v5', { db, snapshotsDb: snapDb })
    expect((await db.entries.get('v5-e2'))?.at).toBe('2026-11-05T23:00')

    await snapDb.delete()
  })

  it('Backup v7 preserves ChapterPhoto and custom Sticker blobs across Full/Data backups & snapshots and aborts safely on corrupted archives', async () => {
    const PrevBlob = globalThis.Blob
    globalThis.Blob = NodeBlob as unknown as typeof Blob
    try {
      const adapter = new InMemoryMediaFileAdapter()
      const snapDb = new SnapshotsDB(`snaps-v7-${Date.now()}`)
      await snapDb.delete()
      await snapDb.open()
      const now = Date.now()

      const photoBytes = new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 99])
      const stickerBytes = new Uint8Array([71, 73, 70, 56, 57, 97, 42])

      await db.chapters.put({
        id: 'ch-v7',
        title: 'April',
        startDate: '2026-04-01',
        plannedEndDate: '2026-04-28',
        status: 'open',
        themeId: DEFAULT_APP_SETTINGS.themeId,
        characterId: DEFAULT_APP_SETTINGS.characterId,
        createdAt: now,
        updatedAt: now,
      })
      await db.chapterPhotos.put({
        id: 'cp-v7',
        chapterId: 'ch-v7',
        blob: new Blob([photoBytes], { type: 'image/png' }),
        order: 1,
        caption: 'Book cover',
        isCover: true,
        createdAt: now,
        updatedAt: now,
      })
      await db.stickers.put({
        id: 'st-v7',
        name: 'Custom Seal',
        mime: 'image/gif',
        blob: new Blob([stickerBytes], { type: 'image/gif' }),
        builtin: false,
        createdAt: now,
        updatedAt: now,
      })

      // Add media file to confirm failed restore never wipes existing media or DB
      await adapter.writeFile('media/keep.jpg', new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }))

      const dataZip = await buildBackupV5ZipBytes({ includeMedia: false, db, fileAdapter: adapter })
      expect(dataZip.manifest.formatVersion).toBe(BACKUP_FORMAT_VERSION)

      const snap = await createSafetySnapshot('manual', 'With ChapterPhoto blob', { db, snapshotsDb: snapDb })

      // Corrupted/unsupported ZIP rejects cleanly without erasing media/keep.jpg or chapters
      const badZip = createZipArchive([{ name: 'data/entries.json', content: '[]' }])
      await expect(restoreBackupV5Zip(badZip, { db, fileAdapter: adapter, snapshotsDb: snapDb })).rejects.toThrow(
        /missing manifest/i
      )
      expect(await adapter.exists('media/keep.jpg')).toBe(true)
      expect(await db.chapters.get('ch-v7')).toBeDefined()

      // Wipe and restore Data ZIP -> ChapterPhoto and Sticker blobs come back as real Blobs
      await db.chapterPhotos.clear()
      await db.stickers.clear()
      await restoreBackupV5Zip(dataZip.bytes, { db, fileAdapter: adapter, snapshotsDb: snapDb, skipSnapshot: true })

      const restoredPhoto = await db.chapterPhotos.get('cp-v7')
      expect(restoredPhoto).toBeDefined()
      expect(restoredPhoto?.blob.type).toBe('image/png')
      expect(new Uint8Array(await restoredPhoto!.blob.arrayBuffer())).toEqual(photoBytes)

      const restoredSticker = await db.stickers.get('st-v7')
      expect(restoredSticker).toBeDefined()
      expect(typeof (restoredSticker?.blob as Blob)?.arrayBuffer).toBe('function')
      expect((restoredSticker?.blob as Blob).type).toBe('image/gif')
      expect(new Uint8Array(await (restoredSticker!.blob as Blob).arrayBuffer())).toEqual(stickerBytes)

      // Restore via SafetySnapshot also preserves blobs
      await db.chapterPhotos.clear()
      await restoreSafetySnapshot(snap.id, { db, snapshotsDb: snapDb })
      const snapPhoto = await db.chapterPhotos.get('cp-v7')
      expect(snapPhoto).toBeDefined()
      expect(new Uint8Array(await snapPhoto!.blob.arrayBuffer())).toEqual(photoBytes)

      await snapDb.delete()
    } finally {
      globalThis.Blob = PrevBlob
    }
  })

  it('round-trips library item since dates (all 3 precisions) & flags through Backup v7 and exports safety snapshot ZIP', async () => {
    const adapter = new InMemoryMediaFileAdapter()
    const snapDb = new SnapshotsDB(`snaps-a10-${Date.now()}`)
    await snapDb.open()

    const libRepo = new LibraryRepository(db)
    const lib = await libRepo.createLibrary({
      name: 'Places',
      sinceOnEntryCreate: false,
      sinceOnManagerCreate: false,
    })
    const yOnly = await libRepo.createItem(lib.id, 'Kyoto', { source: 'import', since: '2019' })
    const mOnly = await libRepo.createItem(lib.id, 'Osaka', { source: 'import', since: '2024-03' })
    const fDate = await libRepo.createItem(lib.id, 'Tokyo', { source: 'import', since: '2025-07-04' })

    const dataZip = await buildBackupV5ZipBytes({ includeMedia: false, db, fileAdapter: adapter })
    const snap = await createSafetySnapshot('manual', 'With library since', { db, snapshotsDb: snapDb })
    const exportedSnap = await exportSafetySnapshotZip(snap.id, { snapshotsDb: snapDb })
    expect(exportedSnap.filename).toMatch(/^trinqle-snapshot-\d{4}-\d{2}-\d{2}-manual\.zip$/)
    expect(exportedSnap.blob.size).toBeGreaterThan(100)

    await db.libraries.clear()
    await db.items.clear()
    await restoreBackupV5Zip(dataZip.bytes, { db, fileAdapter: adapter, snapshotsDb: snapDb, skipSnapshot: true })

    const restoredLib = await db.libraries.get(lib.id)
    expect(restoredLib?.sinceOnEntryCreate).toBe(false)
    expect(restoredLib?.sinceOnManagerCreate).toBe(false)
    expect((await db.items.get(yOnly.id))?.since).toBe('2019')
    expect((await db.items.get(mOnly.id))?.since).toBe('2024-03')
    expect((await db.items.get(fDate.id))?.since).toBe('2025-07-04')

    await snapDb.delete()
  })

  it('compresses Backup v7 entries and round-trips NotificationPrefs stored in db.settings', async () => {
    const adapter = new InMemoryMediaFileAdapter()
    const snapDb = new SnapshotsDB(`snaps-notif-${Date.now()}`)
    await snapDb.open()

    const studio = new StudioRepository(db)
    const j = await studio.createJar({ title: 'Daily Notes Log', validFrom: '2026-11-01' })
    for (let i = 0; i < 6; i++) {
      await studio.createTrinket({ jarId: j.id, title: `Prompt Entry Number ${i}`, validFrom: '2026-11-01' })
    }
    await db.settings.put({
      key: 'notifications',
      value: {
        dailyReminder: false,
        dailyReminderTime: '22:30',
        mondayInsights: false,
        mondayInsightsTime: '08:15',
        chapterEnding: true,
        qotdReminder: true,
        qotdReminderTime: '19:00',
      },
    })

    const built = await buildBackupV5ZipBytes({ includeMedia: false, db, fileAdapter: adapter })
    const rawTrinketsLen = new TextEncoder().encode(
      JSON.stringify(await db.trinkets.toArray())
    ).byteLength
    expect(built.bytes.byteLength).toBeLessThan(built.manifest.counts.trinkets * 200 + rawTrinketsLen + 4096)

    await db.settings.delete('notifications')
    await restoreBackupV5Zip(built.bytes, { db, fileAdapter: adapter, snapshotsDb: snapDb, skipSnapshot: true })

    const restoredNotif = (await db.settings.get('notifications'))?.value as Record<string, unknown>
    expect(restoredNotif.dailyReminder).toBe(false)
    expect(restoredNotif.dailyReminderTime).toBe('22:30')
    expect(restoredNotif.qotdReminder).toBe(true)
    expect(restoredNotif.qotdReminderTime).toBe('19:00')

    await snapDb.delete()
  })
})
