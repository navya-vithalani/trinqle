// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import 'fake-indexeddb/auto'
import { db } from '../data/db'
import {
  LibraryRepository,
  SpanRepository,
  StudioRepository,
} from '../data/repositories'
import { deleteAllData } from '../data/reset'
import { loadAppSettings } from '../core/settings'
import { WordRangeSelector, type OverlapLayerItem, type RangeSelection } from '../ui/components/WordRangeSelector'
import { TaggedText } from '../ui/tagging/TaggedText'
import { TaggableTextField } from '../ui/tagging/TaggableTextField'
import { PreferencesCard } from '../ui/settings/PreferencesCard'
import { QubitSheet } from '../ui/studio/QubitSheet'
import { TrinketSheet } from '../ui/studio/TrinketSheet'
import { EntryModal } from '../ui/screens/EntryModal'

async function flushUi(ms = 40): Promise<void> {
  await act(async () => {
    await new Promise((r) => setTimeout(r, ms))
  })
}

async function waitFor<T>(fn: () => T | null | undefined | false, timeoutMs = 4000): Promise<T> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const val = fn()
    if (val) return val
    await flushUi(25)
  }
  const finalVal = fn()
  if (!finalVal) throw new Error('Timed out waiting for Phase 4 UI condition')
  return finalVal
}

describe('Phase 4 UI Flows: TaggedText, Layer Cycling, Tag Picker, Aliases, EntryModal & Settings', () => {
  beforeEach(async () => {
    await db.open()
    await deleteAllData('DELETE')
    await db.libraries.clear()
    await db.items.clear()
    await db.jars.clear()
    await db.trinkets.clear()
    await db.qubits.clear()
    await db.settings.clear()
  })

  afterEach(async () => {
    document.body.innerHTML = ''
    await deleteAllData('DELETE')
  })

  it('persists Tag Rating Display preference in PreferencesCard', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(<PreferencesCard />)
      })
      const starsRadio = await waitFor(
        () =>
          Array.from(container.querySelectorAll('button[role="radio"]')).find(
            (b) => b.textContent?.trim() === 'Stars'
          ) as HTMLButtonElement | undefined
      )
      await act(async () => {
        starsRadio.click()
      })
      await flushUi(60)
      const settings = await loadAppSettings()
      expect(settings.tagRatingDisplay).toBe('stars')
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('renders TaggedText library underlines & entry tints, hides rejected tags, and cycles overlapping tap layers', async () => {
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)

    try {
      await act(async () => {
        root.render(
          <TaggedText
            text="Rahul gave me a puff."
            spans={[
              { id: 't1', start: 0, end: 5, colorHex: 'var(--color-accent)', underline: 'wavy' },
              { id: 't2', start: 16, end: 20, colorHex: 'var(--color-warn)', underline: 'dotted', rejected: true },
            ]}
            entryTints={[{ id: 'e1', start: 0, end: 20, colorHex: 'var(--color-accent)' }]}
          />
        )
      })
      const rahulSpanEl = Array.from(container.querySelectorAll('span')).find(
        (s) => s.textContent === 'Rahul'
      )
      expect(rahulSpanEl?.style.textDecorationStyle).toBe('wavy')
      const puffSpanEl = Array.from(container.querySelectorAll('span')).find(
        (s) => s.textContent === 'puff' && s.style.textDecorationStyle === 'dotted'
      )
      expect(puffSpanEl).toBeUndefined()

      // WordRangeSelector: punctuation stripped and overlapping layers cycle on repeated tap
      let selected: RangeSelection | null = null
      const inspectedHistory: Array<{ kind: string; idx: number; total: number }> = []
      await act(async () => {
        root.render(
          <WordRangeSelector
            text="Rahul gave me a puff, later!"
            selectedRange={null}
            brackets={[{ id: 'b1', start: 0, end: 20, label: 'Meal: Puff', colorHex: 'var(--color-accent)' }]}
            tags={[
              {
                id: 'tag1',
                start: 0,
                end: 5,
                quote: 'Rahul',
                itemId: 'i1',
                itemName: 'Rahul',
                libraryId: 'l1',
                libraryName: 'People',
                colorHex: 'var(--color-danger)',
                underline: 'solid',
              },
            ]}
            onSelectRange={(r) => {
              selected = r
            }}
            onInspectLayers={(layers: OverlapLayerItem[], activeIndex: number) => {
              inspectedHistory.push({
                kind: layers[activeIndex].kind,
                idx: activeIndex,
                total: layers.length,
              })
            }}
          />
        )
      })

      const wordBtns = Array.from(container.querySelectorAll('button'))
      const btnTexts = wordBtns.map((b) => b.textContent)
      expect(btnTexts).toContain('puff')
      expect(btnTexts).not.toContain('puff,')

      const rahulBtn = wordBtns.find((b) => b.textContent === 'Rahul')!
      await act(async () => {
        rahulBtn.click()
      })
      await act(async () => {
        rahulBtn.click()
      })
      expect(inspectedHistory).toEqual([
        { kind: 'entry', idx: 0, total: 2 },
        { kind: 'tag', idx: 1, total: 2 },
      ])

      // Tapping untapped plain word "later" excludes trailing "!"
      const laterBtn = wordBtns.find((b) => b.textContent === 'later')!
      await act(async () => {
        laterBtn.click()
      })
      expect(selected).toEqual({ start: 22, end: 27, quote: 'later' })
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('TaggableTextField toggles Edit/Tag anytime, offers optional Add as alias, and EntryModal saves staged spans & span-linked EntryLink', async () => {
    const libRepo = new LibraryRepository()
    const studioRepo = new StudioRepository()
    const libPeople = await libRepo.createLibrary({ name: 'People', color: 'coral', underline: 'solid', autoTag: true })
    const rahul = await libRepo.createItem(libPeople.id, 'Rahul')
    const jar = await studioRepo.createJar({ title: 'Daily', color: 'sage', icon: 'Sun', validFrom: '2026-12-01' })
    const trMain = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Moment',
      repeats: true,
      label: { mode: 'text' },
      validFrom: '2026-12-01',
    })
    const trMeal = await studioRepo.createTrinket({
      jarId: jar.id,
      title: 'Meal',
      repeats: true,
      label: { mode: 'none' },
      validFrom: '2026-12-01',
    })
    const qNotes = await studioRepo.createQubit({
      trinketId: trMain.id,
      kind: 'text',
      title: 'Notes',
      level: 'core',
      validFrom: '2026-12-01',
    })

    // Studio defaults verification: QubitSheet & TrinketSheet Advanced settings toggles
    const studioBox = document.createElement('div')
    document.body.appendChild(studioBox)
    const studioRoot = createRoot(studioBox)
    try {
      await act(async () => {
        studioRoot.render(
          <>
            <QubitSheet
              isOpen
              qubit={qNotes}
              originalQubit={qNotes}
              meaningConflictReason={null}
              trinket={trMain}
              sameTrinketQubits={[qNotes]}
              libraries={[libPeople]}
              itemsByLibrary={{ [libPeople.id]: [rahul] }}
              cycleModuleEnabled={false}
              onOpenLibraryManager={() => {}}
              onCreateLibrary={async () => null}
              onChange={() => {}}
              onRetire={() => {}}
              onClose={() => {}}
            />
            <TrinketSheet
              isOpen
              trinket={trMain}
              jars={[jar]}
              allTrinkets={[trMain, trMeal]}
              libraries={[libPeople]}
              itemsByLibrary={{ [libPeople.id]: [rahul] }}
              pinnedCountOtherThanCurrent={0}
              cycleModuleEnabled={false}
              onChange={() => {}}
              onRetire={() => {}}
              onClose={() => {}}
            />
          </>
        )
      })
      const advBtns = Array.from(studioBox.querySelectorAll('button')).filter(
        (b) => b.textContent?.trim() === 'Advanced settings'
      )
      await act(async () => {
        advBtns.forEach((b) => b.click())
      })
      expect(studioBox.textContent).toContain('Allow tagging & auto-tagging')
      expect(studioBox.textContent).toContain('Allow tagging & auto-tagging on entry labels')
    } finally {
      act(() => studioRoot.unmount())
      studioBox.remove()
    }

    // Standalone TaggableTextField alias opt-in test
    const tfBox = document.createElement('div')
    document.body.appendChild(tfBox)
    const tfRoot = createRoot(tfBox)
    try {
      let tfSpans: Array<{ id: string; start: number; end: number; quote: string; itemId: string }> = []
      await act(async () => {
        tfRoot.render(
          <TaggableTextField
            text="Met Gogo outside"
            onChangeText={() => {}}
            spans={tfSpans}
            onChangeSpans={(next) => {
              tfSpans = next
            }}
            libraries={[libPeople]}
            items={[rahul]}
            date="2026-12-10"
          />
        )
      })

      const gogoBtn = await waitFor(
        () => Array.from(tfBox.querySelectorAll('button')).find((b) => b.textContent === 'Gogo')
      )
      await act(async () => {
        gogoBtn.click()
      })
      const markBtn = await waitFor(
        () => Array.from(tfBox.querySelectorAll('button')).find((b) => b.textContent?.includes('Mark as tag'))
      )
      await act(async () => {
        markBtn.click()
      })
      const rahulPickBtn = await waitFor(
        () => Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.includes('Rahul'))
      )
      await act(async () => {
        rahulPickBtn.click()
      })
      const aliasLabel = await waitFor(
        () => Array.from(document.body.querySelectorAll('label')).find((l) => l.textContent?.includes('Add “Gogo” as alias'))
      )
      const aliasCheckbox = aliasLabel.querySelector('input[type="checkbox"]') as HTMLInputElement
      expect(aliasCheckbox.checked).toBe(false)
      await act(async () => {
        aliasCheckbox.click()
      })
      const saveTagBtn = Array.from(document.body.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Save tag'
      )!
      await act(async () => {
        saveTagBtn.click()
      })
      await flushUi(50)

      const updatedRahul = await db.items.get(rahul.id)
      expect(updatedRahul?.aliases).toContain('Gogo')
      expect(tfSpans).toHaveLength(1)
    } finally {
      act(() => tfRoot.unmount())
      tfBox.remove()
    }

    // EntryModal: Make Entry on text + Save auto-tags & persists text-span EntryLink
    const entryBox = document.createElement('div')
    document.body.appendChild(entryBox)
    const entryRoot = createRoot(entryBox)
    const onSaved = vi.fn()
    try {
      await act(async () => {
        entryRoot.render(
          <EntryModal
            isOpen
            date="2026-12-10"
            trinketId={trMain.id}
            showWhenCtx={{ date: '2026-12-10' }}
            onClose={() => {}}
            onSaved={onSaved}
          />
        )
      })
      const inputs = await waitFor(() => {
        const list = entryBox.querySelectorAll('input[type="text"]')
        return list.length >= 1 ? list : null
      })
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
      const ta = entryBox.querySelector('textarea') as HTMLTextAreaElement
      const taSetter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!
      await act(async () => {
        setter.call(inputs[0], 'Evening walk')
        inputs[0].dispatchEvent(new Event('input', { bubbles: true }))
        taSetter.call(ta, 'Met Rahul and had snack')
        ta.dispatchEvent(new Event('input', { bubbles: true }))
      })
      await flushUi(40)

      // Toggle the notes field into Tag mode
      const tagButtons = Array.from(entryBox.querySelectorAll('button')).filter(
        (b) => b.textContent?.trim() === 'Tag'
      )
      await act(async () => {
        tagButtons[tagButtons.length - 1].click()
      })
      const snackWord = await waitFor(
        () => Array.from(entryBox.querySelectorAll('button')).find((b) => b.textContent === 'snack')
      )
      await act(async () => {
        snackWord.click()
      })
      const makeEntryBtn = await waitFor(
        () => Array.from(entryBox.querySelectorAll('button')).find((b) => b.textContent?.includes('Make entry'))
      )
      await act(async () => {
        makeEntryBtn.click()
      })
      const openStackedBtn = await waitFor(
        () => Array.from(document.body.querySelectorAll('button')).find((b) => b.textContent?.startsWith('Open '))
      )
      await act(async () => {
        openStackedBtn.click()
      })
      await flushUi(80)

      // Opening the stacked EntryModal must NOT auto-create any entry before clicking Save
      expect(await db.entries.count()).toBe(0)

      const nestedSaveBtn = await waitFor(() => {
        const btns = Array.from(entryBox.querySelectorAll('button')).filter(
          (b) => b.textContent?.trim() === 'Save'
        )
        return btns.length >= 2 ? btns[btns.length - 1] : null
      })
      await act(async () => {
        nestedSaveBtn.click()
      })
      await flushUi(100)

      const saveBtn = Array.from(entryBox.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Save'
      )!
      await act(async () => {
        saveBtn.click()
      })
      await waitFor(() => onSaved.mock.calls.some((c: unknown[]) => c[0] === 'Entry saved'))

      const spans = await new SpanRepository().getSpansForDate('2026-12-10')
      expect(spans.some((s) => s.quote === 'Rahul' && s.itemId === rahul.id)).toBe(true)
      const entryLinks = await db.entryLinks.toArray()
      expect(entryLinks.some((l) => Boolean(l.range) && l.quote === 'snack')).toBe(true)
    } finally {
      act(() => entryRoot.unmount())
      entryBox.remove()
    }
  }, 15_000)
})
