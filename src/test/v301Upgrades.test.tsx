// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { zipSync, strToU8 } from 'fflate'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { db, TrinqleDB } from '../data/db'
import {
  ChapterRepository,
  DayRepository,
  DraftRepository,
  LibraryRepository,
  StudioRepository,
} from '../data/repositories'
import type { ChoiceQubitConfig } from '../data/types'
import {
  buildBackupV5ZipBytes,
  restoreBackupV5Zip,
} from '../core/backupV5'
import { InMemoryMediaFileAdapter } from '../core/media/mediaFileStore'
import {
  clearPracticeData,
  syncPracticeAndScheduledChapter,
} from '../core/practiceMode'
import { SnapshotsDB } from '../core/snapshots'
import {
  convertLegacyStudioTablesV301,
  runOneTimeStudioUpgradeV301,
} from '../core/studioUpgrade'
import { validateStudioImportFile } from '../core/studioPack/validator'
import { importStudioFile } from '../core/studioPack/importer'
import { exportStudioFile } from '../core/studioPack/exporter'
import { ScaleQubit } from '../ui/qubits/ScaleQubit'
import { DayReviewModal } from '../ui/screens/DayReviewModal'
import { SettingsRepository } from '../data/repositories/SettingsRepository'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 50): Promise<void> {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

async function waitFor<T>(fn: () => T | null | undefined | false, timeoutMs = 4000): Promise<T> {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    const val = fn()
    if (val) return val
    await flushUi(35)
  }
  const finalVal = fn()
  if (!finalVal) throw new Error(`Timed out waiting after ${timeoutMs}ms`)
  return finalVal
}

describe('Trinqle v3.0.1 Upgrades, Bug Fixes & Guide Verification', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
    await db.refreshChapterGuardCache()
  })

  it('converts legacy choice groups, strips rating/inherit, rewrites showWhen, and creates before_schema_upgrade snapshot', async () => {
    const testDb = new TrinqleDB(`trinqle_upgrade_${Math.random().toString(36).slice(2)}`)
    const snapDb = new SnapshotsDB(`trinqle_snaps_${Math.random().toString(36).slice(2)}`)
    await testDb.open()
    await snapDb.open()
    try {
      const now = Date.now()
      await testDb.trinkets.put({
        id: 'tr_drink',
        jarId: 'j1',
        title: 'Drink',
        order: 0,
        repeats: true,
        label: { mode: 'none' },
        rating: { mode: 'scale', display: 'stars' },
        children: [],
        suggestOnTag: false,
        validFrom: '2026-10-01',
        createdAt: now,
        updatedAt: now,
      } as never)
      await testDb.qubits.bulkPut([
        {
          id: 'q_coffee',
          trinketId: 'tr_drink',
          kind: 'yesno',
          title: 'Coffee',
          order: 0,
          level: 'core',
          inherit: true,
          importKey: 'bev__coffee',
          config: {
            noOnSavedDay: true,
            choice: { groupId: 'grp_bev', groupTitle: 'Beverage', mode: 'single', display: 'row' },
          },
          validFrom: '2026-10-01',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'q_tea',
          trinketId: 'tr_drink',
          kind: 'yesno',
          title: 'Tea',
          order: 1,
          level: 'core',
          importKey: 'bev__tea',
          config: {
            noOnSavedDay: true,
            choice: { groupId: 'grp_bev', groupTitle: 'Beverage', mode: 'single', display: 'row' },
          },
          validFrom: '2026-10-01',
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'q_dep',
          trinketId: 'tr_drink',
          kind: 'text',
          title: 'Caffeine note',
          order: 2,
          level: 'extra',
          inherit: false,
          showWhen: { answer: { qubitId: 'q_coffee', op: 'eq', value: true } },
          config: { multiline: false },
          validFrom: '2026-10-01',
          createdAt: now,
          updatedAt: now,
        },
      ] as never)
      await testDb.entries.put({
        id: 'e1',
        date: '2026-10-01',
        trinketId: 'tr_drink',
        instance: 1,
        rating: 8,
        createdAt: now,
        updatedAt: now,
      } as never)
      await testDb.answers.bulkPut([
        {
          id: 'a1',
          entryId: 'e1',
          trinketId: 'tr_drink',
          qubitId: 'q_coffee',
          date: '2026-10-01',
          value: true,
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'a2',
          entryId: 'e1',
          trinketId: 'tr_drink',
          qubitId: 'q_tea',
          date: '2026-10-01',
          value: false,
          createdAt: now,
          updatedAt: now,
        },
      ])

      const pureRes = convertLegacyStudioTablesV301({
        qubits: await testDb.qubits.toArray(),
        trinkets: await testDb.trinkets.toArray(),
        entries: await testDb.entries.toArray(),
        answers: await testDb.answers.toArray(),
      })
      expect(pureRes.changed).toBe(true)
      expect(pureRes.convertedChoiceGroups).toBe(1)
      expect(pureRes.strippedRatings).toBe(2)
      expect(pureRes.strippedInherits).toBe(2)

      const runRes = await runOneTimeStudioUpgradeV301(testDb, { snapshotsDb: snapDb })
      expect(runRes.upgraded).toBe(true)

      const snaps = await snapDb.snapshots.toArray()
      expect(snaps.some((s) => s.reason === 'before_schema_upgrade')).toBe(true)

      const qubitsAfter = await testDb.qubits.toArray()
      const choiceQ = qubitsAfter.find((q) => q.kind === 'choice')!
      expect(choiceQ).toBeDefined()
      expect(choiceQ.title).toBe('Beverage')
      const cfg = choiceQ.config as ChoiceQubitConfig
      // Preserves old option qubit IDs
      expect(cfg.options.map((o) => o.id)).toEqual(['q_coffee', 'q_tea'])
      expect('inherit' in choiceQ).toBe(false)

      const depQ = qubitsAfter.find((q) => q.id === 'q_dep')!
      expect(depQ.showWhen?.answer).toEqual({
        qubitId: choiceQ.id,
        op: 'in',
        value: ['q_coffee'],
      })

      const trAfter = (await testDb.trinkets.get('tr_drink')) as unknown as Record<string, unknown>
      expect('rating' in trAfter).toBe(false)
      const entryAfter = (await testDb.entries.get('e1')) as unknown as Record<string, unknown>
      expect('rating' in entryAfter).toBe(false)

      const ansAfter = await testDb.answers.toArray()
      expect(ansAfter).toHaveLength(1)
      expect(ansAfter[0].qubitId).toBe(choiceQ.id)
      expect(ansAfter[0].value).toEqual(['q_coffee'])
    } finally {
      await testDb.delete()
      await snapDb.delete()
    }
  })

  it('upgrades v3.0.0 full backup ZIP fixture cleanly on restore', async () => {
    const fixturePath = resolve(__dirname, 'fixtures/v3_0_0_full_backup.zip')
    const bytes = new Uint8Array(readFileSync(fixturePath))
    const testDb = new TrinqleDB(`trinqle_v300_fix_${Math.random().toString(36).slice(2)}`)
    const snapDb = new SnapshotsDB(`trinqle_v300_snaps_${Math.random().toString(36).slice(2)}`)
    await testDb.open()
    await snapDb.open()
    try {
      await restoreBackupV5Zip(bytes, {
        db: testDb,
        snapshotsDb: snapDb,
        fileAdapter: new InMemoryMediaFileAdapter(),
      })
      const qubits = await testDb.qubits.toArray()
      const trinkets = await testDb.trinkets.toArray()
      const entries = await testDb.entries.toArray()
      expect(qubits.some((q) => 'inherit' in q)).toBe(false)
      expect(qubits.some((q) => q.kind === 'yesno' && Boolean((q.config as { choice?: unknown }).choice))).toBe(false)
      expect(trinkets.some((t) => 'rating' in (t as unknown as Record<string, unknown>))).toBe(false)
      expect(entries.some((e) => 'rating' in (e as unknown as Record<string, unknown>))).toBe(false)
    } finally {
      await testDb.delete()
      await snapDb.delete()
    }
  })

  it('does not delete media referenced by retained safety snapshots during backup restore', async () => {
    const testDb = new TrinqleDB(`trinqle_media_keep_${Math.random().toString(36).slice(2)}`)
    const snapDb = new SnapshotsDB(`trinqle_media_snaps_${Math.random().toString(36).slice(2)}`)
    await testDb.open()
    await snapDb.open()
    const adapter = new InMemoryMediaFileAdapter()
    try {
      const keepPath = 'media/retained-snap-photo.jpg'
      const dropPath = 'media/orphan-photo.jpg'
      await adapter.writeFile(keepPath, new Blob([new Uint8Array([1, 2, 3])], { type: 'image/jpeg' }))
      await adapter.writeFile(dropPath, new Blob([new Uint8Array([4, 5, 6])], { type: 'image/jpeg' }))

      // Empty full backup ZIP created before seeding media rows we want pruned/protected
      const built = await buildBackupV5ZipBytes({
        includeMedia: true,
        db: testDb,
        fileAdapter: adapter,
      })

      await testDb.media.bulkPut([
        {
          id: 'm_keep',
          kind: 'photo',
          mime: 'image/jpeg',
          bytes: 3,
          path: keepPath,
          takenAt: Date.now(),
          source: 'gallery',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
        {
          id: 'm_drop',
          kind: 'photo',
          mime: 'image/jpeg',
          bytes: 3,
          path: dropPath,
          takenAt: Date.now(),
          source: 'gallery',
          createdAt: Date.now(),
          updatedAt: Date.now(),
        },
      ])

      const snapZip = zipSync({
        'data/media.json': strToU8(
          JSON.stringify([{ id: 'm_keep', kind: 'photo', path: keepPath }])
        ),
      })
      await snapDb.snapshots.put({
        id: 'snap-1',
        createdAt: Date.now(),
        reason: 'weekly_auto',
        label: 'Weekly test snapshot',
        chaptersCount: 0,
        daysCount: 0,
        answersCount: 0,
        sizeBytes: snapZip.byteLength,
        payload: snapZip,
      })

      await restoreBackupV5Zip(built.bytes, {
        db: testDb,
        snapshotsDb: snapDb,
        fileAdapter: adapter,
        skipSnapshot: true,
      })

      expect(await adapter.exists(keepPath)).toBe(true)
      expect(await adapter.exists(dropPath)).toBe(false)
    } finally {
      await testDb.delete()
      await snapDb.delete()
    }
  })

  it('preserves real drafts when clearPracticeData or syncPracticeAndScheduledChapter runs after a real chapter existed', async () => {
    const chRepo = new ChapterRepository()
    const draftRepo = new DraftRepository()
    await draftRepo.saveDraft('jar-real', '2026-12-01', [
      { localId: 'd1', trinketId: 'tr-1', answers: {} },
    ])

    // Seed a real (closed) chapter so practice mode is never entered again
    const ch = await chRepo.createChapter({
      startDate: '2026-11-01',
      plannedEndDate: '2026-11-25',
      title: 'First Real Chapter',
    })
    await db.runBypassingClosedGuard(async () => {
      await db.chapters.update(ch.id, {
        status: 'closed',
        endDate: '2026-11-25',
        closedAt: Date.now(),
      })
    })
    await db.refreshChapterGuardCache()

    await clearPracticeData({ db })
    expect(await draftRepo.getDraft('jar-real', '2026-12-01')).toBeDefined()

    const syncRes = await syncPracticeAndScheduledChapter('2026-12-10', { db })
    expect(syncRes.activatedChapter).toBeNull()
    expect(await draftRepo.getDraft('jar-real', '2026-12-01')).toBeDefined()
  })

  it('renders ScaleQubit compact mode with title, core glow, and pulse across all 4 appearances', () => {
    const displays = ['stars', 'triangles', 'slider', 'blocks'] as const
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      for (const display of displays) {
        act(() => {
          root.render(
            <ScaleQubit
              label={`Rating ${display}`}
              compact
              isCore
              isPulsing
              value={undefined}
              config={{ display }}
              onChange={() => {}}
            />
          )
        })
        expect(container.textContent).toContain(`Rating ${display}`)
        expect(container.querySelector('.core-label-glow')).not.toBeNull()
        expect(container.querySelector('.core-label-nudge')).not.toBeNull()
      }
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('DayReviewModal autosaves/restores title draft and surfaces save errors without losing typed text', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const date = '2026-12-22'
    try {
      // Pre-seed autosaved title draft
      await new SettingsRepository().setSetting(`day_review_draft_${date}`, {
        title: 'Restored draft title',
        updatedAt: Date.now(),
      })

      await act(async () => {
        root.render(
          <DayReviewModal
            isOpen
            date={date}
            todayLogicalDate={date}
            initialStep={0}
            showWhenCtx={{ date, dayStartsAt: '03:00', cycleActive: false }}
            onClose={() => {}}
            onOpenEntry={() => {}}
            onOpenCapture={() => {}}
          />
        )
      })

      const titleInput = await waitFor(
        () => container.querySelector('#day-review-title-input') as HTMLInputElement | null
      )
      expect(titleInput.value).toBe('Restored draft title')

      // Jump to step 4 and simulate DayRepository.saveDay failure
      const spy = vi.spyOn(DayRepository.prototype, 'saveDay').mockRejectedValueOnce(
        new Error('Disk full')
      )
      const onClose = vi.fn()
      await act(async () => {
        root.render(
          <DayReviewModal
            isOpen
            date={date}
            todayLogicalDate={date}
            initialStep={4}
            showWhenCtx={{ date, dayStartsAt: '03:00', cycleActive: false }}
            onClose={onClose}
            onOpenEntry={() => {}}
            onOpenCapture={() => {}}
          />
        )
      })
      await flushUi(80)
      const saveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Save day')
      )!
      await act(async () => {
        saveBtn.click()
      })
      const alertEl = await waitFor(() => container.querySelector('[role="alert"]'))
      expect(alertEl.textContent).toContain('Disk full')
      expect(onClose).not.toHaveBeenCalled()
      expect(container.textContent).toContain('Restored draft title')
      spy.mockRestore()
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('validates STUDIO_SCHEMA_GUIDE.md example with zero warnings, warns on videoMaxSeconds, and round-trips hand-made importKeys without duplicates', async () => {
    const guide = readFileSync(resolve(__dirname, '../content/STUDIO_SCHEMA_GUIDE.md'), 'utf8')
    const match = guide.match(/```json\r?\n([\s\S]*?)\r?\n```/)
    expect(match).not.toBeNull()
    const example = JSON.parse(match![1])
    const validation = validateStudioImportFile(example)
    expect(validation.errors).toEqual([])
    expect(validation.warnings).toEqual([])
    expect(validation.valid).toBe(true)

    const guideDb = new TrinqleDB(`trinqle_guide_${Math.random().toString(36).slice(2)}`)
    await guideDb.open()
    try {
      const impRes = await importStudioFile(example, { mode: 'add', effectiveDate: '2026-12-01' }, guideDb)
      expect(impRes.success).toBe(true)
      expect(impRes.counts.jarsAdded).toBe(3)
    } finally {
      await guideDb.delete()
    }

    const withVideoMax = {
      format: 'trinqle-studio',
      formatVersion: 2,
      settings: { capture: { videoMaxSeconds: 15 } },
      jars: [],
    }
    const vmRes = validateStudioImportFile(withVideoMax)
    expect(vmRes.valid).toBe(true)
    expect(vmRes.warnings.some((w) => w.path === '$.settings.capture.videoMaxSeconds')).toBe(true)

    // Hand-made Studio export -> Update import does NOT duplicate any entity
    const studioDb = new TrinqleDB(`trinqle_keys_${Math.random().toString(36).slice(2)}`)
    await studioDb.open()
    try {
      const sRepo = new StudioRepository(studioDb)
      const lRepo = new LibraryRepository(studioDb)
      const lib = await lRepo.createLibrary({ name: 'Books' })
      const jar = await sRepo.createJar({ title: 'Reading' })
      const tr = await sRepo.createTrinket({ jarId: jar.id, title: 'Book Log' })
      await sRepo.createQubit({
        trinketId: tr.id,
        kind: 'choice',
        title: 'Format',
        config: {
          mode: 'single',
          display: 'dropdown',
          options: [
            { id: 'o1', importKey: '', title: 'Print' },
            { id: 'o2', importKey: '', title: 'Audio' },
          ],
        },
      })
      expect(lib.importKey).toBeTruthy()
      expect(jar.importKey).toBeTruthy()
      expect(tr.importKey).toBeTruthy()

      const exported = await exportStudioFile(studioDb)
      const upd = await importStudioFile(exported, { mode: 'update', effectiveDate: '2026-12-01' }, studioDb)
      expect(upd.success).toBe(true)
      expect(upd.counts.jarsAdded).toBe(0)
      expect(upd.counts.trinketsAdded).toBe(0)
      expect(upd.counts.qubitsAdded).toBe(0)
      expect(upd.counts.librariesAdded).toBe(0)
    } finally {
      await studioDb.delete()
    }
  })

  it('handles audit regression fixes: deleted-first choice answer merge, retired-first activeIntervals, device-local draft keys, and validator checks', async () => {
    const now = Date.now()
    const merged = convertLegacyStudioTablesV301({
      qubits: [
        {
          id: 'q_opt1',
          trinketId: 't1',
          kind: 'yesno',
          title: 'A',
          order: 1,
          level: 'extra',
          validFrom: '2026-01-01',
          validTo: '2026-02-01',
          activeIntervals: [{ from: '2026-01-01', to: '2026-02-01' }],
          config: { choice: { groupId: 'g1', groupTitle: 'Pick', mode: 'multi', display: 'row' } },
          createdAt: now,
          updatedAt: now,
        },
        {
          id: 'q_opt2',
          trinketId: 't1',
          kind: 'yesno',
          title: 'B',
          order: 2,
          level: 'extra',
          validFrom: '2026-01-15',
          validTo: null,
          activeIntervals: [{ from: '2026-01-15', to: null }],
          config: { choice: { groupId: 'g1', groupTitle: 'Pick', mode: 'multi', display: 'row' } },
          createdAt: now + 1,
          updatedAt: now + 1,
        },
      ],
      trinkets: [],
      answers: [
        {
          id: 'a_del',
          entryId: 'e1',
          trinketId: 't1',
          qubitId: 'q_opt1',
          date: '2026-01-20',
          value: true,
          createdAt: now,
          updatedAt: now,
          deletedAt: now,
        },
        {
          id: 'a_live',
          entryId: 'e1',
          trinketId: 't1',
          qubitId: 'q_opt2',
          date: '2026-01-20',
          value: true,
          createdAt: now + 1,
          updatedAt: now + 1,
        },
      ],
    })
    const choiceQ = merged.qubits.find((q) => q.kind === 'choice')!
    expect(choiceQ.validTo).toBeNull()
    expect(choiceQ.activeIntervals?.some((iv) => !iv.to)).toBe(true)
    expect(merged.answers).toHaveLength(1)
    expect(merged.answers[0].deletedAt).toBeUndefined()
    expect(merged.answers[0].value).toEqual(['q_opt2'])

    const { isDeviceLocalSettingKey } = await import('../core/settings')
    expect(isDeviceLocalSettingKey('day_review_draft_2026-12-30')).toBe(true)
    expect(isDeviceLocalSettingKey('studio_upgrade_v301_done')).toBe(true)

    // Validator accepts direct choice key with op: "in", rejects scale "faces", and rejects invalid choice unansweredOnSavedDay
    const packDirectChoice = {
      format: 'trinqle-studio',
      formatVersion: 2,
      jars: [
        {
          key: 'j1',
          title: 'Main',
          color: 'amber',
          layout: 'tiles',
          trinkets: [
            {
              key: 't1',
              title: 'Log',
              qubits: [
                {
                  key: 'kind',
                  title: 'Kind',
                  kind: 'choice',
                  level: 'core',
                  config: {
                    mode: 'single',
                    display: 'buttons',
                    options: [
                      { key: 'a', title: 'A' },
                      { key: 'b', title: 'B' },
                    ],
                  },
                },
                {
                  key: 'note',
                  title: 'Note',
                  kind: 'text',
                  level: 'extra',
                  showWhen: { answer: { qubitKey: 'kind', op: 'in', value: ['a'] } },
                  config: { multiline: false },
                },
              ],
            },
          ],
        },
      ],
    }
    expect(validateStudioImportFile(packDirectChoice).valid).toBe(true)

    const packBadScale = {
      format: 'trinqle-studio',
      formatVersion: 2,
      jars: [
        {
          key: 'j1',
          title: 'Main',
          color: 'amber',
          trinkets: [
            {
              key: 't1',
              title: 'Log',
              qubits: [
                { key: 's1', title: 'Mood', kind: 'scale', level: 'core', config: { display: 'faces' } },
                {
                  key: 'c1',
                  title: 'Pick',
                  kind: 'choice',
                  level: 'extra',
                  config: {
                    unansweredOnSavedDay: 'yes',
                    options: [
                      { key: 'x', title: 'X' },
                      { key: 'y', title: 'Y' },
                    ],
                  },
                },
              ],
            },
          ],
        },
      ],
    }
    const badRes = validateStudioImportFile(packBadScale)
    expect(badRes.valid).toBe(false)
    expect(badRes.errors.some((e) => e.path.endsWith('.config.display'))).toBe(true)
    expect(badRes.errors.some((e) => e.path.endsWith('.config.unansweredOnSavedDay'))).toBe(true)
  })
})
