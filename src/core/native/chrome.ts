import { SplashScreen } from '@capacitor/splash-screen'
import { StatusBar, Style } from '@capacitor/status-bar'
import { isNativePlatform } from './platform'

let splashHidden = false

/**
 * Keeps Android/iOS status bar icons and background aligned with the active theme.
 */
export async function syncNativeChrome(bgHex: string, isDark: boolean): Promise<void> {
  if (!isNativePlatform()) return
  try {
    await StatusBar.setStyle({ style: isDark ? Style.Dark : Style.Light })
  } catch {
    // Ignore unsupported status bar style calls
  }
  try {
    await StatusBar.setBackgroundColor({ color: bgHex })
  } catch {
    // Edge-to-edge on Android 15+ ignores background color cleanly
  }
}

/**
 * Hides the native launch splash screen once settings and theme tokens are ready.
 */
export async function hideNativeSplash(): Promise<void> {
  if (splashHidden || !isNativePlatform()) return
  splashHidden = true
  try {
    await SplashScreen.hide()
  } catch {
    // Ignore splash hide errors in web/test contexts
  }
}
