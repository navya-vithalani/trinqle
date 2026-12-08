import { registerPlugin } from '@capacitor/core'
import { getTheme } from '../../themes/registry'
import { isNativeAndroid } from './platform'

export interface WidgetThemeColours {
  surface: string
  ink: string
  accent: string
  onAccent: string
  line: string
  isDark: boolean
}

export interface WidgetUpdatePayload {
  characterId: string
  userName: string
  enabled: boolean
  themeColours: WidgetThemeColours
}

export interface WidgetBridgePlugin {
  updateWidget(payload: WidgetUpdatePayload): Promise<{ updated: boolean }>
  requestPinWidget?(): Promise<{ requested: boolean; supported: boolean }>
}

const WidgetBridge = registerPlugin<WidgetBridgePlugin>('WidgetBridge')

export function buildWidgetPayload(params: {
  characterId?: string
  userName?: string
  themeId?: string
  enabled?: boolean
}): WidgetUpdatePayload {
  const theme = getTheme(params.themeId)
  return {
    characterId: params.characterId?.trim() || 'white-cat',
    userName: params.userName?.trim() || '',
    enabled: params.enabled !== false,
    themeColours: {
      surface: theme.tokens.color.surface,
      ink: theme.tokens.color.ink,
      accent: theme.tokens.color.accent,
      onAccent: theme.tokens.color.onAccent,
      line: theme.tokens.color.line,
      isDark: theme.isDark,
    },
  }
}

/**
 * Sends the active companion character, user name, and theme colours to the
 * Android home-screen widget via the native WidgetBridge plugin.
 */
export async function syncNativeWidget(
  params: {
    characterId?: string
    userName?: string
    themeId?: string
    enabled?: boolean
  },
  options?: {
    plugin?: WidgetBridgePlugin
    forceNative?: boolean
  }
): Promise<{ updated: boolean; payload: WidgetUpdatePayload }> {
  const payload = buildWidgetPayload(params)
  const isAndroid = options?.forceNative ?? isNativeAndroid()
  if (!isAndroid) {
    return { updated: false, payload }
  }
  const bridge = options?.plugin ?? WidgetBridge
  try {
    const res = await bridge.updateWidget(payload)
    return { updated: Boolean(res?.updated), payload }
  } catch {
    return { updated: false, payload }
  }
}

/**
 * Asks the native Android launcher (API 26+) to pin the Trinqle 2x2 Home widget.
 */
export async function requestPinNativeWidget(options?: {
  plugin?: WidgetBridgePlugin
  forceNative?: boolean
}): Promise<{ requested: boolean; supported: boolean }> {
  const isAndroid = options?.forceNative ?? isNativeAndroid()
  if (!isAndroid) {
    return { requested: false, supported: false }
  }
  const bridge = options?.plugin ?? WidgetBridge
  if (typeof bridge.requestPinWidget !== 'function') {
    return { requested: false, supported: false }
  }
  try {
    return await bridge.requestPinWidget()
  } catch {
    return { requested: false, supported: false }
  }
}
