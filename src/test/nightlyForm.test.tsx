// @vitest-environment jsdom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { ScaleWidget } from '../ui/widgets/ScaleWidget'
import { buildDayEditSnapshot } from '../ui/form/useNightlyForm'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

function mountIntoDom(element: React.ReactElement): { container: HTMLDivElement; unmount: () => void } {
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => {
    root.render(element)
  })
  return {
    container,
    unmount: () => {
      act(() => {
        root.unmount()
      })
      container.remove()
    },
  }
}

describe('ScaleWidget Displays & 0-10 Normalization', () => {
  const cleanups: Array<() => void> = []

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.()
    }
  })

  it('stores 0-to-10 values across stars, blocks, faces (neutral face = 5), and slider', () => {
    const onStarChange = vi.fn()
    const starsView = mountIntoDom(
      <ScaleWidget
        label="Focus"
        value={undefined}
        config={{ display: 'stars', divisions: 5 }}
        onChange={onStarChange}
      />
    )
    cleanups.push(starsView.unmount)
    const starBtn = starsView.container.querySelector('button[aria-label="Rate 3 of 5"]') as HTMLButtonElement
    act(() => {
      starBtn.click()
    })
    expect(onStarChange).toHaveBeenCalledWith(5)

    const onBlocksChange = vi.fn()
    const blocksView = mountIntoDom(
      <ScaleWidget
        label="Energy"
        value={undefined}
        config={{ display: 'blocks', divisions: 10 }}
        onChange={onBlocksChange}
      />
    )
    cleanups.push(blocksView.unmount)
    const blockBtn = blocksView.container.querySelector('button[aria-label="Rate 10 of 10"]') as HTMLButtonElement
    act(() => {
      blockBtn.click()
    })
    expect(onBlocksChange).toHaveBeenCalledWith(10)

    const onFacesChange = vi.fn()
    const facesView = mountIntoDom(
      <ScaleWidget
        label="Mood"
        value={undefined}
        config={{ display: 'faces', divisions: 10 }} // faces always 5 divisions
        onChange={onFacesChange}
      />
    )
    cleanups.push(facesView.unmount)
    expect(facesView.container.querySelectorAll('button')).toHaveLength(5)
    const midFace = facesView.container.querySelector('button[aria-label="Rate 3 of 5 (Okay)"]') as HTMLButtonElement
    const lowFace = facesView.container.querySelector('button[aria-label="Rate 1 of 5 (Awful)"]') as HTMLButtonElement
    act(() => {
      midFace.click()
      lowFace.click()
    })
    expect(onFacesChange).toHaveBeenNthCalledWith(1, 5)
    expect(onFacesChange).toHaveBeenNthCalledWith(2, 0)

    const onSliderChange = vi.fn()
    const sliderView = mountIntoDom(
      <ScaleWidget
        label="Calm"
        value={5}
        config={{ display: 'slider', divisions: 10 }}
        onChange={onSliderChange}
      />
    )
    cleanups.push(sliderView.unmount)
    const slider = sliderView.container.querySelector('input[type="range"]') as HTMLInputElement
    const nativeSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    act(() => {
      nativeSetter?.call(slider, '7.5')
      slider.dispatchEvent(new Event('input', { bubbles: true }))
      slider.dispatchEvent(new Event('change', { bubbles: true }))
    })
    expect(onSliderChange).toHaveBeenCalledWith(7.5)
  })

  it('detects sticker-only edits in buildDayEditSnapshot', () => {
    const base = {
      answers: {},
      title: 'Evening',
      highlights: 'Calm',
      stickerId: 'sun',
      dayRating: 4 as const,
      wordItemId: undefined,
      colorKey: undefined,
    }
    const before = buildDayEditSnapshot(base)
    const afterSame = buildDayEditSnapshot({ ...base, title: '  Evening  ' })
    const afterStickerChange = buildDayEditSnapshot({ ...base, stickerId: 'moon' })

    expect(before).toBe(afterSame)
    expect(afterStickerChange).not.toBe(before)
  })
})
