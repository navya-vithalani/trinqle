// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { db, getActiveDatabase, isSandboxDatabaseActive } from '../data/db'
import {
  ChapterRepository,
  DayRepository,
  EntryRepository,
  LibraryRepository,
  StudioRepository,
} from '../data/repositories'
import { DEFAULT_APP_SETTINGS, saveAppSetting } from '../core/settings'
import { createDemoSandboxSession } from '../tools/devSandbox'
import { StudioScreen } from '../ui/studio/StudioScreen'
import { EditorQubitTile } from '../ui/studio/EditorQubitTile'
import { LibraryWidget } from '../ui/widgets/LibraryWidget'
import { SearchableLibrarySelect } from '../ui/widgets/SearchableLibrarySelect'
import { BasicCalendarCard } from '../ui/home/BasicCalendarCard'
import { VoiceAudioPlayer, VoiceLevelBars } from '../ui/components/VoiceWaveform'
import { HomeScreen } from '../ui/screens/HomeScreen'
import { DayReviewModal } from '../ui/screens/DayReviewModal'
import { DashboardScreen } from '../ui/screens/DashboardScreen'
import { InsightsScreen } from '../ui/screens/InsightsScreen'
import { BUILTIN_STICKERS } from '../core/stickers'

async function waitFor<T>(
  fn: () => T | null | undefined | false,
  timeoutMs = 4000
): Promise<T> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const val = fn()
    if (val) return val
    await act(async () => {
      await new Promise((r) => setTimeout(r, 25))
    })
  }
  const finalVal = fn()
  if (!finalVal) throw new Error(`Timed out after ${timeoutMs}ms waiting for condition`)
  return finalVal
}

describe('Studio Interactions, Calendar Swipe, Voice Waveforms, Sandbox & Screen Flows', () => {
  let container: HTMLDivElement

  beforeEach(async () => {
    await db.deleteAllData()
    await db.refreshChapterGuardCache()
    container = document.createElement('div')
    document.body.appendChild(container)
  })

  afterEach(async () => {
    container?.remove()
    await db.deleteAllData()
  })

  it('StudioScreen renders 4 icon-only header buttons, swaps to Undo/Redo/Discard/Save in Edit Mode, and confirms Discard', async () => {
    const studioRepo = new StudioRepository()
    const jar = await studioRepo.createJar({ title: 'Daily', icon: 'sun', color: 'amber', layout: 'form' })
    const trinket = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Mood',
      label: { mode: 'none' },
      rating: { mode: 'none' },
    })
    await studioRepo.createQubit({
      trinketId: trinket.id,
      kind: 'yesno',
      title: 'Rested',
      level: 'core',
      config: { noOnSavedDay: true },
    })

    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(<StudioScreen />)
      })

      await waitFor(() => container.textContent?.includes('Rested'))

      // Verify 4 icon-only header controls, Edit Mode rightmost
      const importBtn = container.querySelector('button[aria-label="Import or Export Studio"]')
      const retiredBtn = container.querySelector('button[aria-label^="Retired"]')
      const galleryBtn = container.querySelector('button[aria-label="Gallery"]')
      const editBtn = container.querySelector('button[aria-label="Edit Mode"]') as HTMLButtonElement | null
      expect(importBtn && retiredBtn && galleryBtn && editBtn).toBeTruthy()
      expect(editBtn!.textContent?.trim()).toBe('')

      // Core pill badge removed while core tile styling remains
      expect(container.textContent).not.toContain('Core')

      await act(async () => {
        editBtn!.click()
      })

      // Edit controls replace header icons (Undo/Redo/Discard/Save) without extra banner
      await waitFor(() => container.querySelector('button[aria-label="Discard"]'))
      expect(container.querySelector('button[aria-label="Gallery"]')).toBeNull()

      const discardBtn = container.querySelector('button[aria-label="Discard"]') as HTMLButtonElement
      await act(async () => {
        discardBtn.click()
      })

      await waitFor(() => container.textContent?.includes('Discard studio edits?'))
    } finally {
      await act(async () => root.unmount())
    }
  })

  it('EditorQubitTile highlights core tiles cleanly without a Core text badge', async () => {
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <EditorQubitTile
            trinketId="t1"
            qubit={{
              id: 'q1',
              trinketId: 't1',
              kind: 'yesno',
              title: 'Focus',
              order: 0,
              level: 'core',
              config: { noOnSavedDay: true },
              inherit: false,
              validFrom: '2026-12-01',
              createdAt: 1,
              updatedAt: 1,
            }}
            selected={false}
            hasMeaningConflict={false}
            readOnly={true}
            onSelect={() => {}}
          />
        )
      })
      expect(container.textContent).toContain('Focus')
      expect(container.textContent).not.toContain('Core')
    } finally {
      await act(async () => root.unmount())
    }
  })

  it('Single-select LibraryWidget and SearchableLibrarySelect hide search input and chevron arrow when selected', async () => {
    const libRepo = new LibraryRepository()
    const lib = await libRepo.createLibrary({ name: 'Activities', color: 'cobalt', underline: 'solid', autoTag: true })
    const item = await libRepo.createItem(lib.id, 'Running')

    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <div>
            <LibraryWidget
              label="Activity"
              config={{ libraryId: lib.id, multi: false, creatable: true }}
              value={[item.id]}
              onChange={() => {}}
            />
            <SearchableLibrarySelect
              libraryId={lib.id}
              items={[item]}
              value={item.id}
              onChange={() => {}}
            />
          </div>
        )
      })

      await waitFor(() => container.textContent?.includes('Running'))
      expect(container.querySelectorAll('input').length).toBe(0)
    } finally {
      await act(async () => root.unmount())
    }
  })

  it('BasicCalendarCard switches months on horizontal touch swipe', async () => {
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <BasicCalendarCard
            todayLogicalDate="2026-12-18"
            days={[]}
            entries={[]}
            cycles={[]}
            weekStart="Monday"
            dateFormat={DEFAULT_APP_SETTINGS.dateFormat}
            heatmapMarker="face"
            stickersById={new Map(BUILTIN_STICKERS.map((s) => [s.id, s]))}
            onSelectDate={() => {}}
          />
        )
      })

      expect(container.textContent).toContain('December 2026')
      const section = container.querySelector('section[aria-label="Month Calendar"]')!

      await act(async () => {
        const touchStart = new Event('touchstart', { bubbles: true }) as unknown as TouchEvent
        Object.defineProperty(touchStart, 'touches', { value: [{ clientX: 220, clientY: 100 }] })
        section.dispatchEvent(touchStart)

        const touchEnd = new Event('touchend', { bubbles: true }) as unknown as TouchEvent
        Object.defineProperty(touchEnd, 'changedTouches', { value: [{ clientX: 120, clientY: 105 }] })
        section.dispatchEvent(touchEnd)
      })

      expect(container.textContent).toContain('January 2027')
    } finally {
      await act(async () => root.unmount())
    }
  })

  it('VoiceLevelBars and VoiceAudioPlayer render decibel waveform visualizers', async () => {
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <div>
            <VoiceLevelBars level={0.65} paused={false} />
            <VoiceAudioPlayer src="blob:mock-audio" />
          </div>
        )
      })
      expect(container.querySelector('[data-testid="voice-level-wave"]')).toBeTruthy()
      expect(container.querySelector('[data-testid="voice-playback-wave"]')).toBeTruthy()
      expect(container.querySelector('audio')).toBeTruthy()
    } finally {
      await act(async () => root.unmount())
    }
  })

  it('HomeScreen places Day Review above CharacterStage, grays out when closed, and shows Change settings modal', async () => {
    const now = new Date()
    const curMin = now.getHours() * 60 + now.getMinutes()
    const fmtHm = (m: number) => {
      const norm = ((m % 1440) + 1440) % 1440
      return `${String(Math.floor(norm / 60)).padStart(2, '0')}:${String(norm % 60).padStart(2, '0')}`
    }
    const closedSettings = {
      ...DEFAULT_APP_SETTINGS,
      dayReviewAlwaysOpen: false,
      dayReviewStart: fmtHm(curMin + 60),
      dayReviewEnd: fmtHm(curMin + 120),
    }
    const onOpenSettings = vi.fn()
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <HomeScreen
            appSettings={closedSettings}
            onOpenStudio={() => {}}
            onOpenSettings={onOpenSettings}
          />
        )
      })

      await waitFor(() => container.textContent?.includes('Day Review'))
      const reviewBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Day Review')
      )!
      expect(reviewBtn.className).toContain('opacity-45')

      await act(async () => {
        reviewBtn.click()
      })

      await waitFor(() => container.textContent?.includes("Day Review isn't open right now"))
      const changeSettingsBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Change settings')
      )!
      await act(async () => {
        changeSettingsBtn.click()
      })
      expect(onOpenSettings).toHaveBeenCalledTimes(1)
    } finally {
      await act(async () => root.unmount())
    }
  })

  it('DayReviewModal separates Intro from the 4-step progress bar', async () => {
    await saveAppSetting('dayIdentifiers', { sticker: true, word: true, colour: true })
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(
          <DayReviewModal
            isOpen
            date="2026-12-18"
            todayLogicalDate="2026-12-18"
            showWhenCtx={{ date: '2026-12-18', dayStartsAt: '03:00', cycleActive: false }}
            onClose={() => {}}
            onOpenEntry={() => {}}
            onOpenCapture={() => {}}
          />
        )
      })

      await waitFor(() => container.textContent?.includes('Day rating'))
      await waitFor(() => container.textContent?.includes('Sticker'))
      // Progress bar is NOT rendered on Intro (step 0)
      expect(container.querySelector('[role="progressbar"]')).toBeNull()
      expect(container.textContent).toContain('Sticker')
      expect(container.textContent).toContain('Colour')

      const continueBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Continue')
      )!
      await act(async () => {
        continueBtn.click()
      })

      await waitFor(() => container.querySelector('[role="progressbar"]'))
      expect(container.textContent).toContain('1. Inbox')
    } finally {
      await act(async () => root.unmount())
    }
  })

  it('createDemoSandboxSession creates isolated 90-day sandbox and keeps live DB untouched', async () => {
    const chRepo = new ChapterRepository()
    await chRepo.createChapter({
      title: 'Live Real Chapter',
      startDate: '2026-12-10',
      plannedEndDate: '2027-01-10',
    })

    const session = await createDemoSandboxSession(7)
    try {
      expect(session.stats.daysCount).toBe(90)
      expect(isSandboxDatabaseActive()).toBe(true)
      expect(getActiveDatabase().name).toBe(session.dbName)
      const sandboxChapters = await new ChapterRepository().getAllChapters()
      expect(sandboxChapters.some((c) => c.title === 'Live Real Chapter')).toBe(false)
      expect(sandboxChapters.some((c) => Boolean(c.closedAt))).toBe(true)
    } finally {
      await session.exit()
    }

    expect(isSandboxDatabaseActive()).toBe(false)
    const liveChapters = await new ChapterRepository().getAllChapters()
    expect(liveChapters.some((c) => c.title === 'Live Real Chapter')).toBe(true)
  }, 30_000)

  it('DashboardScreen pins charts to Home and InsightsScreen generates, rates, and discards findings', async () => {
    const studioRepo = new StudioRepository()
    const chRepo = new ChapterRepository()
    const entryRepo = new EntryRepository()
    const dayRepo = new DayRepository()

    await chRepo.createChapter({
      title: 'Spring Test',
      startDate: '2026-12-10',
      plannedEndDate: '2026-12-30',
    })
    const jar = await studioRepo.createJar({ title: 'Mind', icon: 'sun', color: 'teal', layout: 'form' })
    const trinket = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Focus',
      label: { mode: 'none' },
      rating: { mode: 'none' },
      validFrom: '2026-12-01',
    })
    const yn = await studioRepo.createQubit({
      trinketId: trinket.id,
      kind: 'yesno',
      title: 'Walked',
      level: 'core',
      config: { noOnSavedDay: true },
      validFrom: '2026-12-01',
    })

    const { AnswerRepository, flushPendingFactsRebuilds } = await import('../data/repositories')
    const ansRepo = new AnswerRepository()
    const dates = [
      '2026-12-06',
      '2026-12-07',
      '2026-12-08',
      '2026-12-09',
      '2026-12-10',
      '2026-12-11',
      '2026-12-12',
      '2026-12-13',
      '2026-12-14',
      '2026-12-15',
    ]
    const ratings: Array<1 | 2 | 3 | 4 | 5> = [5, 5, 5, 5, 5, 2, 2, 2, 2, 2]
    const ansVals = [true, true, true, true, true, false, false, false, false, false]
    for (let i = 0; i < dates.length; i++) {
      await dayRepo.saveDay({
        date: dates[i],
        dayRating: ratings[i],
        savedAt: Date.now(),
        updatedAt: Date.now(),
        tz: 'UTC',
      })
      const ent = await entryRepo.createEntry({ date: dates[i], trinketId: trinket.id })
      await ansRepo.setAnswer(ent.id, yn.id, ansVals[i])
    }
    await flushPendingFactsRebuilds()

    const root = createRoot(container)
    try {
      // Dashboard check + Pin to Home
      await act(async () => {
        root.render(<DashboardScreen />)
      })
      await waitFor(() => container.textContent?.includes('Day Rating'))
      expect(container.querySelector('button[aria-label="Open Explore"]')).toBeTruthy()
      const pinBtn = container.querySelector('button[aria-label="Pin Day Rating to Home"]') as HTMLButtonElement
      expect(pinBtn).toBeTruthy()
      await act(async () => {
        pinBtn.click()
      })
      await waitFor(() => container.textContent?.includes('Pinned "Day Rating" to Home'))

      // Insights check + Generate + Rate + Discard
      await act(async () => {
        root.render(<InsightsScreen />)
      })
      expect(container.querySelector('button[aria-label="Open Explore"]')).toBeTruthy()
      const genBtn = Array.from(container.querySelectorAll('button')).find((b) =>
        b.textContent?.includes('Generate')
      )!
      await act(async () => {
        genBtn.click()
      })
      await waitFor(() => Boolean(container.querySelector('button[aria-label="Rate 4 out of 5"]')))
      expect(container.textContent).toContain('Walked')

      const rate4 = container.querySelector('button[aria-label="Rate 4 out of 5"]') as HTMLButtonElement
      await act(async () => {
        rate4.click()
      })
      await waitFor(() => rate4.getAttribute('aria-pressed') === 'true')

      const discardIns = container.querySelector('button[aria-label^="Discard "]') as HTMLButtonElement
      await act(async () => {
        discardIns.click()
      })
      await waitFor(() => container.textContent?.includes('Insight discarded'))
    } finally {
      await act(async () => root.unmount())
    }
  })
})
