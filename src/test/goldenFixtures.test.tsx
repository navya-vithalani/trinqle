// @vitest-environment jsdom
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../data/db'
import type { ChapterFrozenV4 } from '../data/types'
import { restoreBackupV5Zip } from '../core/backupV5'
import { assembleV4BookFromFrozen } from '../core/bookV4'
import { isChapterFrozenV4 } from '../core/freezeV4'
import { importLegacyChapterZip } from '../core/legacyChapterImport'
import { InMemoryMediaFileAdapter } from '../core/media/mediaFileStore'
import { BookViewer } from '../ui/book/BookViewer'

const FIXTURES_DIR = join(process.cwd(), 'src', 'test', 'fixtures')

// TEMP(v3.0.0 -> v3.0.1): Keeps verifying v3.0.0 backup upgrade compatibility until v3.0.0 backups retire.
describe('Golden Compatibility Fixtures (v3.0.0 Backup & Frozen Chapter)', () => {
  beforeEach(async () => {
    if (typeof URL.createObjectURL !== 'function') {
      URL.createObjectURL = () => 'blob:mock'
    }
    if (typeof URL.revokeObjectURL !== 'function') {
      URL.revokeObjectURL = () => {}
    }
    await db.delete()
    await db.open()
  })

  it('restores the golden v3.0.0 full backup and preserves chapters, Studio, entries, and facts', async () => {
    const zipBytes = new Uint8Array(readFileSync(join(FIXTURES_DIR, 'v3_0_0_full_backup.zip')))
    const adapter = new InMemoryMediaFileAdapter()
    const res = await restoreBackupV5Zip(zipBytes, { db, fileAdapter: adapter })
    expect(res.manifest.formatVersion).toBe(7)

    const [chapters, jars, trinkets, entries, days] = await Promise.all([
      db.chapters.toArray(),
      db.jars.toArray(),
      db.trinkets.toArray(),
      db.entries.toArray(),
      db.days.toArray(),
    ])
    expect(chapters.length).toBeGreaterThanOrEqual(2)
    expect(chapters.some((c) => c.status === 'closed')).toBe(true)
    expect(chapters.some((c) => c.status === 'open')).toBe(true)
    expect(jars.length).toBeGreaterThanOrEqual(1)
    expect(trinkets.length).toBeGreaterThanOrEqual(1)
    expect(entries.length).toBeGreaterThanOrEqual(20)
    expect(days.length).toBeGreaterThanOrEqual(20)
  })

  it('assembles and renders the golden v3.0.0 frozen chapter snapshot (schemaVersion 4) and imports Chapter ZIP v3', async () => {
    const frozenJson = JSON.parse(
      readFileSync(join(FIXTURES_DIR, 'v3_0_0_frozen_chapter.json'), 'utf8')
    ) as ChapterFrozenV4
    expect(isChapterFrozenV4(frozenJson)).toBe(true)

    const book = assembleV4BookFromFrozen(frozenJson, [])
    expect(book.innerPageCount).toBeGreaterThanOrEqual(2)
    expect(book.pages.some((p) => p.section === 'v4_overview')).toBe(true)
    expect(book.pages.some((p) => p.section === 'v4_reading_view')).toBe(true)

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(<BookViewer chapterId={frozenJson.chapterId} frozen={frozenJson as never} onClose={() => {}} />)
      })
      await act(async () => {
        await new Promise((r) => setTimeout(r, 80))
      })
      expect(container.textContent).toContain(book.title)
    } finally {
      act(() => root.unmount())
      container.remove()
    }

    const chZipBytes = new Uint8Array(readFileSync(join(FIXTURES_DIR, 'v3_0_0_chapter.zip')))
    const imported = await importLegacyChapterZip(chZipBytes, 'skip', db)
    expect(imported.importedChapters).toBe(1)
    const restored = await db.chapterFrozen.get(frozenJson.chapterId)
    expect(isChapterFrozenV4(restored)).toBe(true)
  })
})
