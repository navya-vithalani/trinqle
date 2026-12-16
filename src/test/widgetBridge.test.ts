// @vitest-environment jsdom
import 'fake-indexeddb/auto'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, vi } from 'vitest'
import {
  buildWidgetPayload,
  parseTrinqleDeepLink,
  requestPinNativeWidget,
  syncNativeWidget,
  type WidgetBridgePlugin,
} from '../core/native'
import { loadAppSettings } from '../core/settings'
import { getTheme } from '../themes/registry'
import { WidgetSettingsCard } from '../ui/settings/WidgetSettingsCard'

;(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true

async function flushUi(ms = 30) {
  await act(async () => {
    await Promise.resolve()
    await new Promise((r) => setTimeout(r, ms))
  })
}

describe('Android Widget Bridge & Deep Link Routing', () => {
  it('parses trinqle://capture deep links and ignores unrelated or invalid URLs', () => {
    expect(parseTrinqleDeepLink('trinqle://capture')).toEqual({ route: 'capture' })
    expect(parseTrinqleDeepLink('trinqle://capture/')).toEqual({ route: 'capture' })
    expect(parseTrinqleDeepLink('TRINQLE://CAPTURE?from=widget')).toEqual({ route: 'capture' })

    expect(parseTrinqleDeepLink('trinqle://other')).toBeNull()
    expect(parseTrinqleDeepLink('https://trinqle.app/capture')).toBeNull()
    expect(parseTrinqleDeepLink('')).toBeNull()
    expect(parseTrinqleDeepLink(null)).toBeNull()
    expect(parseTrinqleDeepLink('not a url')).toBeNull()
  })

  it('builds theme-aware WidgetBridge payloads and invokes updateWidget only on Android', async () => {
    const darkTheme = getTheme('cyberpunk')
    const payload = buildWidgetPayload({
      characterId: 'unicorn',
      userName: '  Naves  ',
      themeId: 'cyberpunk',
    })

    expect(payload).toEqual({
      characterId: 'unicorn',
      userName: 'Naves',
      enabled: true,
      themeColours: {
        surface: darkTheme.tokens.color.surface,
        ink: darkTheme.tokens.color.ink,
        accent: darkTheme.tokens.color.accent,
        onAccent: darkTheme.tokens.color.onAccent,
        line: darkTheme.tokens.color.line,
        isDark: true,
      },
    })

    const updateWidgetMock = vi.fn(async () => ({ updated: true }))
    const requestPinWidgetMock = vi.fn(async () => ({ requested: true, supported: true }))
    const mockPlugin: WidgetBridgePlugin = {
      updateWidget: updateWidgetMock,
      requestPinWidget: requestPinWidgetMock,
    }

    // Web mode does not invoke native plugin
    const webRes = await syncNativeWidget(
      { characterId: 'rabbit', userName: 'Naves', themeId: 'royal' },
      { plugin: mockPlugin, forceNative: false }
    )
    expect(webRes.updated).toBe(false)
    expect(updateWidgetMock).not.toHaveBeenCalled()

    // Android mode invokes WidgetBridge.updateWidget with resolved theme colours
    const androidRes = await syncNativeWidget(
      { characterId: 'rabbit', userName: 'Naves', themeId: 'royal', enabled: false },
      { plugin: mockPlugin, forceNative: true }
    )
    expect(androidRes.updated).toBe(true)
    expect(updateWidgetMock).toHaveBeenCalledTimes(1)
    expect(updateWidgetMock).toHaveBeenCalledWith(
      buildWidgetPayload({ characterId: 'rabbit', userName: 'Naves', themeId: 'royal', enabled: false })
    )

    const pinRes = await requestPinNativeWidget({ plugin: mockPlugin, forceNative: true })
    expect(pinRes).toEqual({ requested: true, supported: true })
    expect(requestPinWidgetMock).toHaveBeenCalledTimes(1)
  })

  it('renders interactive 2x2 Home Widget preview in PWA Settings and persists widgetEnabled toggle', async () => {
    const onTestCapture = vi.fn()
    const container = document.createElement('div')
    document.body.appendChild(container)
    const root = createRoot(container)
    try {
      await act(async () => {
        root.render(createElement(WidgetSettingsCard, { onTestCapture }))
      })
      await flushUi(140)

      const preview = container.querySelector('[data-testid="home-widget-preview"]') as HTMLButtonElement
      expect(preview).not.toBeNull()
      expect(preview.tagName).toBe('BUTTON')
      expect(preview.textContent).toContain('Trinqle')
      expect(preview.textContent).not.toContain('Capture')
      expect(preview.querySelector('svg')).not.toBeNull()

      await act(async () => {
        preview.click()
      })
      await flushUi()
      expect(onTestCapture).toHaveBeenCalledTimes(1)

      const toggle = container.querySelector('button[aria-label="Show native home widget"]') as HTMLButtonElement
      expect(toggle.getAttribute('aria-checked')).toBe('true')

      await act(async () => {
        toggle.click()
      })
      await flushUi(140)

      expect(toggle.getAttribute('aria-checked')).toBe('false')
      expect(preview.textContent).toContain('Widget paused')
      const saved = await loadAppSettings()
      expect(saved.widgetEnabled).toBe(false)
    } finally {
      await act(async () => {
        root.unmount()
      })
      container.remove()
    }
  }, 15_000)
})
