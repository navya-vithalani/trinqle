// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { Blob as NodeBlob } from 'node:buffer'
import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '../data/db'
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
  exportSafetySnapshotZip,
  listSafetySnapshots,
  maybeCreateWeeklySnapshot,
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

    // Default export does NOT stamp until the save succeeds (cancel safety)
    await exportBackupV5Blob({ includeMedia: true, db, fileAdapter: adapter })
    const beforeStamp = await loadAppSettings(db)
    expect(beforeStamp.lastFullBackupAt).toBeNull()

    // Explicit stampLastBackupAt: true stamps lastFullBackupAt / lastDataBackupAt
    await exportBackupV5Blob({ includeMedia: true, db, fileAdapter: adapter, stampLastBackupAt: true })
    const afterFull = await loadAppSettings(db)
    expect(afterFull.lastFullBackupAt).toBeTypeOf('number')

    await exportBackupV5Blob({ includeMedia: false, db, fileAdapter: adapter, stampLastBackupAt: true })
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
