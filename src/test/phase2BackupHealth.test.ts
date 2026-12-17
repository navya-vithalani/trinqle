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
  buildBackupV5ZipBytes,
  restoreBackupV5Zip,
} from '../core/backupV5'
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
})
