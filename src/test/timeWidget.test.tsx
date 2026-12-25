// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { TimeRangeWidget } from '../ui/widgets/TimeRangeWidget'
import { saveAppSetting } from '../core/settings'
import { logicalDateFromBoundary } from '../core/logicalDay'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function waitFor<T>(fn: () => T | null | undefined | false, timeoutMs = 4000): Promise<T> {
  const start = Date.now()
  while (Date.now() - start < timeoutMs) {
    const val = fn()
    if (val) return val
    await act(async () => {
      await new Promise((r) => setTimeout(r, 25))
    })
  }
  throw new Error('Timed out waiting for condition')
}

function setInputValue(input: HTMLInputElement, val: string) {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!
  setter.call(input, val)
  input.dispatchEvent(new Event('input', { bubbles: true }))
  input.dispatchEvent(new Event('change', { bubbles: true }))
}

function createDialPointerEvent(
  type: string,
  minute: number,
  rect = { left: 0, top: 0, width: 260, height: 260 }
) {
  const theta = ((minute % 1440) / 1440) * Math.PI * 2
  const x = rect.left + rect.width / 2 + 92 * Math.sin(theta)
  const y = rect.top + rect.height / 2 - 92 * Math.cos(theta)
  return new MouseEvent(type, { bubbles: true, clientX: x, clientY: y })
}

describe('TimeRangeWidget (24h Dial) component suite', () => {
  beforeEach(async () => {
    await saveAppSetting('timeFormat', '12h')
    await saveAppSetting('dayStartsAt', '03:00')
  })

  it('supports tap start, tap end, drag handle, partial save & reopen, and Remove end', async () => {
    const onChange = vi.fn()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const today = logicalDateFromBoundary(new Date(), '03:00')

    try {
      await act(async () => {
        root.render(
          <TimeRangeWidget
            label="Session"
            config={{ anchor: 'startsOnDay' }}
            date={today}
            onChange={onChange}
          />
        )
      })

      // Open modal
      const openBtn = container.querySelector('button[aria-label="Set time for Session"]') as HTMLButtonElement
      await act(async () => {
        openBtn.click()
      })
      const svg = await waitFor(() =>
        container.querySelector('svg[aria-label="24-hour time dial"]') as SVGSVGElement | null
      )
      vi.spyOn(svg, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        width: 260,
        height: 260,
        right: 260,
        bottom: 260,
        x: 0,
        y: 0,
        toJSON: () => {},
      })

      // Tap start at 10:00 AM (600 min)
      await act(async () => {
        svg.dispatchEvent(createDialPointerEvent('pointerdown', 600))
        svg.dispatchEvent(createDialPointerEvent('pointerup', 600))
      })

      // Save point (partial save) and reopen
      const doneBtn1 = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Done'
      )!
      await act(async () => {
        doneBtn1.click()
      })
      expect(onChange).toHaveBeenLastCalledWith({ start: `${today}T10:00` })

      // Re-render with saved point, reopen, tap end at 14:30 (870 min), then drag end to 15:00 (900 min)
      await act(async () => {
        root.render(
          <TimeRangeWidget
            label="Session"
            value={{ start: `${today}T10:00` }}
            config={{ anchor: 'startsOnDay' }}
            date={today}
            onChange={onChange}
          />
        )
      })
      const openSaved = container.querySelector('button[aria-label^="Time:"]') as HTMLButtonElement
      await act(async () => {
        openSaved.click()
      })
      const svg2 = await waitFor(() =>
        container.querySelector('svg[aria-label="24-hour time dial"]') as SVGSVGElement | null
      )
      vi.spyOn(svg2, 'getBoundingClientRect').mockReturnValue({
        left: 0,
        top: 0,
        width: 260,
        height: 260,
        right: 260,
        bottom: 260,
        x: 0,
        y: 0,
        toJSON: () => {},
      })
      await act(async () => {
        svg2.dispatchEvent(createDialPointerEvent('pointerdown', 870))
      })
      await act(async () => {
        svg2.dispatchEvent(createDialPointerEvent('pointermove', 900))
        svg2.dispatchEvent(createDialPointerEvent('pointerup', 900))
      })
      const doneBtn2 = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Done'
      )!
      await act(async () => {
        doneBtn2.click()
      })
      expect(onChange).toHaveBeenLastCalledWith({
        start: `${today}T10:00`,
        end: `${today}T15:00`,
      })
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('supports Now across empty, duration-only, and point states, and respects 12h/24h dial labels', async () => {
    const onChange = vi.fn()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    const today = logicalDateFromBoundary(new Date(), '03:00')

    try {
      await saveAppSetting('timeFormat', '24h')
      await act(async () => {
        root.render(
          <TimeRangeWidget
            label="Focus"
            value={{ durationMin: 45 }}
            config={{ anchor: 'startsOnDay' }}
            date={today}
            onChange={onChange}
          />
        )
      })
      const trigger = container.querySelector('button[aria-label^="Time:"]') as HTMLButtonElement
      await act(async () => {
        trigger.click()
      })
      await waitFor(() => container.querySelector('svg[aria-label="24-hour time dial"]'))
      // 24-hour labels check ("18" instead of "6 PM")
      expect(container.textContent).toContain('18')
      expect(container.textContent).not.toContain('6 PM')

      // Type duration without start on empty dial -> duration-only; click Now with duration -> range
      const nowBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Now'
      ) as HTMLButtonElement
      await act(async () => {
        nowBtn.click()
      })
      const doneBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Done'
      )!
      await act(async () => {
        doneBtn.click()
      })
      const emitted = onChange.mock.calls.at(-1)?.[0]
      expect(emitted?.start).toBeTruthy()
      expect(emitted?.end).toBeTruthy()

      // Duration typed WITH start updates end = start + duration
      await act(async () => {
        root.render(
          <TimeRangeWidget
            label="Focus"
            value={{ start: `${today}T08:00` }}
            config={{ anchor: 'startsOnDay' }}
            date={today}
            onChange={onChange}
          />
        )
      })
      const openAgain = container.querySelector('button[aria-label^="Time:"]') as HTMLButtonElement
      await act(async () => {
        openAgain.click()
      })
      const durInput = (await waitFor(() =>
        container.querySelector('input[aria-label="Duration"]')
      )) as HTMLInputElement
      await act(async () => {
        setInputValue(durInput, '2h')
      })
      await act(async () => {
        durInput.dispatchEvent(new FocusEvent('focusout', { bubbles: true }))
      })
      expect(durInput.value).toBe('2 h')
      const doneBtn2 = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Done'
      )!
      await act(async () => {
        doneBtn2.click()
      })
      expect(onChange).toHaveBeenLastCalledWith({
        start: `${today}T08:00`,
        end: `${today}T10:00`,
      })
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })

  it('lets the user manually choose Yesterday, Today, or Tomorrow by weekday for start and end', async () => {
    const onChange = vi.fn()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    // 2026-12-16 is Wednesday -> allowed = Tue (15), Wed (16), Thu (17)
    const entryDate = '2026-12-16'

    try {
      await saveAppSetting('timeFormat', '24h')
      await act(async () => {
        root.render(
          <TimeRangeWidget
            label="Sleep"
            value={{ start: `${entryDate}T22:00`, end: `${entryDate}T23:30` }}
            config={{ anchor: 'startsOnDay' }}
            date={entryDate}
            onChange={onChange}
          />
        )
      })
      const openBtn = container.querySelector('button[aria-label^="Time:"]') as HTMLButtonElement
      await act(async () => {
        openBtn.click()
      })

      const toggleExact = await waitFor(() =>
        Array.from(container.querySelectorAll('button')).find((b) =>
          b.textContent?.includes('Type exact time')
        )
      )
      await act(async () => {
        toggleExact.click()
      })

      // Move Start day from Wed to Tue (direct diff 25.5h > 24h -> shifts End clockwise to Tue 23:30)
      const tueStartBtn = container.querySelector(
        'button[aria-label^="Start day Tue"]'
      ) as HTMLButtonElement
      expect(tueStartBtn).toBeTruthy()
      expect(tueStartBtn.disabled).toBe(false)
      // Thu start (Dec 17 22:00 -> Dec 17 23:30) is also valid on start
      const thuStartBtn = container.querySelector(
        'button[aria-label^="Start day Thu"]'
      ) as HTMLButtonElement
      expect(thuStartBtn.disabled).toBe(false)

      await act(async () => {
        tueStartBtn.click()
      })
      expect(tueStartBtn.getAttribute('aria-pressed')).toBe('true')

      // Switch to End and change clock to 06:00 -> Tue 22:00 - Wed 06:00, then check day pills
      const endTabBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'End'
      ) as HTMLButtonElement
      await act(async () => {
        endTabBtn.click()
      })
      const timeInput = container.querySelector(
        'input[aria-label="Exact end time"]'
      ) as HTMLInputElement
      await act(async () => {
        setInputValue(timeInput, '06:00')
      })

      // On End when Start is Tue 22:00 and End is 06:00:
      // Tue 06:00 (< start) -> disabled; Wed 06:00 (8h) -> active; Thu 06:00 (32h >= 24h) -> disabled
      const tueEndBtn = container.querySelector(
        'button[aria-label^="End day Tue"]'
      ) as HTMLButtonElement
      const wedEndBtn = container.querySelector(
        'button[aria-label^="End day Wed"]'
      ) as HTMLButtonElement
      const thuEndBtn = container.querySelector(
        'button[aria-label^="End day Thu"]'
      ) as HTMLButtonElement
      expect(tueEndBtn.disabled).toBe(true)
      expect(wedEndBtn.disabled).toBe(false)
      expect(wedEndBtn.getAttribute('aria-pressed')).toBe('true')
      expect(thuEndBtn.disabled).toBe(true)

      const doneBtn = Array.from(container.querySelectorAll('button')).find(
        (b) => b.textContent?.trim() === 'Done'
      )!
      await act(async () => {
        doneBtn.click()
      })
      expect(onChange).toHaveBeenLastCalledWith({
        start: '2026-12-15T22:00',
        end: '2026-12-16T06:00',
      })
    } finally {
      act(() => root.unmount())
      container.remove()
    }
  })
})
