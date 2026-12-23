// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '../data/db'
import {
  AnswerRepository,
  CaptureRepository,
  EntryRepository,
  StudioRepository,
  emptyTrash,
  getTrashSummary,
} from '../data/repositories'
import {
  BACKUP_DATA_OVERDUE_DAYS,
  BACKUP_FULL_OVERDUE_CHAPTERS,
  buildBackupV5ZipBytes,
  exportBackupV5Blob,
  getBackupStatus,
  restoreBackupV5Zip,
} from '../core/backupV5'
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
  listSafetySnapshots,
  maybeCreateWeeklySnapshot,
  restoreSafetySnapshot,
} from '../core/snapshots'
import { fixDataHealthIssues, runDataHealthCheck } from '../core/healthCheck'
import { deleteAllData } from '../data/reset'

describe('Phase 2: Backup v5, Safety Snapshots, Data Health & Empty Trash', () => {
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
})
