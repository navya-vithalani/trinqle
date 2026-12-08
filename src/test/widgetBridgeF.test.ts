import { describe, it, expect, vi } from 'vitest'
import {
  buildWidgetPayload,
  parseTrinqleDeepLink,
  syncNativeWidget,
  type WidgetBridgePlugin,
} from '../core/native'
import { getTheme } from '../themes/registry'

describe('v2.2 Section F: Android Widget Bridge & Deep Link Routing', () => {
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
    const mockPlugin: WidgetBridgePlugin = {
      updateWidget: updateWidgetMock,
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
      { characterId: 'rabbit', userName: 'Naves', themeId: 'royal' },
      { plugin: mockPlugin, forceNative: true }
    )
    expect(androidRes.updated).toBe(true)
    expect(updateWidgetMock).toHaveBeenCalledTimes(1)
    expect(updateWidgetMock).toHaveBeenCalledWith(
      buildWidgetPayload({ characterId: 'rabbit', userName: 'Naves', themeId: 'royal' })
    )
  })
})
