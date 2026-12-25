// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, vi } from 'vitest'
import { db } from '../data/db'
import { CaptureRepository, DraftRepository, EntryRepository, StudioRepository } from '../data/repositories'
import { DEFAULT_APP_SETTINGS } from '../core/settings'
import { logicalDateFromBoundary } from '../core/logicalDay'
import { computeQuickCaptureRadialLayout } from '../ui/capture/radialLayout'
import { CameraCaptureModal } from '../ui/capture/CameraCaptureModal'
import { QuickCaptureSheet } from '../ui/capture/QuickCaptureSheet'
import { InboxScreen } from '../ui/inbox/InboxScreen'
import { WordRangeSelector, type RangeSelection } from '../ui/components/WordRangeSelector'
import { EntryModal } from '../ui/screens/EntryModal'
import { HomeScreen } from '../ui/screens/HomeScreen'
import { ProfileScreen } from '../ui/screens/ProfileScreen'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 45) {
  await act(async () => {
    await Promise.resolve()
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
  if (!finalVal) throw new Error(`Timed out after ${timeoutMs}ms waiting for UI condition`)
  return finalVal
}

function dist(a: { x: number; y: number }, b: { x: number; y: number }): number {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

describe('Quick Capture Radial Ring, Post-Save Label, WordRangeSelector, Inbox & Entry Drafts', () => {
  beforeEach(async () => {
    await db.delete()
    await db.open()
  })

  it('computes single-ring radial coordinates for 3 and 6 spheres without overlap across corners', () => {
    const corners = [
      { anchorX: 16, anchorY: 20 },
      { anchorX: 374, anchorY: 20 },
      { anchorX: 16, anchorY: 790 },
      { anchorX: 374, anchorY: 790 },
      { anchorX: 195, anchorY: 420 },
    ]
    for (const count of [3, 4, 5, 6]) {
      for (const anchor of corners) {
        const layout = computeQuickCaptureRadialLayout({
          ...anchor,
          viewportW: 390,
          viewportH: 844,
          itemCount: count,
        })
        expect(layout.items).toHaveLength(count)
        for (const p of layout.items) {
          expect(p.x).toBeGreaterThanOrEqual(24)
          expect(p.x).toBeLessThanOrEqual(366)
          expect(p.y).toBeGreaterThanOrEqual(24)
          expect(p.y).toBeLessThanOrEqual(790)
        }
        for (let i = 0; i < layout.items.length; i += 1) {
          for (let j = i + 1; j < layout.items.length; j += 1) {
            expect(dist(layout.items[i], layout.items[j])).toBeGreaterThanOrEqual(58)
          }
        }
      }
    }
  })

  it('renders single-ring pinned trinkets in QuickCaptureSheet and saves Type capture -> Post-Save Label sheet -> Review/Later', async () => {
    const today = logicalDateFromBoundary(new Date(), DEFAULT_APP_SETTINGS.dayStartsAt)
    const studioRepo = new StudioRepository(db)
    const jar = await studioRepo.createJar({ title: 'Daily', color: 'sky', icon: 'Sun' })
    const pinnedTr = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Mood Log',
      shape: 'triangle',
      pinToCapture: true,
    })

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const openedPinned: Array<{ date: string; trinketId: string }> = []
    const openedStructuring: string[] = []
    const sheetCtx = { date: today, now: new Date(), dayStartsAt: '03:00' }

    try {
      await act(async () => {
        root.render(
          <QuickCaptureSheet
            isOpen
            showWhenCtx={sheetCtx}
            onClose={() => {}}
            onOpenPinnedTrinket={(req) => openedPinned.push(req)}
            onOpenStructuring={(id) => openedStructuring.push(id)}
          />
        )
      })
      const items = await waitFor(() => {
        const els = Array.from(container.querySelectorAll('[role="menuitem"]'))
        return els.length === 4 ? els : null
      })
      expect(items.map((el) => el.textContent)).toEqual(['Type', 'Voice', 'Media', 'Mood Log'])
      // Non-circle pinned trinket preserves its Studio shape SVG inside the quick capture tile
      expect(items[3].querySelector('svg')).not.toBeNull()

      // Tapping pinned trinket triggers direct EntryModal route
      await act(async () => {
        ;(items[3] as HTMLButtonElement).click()
      })
      expect(openedPinned).toEqual([{ date: today, trinketId: pinnedTr.id }])

      // Switch to Type note, save straight to Inbox, and confirm Post-Save Label sheet
      await act(async () => {
        ;(items[0] as HTMLButtonElement).click()
      })
      const textarea = await waitFor(
        () => container.querySelector('textarea[aria-label="Quick capture text"]') as HTMLTextAreaElement | null
      )
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
        setter.call(textarea, 'Sunlight felt lovely today')
        textarea.dispatchEvent(new Event('input', { bubbles: true }))
        textarea.dispatchEvent(new Event('change', { bubbles: true }))
      })
      const saveBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Save capture')
      )!
      await act(async () => {
        saveBtn.click()
      })
      await waitFor(() =>
        container.textContent?.includes('Saved to Inbox') ? true : null
      )
      // Saved to Inbox confirmation popup renders centered on screen
      const savedDialog = container.querySelector('[role="dialog"]') as HTMLElement
      expect(savedDialog.className).toContain('items-center')
      expect(savedDialog.className).not.toContain('items-end')
      const labelInput = container.querySelector('input[aria-label="Capture label"]') as HTMLInputElement
      await act(async () => {
        const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
        setter.call(labelInput, 'Afternoon light')
        labelInput.dispatchEvent(new Event('input', { bubbles: true }))
        labelInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      const reviewBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Review now')
      )!
      await act(async () => {
        reviewBtn.click()
      })
      await waitFor(() => (openedStructuring.length === 1 ? true : null))
      expect(openedStructuring).toHaveLength(1)
      const cap = await new CaptureRepository(db).getCaptureById(openedStructuring[0])
      expect(cap?.label).toBe('Afternoon light')
      expect(cap?.text).toBe('Sunlight felt lovely today')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  }, 15_000)

  it('supports cursorless two-tap WordRangeSelector, EntryModal Save draft -> Home Inbox banner -> Inbox resume & final Save', async () => {
    const today = logicalDateFromBoundary(new Date(), DEFAULT_APP_SETTINGS.dayStartsAt)
    const showCtx = { date: today, now: new Date(), dayStartsAt: DEFAULT_APP_SETTINGS.dayStartsAt }
    const studioRepo = new StudioRepository(db)
    const jar = await studioRepo.createJar({ title: 'Work', color: 'sage', icon: 'Briefcase' })
    const trinket = await studioRepo.createTrinket({ jarId: jar.id, title: 'Session' })
    await studioRepo.createQubit({
      trinketId: trinket.id,
      kind: 'text',
      title: 'Summary',
      level: 'core',
    })
    const cap = await new CaptureRepository(db).createCapture({
      type: 'text',
      text: 'Finished prototype review with Sam',
      date: today,
      label: 'Design sync',
    })

    // 1. WordRangeSelector cursorless two-tap highlight
    const rangeContainer = document.createElement('div')
    document.body.appendChild(rangeContainer)
    const rangeRoot = createRoot(rangeContainer)
    let pickedRange: RangeSelection | null = null
    const renderRange = async (sel: RangeSelection | null) => {
      await act(async () => {
        rangeRoot.render(
          <WordRangeSelector
            text="Finished prototype review with Sam"
            selectedRange={sel}
            brackets={[{ id: 'b1', start: 0, end: 8, label: 'Done' }]}
            onSelectRange={(next) => {
              pickedRange = next
            }}
          />
        )
      })
    }
    try {
      await renderRange(null)
      const wordButtons = Array.from(rangeContainer.querySelectorAll('button'))
      await act(async () => {
        wordButtons[1].click() // "prototype"
      })
      await renderRange(pickedRange)
      await act(async () => {
        wordButtons[2].click() // "review"
      })
      expect(pickedRange).toEqual(
        expect.objectContaining({
          quote: 'prototype review',
        })
      )
    } finally {
      act(() => rangeRoot.unmount())
      rangeContainer.remove()
    }

    // 2. EntryModal without required core field offers Save draft cleanly
    const entryContainer = document.createElement('div')
    document.body.appendChild(entryContainer)
    const entryRoot = createRoot(entryContainer)
    try {
      let closed = false
      await act(async () => {
        entryRoot.render(
          <EntryModal
            isOpen
            date={today}
            trinketId={trinket.id}
            captureAttachContext={{ captureId: cap.id, mode: 'file', range: { start: 9, end: 25 } }}
            showWhenCtx={showCtx}
            onClose={() => {
              closed = true
            }}
          />
        )
      })
      const saveDraftBtn = await waitFor(() =>
        Array.from(entryContainer.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Save draft')
        ) as HTMLButtonElement | undefined
      )
      await act(async () => {
        saveDraftBtn.click()
      })
      await waitFor(() => (closed ? true : null))
      expect(await new DraftRepository(db).getEntryDraftCount()).toBe(1)
    } finally {
      act(() => entryRoot.unmount())
      entryContainer.remove()
    }

    // 3. HomeScreen shows Waiting Inbox banner BELOW chapter strip with breakdown summary
    const homeContainer = document.createElement('div')
    document.body.appendChild(homeContainer)
    const homeRoot = createRoot(homeContainer)
    try {
      await act(async () => {
        homeRoot.render(
          <HomeScreen appSettings={DEFAULT_APP_SETTINGS} onOpenStudio={() => {}} />
        )
      })
      await waitFor(() =>
        homeContainer.textContent?.includes('2 items waiting in Inbox') ? true : null
      )
      const chapterEl = homeContainer.querySelector(
        '[aria-label^="Chapter strip:"], [aria-label="Practice Mode"]'
      ) as HTMLElement
      const inboxBannerBtn = Array.from(homeContainer.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('2 items waiting in Inbox')
      ) as HTMLButtonElement
      expect(inboxBannerBtn).toBeTruthy()
      expect(inboxBannerBtn.textContent).toContain('1 text')
      expect(inboxBannerBtn.textContent).toContain('1 Session draft')
      expect(
        chapterEl.compareDocumentPosition(inboxBannerBtn) & Node.DOCUMENT_POSITION_FOLLOWING
      ).toBeTruthy()
    } finally {
      act(() => homeRoot.unmount())
      homeContainer.remove()
    }

    // 4. InboxScreen lists Draft & Waiting capture, opens Review capture modal (h-[92vh]), and resumes Draft
    const inboxContainer = document.createElement('div')
    document.body.appendChild(inboxContainer)
    const inboxRoot = createRoot(inboxContainer)
    let resumedDraft: Awaited<ReturnType<DraftRepository['listEntryDrafts']>>[number] | undefined
    try {
      await act(async () => {
        inboxRoot.render(
          <InboxScreen
            onBack={() => {}}
            onOpenEntry={(req) => {
              resumedDraft = req.resumeDraft
            }}
          />
        )
      })
      const waitingItemBtn = await waitFor(() =>
        Array.from(inboxContainer.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Design sync')
        ) as HTMLButtonElement | undefined
      )
      await act(async () => {
        waitingItemBtn.click()
      })
      const reviewModal = await waitFor(() =>
        inboxContainer.querySelector('[role="dialog"][aria-label="Review capture"]')
      )
      expect(reviewModal.innerHTML).toContain('h-[92vh]')
      const backToInboxBtn = Array.from(reviewModal.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Back to Inbox')
      ) as HTMLButtonElement
      await act(async () => {
        backToInboxBtn.click()
      })

      const draftBtn = await waitFor(() =>
        Array.from(inboxContainer.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Draft')
        ) as HTMLButtonElement | undefined
      )
      await act(async () => {
        draftBtn.click()
      })
      expect(resumedDraft).toBeDefined()
    } finally {
      act(() => inboxRoot.unmount())
      inboxContainer.remove()
    }

    // Clean final entry save attaches capture and removes draft
    const entryContainer2 = document.createElement('div')
    document.body.appendChild(entryContainer2)
    const entryRoot2 = createRoot(entryContainer2)
    let savedFinal = false
    try {
      await act(async () => {
        entryRoot2.render(
          <EntryModal
            isOpen
            date={today}
            trinketId={trinket.id}
            captureAttachContext={resumedDraft?.captureAttachContext}
            resumeDraft={resumedDraft}
            showWhenCtx={showCtx}
            onSaved={() => {
              savedFinal = true
            }}
            onClose={() => {}}
          />
        )
      })
      const summaryInput = await waitFor(
        () =>
          entryContainer2.querySelector(
            'input[placeholder="Write a note..."], textarea[placeholder="Write a note..."]'
          ) as HTMLInputElement | HTMLTextAreaElement | null
      )
      await act(async () => {
        const proto =
          summaryInput instanceof HTMLTextAreaElement
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype
        const setter = Object.getOwnPropertyDescriptor(proto, 'value')!.set!
        setter.call(summaryInput, 'Completed prototype notes')
        summaryInput.dispatchEvent(new Event('input', { bubbles: true }))
        summaryInput.dispatchEvent(new Event('change', { bubbles: true }))
      })
      const saveFinalBtn = Array.from(entryContainer2.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Save'
      )!
      await act(async () => {
        saveFinalBtn.click()
      })
      await waitFor(() => (savedFinal ? true : null))
    } finally {
      act(() => entryRoot2.unmount())
      entryContainer2.remove()
    }
    expect((await new EntryRepository(db).getEntriesForDate(today)).length).toBe(1)
    expect(await new DraftRepository(db).getEntryDraftCount()).toBe(0)
    expect((await new CaptureRepository(db).getCaptureById(cap.id))?.status).toBe('filed')
  }, 15_000)

  it('renders BackupDataCard on ProfileScreen with Backup v5 export, Data Health & Snapshots actions', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(<ProfileScreen />)
      })
      await waitFor(() => (container.textContent?.includes('Backup & Data') ? true : null))
      expect(container.textContent).toContain('Full backup')
      expect(container.textContent).toContain('No full backup yet')
      expect(container.textContent).toContain('Data backup')
      expect(container.textContent).toContain('No data backup yet')
      expect(container.textContent).toContain('Health')
      expect(container.textContent).toContain('Snapshots')
      expect(container.textContent).toContain('Danger zone')
      expect(container.textContent).toContain('Delete all data')
      expect(container.textContent).not.toContain('Placeholder until phase 2')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('CameraCaptureModal mid-video flip stops old rear video track before opening selfie camera and keeps audio alive', async () => {
    const events: string[] = []
    const origPlay = HTMLMediaElement.prototype.play
    HTMLMediaElement.prototype.play = vi.fn().mockResolvedValue(undefined)

    const rearVideoTrack = { kind: 'video', stop: vi.fn(() => events.push('stop:rear-video')) }
    const rearAudioTrack = { kind: 'audio', stop: vi.fn(() => events.push('stop:rear-audio')) }
    const rearStream = {
      getTracks: () => [rearVideoTrack, rearAudioTrack],
      getVideoTracks: () => [rearVideoTrack],
      getAudioTracks: () => [rearAudioTrack],
    } as unknown as MediaStream

    const frontVideoTrack = { kind: 'video', stop: vi.fn(() => events.push('stop:front-video')) }
    const frontStream = {
      getTracks: () => [frontVideoTrack],
      getVideoTracks: () => [frontVideoTrack],
      getAudioTracks: () => [],
    } as unknown as MediaStream

    const openStreamImpl = vi.fn(async (opts: { facingMode?: 'environment' | 'user'; audio?: boolean }) => {
      events.push(`open:${opts.facingMode}:${opts.audio ? 'audio' : 'noaudio'}`)
      return opts.facingMode === 'user' ? frontStream : rearStream
    })
    const startVideoImpl = vi.fn(() => ({
      stream: rearStream,
      stop: vi.fn(async () => ({
        blob: new Blob(['v'], { type: 'video/webm' }),
        mimeType: 'video/webm',
        durationMs: 1200,
        sizeBytes: 1,
        elapsedMs: 1200,
      })),
      cancel: vi.fn(),
    }))

    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <CameraCaptureModal
            isOpen
            allows="video"
            onClose={() => {}}
            openStreamImpl={openStreamImpl}
            startVideoImpl={startVideoImpl}
          />
        )
      })
      await waitFor(() => {
        const flipBtn = container.querySelector('button[data-icon-id="camera_flip"]') as HTMLButtonElement | null
        return flipBtn && !flipBtn.disabled ? flipBtn : null
      })

      const shutterBtn = container.querySelector(
        'button[aria-label="Capture photo or hold for video"]'
      ) as HTMLButtonElement
      await act(async () => {
        shutterBtn.click()
      })
      await waitFor(() => (container.textContent?.includes('REC ') ? true : null))

      const flipBtn = container.querySelector('button[data-icon-id="camera_flip"]') as HTMLButtonElement
      await act(async () => {
        flipBtn.click()
      })
      await waitFor(() => (events.includes('open:user:noaudio') ? true : null))

      expect(events.indexOf('stop:rear-video')).toBeGreaterThan(-1)
      expect(events.indexOf('stop:rear-video')).toBeLessThan(events.indexOf('open:user:noaudio'))
      expect(rearAudioTrack.stop).not.toHaveBeenCalled()
    } finally {
      HTMLMediaElement.prototype.play = origPlay
      await act(async () => root.unmount())
      container.remove()
    }
  })
})
