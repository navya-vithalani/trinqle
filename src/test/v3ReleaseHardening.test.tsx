// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { db as defaultDb, TrinqleDB } from '../data/db'
import {
  AnswerRepository,
  ChapterRepository,
  DraftRepository,
  EntryRepository,
  LibraryRepository,
  StudioRepository,
} from '../data/repositories'
import { deleteAllData } from '../data/reset'
import { SnapshotsDB } from '../core/snapshots'
import { SETTING_DB_KEYS } from '../core/settings'
import { createSecretCredential, verifySecretWithThrottle } from '../core/pinLock'
import { formatAnswerPreview } from '../core/answerPreview'
import { ensureQotdAutofillItemPersisted, pickAndApplyQotdForDate } from '../core/qotdEntryHelper'
import { InMemoryMediaFileAdapter } from '../core/media'
import { computeStudioDiff, commitStudioDraft, type StudioSnapshot } from '../ui/studio/studioDraftEngine'
import { CameraCaptureModal } from '../ui/capture/CameraCaptureModal'
import { generateUUIDv7 } from '../core/ids'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 30) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

describe('v3.0.0 Release Hardening Regressions', () => {
  let db: TrinqleDB

  beforeEach(async () => {
    await defaultDb.delete()
    await defaultDb.open()
    db = defaultDb
  })

  it('persists PIN throttle attempts in IndexedDB, clears on match, and wipes snapshots + dev flag on lock-screen reset', async () => {
    const snapshotsDb = new SnapshotsDB(`trinqle_snaps_${Math.random().toString(36).slice(2)}`)
    await snapshotsDb.open()
    try {
      const cred = await createSecretCredential('2580')
      await db.settings.bulkPut([
        { key: SETTING_DB_KEYS.pinHash, value: cred.hash },
        { key: SETTING_DB_KEYS.pinSalt, value: cred.salt },
      ])

      for (let i = 1; i <= 5; i++) {
        const res = await verifySecretWithThrottle('0000', 'pin', db)
        expect(res.ok).toBe(false)
        expect(res.failCount).toBe(i)
        if (i === 5) {
          expect(res.lockedOut).toBe(true)
          expect(res.remainingMs).toBeGreaterThan(0)
        }
      }

      // Locked out even for correct PIN until window expires
      const blocked = await verifySecretWithThrottle('2580', 'pin', db)
      expect(blocked.lockedOut).toBe(true)
      expect(blocked.ok).toBe(false)

      // Clear timer and verify valid PIN resets fail counter
      await db.settings.put({ key: SETTING_DB_KEYS.pinLockedUntil, value: 0 })
      const ok = await verifySecretWithThrottle('2580', 'pin', db)
      expect(ok.ok).toBe(true)
      expect(ok.failCount).toBe(0)

      // Lock-screen reset option wipes snapshots DB + trinqle_dev_mode localStorage
      window.localStorage.setItem('trinqle_dev_mode', '1')
      await snapshotsDb.snapshots.put({
        id: 'snap-1',
        createdAt: Date.now(),
        reason: 'manual',
        label: 'Test snap',
        sizeBytes: 12,
        chaptersCount: 0,
        daysCount: 0,
        answersCount: 0,
        payload: new Uint8Array([1, 2, 3]),
      })
      await deleteAllData('DELETE', db, {
        fileAdapter: new InMemoryMediaFileAdapter(),
        snapshotsDb,
        skipSnapshot: true,
        wipeSnapshots: true,
      })
      expect(await snapshotsDb.snapshots.count()).toBe(0)
      expect(window.localStorage.getItem('trinqle_dev_mode')).toBeNull()
    } finally {
      await snapshotsDb.delete()
    }
  })

  it('filters DraftRepository savedOnly Inbox drafts separately from crash-recovery auto-drafts', async () => {
    const repo = new DraftRepository(db)
    const trId = generateUUIDv7()
    const baseNode = {
      localId: 'n1',
      trinketId: trId,
      starred: false,
      labelText: 'Draft note',
      labelItemId: '',
      answers: {},
      linksToAdd: [],
      linksToRemove: [],
      children: [],
    }
    const auto = await repo.saveEntryDraft({
      draftId: 'auto-1',
      date: '2026-12-20',
      trinketId: trId,
      node: baseNode,
      savedAsDraft: false,
      updatedAt: Date.now(),
    })
    const inbox = await repo.saveEntryDraft({
      draftId: 'inbox-1',
      date: '2026-12-20',
      trinketId: trId,
      node: baseNode,
      savedAsDraft: true,
      updatedAt: Date.now(),
    })

    const all = await repo.listEntryDrafts()
    const savedOnly = await repo.listEntryDrafts({ savedOnly: true })
    expect(all.map((d) => d.draftId).sort()).toEqual([auto.draftId, inbox.draftId].sort())
    expect(savedOnly.map((d) => d.draftId)).toEqual([inbox.draftId])
    expect(await repo.getEntryDraftCount({ savedOnly: true })).toBe(1)
  })

  it('defers QOTD autofill item DB persistence until explicitly saved and formats Answer previews cleanly', async () => {
    await new ChapterRepository(db).createChapter({
      startDate: '2026-12-01',
      plannedEndDate: '2026-12-28',
    })
    const studio = new StudioRepository(db)
    const libRepo = new LibraryRepository(db)
    const themeLib = await libRepo.createLibrary({ name: 'Themes', autoTag: false })
    const jar = await studio.createJar({ title: 'Daily', validFrom: '2026-12-01' })
    const tr = await studio.createTrinket({
      jarId: jar.id,
      title: 'Question of the Day',
      label: {
        mode: 'auto',
        source: 'qotd',
      },
      validFrom: '2026-12-01',
    })
    const qTheme = await studio.createQubit({
      trinketId: tr.id,
      kind: 'library',
      title: 'Theme',
      config: { libraryId: themeLib.id, multiple: false, autofill: 'labelSource.theme' },
      validFrom: '2026-12-01',
    })
    const qBool = await studio.createQubit({
      trinketId: tr.id,
      kind: 'yesno',
      title: 'Done',
      config: { noOnSavedDay: true },
      validFrom: '2026-12-01',
    })
    const qNum = await studio.createQubit({
      trinketId: tr.id,
      kind: 'number',
      title: 'Steps',
      config: { unit: 'k' },
      validFrom: '2026-12-01',
    })

    const picked = await pickAndApplyQotdForDate({
      date: '2026-12-10',
      trinket: tr,
      rerollCount: 0,
      qubits: [qTheme, qBool, qNum],
      itemsById: new Map(),
      persistNewItem: false,
    })
    expect(picked.labelText.length).toBeGreaterThan(0)
    expect(picked.stagedNewItem).toBe(true)
    expect(picked.autofillItem).toBeDefined()
    // Not written to DB yet
    expect(await libRepo.getItems(themeLib.id)).toHaveLength(0)

    await ensureQotdAutofillItemPersisted({
      libraryId: themeLib.id,
      item: picked.autofillItem!,
      date: '2026-12-10',
    })
    const savedItems = await libRepo.getItems(themeLib.id)
    expect(savedItems.map((i) => i.name)).toEqual([picked.autofillItem!.name])

    expect(
      formatAnswerPreview({
        qubit: qBool,
        value: undefined,
        itemsById: new Map(),
        timeFormat: '24h',
        isSaved: true,
      }).isDefaultNo
    ).toBe(true)
    expect(
      formatAnswerPreview({
        qubit: qNum,
        value: 8.5,
        itemsById: new Map(),
        timeFormat: '24h',
      }).text
    ).toBe('8.5 k')
  })

  it('computes unified Studio diff for staged Library/Item edits & merges and commits them atomically', async () => {
    await new ChapterRepository(db).createChapter({
      startDate: '2026-12-01',
      plannedEndDate: '2026-12-28',
    })
    const studio = new StudioRepository(db)
    const libs = new LibraryRepository(db)
    const entries = new EntryRepository(db)
    const answers = new AnswerRepository(db)

    const lib = await libs.createLibrary({ name: 'Drinks', autoTag: false })
    const itemA = await libs.createItem(lib.id, 'Coffee', { since: '2026-12-01' })
    const itemB = await libs.createItem(lib.id, 'Espresso', { since: '2026-12-01' })
    const jar = await studio.createJar({ title: 'Daily', validFrom: '2026-12-01' })
    const tr = await studio.createTrinket({ jarId: jar.id, title: 'Drinks log', validFrom: '2026-12-01' })
    const qLib = await studio.createQubit({
      trinketId: tr.id,
      kind: 'library',
      title: 'Beverage',
      config: { libraryId: lib.id, multiple: false },
      validFrom: '2026-12-01',
    })

    const e = await entries.createEntry({ date: '2026-12-05', trinketId: tr.id })
    await answers.setAnswer(e.id, qLib.id, itemB.id)

    const orig: StudioSnapshot = {
      jars: [jar],
      trinkets: [tr],
      qubits: [qLib],
      libraries: [lib],
      items: [itemA, itemB],
      stagedMerges: [],
    }
    const draft: StudioSnapshot = {
      ...orig,
      items: [{ ...itemA, name: 'Filter Coffee' }, { ...itemB }],
      stagedMerges: [
        { id: 'm1', libraryId: lib.id, sourceItemId: itemB.id, targetItemId: itemA.id },
      ],
    }

    const diff = computeStudioDiff(orig, draft, '2026-12-10')
    expect(diff.hasChanges).toBe(true)
    expect(diff.summaryLines.some((l) => l.includes('Filter Coffee'))).toBe(true)
    expect(diff.summaryLines.some((l) => l.includes('Merged item'))).toBe(true)

    await commitStudioDraft(orig, draft, '2026-12-10')
    const afterAns = await answers.getAnswersForEntry(e.id)
    expect(afterAns[0]?.value).toBe(itemA.id)
    const afterA = (await libs.getItems(lib.id)).find((it) => it.id === itemA.id)
    expect(afterA?.name).toBe('Filter Coffee')
  })

  it('CameraCaptureModal Discard in capture mode returns to live viewfinder (retake) without calling onClose', async () => {
    if (!URL.createObjectURL) {
      URL.createObjectURL = () => 'blob:mock-preview'
    }
    if (!URL.revokeObjectURL) {
      URL.revokeObjectURL = () => {}
    }

    const mockStream = {
      getTracks: () => [],
      getVideoTracks: () => [],
      getAudioTracks: () => [],
    } as unknown as MediaStream

    const onClose = vi.fn()
    const onConfirmMedia = vi.fn()
    const onDiscardCapture = vi.fn()

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <CameraCaptureModal
            isOpen={true}
            allows="photo"
            openStreamImpl={async () => mockStream}
            pickGalleryMediaImpl={async () => ({
              kind: 'photo',
              result: {
                blob: new Blob(['img'], { type: 'image/jpeg' }),
                mimeType: 'image/jpeg',
                width: 100,
                height: 100,
                rawBytes: 3,
                compressedBytes: 3,
                elapsedMs: 1,
                source: 'gallery' as const,
              },
            })}
            onClose={onClose}
            onConfirmMedia={onConfirmMedia}
            onDiscardCapture={onDiscardCapture}
          />
        )
      })
      await flushUi()

      const galleryBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.getAttribute('aria-label')?.toLowerCase().includes('gallery')
      ) ?? Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Gallery')
      )
      expect(galleryBtn).toBeDefined()
      await act(async () => {
        galleryBtn!.click()
      })
      await flushUi()

      const discardBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Discard')
      )
      expect(discardBtn).toBeDefined()
      await act(async () => {
        discardBtn!.click()
      })
      await flushUi()

      expect(onDiscardCapture).toHaveBeenCalledWith('photo')
      expect(onClose).not.toHaveBeenCalled()
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })
})
