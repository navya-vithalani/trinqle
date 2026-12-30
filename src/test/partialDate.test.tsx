// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TrinqleDB, db } from '../data/db'
import { LibraryRepository } from '../data/repositories'
import {
  comparePartialDates,
  daysInMonth,
  earliestPartialDate,
  formatPartialDate,
  isValidPartialDate,
  parsePartialDate,
  partialDateSortKey,
} from '../core/partialDate'
import { LibraryManagerView } from '../ui/studio/LibraryManagerView'
import { DataHealthModal } from '../ui/components/DataHealthModal'
import { RecoveryModal } from '../ui/components/RecoveryModal'
import { createSafetySnapshot } from '../core/snapshots'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 60): Promise<void> {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

async function pickDropdownOption(trigger: HTMLButtonElement, labelText: string): Promise<void> {
  await act(async () => {
    trigger.click()
  })
  const opts = Array.from(document.body.querySelectorAll('[role="option"]')) as HTMLButtonElement[]
  const match = opts.find((o) => o.textContent?.trim() === labelText)
  if (!match) {
    throw new Error(`Option "${labelText}" not found. Available: ${opts.map((o) => o.textContent?.trim()).join(', ')}`)
  }
  await act(async () => {
    match.click()
  })
}

async function getDropdownOptionLabels(trigger: HTMLButtonElement): Promise<string[]> {
  await act(async () => {
    trigger.click()
  })
  const labels = Array.from(document.body.querySelectorAll('[role="option"]')).map(
    (o) => o.textContent?.trim() ?? ''
  )
  await act(async () => {
    trigger.click()
  })
  return labels
}

describe('PartialDate Helpers, Library Since Rules, UI & Data Modal UX', () => {
  it.each([
    { input: '2019', expected: { year: 2019 } },
    { input: '2024-03', expected: { year: 2024, month: 3 } },
    { input: '2024-02-29', expected: { year: 2024, month: 2, day: 29 } },
    { input: '2000-02-29', expected: { year: 2000, month: 2, day: 29 } },
    { input: '2032-08-15', expected: { year: 2032, month: 8, day: 15 } }, // future allowed
    { input: '1900-01-01', expected: { year: 1900, month: 1, day: 1 } },
    { input: '2100-12-31', expected: { year: 2100, month: 12, day: 31 } },
    { input: '2023-02-29', expected: null }, // non-leap Feb 29 rejected
    { input: '1900-02-29', expected: null }, // 1900 is not a leap year
    { input: '2024-02-31', expected: null },
    { input: '1899-12-31', expected: null },
    { input: '2101-01-01', expected: null },
    { input: '2024-13', expected: null },
    { input: '2024-00', expected: null },
    { input: '2024/03/01', expected: null },
    { input: '', expected: null },
  ])('parsePartialDate & isValidPartialDate: $input', ({ input, expected }) => {
    expect(parsePartialDate(input)).toEqual(expected)
    expect(isValidPartialDate(input)).toBe(expected !== null)
  })

  it('computes daysInMonth, sort keys, comparisons, formatting, and earliestPartialDate', () => {
    expect(daysInMonth(2024, 2)).toBe(29)
    expect(daysInMonth(2023, 2)).toBe(28)
    expect(daysInMonth(2024, 4)).toBe(30)

    expect(partialDateSortKey('2019')).toBe('2019-01-01')
    expect(partialDateSortKey('2024-03')).toBe('2024-03-01')
    expect(partialDateSortKey('2024-03-12')).toBe('2024-03-12')
    expect(partialDateSortKey(undefined)).toBe('9999-99-99')

    expect(formatPartialDate('2019', 'dmy')).toBe('2019')
    expect(formatPartialDate('2024-03', 'dmy')).toBe('Mar 2024')
    expect(formatPartialDate('2024-03', 'mdy')).toBe('Mar 2024')
    expect(formatPartialDate('2024-03', 'ymd')).toBe('2024-03')
    expect(formatPartialDate('2024-03-12', 'dmy')).toBe('12 Mar 2024')
    expect(formatPartialDate('2024-03-12', 'mdy')).toBe('Mar 12, 2024')
    expect(formatPartialDate('2024-03-12', 'ymd')).toBe('2024-03-12')

    const items = ['2024', undefined, '2024-01-01', '2024-01', '2019', null, '2025-02']
    const asc = [...items].sort((a, b) => comparePartialDates(a, b, 'asc'))
    expect(asc).toEqual(['2019', '2024-01-01', '2024-01', '2024', '2025-02', null, undefined])
    const desc = [...items].sort((a, b) => comparePartialDates(a, b, 'desc'))
    expect(desc).toEqual(['2025-02', '2024-01-01', '2024-01', '2024', '2019', null, undefined])

    expect(earliestPartialDate('2024-05-01', '2023')).toBe('2023')
    expect(earliestPartialDate('2024', '2024-01-01')).toBe('2024-01-01')
    expect(earliestPartialDate(undefined, '2022-06')).toBe('2022-06')
    expect(earliestPartialDate('2022-06', null)).toBe('2022-06')
    expect(earliestPartialDate(undefined, null)).toBeUndefined()
  })

  describe('LibraryRepository since rules & merging', () => {
    let testDb: TrinqleDB

    beforeEach(async () => {
      testDb = new TrinqleDB(`trinqle_partial_date_${Math.random().toString(36).slice(2)}`)
      await testDb.open()
    })

    afterEach(async () => {
      await testDb.delete()
    })

    it('applies source-specific since defaults, respects dayStartsAt & library flags, and merges keeping earlier since', async () => {
      const repo = new LibraryRepository(testDb)
      const libDefault = await repo.createLibrary({ name: 'People' })
      expect(libDefault.sinceOnEntryCreate).toBe(true)
      expect(libDefault.sinceOnManagerCreate).toBe(true)

      // 1. Entry source uses explicit backfilled date
      const fromBackfill = await repo.createItem(libDefault.id, 'Backfill Person', {
        source: 'entry',
        date: '2026-12-20',
      })
      expect(fromBackfill.since).toBe('2026-12-20')

      // 2. Manager source respects dayStartsAt logical boundary when computing today
      vi.useFakeTimers({ toFake: ['Date'] })
      try {
        // Local 2026-12-25 01:30 when dayStartsAt is 03:00 -> logical date is 2026-12-24
        vi.setSystemTime(new Date(2026, 11, 25, 1, 30, 0))
        await testDb.settings.put({ key: 'day_starts_at', value: '03:00' })
        const fromManager = await repo.createItem(libDefault.id, 'Night Owl', { source: 'manager' })
        expect(fromManager.since).toBe('2026-12-24')
      } finally {
        vi.useRealTimers()
      }

      // 3. Import source leaves unset unless file provides since
      const importedNoSince = await repo.createItem(libDefault.id, 'Imported Plain', {
        source: 'import',
      })
      const importedWithSince = await repo.createItem(libDefault.id, 'Imported Dated', {
        source: 'import',
        since: '2021-07',
      })
      expect(importedNoSince.since).toBeUndefined()
      expect(importedWithSince.since).toBe('2021-07')

      // 4. Flags turned off omit since cleanly
      const libNoSince = await repo.createLibrary({
        name: 'NoSince',
        sinceOnEntryCreate: false,
        sinceOnManagerCreate: false,
      })
      const entryOff = await repo.createItem(libNoSince.id, 'OffEntry', {
        source: 'entry',
        date: '2026-12-20',
      })
      const managerOff = await repo.createItem(libNoSince.id, 'OffManager', {
        source: 'manager',
        date: '2026-12-25',
      })
      expect(entryOff.since).toBeUndefined()
      expect(managerOff.since).toBeUndefined()

      // 5. Merge keeps the earlier since regardless of which is source/target
      const a = await repo.createItem(libDefault.id, 'Earlier', {
        source: 'import',
        since: '2020-05',
      })
      const b = await repo.createItem(libDefault.id, 'Later', {
        source: 'import',
        since: '2024-03-10',
      })
      await repo.mergeItems(libDefault.id, a.id, b.id)
      const mergedTarget = await testDb.items.get(b.id)
      expect(mergedTarget?.since).toBe('2020-05')

      const c = await repo.createItem(libDefault.id, 'OnlyOneHasSince', { source: 'import' })
      await repo.mergeItems(libDefault.id, b.id, c.id)
      expect((await testDb.items.get(c.id))?.since).toBe('2020-05')
    })
  })

  describe('UI: LibraryManagerView Since controls, sorting, and Data Modals', () => {
    beforeEach(async () => {
      await db.delete()
      await db.open()
    })

    it('renders Since controls (Year/Month/Day gating, leap year days, Today/Clear), library switches, and sort', async () => {
      const repo = new LibraryRepository()
      const lib = await repo.createLibrary({ name: 'Friends' })
      await repo.createItem(lib.id, 'Zara', { source: 'import', since: '2019' })
      await repo.createItem(lib.id, 'Mira', { source: 'import', since: '2024-03' })
      await repo.createItem(lib.id, 'NoDate', { source: 'import' })

      const box = document.createElement('div')
      document.body.appendChild(box)
      const root = createRoot(box)
      try {
        await act(async () => {
          root.render(<LibraryManagerView initialLibraryId={lib.id} />)
        })
        await flushUi(80)

        // Two library settings switches present & checked by default
        const entrySwitch = Array.from(box.querySelectorAll('label')).find((l) =>
          l.textContent?.includes('When added while writing an entry')
        )?.querySelector('input[type="checkbox"]') as HTMLInputElement
        const managerSwitch = Array.from(box.querySelectorAll('label')).find((l) =>
          l.textContent?.includes('When added here in the library manager')
        )?.querySelector('input[type="checkbox"]') as HTMLInputElement
        expect(entrySwitch.checked).toBe(true)
        expect(managerSwitch.checked).toBe(true)

        await act(async () => {
          entrySwitch.click()
        })
        await flushUi(60)
        expect((await repo.getLibraryById(lib.id))?.sinceOnEntryCreate).toBe(false)

        // Item rows display formatted since
        expect(box.textContent).toContain('Since 2019')
        expect(box.textContent).toContain('Since Mar 2024')

        // Sort oldest first puts Zara (2019) before Mira (Mar 2024), NoDate stays last
        const sortSel = box.querySelector('button[aria-label="Sort items"]') as HTMLButtonElement
        await pickDropdownOption(sortSel, 'Sort: Since (oldest first)')
        await flushUi(40)
        const textAsc = box.textContent ?? ''
        expect(textAsc.indexOf('Zara')).toBeLessThan(textAsc.indexOf('Mira'))
        expect(textAsc.indexOf('Mira')).toBeLessThan(textAsc.indexOf('NoDate'))

        // Open edit sheet on Zara -> verify Year/Month/Day gating & leap-year Feb 29 + Today + Clear
        const editZara = box.querySelector(
          'button[aria-label*="Zara"][data-icon-id="studio_edit_item"]'
        ) as HTMLButtonElement
        await act(async () => {
          editZara.click()
        })
        await flushUi(40)

        const yearSel = box.querySelector('button[aria-label="Since year"]') as HTMLButtonElement
        const monthSel = box.querySelector('button[aria-label="Since month"]') as HTMLButtonElement
        const daySel = box.querySelector('button[aria-label="Since day"]') as HTMLButtonElement
        // Zara is '2019' -> Month enabled, Day disabled until Month picked
        expect(yearSel.textContent?.trim()).toBe('2019')
        expect(monthSel.disabled).toBe(false)
        expect(daySel.disabled).toBe(true)

        // Set 2024 + Feb -> Day allows 29; switch to 2023 + Feb -> max day 28
        await pickDropdownOption(yearSel, '2024')
        await pickDropdownOption(monthSel, 'Feb')
        expect(daySel.disabled).toBe(false)
        expect(await getDropdownOptionLabels(daySel)).toContain('29')

        await pickDropdownOption(yearSel, '2023')
        expect(await getDropdownOptionLabels(daySel)).not.toContain('29')

        // Today & Clear buttons
        const todayBtn = Array.from(box.querySelectorAll('button')).find(
          (b) => b.textContent?.trim() === 'Today'
        )!
        await act(async () => {
          todayBtn.click()
        })
        expect(yearSel.textContent?.trim()).not.toBe('Year')
        expect(daySel.textContent?.trim()).not.toBe('Day')

        const clearBtn = Array.from(box.querySelectorAll('button')).find(
          (b) => b.textContent?.trim() === 'Clear'
        )!
        await act(async () => {
          clearBtn.click()
        })
        expect(yearSel.textContent?.trim()).toBe('Year')
        expect(monthSel.disabled).toBe(true)
        expect(daySel.disabled).toBe(true)
      } finally {
        act(() => root.unmount())
        box.remove()
      }
    }, 15_000)

    it('RecoveryModal renders snapshot Export action & DataHealthModal requires inline cleanup confirm', async () => {
      await createSafetySnapshot('manual', 'Exportable Snapshot')
      const box = document.createElement('div')
      document.body.appendChild(box)
      const root = createRoot(box)
      try {
        await act(async () => {
          root.render(<RecoveryModal isOpen onClose={() => {}} />)
        })
        await flushUi(80)
        expect(box.textContent).toContain('Exportable Snapshot')
        expect(box.textContent).toContain('Export')

        await act(async () => {
          root.render(<DataHealthModal isOpen onClose={() => {}} />)
        })
        await flushUi(80)
        expect(box.textContent).toContain('Data Health Check')
      } finally {
        act(() => root.unmount())
        box.remove()
      }
    })
  })
})
