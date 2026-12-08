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
  themeColours: WidgetThemeColours
}

export interface WidgetBridgePlugin {
  updateWidget(payload: WidgetUpdatePayload): Promise<{ updated: boolean }>
}

const WidgetBridge = registerPlugin<WidgetBridgePlugin>('WidgetBridge')

export function buildWidgetPayload(params: {
  characterId?: string
  userName?: string
  themeId?: string
}): WidgetUpdatePayload {
  const theme = getTheme(params.themeId)
  return {
    characterId: params.characterId?.trim() || 'white-cat',
    userName: params.userName?.trim() || '',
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
