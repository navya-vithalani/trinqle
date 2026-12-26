// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { describe, it, expect, beforeEach } from 'vitest'
import { db } from '../data/db'
import {
  CaptureRepository,
  DraftRepository,
  EntryRepository,
  StudioRepository,
  emptyTrash,
  formatAutoCaptureLabel,
} from '../data/repositories'
import {
  InMemoryMediaFileAdapter,
  deleteMedia,
  detectOrphanMedia,
  getMediaUrl,
  readMediaBlob,
  revokeMediaUrl,
  saveMedia,
  usage,
} from '../core/media'
import { processPickedMediaFile } from '../core/capture'
import { MAX_ENTRY_NESTING_DEPTH } from '../data/types'

describe('Media Blob Store, Capture Helpers & Capture/Draft Repositories', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it('stores media blobs out of Dexie, enforces reference guards on delete, reports usage & detects orphans', async () => {
    const adapter = new InMemoryMediaFileAdapter()
    const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8])
    const photoBlob = new Blob([bytes], { type: 'image/jpeg' })
    const audioBlob = new Blob([new Uint8Array([9, 10, 11])], { type: 'audio/webm' })

    const recPhoto = await saveMedia(
      {
        kind: 'photo',
        blob: photoBlob,
        mime: 'image/jpeg',
        width: 120,
        height: 80,
        source: 'camera',
        caption: 'Window view',
      },
      { db, fileAdapter: adapter }
    )
    const recAudio = await saveMedia(
      {
        kind: 'audio',
        blob: audioBlob,
        mime: 'audio/webm',
        durationSec: 12,
        source: 'recorder',
      },
      { db, fileAdapter: adapter }
    )

    const loadedBlob = await readMediaBlob(recPhoto.id, { db, fileAdapter: adapter })
    expect(loadedBlob).not.toBeNull()
    expect(await loadedBlob!.arrayBuffer()).toEqual(bytes.buffer)

    const stats = await usage({ db })
    expect(stats.byKind.photo.count).toBe(1)
    expect(stats.byKind.photo.bytes).toBe(8)
    expect(stats.byKind.audio.count).toBe(1)
    expect(stats.byKind.audio.bytes).toBe(3)
    expect(stats.totalBytes).toBe(11)

    // Object URL create & revoke helper works cleanly
    const origCreate = URL.createObjectURL
    const origRevoke = URL.revokeObjectURL
    let revokedUrl = ''
    URL.createObjectURL = () => 'blob:mock-media-url'
    URL.revokeObjectURL = (u: string) => {
      revokedUrl = u
    }
    try {
      const url = await getMediaUrl(recPhoto.id, { db, fileAdapter: adapter })
      expect(url).toBe('blob:mock-media-url')
      revokeMediaUrl(url)
      expect(revokedUrl).toBe('blob:mock-media-url')
    } finally {
      URL.createObjectURL = origCreate
      URL.revokeObjectURL = origRevoke
    }

    // Link recPhoto to a capture so deleteMedia must refuse while referenced
    const capRepo = new CaptureRepository(db)
    const cap = await capRepo.createCapture({
      type: 'photo',
      mediaId: recPhoto.id,
      date: '2026-04-02',
    })

    const blocked = await deleteMedia(recPhoto.id, { db, fileAdapter: adapter, hard: true })
    expect(blocked).toEqual({ deleted: false, stillReferenced: true })

    // Orphan check flags recAudio as unreferenced, plus any untracked file
    await adapter.writeFile('media/stray_file.bin', new Blob([new Uint8Array([42])]))
    await adapter.deleteFile(recPhoto.path) // simulate missing file for recPhoto
    const orphanReport = await detectOrphanMedia({ db, fileAdapter: adapter })
    expect(orphanReport.missingFiles.map((m) => m.mediaId)).toEqual([recPhoto.id])
    expect(orphanReport.unreferencedRecords.map((u) => u.mediaId)).toEqual([recAudio.id])
    expect(orphanReport.untrackedFiles).toContain('media/stray_file.bin')

    // Soft-deleted capture sitting in Trash still protects its media until emptyTrash runs
    await capRepo.softDeleteCapture(cap.id)
    const stillProtected = await deleteMedia(recPhoto.id, { db, fileAdapter: adapter, hard: true })
    expect(stillProtected).toEqual({ deleted: false, stillReferenced: true })

    await emptyTrash({ db, fileAdapter: adapter })
    expect(await db.media.get(recPhoto.id)).toBeUndefined()
  })

  it('rejects videos longer than 30 seconds and enforces photo-only allows checks', async () => {
    const longVideo = new File([new Uint8Array([1, 2, 3])], 'long.mp4', { type: 'video/mp4' })
    await expect(
      processPickedMediaFile(longVideo, {
        allows: 'both',
        maxVideoSeconds: 30,
        probeDurationFn: async () => 31.4,
      })
    ).rejects.toThrow(/30 seconds or shorter/i)

    await expect(
      processPickedMediaFile(longVideo, {
        allows: 'photo',
        probeDurationFn: async () => 5,
      })
    ).rejects.toThrow(/Only photos/i)

    const validVideo = await processPickedMediaFile(longVideo, {
      allows: 'video',
      maxVideoSeconds: 30,
      probeDurationFn: async () => 29.5,
    })
    expect(validVideo.kind).toBe('video')
    if (validVideo.kind === 'video') {
      expect(validVideo.result.durationMs).toBe(29500)
    }
  })

  it('preserves immutable capture text/mediaId, handles filed/inbox status transitions, nests children safely, and round-trips Entry drafts', async () => {
    const studioRepo = new StudioRepository(db)
    const entryRepo = new EntryRepository(db)
    const capRepo = new CaptureRepository(db)
    const draftRepo = new DraftRepository(db)

    const jar = await studioRepo.createJar({ title: 'Daily', color: 'sky', icon: 'Sun' })
    const parentTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Meeting',
    })
    const childTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Action',
      repeats: true,
    })

    const atMs = new Date(2026, 3, 2, 14, 15, 0).getTime()
    expect(formatAutoCaptureLabel('text', atMs, '24h')).toContain('14:15')
    expect(formatAutoCaptureLabel('voice', atMs, '12h')).toContain('2:15 PM')

    const cap = await capRepo.createCapture({
      type: 'text',
      text: 'Initial raw capture sentence stays immutable',
      date: '2026-04-02',
      at: atMs,
    })
    expect(cap.status).toBe('inbox')
    expect(cap.labelAuto).toBe(true)

    // Attempted mutation of immutable fields via runtime spread is ignored by updateCapture
    const patchWithIllegalText = {
      label: 'Morning walk',
      status: 'kept' as const,
      text: 'Tampered',
    } as unknown as Parameters<CaptureRepository['updateCapture']>[1]
    const updated = await capRepo.updateCapture(cap.id, patchWithIllegalText)
    expect(updated.label).toBe('Morning walk')
    expect(updated.labelAuto).toBe(false)
    expect(updated.text).toBe('Initial raw capture sentence stays immutable')
    expect(updated.status).toBe('kept')

    // Attaching a 'kept' capture marks it 'filed', and detaching its only link returns 'filed' -> 'inbox'
    const eChild = await entryRepo.createEntry({
      date: '2026-04-02',
      trinketId: childTr.id,
      label: { text: 'Send notes' },
    })
    const link1 = await capRepo.attachToEntry({
      captureId: cap.id,
      entryId: eChild.id,
      range: { start: 0, end: 11 },
    })
    expect((await capRepo.getCaptureById(cap.id))?.status).toBe('filed')
    await capRepo.detachLink(link1.id)
    expect((await capRepo.getCaptureById(cap.id))?.status).toBe('inbox')

    // Re-attach child, create parent via File as, and move unfiled child under parent respecting depth <= 3
    await capRepo.attachToEntry({ captureId: cap.id, entryId: eChild.id })
    const eParent = await entryRepo.createEntry({
      date: '2026-04-02',
      trinketId: parentTr.id,
      label: { text: 'Weekly sync' },
    })
    const moveRes = await capRepo.moveUnfiledCaptureEntriesUnderParent(cap.id, eParent.id)
    expect(moveRes.movedIds).toEqual([eChild.id])
    expect((await db.entries.get(eChild.id))?.parentEntryId).toBe(eParent.id)

    // Nesting beyond MAX_ENTRY_NESTING_DEPTH stays top-level when blocked
    const eL2 = await entryRepo.createEntry({
      date: '2026-04-02',
      trinketId: childTr.id,
      parentEntryId: eChild.id,
    })
    const tooDeepCandidate = await entryRepo.createEntry({
      date: '2026-04-02',
      trinketId: childTr.id,
    })
    await capRepo.attachToEntry({ captureId: cap.id, entryId: tooDeepCandidate.id })
    expect(MAX_ENTRY_NESTING_DEPTH).toBe(3)
    const blockedMove = await capRepo.moveUnfiledCaptureEntriesUnderParent(cap.id, eL2.id)
    expect(blockedMove.skippedIds).toContain(tooDeepCandidate.id)
    expect((await db.entries.get(tooDeepCandidate.id))?.parentEntryId).toBeUndefined()

    // Deleting the capture keeps linked entries intact
    await capRepo.softDeleteCapture(cap.id)
    expect((await db.entries.get(eParent.id))?.deletedAt).toBeUndefined()
    expect((await db.entries.get(eChild.id))?.deletedAt).toBeUndefined()

    // Entry Drafts save/list/count/delete
    await draftRepo.saveEntryDraft({
      draftId: 'draft-1',
      date: '2026-04-02',
      trinketId: parentTr.id,
      node: {
        localId: 'root',
        trinketId: parentTr.id,
        starred: false,
        labelText: 'Draft meeting',
        labelItemId: '',
        answers: {},
        linksToAdd: [],
        children: [],
      },
      updatedAt: Date.now(),
    })
    expect(await draftRepo.getEntryDraftCount()).toBe(1)
    expect((await draftRepo.listEntryDrafts())[0]?.node.labelText).toBe('Draft meeting')
    await draftRepo.deleteEntryDraft('draft-1')
    expect(await draftRepo.getEntryDraftCount()).toBe(0)
  })
})
