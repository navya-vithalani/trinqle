// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { db } from '../data/db'
import { PhotoViewer } from '../ui/components/PhotoViewer'
import { ArchiveScreen } from '../ui/screens/ArchiveScreen'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 40) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

describe('v2.2 Section C: Archive Photos Carousel & PhotoViewer', () => {
  beforeEach(async () => {
    vi.restoreAllMocks()
    await db.open()
    await Promise.all(db.tables.map((t) => t.clear()))
  })

  it('renders PhotoViewer with navigation, caption, date, and Close handler', async () => {
    const onClose = vi.fn()
    const photos = [
      { id: 'p2', url: 'blob:photo-2', caption: 'Evening walk', date: '15 Dec 2026' },
      { id: 'p1', url: 'blob:photo-1', caption: 'Morning coffee', date: '14 Dec 2026' },
    ]

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <PhotoViewer
            isOpen={true}
            photos={photos}
            initialIndex={0}
            onClose={onClose}
          />
        )
      })
      await flushUi()

      expect(container.textContent).toContain('1 / 2')
      expect(container.textContent).toContain('Evening walk')
      expect(container.textContent).toContain('15 Dec 2026')

      const nextBtn = container.querySelector('button[data-icon-id="photo_next"]') as HTMLButtonElement
      await act(async () => {
        nextBtn.click()
      })
      await flushUi()

      expect(container.textContent).toContain('2 / 2')
      expect(container.textContent).toContain('Morning coffee')
      expect(container.textContent).toContain('14 Dec 2026')

      const closeBtn = container.querySelector('button[data-icon-id="modal_close"]') as HTMLButtonElement
      await act(async () => {
        closeBtn.click()
      })
      expect(onClose).toHaveBeenCalledTimes(1)
    } finally {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  })

  it('hides Photos carousel when empty and displays all chapter photos newest first when populated', async () => {
    Object.defineProperty(URL, 'createObjectURL', {
      value: vi.fn((blob: Blob) => `blob:test-${blob.size}`),
      configurable: true,
    })
    Object.defineProperty(URL, 'revokeObjectURL', {
      value: vi.fn(),
      configurable: true,
    })

    const chId = 'ch-test-photos'
    await db.chapters.add({
      id: chId,
      title: 'Winter Reflections',
      startDate: '2026-12-01',
      plannedEndDate: '2026-12-28',
      status: 'open',
      themeId: 'cloud',
      characterId: 'white-cat',
      formSnapshotStart: { sections: [], questions: [], parts: [], libraries: [] },
      createdAt: 1000,
      updatedAt: 1000,
    })

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      // 1. Empty state -> Photos carousel is hidden
      await act(async () => {
        root.render(<ArchiveScreen />)
      })
      await flushUi(60)
      expect(container.querySelector('section[aria-label="Photos carousel"]')).toBeNull()

      // 2. Add two photos -> newest first
      await db.chapterPhotos.bulkAdd([
        {
          id: 'ph-older',
          chapterId: chId,
          blob: new Blob([new Uint8Array([1, 2])], { type: 'image/jpeg' }),
          order: 0,
          caption: 'Older sunset',
          isCover: false,
          createdAt: new Date(2026, 11, 2).getTime(),
          updatedAt: new Date(2026, 11, 2).getTime(),
        },
        {
          id: 'ph-newer',
          chapterId: chId,
          blob: new Blob([new Uint8Array([1, 2, 3, 4])], { type: 'image/jpeg' }),
          order: 1,
          caption: 'Newest snow',
          isCover: true,
          createdAt: new Date(2026, 11, 5).getTime(),
          updatedAt: new Date(2026, 11, 5).getTime(),
        },
      ])

      act(() => {
        root.unmount()
      })
      const root2 = createRoot(container)
      await act(async () => {
        root2.render(<ArchiveScreen />)
      })
      await flushUi(80)

      const carousel = container.querySelector('section[aria-label="Photos carousel"]')
      expect(carousel).not.toBeNull()
      expect(carousel?.textContent).toContain('Photos (2)')

      const buttons = Array.from(carousel?.querySelectorAll('button') ?? [])
      expect(buttons).toHaveLength(2)
      expect(buttons[0].textContent).toContain('Newest snow')
      expect(buttons[1].textContent).toContain('Older sunset')

      // Tapping first photo opens PhotoViewer at index 0
      await act(async () => {
        buttons[0].click()
      })
      await flushUi()

      const viewer = container.querySelector('[role="dialog"][aria-label="Photo viewer"]')
      expect(viewer).not.toBeNull()
      expect(viewer?.textContent).toContain('1 / 2')
      expect(viewer?.textContent).toContain('Newest snow')

      act(() => {
        root2.unmount()
      })
    } finally {
      container.remove()
    }
  })
})
